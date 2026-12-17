import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { createApp } from '../src/app.ts';
import { readGuestConfig } from '../src/guest/config.ts';
import { readInboxConfig } from '../src/inbox/config.ts';
import { workOnce } from '../../../services/mail-ingress/src/worker.ts';
import { connectSmtpTest, listenSmtpTest } from '../../../services/mail-ingress/test/smtp.integration.ts';

export async function verifyMessageApi(pool: Pool, runDir: string) {
  const root = join(runDir, 'private-attachments');
  const { rows: [domain] } = await pool.query<{ id: string }>(
    "INSERT INTO domains (hostname, is_active) VALUES ('reader.temply.test', true) RETURNING id",
  );
  const guestConfig = readGuestConfig({ TEMPLY_WEB_ORIGIN: 'https://temply.test' });
  const app = createApp(() => pool.query('SELECT 1'), { config: guestConfig, pool }, {
    config: readInboxConfig({}), guestConfig, pool, attachmentRoot: root,
  });
  try {
    async function session() {
      const result = await app.inject({ method: 'POST', url: '/api/v1/sessions/guest', payload: { client: 'native' } });
      assert.equal(result.statusCode, 201);
      return { authorization: 'Bearer ' + result.json<{ credential: string }>().credential };
    }
    const owner = await session();
    const outsider = await session();
    const created = await app.inject({
      method: 'POST', url: '/api/v1/inboxes', headers: owner,
      payload: { domainId: domain.id, localPart: 'reader' },
    });
    assert.equal(created.statusCode, 201);
    const inbox = created.json<{ id: string; address: string }>();

    const bytes = Buffer.from('Private test attachment.');
    const fixture = [
      'From: Test Sender <sender@sender.test>',
      'To: unrelated@other.test',
      'Subject: Verify your application',
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="demo"',
      '', '--demo', 'Content-Type: text/plain; charset=utf-8',
      '', 'Your verification code is 482 913.',
      '--demo', 'Content-Type: text/plain; name="document.txt"',
      'Content-Disposition: attachment; filename="document.txt"', 'Content-Transfer-Encoding: base64',
      '', bytes.toString('base64'), '--demo--', '',
    ].join('\r\n');

    const listener = await listenSmtpTest(pool, { maxMessageBytes: 1024 * 1024, maxJobs: 100 });
    try {
      const smtp = await connectSmtpTest(listener.port);
      try {
        assert.equal(await smtp.command('MAIL FROM:<envelope@sender.test>'), 250);
        assert.equal(await smtp.command('RCPT TO:<' + inbox.address + '>'), 250);
        assert.equal(await smtp.command('DATA'), 354);
        assert.equal(await smtp.command(fixture + '.'), 250);
      } finally { smtp.close(); }
    } finally { await listener.stop(); }
    assert.equal(await workOnce(pool, root), 'processed');

    const { rows: [actual] } = await pool.query<{ id: string }>(
      "UPDATE messages SET received_at = '2026-01-01T12:00:00.123600Z' WHERE inbox_id = $1 RETURNING id", [inbox.id],
    );
    const { rows: [older] } = await pool.query<{ id: string }>(
      "INSERT INTO messages (inbox_id, delivery_key, received_at) VALUES ($1, $2, '2026-01-01T12:00:00.123500Z') RETURNING id",
      [inbox.id, randomBytes(32)],
    );
    const messages = '/api/v1/inboxes/' + inbox.id + '/messages';
    const list = await app.inject({ url: messages + '?limit=1', headers: owner });
    assert.equal(list.statusCode, 200);
    const first = list.json<{ messages: { id: string; attachmentCount: number; bodyText?: string }[]; nextCursor: string }>();
    assert.equal(first.messages[0].id, actual.id);
    assert.equal(first.messages[0].attachmentCount, 1);
    assert.equal(first.messages[0].bodyText, undefined);
    const next = await app.inject({ url: messages + '?limit=1&cursor=' + first.nextCursor, headers: owner });
    assert.equal(next.statusCode, 200);
    assert.equal(next.json().messages[0].id, older.id);
    assert.equal(next.json().nextCursor, null);
    assert.equal((await app.inject({ url: messages + '?cursor=invalid', headers: owner })).statusCode, 400);
    assert.equal((await app.inject({ url: messages + '?limit=51', headers: owner })).statusCode, 400);
    assert.equal((await app.inject({ url: messages, headers: outsider })).statusCode, 404);

    const url = messages + '/' + actual.id;
    const detail = await app.inject({ url, headers: owner });
    assert.equal(detail.statusCode, 200);
    assert.equal(detail.json().otp, '482913');
    assert.match(detail.json().bodyText, /Your verification code/);
    assert.equal(detail.json().readAt, null);
    const attachment = detail.json<{ attachments: { id: string; filename: string; storageKey?: string }[] }>().attachments[0];
    assert.equal(attachment.filename, 'document.txt');
    assert.equal(attachment.storageKey, undefined);

    for (const method of ['GET', 'PATCH', 'DELETE'] as const) {
      const response = await app.inject({
        method, url, headers: outsider, ...(method === 'PATCH' ? { payload: { isRead: true } } : {}),
      });
      assert.equal(response.statusCode, 404);
    }
    const read = await app.inject({ method: 'PATCH', url, headers: owner, payload: { isRead: true } });
    assert.equal(read.statusCode, 200);
    assert.ok(read.json().readAt);
    const unread = await app.inject({ method: 'PATCH', url, headers: owner, payload: { isRead: false } });
    assert.equal(unread.json().readAt, null);

    const download = '/api/v1/attachments/' + attachment.id;
    assert.equal((await app.inject({ url: download, headers: outsider })).statusCode, 404);
    const file = await app.inject({ url: download, headers: owner });
    assert.equal(file.statusCode, 200);
    assert.deepEqual(file.rawPayload, bytes);
    assert.equal(file.headers['cache-control'], 'private, no-store');
    assert.equal(file.headers['content-type'], 'application/octet-stream');
    assert.match(String(file.headers['content-disposition']), /^attachment; filename="document.txt"/);
    assert.equal(file.headers['x-content-type-options'], 'nosniff');

    const { rows: [metadata] } = await pool.query<{ storage_key: string; sha256: Buffer }>(
      'SELECT storage_key, sha256 FROM attachments WHERE id = $1', [attachment.id],
    );
    assert.deepEqual(metadata.sha256, createHash('sha256').update(bytes).digest());
    const path = join(root, metadata.storage_key);
    await writeFile(path, Buffer.alloc(bytes.length, 120));
    assert.equal((await app.inject({ url: download, headers: owner })).statusCode, 503);
    await writeFile(path, bytes);

    await pool.query("UPDATE inboxes SET created_at = now() - interval '2 days', expires_at = now() - interval '1 day' WHERE id = $1", [inbox.id]);
    assert.equal((await app.inject({ url: messages, headers: owner })).statusCode, 410);
    assert.equal((await app.inject({ url: download, headers: owner })).statusCode, 404);
    await pool.query("UPDATE inboxes SET expires_at = now() + interval '30 minutes' WHERE id = $1", [inbox.id]);

    const removed = await app.inject({ method: 'DELETE', url, headers: owner });
    assert.equal(removed.statusCode, 204);
    assert.equal((await app.inject({ url, headers: owner })).statusCode, 404);
    assert.equal((await app.inject({ url: download, headers: owner })).statusCode, 404);
    console.log('Guest-to-local-SMTP-to-reader, microsecond cursor, ownership, OTP, integrity and delete verified');
  } finally {
    await app.close();
  }
}
