import { isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

export type InboxConfig = {
  lifetimeSeconds: number;
  maxLifetimeSeconds: number;
  extensionSeconds: number;
  /** Injection point for deterministic collision tests; omitted in production. */
  addressGenerator?: () => string;
};

export function readAttachmentRoot(env: NodeJS.ProcessEnv = process.env) {
  const root = env.TEMPLY_ATTACHMENT_ROOT ?? (env.NODE_ENV === 'production'
    ? undefined : fileURLToPath(new URL('../../../../.local/attachments/', import.meta.url)));
  if (!root || !isAbsolute(root)) throw new Error('TEMPLY_ATTACHMENT_ROOT must be an absolute private directory');
  return root;
}

export function readInboxConfig(env: NodeJS.ProcessEnv = process.env): InboxConfig {
  function seconds(name: string, developmentDefault: number) {
    const raw = env[name] ?? (env.NODE_ENV === 'production' ? '' : String(developmentDefault));
    const value = Number(raw);
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < 60 || value > 604_800) {
      throw new Error(name + ' must be between 60 and 604800 seconds');
    }
    return value;
  }
  const lifetimeSeconds = seconds('TEMPLY_INBOX_TTL_SECONDS', 3600);
  const maxLifetimeSeconds = seconds('TEMPLY_INBOX_MAX_TTL_SECONDS', 86400);
  const extensionSeconds = seconds('TEMPLY_INBOX_EXTEND_SECONDS', 600);
  if (maxLifetimeSeconds < lifetimeSeconds) throw new Error('Maximum inbox lifetime is below initial lifetime');
  return { lifetimeSeconds, maxLifetimeSeconds, extensionSeconds };
}
