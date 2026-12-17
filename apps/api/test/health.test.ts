import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.ts';

test('liveness is separate from database readiness and errors expose no details', async (t) => {
  let available = false;
  const app = createApp(async () => {
    if (!available) throw new Error('private database details');
  });
  t.after(() => app.close());

  const live = await app.inject('/health/live');
  assert.equal(live.statusCode, 200);
  assert.equal(live.headers['cache-control'], 'no-store');

  const unavailable = await app.inject('/health/ready');
  assert.equal(unavailable.statusCode, 503);
  assert.deepEqual(unavailable.json(), { status: 'unavailable' });

  available = true;
  const ready = await app.inject('/health/ready');
  assert.equal(ready.statusCode, 200);
  assert.deepEqual(ready.json(), { status: 'ready' });
});
