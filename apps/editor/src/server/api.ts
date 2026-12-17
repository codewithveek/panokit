import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { basename, extname, join, normalize, resolve, sep } from 'node:path';
import { preview, tile, validateTour } from '@panokit/cli';

export interface EditorOptions {
  /** The tour folder: tour.json and the files it links to. */
  folder: string;
  /** Where the built web app is. */
  appDir: string;
  /** Progress messages, such as tiling. */
  log?: (msg: string) => void;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
};
const PHOTO = new Set(['.jpg', '.jpeg', '.png', '.webp', '.tif', '.tiff']);
const ID = /^[A-Za-z0-9_-]{1,64}$/;
/** Largest photo the editor takes: a 16k × 8k JPEG is well under this. */
const MAX_PHOTO = 512 * 1024 * 1024;
const MAX_TOUR = 8 * 1024 * 1024;

type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

function send(res: ServerResponse, status: number, body: unknown): void {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'content-type':
      typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(text);
}

async function body(req: IncomingMessage, max: number): Promise<Buffer> {
  const parts: Buffer[] = [];
  let n = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    n += chunk.length;
    if (n > max) throw Object.assign(new Error('Too large'), { status: 413 });
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

/** A file inside `root`, or null if the path leaves it. */
function inside(root: string, path: string): string | null {
  const file = normalize(join(root, path));
  return file.startsWith(root + sep) ? file : null;
}

async function serveFile(res: ServerResponse, file: string | null): Promise<void> {
  try {
    if (!file) throw new Error('outside');
    const st = await stat(file);
    if (!st.isFile()) throw new Error('not a file');
    res.writeHead(200, {
      'content-type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream',
      'content-length': st.size,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    createReadStream(file).pipe(res);
  } catch {
    send(res, 404, 'Not found');
  }
}

/** Writes through a temporary file, so a crash never leaves half a tour.json. */
async function writeAtomic(file: string, data: string | Buffer): Promise<void> {
  const tmp = file + '.' + randomBytes(4).toString('hex') + '.tmp';
  await writeFile(tmp, data);
  await rename(tmp, file);
}

/**
 * The editor's HTTP handler. It serves the web app at `/`, the tour folder at `/tour/` and
 * a small API. It answers only requests for its own host, and changes files only for
 * requests from its own page, which carry the session token.
 */
export function editorHandler(o: EditorOptions): { handler: Handler; token: string } {
  const folder = resolve(o.folder);
  const appDir = resolve(o.appDir);
  const tourFile = join(folder, 'tour.json');
  const token = randomBytes(16).toString('hex');
  const log = o.log ?? (() => {});
  let busy = false;

  const handler: Handler = async (req, res) => {
    const host = req.headers.host || '';
    const port = (req.socket.localPort ?? 0).toString();
    // DNS rebinding: other names that point at this machine are refused.
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`)
      return send(res, 421, 'Wrong host');
    const url = new URL(req.url || '/', `http://${host}`);
    const path = decodeURIComponent(url.pathname);
    const write = req.method !== 'GET' && req.method !== 'HEAD';
    if (write) {
      // Only the editor's own page knows the token; another site cannot read it.
      const origin = req.headers.origin;
      if (req.headers['x-editor-token'] !== token || (origin && origin !== `http://${host}`))
        return send(res, 403, 'Forbidden');
    }
    try {
      if (path === '/api/tour' && req.method === 'GET') {
        let tour: unknown = null;
        try {
          tour = JSON.parse(await readFile(tourFile, 'utf8'));
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== 'ENOENT')
            return send(res, 500, { errors: ['tour.json: ' + (err as Error).message] });
        }
        return send(res, 200, { tour, folder: basename(folder) });
      }
      if (path === '/api/tour' && req.method === 'PUT') {
        const text = (await body(req, MAX_TOUR)).toString('utf8');
        let tour: unknown;
        try {
          tour = JSON.parse(text);
        } catch {
          return send(res, 400, { errors: ['tour: not valid JSON'] });
        }
        // The same checks as `panokit validate`, before anything is written.
        const r = await validateTour(tour, folder);
        if (r.errors.length) return send(res, 422, r);
        await writeAtomic(tourFile, JSON.stringify(tour, null, 2) + '\n');
        log(`Saved ${tourFile}`);
        return send(res, 200, r);
      }
      if (path === '/api/scenes' && req.method === 'POST') return await addScene(req, res, url);
      if (path.startsWith('/tour/') && !write)
        return await serveFile(res, inside(folder, path.slice(5)));
      if (!write) {
        if (path === '/' || path === '/index.html') {
          const html = await readFile(join(appDir, 'index.html'), 'utf8');
          res.writeHead(200, {
            'content-type': TYPES['.html'],
            'cache-control': 'no-store',
            'x-frame-options': 'DENY',
          });
          return void res.end(html.replace('__EDITOR_TOKEN__', token));
        }
        return await serveFile(res, inside(appDir, path));
      }
      send(res, 404, 'Not found');
    } catch (err) {
      const status = (err as { status?: number }).status || 500;
      send(res, status, { errors: [(err as Error).message] });
    }
  };

  /**
   * POST /api/scenes?id=lobby&name=lobby.jpg&tiles=1 with the photo as the body. Keeps
   * the photo in photos/, then makes tiles (tiles=1) or a preview, and answers with the
   * scene block. tour.json is not changed until the editor saves.
   */
  async function addScene(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const id = url.searchParams.get('id') || '';
    const ext = extname(url.searchParams.get('name') || '').toLowerCase();
    if (!ID.test(id)) return send(res, 400, { errors: ['id: letters, digits, - and _ only'] });
    if (!PHOTO.has(ext)) return send(res, 400, { errors: ['photo: JPEG, PNG, WebP or TIFF'] });
    if (busy) return send(res, 409, { errors: ['Another photo is still being processed'] });
    busy = true;
    try {
      const data = await body(req, MAX_PHOTO);
      const photo = join(folder, 'photos', id + (ext === '.jpeg' ? '.jpg' : ext));
      await mkdir(join(folder, 'photos'), { recursive: true });
      await writeAtomic(photo, data);
      const rel = (f: string) =>
        f
          .slice(folder.length + 1)
          .split(sep)
          .join('/');
      if (url.searchParams.get('tiles') === '1') {
        const out = join(folder, 'tiles', id);
        await rm(out, { recursive: true, force: true });
        log(`Making tiles for ${id}`);
        const r = await tile({ inputs: [photo], out, id, log });
        const base = rel(out);
        const source = { ...r.scene.source, base, preview: base + '/preview.jpg' };
        return send(res, 200, { id, scene: { title: id, source } });
      }
      const previewFile = join(folder, 'photos', id + '-preview.jpg');
      await preview({ inputs: [photo], out: previewFile });
      return send(res, 200, {
        id,
        scene: {
          title: id,
          source: { type: 'equirect', url: rel(photo), preview: rel(previewFile) },
        },
      });
    } catch (err) {
      const status = (err as { status?: number }).status || 422;
      return send(res, status, { errors: ['photo: ' + (err as Error).message] });
    } finally {
      busy = false;
    }
  }

  return { handler, token };
}
