type Result = { status: 'sent'; ticket?: string } | { status: 'retry' | 'invalid' | 'failed' };
export type PushProvider = {
  send(token: string, ids: { inboxId: string; messageId: string }): Promise<Result>;
  receipt(ticket: string): Promise<Result>;
};
const endpoint = 'https://exp.host/--/api/v2/push/';

function interpret(value: unknown): Result {
  if (!value || typeof value !== 'object') return { status: 'retry' };
  const result = value as { status?: unknown; id?: unknown; details?: { error?: unknown } };
  if (result.status === 'ok') {
    const ticket = typeof result.id === 'string' && result.id.length <= 120 ? result.id : undefined;
    return { status: 'sent', ticket };
  }
  if (result.status !== 'error') return { status: 'retry' };
  const code = result.details?.error;
  if (code === 'DeviceNotRegistered') return { status: 'invalid' };
  if (code === 'MessageRateExceeded') return { status: 'retry' };
  return { status: 'failed' };
}

export function expoPushProvider(accessToken: string, transport = globalThis.fetch): PushProvider {
  async function post(path: 'send' | 'getReceipts', body: object): Promise<{ data?: unknown } | undefined> {
    try {
      const response = await transport(endpoint + path, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
        headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) return undefined;
      const parsed: unknown = await response.json();
      if (parsed && typeof parsed === 'object') return parsed as { data?: unknown };
    } catch {
      return undefined;
    }
  }

  return {
    async send(to, ids) {
      const response = await post('send', {
        to, title: 'Temply', body: 'You have new mail.', channelId: 'inbox', ttl: 120,
        categoryId: 'temply.message',
        data: { type: 'temply.message', ...ids },
      });
      const data = response?.data;
      return interpret(Array.isArray(data) ? data[0] : data);
    },
    async receipt(ticket) {
      const response = await post('getReceipts', { ids: [ticket] });
      const data = response?.data;
      return interpret(data && typeof data === 'object' && Object.hasOwn(data, ticket)
        ? (data as Record<string, unknown>)[ticket] : undefined);
    },
  };
}
