import { createHash, randomBytes } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { GuestConfig } from './config.ts';

export type GuestChannel = 'web' | 'native';
export type Guest = { id: string; expiresAt: Date };
export type PresentedCredential = { channel: GuestChannel; hash: Buffer };

const tokenPattern = /^[0-9a-f]{64}$/;
const digest = (secret: string) => createHash('sha256').update(secret, 'ascii').digest();

function cookieName(config: GuestConfig) {
  return config.secureCookies ? '__Host-temply_guest' : 'temply_dev_guest';
}

export function sessionCookie(config: GuestConfig, secret = '') {
  return cookieName(config) + '=' + secret +
    '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + (secret ? config.lifetimeSeconds : 0) +
    (config.secureCookies ? '; Secure' : '');
}

export function readCredential(request: FastifyRequest, config: GuestConfig): PresentedCredential | undefined {
  const name = cookieName(config);
  const cookies = (request.headers.cookie ?? '').split(';').map((entry) => entry.trim());
  const matching = cookies.filter((entry) => entry.startsWith(name + '='));
  const authorization = request.headers.authorization;

  if (authorization !== undefined) {
    if (matching.length || request.headers.origin !== undefined) return;
    const match = /^Bearer ([0-9a-f]{64})$/i.exec(authorization);
    if (match && tokenPattern.test(match[1])) return { channel: 'native', hash: digest(match[1]) };
    return;
  }

  if (matching.length !== 1) return;
  const secret = matching[0].slice(name.length + 1);
  if (tokenPattern.test(secret)) return { channel: 'web', hash: digest(secret) };
}

const activeCredential = "credential_hash = $1 AND channel = $2 AND revoked_at IS NULL AND expires_at > statement_timestamp()";

export async function createGuest(pool: Pool, channel: GuestChannel, lifetimeSeconds: number) {
  const secret = randomBytes(32).toString('hex');
  const { rows: [guest] } = await pool.query<Guest>(
    `INSERT INTO guest_sessions (credential_hash, channel, expires_at)
    VALUES ($1, $2, statement_timestamp() + make_interval(secs => $3))
    RETURNING id, expires_at AS "expiresAt"`,
    [digest(secret), channel, lifetimeSeconds],
  );
  return { guest, secret };
}

export async function restoreGuest(pool: Pool, credential: PresentedCredential): Promise<Guest | undefined> {
  const { rows: [guest] } = await pool.query<Guest>(
    `SELECT id, expires_at AS "expiresAt" FROM guest_sessions WHERE ${activeCredential}`,
    [credential.hash, credential.channel],
  );
  return guest;
}

export async function revokeGuest(pool: Pool, credential: PresentedCredential): Promise<boolean> {
  const result = await pool.query(
    `UPDATE guest_sessions SET revoked_at = statement_timestamp() WHERE ${activeCredential}`,
    [credential.hash, credential.channel],
  );
  return result.rowCount === 1;
}
