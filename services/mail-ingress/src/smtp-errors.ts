import { isIP } from 'node:net';

export type SmtpErrorContext = {
  code: string;
  message: string;
  remoteAddress?: string;
};

export function getSmtpErrorContext(input: unknown): SmtpErrorContext {
  const error = input instanceof Error ? input as Error & { code?: unknown; remoteAddress?: unknown } : undefined;
  const rawCode = error?.code;
  const rawMessage = error?.message ?? 'Unknown SMTP server error';
  const rawAddress = error?.remoteAddress;
  const context: SmtpErrorContext = {
    code: typeof rawCode === 'string' && /^[A-Z][A-Z0-9_]{0,31}$/.test(rawCode) ? rawCode : 'UNKNOWN',
    message: String(rawMessage).replace(/[\r\n\t]/g, ' ').replace(/[^\x20-\x7e]/g, '?').slice(0, 240),
  };
  if (typeof rawAddress === 'string' && isIP(rawAddress)) context.remoteAddress = rawAddress;
  return context;
}

export type SmtpSessionPhase = 'accepted' | 'greeted' | 'mail_from' | 'recipient' | 'data';

export function getSmtpSocketCloseContext(
  hadError: boolean,
  remoteAddress: unknown,
  smtpPhase: SmtpSessionPhase,
) {
  const context: SmtpErrorContext = {
    code: hadError ? 'SOCKET_CLOSE_ERROR' : 'SOCKET_CLOSED',
    message: hadError
      ? `Socket closed after SMTP phase ${smtpPhase}; hadError=true and Node supplied no Error object`
      : `Socket closed after SMTP phase ${smtpPhase}; hadError=false`,
  };
  if (typeof remoteAddress === 'string' && isIP(remoteAddress)) context.remoteAddress = remoteAddress;
  return { ...context, hadError, smtpPhase };
}

export function logSmtpSocketClose(
  hadError: boolean,
  remoteAddress: unknown,
  smtpPhase: SmtpSessionPhase,
  write: (line: string) => void = console.error,
) {
  const context = getSmtpSocketCloseContext(hadError, remoteAddress, smtpPhase);
  write(JSON.stringify({ event: 'smtp_connection_socket_closed', ...context }));
  return context;
}

export function isSmtpListenerError(error: unknown, listenerErrors: WeakSet<object>) {
  return typeof error === 'object' && error !== null && listenerErrors.has(error);
}
