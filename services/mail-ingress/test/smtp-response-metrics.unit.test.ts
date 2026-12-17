import assert from 'node:assert/strict';
import test from 'node:test';
import { SMTPServer } from 'smtp-server';
import type { Pool } from 'pg';
import { closeSmtpResponseMetrics, flushSmtpResponseMetrics, instrumentSmtpResponses, SmtpResponseAggregator, smtpFailureClass } from '../src/response-metrics.ts';

test('maps 4xx and 5xx replies to stable result classes', () => {
  assert.equal(smtpFailureClass(421), 'temporary_failure');
  assert.equal(smtpFailureClass(550), 'permanent_failure');
  assert.throws(() => smtpFailureClass(354), RangeError);
});

test('coalesces reply codes into daily rows without retaining SMTP content', async () => {
  const writes: Array<{ sql: string; values: unknown[] }> = [];
  const fakePool = {
    async query(sql: string, values: unknown[]) {
      writes.push({ sql, values });
      return { rows: [], rowCount: 1 };
    },
  } as unknown as Pool;
  const metrics = new SmtpResponseAggregator(fakePool);
  metrics.record(452);
  metrics.record(452);
  metrics.record(550);
  metrics.record(250);
  await metrics.flush();
  await metrics.close();

  assert.equal(writes.length, 1);
  const { sql, values } = writes[0];
  assert.match(sql, /smtp_response_daily/);
  assert.match(sql, /response_day, reply_code, result_class, response_count/);
  assert.doesNotMatch(sql, /envelope|recipient|subject|body|message_id/i);
  assert.equal((values[1] as number[]).includes(250), false);
  assert.deepEqual(values[1], [452, 550]);
  assert.deepEqual(values[2], [2, 1]);
  assert.match(sql, /temporary_failure/);
  assert.match(sql, /permanent_failure/);
});

test('does not write SMTP response details or database errors to logs', async () => {
  const fakePool = {
    async query() { throw new Error('private recipient and body must not be logged'); },
  } as unknown as Pool;
  const metrics = new SmtpResponseAggregator(fakePool);
  const originalError = console.error;
  const entries: unknown[][] = [];
  console.error = (...values: unknown[]) => { entries.push(values); };
  try {
    metrics.record(451);
    await metrics.flush();
  } finally {
    await metrics.close();
    console.error = originalError;
  }
  assert.ok(entries.length > 0);
  assert.ok(entries.every((entry) => entry.length === 1 && entry[0] === 'SMTP response counter persistence failed'));
});

test('captures protocol-generated 5xx replies without inspecting response text', async () => {
  const writes: Array<{ values: unknown[] }> = [];
  const fakePool = {
    async query(_sql: string, values: unknown[]) {
      writes.push({ values });
      return { rows: [], rowCount: 1 };
    },
  } as unknown as Pool;
  const server = new SMTPServer({ logger: false, authOptional: true });
  instrumentSmtpResponses(server, fakePool);
  const sent: number[] = [];
  const connections = server.connections as unknown as Set<{ send(replyCode: number, ...args: unknown[]): unknown }>;
  connections.add({ send(replyCode: number) { sent.push(replyCode); } });
  const connection = [...server.connections][0] as unknown as { send(code: number, text: string): void };
  connection.send(500, 'untrusted envelope and message text must not be retained');
  connection.send(250, 'accepted');
  await flushSmtpResponseMetrics(server);
  await closeSmtpResponseMetrics(server);
  assert.deepEqual(sent, [500, 250]);
  assert.deepEqual(writes.map(({ values }) => values[1]), [[500]]);
  assert.deepEqual(writes.map(({ values }) => values[2]), [[1]]);
});
