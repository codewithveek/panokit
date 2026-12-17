import { mkdtemp, readFile, rm, writeFile, mkdir, readdir } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeFixtures } from '@panokit/cli';
import { editorHandler } from '../src/server/api.ts';

let dir: string;
let app: string;
let server: Server;
let url: string;
let token: string;

const TOUR = {
  version: 1,
  scenes: { room: { source: { type: 'equirect', url: 'room.jpg' } } },
};

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'panokit-editor-'));
  app = join(dir, 'app');
  await mkdir(join(dir, 'tour'));
  await mkdir(app);
  await writeFile(join(app, 'index.html'), '<meta content="__EDITOR_TOKEN__">');
  await writeFile(join(app, 'editor.js'), '// app');
  await writeFile(join(dir, 'tour', 'room.jpg'), 'jpeg');
  await writeFile(join(dir, 'tour', 'tour.json'), JSON.stringify(TOUR));
  await writeFile(join(dir, 'secret.txt'), 'secret');
  const e = editorHandler({ folder: join(dir, 'tour'), appDir: app });
  token = e.token;
  server = createServer((req, res) => void e.handler(req, res));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise((r) => server.close(r));
  await rm(dir, { recursive: true, force: true });
});

const put = (body: unknown, headers: Record<string, string> = { 'x-editor-token': token }) =>
  fetch(url + '/api/tour', { method: 'PUT', headers, body: JSON.stringify(body) });

describe('editor server', () => {
  it('serves the app with the session token, and the tour folder', async () => {
    expect(await (await fetch(url + '/')).text()).toBe(`<meta content="${token}">`);
    expect(await (await fetch(url + '/editor.js')).text()).toBe('// app');
    expect(await (await fetch(url + '/tour/room.jpg')).text()).toBe('jpeg');
    expect(await (await fetch(url + '/api/tour')).json()).toEqual({ tour: TOUR, folder: 'tour' });
  });

  it('never serves files outside the tour folder or the app', async () => {
    for (const p of [
      '/tour/../secret.txt',
      '/tour/%2e%2e/secret.txt',
      '/../secret.txt',
      '/tour/..%2fsecret.txt',
    ])
      expect((await fetch(url + p)).status, p).toBe(404);
  });

  it('refuses other host names (DNS rebinding)', async () => {
    const { request } = await import('node:http');
    const status = await new Promise<number>((resolve) => {
      request(url + '/api/tour', { headers: { host: 'evil.example:80' } }, (r) =>
        resolve(r.statusCode!),
      ).end();
    });
    expect(status).toBe(421);
  });

  it('changes files only with the token from its own page', async () => {
    const tour = { ...TOUR, title: 'New' };
    expect((await put(tour, {})).status).toBe(403);
    expect((await put(tour, { 'x-editor-token': 'nope' })).status).toBe(403);
    expect(
      (await put(tour, { 'x-editor-token': token, origin: 'https://evil.example' })).status,
    ).toBe(403);
    expect(JSON.parse(await readFile(join(dir, 'tour', 'tour.json'), 'utf8'))).toEqual(TOUR);
  });

  it('validates before it saves, then writes tour.json', async () => {
    const bad = { ...TOUR, scenes: { room: { source: { type: 'equirect', url: 'missing.jpg' } } } };
    const r = await put(bad);
    expect(r.status).toBe(422);
    expect((await r.json()).errors.join()).toMatch(/missing\.jpg/);
    expect(JSON.parse(await readFile(join(dir, 'tour', 'tour.json'), 'utf8'))).toEqual(TOUR);

    const good = { ...TOUR, title: 'Saved' };
    const ok = await put(good);
    expect(ok.status).toBe(200);
    expect(await readFile(join(dir, 'tour', 'tour.json'), 'utf8')).toBe(
      JSON.stringify(good, null, 2) + '\n',
    );
    // No temporary files are left behind.
    expect((await readdir(join(dir, 'tour'))).sort()).toEqual(['room.jpg', 'tour.json']);
  });

  it('adds a scene from a photo, with a preview or with tiles', async () => {
    await makeFixtures({ out: join(dir, 'fx'), size: 128, multires: false, workers: 0 });
    const photo = await readFile(join(dir, 'fx', 'equirect.jpg'));
    const post = (q: string) =>
      fetch(url + '/api/scenes?' + q, {
        method: 'POST',
        headers: { 'x-editor-token': token },
        body: photo,
      });

    const flat = await post('id=lobby&name=Lobby.JPG&tiles=0');
    expect(flat.status, JSON.stringify(await flat.clone().json())).toBe(200);
    expect(await flat.json()).toEqual({
      id: 'lobby',
      scene: {
        title: 'lobby',
        source: { type: 'equirect', url: 'photos/lobby.jpg', preview: 'photos/lobby-preview.jpg' },
      },
    });
    const tiled = await post('id=suite&name=suite.jpg&tiles=1');
    expect(tiled.status).toBe(200);
    const { scene } = await tiled.json();
    expect(scene.source).toMatchObject({
      type: 'multires',
      base: 'tiles/suite',
      preview: 'tiles/suite/preview.jpg',
    });
    // The tour with both scenes passes validate.
    const tour = {
      version: 1,
      scenes: {
        lobby: (await (await post('id=lobby&name=a.jpg&tiles=0')).json()).scene,
        suite: scene,
      },
    };
    expect((await put(tour)).status).toBe(200);

    expect((await post('id=../x&name=a.jpg')).status).toBe(400);
    expect((await post('id=x&name=a.exe')).status).toBe(400);
    const junk = await fetch(url + '/api/scenes?id=junk&name=a.jpg', {
      method: 'POST',
      headers: { 'x-editor-token': token },
      body: 'not an image',
    });
    expect(junk.status).toBe(422);
  });
});
