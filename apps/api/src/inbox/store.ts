import { randomInt } from 'node:crypto';
import { isLocalPart } from '@temply/validation';
import type { Pool, PoolClient } from 'pg';
import type { PresentedCredential } from '../guest/sessions.ts';
import type { InboxConfig } from './config.ts';

type Session = { id: string; expiresAt: Date };
export type InboxContext = { client: PoolClient; session: Session; serverNow: Date; policy: InboxConfig };
type Context = InboxContext;
type Domain = { id: string; hostname: string };
type Inbox = {
  id: string;
  domainId: string;
  address: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
};
export type AddressChoice = { domainId?: string; localPart?: string; lifetimeSeconds?: 600 | 1800 | 3600 | 7200 };

const adjectives = ['amber', 'brisk', 'calm', 'clever', 'cozy', 'gentle', 'lucid', 'quiet', 'silver', 'swift'];
const nouns = ['badger', 'finch', 'fox', 'gecko', 'heron', 'koala', 'otter', 'owl', 'panda', 'robin'];
const initialLifetimes = [600, 1800, 3600, 7200] as const;

export function generateFriendlyLocalPart() {
  for (let attempt = 0; attempt < 4; attempt++) {
    const candidate = `${adjectives[randomInt(adjectives.length)]}-${nouns[randomInt(nouns.length)]}-${randomInt(100, 1000)}`;
    if (isLocalPart(candidate)) return candidate;
  }
  throw new Error('Friendly address generator produced an invalid local part');
}

export class InboxFailure extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

async function activeTime(client: PoolClient, session: Session) {
  const { rows: [{ now }] } = await client.query<{ now: Date }>("SELECT date_trunc('milliseconds', clock_timestamp()) AS now");
  if (session.expiresAt <= now) throw new InboxFailure(401, 'SESSION_REQUIRED');
  return now;
}

export async function withInboxContext<T>(
  pool: Pool, policy: InboxConfig, credential: PresentedCredential,
  action: (context: Context) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query('BEGIN');
    const { rows: [session] } = await client.query<Session>(
      `SELECT id, expires_at AS "expiresAt" FROM guest_sessions
       WHERE credential_hash = $1 AND channel = $2 AND revoked_at IS NULL AND expires_at > clock_timestamp()
       FOR UPDATE`,
      [credential.hash, credential.channel],
    );
    if (!session) throw new InboxFailure(401, 'SESSION_REQUIRED');
    const serverNow = await activeTime(client, session);

    const result = await action({ client, session, serverNow, policy });
    await client.query('COMMIT');
    return result;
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

const inboxColumns = `i.id, i.domain_id AS "domainId", i.local_part || '@' || d.hostname AS address,
  i.created_at AS "createdAt", i.expires_at AS "expiresAt", i.revoked_at AS "revokedAt"`;

export async function listDomains({ client, serverNow }: Context) {
  const { rows: domains } = await client.query<Domain>(
    'SELECT id, hostname FROM domains WHERE is_active ORDER BY hostname LIMIT 100',
  );
  return { domains, serverNow };
}

function present(inbox: Inbox, serverNow: Date) {
  return { id: inbox.id, domainId: inbox.domainId, address: inbox.address,
    createdAt: inbox.createdAt, expiresAt: inbox.expiresAt, serverNow };
}

export async function ownedInbox(context: Context, id: string) {
  const { client, session } = context;
  const { rows: [inbox] } = await client.query<Inbox>(
    `SELECT ${inboxColumns} FROM inboxes i JOIN domains d ON d.id = i.domain_id
     WHERE i.id = $1 AND i.session_id = $2 FOR UPDATE OF i`, [id, session.id],
  );
  if (!inbox) throw new InboxFailure(404, 'INBOX_NOT_FOUND');
  context.serverNow = await activeTime(client, session);
  if (inbox.revokedAt || inbox.expiresAt <= context.serverNow) throw new InboxFailure(410, 'INBOX_GONE');
  return inbox;
}

export async function listInboxes({ client, session, serverNow }: Context) {
  const { rows } = await client.query<Inbox>(
    `SELECT ${inboxColumns} FROM inboxes i JOIN domains d ON d.id = i.domain_id
     WHERE i.session_id = $1 AND i.revoked_at IS NULL AND i.expires_at > $2
     ORDER BY i.created_at DESC, i.id DESC LIMIT 10`, [session.id, serverNow],
  );
  return { inboxes: rows.map((row) => present(row, serverNow)), serverNow };
}

async function allocate(context: Context, choice: AddressChoice) {
  const { client, session, policy } = context;
  const quota = await client.query(
    "SELECT 1 FROM inboxes WHERE session_id = $1 AND created_at > $2::timestamptz - interval '1 minute' OFFSET 7 LIMIT 1",
    [session.id, context.serverNow],
  );
  if (quota.rowCount) throw new InboxFailure(429, 'ALLOCATION_RATE_LIMIT');

  const { rows: [domain] } = await client.query<Domain>(
    `SELECT id, hostname FROM domains WHERE is_active AND ($1::uuid IS NULL OR id = $1)
     ORDER BY hostname LIMIT 1 FOR SHARE`, [choice.domainId ?? null],
  );
  if (!domain) throw new InboxFailure(409, 'DOMAIN_UNAVAILABLE');
  if (domain.hostname === 'temply.top' && choice.localPart &&
      (choice.localPart.toLowerCase() === 'abuse' || choice.localPart.toLowerCase() === 'postmaster')) {
    throw new InboxFailure(409, 'RESERVED_ADDRESS');
  }

  const lifetimeSeconds = choice.lifetimeSeconds ?? policy.lifetimeSeconds;
  if (!initialLifetimes.includes(lifetimeSeconds as (typeof initialLifetimes)[number]) ||
      lifetimeSeconds > policy.maxLifetimeSeconds) {
    throw new InboxFailure(400, 'INVALID_INBOX_LIFETIME');
  }

  const serverNow = context.serverNow = await activeTime(client, session);
  const expiresAt = new Date(Math.min(
    serverNow.getTime() + lifetimeSeconds * 1000, session.expiresAt.getTime(),
  ));
  for (let attempt = 0; attempt < 8; attempt++) {
    const localPart = choice.localPart ?? policy.addressGenerator?.() ?? generateFriendlyLocalPart();
    const { rows: [inbox] } = await client.query<Omit<Inbox, 'address'>>(
      `INSERT INTO inboxes (session_id, domain_id, local_part, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (domain_id, local_part) DO NOTHING
       RETURNING id, domain_id AS "domainId", created_at AS "createdAt",
         expires_at AS "expiresAt", revoked_at AS "revokedAt"`,
      [session.id, domain.id, localPart, serverNow, expiresAt],
    );
    if (inbox) return present({ ...inbox, address: localPart + '@' + domain.hostname }, serverNow);
    if (choice.localPart) throw new InboxFailure(409, 'ADDRESS_UNAVAILABLE');
  }
  throw new InboxFailure(503, 'ADDRESS_ALLOCATION_FAILED');
}

export async function createInbox(context: Context, choice: AddressChoice) {
  const { client, session, serverNow } = context;
  const result = await client.query(
    'SELECT 1 FROM inboxes WHERE session_id = $1 AND revoked_at IS NULL AND expires_at > $2 LIMIT 1',
    [session.id, serverNow],
  );
  if (result.rowCount) throw new InboxFailure(409, 'ACTIVE_INBOX_EXISTS');
  return allocate(context, choice);
}

export async function readInbox(context: Context, id: string) {
  return present(await ownedInbox(context, id), context.serverNow);
}

export async function changeInbox(context: Context, id: string, choice: AddressChoice) {
  const inbox = await ownedInbox(context, id);
  const domainId = choice.domainId ?? inbox.domainId;
  if (choice.localPart && domainId === inbox.domainId && inbox.address.startsWith(choice.localPart + '@')) {
    return present(inbox, context.serverNow);
  }
  const replacement = await allocate(context, { ...choice, domainId });
  if (inbox.expiresAt <= context.serverNow) throw new InboxFailure(410, 'INBOX_GONE');
  await context.client.query('UPDATE inboxes SET revoked_at = $2 WHERE id = $1', [id, context.serverNow]);
  return replacement;
}

export async function deleteInbox(context: Context, id: string) {
  await ownedInbox(context, id);
  await context.client.query('UPDATE inboxes SET revoked_at = $2 WHERE id = $1', [id, context.serverNow]);
}

export async function extendInbox(context: Context, id: string) {
  const inbox = await ownedInbox(context, id);
  const { session, serverNow, policy, client } = context;
  const expiresAt = new Date(Math.min(
    inbox.expiresAt.getTime() + policy.extensionSeconds * 1000,
    inbox.createdAt.getTime() + policy.maxLifetimeSeconds * 1000,
    session.expiresAt.getTime(),
  ));
  if (expiresAt <= inbox.expiresAt) throw new InboxFailure(409, 'EXTENSION_LIMIT');
  await client.query('UPDATE inboxes SET expires_at = $2 WHERE id = $1', [id, expiresAt]);
  return present({ ...inbox, expiresAt }, serverNow);
}
