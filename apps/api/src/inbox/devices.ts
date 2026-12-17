import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { InboxOptions } from './routes.ts';
import { readCredential } from '../guest/sessions.ts';
import { InboxFailure, withInboxContext } from './store.ts';
import type { InboxContext } from './store.ts';

const token = { type: 'string', maxLength: 220, pattern: '^Expo(nent)?PushToken\\[[A-Za-z0-9_-]{10,200}\\](?![\\s\\S])' };
const uuid = { type: 'string', maxLength: 36, pattern: '^[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$' };
const params = { type: 'object', required: ['id'], properties: { id: uuid } };
type Device = { id: string; platform: 'android' | 'ios'; enabled: boolean };
type Registration = { token: string; platform: Device['platform'] };

export function registerDevices(app: FastifyInstance, { pool, config, guestConfig }: InboxOptions) {
  function handler(action: (context: InboxContext, request: FastifyRequest) => Promise<unknown>, code = 200) {
    return async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const credential = readCredential(request, guestConfig);
        if (!credential) throw new InboxFailure(401, 'SESSION_REQUIRED');
        if (credential.channel !== 'native') throw new InboxFailure(403, 'NATIVE_REQUIRED');
        const result = await withInboxContext(pool, config, credential, (context) => action(context, request));
        return reply.code(code).send(result);
      } catch (error) {
        if (!(error instanceof InboxFailure)) throw error;
        return reply.code(error.status).send({ code: error.code, requestId: request.id });
      }
    };
  }
  const id = (request: FastifyRequest) => (request.params as { id: string }).id;

  app.get('/devices', handler(async ({ client, session }) => {
    const { rows } = await client.query<Device>(
      'SELECT id, platform, enabled FROM devices WHERE session_id = $1 AND token IS NOT NULL ORDER BY updated_at DESC LIMIT 5',
      [session.id],
    );
    return { devices: rows };
  }));

  app.post('/devices', { schema: { body: {
    type: 'object', required: ['token', 'platform'], additionalProperties: false,
    properties: { token, platform: { type: 'string', enum: ['android', 'ios'] } },
  } } }, handler(async ({ client, session }, request) => {
    const input = request.body as Registration;
    const hash = createHash('sha256').update(input.token).digest();
    const quota = await client.query(
      'SELECT 1 FROM devices WHERE session_id = $1 AND token IS NOT NULL AND token_hash <> $2 OFFSET 4 LIMIT 1',
      [session.id, hash],
    );
    if (quota.rowCount) throw new InboxFailure(429, 'DEVICE_LIMIT');
    const { rows: [device] } = await client.query<Device>(`
      INSERT INTO devices (session_id, token_hash, token, platform)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (token_hash) DO UPDATE SET session_id = EXCLUDED.session_id,
        token = EXCLUDED.token, platform = EXCLUDED.platform, enabled = true, updated_at = clock_timestamp()
      WHERE devices.session_id = EXCLUDED.session_id OR NOT EXISTS (
        SELECT 1 FROM guest_sessions s WHERE s.id = devices.session_id AND s.revoked_at IS NULL
         AND s.expires_at > clock_timestamp()
      )
      RETURNING id, platform, enabled
    `, [session.id, hash, input.token, input.platform]);
    if (!device) throw new InboxFailure(409, 'DEVICE_UNAVAILABLE');
    return device;
  }, 201));

  app.patch('/devices/:id', { schema: { params, body: {
    type: 'object', required: ['enabled'], additionalProperties: false,
    properties: { enabled: { type: 'boolean' } },
  } } }, handler(async ({ client, session }, request) => {
    const { enabled } = request.body as { enabled: boolean };
    const { rows: [device] } = await client.query<Device>(`
      UPDATE devices SET enabled = $3, updated_at = clock_timestamp()
      WHERE id = $1 AND session_id = $2 AND token IS NOT NULL RETURNING id, platform, enabled
    `, [id(request), session.id, enabled]);
    if (!device) throw new InboxFailure(404, 'DEVICE_NOT_FOUND');
    return device;
  }));

  app.delete('/devices/:id', { schema: { params } }, handler(async ({ client, session }, request) => {
    const changed = await client.query(`
      UPDATE devices SET enabled = false, token = NULL, updated_at = clock_timestamp()
      WHERE id = $1 AND session_id = $2 AND token IS NOT NULL
    `, [id(request), session.id]);
    if (!changed.rowCount) throw new InboxFailure(404, 'DEVICE_NOT_FOUND');
  }, 204));
}
