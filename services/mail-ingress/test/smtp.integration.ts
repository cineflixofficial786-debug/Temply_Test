import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { connect as startTls } from 'node:tls';
import type { Pool } from 'pg';
import { createIngress, localPolicy } from '../src/server.ts';
import { closeSmtpResponseMetrics, flushSmtpResponseMetrics } from '../src/response-metrics.ts';
import type { Transport } from '../src/server.ts';
import { verifySmtpResponseMetrics } from './smtp-response-metrics.integration.ts';

export async function connectSmtpTest(port: number, trusted?: Pick<Transport, 'name' | 'cert'>) {
  let socket = createConnection({ port, host: '127.0.0.1' });
  socket.setTimeout(10_000, () => socket.destroy(new Error('SMTP response timeout')));
  let lines = createInterface({ input: socket, crlfDelay: Infinity });
  let iterator = lines[Symbol.asyncIterator]();

  async function reply() {
    while (true) {
      const line = await iterator.next();
      if (line.done) throw new Error('SMTP connection closed before reply');
      if (/^\d{3} /.test(line.value)) return Number(line.value.slice(0, 3));
    }
  }
  const command = (value: string) => {
    socket.write(value + '\r\n');
    return reply();
  };
  const close = () => { lines.close(); socket.destroy(); };
  try {
    assert.equal(await reply(), 220);
    assert.equal(await command('EHLO sender.test'), 250);
    if (trusted) {
      assert.equal(await command('STARTTLS'), 220);
      lines.close();
      const encrypted = startTls({ socket, servername: trusted.name, ca: trusted.cert, minVersion: 'TLSv1.2' });
      socket = encrypted;
      lines = createInterface({ input: encrypted, crlfDelay: Infinity });
      iterator = lines[Symbol.asyncIterator]();
      await once(encrypted, 'secureConnect');
      assert.equal(encrypted.authorized, true);
      assert.equal(await command('EHLO sender.test'), 250);
    }
    return { command, close };
  } catch (error) {
    close();
    throw error;
  }
}

export async function listenSmtpTest(pool: Pool, overrides: Partial<typeof localPolicy> = {}, transport?: Transport) {
  const server = createIngress(pool, { ...localPolicy, maxMessageBytes: 384, maxJobs: 2, ...overrides }, transport);
  const port = await new Promise<number>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.server.address();
      if (!address || typeof address === 'string') reject(new Error('Missing SMTP listener port'));
      else resolve(address.port);
    });
  });
  return {
    port,
    flushMetrics: () => flushSmtpResponseMetrics(server),
    stop: () => new Promise<void>((resolve) => server.close(() => {
      void closeSmtpResponseMetrics(server).finally(resolve);
    })),
  };
}

export async function verifySmtp(pool: Pool) {
  const { rows: [session] } = await pool.query<{ id: string }>(
    "INSERT INTO guest_sessions (credential_hash, channel, expires_at) VALUES ($1, 'native', now() + interval '1 hour') RETURNING id",
    [randomBytes(32)],
  );
  const { rows: [domain] } = await pool.query<{ id: string }>(
    "INSERT INTO domains (hostname, is_active) VALUES ('smtp.temply.test', true) RETURNING id",
  );
  const fixtureInbox = (part: string) => pool.query<{ id: string }>(`
    INSERT INTO inboxes (session_id, domain_id, local_part, expires_at)
    VALUES ($1, $2, $3, now() + interval '30 minutes') RETURNING id`, [session.id, domain.id, part]);
  const { rows: [first] } = await fixtureInbox('primary');
  const { rows: [second] } = await fixtureInbox('secondary');
  const { rows: [expiring] } = await fixtureInbox('revoked');

  const firstAddress = 'primary@smtp.temply.test';
  const secondAddress = 'secondary@smtp.temply.test';
  const mail = 'From: sender@sender.test\r\nTo: unrelated@other.test\r\nSubject: Durable fixture\r\n\r\nLocal SMTP delivery.';
  const send = async (port: number, recipients: string[], body: string, trusted?: Pick<Transport, 'name' | 'cert'>) => {
    const smtp = await connectSmtpTest(port, trusted);
    try {
      assert.equal(await smtp.command('MAIL FROM:<sender@sender.test>'), 250);
      for (const address of recipients) assert.equal(await smtp.command('RCPT TO:<' + address + '>'), 250);
      assert.equal(await smtp.command('DATA'), 354);
      return await smtp.command(body + '\r\n.');
    } finally {
      smtp.close();
    }
  };

  let listener = await listenSmtpTest(pool);
  try {
    const smtp = await connectSmtpTest(listener.port);
    try {
      assert.equal(await smtp.command('MAIL FROM:<sender@sender.test>'), 250);
      assert.equal(await smtp.command('RCPT TO:<any@other.test>'), 550);
      assert.equal(await smtp.command('RCPT TO:<unknown@smtp.temply.test>'), 550);
      assert.equal(await smtp.command('DATA'), 503);
      assert.equal(await smtp.command('RCPT TO:<revoked@smtp.temply.test>'), 250);
      await pool.query('UPDATE inboxes SET revoked_at = now() WHERE id = $1', [expiring.id]);
      assert.equal(await smtp.command('DATA'), 354);
      assert.equal(await smtp.command(mail + '\r\n.'), 451);
      assert.equal(await smtp.command('MAIL FROM:<sender@sender.test>'), 250);
      assert.equal(await smtp.command('RCPT TO:<revoked@smtp.temply.test>'), 550);
    } finally {
      smtp.close();
    }

    assert.equal(await send(listener.port, [firstAddress], mail + 'x'.repeat(400)), 552);
    assert.equal(await send(listener.port, [firstAddress.toUpperCase(), secondAddress], mail), 250);
    await listener.stop();
    listener = await listenSmtpTest(pool);

    const persisted = await pool.query<{ inbox_id: string; envelope_from: string; raw_mime: Buffer }>(
      'SELECT inbox_id, envelope_from, raw_mime FROM ingress_jobs WHERE inbox_id = ANY($1) AND status = $2',
      [[first.id, second.id, expiring.id], 'pending'],
    );
    assert.deepEqual(persisted.rows.map((row) => row.inbox_id).sort(), [first.id, second.id].sort());
    for (const job of persisted.rows) {
      assert.equal(job.envelope_from, 'sender@sender.test');
      assert.equal(job.raw_mime.toString('utf8').trimEnd(), mail);
    }
    assert.equal(await send(listener.port, [firstAddress, secondAddress], mail), 250);
    assert.equal(await send(listener.port, [firstAddress], mail + ' distinct'), 452);

    const blocker = await pool.connect();
    try {
      await blocker.query('BEGIN');
      await blocker.query('LOCK TABLE ingress_jobs IN ACCESS EXCLUSIVE MODE');
      assert.equal(await send(listener.port, [firstAddress], mail + ' during DB lock'), 451);
    } finally {
      try { await blocker.query('ROLLBACK'); } finally { blocker.release(); }
    }
    const { rows: [{ count }] } = await pool.query<{ count: number }>(
      'SELECT COUNT(*)::int AS count FROM ingress_jobs WHERE inbox_id = ANY($1)',
      [[first.id, second.id, expiring.id]],
    );
    assert.equal(count, 2);

    await listener.stop();
    listener = await listenSmtpTest(pool, { maxJobs: 10, maxInboxJobs: 1 });
    assert.equal(await send(listener.port, [firstAddress], mail + ' over mailbox cap'), 452);
    assert.equal(await send(listener.port, [firstAddress, secondAddress], mail), 250);
    const afterCap = await pool.query('SELECT COUNT(*)::int AS count FROM ingress_jobs WHERE inbox_id = ANY($1)',
      [[first.id, second.id, expiring.id]]);
    assert.equal(afterCap.rows[0].count, 2);
    console.log('Loopback SMTP envelope, relay denial, queue and mailbox limits, durable commit, restart, retry and rollback verified');

    const certDirectory = process.env.TEMPLY_SMTP_TEST_TLS_DIR;
    if (certDirectory) {
      const [cert, key] = await Promise.all(['cert.pem', 'key.pem'].map((name) => readFile(join(certDirectory, name))));
      const transport = { cert, key, name: 'smtp.temply.test' };
      await listener.stop();
      listener = await listenSmtpTest(pool, { maxJobs: 3 }, transport);
      assert.equal(await send(listener.port, [firstAddress], mail + ' over TLS', transport), 250);
      console.log('Loopback STARTTLS negotiated with certificate and hostname verification before real durable receipt');
    }
  } finally {
    await listener.stop();
  }
  await verifySmtpResponseMetrics(pool);
}
