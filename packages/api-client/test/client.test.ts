import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { ApiError, createApiClient, parseInboxEvent } from '../src/index.ts';
import { addressChoiceSchema } from '@temply/contracts';

const expiresAt = '2026-11-28T17:00:00.000Z';
const credential = 'ab'.repeat(32);

test('web guest and mutations use same-origin cookies with validated data', async () => {
  const session = { id: randomUUID(), expiresAt };
  const calls: { path: string; init?: RequestInit }[] = [];
  const web = createApiClient({
    mode: 'web', fetch: async (input, init) => {
      calls.push({ path: String(input), init });
      if (init?.method === 'DELETE') return new Response(null, { status: 204 });
      return Response.json(session, { status: 201 });
    },
  });
  assert.deepEqual(await web.createGuest(), session);
  assert.equal(calls[0].path, '/api/v1/sessions/guest');
  assert.equal(calls[0].init?.body, '{"client":"web"}');
  assert.equal(calls[0].init?.credentials, 'same-origin');
  assert.equal(new Headers(calls[0].init?.headers).get('authorization'), null);
  assert.equal(calls[0].init?.cache, 'no-store');
  assert.throws(() => web.createInbox({ localPart: 'name\n' }));
  assert.doesNotThrow(() => addressChoiceSchema.parse({ lifetimeSeconds: 600 }));
  assert.throws(() => addressChoiceSchema.parse({ lifetimeSeconds: 601 }));
  assert.throws(() => web.listMessages(randomUUID(), { limit: 51 }));
  assert.throws(() => web.getInbox('../../session'));
  await web.revokeSession();
  assert.equal(calls[1].path, '/api/v1/session');
});

test('native credentials stay in injected storage and Authorization', async () => {
  let stored: string | null = null;
  const session = { id: randomUUID(), expiresAt };
  const native = createApiClient({
    mode: 'native', origin: 'https://temply.test',
    storage: {
      read: async () => stored,
      write: async (value) => { stored = value; },
      clear: async () => { stored = null; },
    },
    fetch: async (input, init) => {
      const url = new URL(String(input));
      assert.equal(url.origin, 'https://temply.test');
      assert.equal(url.search.includes(credential), false);
      const auth = new Headers(init?.headers).get('authorization');
      if (url.pathname === '/api/v1/sessions/guest') {
        assert.equal(auth, null);
        return Response.json({ ...session, credential }, { status: 201 });
      }
      assert.equal(auth, 'Bearer ' + credential);
      if (init?.method === 'DELETE') return new Response(null, { status: 204 });
      return Response.json(session);
    },
  });
  assert.equal(await native.restoreSession(), null);
  assert.deepEqual(await native.createGuest(), session);
  assert.equal(stored, credential);
  assert.deepEqual(await native.restoreSession(), session);
  await native.revokeSession();
  assert.equal(stored, null);
});

test('responses are runtime validated, aborted and mapped to stable errors', async () => {
  const inbox = randomUUID();
  const web = createApiClient({ mode: 'web', fetch: async () => Response.json({ unexpected: true }) });
  await assert.rejects(web.getInbox(inbox), { code: 'INVALID_RESPONSE' });
  const missing = createApiClient({
    mode: 'web', fetch: async () => Response.json({ code: 'SESSION_REQUIRED', requestId: 'test-request' }, { status: 401 }),
  });
  assert.equal(await missing.restoreSession(), null);
  await assert.rejects(missing.getInbox(inbox), (error) => error instanceof ApiError && error.requestId === 'test-request');

  const controller = new AbortController();
  controller.abort();
  const interrupted = createApiClient({
    mode: 'web', fetch: async (_url, init) => {
      init?.signal?.throwIfAborted();
      throw new Error('Expected abort');
    },
  });
  await assert.rejects(interrupted.getInbox(inbox, controller.signal), { name: 'AbortError' });
});

test('forced attachment transport validates the received byte count and parses only known event data', async () => {
  const attachment = { id: randomUUID(), filename: 'report.txt', mediaType: 'text/plain', byteLength: 2 };
  const bytes = Uint8Array.of(1, 2);
  const web = createApiClient({
    mode: 'web', fetch: async (_url, init) => {
      assert.equal(new Headers(init?.headers).get('accept'), 'application/octet-stream');
      return new Response(bytes, { headers: { 'Content-Length': '2' } });
    },
  });
  assert.deepEqual(await web.download(attachment), bytes);
  await assert.rejects(web.download({ ...attachment, byteLength: 3 }), { code: 'INVALID_ATTACHMENT_LENGTH' });
  const inbox = randomUUID();
  assert.deepEqual(parseInboxEvent('ready', JSON.stringify({ inboxId: inbox, resync: true, extra: 'ignored' })),
    { type: 'ready', inboxId: inbox, resync: true });
  assert.equal(parseInboxEvent('private', '{}'), undefined);
  assert.equal(parseInboxEvent('ready', '{"inboxId":"invalid","resync":true}'), undefined);
});
