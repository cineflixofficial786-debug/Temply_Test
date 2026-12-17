import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { AdminAuth, AdminIdentity } from './auth.ts';

export type AdminOptions = { pool: Pool; auth: AdminAuth };

export async function registerAdminRoutes(app: FastifyInstance, { pool, auth }: AdminOptions) {
  const identities = new WeakMap<FastifyRequest, AdminIdentity>();
  app.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const identity = await auth.verify(request.headers.authorization);
    if (!identity) return reply.code(401).send({ code: 'ADMIN_REQUIRED', requestId: request.id });
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      if (identity.role !== 'operator' || request.headers.origin !== auth.origin) {
        return reply.code(403).send({ code: 'ADMIN_DENIED', requestId: request.id });
      }
    }
    identities.set(request, identity);
  });

  app.get('/overview', async (request) => {
    const [metrics, domains] = await Promise.all([
      pool.query(`SELECT
        (SELECT count(*)::int FROM inboxes i JOIN guest_sessions s ON s.id = i.session_id
          WHERE i.revoked_at IS NULL AND s.revoked_at IS NULL
            AND i.expires_at > statement_timestamp() AND s.expires_at > statement_timestamp()) AS "activeInboxes",
        (SELECT count(*)::int FROM ingress_jobs WHERE status = 'pending') AS "pendingMail",
        (SELECT count(*)::int FROM ingress_jobs WHERE status = 'dead') AS "failedMail",
        (SELECT count(*)::int FROM push_jobs WHERE state IN ('pending', 'receipt')) AS "pendingPush"`),
      pool.query('SELECT id, hostname, is_active AS enabled FROM domains ORDER BY hostname LIMIT 100'),
    ]);
    return { role: identities.get(request)?.role, metrics: metrics.rows[0], domains: domains.rows };
  });

  app.get('/audit', async () => {
    const { rows } = await pool.query(`
      SELECT id::text, actor_hash AS actor, action, target_id AS "targetId",
        old_enabled AS "previous", new_enabled AS "enabled", created_at AS "createdAt"
      FROM admin_audit ORDER BY id DESC LIMIT 100
    `);
    return { entries: rows };
  });

  app.patch('/domains/:id', { schema: {
    params: { type: 'object', required: ['id'], properties: {
      id: { type: 'string', maxLength: 36, pattern: '^[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$' },
    } },
    body: { type: 'object', required: ['enabled'], additionalProperties: false, properties: { enabled: { type: 'boolean' } } },
  } }, async (request, reply) => {
    const identity = identities.get(request);
    if (!identity) return reply.code(401).send({ code: 'ADMIN_REQUIRED', requestId: request.id });
    const { id } = request.params as { id: string };
    const { enabled } = request.body as { enabled: boolean };
    const client = await pool.connect();
    let broken = false;
    try {
      await client.query('BEGIN');
      const { rows: [domain] } = await client.query<{ hostname: string; is_active: boolean }>(
        'SELECT hostname, is_active FROM domains WHERE id = $1 FOR UPDATE', [id],
      );
      if (!domain) {
        await client.query('ROLLBACK');
        return reply.code(404).send({ code: 'DOMAIN_NOT_FOUND', requestId: request.id });
      }
      if (domain.is_active !== enabled) {
        await client.query('UPDATE domains SET is_active = $2 WHERE id = $1', [id, enabled]);
        await client.query(`
          INSERT INTO admin_audit (actor_hash, action, target_id, old_enabled, new_enabled)
          VALUES ($1, 'domain.status_changed', $2, $3, $4)
        `, [identity.actor, id, domain.is_active, enabled]);
      }
      await client.query('COMMIT');
      return { id, hostname: domain.hostname, enabled };
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { broken = true; }
      throw error;
    } finally { client.release(broken); }
  });
}
