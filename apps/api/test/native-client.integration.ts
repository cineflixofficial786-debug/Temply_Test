import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { createApiClient } from '@temply/api-client';
import { createApp } from '../src/app.ts';
import { readGuestConfig } from '../src/guest/config.ts';
import { readInboxConfig } from '../src/inbox/config.ts';
import { connectSmtpTest, listenSmtpTest } from '../../../services/mail-ingress/test/smtp.integration.ts';
import { workOnce } from '../../../services/mail-ingress/src/worker.ts';

export async function verifyNativeTransport(pool: Pool, runDir: string) {
  const root = join(runDir, 'private-attachments');
  await pool.query("INSERT INTO domains (hostname, is_active) VALUES ('aaa-native.temply.test', true)");
  const guestConfig = readGuestConfig({});
  const api = createApp(() => pool.query('SELECT 1'), { pool, config: guestConfig }, {
    pool, config: readInboxConfig({}), guestConfig, attachmentRoot: root,
  });
  try {
    const origin = await api.listen({ host: '127.0.0.1', port: 0 });
    let credential: string | null = null;
    const storage = {
      read: async () => credential,
      write: async (value: string) => { credential = value; },
      clear: async () => { credential = null; },
    };
    const client = createApiClient({ mode: 'native', origin, storage, allowInsecureHttp: true });
    assert.equal(await client.restoreSession(), null);
    const guest = await client.createGuest();
    const restored = createApiClient({ mode: 'native', origin, storage, allowInsecureHttp: true });
    assert.deepEqual(await restored.restoreSession(), guest);
    const domain = (await restored.listDomains()).domains.find((entry) => entry.hostname === 'aaa-native.temply.test');
    assert.ok(domain);
    const inbox = await restored.createInbox({ domainId: domain.id });
    const extended = await restored.extendInbox(inbox.id);
    assert.ok(Date.parse(extended.expiresAt) > Date.parse(inbox.expiresAt));

    const listener = await listenSmtpTest(pool, { maxMessageBytes: 1024 * 1024, maxJobs: 100 });
    try {
      const smtp = await connectSmtpTest(listener.port);
      try {
        assert.equal(await smtp.command('MAIL FROM:<native@sender.test>'), 250);
        assert.equal(await smtp.command('RCPT TO:<' + inbox.address + '>'), 250);
        assert.equal(await smtp.command('DATA'), 354);
        assert.equal(await smtp.command([
          'Subject: Native API delivery', 'From: Native Fixture <native@sender.test>',
          'To: unrelated@other.test', '', 'Your one-time password is 694732.', '.',
        ].join('\r\n')), 250);
      } finally { smtp.close(); }
    } finally { await listener.stop(); }
    assert.equal(await workOnce(pool, root), 'processed');
    const messages = await restored.listMessages(inbox.id);
    assert.equal(messages.messages[0].subject, 'Native API delivery');
    const detail = await restored.getMessage(inbox.id, messages.messages[0].id);
    assert.equal(detail.otp, '694732');
    assert.equal(detail.senderAddress, 'native@sender.test');
    assert.ok((await restored.markMessage(inbox.id, detail.id, true)).readAt);
    await restored.deleteMessage(inbox.id, detail.id);
    await restored.deleteInbox(inbox.id);
    await restored.revokeSession();
    assert.equal(credential, null);
    assert.equal(await restored.restoreSession(), null);
    console.log('Native-mode client used actual HTTP and SMTP for restore, receive, read, extension and revocation');
  } finally {
    await api.close();
  }
}
