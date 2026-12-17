import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { isAbsolute } from 'node:path';
import { Pool } from 'pg';
import { workOnce } from './worker.ts';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required');
const root = process.env.TEMPLY_ATTACHMENT_ROOT ?? (process.env.NODE_ENV === 'production'
  ? undefined : fileURLToPath(new URL('../../../.local/attachments/', import.meta.url)));
if (!root || !isAbsolute(root)) throw new Error('TEMPLY_ATTACHMENT_ROOT must be an absolute private directory');

const pool = new Pool({ connectionString, max: 4, connectionTimeoutMillis: 2_000,
  statement_timeout: 10_000, query_timeout: 12_000 });
pool.on('error', () => console.error('Idle worker database connection failed'));
const stop = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => stop.abort());

try {
  while (!stop.signal.aborted) {
    let busy = false;
    try {
      busy = await workOnce(pool, root) !== 'empty';
    } catch {
      console.error('MIME worker processing temporarily unavailable');
    }
    if (!busy) {
      try { await delay(750, undefined, { signal: stop.signal }); }
      catch (error) { if (!stop.signal.aborted) throw error; }
    }
  }
} finally {
  await pool.end();
}
