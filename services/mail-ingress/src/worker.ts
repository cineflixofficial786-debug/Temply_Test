import { randomBytes } from 'node:crypto';
import { mkdir, open, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool, PoolClient } from 'pg';
import { InvalidMime, parseMail } from './mime.ts';
import type { ParsedMail, SafeAttachment } from './mime.ts';

const maxAttempts = 5;
const leaseSeconds = 60;
type Job = {
  id: string;
  inboxId: string;
  deliveryKey: Buffer;
  envelopeFrom: string | null;
  rawMime: Buffer;
  receivedAt: Date;
  attempt: number;
};
type Failure = 'RECIPIENT_UNAVAILABLE' | 'INVALID_MIME' | 'PROCESSING_ERROR';
type Outcome = 'processed' | 'discarded' | 'dead' | 'retry' | 'lease-lost';

async function claim(pool: Pool) {
  const { rows: [job] } = await pool.query<Job>(`
    WITH candidate AS (
      SELECT id FROM ingress_jobs
       WHERE status = 'pending' AND available_at <= clock_timestamp()
       ORDER BY available_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    UPDATE ingress_jobs j
       SET available_at = clock_timestamp() + make_interval(secs => $1),
           attempt_count = attempt_count + 1
      FROM candidate
     WHERE j.id = candidate.id
    RETURNING j.id, inbox_id AS "inboxId", delivery_key AS "deliveryKey",
      envelope_from AS "envelopeFrom", raw_mime AS "rawMime", received_at AS "receivedAt", attempt_count AS attempt
  `, [leaseSeconds]);
  return job;
}

async function finish(database: PoolClient | Pool, job: Job, outcome: 'processed' | 'discarded' | 'dead', code: Failure | null) {
  const result = await database.query(`
    UPDATE ingress_jobs SET status = $3, raw_mime = NULL, finished_at = clock_timestamp(), failure_code = $4
     WHERE id = $1 AND attempt_count = $2 AND status = 'pending'
  `, [job.id, job.attempt, outcome, code]);
  return result.rowCount === 1;
}

async function stage(root: string, attachment: SafeAttachment, createdFiles: string[]) {
  const key = randomBytes(32).toString('hex');
  const path = join(root, key);
  const file = await open(path, 'wx', 0o600);
  createdFiles.push(path);
  try {
    await file.writeFile(attachment.bytes);
    await file.sync();
  } finally {
    await file.close();
  }
  return key;
}

async function lockOwner(client: PoolClient, job: Job) {
  const { rows: [owner] } = await client.query<{ session_id: string; domain_id: string }>(
    'SELECT session_id, domain_id FROM inboxes WHERE id = $1', [job.inboxId],
  );
  if (!owner) return;
  await client.query('SELECT id FROM guest_sessions WHERE id = $1 FOR SHARE', [owner.session_id]);
  await client.query('SELECT id FROM inboxes WHERE id = $1 FOR SHARE', [job.inboxId]);
  await client.query('SELECT id FROM domains WHERE id = $1 FOR SHARE', [owner.domain_id]);
}

async function persist(pool: Pool, root: string, job: Job, mail: ParsedMail): Promise<Outcome> {
  const client = await pool.connect();
  const createdFiles: string[] = [];
  let broken = false;
  let commitStarted = false;
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout = '3s'");
    await lockOwner(client, job);
    const lease = await client.query(`
      SELECT 1 FROM ingress_jobs WHERE id = $1 AND attempt_count = $2
       AND status = 'pending' AND available_at > clock_timestamp() FOR UPDATE
    `, [job.id, job.attempt]);
    if (!lease.rowCount) {
      await client.query('ROLLBACK');
      return 'lease-lost';
    }
    const isActive = async () => Boolean((await client.query(`
      SELECT 1 FROM inboxes i
       JOIN guest_sessions s ON s.id = i.session_id JOIN domains d ON d.id = i.domain_id
       WHERE i.id = $1 AND d.is_active AND i.revoked_at IS NULL AND s.revoked_at IS NULL
         AND i.expires_at > clock_timestamp() AND s.expires_at > clock_timestamp()
    `, [job.inboxId])).rowCount);
    if (!await isActive()) {
      await finish(client, job, 'discarded', 'RECIPIENT_UNAVAILABLE');
      await client.query('COMMIT');
      return 'discarded';
    }
    // Stage private bytes before publishing metadata. Uncertain commits retain bytes for orphan reconciliation.
    const message = await client.query<{ id: string }>(`
      INSERT INTO messages (inbox_id, delivery_key, envelope_from, sender_address, sender_name,
        subject, body_text, sanitized_html, received_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (inbox_id, delivery_key) DO NOTHING
      RETURNING id
    `, [job.inboxId, job.deliveryKey, job.envelopeFrom, mail.senderAddress, mail.senderName,
      mail.subject, mail.text, mail.html, job.receivedAt]);
    if (message.rowCount) {
      for (const attachment of mail.attachments) {
        const key = await stage(root, attachment, createdFiles);
        await client.query(`
          INSERT INTO attachments (message_id, storage_key, filename, media_type, byte_length, sha256)
          VALUES ($1, $2, $3, $4, $5, $6)
        `, [message.rows[0].id, key, attachment.filename, attachment.mediaType, attachment.bytes.length, attachment.sha256]);
      }
    }
    if (!await isActive()) {
      await client.query('ROLLBACK');
      await Promise.allSettled(createdFiles.map((path) => unlink(path)));
      return await finish(client, job, 'discarded', 'RECIPIENT_UNAVAILABLE') ? 'discarded' : 'lease-lost';
    }
    await finish(client, job, 'processed', null);
    commitStarted = true;
    await client.query('COMMIT');
    return 'processed';
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      broken = true;
    }
    if (!commitStarted) await Promise.allSettled(createdFiles.map((path) => unlink(path)));
    throw error;
  } finally {
    client.release(broken);
  }
}

export async function workOnce(pool: Pool, root: string): Promise<Outcome | 'empty'> {
  await mkdir(root, { recursive: true, mode: 0o700 });
  const job = await claim(pool);
  if (!job) return 'empty';
  if (job.attempt > maxAttempts) {
    return await finish(pool, job, 'dead', 'PROCESSING_ERROR') ? 'dead' : 'lease-lost';
  }
  try {
    return await persist(pool, root, job, await parseMail(job.rawMime));
  } catch (error) {
    if (error instanceof InvalidMime || job.attempt >= maxAttempts) {
      const reason = error instanceof InvalidMime ? 'INVALID_MIME' : 'PROCESSING_ERROR';
      return await finish(pool, job, 'dead', reason) ? 'dead' : 'lease-lost';
    }
    const result = await pool.query(`
      UPDATE ingress_jobs SET available_at = clock_timestamp() + make_interval(secs => $3), failure_code = 'PROCESSING_ERROR'
       WHERE id = $1 AND attempt_count = $2 AND status = 'pending'
    `, [job.id, job.attempt, Math.min(60, 2 ** job.attempt)]);
    return result.rowCount === 1 ? 'retry' : 'lease-lost';
  }
}
