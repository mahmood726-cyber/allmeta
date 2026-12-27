// A web server of the test's own, so that a test decides what the site answers.
// page.route() can't do that for a page with a service worker outside Chromium: in Firefox and WebKit it does not see the
// requests that the worker makes, and in WebKit it stops requests that the worker would have answered from its copy.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, normalize, sep } from 'node:path';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };

// answer(pathname) may return a string to send instead of the file, or false to break the connection.
export async function ownServer(answer = () => undefined) {
  const server = http.createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const other = answer(path);
    if (other === false) return req.socket.destroy();
    const file = normalize(ROOT + path);
    try {
      if (!file.startsWith(normalize(ROOT)) || file.split(sep).includes('.git')) throw new Error('outside the site');
      const body = other ?? await readFile(file);
      // no-store: only the service worker's copy can stand in for the site, not the browser's ordinary cache
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise(done => { server.close(done); server.closeAllConnections(); }),
  };
}
