import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import type { Pool } from 'pg';
import { createApp } from '../src/app.ts';
import { readGuestConfig } from '../src/guest/config.ts';
import { readInboxConfig } from '../src/inbox/config.ts';

type StreamRecord = { type: string; id?: string; data: Record<string, unknown> };
async function openStream(url: string, headers: Record<string, string>) {
  const abort = new AbortController();
  const response = await fetch(url, { headers, signal: AbortSignal.any([abort.signal, AbortSignal.timeout(20_000)]) });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /^text\/event-stream/);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  async function read(): Promise<StreamRecord | undefined> {
    while (true) {
      const breakAt = buffer.indexOf('\n\n');
      if (breakAt >= 0) {
        const packet = buffer.slice(0, breakAt);
        buffer = buffer.slice(breakAt + 2);
        const type = /^event: (.+)$/m.exec(packet)?.[1];
        const id = /^id: (.+)$/m.exec(packet)?.[1];
        const raw = /^data: (.+)$/m.exec(packet)?.[1];
        if (type && raw) return { type, id, data: JSON.parse(raw) };
        continue;
      }
      const result = await reader.read();
      if (result.done) return undefined;
      buffer += decoder.decode(result.value, { stream: true });
    }
  }
  return { read, close: () => abort.abort() };
}

export async function verifyEvents(pool: Pool) {
  const { rows: [domain] } = await pool.query<{ id: string }>(
    "INSERT INTO domains (hostname,is_active) VALUES ('events.temply.test',true) RETURNING id",
  );
  const guestConfig = readGuestConfig({ TEMPLY_WEB_ORIGIN: 'https://temply.test' });
  const app = createApp(() => pool.query('SELECT 1'), { config: guestConfig, pool }, {
    config: readInboxConfig({}), guestConfig, pool,
  });
  const clients: { close(): void }[] = [];
  try {
    const origin = await app.listen({ host: '127.0.0.1', port: 0 });
    const native = async () => {
      const response = await app.inject({ method: 'POST', url: '/api/v1/sessions/guest', payload: { client: 'native' } });
      assert.equal(response.statusCode, 201);
      return { authorization: 'Bearer ' + response.json<{ credential: string }>().credential };
    };
    const owner = await native();
    const outsider = await native();
    const inbox = await app.inject({
      method: 'POST', url: '/api/v1/inboxes', headers: owner,
      payload: { domainId: domain.id, localPart: 'events' },
    });
    assert.equal(inbox.statusCode, 201);
    const id = inbox.json<{ id: string }>().id;
    const url = origin + '/api/v1/events?inboxId=' + id;
    assert.equal((await fetch(url, { headers: outsider })).status, 404);
    assert.equal((await fetch(url, { headers: { ...owner, 'Last-Event-ID': 'bad' } })).status, 400);

    const first = await openStream(url, owner);
    clients.push(first);
    const ready = await first.read();
    assert.deepEqual(ready, { type: 'ready', id: '0', data: { inboxId: id, resync: true } });
    const spare = await openStream(url, owner);
    clients.push(spare);
    assert.equal((await fetch(url, { headers: owner })).status, 429);
    spare.close();

    const createMessage = "INSERT INTO messages (inbox_id,delivery_key,body_text) VALUES ($1,$2,'private fixture') RETURNING id";
    const transaction = await pool.connect();
    let message: string;
    try {
      await transaction.query('BEGIN');
      message = (await transaction.query<{ id: string }>(createMessage, [id, randomBytes(32)])).rows[0].id;
      assert.equal((await pool.query('SELECT 1 FROM inbox_events WHERE inbox_id = $1', [id])).rowCount, 0);
      await transaction.query('COMMIT');
    } finally { transaction.release(); }
    const notification = await first.read();
    assert.equal(notification?.type, 'message.received');
    assert.equal(notification?.data.messageId, message);
    assert.ok(notification?.id && !Object.hasOwn(notification.data, 'bodyText'));

    first.close();
    const second = (await pool.query<{ id: string }>(createMessage, [id, randomBytes(32)])).rows[0].id;
    const replay = await openStream(url, { ...owner, 'Last-Event-ID': notification.id });
    clients.push(replay);
    assert.equal((await replay.read())?.type, 'ready');
    const replayed = await replay.read();
    assert.equal(replayed?.type, 'message.received');
    assert.equal(replayed?.data.messageId, second);

    const read = await app.inject({
      method: 'PATCH', url: '/api/v1/inboxes/' + id + '/messages/' + second,
      headers: owner, payload: { isRead: true },
    });
    assert.equal(read.statusCode, 200);
    assert.equal((await replay.read())?.type, 'message.updated');
    const removed = await app.inject({ method: 'DELETE', url: '/api/v1/inboxes/' + id, headers: owner });
    assert.equal(removed.statusCode, 204);
    assert.equal((await replay.read())?.type, 'inbox.deleted');
    assert.equal(await replay.read(), undefined);
    assert.equal((await fetch(url, { headers: owner })).status, 410);
    console.log('Real HTTP SSE, committed event isolation, resumable cursor, connection cap and revocation verified');
  } finally {
    clients.forEach((client) => client.close());
    await app.close();
  }
}
