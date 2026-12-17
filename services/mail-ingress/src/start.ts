import { Pool } from 'pg';
import { readFile } from 'node:fs/promises';
import { createIngress } from './server.ts';
import { closeSmtpResponseMetrics } from './response-metrics.ts';
import { getSmtpErrorContext, isSmtpListenerError } from './smtp-errors.ts';

const external = process.env.TEMPLY_SMTP_EDGE === 'true';
if (process.env.NODE_ENV === 'production' && !external) throw new Error('SMTP edge requires explicit enablement');
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required');

const port = Number(process.env.TEMPLY_SMTP_PORT ?? 2525);
if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('Invalid local SMTP port');

const pool = new Pool({
  connectionString, max: 5, connectionTimeoutMillis: 2_000, statement_timeout: 8_000, query_timeout: 9_000,
});
pool.on('error', () => console.error('Idle SMTP database connection failed'));
const name = process.env.TEMPLY_SMTP_HOST;
const cert = process.env.TEMPLY_SMTP_CERT;
const key = process.env.TEMPLY_SMTP_KEY;
if (external && (!name || !/^(?!-)[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(name) || !cert || !key)) {
  throw new Error('SMTP edge requires a hostname, TLS certificate and TLS key');
}
const transport = external && name && cert && key ? { name, cert: await readFile(cert), key: await readFile(key) } : undefined;
const server = createIngress(pool, undefined, transport);
const listenerErrors = new WeakSet<object>();
server.server.prependListener('error', (error: Error) => listenerErrors.add(error));

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  server.close(() => {
    void closeSmtpResponseMetrics(server).finally(() => pool.end());
  });
}
server.on('error', (error) => {
  const context = getSmtpErrorContext(error);
  if (!isSmtpListenerError(error, listenerErrors)) {
    console.error(JSON.stringify({ event: 'smtp_connection_error_dropped', ...context }));
    return;
  }
  console.error(JSON.stringify({ event: 'smtp_listener_error', ...context }));
  process.exitCode = 1;
  stop();
});
server.listen(port, external ? '0.0.0.0' : '127.0.0.1', () => console.info('Receive-only SMTP listener started'));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, stop);
