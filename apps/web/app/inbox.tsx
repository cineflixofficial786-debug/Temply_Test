import { useEffect } from 'react';
import { createApiClient, parseInboxEvent } from '@temply/api-client';
import type { Attachment } from '@temply/contracts';
import { mailboxError, useMailbox } from '@temply/hooks';
import { InboxView } from '../src/inbox/InboxView.web';

const client = createApiClient({ mode: 'web' });
const eventKinds = ['ready', 'message.received', 'message.updated', 'message.deleted', 'inbox.expiring', 'inbox.expired', 'inbox.deleted'];

export default function Inbox() {
  const mailbox = useMailbox(client);
  const { refresh } = mailbox;
  const inboxId = mailbox.inbox?.id;

  useEffect(() => {
    if (!inboxId) return;
    const reconcile = () => { if (!document.hidden) void refresh(true); };
    const fallback = setInterval(reconcile, 12_000);
    document.addEventListener('visibilitychange', reconcile);
    const stream = typeof EventSource === 'function' ? new EventSource(client.eventUrl(inboxId)) : null;
    const handle = (event: Event) => {
      if (!(event instanceof MessageEvent) || typeof event.data !== 'string') return;
      const update = parseInboxEvent(event.type, event.data);
      if (update?.inboxId === inboxId) reconcile();
    };
    for (const type of eventKinds) stream?.addEventListener(type, handle);
    return () => {
      stream?.close();
      clearInterval(fallback);
      document.removeEventListener('visibilitychange', reconcile);
    };
  }, [inboxId, refresh]);

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      mailbox.notify(value.includes('@') ? 'Address copied.' : 'Verification code copied.');
    } catch {
      mailbox.notify('Copy was unavailable. You can select and copy the text manually.', true);
    }
  }

  async function download(attachment: Attachment) {
    try {
      const bytes = await client.download(attachment);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = attachment.filename;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      mailbox.notify('Attachment downloaded.');
    } catch (error) {
      mailbox.notify(mailboxError(error), true);
    }
  }

  return (
    <>
      <title>Inbox | Temply</title>
      <meta name="robots" content="noindex, nofollow" />
      <InboxView model={{
        ...mailbox,
        refresh: () => { void refresh(); },
        generate: () => { void mailbox.generate(); },
        copy: (value) => { void copy(value); },
        download: (attachment) => { void download(attachment); },
      }} />
    </>
  );
}
