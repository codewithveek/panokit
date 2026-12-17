import { createHash } from 'node:crypto';
import { readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { encode, raster } from '../src/adapters/sharp-adapter.ts';
import { tileCommand } from '../src/commands/tile.ts';
import { previewCommand, DATA_URI_MAX } from '../src/commands/preview.ts';
import { validateCommand } from '../src/commands/validate.ts';
import { renderEquirect } from '../src/reproject/project.ts';
import { FACES, FACE_NAMES, type Face } from '../src/reproject/cube-math.ts';
import { paintFace, PARTIAL } from '../src/fixtures/make-fixtures.ts';
import { writeGPano } from '../src/gpano.ts';
import { main } from '../src/cli.ts';
import { tempDir } from './helpers.ts';

let dir: string;
let eqFile: string;
let partialFile: string;
const faceFiles: string[] = [];

async function hashTree(root: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const e of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const p = join(e.parentPath, e.name);
    out[p.slice(root.length)] = createHash('sha1')
      .update(await readFile(p))
      .digest('hex');
  }
  return out;
}

beforeAll(async () => {
  dir = await tempDir();
  const faces = {} as Record<Face, ReturnType<typeof paintFace>>;
  for (const f of FACES) {
    faces[f] = paintFace(f, 128);
    const file = join(dir, FACE_NAMES[f] + '.png');
    await writeFile(file, await encode(faces[f], { format: 'png', quality: 100 }));
    faceFiles.push(file);
  }
  const eq = raster(512, 256);
  eq.data.set(renderEquirect({ kind: 'cube', faces }, 512, 256));
  eqFile = join(dir, 'room.png');
  await writeFile(eqFile, await encode(eq, { format: 'png', quality: 100 }));
  const part = raster(256, 128);
  part.data.set(renderEquirect({ kind: 'cube', faces }, 256, 128, PARTIAL));
  partialFile = join(dir, 'partial.jpg');
  await writeFile(
    partialFile,
    await encode(part, { format: 'jpg', quality: 90, xmp: writeGPano(256, 128, PARTIAL) }),
  );
});

describe('tile', () => {
  it('builds the pyramid with overlapping tiles', async () => {
    const out = join(dir, 'tiles', 'room');
    const r = await tileCommand({
      inputs: [eqFile],
      out,
      tileSize: 64,
      maxFace: 128,
      formats: ['png', 'jpg'],
      workers: 0,
    });
    expect(r.id).toBe('room');
    expect(r.scene.source).toMatchObject({
      type: 'multires',
      faceSize: 128,
      tileSize: 64,
      formats: ['png', 'jpg'],
    });
    expect(r.scene.source.version).toMatch(/^[0-9a-f]{12}$/);
    expect(r.scene.source.haov).toBeUndefined();
    // 6 × (1 + 4) tiles per format.
    expect(r.report.formats.png.tiles).toBe(30);
    expect(r.report.formats.jpg.levels.map((l) => l.tiles)).toEqual([6, 24]);

    const meta = await sharp(join(out, '1/f/0_1.png')).metadata();
    expect([meta.width, meta.height]).toEqual([66, 66]);
    // Neighbouring tiles share two columns: the last two of one are the first two of the next.
    const a = await sharp(join(out, '1/f/0_0.png')).raw().toBuffer();
    const b = await sharp(join(out, '1/f/0_1.png')).raw().toBuffer();
    for (let y = 0; y < 66; y++)
      for (let k = 0; k < 2; k++)
        for (let c = 0; c < 3; c++)
          expect(a[(y * 66 + 64 + k) * 3 + c]).toBe(b[(y * 66 + k) * 3 + c]);

    const scene = JSON.parse(await readFile(join(out, 'scene.json'), 'utf8'));
    expect(scene.room.source.base).toMatch(/tiles\/room$/);
    const preview = await sharp(join(out, 'preview.jpg')).metadata();
    expect([preview.width, preview.height]).toEqual([512, 256]);
  });

  it('gives the same files for the same input, with or without workers', async () => {
    const opts = { inputs: [eqFile], tileSize: 64, maxFace: 128, formats: ['webp' as const] };
    const out = join(dir, 'same');
    await tileCommand({ ...opts, out, workers: 0 });
    const first = await hashTree(out);
    await rm(out, { recursive: true });
    await tileCommand({ ...opts, out, workers: 2 });
    expect(await hashTree(out)).toEqual(first);
  });

  it('reads Photo Sphere XMP for partial panoramas', async () => {
    const r = await tileCommand({
      inputs: [partialFile],
      out: join(dir, 'partial'),
      tileSize: 64,
      formats: ['jpg'],
      workers: 0,
    });
    expect(r.scene.source).toMatchObject(PARTIAL);
  });

  it('takes six cube faces', async () => {
    const r = await tileCommand({
      inputs: faceFiles,
      out: join(dir, 'cube'),
      id: 'cube',
      tileSize: 64,
      formats: ['jpg'],
      workers: 0,
    });
    expect(r.scene.source.faceSize).toBe(128);
    expect(r.report.formats.jpg.tiles).toBe(30);
  });

  it('adds and updates the scene in tour.json', async () => {
    const tour = join(dir, 'tour.json');
    const opts = {
      inputs: [eqFile],
      tileSize: 64,
      maxFace: 64,
      formats: ['jpg' as const],
      workers: 0,
    };
    await tileCommand({ ...opts, id: 'lobby', out: join(dir, 'site', 'lobby'), tour });
    let t = JSON.parse(await readFile(tour, 'utf8'));
    expect(t.firstScene).toBe('lobby');
    expect(t.scenes.lobby.source.base).toBe('site/lobby');
    // Edits to the scene survive a new run.
    t.scenes.lobby.title = 'Lobby';
    t.scenes.lobby.hotspots = [{ id: 'h', type: 'info', yaw: 0, pitch: 0, label: 'Desk' }];
    await writeFile(tour, JSON.stringify(t));
    await tileCommand({ ...opts, id: 'lobby', out: join(dir, 'site', 'lobby'), tour, quality: 60 });
    t = JSON.parse(await readFile(tour, 'utf8'));
    expect(t.scenes.lobby.title).toBe('Lobby');
    expect(t.scenes.lobby.hotspots).toHaveLength(1);
    expect((await validateCommand(tour)).errors).toEqual([]);
  });

  it('rejects bad options', async () => {
    const o = { inputs: [eqFile], out: join(dir, 'bad'), workers: 0 };
    await expect(tileCommand({ ...o, tileSize: 100 })).rejects.toThrow(/power of 2/);
    await expect(tileCommand({ ...o, maxFace: 1000 })).rejects.toThrow(/power of 2/);
    await expect(tileCommand({ ...o, quality: 0 })).rejects.toThrow(/quality/);
    await expect(tileCommand({ ...o, formats: ['gif' as 'jpg'] })).rejects.toThrow(/format/);
    await expect(tileCommand({ ...o, id: 'a b' })).rejects.toThrow(/id/);
    await expect(tileCommand({ ...o, inputs: [eqFile, eqFile] })).rejects.toThrow(/six/);
  });
});

describe('preview', () => {
  it('writes a 512 × 256 JPEG and a small data URI', async () => {
    const out = join(dir, 'p.jpg');
    const p = await previewCommand({ inputs: [eqFile], out });
    const meta = await sharp(out).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', 512, 256]);
    expect(p.dataUri).toMatch(/^data:image\/jpeg;base64,/);
    expect(p.dataUri.length).toBeLessThanOrEqual(DATA_URI_MAX);
  });

  it('works from cube faces', async () => {
    const p = await previewCommand({ inputs: faceFiles, out: join(dir, 'pc.jpg') });
    expect(p.jpeg.length).toBeGreaterThan(1000);
  });
});

describe('validate', () => {
  async function check(tour: object) {
    const file = join(dir, 'v.json');
    await writeFile(file, JSON.stringify(tour));
    return (await validateCommand(file)).errors;
  }
  const scene = (extra: object = {}) => ({
    source: { type: 'equirect', url: 'room.png' },
    ...extra,
  });

  it('passes a good tour', async () => {
    expect(await check({ version: 1, scenes: { a: scene() } })).toEqual([]);
  });

  it('reports missing files and tiles', async () => {
    await rm(join(dir, 'tiles', 'room', '1', 'f', '0_0.jpg'));
    const errors = await check({
      version: 1,
      scenes: {
        a: scene({
          source: { type: 'equirect', url: 'nope.jpg', preview: 'https://cdn.example/p.jpg' },
        }),
        b: {
          source: {
            type: 'multires',
            base: 'tiles/room',
            faceSize: 128,
            tileSize: 64,
            formats: ['jpg'],
          },
        },
      },
    });
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatch(/^scenes\.a\.source\.url: file not found/);
    expect(errors[1]).toBe('scenes.b.source.base: 1 tile files not found');
  });

  it('reports schema errors, bad targets, duplicate ids and angles', async () => {
    const errors = await check({
      version: 1,
      scenes: {
        a: scene({
          hotspots: [
            { id: 'x', type: 'scene', scene: 'zzz', yaw: 0, pitch: 0, label: 'Go' },
            { id: 'x', type: 'info', yaw: 500, pitch: 0, label: 'Info' },
            { id: 'y', type: 'link', url: 'javascript:alert(1)', yaw: 0, pitch: 0, label: 'L' },
          ],
        }),
      },
    });
    expect(errors.join('\n')).toMatch(/no scene "zzz"/);
    expect(errors.join('\n')).toMatch(/duplicate id "x"/);
    expect(errors.join('\n')).toMatch(/hotspots\[1\]\.yaw/);
    expect(errors.join('\n')).toMatch(/URL scheme not allowed/);
  });

  it('reports bad JSON', async () => {
    const file = join(dir, 'broken.json');
    await writeFile(file, '{ nope');
    expect((await validateCommand(file)).errors[0]).toMatch(/broken\.json/);
  });
});

describe('cli', () => {
  it('exits with 1 on an invalid tour and 0 on a valid one', async () => {
    const bad = join(dir, 'bad.json');
    await writeFile(bad, JSON.stringify({ version: 2, scenes: {} }));
    const good = join(dir, 'good.json');
    await writeFile(
      good,
      JSON.stringify({
        version: 1,
        scenes: { a: { source: { type: 'equirect', url: 'room.png' } } },
      }),
    );
    const err = process.stderr.write;
    process.stderr.write = () => true;
    try {
      expect(await main(['validate', bad])).toBe(1);
      expect(await main(['validate', good])).toBe(0);
    } finally {
      process.stderr.write = err;
    }
  });

  it('prints help', async () => {
    const out = process.stdout.write;
    let text = '';
    process.stdout.write = ((s: string) => ((text += s), true)) as typeof out;
    try {
      expect(await main(['--help'])).toBe(0);
      expect(await main([])).toBe(1);
    } finally {
      process.stdout.write = out;
    }
    expect(text).toMatch(/panokit <command>/);
    await expect(main(['explode'])).rejects.toThrow(/Unknown command/);
  });
});
