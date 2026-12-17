import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import { createApp } from '../apps/api/src/app.ts';
import { verifySchema } from '../apps/api/test/schema.integration.ts';
import { verifyGuestAuth } from '../apps/api/test/guest.integration.ts';
import { verifyInboxes } from '../apps/api/test/inbox.integration.ts';

const binDir = process.env.TEMPLY_POSTGRES_BIN;
const dbUser = 'temply_local';
const password = randomBytes(32).toString('hex');
const scratch = resolve('.local');
await mkdir(scratch, { recursive: true });
const runDir = await mkdtemp(join(scratch, 'pg-smoke-'));
const data = join(runDir, 'data');
const passwordFile = join(runDir, 'bootstrap-password');

function run(command, args, detachedOutput = false) {
  const binary = binDir ? join(binDir, command) : command;
  const result = spawnSync(binary, args, {
    encoding: 'utf8',
    stdio: detachedOutput ? 'ignore' : 'pipe',
    timeout: command === 'initdb' ? 90_000 : 30_000,
    windowsHide: true,
  });
  const output = (result.stderr ?? '') + (result.stdout ?? '');
  if (result.error) throw new Error(command + ' did not complete: ' + output, { cause: result.error });
  if (result.status !== 0) {
    throw new Error(command + ' failed: ' + (output || 'see ' + join(data, 'postgres.log')));
  }
}

async function availablePort() {
  const server = createServer();
  await new Promise((ready, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', ready);
  });
  const { port } = server.address();
  await new Promise((done, reject) => server.close((error) => error ? reject(error) : done()));
  return port;
}

const port = await availablePort();
let started = false;
let pool;
let app;

try {
  await writeFile(passwordFile, password + '\n', { mode: 0o600, flag: 'wx' });
  try {
    run('initdb', ['-D', data, '-U', dbUser, '--auth=scram-sha-256', '--locale=C', '--encoding=UTF8', '--pwfile=' + passwordFile]);
  } finally {
    await unlink(passwordFile);
  }
  run('pg_ctl', [
    '-D', data, '-l', join(data, 'postgres.log'),
    '-o', '-h 127.0.0.1 -p ' + port,
    '-w', '-t', '15', 'start',
  ], true);
  started = true;

  pool = new Pool({ host: '127.0.0.1', port, user: dbUser, password, database: 'postgres' });
  const database = await pool.query('SELECT version()');
  console.log(database.rows[0].version);
  if (process.argv.includes('--schema')) await verifySchema(pool, runDir);
  if (process.argv.includes('--guest')) await verifyGuestAuth(pool);
  if (process.argv.includes('--inbox')) await verifyInboxes(pool);
  if (process.argv.includes('--smtp')) {
    const { verifySmtp } = await import('../services/mail-ingress/test/smtp.integration.ts');
    await verifySmtp(pool);
  }
  if (process.argv.includes('--mime')) {
    const { verifyMime } = await import('../services/mail-ingress/test/mime.integration.ts');
    await verifyMime(pool, runDir);
  }
  if (process.argv.includes('--messages')) {
    const { verifyMessageApi } = await import('../apps/api/test/messages.integration.ts');
    await verifyMessageApi(pool, runDir);
  }
  if (process.argv.includes('--retention')) {
    const { verifyRetention } = await import('../services/mail-ingress/test/retention.integration.ts');
    await verifyRetention(pool, runDir);
  }
  if (process.argv.includes('--events')) {
    const { verifyEvents } = await import('../apps/api/test/events.integration.ts');
    await verifyEvents(pool);
  }
  if (process.argv.includes('--web')) {
    const { verifyBrowserInbox } = await import('./verify-web-inbox.mjs');
    await verifyBrowserInbox(pool, runDir);
  }
  if (process.argv.includes('--native')) {
    const { verifyNativeTransport } = await import('../apps/api/test/native-client.integration.ts');
    await verifyNativeTransport(pool, runDir);
  }
  if (process.argv.includes('--push')) {
    const { verifyPush } = await import('../apps/api/test/push.integration.ts');
    await verifyPush(pool);
  }
  if (process.argv.includes('--admin')) {
    const { verifyAdmin } = await import('../apps/api/test/admin.integration.ts');
    await verifyAdmin(pool);
  }
  if (process.argv.includes('--restore')) {
    const { verifyRestore } = await import('./verify-local-restore.mjs');
    await verifyRestore(pool, runDir, { binDir, port, user: dbUser, password });
  }

  app = createApp(() => pool.query('SELECT 1'));
  const origin = await app.listen({ port: 0, host: '127.0.0.1' });
  const response = await fetch(origin + '/health/ready', { signal: AbortSignal.timeout(5_000) });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ready' });
  console.log('API readiness verified over HTTP against isolated PostgreSQL');
} finally {
  try {
    await app?.close();
    await pool?.end();
  } finally {
    if (started) run('pg_ctl', ['-D', data, '-w', '-t', '15', '-m', 'fast', 'stop']);
  }
}
