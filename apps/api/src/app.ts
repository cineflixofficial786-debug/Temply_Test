import Fastify from 'fastify';
import { isIP } from 'node:net';
import { registerAdminRoutes } from './admin/routes.ts';
import type { AdminOptions } from './admin/routes.ts';
import { registerGuestRoutes } from './guest/routes.ts';
import type { GuestOptions } from './guest/routes.ts';
import { registerInboxRoutes } from './inbox/routes.ts';
import type { InboxOptions } from './inbox/routes.ts';

export function createApp(checkDatabase: () => Promise<unknown>, guest?: GuestOptions, inbox?: InboxOptions, admin?: AdminOptions) {
  const proxy = process.env.TEMPLY_TRUST_PROXY;
  if (proxy && !isIP(proxy)) throw new Error('TEMPLY_TRUST_PROXY must be one IP address');
  const app = Fastify({ bodyLimit: 32 * 1024, requestTimeout: 15_000, trustProxy: proxy || false,
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false } } });
  app.setErrorHandler((error, request, reply) => {
    const statusError = error as { statusCode?: number };
    const status = statusError.statusCode && statusError.statusCode >= 400 && statusError.statusCode < 500
      ? statusError.statusCode : 500;
    return reply.code(status).type('application/json').header('Cache-Control', 'private, no-store').send({
      code: status < 500 ? 'INVALID_REQUEST' : 'INTERNAL_ERROR', requestId: request.id,
    });
  });
  if (guest) app.register(registerGuestRoutes, { ...guest, prefix: '/api/v1' });
  if (inbox) app.register(registerInboxRoutes, { ...inbox, prefix: '/api/v1' });
  if (admin) app.register(registerAdminRoutes, { ...admin, prefix: '/api/admin/v1' });

  app.get('/health/live', async (_request, reply) =>
    reply.header('Cache-Control', 'no-store').send({ status: 'live' }),
  );

  app.get('/health/ready', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
    try {
      await checkDatabase();
      return { status: 'ready' };
    } catch {
      return reply.code(503).send({ status: 'unavailable' });
    }
  });

  return app;
}
