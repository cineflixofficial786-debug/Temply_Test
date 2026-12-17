import type { Dir } from 'node:fs';
import { lstat, opendir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool, PoolClient } from 'pg';

export type RetentionPolicy = { batch: number; addressHoldSeconds: number; orphanGraceSeconds: number };
const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';
const safeKey = (key: string) => key.length === 64 && !/[^a-f0-9]/.test(key);
const inactiveAt = `LEAST(i.expires_at, COALESCE(i.revoked_at, 'infinity'::timestamptz),
  s.expires_at, COALESCE(s.revoked_at, 'infinity'::timestamptz))`;

async function remove(root: string, key: string) {
  if (!safeKey(key)) throw new Error('Invalid private storage key during retention');
  try { await unlink(join(root, key)); }
  catch (error) { if (!isMissing(error)) throw error; }
}

async function removeMessages(client: PoolClient, root: string, batch: number) {
  const candidates = await client.query<{ id: string }>(`
    SELECT m.id FROM messages m JOIN inboxes i ON i.id = m.inbox_id
      JOIN guest_sessions s ON s.id = i.session_id
    WHERE m.deleted_at IS NOT NULL OR ${inactiveAt} <= statement_timestamp()
    ORDER BY m.received_at, m.id LIMIT $1 FOR UPDATE OF m SKIP LOCKED
  `, [batch]);
  const ids = candidates.rows.map(({ id }) => id);
  if (!ids.length) return 0;
  const attachments = await client.query<{ storage_key: string }>(
    'SELECT storage_key FROM attachments WHERE message_id = ANY($1) ORDER BY id FOR UPDATE', [ids],
  );
  for (const { storage_key } of attachments.rows) await remove(root, storage_key);
  await client.query('DELETE FROM attachments WHERE message_id = ANY($1)', [ids]);
  return (await client.query('DELETE FROM messages WHERE id = ANY($1)', [ids])).rowCount ?? 0;
}

export async function cleanupRetention(pool: Pool, root: string, policy: RetentionPolicy) {
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout = '3s'");
    const messages = await removeMessages(client, root, policy.batch);

    const events = await client.query(
      "DELETE FROM inbox_events WHERE id IN (SELECT id FROM inbox_events WHERE created_at < statement_timestamp() - interval '1 day' ORDER BY created_at, id LIMIT $1 FOR UPDATE SKIP LOCKED)",
      [policy.batch],
    );

    const jobs = await client.query(`
      WITH eligible AS (
        SELECT j.id FROM ingress_jobs j JOIN inboxes i ON i.id = j.inbox_id
          JOIN guest_sessions s ON s.id = i.session_id
        WHERE ${inactiveAt} <= statement_timestamp()
        ORDER BY j.received_at, j.id LIMIT $1 FOR UPDATE OF j SKIP LOCKED
      )
      DELETE FROM ingress_jobs j USING eligible WHERE j.id = eligible.id
    `, [policy.batch]);

    const inboxes = await client.query(`
      WITH eligible AS (
        SELECT i.id FROM inboxes i JOIN guest_sessions s ON s.id = i.session_id
        WHERE ${inactiveAt} <= statement_timestamp() - make_interval(secs => $2)
          AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.inbox_id = i.id)
          AND NOT EXISTS (SELECT 1 FROM ingress_jobs j WHERE j.inbox_id = i.id)
        ORDER BY ${inactiveAt}, i.id LIMIT $1 FOR UPDATE OF i SKIP LOCKED
      )
      DELETE FROM inboxes i USING eligible WHERE i.id = eligible.id
    `, [policy.batch, policy.addressHoldSeconds]);

    const sessions = await client.query(`
      WITH eligible AS (
        SELECT id FROM guest_sessions s
        WHERE (s.revoked_at IS NOT NULL OR s.expires_at <= statement_timestamp())
          AND NOT EXISTS (SELECT 1 FROM inboxes i WHERE i.session_id = s.id)
        ORDER BY s.expires_at, s.id LIMIT $1 FOR UPDATE OF s SKIP LOCKED
      )
      DELETE FROM guest_sessions s USING eligible WHERE s.id = eligible.id
    `, [policy.batch]);

    const operatorMail = await client.query(`
      DELETE FROM operator_messages
       WHERE received_at <= statement_timestamp() - interval '24 hours'
    `);

    await client.query('COMMIT');
    return { messages, events: events.rowCount ?? 0, jobs: jobs.rowCount ?? 0,
      inboxes: inboxes.rowCount ?? 0, sessions: sessions.rowCount ?? 0, operatorMail: operatorMail.rowCount ?? 0 };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { broken = true; }
    throw error;
  } finally {
    client.release(broken);
  }
}

export function createOrphanSweep(pool: Pool, root: string, policy: RetentionPolicy) {
  let directory: Dir | undefined;

  async function close() {
    const opened = directory;
    directory = undefined;
    await opened?.close();
  }

  async function sweep() {
    if (!directory) {
      try { directory = await opendir(root); }
      catch (error) { if (isMissing(error)) return 0; throw error; }
    }
    let removed = 0;
    const cutoff = Date.now() - policy.orphanGraceSeconds * 1000;
    for (let index = 0; index < policy.batch * 4; index++) {
      const entry = await directory.read();
      if (!entry) { await close(); break; }
      if (!entry.isFile() || !safeKey(entry.name)) continue;
      let stat;
      try { stat = await lstat(join(root, entry.name)); }
      catch (error) { if (isMissing(error)) continue; throw error; }
      if (!stat.isFile() || stat.mtimeMs >= cutoff) continue;
      const referenced = await pool.query('SELECT 1 FROM attachments WHERE storage_key = $1', [entry.name]);
      if (!referenced.rowCount) {
        await remove(root, entry.name);
        removed++;
      }
    }
    return removed;
  }
  return { sweep, close };
}
