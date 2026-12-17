import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { GuestConfig } from './config.ts';
import { createGuest, readCredential, restoreGuest, revokeGuest, sessionCookie } from './sessions.ts';

export type GuestOptions = { pool: Pool; config: GuestConfig };

function error(reply: FastifyReply, request: FastifyRequest, status: number, code: string) {
  return reply.code(status).send({ code, requestId: request.id });
}

function setupCreationLimit() {
  const windowMillis = 60_000;
  const capacity = 2048;
  const countLimit = 8;
  const buckets = new Map<string, { count: number; resetAt: number }>();
  let sweepAt = 0;

  return (ip: string) => {
    const now = Date.now();
    if (now >= sweepAt) {
      for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
      sweepAt = now + windowMillis;
    }

    let bucket = buckets.get(ip);
    if (!bucket || bucket.resetAt <= now) {
      if (!bucket && buckets.size >= capacity) return windowMillis / 1000;
      bucket = { count: 0, resetAt: now + windowMillis };
      buckets.set(ip, bucket);
    }
    if (bucket.count >= countLimit) return Math.ceil((bucket.resetAt - now) / 1000);
    bucket.count++;
    return 0;
  };
}

export async function registerGuestRoutes(app: FastifyInstance, { pool, config }: GuestOptions) {
  const retryAfter = setupCreationLimit();
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
  });

  app.post('/sessions/guest', {
    schema: {
      body: {
        type: 'object',
        required: ['client'],
        additionalProperties: false,
        properties: { client: { type: 'string', enum: ['web', 'native'] } },
      },
    },
  }, async (request, reply) => {
    const { client } = request.body as { client: 'web' | 'native' };
    const origin = request.headers.origin;
    if (client === 'web' ? origin !== config.webOrigin : origin !== undefined) {
      return error(reply, request, 403, 'ORIGIN_REJECTED');
    }
    const delay = retryAfter(request.ip);
    if (delay) {
      reply.header('Retry-After', delay);
      return error(reply, request, 429, 'RATE_LIMITED');
    }

    const { guest, secret } = await createGuest(pool, client, config.lifetimeSeconds);
    if (client === 'web') {
      reply.header('Set-Cookie', sessionCookie(config, secret));
      return reply.code(201).send(guest);
    }
    return reply.code(201).send({ ...guest, credential: secret });
  });

  app.get('/session', async (request, reply) => {
    const credential = readCredential(request, config);
    const guest = credential && await restoreGuest(pool, credential);
    return guest ?? error(reply, request, 401, 'SESSION_REQUIRED');
  });

  app.delete('/session', async (request, reply) => {
    const credential = readCredential(request, config);
    if (!credential) return error(reply, request, 401, 'SESSION_REQUIRED');
    if (credential.channel === 'web' && request.headers.origin !== config.webOrigin) {
      return error(reply, request, 403, 'ORIGIN_REJECTED');
    }
    if (!await revokeGuest(pool, credential)) return error(reply, request, 401, 'SESSION_REQUIRED');
    if (credential.channel === 'web') reply.header('Set-Cookie', sessionCookie(config));
    return reply.code(204).send();
  });
}
