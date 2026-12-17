import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { enqueueMail, parseRecipient } from '../src/queue.ts';
import { workOnce } from '../src/worker.ts';
import { connectSmtpTest, listenSmtpTest } from './smtp.integration.ts';

function multipart() {
  return [
    'From: =?UTF-8?Q?Jos=C3=A9?= <header@sender.test>',
    'To: unrelated@other.test',
    'Subject: =?UTF-8?B?' + Buffer.from('Olá 🌿').toString('base64') + '?=',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="outer"',
    '', '--outer', 'Content-Type: multipart/alternative; boundary="inner"',
    '', '--inner', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64',
    '', Buffer.from('Olá from the local SMTP pipeline.').toString('base64'),
    '--inner', 'Content-Type: text/html; charset=utf-8',
    '', '<p>Olá <strong>inbox</strong><img src="https://tracking.test/pixel"><script>discard()</script></p>',
    '<a href="javascript:discard()">Invalid</a><a href="https://docs.test/">Docs</a>',
    '--inner--',
    '--outer', 'Content-Type: text/plain; name="notes.txt"',
    'Content-Disposition: attachment; filename="../notes.txt"', 'Content-Transfer-Encoding: base64',
    '', Buffer.from('Test document.').toString('base64'),
    '--outer', 'Content-Type: application/pdf; name="fake.pdf"',
    'Content-Disposition: attachment; filename="fake.pdf"', 'Content-Transfer-Encoding: base64',
    '', Buffer.from('Invalid PDF signature').toString('base64'),
    '--outer--', '',
  ].join('\r\n');
}

export async function verifyMime(pool: Pool, runDir: string) {
  const root = join(runDir, 'private-attachments');
  const policy = { maxJobs: 100, maxBytes: 32 * 1024 * 1024 };
  for (let index = 0; index < 5; index++) if (await workOnce(pool, root) === 'empty') break;

  const { rows: [session] } = await pool.query<{ id: string }>(
    "INSERT INTO guest_sessions (credential_hash, channel, expires_at) VALUES ($1, 'native', now() + interval '1 hour') RETURNING id",
    [randomBytes(32)],
  );
  const { rows: [domain] } = await pool.query<{ id: string }>(
    "INSERT INTO domains (hostname, is_active) VALUES ('mime.temply.test', true) RETURNING id",
  );
  const createInbox = async (part: string) => (await pool.query<{ id: string }>(`
    INSERT INTO inboxes (session_id, domain_id, local_part, expires_at)
    VALUES ($1, $2, $3, now() + interval '30 minutes') RETURNING id`, [session.id, domain.id, part])).rows[0];
  const primary = await createInbox('mailbox');
  const expired = await createInbox('expire-later');
  const recipient = parseRecipient('mailbox@mime.temply.test');
  const expiredRecipient = parseRecipient('expire-later@mime.temply.test');
  assert.ok(recipient && expiredRecipient);
  const raw = multipart();
  const sender = 'test-envelope@sender.test';

  const listener = await listenSmtpTest(pool, { maxJobs: 100, maxMessageBytes: 1024 * 1024 });
  try {
    const smtp = await connectSmtpTest(listener.port);
    try {
      assert.equal(await smtp.command('MAIL FROM:<' + sender + '>'), 250);
      assert.equal(await smtp.command('RCPT TO:<mailbox@mime.temply.test>'), 250);
      assert.equal(await smtp.command('DATA'), 354);
      assert.equal(await smtp.command(raw + '.'), 250);
    } finally { smtp.close(); }
  } finally { await listener.stop(); }

  const racing = await Promise.all([workOnce(pool, root), workOnce(pool, root)]);
  assert.deepEqual(racing.sort(), ['empty', 'processed']);
  const { rows: [message] } = await pool.query(
    'SELECT * FROM messages WHERE inbox_id = $1', [primary.id],
  );
  assert.equal(message.envelope_from, sender);
  assert.equal(message.sender_address, 'header@sender.test');
  assert.equal(message.sender_name, 'José');
  assert.equal(message.subject, 'Olá 🌿');
  assert.match(message.body_text, /Olá from the local SMTP pipeline/);
  assert.match(message.sanitized_html, /<strong>inbox<\/strong>/);
  assert.match(message.sanitized_html, /https:\/\/docs\.test\//);
  assert.doesNotMatch(message.sanitized_html, /tracking|javascript|<img|<script|discard\(/);

  const { rows: attachments } = await pool.query('SELECT * FROM attachments WHERE message_id = $1', [message.id]);
  assert.equal(attachments.length, 1);
  assert.equal(attachments[0].filename, 'notes.txt');
  assert.equal(attachments[0].media_type, 'text/plain');
  const bytes = await readFile(join(root, attachments[0].storage_key));
  assert.equal(bytes.toString(), 'Test document.');
  assert.deepEqual(createHash('sha256').update(bytes).digest(), attachments[0].sha256);
  assert.deepEqual(await readdir(root), [attachments[0].storage_key]);

  const processed = await pool.query(
    'SELECT status, raw_mime, failure_code FROM ingress_jobs WHERE inbox_id = $1', [primary.id],
  );
  assert.deepEqual(processed.rows, [{ status: 'processed', raw_mime: null, failure_code: null }]);

  await enqueueMail(pool, [expiredRecipient], sender, Buffer.from(raw), policy);
  await pool.query('UPDATE inboxes SET revoked_at = now() WHERE id = $1', [expired.id]);
  assert.equal(await workOnce(pool, root), 'discarded');
  const discarded = await pool.query(
    'SELECT status, raw_mime, failure_code FROM ingress_jobs WHERE inbox_id = $1', [expired.id],
  );
  assert.deepEqual(discarded.rows, [{ status: 'discarded', raw_mime: null, failure_code: 'RECIPIENT_UNAVAILABLE' }]);
  assert.equal((await pool.query('SELECT 1 FROM messages WHERE inbox_id = $1', [expired.id])).rowCount, 0);

  const retryFixture = Buffer.from('From: sender@sender.test\r\nSubject: Retry\r\n\r\nWorker retry.');
  await enqueueMail(pool, [recipient], sender, retryFixture, policy);
  const blocker = await pool.connect();
  try {
    await blocker.query('BEGIN');
    await blocker.query('LOCK TABLE messages IN ACCESS EXCLUSIVE MODE');
    assert.equal(await workOnce(pool, root), 'retry');
  } finally {
    try { await blocker.query('ROLLBACK'); } finally { blocker.release(); }
  }
  assert.equal(await workOnce(pool, root), 'empty');
  await pool.query("UPDATE ingress_jobs SET available_at = clock_timestamp() WHERE status = 'pending'");
  assert.equal(await workOnce(pool, root), 'processed');
  const retried = await pool.query(
    "SELECT status, attempt_count, raw_mime FROM ingress_jobs WHERE inbox_id = $1 AND attempt_count > 1", [primary.id],
  );
  assert.deepEqual(retried.rows, [{ status: 'processed', attempt_count: 2, raw_mime: null }]);

  await enqueueMail(pool, [recipient], sender, Buffer.alloc(1024 * 1024 + 1), policy);
  assert.equal(await workOnce(pool, root), 'dead');
  const dead = await pool.query("SELECT status, raw_mime, failure_code FROM ingress_jobs WHERE status = 'dead'");
  assert.deepEqual(dead.rows, [{ status: 'dead', raw_mime: null, failure_code: 'INVALID_MIME' }]);
  console.log('Multipart SMTP to worker, Unicode, envelope isolation, safe HTML, private attachment, retry and terminal cleanup verified');
}
