import assert from 'node:assert/strict';
import test from 'node:test';
import { readInboxConfig } from '../src/inbox/config.ts';

test('native inbox defaults match the 60-minute, 24-hour, 10-minute policy', () => {
  assert.deepEqual(readInboxConfig({ NODE_ENV: 'development' }), {
    lifetimeSeconds: 3600,
    maxLifetimeSeconds: 86400,
    extensionSeconds: 600,
  });
});
