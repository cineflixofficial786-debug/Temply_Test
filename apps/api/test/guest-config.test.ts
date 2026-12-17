import assert from 'node:assert/strict';
import test from 'node:test';
import { readGuestConfig } from '../src/guest/config.ts';

test('production requires HTTPS unless staging explicitly allows an HTTP loopback origin', () => {
  const base = {
    NODE_ENV: 'production',
    TEMPLY_WEB_ORIGIN: 'http://127.0.0.1:18080',
    TEMPLY_SESSION_TTL_SECONDS: '900',
  };

  assert.throws(() => readGuestConfig(base), /HTTPS web origin/);
  const stage = readGuestConfig({
    ...base,
    TEMPLY_STAGE_ALLOW_HTTP_LOOPBACK_ORIGIN: 'true',
  });
  assert.equal(stage.webOrigin, 'http://127.0.0.1:18080');
  assert.equal(stage.secureCookies, false);
  assert.equal(stage.lifetimeSeconds, 900);
});

test('the staging HTTP exception never accepts a non-loopback origin', () => {
  assert.throws(() => readGuestConfig({
    NODE_ENV: 'production',
    TEMPLY_WEB_ORIGIN: 'http://temply-stage:18080',
    TEMPLY_SESSION_TTL_SECONDS: '900',
    TEMPLY_STAGE_ALLOW_HTTP_LOOPBACK_ORIGIN: 'true',
  }), /HTTPS web origin/);
});

test('development retains its loopback-only HTTP behavior', () => {
  const config = readGuestConfig({
    NODE_ENV: 'development',
    TEMPLY_WEB_ORIGIN: 'http://localhost:8081',
    TEMPLY_SESSION_TTL_SECONDS: '900',
  });
  assert.equal(config.secureCookies, false);
});
