import { Pool } from 'pg';
import { createApp } from './app.ts';
import { readGuestConfig } from './guest/config.ts';
import { readInboxConfig } from './inbox/config.ts';
import { readAdminAuth } from './admin/auth.ts';
import { migrationReadiness } from './db/migrations.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required');

const pool = new Pool({
  connectionString: databaseUrl,
  max: 5,
  connectionTimeoutMillis: 2_000,
  statement_timeout: 4_000,
  query_timeout: 5_000,
});
pool.on('error', () => console.error('Idle database connection failed'));

const guestConfig = readGuestConfig();
const admin = readAdminAuth();
const app = createApp(await migrationReadiness(pool), { pool, config: guestConfig }, {
  pool, config: readInboxConfig(), guestConfig,
}, admin ? { pool, auth: admin } : undefined);
app.addHook('onClose', () => pool.end());

try {
  await app.listen({
    host: process.env.API_HOST ?? '127.0.0.1',
    port: Number(process.env.API_PORT ?? 3001),
  });
  console.info('Temply API is listening');
} catch {
  console.error('Temply API failed to start');
  await app.close();
  process.exitCode = 1;
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => { void app.close(); });
}
