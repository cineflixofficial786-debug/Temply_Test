import { createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { JWTVerifyGetKey } from 'jose';

export type AdminIdentity = { actor: string; role: 'viewer' | 'operator' };
export type AdminAuth = { origin: string; verify(authorization: string | undefined): Promise<AdminIdentity | undefined> };

export function makeAdminAuth(configuration: { issuer: string; audience: string; origin: string }, keys: JWTVerifyGetKey): AdminAuth {
  return {
    origin: configuration.origin,
    async verify(authorization) {
      if (!authorization || authorization.length > 8192) return;
      const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(authorization);
      if (!match) return;
      try {
        const { payload } = await jwtVerify(match[1], keys, {
          algorithms: ['RS256', 'ES256'], issuer: configuration.issuer, audience: configuration.audience,
          maxTokenAge: '15m', requiredClaims: ['iat', 'exp', 'sub'], clockTolerance: 5,
        });
        if (!payload.sub || payload.sub.length > 512 || !payload.exp || !payload.iat || payload.exp <= payload.iat || payload.exp - payload.iat > 900) return;
        if (!Array.isArray(payload.amr) || !payload.amr.includes('mfa') || !Array.isArray(payload.temply_roles)) return;
        const role = payload.temply_roles.includes('temply:operator') ? 'operator'
          : payload.temply_roles.includes('temply:viewer') ? 'viewer' : undefined;
        if (!role) return;
        const actor = createHash('sha256').update(configuration.issuer).update('\0').update(payload.sub).digest('hex');
        return { actor, role };
      } catch {
        return undefined;
      }
    },
  };
}

export function readAdminAuth(env: NodeJS.ProcessEnv = process.env): AdminAuth | undefined {
  const issuer = env.TEMPLY_ADMIN_ISSUER;
  const audience = env.TEMPLY_ADMIN_AUDIENCE;
  const origin = env.TEMPLY_ADMIN_ORIGIN;
  const url = env.TEMPLY_ADMIN_JWKS_URL;
  if (![issuer, audience, origin, url].some(Boolean)) return;
  if (!issuer || !audience || !origin || !url) throw new Error('Admin identity configuration is incomplete');
  for (const input of [issuer, origin, url]) {
    const parsed = new URL(input);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.hash) {
      throw new Error('Admin identity endpoints require HTTPS');
    }
  }
  if (new URL(origin).origin !== origin) throw new Error('TEMPLY_ADMIN_ORIGIN must be a canonical origin');
  return makeAdminAuth({ issuer, audience, origin }, createRemoteJWKSet(new URL(url), {
    timeoutDuration: 3000, cooldownDuration: 30_000, cacheMaxAge: 300_000,
  }));
}
