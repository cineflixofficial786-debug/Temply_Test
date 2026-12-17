import type { Pool } from 'pg';
import type { PushProvider } from './push-provider.ts';

type Job = { id: string; attempts: number; state: 'pending' | 'receipt'; ticketId: string | null };
type Delivery = { id: string; token: string; inboxId: string; messageId: string; updatedAt: string; sessionId: string };
const maxAttempts = 8;

async function claim(pool: Pool) {
  const { rows: [job] } = await pool.query<Job>(`
    WITH candidate AS (
      SELECT id FROM push_jobs WHERE state IN ('pending', 'receipt') AND available_at <= clock_timestamp()
      ORDER BY available_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    UPDATE push_jobs j SET attempts = attempts + 1, available_at = clock_timestamp() + interval '1 minute'
    FROM candidate WHERE j.id = candidate.id RETURNING j.id, j.attempts, j.state, j.ticket_id AS "ticketId"
  `);
  return job;
}

async function finish(pool: Pool, job: Job, state: 'sent' | 'failed' | 'discarded') {
  await pool.query(`
    UPDATE push_jobs SET state = $3, finished_at = clock_timestamp(), ticket_id = NULL
    WHERE id = $1 AND attempts = $2
  `, [job.id, job.attempts, state]);
  return state;
}

export async function workPushOnce(pool: Pool, provider: PushProvider) {
  const job = await claim(pool);
  if (!job) return 'empty';
  if (job.attempts > maxAttempts) return finish(pool, job, 'failed');

  const { rows: [delivery] } = await pool.query<Delivery>(`
    SELECT d.id, d.token, i.id AS "inboxId", e.message_id AS "messageId",
      d.updated_at::text AS "updatedAt", d.session_id AS "sessionId"
    FROM push_jobs j JOIN devices d ON d.id = j.device_id JOIN inbox_events e ON e.id = j.event_id
      JOIN inboxes i ON i.id = e.inbox_id JOIN guest_sessions s ON s.id = d.session_id
    WHERE j.id = $1 AND j.attempts = $2 AND i.session_id = s.id AND d.enabled AND d.token IS NOT NULL
      AND s.revoked_at IS NULL AND s.expires_at > clock_timestamp()
      AND ($3 OR (i.revoked_at IS NULL AND i.expires_at > clock_timestamp() AND EXISTS (
        SELECT 1 FROM messages m WHERE m.id = e.message_id AND m.inbox_id = i.id AND m.deleted_at IS NULL
      )))
  `, [job.id, job.attempts, job.state === 'receipt']);
  if (!delivery || !delivery.messageId) return finish(pool, job, 'discarded');

  const result = job.state === 'pending'
    ? await provider.send(delivery.token, { inboxId: delivery.inboxId, messageId: delivery.messageId })
    : job.ticketId ? await provider.receipt(job.ticketId) : { status: 'failed' as const };
  if (result.status === 'invalid') {
    await pool.query(
      'UPDATE devices SET enabled = false, token = NULL, updated_at = clock_timestamp() WHERE id = $1 AND token = $2 AND session_id = $3 AND updated_at = $4',
      [delivery.id, delivery.token, delivery.sessionId, delivery.updatedAt],
    );
    return finish(pool, job, 'failed');
  }
  if (result.status === 'retry' && job.attempts < maxAttempts) {
    await pool.query(`
      UPDATE push_jobs SET available_at = clock_timestamp() + make_interval(secs => $3)
      WHERE id = $1 AND attempts = $2
    `, [job.id, job.attempts, Math.min(900, 10 * 2 ** job.attempts)]);
    return 'retry';
  }
  if (result.status !== 'sent') return finish(pool, job, 'failed');
  if (job.state === 'receipt') return finish(pool, job, 'sent');
  if (!result.ticket) return finish(pool, job, 'failed');

  await pool.query(`
    UPDATE push_jobs SET state = 'receipt', ticket_id = $3, available_at = clock_timestamp() + interval '15 minutes'
    WHERE id = $1 AND attempts = $2
  `, [job.id, job.attempts, result.ticket]);
  return 'receipt';
}
