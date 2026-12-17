import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { Pool } from 'pg';
import { migrationReadiness } from '../apps/api/src/db/migrations.ts';

const execute = promisify(execFile);

export async function verifyRestore(pool, runDir, connection) {
  const { binDir, port, user, password } = connection;
  const fixture = Buffer.from('Isolated attachment backup fixture.');
  const digest = createHash('sha256').update(fixture).digest();
  const name = 'temply_restore_fixture';
  const original = join(runDir, 'restore-source');
  const backup = join(runDir, 'restore-backup');
  const destination = join(runDir, 'restored-data');
  const key = randomBytes(32).toString('hex');
  for (const folder of [original, backup, destination]) await mkdir(folder);
  await writeFile(join(original, key), fixture, { mode: 0o600, flag: 'wx' });

  const { rows: [mail] } = await pool.query(`
    WITH owner AS (
      INSERT INTO guest_sessions(credential_hash, channel, expires_at)
        VALUES ($1, 'native', now() + interval '1 day') RETURNING id
    ), domain AS (
      INSERT INTO domains(hostname, is_active) VALUES ('restore.temply.test', true) RETURNING id
    ), inbox AS (
      INSERT INTO inboxes(session_id, domain_id, local_part, expires_at)
        SELECT owner.id, domain.id, 'backup', now() + interval '10 minutes' FROM owner, domain RETURNING id
    )
    INSERT INTO messages(inbox_id, delivery_key, body_text)
      SELECT id, $2, 'Local backup and restore fixture.' FROM inbox RETURNING id
  `, [randomBytes(32), randomBytes(32)]);
  await pool.query(`INSERT INTO attachments(message_id, storage_key, filename, media_type, byte_length, sha256)
    VALUES($1, $2, 'fixture.txt', 'text/plain', $3, $4)`, [mail.id, key, fixture.length, digest]);

  const dump = join(backup, 'temply.dump');
  const environment = { ...process.env, PGPASSWORD: password };
  const flags = ['--host', '127.0.0.1', '--port', String(port), '--username', user, '-w'];
  const command = (tool, args) => execute(binDir ? join(binDir, tool) : tool, [...flags, ...args],
    { env: environment, timeout: 35_000, windowsHide: true });
  await command('pg_dump', ['--format=custom', '--no-owner', '--no-acl', '--file', dump, '--dbname', 'postgres']);
  await copyFile(join(original, key), join(backup, key));
  await pool.query('CREATE DATABASE temply_restore_fixture');
  await command('pg_restore', ['--exit-on-error', '--no-owner', '--no-acl', '--dbname', name, dump]);
  await copyFile(join(backup, key), join(destination, key));

  const restored = new Pool({ host: '127.0.0.1', port, user, password, database: name });
  try {
    const verifyMigrations = await migrationReadiness(restored);
    await verifyMigrations();
    const { rows: [item] } = await restored.query(`
      SELECT a.sha256, a.byte_length, a.storage_key, m.body_text
        FROM messages m JOIN attachments a ON a.message_id = m.id WHERE m.id = $1
    `, [mail.id]);
    const bytes = await readFile(join(destination, item.storage_key));
    assert.deepEqual(bytes, fixture);
    assert.deepEqual(item.sha256, createHash('sha256').update(bytes).digest());
    assert.equal(item.byte_length, fixture.length);
    assert.equal(item.body_text, 'Local backup and restore fixture.');

    await restored.query('CREATE ROLE temply_restore_runtime NOLOGIN');
    await command('psql', ['--dbname', name, '--set', 'runtime_role=temply_restore_runtime',
      '--file', resolve('infrastructure/runtime-grants.sql')]);
    const limited = await restored.connect();
    try {
      await limited.query('SET ROLE temply_restore_runtime');
      assert.equal((await limited.query('SELECT 1 FROM messages WHERE id = $1', [mail.id])).rowCount, 1);
      await assert.rejects(limited.query('DROP TABLE messages'), { code: '42501' });
      await assert.rejects(limited.query('DELETE FROM admin_audit'), { code: '42501' });
      await assert.rejects(limited.query('UPDATE temply_migrations SET sha256 = sha256'), { code: '42501' });
    } finally {
      await limited.query('RESET ROLE');
      limited.release();
    }
  } finally {
    await restored.end();
  }
  console.log('PostgreSQL backup, separate database restore, private bytes/hash and runtime role boundaries verified');
}
