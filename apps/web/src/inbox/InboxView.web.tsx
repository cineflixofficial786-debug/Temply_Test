import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { View, useColorScheme } from 'react-native';
import type { AddressChoice, Attachment, Domain, Inbox, MessageDetail, MessageSummary } from '@temply/contracts';
import { dark, light } from '@temply/design-tokens';
import './utility.css';

export type InboxViewModel = {
  phase: 'connecting' | 'ready' | 'unavailable';
  inbox: Inbox | null;
  messages: MessageSummary[];
  domains: Domain[];
  message: MessageDetail | null;
  nextCursor?: string | null;
  secondsLeft: number | null;
  busy: boolean;
  error?: string | null;
  notice?: string | null;
  refresh(): void;
  generate(): void;
  copy(value: string): void;
  change(choice: AddressChoice): Promise<boolean>;
  removeInbox(): Promise<boolean>;
  extend(): void;
  open(id: string): void;
  closeMessage(): void;
  removeMessage(): Promise<boolean>;
  download(attachment: Attachment): void;
  nextPage(): void;
};

type Appearance = 'system' | 'light' | 'dark';
const storedTheme = 'temply:appearance';

function useAppearance() {
  const [appearance, setAppearance] = useState<Appearance>('system');
  const [hydrated, setHydrated] = useState(false);
  const system = useColorScheme();

  useEffect(() => {
    try {
      const preference = window.localStorage.getItem(storedTheme);
      if (preference === 'light' || preference === 'dark') setAppearance(preference);
    } catch {
      // The current browsing session can still change appearance.
    }
    setHydrated(true);
  }, []);

  function choose(next: Appearance) {
    setAppearance(next);
    try { window.localStorage.setItem(storedTheme, next); } catch { /* storage unavailable */ }
  }

  const theme = appearance === 'system' ? (hydrated && system === 'dark' ? 'dark' : 'light') : appearance;
  return { appearance, theme, choose };
}

const actionPaths = {
  copy: ['M9 9h11v11H9z', 'M15 9V4H4v11h5'],
  refresh: ['M20 8a8 8 0 1 0 1 7', 'M20 3v5h-5'],
  change: ['m14 5 5 5', 'M4 20l5-1L21 7l-4-4L5 15l-1 5z'],
  delete: ['M4 7h16', 'M9 7V4h6v3', 'm6 7 1 13h10l1-13', 'M10 10v7', 'M14 10v7'],
} as const;

function ActionIcon({ name }: { name: keyof typeof actionPaths }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    {actionPaths[name].map((path) => <path key={path} d={path} />)}
  </svg>;
}

function countdown(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function Reader({ model, confirm }: { model: InboxViewModel; confirm(): void }) {
  const [html, setHtml] = useState(false);
  const message = model.message;
  if (!message) return null;
  const formatted = html && message.html
    ? message.html.replace(/<a\b[^>]*>/gi, '<span>').replace(/<\/a>/gi, '</span>') : null;

  return <article className="tm-reader">
    <button type="button" className="tm-link" onClick={model.closeMessage}>Back to inbox</button>
    <h2>{message.subject || 'No subject'}</h2>
    <p className="tm-meta">{message.senderName || message.senderAddress || 'Unknown sender'}
      {message.senderName && message.senderAddress ? ' · ' + message.senderAddress : ''}</p>
    {message.otp && <div className="tm-otp"><code>{message.otp}</code>
      <button type="button" onClick={() => model.copy(message.otp!)}>Copy code</button></div>}
    {message.html && <button type="button" className="tm-link" onClick={() => setHtml(!html)}>
      {html ? 'Show plain text' : 'Show formatted message'}
    </button>}
    {formatted
      ? <iframe title="Formatted message" className="tm-email-frame" sandbox="" referrerPolicy="no-referrer"
          srcDoc={'<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; form-action \'none\'; style-src \'unsafe-inline\'"><style>body{font:16px system-ui;overflow-wrap:anywhere}</style>' + formatted} />
      : <p className="tm-body-text">{message.bodyText || 'This message has no plain text.'}</p>}
    {message.attachments.length > 0 && <section className="tm-attachments">
      <h3>Attachments</h3>
      {message.attachments.map((attachment) =>
        <button key={attachment.id} type="button" disabled={model.busy} onClick={() => model.download(attachment)}>{attachment.filename}</button>)}
    </section>}
    <button type="button" className="tm-danger" disabled={model.busy} onClick={confirm}>Delete message</button>
  </article>;
}

export function InboxView({ model }: { model: InboxViewModel }) {
  const { appearance, theme, choose } = useAppearance();
  const palette = theme === 'dark' ? dark : light;
  const vars: CSSProperties & Record<string, string> = {
    '--tm-bg': palette.background, '--tm-ink': palette.ink, '--tm-surface': palette.surface,
    '--tm-muted': palette.muted, '--tm-line': palette.line, '--tm-accent': palette.link,
    '--tm-neutral': palette.neutral, '--tm-error': palette.error,
    '--tm-control': palette.control,
    '--tm-header': light.ink, '--tm-header-text': light.surface, '--tm-primary': light.primary,
    '--tm-header-control': dark.control,
  };
  const changeDialog = useRef<HTMLDialogElement>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const [deleteTarget, setDeleteTarget] = useState<'message' | 'inbox'>('inbox');
  const canManage = model.phase === 'ready' && !model.busy;
  const hasInbox = Boolean(model.inbox);

  function confirmDelete(target: 'message' | 'inbox') {
    setDeleteTarget(target);
    deleteDialog.current?.showModal();
  }

  async function submitChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const domainId = String(form.get('domain') ?? '');
    const localPart = String(form.get('local') ?? '').trim();
    if (await model.change({ ...(domainId ? { domainId } : {}), ...(localPart ? { localPart } : {}) })) {
      changeDialog.current?.close();
    }
  }

  return <View style={{ flex: 1, minHeight: 0 }}>
    <div className="tm-tool" data-theme={theme} style={vars}>
      <header className="tm-masthead">
        <div className="tm-wrap tm-top">
          <a href="/" aria-label="Temply home"><img src="/v7/Temply-Logo-Reversed.svg" alt="Temply" width="118" height="32" /></a>
          <label>Appearance
            <select value={appearance} onChange={(event) => choose(event.currentTarget.value as Appearance)}>
              <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
            </select>
          </label>
        </div>
        <section className="tm-wrap tm-generator" aria-labelledby="tm-address-title">
          <h1 id="tm-address-title">Your temporary email address</h1>
          <div className="tm-address">
            <input aria-label="Temporary email address" readOnly value={model.inbox?.address ?? ''} placeholder={model.phase === 'connecting' ? 'Connecting…' : 'No active address'} />
            <button type="button" className="tm-primary" disabled={!canManage || !hasInbox}
              onClick={() => model.inbox && model.copy(model.inbox.address)}><ActionIcon name="copy" /> Copy</button>
          </div>
          <div className="tm-timer">
            {model.secondsLeft !== null && <span>{countdown(model.secondsLeft)} remaining</span>}
            {hasInbox ? <button type="button" disabled={!canManage} onClick={model.extend}>Extend time</button>
              : model.phase === 'ready' && <button type="button" disabled={!canManage} onClick={model.generate}>Generate address</button>}
          </div>
        </section>
      </header>

      <main className="tm-wrap tm-main">
        <div className="tm-actions" role="group" aria-label="Inbox actions">
          <button type="button" disabled={!canManage || !hasInbox} onClick={() => model.inbox && model.copy(model.inbox.address)}><ActionIcon name="copy" /> Copy</button>
          <button type="button" disabled={model.busy} onClick={model.refresh}><ActionIcon name="refresh" /> Refresh</button>
          <button type="button" disabled={!canManage || !hasInbox} onClick={() => changeDialog.current?.showModal()}><ActionIcon name="change" /> Change</button>
          <button type="button" className="tm-danger" disabled={!canManage || !hasInbox} onClick={() => confirmDelete('inbox')}><ActionIcon name="delete" /> Delete</button>
        </div>
        {(model.notice || model.error) && <p className={model.error ? 'tm-error' : 'tm-notice'} role={model.error ? 'alert' : 'status'}>{model.error ?? model.notice}</p>}
        <section className="tm-inbox" aria-label="Inbox">
          {!model.message ? <>
            <h2 id="tm-inbox-title">Inbox</h2>
            <table>
              <thead><tr><th scope="col">Sender</th><th scope="col">Subject</th><th scope="col">View</th></tr></thead>
              <tbody>
                {model.messages.map((message) => <tr key={message.id}>
                  <td>{message.senderName || message.senderAddress || 'Unknown sender'}</td>
                  <td>{!message.readAt && <span className="tm-unread" role="img" aria-label="Unread" />}{message.subject || 'No subject'}</td>
                  <td><button type="button" onClick={() => model.open(message.id)} aria-label={'View ' + (message.subject || 'message')}>View</button></td>
                </tr>)}
                {!model.messages.length && <tr className="tm-empty"><td colSpan={3}>
                  <span>{model.phase === 'connecting' ? 'Loading inbox' : model.phase === 'unavailable' ? 'Inbox unavailable' : hasInbox ? 'Waiting for incoming messages' : 'No active inbox'}</span>
                </td></tr>}
              </tbody>
            </table>
            {model.nextCursor && <button className="tm-more" type="button" disabled={model.busy} onClick={model.nextPage}>Load more</button>}
          </> : <Reader key={model.message.id} model={model} confirm={() => confirmDelete('message')} />}
        </section>
        <section className="tm-help" aria-labelledby="tm-help-title">
          <h2 id="tm-help-title">About temporary email</h2>
          <p>Use Temply to receive a short-lived confirmation or test your own email flow. Keep important accounts and recovery messages in a permanent inbox.</p>
          <details><summary>Can I send or reply?</summary><p>Temply is receive-only.</p></details>
          <details><summary>Why did a site reject my address?</summary><p>Some sites block disposable email. Use an address that the site accepts.</p></details>
        </section>
      </main>

      <dialog ref={changeDialog} className="tm-dialog" aria-labelledby="tm-change-title">
        <form onSubmit={(event) => { void submitChange(event); }}>
          <h2 id="tm-change-title">Change address</h2>
          <p>Changing the address closes the current inbox.</p>
          <label>Domain <select name="domain" defaultValue=""><option value="">Current domain</option>
            {model.domains.map((domain) => <option key={domain.id} value={domain.id}>{domain.hostname}</option>)}
          </select></label>
          <label>Custom name <input name="local" maxLength={64} autoCapitalize="none" autoComplete="off" placeholder="Leave blank for a random name" /></label>
          <div className="tm-dialog-actions"><button type="button" onClick={() => changeDialog.current?.close()}>Cancel</button>
            <button type="submit" className="tm-primary" disabled={model.busy}>Change address</button></div>
        </form>
      </dialog>
      <dialog ref={deleteDialog} className="tm-dialog" aria-labelledby="tm-delete-title">
        <h2 id="tm-delete-title">Delete {deleteTarget === 'inbox' ? 'this inbox' : 'this message'}?</h2>
        <p>{deleteTarget === 'inbox' ? 'The address will stop receiving mail and its messages will be removed.' : 'This message and its attachments will be removed.'}</p>
        <div className="tm-dialog-actions"><button type="button" onClick={() => deleteDialog.current?.close()}>Cancel</button>
          <button type="button" className="tm-danger" disabled={model.busy} onClick={() => {
            const pending = deleteTarget === 'inbox' ? model.removeInbox() : model.removeMessage();
            void pending.then((done) => { if (done) deleteDialog.current?.close(); });
          }}>Delete</button></div>
      </dialog>
    </div>
  </View>;
}
