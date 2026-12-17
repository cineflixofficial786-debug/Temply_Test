import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

type Recipient = { localPart: string; hostname: string; operatorMailbox?: 'abuse' | 'postmaster' };
type Resolved = { id: string; sessionId: string; domainId: string };
export type QueuePolicy = { maxJobs: number; maxBytes: number; maxInboxJobs?: number };

export class SmtpFailure extends Error {
  readonly responseCode: number;

  constructor(responseCode: number, message: string) {
    super(message);
    this.responseCode = responseCode;
  }
}

export function parseRecipient(address: string): Recipient | undefined {
  if (address.length > 318 || /[^a-zA-Z0-9@_.-]/.test(address)) return;
  const [localPart, hostname, extra] = address.toLowerCase().split('@');
  if (!localPart || !hostname || extra !== undefined ||
      !/^[a-z0-9]([a-z0-9_-]{0,62}[a-z0-9])?$/.test(localPart)) return;
  if (hostname === 'temply.top' && (localPart === 'abuse' || localPart === 'postmaster')) {
    return { localPart, hostname, operatorMailbox: localPart };
  }
  return { localPart, hostname };
}

const resolveQuery = `
  SELECT i.id, i.session_id AS "sessionId", d.id AS "domainId"
    FROM unnest($1::text[], $2::text[]) AS r(local_part, hostname)
    JOIN domains d ON d.hostname = r.hostname
    JOIN inboxes i ON i.domain_id = d.id AND i.local_part = r.local_part
    JOIN guest_sessions s ON s.id = i.session_id
   WHERE d.is_active AND i.revoked_at IS NULL AND s.revoked_at IS NULL
     AND i.expires_at > clock_timestamp() AND s.expires_at > clock_timestamp()
`;

function resolveRecipients(database: Pool | PoolClient, recipients: Recipient[]) {
  return database.query<Resolved>(resolveQuery, [
    recipients.map(({ localPart }) => localPart), recipients.map(({ hostname }) => hostname),
  ]);
}

export async function isActiveRecipient(pool: Pool, recipient: Recipient) {
  if (recipient.operatorMailbox) return true;
  return Boolean((await resolveRecipients(pool, [recipient])).rowCount);
}

export async function enqueueMail(
  pool: Pool, recipients: Recipient[], envelopeFrom: string | null, mime: Buffer, policy: QueuePolicy,
) {
  const unique = [...new Map(recipients.map((recipient) => [
    recipient.localPart + '@' + recipient.hostname, recipient,
  ])).values()];
  const guestRecipients = unique.filter((recipient) => !recipient.operatorMailbox);
  const operatorRecipients = unique.filter((recipient) => recipient.operatorMailbox);
  const key = createHash('sha256').update(envelopeFrom ?? '').update('\0').update(mime).digest();
  const emittedAlerts: Array<'abuse' | 'postmaster'> = [];
  const client = await pool.connect();
  let broken = false;

  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL synchronous_commit = 'on'");
    await client.query("SET LOCAL lock_timeout = '3s'");
    await client.query('SELECT pg_advisory_xact_lock($1::integer, $2::integer)', [741923, 2]);

    const candidates = (await resolveRecipients(client, guestRecipients)).rows;
    if (!unique.length || candidates.length !== guestRecipients.length) {
      throw new SmtpFailure(451, 'Recipients changed; please retry');
    }
    // Match the API's session -> inbox -> domain lock order.
    await client.query('SELECT id FROM guest_sessions WHERE id = ANY($1) ORDER BY id FOR SHARE',
      [candidates.map(({ sessionId }) => sessionId)]);
    await client.query('SELECT id FROM inboxes WHERE id = ANY($1) ORDER BY id FOR SHARE',
      [candidates.map(({ id }) => id)]);
    await client.query('SELECT id FROM domains WHERE id = ANY($1) ORDER BY id FOR SHARE',
      [candidates.map(({ domainId }) => domainId)]);

    const active = (await resolveRecipients(client, guestRecipients)).rows;
    if (active.length !== guestRecipients.length) throw new SmtpFailure(451, 'Recipients changed; please retry');
    const ids = active.map(({ id }) => id);
    const existing = (await client.query<{ inbox_id: string }>(
      'SELECT inbox_id FROM ingress_jobs WHERE inbox_id = ANY($1) AND delivery_key = $2', [ids, key],
    )).rows;
    const received = new Set(existing.map(({ inbox_id }) => inbox_id));
    const remaining = ids.filter((id) => !received.has(id));
    if (remaining.length) {
      const saturated = await client.query(
        'SELECT 1 FROM ingress_jobs WHERE inbox_id = ANY($1) GROUP BY inbox_id HAVING count(*) >= $2 LIMIT 1',
        [remaining, policy.maxInboxJobs ?? 200],
      );
      if (saturated.rowCount) throw new SmtpFailure(452, 'Mailbox delivery capacity is temporarily exhausted');
      const { rows: [load] } = await client.query<{ jobs: number; bytes: string }>(
        "SELECT count(*)::int AS jobs, COALESCE(sum(octet_length(raw_mime)), 0) AS bytes FROM ingress_jobs WHERE status = 'pending'",
      );
      if (load.jobs + remaining.length > policy.maxJobs ||
          Number(load.bytes) + mime.length * remaining.length > policy.maxBytes) {
        throw new SmtpFailure(452, 'Local queue capacity is temporarily exhausted');
      }
      await client.query(`
        INSERT INTO ingress_jobs (inbox_id, delivery_key, envelope_from, raw_mime)
        SELECT id, $2, $3, $4 FROM unnest($1::uuid[]) AS r(id)
      `, [remaining, key, envelopeFrom, mime]);
    }
    for (const recipient of operatorRecipients) {
      const inserted = await client.query<{ id: string }>(`
        INSERT INTO operator_messages (mailbox, delivery_key, envelope_from, raw_mime)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (mailbox, delivery_key) DO NOTHING
        RETURNING id
      `, [recipient.operatorMailbox, key, envelopeFrom, mime]);
      if (inserted.rowCount) {
        await client.query('INSERT INTO operator_alerts (operator_message_id) VALUES ($1)', [inserted.rows[0].id]);
        emittedAlerts.push(recipient.operatorMailbox!);
      }
    }
    await client.query('COMMIT');
    return emittedAlerts;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      broken = true;
    }
    throw error;
  } finally {
    client.release(broken);
  }
}
