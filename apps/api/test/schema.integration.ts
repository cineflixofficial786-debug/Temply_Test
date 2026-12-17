import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { copyFile, mkdir, readdir, writeFile } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Pool } from 'pg';
import { applyMigrations } from '../src/db/migrations.ts';

export async function verifySchema(pool: Pool, runDir: string) {
  const source = new URL('../migrations/', import.meta.url);
  const filenames = (await readdir(source)).filter((name) => name.endsWith('.sql')).sort();
  const concurrent = await Promise.all([applyMigrations(pool), applyMigrations(pool)]);
  assert.deepEqual(concurrent.flat(), filenames);
  assert.deepEqual(await applyMigrations(pool), []);

  const revisions = join(runDir, 'migration-verification');
  await mkdir(revisions);
  const directory = pathToFileURL(revisions + sep);
  const copy = new URL('0001_core.sql', directory);
  await Promise.all(filenames.map((name) => copyFile(new URL(name, source), new URL(name, directory))));
  await writeFile(new URL('9999_rollback_test.sql', directory),
    'CREATE TABLE migration_rollback_test (id integer); SELECT missing_migration_test_function();');
  await assert.rejects(applyMigrations(pool, directory), { code: '42883' });
  const rollback = await pool.query(
    "SELECT to_regclass('public.migration_rollback_test') AS table_name, (SELECT count(*)::int FROM temply_migrations) AS revisions",
  );
  assert.deepEqual(rollback.rows, [{ table_name: null, revisions: filenames.length }]);
  await writeFile(copy, 'SELECT 1;');
  await assert.rejects(applyMigrations(pool, directory), /Migration history mismatch/);

  const tokenHash = randomBytes(32);
  const createSession = "INSERT INTO guest_sessions (credential_hash, channel, expires_at) VALUES ($1, 'web', statement_timestamp() + interval '1 hour') RETURNING id";
  await assert.rejects(pool.query(createSession, [randomBytes(31)]), { code: '23514' });
  const session = (await pool.query<{ id: string }>(createSession, [tokenHash])).rows[0];
  await assert.rejects(pool.query(createSession, [tokenHash]), { code: '23505' });

  const createDomain = 'INSERT INTO domains (hostname, is_active) VALUES ($1, true) RETURNING id';
  await assert.rejects(pool.query(createDomain, ['TEMply.example']), { code: '23514' });
  await assert.rejects(pool.query(createDomain, ['mail.-invalid.example']), { code: '23514' });
  const domain = (await pool.query<{ id: string }>(createDomain, ['temply.test'])).rows[0];

  const createInbox = `INSERT INTO inboxes (session_id, domain_id, local_part, expires_at)
    VALUES ($1, $2, $3, statement_timestamp() + interval '30 minutes') RETURNING id`;
  const inbox = (await pool.query<{ id: string }>(createInbox, [session.id, domain.id, 'mail-one'])).rows[0];
  const second = (await pool.query<{ id: string }>(createInbox, [session.id, domain.id, 'mail-two'])).rows[0];
  await assert.rejects(pool.query(createInbox, [session.id, domain.id, 'Mail-one']), { code: '23514' });
  await assert.rejects(pool.query(createInbox, [session.id, domain.id, 'mail-one']), { code: '23505' });
  await assert.rejects(pool.query(createInbox, ['00000000-0000-0000-0000-000000000001', domain.id, 'mail-three']), { code: '23503' });
  await assert.rejects(pool.query('UPDATE inboxes SET expires_at = created_at WHERE id = $1', [inbox.id]), { code: '23514' });

  const key = randomBytes(32);
  const createMessage = 'INSERT INTO messages (inbox_id, delivery_key, subject) VALUES ($1, $2, $3) RETURNING id';
  const message = (await pool.query<{ id: string }>(createMessage, [inbox.id, key, 'Olá 🌿'])).rows[0];
  await assert.rejects(pool.query(createMessage, [inbox.id, key, 'Duplicate']), { code: '23505' });
  await pool.query(createMessage, [second.id, key, 'Same delivery to another inbox']);
  const list = await pool.query(
    'SELECT subject FROM messages WHERE inbox_id = $1 AND deleted_at IS NULL ORDER BY received_at DESC, id DESC LIMIT 20',
    [inbox.id],
  );
  assert.deepEqual(list.rows, [{ subject: 'Olá 🌿' }]);

  const createAttachment = `INSERT INTO attachments (message_id, storage_key, filename, media_type, byte_length, sha256)
    VALUES ($1, $2, 'receipt.pdf', 'application/pdf', 100, $3)`;
  await assert.rejects(pool.query(createAttachment, [message.id, '../../receipt.pdf', key]), { code: '23514' });
  await pool.query(createAttachment, [message.id, randomBytes(32).toString('hex'), key]);
  await assert.rejects(pool.query('DELETE FROM messages WHERE id = $1', [message.id]), { code: '23503' });

  const createJob = 'INSERT INTO ingress_jobs (inbox_id, delivery_key, raw_mime) VALUES ($1, $2, $3)';
  await assert.rejects(pool.query(createJob, [inbox.id, key, Buffer.alloc(0)]), { code: '23514' });
  await pool.query(createJob, [inbox.id, key, Buffer.from('Subject: local fixture\r\n\r\nBody')]);
  await assert.rejects(pool.query(createJob, [inbox.id, key, Buffer.from('Retry')]), { code: '23505' });
  await assert.rejects(pool.query("UPDATE ingress_jobs SET status = 'processed' WHERE inbox_id = $1", [inbox.id]), { code: '23514' });
  await pool.query(
    "UPDATE ingress_jobs SET status = 'processed', finished_at = statement_timestamp(), raw_mime = NULL WHERE inbox_id = $1",
    [inbox.id],
  );

  console.log('Concurrent migration, repeatability, rollback, checksum and database constraints verified');
}
