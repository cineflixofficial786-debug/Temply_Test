import assert from 'node:assert/strict';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import type { Pool } from 'pg';
import { createApp } from '../src/app.ts';
import { makeAdminAuth } from '../src/admin/auth.ts';
import { createAdminServer } from '../../admin/src/app.ts';

export async function verifyAdmin(pool: Pool) {
  const issuer = 'https://identity.temply.test';
  const origin = 'https://operations.temply.test';
  const audience = 'temply-ops';
  const keys = await generateKeyPair('RS256');
  const other = await generateKeyPair('RS256');
  const jwk = await exportJWK(keys.publicKey);
  const auth = makeAdminAuth({ issuer, origin, audience }, createLocalJWKSet({ keys: [{ ...jwk, kid: 'local' }] }));

  async function authorization(role: string, options: {
    issuer?: string; audience?: string; mfa?: boolean; expiration?: number; alternativeKey?: boolean;
  } = {}) {
    const now = Math.floor(Date.now() / 1000);
    const token = await new SignJWT({ amr: options.mfa === false ? ['pwd'] : ['mfa'], temply_roles: [role] })
      .setProtectedHeader({ alg: 'RS256', kid: 'local' })
      .setIssuer(options.issuer ?? issuer).setAudience(options.audience ?? audience).setSubject('fixture-operator')
      .setIssuedAt(now - 120).setExpirationTime(now + (options.expiration ?? 400))
      .sign(options.alternativeKey ? other.privateKey : keys.privateKey);
    return 'Bearer ' + token;
  }
  const viewer = await authorization('temply:viewer');
  const operator = await authorization('temply:operator');
  const admin = createApp(() => pool.query('SELECT 1'), undefined, undefined, { pool, auth });
  const { rows: [domain] } = await pool.query<{ id: string }>(
    "INSERT INTO domains (hostname,is_active) VALUES ('admin.temply.test',true) RETURNING id",
  );
  const url = '/api/admin/v1/overview';
  let consoleServer;
  try {
    assert.equal((await admin.inject(url)).statusCode, 401);
    for (const headers of [
      { authorization: 'Bearer ' + 'a'.repeat(64) },
      { authorization: await authorization('temply:operator', { mfa: false }) },
      { authorization: await authorization('temply:operator', { issuer: 'https://other.temply.test' }) },
      { authorization: await authorization('temply:operator', { audience: 'public' }) },
      { authorization: await authorization('temply:operator', { expiration: -60 }) },
      { authorization: await authorization('temply:operator', { alternativeKey: true }) },
      { authorization: await authorization('ordinary-user') },
    ]) assert.equal((await admin.inject({ url, headers })).statusCode, 401);

    const view = await admin.inject({ url, headers: { authorization: viewer } });
    assert.equal(view.statusCode, 200);
    assert.equal(view.headers['cache-control'], 'private, no-store');
    assert.deepEqual(Object.keys(view.json().metrics).sort(), ['activeInboxes', 'failedMail', 'pendingMail', 'pendingPush']);
    const change = '/api/admin/v1/domains/' + domain.id;
    assert.equal((await admin.inject({ method: 'PATCH', url: change, headers: { authorization: viewer, origin }, payload: { enabled: false } })).statusCode, 403);
    assert.equal((await admin.inject({ method: 'PATCH', url: change, headers: { authorization: operator }, payload: { enabled: false } })).statusCode, 403);

    const apiOrigin = await admin.listen({ host: '127.0.0.1', port: 0 });
    const server = createAdminServer({ apiOrigin, origin });
    consoleServer = server;
    await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const consoleUrl = 'http://127.0.0.1:' + address.port;
    assert.equal((await fetch(consoleUrl)).status, 401);
    const dashboard = await fetch(consoleUrl, { headers: { authorization: operator } });
    const html = await dashboard.text();
    assert.equal(dashboard.status, 200);
    assert.match(html, /Service overview/);
    assert.match(html, /admin\.temply\.test/);
    assert.doesNotMatch(html, /fixture-operator|eyJhbGci/);
    assert.match(dashboard.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
    const body = new URLSearchParams({ id: domain.id, enabled: 'false' });
    assert.equal((await fetch(consoleUrl + '/domain', {
      method: 'POST', redirect: 'manual', headers: { authorization: operator }, body,
    })).status, 403);
    assert.equal((await fetch(consoleUrl + '/domain', {
      method: 'POST', redirect: 'manual', headers: { authorization: operator, origin }, body,
    })).status, 303);

    const audit = await admin.inject({ url: '/api/admin/v1/audit', headers: { authorization: viewer } });
    const [entry] = audit.json().entries;
    assert.equal(entry.targetId, domain.id);
    assert.match(entry.actor, /^[a-f0-9]{64}$/);
    assert.equal(entry.previous, true);
    assert.equal(entry.enabled, false);
    console.log('Admin signed identity, MFA, roles, CSRF, callback-free console, aggregate data and transactional audit verified');
  } finally {
    if (consoleServer) {
      consoleServer.close();
      consoleServer.closeAllConnections();
    }
    await admin.close();
  }
}
