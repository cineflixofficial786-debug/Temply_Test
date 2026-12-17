import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { GuestConfig } from '../guest/config.ts';
import { readCredential } from '../guest/sessions.ts';
import type { PresentedCredential } from '../guest/sessions.ts';

type State = { sessionId: string; inboxId: string | null; expiresAt: Date | null; revoked: boolean; expired: boolean };
type Record = { id: string; messageId: string | null; kind: string; createdAt: Date };
const pollMillis = 1200;
const heartbeatMillis = 15_000;
const maxPerProcess = 64;
const maxPerSession = 2;
const uuid = '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
const maxCursor = 9223372036854775807n;

function parseCursor(input: unknown) {
  if (input === undefined) return null;
  if (typeof input !== 'string' || !input.length || input.length > 19 || /[^0-9]/.test(input)) return undefined;
  const value = BigInt(input);
  return value <= maxCursor ? value : undefined;
}

async function state(pool: Pool, credential: PresentedCredential, inboxId: string) {
  const { rows: [row] } = await pool.query<State>(`
    SELECT s.id AS "sessionId", i.id AS "inboxId", i.expires_at AS "expiresAt",
      (i.revoked_at IS NOT NULL) AS revoked, (i.expires_at <= clock_timestamp()) AS expired
    FROM guest_sessions s LEFT JOIN inboxes i ON i.session_id = s.id AND i.id = $3
    WHERE s.credential_hash = $1 AND s.channel = $2 AND s.revoked_at IS NULL AND s.expires_at > clock_timestamp()
  `, [credential.hash, credential.channel, inboxId]);
  return row;
}

function packet(kind: string, data: object, id?: string) {
  return (id !== undefined ? 'id: ' + id + '\n' : '') + 'event: ' + kind + '\ndata: ' + JSON.stringify(data) + '\n\n';
}

export function registerEvents(app: FastifyInstance, pool: Pool, config: GuestConfig) {
  const active = new Set<() => void>();
  const bySession = new Map<string, number>();
  app.addHook('preClose', async () => { for (const close of active) close(); });

  app.get('/events', { schema: {
    querystring: { type: 'object', required: ['inboxId'], additionalProperties: false,
      properties: { inboxId: { type: 'string', maxLength: 36, pattern: uuid } } },
  } }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const deny = (status: number, code: string) => reply.code(status).send({ code, requestId: request.id });
    const presented = readCredential(request, config);
    if (!presented) return deny(401, 'SESSION_REQUIRED');
    const credential: PresentedCredential = presented;
    const cursorRequest = parseCursor(request.headers['last-event-id']);
    if (cursorRequest === undefined) return deny(400, 'INVALID_EVENT_CURSOR');
    const { inboxId } = request.query as { inboxId: string };
    const initial = await state(pool, credential, inboxId);
    if (!initial) return deny(401, 'SESSION_REQUIRED');
    if (!initial.inboxId) return deny(404, 'INBOX_NOT_FOUND');
    if (initial.revoked || initial.expired) return deny(410, 'INBOX_GONE');

    const latest = (await pool.query<{ id: string | null }>(
      'SELECT max(id)::text AS id FROM inbox_events WHERE inbox_id = $1', [inboxId],
    )).rows[0].id ?? '0';
    let cursor = cursorRequest !== null && cursorRequest <= BigInt(latest) ? cursorRequest.toString() : latest;
    const held = bySession.get(initial.sessionId) ?? 0;
    if (held >= maxPerSession || active.size >= maxPerProcess) return deny(429, 'EVENT_CONNECTION_LIMIT');

    const raw = reply.raw;
    let closed = false;
    let expiring = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let latestWrite = Date.now();
    function close() {
      if (closed) return;
      closed = true;
      if (timer) clearTimeout(timer);
      active.delete(close);
      const count = bySession.get(initial.sessionId) ?? 0;
      if (count > 1) bySession.set(initial.sessionId, count - 1);
      else bySession.delete(initial.sessionId);
      if (!raw.destroyed && !raw.writableEnded) raw.end();
    }
    function write(value: string) {
      if (closed) return false;
      latestWrite = Date.now();
      if (raw.write(value)) return true;
      raw.destroy();
      close();
      return false;
    }
    async function tick() {
      if (closed) return;
      try {
        const current = await state(pool, credential, inboxId);
        if (closed) return;
        if (!current?.inboxId) { close(); return; }
        if (current.revoked || current.expired) {
          write(packet(current.revoked ? 'inbox.deleted' : 'inbox.expired', { inboxId }));
          close();
          return;
        }
        if (!expiring && current.expiresAt && current.expiresAt.getTime() - Date.now() <= 60_000) {
          expiring = true;
          if (!write(packet('inbox.expiring', { inboxId, expiresAt: current.expiresAt }))) return;
        }
        const { rows } = await pool.query<Record>(`
          SELECT e.id::text, e.message_id AS "messageId", e.kind, e.created_at AS "createdAt"
          FROM inbox_events e JOIN inboxes i ON i.id = e.inbox_id JOIN guest_sessions s ON s.id = i.session_id
          WHERE e.inbox_id = $1 AND e.id > $2 AND s.id = $3
            AND i.revoked_at IS NULL AND s.revoked_at IS NULL
            AND i.expires_at > clock_timestamp() AND s.expires_at > clock_timestamp()
          ORDER BY e.id LIMIT 50
        `, [inboxId, cursor, initial.sessionId]);
        for (const record of rows) {
          cursor = record.id;
          if (!write(packet(record.kind, { inboxId, messageId: record.messageId, createdAt: record.createdAt }, record.id))) return;
        }
        if (Date.now() - latestWrite >= heartbeatMillis && !write(': heartbeat\n\n')) return;
      } catch {
        close();
        return;
      }
      if (!closed) timer = setTimeout(() => { void tick(); }, pollMillis);
    }

    bySession.set(initial.sessionId, held + 1);
    active.add(close);
    raw.once('close', close);
    reply.hijack();
    raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'private, no-store',
      'X-Accel-Buffering': 'no', 'X-Content-Type-Options': 'nosniff',
    });
    if (write('retry: 3000\n' + packet('ready', { inboxId, resync: true }, cursor))) {
      timer = setTimeout(() => { void tick(); }, pollMillis);
    }
  });
}
