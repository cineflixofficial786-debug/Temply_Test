import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@temply/api-client';
import type { ApiClient } from '@temply/api-client';
import type { AddressChoice, Domain, Inbox, MessageDetail, MessageSummary, Session } from '@temply/contracts';

type State = {
  phase: 'connecting' | 'ready' | 'unavailable';
  session: Session | null;
  inbox: Inbox | null;
  expiredAddress: string | null;
  domains: Domain[];
  messages: MessageSummary[];
  message: MessageDetail | null;
  nextCursor: string | null;
  busy: boolean;
  error: string | null;
  notice: string | null;
  observedAt: number;
};
type Work = (client: ApiClient, current: State, signal: AbortSignal) => Promise<Partial<State>>;
const emptyItems = { inbox: null, messages: [], message: null, nextCursor: null };
const emptyState: State = {
  ...emptyItems, expiredAddress: null, phase: 'connecting', session: null, domains: [], busy: true, error: null, notice: null, observedAt: 0,
};

export function mailboxError(error: unknown) {
  if (error instanceof ApiError) {
    const texts: Record<string, string> = {
      SESSION_REQUIRED: 'Your session ended. Refresh to reconnect.',
      INBOX_GONE: 'This inbox has expired or been deleted.',
      ADDRESS_UNAVAILABLE: 'That address is unavailable. Try another name.',
      DOMAIN_UNAVAILABLE: 'No matching receiving domain is available.',
      ACTIVE_INBOX_EXISTS: 'There is already an active inbox. Refresh to find it.',
      EXTENSION_LIMIT: 'This inbox has reached its extension limit.',
      RATE_LIMITED: 'Too many requests. Try again shortly.',
      ALLOCATION_RATE_LIMIT: 'Too many address changes. Try again shortly.',
      MESSAGE_NOT_FOUND: 'This message is no longer available.',
      ATTACHMENT_UNAVAILABLE: 'This attachment is temporarily unavailable.',
    };
    if (texts[error.code]) return texts[error.code];
    if (error.status === 429) return 'Too many requests. Try again shortly.';
  }
  if (error instanceof Error && error.name === 'ZodError') {
    return 'Enter a valid value. An address name can use lowercase letters, digits, hyphens and underscores.';
  }
  return 'Temply could not complete that request. Check your connection and try again.';
}

function inboxState(inbox: Inbox | null): Partial<State> {
  return { ...emptyItems, inbox, expiredAddress: null, observedAt: Date.now() };
}

async function synchronize(api: ApiClient, current: State, signal: AbortSignal): Promise<Partial<State>> {
  const restored = current.session ?? await api.restoreSession(signal);
  const session = restored ?? await api.createGuest(signal);
  const [known, listing] = await Promise.all([
    current.session ? { domains: current.domains } : api.listDomains(signal),
    api.listInboxes(signal),
  ]);
  let inbox = listing.inboxes[0] ?? null;
  if (!inbox) return { ...inboxState(null), phase: 'ready', session, domains: known.domains };
  const page = await api.listMessages(inbox.id, { limit: 20 }, signal);
  let message = current.inbox?.id === inbox.id ? current.message : null;
  if (message) {
    try { message = await api.getMessage(inbox.id, message.id, signal); }
    catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) throw error;
      message = null;
    }
  }
  return {
    phase: 'ready', session, domains: known.domains, inbox, message,
    messages: page.messages, nextCursor: page.nextCursor, observedAt: Date.now(),
  };
}

export function useMailbox(api: ApiClient | null) {
  const [state, setState] = useState<State>(() => api ? emptyState : { ...emptyState, phase: 'unavailable', busy: false });
  const [clock, setClock] = useState(Date.now);
  const latest = useRef(state);
  const active = useRef(false);
  const running = useRef<{ controller: AbortController; quietly: boolean } | null>(null);

  const update = useCallback((patch: Partial<State>) => {
    if (!active.current) return;
    const updated = { ...latest.current, ...patch };
    latest.current = updated;
    setState(updated);
  }, []);

  const act = useCallback(async (work: Work, quietly = false) => {
    if (!api || !active.current) return false;
    if (running.current) {
      if (quietly || !running.current.quietly) return false;
      running.current.controller.abort();
    }
    const controller = new AbortController();
    running.current = { controller, quietly };
    const before = latest.current;
    if (!quietly) update({ busy: true, error: null, notice: null });

    try {
      const result = await work(api, before, controller.signal);
      if (controller.signal.aborted) return false;
      const changedSelection = quietly && latest.current.message?.id !== before.message?.id;
      update({ ...result, ...(changedSelection ? { message: latest.current.message } : {}), error: null });
      return true;
    } catch (error) {
      if (controller.signal.aborted) return false;
      if (error instanceof ApiError && error.status === 401) {
        update({ ...emptyItems, phase: 'unavailable', session: null, domains: [], error: mailboxError(error) });
      } else if (error instanceof ApiError && error.status === 410) {
        update({ ...inboxState(null), expiredAddress: before.inbox?.address ?? latest.current.inbox?.address ?? null,
          phase: 'ready', error: mailboxError(error) });
      } else {
        update({ error: mailboxError(error), phase: before.session ? before.phase : 'unavailable' });
      }
      return false;
    } finally {
      if (running.current?.controller === controller) {
        running.current = null;
        if (!quietly) update({ busy: false });
      }
    }
  }, [api, update]);

  const refresh = useCallback((quietly = false) => act(synchronize, quietly), [act]);
  const open = useCallback((id: string) => act(async (client, current, signal) => {
    if (!current.inbox) return {};
    const message = await client.getMessage(current.inbox.id, id, signal);
    const readAt = message.readAt ?? (await client.markMessage(current.inbox.id, id, true, signal)).readAt;
    return { message: { ...message, readAt }, messages: current.messages.map((item) =>
      item.id === id ? { ...item, readAt } : item) };
  }), [act]);
  const closeMessage = useCallback(() => update({ message: null, notice: null }), [update]);
  useEffect(() => {
    active.current = true;
    const start = setTimeout(() => {
      if (api) void refresh();
      else update({ ...emptyState, phase: 'unavailable', busy: false });
    }, 0);
    return () => {
      active.current = false;
      clearTimeout(start);
      running.current?.controller.abort();
      running.current = null;
    };
  }, [api, refresh, update]);

  useEffect(() => {
    if (!state.inbox) return;
    const interval = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [state.inbox]);

  const secondsLeft = state.inbox ? Math.max(0, Math.ceil((Date.parse(state.inbox.expiresAt)
    - Date.parse(state.inbox.serverNow) - Math.max(0, clock - state.observedAt)) / 1000)) : null;
  const expired = secondsLeft === 0;
  useEffect(() => { if (expired) void refresh(true); }, [expired, refresh]);

  return {
    ...state, ...(expired ? emptyItems : {}), secondsLeft,
    refresh,
    notify: (notice: string, error = false) => update(error ? { error: notice, notice: null } : { notice, error: null }),
    generate(choice: AddressChoice = {}) {
      return act(async (client, _current, signal) => {
        const inbox = await client.createInbox(choice, signal);
        return { ...inboxState(inbox), notice: 'Address created.' };
      });
    },
    change(choice: AddressChoice) {
      return act(async (client, current, signal) => {
        if (!current.inbox) return {};
        const inbox = await client.changeInbox(current.inbox.id, choice, signal);
        return { ...inboxState(inbox), notice: 'Address changed.' };
      });
    },
    removeInbox() {
      return act(async (client, current, signal) => {
        if (!current.inbox) return {};
        await client.deleteInbox(current.inbox.id, signal);
        return { ...inboxState(null), notice: 'Inbox deleted.' };
      });
    },
    revokeSession() {
      return act(async (client) => {
        await client.revokeSession();
        return { ...emptyItems, session: null, domains: [], phase: 'ready' as const, notice: 'Session ended.' };
      });
    },
    extend() {
      return act(async (client, current, signal) => {
        if (!current.inbox) return {};
        return { inbox: await client.extendInbox(current.inbox.id, signal), observedAt: Date.now(), notice: 'Time extended.' };
      });
    },
    open,
    closeMessage,
    removeMessage() {
      return act(async (client, current, signal) => {
        if (!current.inbox || !current.message) return {};
        const id = current.message.id;
        await client.deleteMessage(current.inbox.id, id, signal);
        return { message: null, messages: current.messages.filter((item) => item.id !== id), notice: 'Message deleted.' };
      });
    },
    nextPage() {
      return act(async (client, current, signal) => {
        if (!current.inbox || !current.nextCursor) return {};
        const page = await client.listMessages(current.inbox.id, { limit: 20, cursor: current.nextCursor }, signal);
        const previous = new Set(current.messages.map(({ id }) => id));
        return { messages: [...current.messages, ...page.messages.filter(({ id }) => !previous.has(id))], nextCursor: page.nextCursor };
      });
    },
  };
}
