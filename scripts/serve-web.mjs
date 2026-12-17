import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, request as forward } from 'node:http';
import { extname, resolve, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dist = fileURLToPath(new URL('../apps/web/dist/', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.mp4': 'video/mp4', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};
const hops = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'proxy-connection', 'te', 'trailer']);

function downstream(headers) {
  return Object.fromEntries(Object.entries(headers).filter(([name]) => !hops.has(name)));
}

function proxy(port, incoming, response) {
  const target = forward({
    host: '127.0.0.1', port, path: incoming.url, method: incoming.method,
    headers: { ...downstream(incoming.headers), host: '127.0.0.1:' + port },
  }, (upstream) => {
    response.writeHead(upstream.statusCode ?? 502, downstream(upstream.headers));
    upstream.on('error', () => response.destroy());
    upstream.pipe(response);
  });
  target.on('error', () => {
    if (response.headersSent) response.destroy();
    else response.writeHead(502, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      .end(JSON.stringify({ code: 'API_UNAVAILABLE' }));
  });
  incoming.on('aborted', () => target.destroy());
  response.once('close', () => target.destroy());
  incoming.pipe(target);
}

async function serveFile(request, response, path, status = 200) {
  const info = await stat(path);
  if (!info.isFile()) { response.writeHead(404).end(); return; }
  let start = 0;
  let end = info.size - 1;
  const extension = extname(path);
  const headers = {
    'Content-Type': types[extension] ?? 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': extension === '.html' ? 'no-store' : 'no-cache',
  };

  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
  if (extension === '.mp4') {
    headers['Accept-Ranges'] = 'bytes';
    if (range) {
      start = Number(range[1]);
      end = Math.min(end, range[2] ? Number(range[2]) : end);
      if (start > end) { response.writeHead(416, { 'Content-Range': 'bytes */' + info.size }).end(); return; }
      headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + info.size;
      status = 206;
    }
  }
  headers['Content-Length'] = end - start + 1;
  response.writeHead(status, headers);
  if (request.method === 'HEAD' || end < start) { response.end(); return; }
  const stream = createReadStream(path, { start, end });
  stream.on('error', () => response.destroy());
  response.once('close', () => stream.destroy());
  stream.pipe(response);
}

export async function startLocalWeb({ apiPort = 3001, port = 8081 } = {}) {
  const server = createServer(async (incoming, response) => {
    try {
      const path = decodeURIComponent(new URL(incoming.url, 'http://localhost').pathname);
      if (path === '/api/v1' || path.startsWith('/api/v1/')) { proxy(apiPort, incoming, response); return; }
      if (!['GET', 'HEAD'].includes(incoming.method)) { response.writeHead(405).end(); return; }
      const candidate = path === '/' ? 'index.html'
        : path === '/inbox' || path === '/inbox/' ? 'inbox.html'
        : path.startsWith('/_expo/') || path.startsWith('/assets/') || path.startsWith('/v7/') ? path.slice(1)
        : '+not-found.html';
      if (candidate.includes('\\') || candidate.includes('\0') || candidate.split('/').includes('..')) {
        response.writeHead(400).end();
        return;
      }
      const file = resolve(dist, candidate);
      const location = relative(dist, file);
      if (!location || location === '..' || location.startsWith('..' + sep)) {
        response.writeHead(404).end();
        return;
      }
      await serveFile(incoming, response, file, candidate === '+not-found.html' ? 404 : 200);
    } catch (error) {
      if (response.headersSent) response.destroy();
      else response.writeHead(error?.code === 'ENOENT' ? 404 : 500).end();
    }
  });

  await new Promise((ready, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', ready);
  });
  const actual = server.address().port;
  return {
    origin: 'http://127.0.0.1:' + actual,
    async close() {
      await new Promise((done) => { server.close(done); server.closeAllConnections(); });
    },
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  function portFor(variable, fallback) {
    const port = Number(process.env[variable] ?? fallback);
    if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('Invalid ' + variable);
    return port;
  }
  await stat(resolve(dist, 'index.html'));
  const port = portFor('TEMPLY_WEB_PORT', 8081);
  const preview = await startLocalWeb({ apiPort: portFor('API_PORT', 3001), port });
  console.info('Temply local web preview: http://localhost:' + new URL(preview.origin).port);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void preview.close(); });
}
