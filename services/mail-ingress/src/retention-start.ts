import { isAbsolute } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { cleanupRetention, createOrphanSweep } from './retention.ts';

const database = process.env.DATABASE_URL;
if (!database) throw new Error('DATABASE_URL is required');
const production = process.env.NODE_ENV === 'production';
const root = process.env.TEMPLY_ATTACHMENT_ROOT ?? (production
  ? undefined : fileURLToPath(new URL('../../../.local/attachments/', import.meta.url)));
if (!root || !isAbsolute(root)) throw new Error('TEMPLY_ATTACHMENT_ROOT must be an absolute private directory');

function policySeconds(name: string, fallback: number, minimum: number) {
  const raw = process.env[name] ?? (production ? '' : String(fallback));
  const result = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(result) || result < minimum || result > 30 * 86400) {
    throw new Error('Invalid retention value: ' + name);
  }
  return result;
}
const policy = {
  batch: 25,
  addressHoldSeconds: policySeconds('TEMPLY_ADDRESS_HOLD_SECONDS', 86400, 60),
  orphanGraceSeconds: policySeconds('TEMPLY_ORPHAN_GRACE_SECONDS', 3600, 600),
};
const pool = new Pool({ connectionString: database, max: 3, connectionTimeoutMillis: 2000,
  statement_timeout: 10000, query_timeout: 12000 });
pool.on('error', () => console.error('Idle retention database connection failed'));
const orphans = createOrphanSweep(pool, root, policy);
const stop = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => stop.abort());

try {
  while (!stop.signal.aborted) {
    try {
      const released = await cleanupRetention(pool, root, policy);
      const artifacts = await orphans.sweep();
      if (artifacts || Object.values(released).some(Boolean)) console.info('Retention cleaned', { ...released, artifacts });
    } catch {
      console.error('Retention cleanup temporarily unavailable');
    }
    try { await delay(15_000, undefined, { signal: stop.signal }); }
    catch (error) { if (!stop.signal.aborted) throw error; }
  }
} finally {
  try { await orphans.close(); } finally { await pool.end(); }
}
