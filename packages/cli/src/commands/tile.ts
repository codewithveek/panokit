import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { encode, resize, raster, FORMATS, type Format } from '../adapters/sharp-adapter.ts';
import { FACES } from '../reproject/cube-math.ts';
import type { Raster, Source } from '../reproject/project.ts';
import { renderFaces } from '../reproject/render-faces.ts';
import { isPow2, nearestPow2, pool, urlPath, write } from '../util.ts';
import { equirectOf, makePreviews, PREVIEW_W, readSource } from './preview.ts';
import { upsertScene } from './tour-file.ts';

export interface TileOptions {
  /** One equirect image, or six cube faces: front, right, back, left, up, down. */
  inputs: string[];
  /** Output folder. Default `tiles/<id>`. */
  out?: string;
  /** Scene id. Default: the input file name. */
  id?: string;
  /** A tour.json to add the scene to (created if missing). */
  tour?: string;
  /** Tile size without overlap. Default 512. */
  tileSize?: number;
  /** Largest face size. Default: the power of 2 nearest to image width / π, at most 8192. */
  maxFace?: number;
  /** Default ['webp', 'jpg']. */
  formats?: Format[];
  /** 1–100. Default 80. */
  quality?: number;
  /** Put the 128 × 64 data URI in the scene instead of a link to preview.jpg. */
  inlinePreview?: boolean;
  /** Worker threads for reprojection. 0 runs on the main thread. */
  workers?: number;
  /** Progress messages. */
  log?: (msg: string) => void;
}

export interface LevelReport {
  level: number;
  faceSize: number;
  tiles: number;
  bytes: number;
}

export interface SizeReport {
  scene: string;
  faceSize: number;
  tileSize: number;
  formats: Record<string, { tiles: number; bytes: number; levels: LevelReport[] }>;
  preview: { bytes: number; dataUriChars: number };
}

export interface MultiresBlock {
  type: 'multires';
  base: string;
  faceSize: number;
  tileSize: number;
  formats: Format[];
  preview: string;
  version: string;
  haov?: number;
  vaov?: number;
  vOffset?: number;
}

export interface TileResult {
  id: string;
  out: string;
  scene: { title: string; source: MultiresBlock };
  report: SizeReport;
  files: number;
}

const MAX_FACE = 8192;

/** Copies a (T + 2)² tile out of a bordered face. */
function cut(face: Raster, x0: number, y0: number, size: number): Raster {
  const out = raster(size, size);
  for (let y = 0; y < size; y++) {
    const from = ((y0 + y) * face.width + x0) * 3;
    out.data.set(face.data.subarray(from, from + size * 3), y * size * 3);
  }
  return out;
}

/** The face size a source supports: about one face pixel per source pixel at the face centre. */
export function defaultFaceSize(src: Source): number {
  const full =
    src.kind === 'equirect' ? (src.img.width * 360) / src.haov / Math.PI : src.faces.f.width;
  return Math.min(MAX_FACE, nearestPow2(full));
}

/** `panokit tile`: builds the tile pyramid, previews, scene block and size report. */
export async function tileCommand(o: TileOptions): Promise<TileResult> {
  const log = o.log ?? (() => {});
  const formats = o.formats ?? ['webp', 'jpg'];
  const quality = o.quality ?? 80;
  for (const f of formats) if (!FORMATS.includes(f)) throw new Error(`Unknown format "${f}"`);
  if (!(quality >= 1 && quality <= 100)) throw new Error('--quality must be from 1 to 100');
  const id = o.id ?? basename(o.inputs[0], extname(o.inputs[0]));
  if (!/^[\w-]+$/.test(id))
    throw new Error(`Scene id "${id}" may only use letters, digits, - and _`);
  const out = resolve(o.out ?? join('tiles', id));

  log(`Reading ${o.inputs.join(', ')}`);
  let src = await readSource(o.inputs);
  const faceSize = o.maxFace ?? defaultFaceSize(src);
  const tileSize = Math.min(o.tileSize ?? 512, faceSize);
  if (!isPow2(faceSize) || faceSize > MAX_FACE)
    throw new Error(`--max-face must be a power of 2 up to ${MAX_FACE}`);
  if (!isPow2(tileSize)) throw new Error('--tile must be a power of 2');

  // A source much sharper than the faces would alias: shrink it first.
  if (src.kind === 'equirect') {
    const want = Math.round(((Math.PI * faceSize) / 360) * src.haov);
    if (src.img.width > want * 1.5)
      src = {
        ...src,
        img: await resize(src.img, want, Math.round((src.img.height * want) / src.img.width)),
      };
  }

  // Same input and settings, same hash.
  const hash = createHash('sha256');
  for (const f of o.inputs) hash.update(await readFile(f));
  hash.update(JSON.stringify({ faceSize, tileSize, formats, quality, v: 1 }));
  const version = hash.digest('hex').slice(0, 12);

  const levels = Math.log2(faceSize / tileSize);
  // A border of 1 pixel at level 0 is 2^levels pixels at the top level.
  const border = 2 ** levels;
  log(`Reprojecting 6 faces of ${faceSize} px`);
  const faces = await renderFaces(src, { size: faceSize, border, workers: o.workers });

  const report: SizeReport = {
    scene: id,
    faceSize,
    tileSize,
    formats: {},
    preview: { bytes: 0, dataUriChars: 0 },
  };
  for (const f of formats) report.formats[f] = { tiles: 0, bytes: 0, levels: [] };

  let files = 0;
  for (let level = 0; level <= levels; level++) {
    const n = tileSize * 2 ** level;
    const b = 2 ** level;
    const count = n / tileSize;
    log(`Level ${level}: ${n} px faces, ${6 * count * count} tiles per format`);
    const lr = formats.map((f) => {
      const r: LevelReport = { level, faceSize: n, tiles: 0, bytes: 0 };
      report.formats[f].levels.push(r);
      return r;
    });
    for (const face of FACES) {
      const img = await resize(faces[face], n + 2 * b, n + 2 * b);
      const jobs: { x: number; y: number }[] = [];
      for (let y = 0; y < count; y++) for (let x = 0; x < count; x++) jobs.push({ x, y });
      await pool(jobs, 8, async ({ x, y }) => {
        const t = cut(img, b - 1 + x * tileSize, b - 1 + y * tileSize, tileSize + 2);
        for (let k = 0; k < formats.length; k++) {
          const data = await encode(t, { format: formats[k], quality });
          await write(join(out, String(level), face, `${y}_${x}.${formats[k]}`), data);
          lr[k].tiles++;
          lr[k].bytes += data.length;
          files++;
        }
      });
    }
  }
  for (const f of formats) {
    const r = report.formats[f];
    r.tiles = r.levels.reduce((s, l) => s + l.tiles, 0);
    r.bytes = r.levels.reduce((s, l) => s + l.bytes, 0);
  }

  log('Writing previews');
  const previews = await makePreviews(await equirectOf(src, PREVIEW_W * 2));
  await write(join(out, 'preview.jpg'), previews.jpeg);
  report.preview = { bytes: previews.jpeg.length, dataUriChars: previews.dataUri.length };

  const tourDir = o.tour ? dirname(resolve(o.tour)) : process.cwd();
  const base = urlPath(tourDir, out);
  const source: MultiresBlock = {
    type: 'multires',
    base,
    faceSize,
    tileSize,
    formats,
    preview: o.inlinePreview ? previews.dataUri : base + '/preview.jpg',
    version,
  };
  if (src.kind === 'equirect' && (src.haov < 360 || src.vaov < 180 || src.vOffset)) {
    source.haov = src.haov;
    source.vaov = src.vaov;
    source.vOffset = src.vOffset;
  }
  const scene = { title: id, source };
  await write(join(out, 'scene.json'), JSON.stringify({ [id]: scene }, null, 2) + '\n');
  await write(join(out, 'size-report.json'), JSON.stringify(report, null, 2) + '\n');
  if (o.tour) await upsertScene(o.tour, id, scene);
  return { id, out, scene, report, files: files + 3 };
}
