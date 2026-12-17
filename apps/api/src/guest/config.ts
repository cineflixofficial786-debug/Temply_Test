export type GuestConfig = {
  webOrigin: string;
  secureCookies: boolean;
  lifetimeSeconds: number;
};

export function readGuestConfig(
  env: NodeJS.ProcessEnv = process.env,
): GuestConfig {
  const production = env.NODE_ENV === 'production';
  const rawOrigin = env.TEMPLY_WEB_ORIGIN ?? (production ? undefined : 'http://localhost:8081');
  if (!rawOrigin) throw new Error('TEMPLY_WEB_ORIGIN is required');

  const web = new URL(rawOrigin);
  const secureCookies = web.protocol === 'https:';
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(web.hostname);
  const stageAllowsHttpLoopback = env.TEMPLY_STAGE_ALLOW_HTTP_LOOPBACK_ORIGIN === 'true';
  const allowedHttpLoopback = web.protocol === 'http:' && loopback && (!production || stageAllowsHttpLoopback);
  if (web.origin !== rawOrigin || (!secureCookies && !allowedHttpLoopback)) {
    throw new Error('Use an HTTPS web origin or a development HTTP loopback origin');
  }

  const rawLifetime = env.TEMPLY_SESSION_TTL_SECONDS ?? (production ? '' : '86400');
  if (!/^[0-9]+$/.test(rawLifetime)) throw new Error('Set TEMPLY_SESSION_TTL_SECONDS');
  const lifetimeSeconds = Number(rawLifetime);
  if (!Number.isSafeInteger(lifetimeSeconds) || lifetimeSeconds < 60 || lifetimeSeconds > 604_800) {
    throw new Error('Guest session lifetime must be between 60 and 604800 seconds');
  }

  return { webOrigin: web.origin, secureCookies, lifetimeSeconds };
}
