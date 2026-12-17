import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export const kit = resolve('design/Temply-Design-Kit-V7');
const dist = resolve('apps/web/dist');
const routes = new Map([
  ['/reference', [join(kit, 'reference/Temply-Landing-V7.html'), 'text/html; charset=utf-8']],
  ['/', [join(dist, 'index.html'), 'text/html; charset=utf-8']],
  ['/inbox', [join(dist, 'inbox.html'), 'text/html; charset=utf-8']],
  ['/v7/Temply-Demo-Preview.png', [join(dist, 'v7/Temply-Demo-Preview.png'), 'image/png']],
  ['/v7/Temply-Product-Demo.mp4', [join(dist, 'v7/Temply-Product-Demo.mp4'), 'video/mp4']],
  ['/v7/libraries.js', [join(dist, 'v7/libraries.js'), 'text/javascript; charset=utf-8']],
  ['/v7/Temply-Logo-Reversed.svg', [join(dist, 'v7/Temply-Logo-Reversed.svg'), 'image/svg+xml']],
]);

export async function startV7Preview() {
  const server = createServer(async (request, response) => {
    try {
      const path = new URL(request.url, 'http://localhost').pathname;
      const bundle = /^\/_expo\/static\/js\/web\/[a-z0-9_+~-]+\.js$/i.test(path)
        ? [join(dist, path.slice(1)), 'text/javascript; charset=utf-8'] : undefined;
      const styles = /^\/_expo\/static\/css\/[a-z0-9_+~-]+\.css$/i.test(path)
        ? [join(dist, path.slice(1)), 'text/css; charset=utf-8'] : undefined;
      const file = routes.get(path) ?? bundle ?? styles;
      if (!file) { response.writeHead(404).end(); return; }
      const bytes = await readFile(file[0]);
      const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
      if (file[1] === 'video/mp4' && range) {
        const start = Number(range[1]);
        const end = Math.min(range[2] ? Number(range[2]) : bytes.length - 1, bytes.length - 1);
        if (start > end) { response.writeHead(416, { 'Content-Range': 'bytes */' + bytes.length }).end(); return; }
        response.writeHead(206, {
          'Content-Type': file[1], 'Content-Length': end - start + 1,
          'Content-Range': 'bytes ' + start + '-' + end + '/' + bytes.length, 'Accept-Ranges': 'bytes',
        }).end(bytes.subarray(start, end + 1));
        return;
      }
      response.writeHead(200, { 'Content-Type': file[1], 'Content-Length': bytes.length }).end(bytes);
    } catch {
      response.writeHead(500).end();
    }
  });
  await new Promise((ready, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', ready);
  });
  return { origin: 'http://127.0.0.1:' + server.address().port, close: () => server.close() };
}
