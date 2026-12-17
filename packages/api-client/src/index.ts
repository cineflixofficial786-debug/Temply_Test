import {
  addressChoiceSchema, attachmentSchema, credentialSchema, domainListSchema, errorSchema, eventSchema,
  idSchema, inboxListSchema, inboxSchema, markReadSchema, messageDetailSchema, messageListSchema,
  messageQuerySchema, nativeSessionSchema, sessionSchema,
} from '@temply/contracts';
import type { AddressChoice, Attachment, MessageQuery, Session } from '@temply/contracts';
import { deviceRegistrationSchema, deviceSchema } from '@temply/contracts';

type Fetch = typeof fetch;
type Decoder<T> = { safeParse(value: unknown): { success: true; data: T } | { success: false } };
type CredentialStorage = {
  read(): Promise<string | null>;
  write(credential: string): Promise<void>;
  clear(): Promise<void>;
};
type Options = { mode: 'web'; fetch?: Fetch } | {
  mode: 'native'; origin: string; storage: CredentialStorage; allowInsecureHttp?: boolean; fetch?: Fetch;
};

export class ApiError extends Error {
  constructor(status: number, code: string, requestId?: string) {
    super(code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
}

function responseData<T>(decoder: Decoder<T>, value: unknown) {
  const parsed = decoder.safeParse(value);
  if (!parsed.success) throw new ApiError(502, 'INVALID_RESPONSE');
  return parsed.data;
}

function nativeOrigin(options: Extract<Options, { mode: 'native' }>) {
  const url = new URL(options.origin);
  const acceptedScheme = url.protocol === 'https:' || (options.allowInsecureHttp && url.protocol === 'http:');
  if (!acceptedScheme || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Invalid native API origin');
  }
  return url.origin;
}

function pathForInbox(inboxId: string) {
  return '/inboxes/' + idSchema.parse(inboxId);
}
function pathForMessage(inboxId: string, messageId: string) {
  return pathForInbox(inboxId) + '/messages/' + idSchema.parse(messageId);
}

export function parseInboxEvent(type: string, data: string) {
  try {
    if (data.length > 2048) return;
    const payload: unknown = JSON.parse(data);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return;
    const decoded = eventSchema.safeParse({ ...payload, type });
    if (decoded.success) return decoded.data;
  } catch {
    return;
  }
}

export function createApiClient(options: Options) {
  const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
  const base = (options.mode === 'native' ? nativeOrigin(options) : '') + '/api/v1';

  async function request(path: string, method: string, body?: unknown, signal?: AbortSignal, guestCreation = false) {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.mode === 'native' && !guestCreation) {
      const parsed = credentialSchema.safeParse(await options.storage.read());
      if (!parsed.success) throw new ApiError(401, 'SESSION_REQUIRED');
      headers.Authorization = 'Bearer ' + parsed.data;
    }
    if (path.startsWith('/attachments/')) headers.Accept = 'application/octet-stream';
    const response = await fetcher(base + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      signal, redirect: 'error', cache: 'no-store',
      ...(options.mode === 'web' ? { credentials: 'same-origin' as const } : {}),
    });
    if (!response.ok) {
      const code = errorSchema.safeParse(await response.json().catch(() => null));
      throw new ApiError(response.status, code.success ? code.data.code : 'HTTP_ERROR',
        code.success ? code.data.requestId : undefined);
    }
    return response;
  }

  async function json<T>(path: string, method: string, decoder: Decoder<T>, signal?: AbortSignal, body?: unknown) {
    const response = await request(path, method, body, signal);
    return responseData(decoder, await response.json().catch(() => null));
  }

  return {
    async createGuest(signal?: AbortSignal): Promise<Session> {
      const response = await request('/sessions/guest', 'POST', { client: options.mode }, signal, true);
      const body: unknown = await response.json().catch(() => null);
      if (options.mode === 'web') return responseData(sessionSchema, body);
      const { credential, ...session } = responseData(nativeSessionSchema, body);
      await options.storage.write(credential);
      return session;
    },
    async restoreSession(signal?: AbortSignal): Promise<Session | null> {
      try {
        return await json('/session', 'GET', sessionSchema, signal);
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error;
        if (options.mode === 'native') await options.storage.clear();
        return null;
      }
    },
    async revokeSession(signal?: AbortSignal) {
      try { await request('/session', 'DELETE', undefined, signal); }
      catch (error) { if (!(error instanceof ApiError) || error.status !== 401) throw error; }
      if (options.mode === 'native') await options.storage.clear();
    },
    listDomains: (signal?: AbortSignal) => json('/domains', 'GET', domainListSchema, signal),
    listInboxes: (signal?: AbortSignal) => json('/inboxes', 'GET', inboxListSchema, signal),
    getInbox: (id: string, signal?: AbortSignal) => json(pathForInbox(id), 'GET', inboxSchema, signal),
    createInbox: (choice: AddressChoice = {}, signal?: AbortSignal) =>
      json('/inboxes', 'POST', inboxSchema, signal, addressChoiceSchema.parse(choice)),
    changeInbox: (id: string, choice: AddressChoice = {}, signal?: AbortSignal) =>
      json(pathForInbox(id), 'PATCH', inboxSchema, signal, addressChoiceSchema.parse(choice)),
    extendInbox: (id: string, signal?: AbortSignal) => json(pathForInbox(id) + '/extend', 'POST', inboxSchema, signal),
    async deleteInbox(id: string, signal?: AbortSignal) { await request(pathForInbox(id), 'DELETE', undefined, signal); },
    listMessages(id: string, query: MessageQuery = {}, signal?: AbortSignal) {
      const proposal = messageQuerySchema.parse(query);
      const params = new URLSearchParams();
      if (proposal.limit) params.set('limit', String(proposal.limit));
      if (proposal.cursor) params.set('cursor', proposal.cursor);
      const encoded = params.toString();
      const suffix = encoded ? '?' + encoded : '';
      return json(pathForInbox(id) + '/messages' + suffix, 'GET', messageListSchema, signal);
    },
    getMessage: (inboxId: string, messageId: string, signal?: AbortSignal) =>
      json(pathForMessage(inboxId, messageId), 'GET', messageDetailSchema, signal),
    markMessage: (inboxId: string, messageId: string, isRead: boolean, signal?: AbortSignal) =>
      json(pathForMessage(inboxId, messageId), 'PATCH', markReadSchema, signal, { isRead }),
    async deleteMessage(inboxId: string, messageId: string, signal?: AbortSignal) {
      await request(pathForMessage(inboxId, messageId), 'DELETE', undefined, signal);
    },
    async download(attachment: Attachment, signal?: AbortSignal) {
      const item = attachmentSchema.parse(attachment);
      const response = await request('/attachments/' + item.id, 'GET', undefined, signal);
      const advertised = response.headers.get('Content-Length');
      if (advertised && Number(advertised) !== item.byteLength) throw new ApiError(502, 'INVALID_ATTACHMENT_LENGTH');
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length !== item.byteLength) throw new ApiError(502, 'INVALID_ATTACHMENT_LENGTH');
      return bytes;
    },
    eventUrl(id: string) { return base + '/events?inboxId=' + idSchema.parse(id); },
    registerDevice(token: string, platform: 'android' | 'ios', signal?: AbortSignal) {
      return json('/devices', 'POST', deviceSchema, signal, deviceRegistrationSchema.parse({ token, platform }));
    },
    async revokeDevice(id: string, signal?: AbortSignal) {
      try { await request('/devices/' + idSchema.parse(id), 'DELETE', undefined, signal); }
      catch (error) { if (!(error instanceof ApiError) || error.status !== 404) throw error; }
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
