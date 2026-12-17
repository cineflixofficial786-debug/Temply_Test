import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Pool } from 'pg';
import { verifySchema } from './schema.integration.ts';
import { verifyGuestAuth } from './guest.integration.ts';
import { verifyInboxes } from './inbox.integration.ts';
import { verifyRetention } from '../../../services/mail-ingress/test/retention.integration.ts';
import { verifySmtpResponseMetrics } from '../../../services/mail-ingress/test/smtp-response-metrics.integration.ts';

const connectionString = process.env.TEMPLY_TEST_DATABASE_URL;
assert.ok(connectionString, 'TEMPLY_TEST_DATABASE_URL is required');
const url = new URL(connectionString);
assert.equal(url.hostname, '127.0.0.1', 'test database must be loopback-only');
assert.equal(url.port, '5432', 'test database must use its private container port');
assert.equal(url.pathname, '/temply_policy_test', 'test database must be disposable');
assert.equal(decodeURIComponent(url.username), 'temply_policy_test');

const pool = new Pool({ connectionString, max: 4, connectionTimeoutMillis: 3000 });
const runDir = await mkdtemp(join(tmpdir(), 'temply-inbox-policy-'));
try {
  const version = await pool.query<{ version: string }>('SELECT version()');
  assert.match(version.rows[0].version, /^PostgreSQL 18\./);
  await verifySchema(pool, runDir);
  await verifyGuestAuth(pool);
  await verifyInboxes(pool);
  await verifyRetention(pool, runDir);
  await verifySmtpResponseMetrics(pool);
  console.log('VPS disposable PostgreSQL 18 inbox policy integration passed');
} finally {
  await pool.end();
  await rm(runDir, { recursive: true, force: true });
}
