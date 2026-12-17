import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { createApp } from '../src/app.ts';
import { readGuestConfig } from '../src/guest/config.ts';
import { readInboxConfig } from '../src/inbox/config.ts';
import { generateFriendlyLocalPart } from '../src/inbox/store.ts';

type InboxResponse = { id: string; address: string; expiresAt: string; serverNow: string; domainId: string };
const base = '/api/v1';

export async function verifyInboxes(pool: Pool) {
  const { rows: [domain] } = await pool.query<{ id: string }>(
    "INSERT INTO domains (hostname, is_active) VALUES ('mail.temply.test', true) RETURNING id",
  );
  const { rows: [disabled] } = await pool.query<{ id: string }>(
    "INSERT INTO domains (hostname) VALUES ('disabled.temply.test') RETURNING id",
  );
  const { rows: [productionDomain] } = await pool.query<{ id: string }>(
    "INSERT INTO domains (hostname, is_active) VALUES ('temply.top', true) RETURNING id",
  );
  const guestConfig = readGuestConfig({
    TEMPLY_WEB_ORIGIN: 'https://temply.test', TEMPLY_SESSION_TTL_SECONDS: '86400',
  });
  const config = readInboxConfig({
    TEMPLY_INBOX_TTL_SECONDS: '3600', TEMPLY_INBOX_MAX_TTL_SECONDS: '86400', TEMPLY_INBOX_EXTEND_SECONDS: '600',
  });
  const generatedCandidates = ['first-inbox', 'bright-otter-391', 'first-inbox', 'swift-owl-482'];
  config.addressGenerator = () => generatedCandidates.shift() ?? generateFriendlyLocalPart();
  const app = createApp(() => pool.query('SELECT 1'), { config: guestConfig, pool }, { config, guestConfig, pool });
  try {
    const native = await app.inject({
      method: 'POST', url: base + '/sessions/guest', payload: { client: 'native' },
    });
    assert.equal(native.statusCode, 201);
    const nativeHeaders = { authorization: 'Bearer ' + native.json<{ credential: string }>().credential };
    const browser = await app.inject({
      method: 'POST', url: base + '/sessions/guest',
      headers: { origin: guestConfig.webOrigin }, payload: { client: 'web' },
    });
    assert.equal(browser.statusCode, 201);
    const cookie = String(browser.headers['set-cookie']).split(';')[0];
    const webHeaders = { cookie, origin: guestConfig.webOrigin };

    assert.equal((await app.inject(base + '/domains')).statusCode, 401);
    const domains = await app.inject({ url: base + '/domains', headers: nativeHeaders });
    assert.equal(domains.statusCode, 200);
    const ids = domains.json<{ domains: { id: string }[] }>().domains.map(({ id }) => id);
    assert.ok(ids.includes(domain.id));
    assert.ok(!ids.includes(disabled.id));

    for (const localPart of ['abuse', 'postmaster']) {
      const reserved = await app.inject({
        method: 'POST', url: base + '/inboxes', headers: nativeHeaders,
        payload: { domainId: productionDomain.id, localPart },
      });
      assert.equal(reserved.statusCode, 409);
      assert.equal(reserved.json().code, 'RESERVED_ADDRESS');
    }

    const malformed = await app.inject({
      method: 'POST', url: base + '/inboxes', headers: nativeHeaders,
      payload: { domainId: domain.id, localPart: 'with-newline\n' },
    });
    assert.equal(malformed.statusCode, 400);
    const unavailable = await app.inject({
      method: 'POST', url: base + '/inboxes', headers: nativeHeaders, payload: { domainId: disabled.id },
    });
    assert.equal(unavailable.statusCode, 409);
    assert.equal(unavailable.json().code, 'DOMAIN_UNAVAILABLE');

    const create = () => app.inject({
      method: 'POST', url: base + '/inboxes', headers: nativeHeaders,
      payload: { domainId: domain.id, localPart: 'first-inbox' },
    });
    const concurrent = await Promise.all([create(), create()]);
    assert.deepEqual(concurrent.map(({ statusCode }) => statusCode).sort(), [201, 409]);
    const first = concurrent.find(({ statusCode }) => statusCode === 201)!.json<InboxResponse>();
    assert.equal(first.address, 'first-inbox@mail.temply.test');
    assert.equal(Date.parse(first.expiresAt) - Date.parse(first.serverNow), 3_600_000);
    const firstUrl = base + '/inboxes/' + first.id;

    for (const method of ['GET', 'PATCH', 'DELETE'] as const) {
      const response = await app.inject({
        method, url: firstUrl, headers: webHeaders, ...(method === 'PATCH' ? { payload: {} } : {}),
      });
      assert.equal(response.statusCode, 404);
      assert.equal(response.headers['cache-control'], 'private, no-store');
    }
    const originDenied = await app.inject({
      method: 'POST', url: base + '/inboxes', headers: { cookie }, payload: {},
    });
    assert.equal(originDenied.statusCode, 403);
    const collision = await app.inject({
      method: 'POST', url: base + '/inboxes', headers: webHeaders,
      payload: { domainId: domain.id, localPart: 'first-inbox' },
    });
    assert.equal(collision.statusCode, 409);
    assert.equal(collision.json().code, 'ADDRESS_UNAVAILABLE');
    const webInbox = await app.inject({
      method: 'POST', url: base + '/inboxes', headers: webHeaders,
      payload: { domainId: domain.id, localPart: 'second-inbox', lifetimeSeconds: 600 },
    });
    assert.equal(webInbox.statusCode, 201);
    const tenMinuteInbox = webInbox.json<InboxResponse>();
    assert.equal(Date.parse(tenMinuteInbox.expiresAt) - Date.parse(tenMinuteInbox.serverNow), 600_000);
    const rejectedLifetime = await app.inject({ method: 'POST', url: base + '/inboxes', headers: webHeaders,
      payload: { domainId: domain.id, localPart: 'bad-lifetime', lifetimeSeconds: 601 } });
    assert.equal(rejectedLifetime.statusCode, 400);
    const secondNative = await app.inject({ method: 'POST', url: base + '/sessions/guest', payload: { client: 'native' } });
    const secondNativeHeaders = { authorization: 'Bearer ' + secondNative.json<{ credential: string }>().credential };
    const thirtyMinute = await app.inject({ method: 'POST', url: base + '/inboxes', headers: secondNativeHeaders,
      payload: { domainId: domain.id, lifetimeSeconds: 1800 } });
    assert.equal(thirtyMinute.statusCode, 201);
    const thirtyMinuteInbox = thirtyMinute.json<InboxResponse>();
    assert.match(thirtyMinuteInbox.address, /^[a-z]+-[a-z]+-\d{3}@mail\.temply\.test$/);
    assert.equal(thirtyMinuteInbox.address, 'bright-otter-391@mail.temply.test', 'a collided generated name is retried');
    assert.equal(Date.parse(thirtyMinuteInbox.expiresAt) - Date.parse(thirtyMinuteInbox.serverNow), 1_800_000);

    const changeCollision = await app.inject({
      method: 'PATCH', url: firstUrl, headers: nativeHeaders, payload: { localPart: 'second-inbox' },
    });
    assert.equal(changeCollision.statusCode, 409);
    assert.equal((await app.inject({ url: firstUrl, headers: nativeHeaders })).statusCode, 200);

    const extension = await app.inject({ method: 'POST', url: firstUrl + '/extend', headers: nativeHeaders });
    assert.equal(extension.statusCode, 200);
    assert.equal(Date.parse(extension.json().expiresAt) - Date.parse(first.expiresAt), 600_000,
      'production policy extends an inbox by exactly 10 minutes');
    await pool.query(
      "UPDATE inboxes SET expires_at = created_at + interval '24 hours' WHERE id = $1", [first.id],
    );
    const bounded = await app.inject({ method: 'POST', url: firstUrl + '/extend', headers: nativeHeaders });
    assert.equal(bounded.statusCode, 409);
    assert.equal(bounded.json().code, 'EXTENSION_LIMIT');

    const change = await app.inject({
      method: 'PATCH', url: firstUrl, headers: nativeHeaders, payload: { lifetimeSeconds: 7200 },
    });
    assert.equal(change.statusCode, 200);
    const replacement = change.json<InboxResponse>();
    assert.notEqual(replacement.id, first.id);
    assert.match(replacement.address, /^[a-z]+-[a-z]+-\d{3}@mail\.temply\.test$/);
    assert.equal(replacement.address, 'swift-owl-482@mail.temply.test', 'a collided generated name is retried');
    assert.equal(Date.parse(replacement.expiresAt) - Date.parse(replacement.serverNow), 7_200_000);
    assert.equal((await app.inject({ url: firstUrl, headers: nativeHeaders })).statusCode, 410);
    const listed = await app.inject({ url: base + '/inboxes', headers: nativeHeaders });
    assert.deepEqual(listed.json().inboxes.map(({ id }: InboxResponse) => id), [replacement.id]);

    const removed = await app.inject({
      method: 'DELETE', url: base + '/inboxes/' + replacement.id, headers: nativeHeaders,
    });
    assert.equal(removed.statusCode, 204);
    const reclaimed = await create();
    assert.equal(reclaimed.statusCode, 409);
    assert.equal(reclaimed.json().code, 'ADDRESS_UNAVAILABLE');

    const webId = webInbox.json<InboxResponse>().id;
    await pool.query(
      "UPDATE inboxes SET created_at = now() - interval '2 days', expires_at = now() - interval '1 day' WHERE id = $1",
      [webId],
    );
    const gone = await app.inject({ url: base + '/inboxes/' + webId, headers: webHeaders });
    assert.equal(gone.statusCode, 410);
    const empty = await app.inject({ url: base + '/inboxes', headers: webHeaders });
    assert.deepEqual(empty.json().inboxes, []);

    // Two successful allocations already exist in this native session's rolling window.
    for (let index = 0; index < 6; index++) {
      const allocated = await app.inject({
        method: 'POST', url: base + '/inboxes', headers: nativeHeaders,
        payload: { domainId: domain.id },
      });
      assert.equal(allocated.statusCode, 201);
      const deleted = await app.inject({
        method: 'DELETE', url: base + '/inboxes/' + allocated.json<InboxResponse>().id, headers: nativeHeaders,
      });
      assert.equal(deleted.statusCode, 204);
    }
    const limited = await app.inject({
      method: 'POST', url: base + '/inboxes', headers: nativeHeaders, payload: { domainId: domain.id },
    });
    assert.equal(limited.statusCode, 429);
    console.log('Domain filtering, inbox allocation, ownership, expiry, replacement rollback, quotas and extension verified');
  } finally {
    await app.close();
  }
}
