import { Pool } from 'pg';
import { applyMigrations } from './migrations.ts';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required');

const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 5_000 });
try {
  const applied = await applyMigrations(pool);
  console.info(applied.length ? 'Applied: ' + applied.join(', ') : 'Database schema is current');
} finally {
  await pool.end();
}
