import { createAdminServer } from './app.ts';

const origin = process.env.TEMPLY_ADMIN_ORIGIN;
const api = new URL(process.env.TEMPLY_ADMIN_API_ORIGIN ?? 'http://127.0.0.1:3001');
if (!['http:', 'https:'].includes(api.protocol) || api.pathname !== '/' || api.username || api.password || api.search || api.hash) {
  throw new Error('Invalid TEMPLY_ADMIN_API_ORIGIN');
}
if (origin && (new URL(origin).protocol !== 'https:' || new URL(origin).origin !== origin)) {
  throw new Error('TEMPLY_ADMIN_ORIGIN must be a canonical HTTPS origin');
}
const server = createAdminServer(origin ? { apiOrigin: api.origin, origin } : undefined);
server.listen(Number(process.env.ADMIN_PORT ?? 3002), process.env.ADMIN_HOST ?? '127.0.0.1');
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => server.close());
