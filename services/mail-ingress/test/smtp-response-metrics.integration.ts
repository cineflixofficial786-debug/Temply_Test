import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Pool } from 'pg';
import { connectSmtpTest, listenSmtpTest } from './smtp.integration.ts';

export async function verifySmtpResponseMetrics(pool: Pool) {
  const day = (await pool.query<{ day: string }>(
    "SELECT (statement_timestamp() AT TIME ZONE 'UTC')::date::text AS day",
  )).rows[0].day;
  const before = await pool.query<{ reply_code: number; response_count: string }>(
    'SELECT reply_code, response_count FROM smtp_response_daily WHERE response_day = $1', [day],
  );
  const baseline = new Map(before.rows.map(({ reply_code, response_count }) => [reply_code, BigInt(response_count)]));
  const suffix = randomBytes(6).toString('hex');
  const hostname = `metrics-${suffix}.temply.test`;
  const session = (await pool.query<{ id: string }>(
    "INSERT INTO guest_sessions (credential_hash, channel, expires_at) VALUES ($1, 'native', now() + interval '1 hour') RETURNING id",
    [randomBytes(32)],
  )).rows[0];
  const domain = (await pool.query<{ id: string }>(
    'INSERT INTO domains (hostname, is_active) VALUES ($1, true) RETURNING id', [hostname],
  )).rows[0];
  const inbox = (await pool.query<{ id: string }>(`
    INSERT INTO inboxes (session_id, domain_id, local_part, expires_at)
    VALUES ($1, $2, 'valid', now() + interval '30 minutes') RETURNING id
  `, [session.id, domain.id])).rows[0];

  const listener = await listenSmtpTest(pool, { maxRecipients: 1 });
  try {
    const unknown = await connectSmtpTest(listener.port);
    try {
      assert.equal(await unknown.command('MAIL FROM:<sender@sender.test>'), 250);
      assert.equal(await unknown.command(`RCPT TO:<missing@${hostname}>`), 550);
    } finally { unknown.close(); }

    const tooMany = await connectSmtpTest(listener.port);
    try {
      assert.equal(await tooMany.command('MAIL FROM:<sender@sender.test>'), 250);
      assert.equal(await tooMany.command(`RCPT TO:<valid@${hostname}>`), 250);
      assert.equal(await tooMany.command(`RCPT TO:<valid@${hostname}>`), 452);
    } finally { tooMany.close(); }

    const emptyData = await connectSmtpTest(listener.port);
    try {
      assert.equal(await emptyData.command('MAIL FROM:<sender@sender.test>'), 250);
      assert.equal(await emptyData.command(`RCPT TO:<valid@${hostname}>`), 250);
      assert.equal(await emptyData.command('DATA'), 354);
      assert.equal(await emptyData.command('.'), 554);
    } finally { emptyData.close(); }

    await listener.flushMetrics();
    const after = await pool.query<{ reply_code: number; result_class: string; response_count: string }>(
      'SELECT reply_code, result_class, response_count FROM smtp_response_daily WHERE response_day = $1', [day],
    );
    const deltas = new Map(after.rows.map(({ reply_code, result_class, response_count }) => [
      reply_code,
      { resultClass: result_class, count: BigInt(response_count) - (baseline.get(reply_code) ?? 0n) },
    ]));
    assert.deepEqual(deltas.get(550), { resultClass: 'permanent_failure', count: 1n });
    assert.deepEqual(deltas.get(452), { resultClass: 'temporary_failure', count: 1n });
    assert.deepEqual(deltas.get(554), { resultClass: 'permanent_failure', count: 1n });

    const columns = await pool.query<{ column_name: string }>(`
      SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'smtp_response_daily'
       ORDER BY ordinal_position
    `);
    assert.deepEqual(columns.rows.map(({ column_name }) => column_name),
      ['response_day', 'reply_code', 'result_class', 'response_count']);
    assert.equal(inbox.id.length > 0, true);
    console.log('SMTP daily response aggregation verified for 452/550/554; metric schema contains no message or envelope fields');

    const alerts: Array<{ message: string; fields: unknown }> = [];
    const originalInfo = console.info;
    console.info = ((message?: unknown, ...fields: unknown[]) => { alerts.push({ message: String(message), fields }); }) as typeof console.info;
    try {
      for (const mailbox of ['abuse', 'postmaster'] as const) {
        const operator = await connectSmtpTest(listener.port);
        try {
          assert.equal(await operator.command('MAIL FROM:<reporter@example.net>'), 250);
          assert.equal(await operator.command(`RCPT TO:<${mailbox}@temply.top>`), 250);
          assert.equal(await operator.command('DATA'), 354);
          assert.equal(await operator.command(`From: reporter@example.net\r\nSubject: Synthetic ${mailbox} report\r\n\r\nSynthetic report body.\r\n.`), 250);
        } finally { operator.close(); }
      }
    } finally {
      console.info = originalInfo;
    }
    assert.equal(alerts.length, 2);
    assert.deepEqual(alerts.map((alert) => [alert.message, alert.fields]), [
      ['Operator alert: reserved mailbox mail received', [{ mailbox: 'abuse' }]],
      ['Operator alert: reserved mailbox mail received', [{ mailbox: 'postmaster' }]],
    ]);
    const received = await pool.query<{ mailbox: string; raw_mime: Buffer; alert_count: number }>(`
      SELECT m.mailbox, m.raw_mime, count(a.id)::int AS alert_count
        FROM operator_messages m LEFT JOIN operator_alerts a ON a.operator_message_id = m.id
       WHERE m.envelope_from = 'reporter@example.net'
       GROUP BY m.id
       ORDER BY m.mailbox
    `);
    assert.equal(received.rowCount, 2);
    assert.deepEqual(received.rows.map(({ mailbox }) => mailbox), ['abuse', 'postmaster']);
    for (const row of received.rows) {
      assert.match(row.raw_mime.toString('utf8'), new RegExp(`Synthetic ${row.mailbox} report`));
      assert.equal(row.alert_count, 1);
    }
    const stillUnknown = await connectSmtpTest(listener.port);
    try {
      assert.equal(await stillUnknown.command('MAIL FROM:<reporter@example.net>'), 250);
      assert.equal(await stillUnknown.command('RCPT TO:<unknown@temply.top>'), 550);
    } finally { stillUnknown.close(); }
    console.log('Reserved abuse mailbox acceptance, durable operator alert emission, and unknown-recipient rejection verified');
  } finally {
    await listener.stop();
  }
}
