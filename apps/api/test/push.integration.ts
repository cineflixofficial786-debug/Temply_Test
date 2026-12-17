import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Pool } from 'pg';
import { createApp } from '../src/app.ts';
import { readInboxConfig } from '../src/inbox/config.ts';
import { readGuestConfig } from '../src/guest/config.ts';
import { expoPushProvider } from '../../../services/mail-ingress/src/push-provider.ts';
import { workPushOnce } from '../../../services/mail-ingress/src/push-worker.ts';

export async function verifyPush(pool: Pool) {
  const guestConfig = readGuestConfig({ TEMPLY_WEB_ORIGIN: 'https://temply.test' });
  const app = createApp(() => pool.query('SELECT 1'), { config: guestConfig, pool }, {
    config: readInboxConfig({}), guestConfig, pool,
  });
  try {
    const session = async () => {
      const result = await app.inject({ method: 'POST', url: '/api/v1/sessions/guest', payload: { client: 'native' } });
      assert.equal(result.statusCode, 201);
      return { authorization: 'Bearer ' + result.json().credential };
    };
    const owner = await session();
    const outsider = await session();
    const web = await app.inject({ method: 'POST', url: '/api/v1/sessions/guest',
      headers: { origin: guestConfig.webOrigin }, payload: { client: 'web' } });
    const token = 'ExponentPushToken[FixtureUniqueToken98765]';
    const register = (headers: Record<string, string>) => app.inject({
      method: 'POST', url: '/api/v1/devices', headers, payload: { token, platform: 'android' },
    });
    assert.equal((await register({ cookie: String(web.headers['set-cookie']).split(';')[0] })).statusCode, 403);
    const registered = await register(owner);
    assert.equal(registered.statusCode, 201);
    const first = registered.json<{ id: string; platform: string; enabled: boolean; token?: string }>();
    assert.equal(first.token, undefined);
    assert.equal((await register(owner)).json().id, first.id);
    assert.equal((await register(outsider)).statusCode, 409);
    const deviceUrl = '/api/v1/devices/' + first.id;
    assert.equal((await app.inject({ method: 'DELETE', url: deviceUrl, headers: outsider })).statusCode, 404);

    const { rows: [domain] } = await pool.query<{ id: string }>(
      "INSERT INTO domains (hostname,is_active) VALUES ('push.temply.test',true) RETURNING id",
    );
    const created = await app.inject({
      method: 'POST', url: '/api/v1/inboxes', headers: owner, payload: { domainId: domain.id },
    });
    assert.equal(created.statusCode, 201);
    const inboxId = created.json().id;
    const message = () => pool.query<{ id: string }>(`
      INSERT INTO messages (inbox_id, delivery_key, subject, body_text)
      VALUES ($1, $2, 'Private subject', 'Private body and OTP 123456') RETURNING id`,
    [inboxId, randomBytes(32)]);
    const { rows: [incoming] } = await message();

    let sends = 0;
    let invalid = false;
    const provider = expoPushProvider('local-fixture-access', async (input, init) => {
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer local-fixture-access');
      const url = String(input);
      const payload = JSON.parse(String(init?.body));
      if (url.endsWith('/getReceipts')) {
        assert.deepEqual(payload, { ids: ['fixture-ticket'] });
        return Response.json({ data: { 'fixture-ticket': { status: 'ok' } } });
      }
      sends++;
      assert.equal(payload.to, token);
      assert.equal(payload.title, 'Temply');
      assert.equal(payload.body, 'You have new mail.');
      assert.equal(payload.data.inboxId, inboxId);
      assert.doesNotMatch(JSON.stringify(payload), /Private subject|Private body|123456/);
      if (sends === 1) return new Response(null, { status: 429 });
      if (invalid) return Response.json({ data: { status: 'error', details: { error: 'DeviceNotRegistered' } } });
      assert.equal(payload.data.messageId, incoming.id);
      return Response.json({ data: { status: 'ok', id: 'fixture-ticket' } });
    });

    assert.equal(await workPushOnce(pool, provider), 'retry');
    assert.equal(await workPushOnce(pool, provider), 'empty');
    await pool.query("UPDATE push_jobs SET available_at = clock_timestamp() WHERE device_id = $1 AND state = 'pending'", [first.id]);
    assert.equal(await workPushOnce(pool, provider), 'receipt');
    assert.equal(await workPushOnce(pool, provider), 'empty');
    await pool.query("UPDATE push_jobs SET available_at = clock_timestamp() WHERE device_id = $1 AND state = 'receipt'", [first.id]);
    assert.equal(await workPushOnce(pool, provider), 'sent');
    assert.equal(sends, 2);

    invalid = true;
    await message();
    assert.equal(await workPushOnce(pool, provider), 'failed');
    const after = await pool.query('SELECT enabled, token FROM devices WHERE id = $1', [first.id]);
    assert.deepEqual(after.rows, [{ enabled: false, token: null }]);
    assert.equal((await register(owner)).statusCode, 201);

    await message();
    assert.equal((await app.inject({ method: 'DELETE', url: deviceUrl, headers: owner })).statusCode, 204);
    assert.equal(await workPushOnce(pool, provider), 'discarded');
    assert.equal(sends, 3);
    console.log('Native-scoped registration, privacy-safe notification payload, receipts, backoff and invalid-token handling verified');
  } finally {
    await app.close();
  }
}
