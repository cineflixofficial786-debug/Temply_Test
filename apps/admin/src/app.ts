import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { light } from '@temply/design-tokens';

export type ConsoleConfig = { apiOrigin: string; origin: string };
type Domain = { id: string; hostname: string; enabled: boolean };
type Overview = { role: 'viewer' | 'operator'; metrics: {
  activeInboxes: number; pendingMail: number; failedMail: number; pendingPush: number;
}; domains: Domain[] };
type Audit = { entries: { id: string; actor: string; previous: boolean; enabled: boolean; targetId: string; createdAt: string }[] };
const safeHeaders = {
  'Cache-Control': 'private, no-store', 'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow',
};

function escape(value: unknown) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, (character) => entities[character as keyof typeof entities]);
}

function document(content: string) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Temply Operations</title><style>
    :root{--bg:${light.background};--ink:${light.ink};--surface:${light.surface};--muted:${light.muted};--line:${light.line};--accent:${light.primary};--control:${light.control}}
    *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}
    header{background:var(--ink);color:var(--surface);padding:20px max(16px,calc((100% - 1080px)/2));font-weight:750}
    main{width:min(1080px,100% - 32px);margin:32px auto 64px}h1{font-size:clamp(28px,4vw,44px);margin:0}
    h2{margin:0 0 16px}p{margin:0 0 16px}.muted{color:var(--muted)}
    .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:12px;margin:24px 0}
    .stats div,section{padding:18px;border:1px solid var(--line);border-radius:14px;background:var(--surface)}
    .stats dt{color:var(--muted)}.stats dd{margin:0;font-size:32px;font-weight:750}section{margin-top:20px}
    .table{overflow:auto}table{width:100%;border-collapse:collapse;text-align:left}
    th,td{padding:12px;border-bottom:1px solid var(--line)}th{white-space:nowrap}
    button{font:inherit;min-height:44px;padding:6px 12px;background:var(--surface);border:1px solid var(--control);color:var(--ink);border-radius:8px;cursor:pointer}
    button:focus-visible{outline:2px solid var(--accent);outline-offset:3px}.changes{overflow-wrap:anywhere}
    </style><header>Temply Operations</header><main>${content}</main></html>`;
}

function dashboard(overview: Overview, audit: Audit) {
  const cards = [
    ['Active inboxes', overview.metrics.activeInboxes], ['Pending mail', overview.metrics.pendingMail],
    ['Failed mail', overview.metrics.failedMail], ['Pending push', overview.metrics.pendingPush],
  ];
  return document(`<h1>Service overview</h1><p class="muted">Access: ${escape(overview.role)}</p>
    <dl class="stats">${cards.map(([name, value]) => `<div><dt>${escape(name)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>
    <section><h2>Receiving domains</h2><div class="table"><table><thead><tr><th scope="col">Hostname</th><th scope="col">Status</th><th scope="col">Control</th></tr></thead><tbody>
    ${overview.domains.map((domain) => `<tr><td>${escape(domain.hostname)}</td><td>${domain.enabled ? 'Enabled' : 'Paused'}</td>
      <td>${overview.role === 'operator' ? `<form action="/domain" method="post">
        <input name="id" type="hidden" value="${escape(domain.id)}"><input name="enabled" type="hidden" value="${!domain.enabled}">
        <button type="submit">${domain.enabled ? 'Pause receiving' : 'Enable receiving'}</button>
      </form>` : 'View only'}</td></tr>`).join('')}
    </tbody></table></div></section>
    <section><h2>Recent domain changes</h2>
    ${audit.entries.length ? `<div class="table"><table class="changes"><thead><tr><th scope="col">Time (UTC)</th><th scope="col">Domain ID</th><th scope="col">Actor</th><th scope="col">Change</th></tr></thead><tbody>
    ${audit.entries.map((entry) => `<tr><td>${escape(entry.createdAt)}</td><td>${escape(entry.targetId)}</td><td>${escape(entry.actor.slice(0, 12))}</td>
      <td>${entry.previous ? 'Enabled' : 'Paused'} → ${entry.enabled ? 'Enabled' : 'Paused'}</td></tr>`).join('')}
    </tbody></table></div>` : '<p>No domain changes recorded.</p>'}</section>`);
}

function send(response: ServerResponse, status: number, body: string) {
  response.writeHead(status, safeHeaders).end(body);
}

async function domainForm(request: IncomingMessage) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') return;
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of request) {
    if (!Buffer.isBuffer(chunk) || (bytes += chunk.length) > 4096) return;
    chunks.push(chunk);
  }
  const input = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  if (input.size !== 2 || input.getAll('id').length !== 1 || input.getAll('enabled').length !== 1) return;
  const id = input.get('id') ?? '';
  const enabled = input.get('enabled');
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) || (enabled !== 'true' && enabled !== 'false')) return;
  return { id, enabled: enabled === 'true' };
}

export function createAdminServer(config?: ConsoleConfig) {
  return createServer({ maxHeaderSize: 16_384, requestTimeout: 10_000 }, async (request, response) => {
    const error = (status: number, message: string) => send(response, status, document('<h1>' + escape(message) + '</h1>'));
    if (!config) { error(503, 'Administration is unavailable'); return; }
    const authorization = request.headers.authorization;
    if (!authorization) { error(401, 'Administrator sign-in required'); return; }
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    const call = (route: string, body?: { enabled: boolean }) =>
      fetch(config.apiOrigin + '/api/admin/v1/' + route, {
        method: body ? 'PATCH' : 'GET', redirect: 'error', signal: AbortSignal.timeout(6000),
        headers: { Authorization: authorization, Accept: 'application/json',
          ...(body ? { Origin: config.origin, 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    try {
      if (request.method === 'GET' && path === '/') {
        const overview = await call('overview');
        if (!overview.ok) { error(overview.status === 401 ? 401 : 503, 'Administration is unavailable'); return; }
        const audit = await call('audit');
        if (!audit.ok) { error(audit.status === 401 ? 401 : 503, 'Audit is unavailable'); return; }
        send(response, 200, dashboard(await overview.json() as Overview, await audit.json() as Audit));
      } else if (request.method === 'POST' && path === '/domain') {
        if (request.headers.origin !== config.origin) { error(403, 'Operation denied'); return; }
        const form = await domainForm(request);
        if (!form) { error(400, 'Invalid domain change'); return; }
        const changed = await call('domains/' + form.id, { enabled: form.enabled });
        if (!changed.ok) { error([401, 403, 404].includes(changed.status) ? changed.status : 503, 'Domain change unavailable'); return; }
        response.writeHead(303, { ...safeHeaders, Location: '/' }).end();
      } else { error(404, 'Page not found'); }
    } catch { error(503, 'Administration is temporarily unavailable'); }
  });
}
