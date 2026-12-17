import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import type { Pool } from 'pg';

type Migration = { filename: string; sql: string; sha256: string };
type AppliedMigration = Pick<Migration, 'filename' | 'sha256'>;

export async function migrationReadiness(pool: Pool, directory = new URL('../../migrations/', import.meta.url)) {
  const expected = await discover(directory);
  return async () => {
    const { rows } = await pool.query<AppliedMigration>('SELECT filename, sha256 FROM temply_migrations ORDER BY filename');
    if (rows.length !== expected.length || rows.some((row, i) =>
      row.filename !== expected[i].filename || row.sha256 !== expected[i].sha256)) {
      throw new Error('Database schema is not current');
    }
  };
}

async function discover(directory: URL): Promise<Migration[]> {
  const filenames = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort();
  if (!filenames.length || filenames.some((name) => !/^\d{4}_[a-z0-9_]+\.sql$/.test(name))) {
    throw new Error('Invalid migration directory');
  }
  const versions = new Set(filenames.map((name) => name.slice(0, 4)));
  if (versions.size !== filenames.length) throw new Error('Duplicate migration number');

  return Promise.all(filenames.map(async (filename) => {
    const sql = await readFile(new URL(filename, directory), 'utf8');
    return { filename, sql, sha256: createHash('sha256').update(sql).digest('hex') };
  }));
}

export async function applyMigrations(
  pool: Pool,
  directory = new URL('../../migrations/', import.meta.url),
): Promise<string[]> {
  const migrations = await discover(directory);
  const client = await pool.connect();
  let releaseBrokenClient = false;

  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout = '15s'");
    await client.query("SET LOCAL search_path = 'public', 'pg_catalog'");
    await client.query('SELECT pg_advisory_xact_lock($1::integer, $2::integer)', [741923, 1]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS temply_migrations (
        filename text COLLATE "C" PRIMARY KEY,
        sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
        applied_at timestamptz NOT NULL DEFAULT statement_timestamp()
      )
    `);
    const { rows: applied } = await client.query<AppliedMigration>(
      'SELECT filename, sha256 FROM temply_migrations ORDER BY filename',
    );

    for (const [index, item] of applied.entries()) {
      const expected = migrations[index];
      if (item.filename !== expected?.filename || item.sha256 !== expected.sha256) {
        throw new Error('Migration history mismatch at ' + item.filename);
      }
    }

    const pending = migrations.slice(applied.length);
    for (const migration of pending) {
      await client.query(migration.sql);
      await client.query('INSERT INTO temply_migrations (filename, sha256) VALUES ($1, $2)', [
        migration.filename, migration.sha256,
      ]);
    }

    await client.query('COMMIT');
    return pending.map(({ filename }) => filename);
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      releaseBrokenClient = true;
    }
    throw error;
  } finally {
    client.release(releaseBrokenClient);
  }
}
