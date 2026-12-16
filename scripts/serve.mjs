// A small static server for the demo and the browser tests. No dependencies.
// Serves the repository root, so pages can import /packages/panokit/dist/*.js.
// Usage: node scripts/serve.mjs [port]
import { createServer } from 'node:http';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PORT = Number(process.argv[2] || process.env.PORT || 4173);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json',
};

// Optional API routes, such as the mock availability server of the demo.
const routes = [];
try {
  const mod = await import('../apps/demo/server/routes.mjs');
  routes.push(...mod.routes);
} catch (err) {
  if (err.code !== 'ERR_MODULE_NOT_FOUND') throw err;
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  for (const r of routes) if (await r(req, res, url)) return;
  let path = decodeURIComponent(url.pathname);
  // /nocors/… serves the same file without CORS headers, to test CORS_BLOCKED.
  const cors = !path.startsWith('/nocors/');
  if (!cors) path = path.slice('/nocors'.length);
  if (path === '/') return void res.writeHead(302, { location: '/apps/demo/' }).end();
  const file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT + sep)) return void res.writeHead(403).end();
  let st;
  try {
    st = statSync(file);
    if (st.isDirectory()) {
      if (!path.endsWith('/')) return void res.writeHead(301, { location: path + '/' }).end();
      st = statSync(join(file, 'index.html'));
      return send(join(file, 'index.html'), st, res, cors, req);
    }
  } catch {
    return void res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
  }
  send(file, st, res, cors, req);
}).listen(PORT, () => console.log(`Panokit dev server: http://localhost:${PORT}/`));

function send(file, st, res, cors, req) {
  const type = TYPES[extname(file).toLowerCase()] || 'application/octet-stream';
  const headers = {
    'content-type': type,
    'cache-control': 'no-store',
    // Lets tests load images from a second origin (127.0.0.1 vs localhost).
    ...(cors && { 'access-control-allow-origin': '*' }),
  };
  // Text is gzipped, as any CDN or web server does, so load-time tests see real sizes.
  if (/text|json/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    const body = gzipSync(readFileSync(file));
    res.writeHead(200, { ...headers, 'content-encoding': 'gzip', 'content-length': body.length });
    return void res.end(body);
  }
  res.writeHead(200, { ...headers, 'content-length': st.size });
  createReadStream(file).pipe(res);
}
