import { setTimeout as delay } from 'node:timers/promises';
import { Pool } from 'pg';
import { expoPushProvider } from './push-provider.ts';
import { workPushOnce } from './push-worker.ts';

if (process.env.TEMPLY_PUSH_ENABLED !== 'true') throw new Error('Push dispatch is disabled');
const access = process.env.TEMPLY_EXPO_PUSH_ACCESS_TOKEN;
const database = process.env.DATABASE_URL;
if (!access || !database) throw new Error('Push dispatch requires an Expo access token and database');
const pool = new Pool({ connectionString: database, max: 3, connectionTimeoutMillis: 2000, statement_timeout: 8000 });
pool.on('error', () => console.error('Idle push database connection failed'));
const provider = expoPushProvider(access);
const stop = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => stop.abort());
try {
  while (!stop.signal.aborted) {
    try { await workPushOnce(pool, provider); } catch { console.error('Push dispatch temporarily unavailable'); }
    try { await delay(1000, undefined, { signal: stop.signal }); }
    catch (error) { if (!stop.signal.aborted) throw error; }
  }
} finally {
  await pool.end();
}
