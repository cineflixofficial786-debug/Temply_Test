import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { lstat, mkdir, rmdir, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { enqueueMail, parseRecipient } from '../src/queue.ts';
import { cleanupRetention, createOrphanSweep } from '../src/retention.ts';

export async function verifyRetention(pool: Pool, runDir: string) {
  const root = join(runDir, 'private-attachments');
  await mkdir(root, { recursive: true });
  const policy = { batch: 25, addressHoldSeconds: 3600, orphanGraceSeconds: 3600 };
  const queuePolicy = { maxJobs: 100, maxBytes: 32 * 1024 * 1024 };
  const { rows: [session] } = await pool.query<{ id: string }>(
    "INSERT INTO guest_sessions (credential_hash, channel, expires_at) VALUES ($1, 'native', now() + interval '1 hour') RETURNING id",
    [randomBytes(32)],
  );
  const { rows: [unowned] } = await pool.query<{ id: string }>(`
    INSERT INTO guest_sessions (credential_hash, channel, created_at, expires_at, revoked_at)
    VALUES ($1, 'native', now() - interval '2 hours', now() + interval '1 hour', now()) RETURNING id
  `, [randomBytes(32)]);
  const { rows: [domain] } = await pool.query<{ id: string }>(
    "INSERT INTO domains (hostname, is_active) VALUES ('retention.temply.test', true) RETURNING id",
  );
  const operatorMessage = (await pool.query<{ id: string }>(`
    INSERT INTO operator_messages (mailbox, delivery_key, raw_mime, received_at)
    VALUES ('abuse', $1, $2, statement_timestamp() - interval '25 hours') RETURNING id
  `, [randomBytes(32), Buffer.from('From: reporter@example.net\r\nSubject: expired\r\n\r\nexpired')])).rows[0].id;
  await pool.query('INSERT INTO operator_alerts (operator_message_id) VALUES ($1)', [operatorMessage]);

  const inbox = async (local: string) => (await pool.query<{ id: string }>(`
    INSERT INTO inboxes (session_id, domain_id, local_part, created_at, expires_at)
    VALUES ($1, $2, $3, now() - interval '3 hours', now() + interval '1 hour') RETURNING id
  `, [session.id, domain.id, local])).rows[0].id;
  const retained = await inbox('retained');
  const expired = await inbox('expired');
  const hold = await inbox('hold');
  const activeAddress = parseRecipient('retained@retention.temply.test');
  const expiredAddress = parseRecipient('expired@retention.temply.test');
  assert.ok(activeAddress && expiredAddress);
  const raw = Buffer.from('From: fixture@sender.test\r\nSubject: Retention\r\n\r\nReal queue content');
  await enqueueMail(pool, [activeAddress, expiredAddress], 'fixture@sender.test', raw, queuePolicy);
  const { rows: [job] } = await pool.query<{ delivery_key: Buffer }>(
    "UPDATE ingress_jobs SET status = 'processed', finished_at = now(), raw_mime = NULL WHERE inbox_id = $1 RETURNING delivery_key",
    [retained],
  );
  const message = async (id: string, key: Buffer, deleted = false) => (await pool.query<{ id: string }>(`
    INSERT INTO messages (inbox_id, delivery_key, deleted_at)
    VALUES ($1, $2, CASE WHEN $3 THEN statement_timestamp() ELSE NULL END) RETURNING id
  `, [id, key, deleted])).rows[0].id;
  const activeMessage = await message(retained, randomBytes(32));
  const removedMessage = await message(retained, job.delivery_key, true);
  const expiredMessage = await message(expired, randomBytes(32));
  const fixture = Buffer.from('Private bytes.');
  async function attachment(messageId: string, directory = false) {
    const key = randomBytes(32).toString('hex');
    const path = join(root, key);
    if (directory) await mkdir(path);
    else await writeFile(path, fixture, { flag: 'wx' });
    await pool.query(`
      INSERT INTO attachments (message_id, storage_key, filename, media_type, byte_length, sha256)
      VALUES ($1, $2, 'test.txt', 'text/plain', $3, $4)
    `, [messageId, key, fixture.length, createHash('sha256').update(fixture).digest()]);
    return path;
  }
  const activeFile = await attachment(activeMessage);
  const removedFile = await attachment(removedMessage);
  const expiredFile = await attachment(expiredMessage);
  const failurePath = await attachment(expiredMessage, true);
  const oldOrphan = join(root, randomBytes(32).toString('hex'));
  const recentOrphan = join(root, randomBytes(32).toString('hex'));
  await writeFile(oldOrphan, fixture, { flag: 'wx' });
  await writeFile(recentOrphan, fixture, { flag: 'wx' });
  const old = new Date(Date.now() - 7200_000);
  await utimes(oldOrphan, old, old);
  await utimes(activeFile, old, old);
  await pool.query("UPDATE inboxes SET expires_at = now() - interval '2 hours' WHERE id = $1", [expired]);
  await pool.query('UPDATE inboxes SET revoked_at = now() WHERE id = $1', [hold]);

  await assert.rejects(cleanupRetention(pool, root, policy), { code: /^(EISDIR|EPERM|EACCES)$/ });
  assert.equal((await pool.query('SELECT 1 FROM messages WHERE id = $1', [expiredMessage])).rowCount, 1);
  await rmdir(failurePath);

  const cleaned = await cleanupRetention(pool, root, policy);
  assert.ok(cleaned.messages >= 2 && cleaned.jobs >= 1 && cleaned.inboxes >= 1 && cleaned.sessions >= 1);
  for (const path of [removedFile, expiredFile]) await assert.rejects(lstat(path), { code: 'ENOENT' });
  assert.equal((await lstat(activeFile)).isFile(), true);
  assert.equal((await pool.query('SELECT 1 FROM inboxes WHERE id = $1', [expired])).rowCount, 0);
  assert.equal((await pool.query('SELECT 1 FROM inboxes WHERE id = $1', [hold])).rowCount, 1);
  assert.equal((await pool.query('SELECT 1 FROM guest_sessions WHERE id = $1', [unowned.id])).rowCount, 0);
  assert.equal((await pool.query('SELECT 1 FROM messages WHERE id = $1', [removedMessage])).rowCount, 0);
  assert.equal(cleaned.operatorMail, 1);
  assert.equal((await pool.query('SELECT 1 FROM operator_messages WHERE id = $1', [operatorMessage])).rowCount, 0);
  assert.equal((await pool.query('SELECT 1 FROM operator_alerts WHERE operator_message_id = $1', [operatorMessage])).rowCount, 0);

  await enqueueMail(pool, [activeAddress], 'fixture@sender.test', raw, queuePolicy);
  const dedup = await pool.query("SELECT status, raw_mime FROM ingress_jobs WHERE inbox_id = $1", [retained]);
  assert.deepEqual(dedup.rows, [{ status: 'processed', raw_mime: null }]);
  await pool.query("UPDATE inboxes SET revoked_at = now() - interval '2 hours' WHERE id = $1", [hold]);
  await cleanupRetention(pool, root, policy);
  assert.equal((await pool.query('SELECT 1 FROM inboxes WHERE id = $1', [hold])).rowCount, 0);

  const sweep = createOrphanSweep(pool, root, policy);
  try { assert.ok(await sweep.sweep() >= 1); }
  finally { await sweep.close(); }
  await assert.rejects(lstat(oldOrphan), { code: 'ENOENT' });
  assert.equal((await lstat(recentOrphan)).isFile(), true);
  assert.equal((await lstat(activeFile)).isFile(), true);
  console.log('Physical expiry/delete, retry after storage error, tombstone, dedup and orphan grace verified');
}
