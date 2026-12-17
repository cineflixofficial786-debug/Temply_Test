import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { createApp } from '../src/app.ts';
import { readGuestConfig } from '../src/guest/config.ts';

export async function verifyGuestAuth(pool: Pool) {
  const config = readGuestConfig({
    NODE_ENV: 'production',
    TEMPLY_WEB_ORIGIN: 'https://temply.test',
    TEMPLY_SESSION_TTL_SECONDS: '3600',
  });
  assert.throws(() => readGuestConfig({ NODE_ENV: 'production', TEMPLY_WEB_ORIGIN: 'http://localhost:8081' }));
  const app = createApp(() => pool.query('SELECT 1'), { pool, config });
  try {
    const webCreate = await app.inject({
      method: 'POST', url: '/api/v1/sessions/guest',
      headers: { origin: config.webOrigin },
      payload: { client: 'web' },
    });
    assert.equal(webCreate.statusCode, 201);
    assert.equal(webCreate.headers['cache-control'], 'private, no-store');
    const web = webCreate.json<{ id: string; credential?: string; expiresAt: string }>();
    assert.equal(web.credential, undefined);
    const setCookie = String(webCreate.headers['set-cookie']);
    assert.match(setCookie, /^__Host-temply_guest=[0-9a-f]{64}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=3600; Secure$/);
    const cookie = setCookie.split(';')[0];

    const nativeCreate = await app.inject({
      method: 'POST', url: '/api/v1/sessions/guest', payload: { client: 'native' },
    });
    assert.equal(nativeCreate.statusCode, 201);
    assert.equal(nativeCreate.headers['set-cookie'], undefined);
    const native = nativeCreate.json<{ id: string; credential: string }>();
    assert.notEqual(native.id, web.id);
    assert.match(native.credential, /^[0-9a-f]{64}$/);
    const authorization = 'Bearer ' + native.credential;

    const headers = [
      { cookie },
      { authorization },
    ];
    for (const [index, authHeaders] of headers.entries()) {
      const restore = await app.inject({ method: 'GET', url: '/api/v1/session', headers: authHeaders });
      assert.equal(restore.statusCode, 200);
      assert.equal(restore.json().id, index === 0 ? web.id : native.id);
    }

    const storage = await pool.query<{ credential_hash: Buffer }>(
      'SELECT credential_hash FROM guest_sessions WHERE id = $1', [native.id],
    );
    assert.deepEqual(storage.rows[0].credential_hash, createHash('sha256').update(native.credential).digest());

    for (const badHeaders of [
      { authorization: 'Bearer ' + cookie.split('=')[1] },
      { cookie: '__Host-temply_guest=' + native.credential },
      { cookie, authorization },
      { cookie: cookie + '; ' + cookie },
      { authorization, origin: config.webOrigin },
      { authorization: 'Bearer ' + web.id },
    ]) {
      const unauthorized = await app.inject({ method: 'GET', url: '/api/v1/session', headers: badHeaders });
      assert.equal(unauthorized.statusCode, 401);
    }

    const badOrigin = 'https://cross-site.test';
    for (const [client, origin] of [['web', badOrigin], ['web', undefined], ['native', config.webOrigin]]) {
      const denied = await app.inject({
        method: 'POST', url: '/api/v1/sessions/guest',
        headers: origin ? { origin } : {}, payload: { client },
      });
      assert.equal(denied.statusCode, 403);
    }
    const invalid = await app.inject({
      method: 'POST', url: '/api/v1/sessions/guest',
      payload: { client: 'native', injected: 'unused' },
    });
    assert.equal(invalid.statusCode, 400);
    const csrf = await app.inject({
      method: 'DELETE', url: '/api/v1/session', headers: { cookie, origin: badOrigin },
    });
    assert.equal(csrf.statusCode, 403);
    const revokeWeb = await app.inject({
      method: 'DELETE', url: '/api/v1/session', headers: { cookie, origin: config.webOrigin },
    });
    assert.equal(revokeWeb.statusCode, 204);
    assert.match(String(revokeWeb.headers['set-cookie']), /Max-Age=0/);
    assert.equal((await app.inject({ url: '/api/v1/session', headers: { cookie } })).statusCode, 401);

    await pool.query(
      "UPDATE guest_sessions SET created_at = statement_timestamp() - interval '2 days', expires_at = statement_timestamp() - interval '1 day' WHERE id = $1",
      [native.id],
    );
    assert.equal((await app.inject({ url: '/api/v1/session', headers: { authorization } })).statusCode, 401);

    for (let index = 0; index < 6; index++) {
      const create = await app.inject({
        method: 'POST', url: '/api/v1/sessions/guest', payload: { client: 'native' },
      });
      assert.equal(create.statusCode, 201);
      if (index === 0) {
        const token = create.json<{ credential: string }>().credential;
        const nativeHeaders = { authorization: 'Bearer ' + token };
        const revoked = await app.inject({ method: 'DELETE', url: '/api/v1/session', headers: nativeHeaders });
        assert.equal(revoked.statusCode, 204);
        assert.equal((await app.inject({ url: '/api/v1/session', headers: nativeHeaders })).statusCode, 401);
      }
    }
    const limited = await app.inject({
      method: 'POST', url: '/api/v1/sessions/guest', payload: { client: 'native' },
    });
    assert.equal(limited.statusCode, 429);
    assert.ok(Number(limited.headers['retry-after']) > 0);
    console.log('Guest web/native issuance, restore, CSRF, isolation, expiry, revoke and throttling verified');
  } finally {
    await app.close();
  }
}
