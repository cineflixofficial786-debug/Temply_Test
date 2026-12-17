import assert from 'node:assert/strict';
import test from 'node:test';
import { expoPushProvider } from '../src/push-provider.ts';

test('push notifications use native action category with generic preview and ID-only payload', async () => {
  let request: Record<string, unknown> | undefined;
  const provider = expoPushProvider('stage-token', async (_input, init) => {
    request = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return Response.json({ data: [{ status: 'ok', id: 'ticket' }] });
  });
  const result = await provider.send('ExponentPushToken[1234567890]', { inboxId: 'inbox-id', messageId: 'message-id' });
  assert.equal(result.status, 'sent');
  assert.equal(request?.categoryId, 'temply.message');
  assert.equal(request?.body, 'You have new mail.');
  assert.deepEqual(request?.data, { type: 'temply.message', inboxId: 'inbox-id', messageId: 'message-id' });
  assert.equal(JSON.stringify(request).includes('otp'), false);
});
