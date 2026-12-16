/**
 * Procedural test panoramas: a labelled grid with a different colour on each cube face, so
 * seams and wrong orientation are easy to spot. No photos, so no copyright questions.
 */
import { join } from 'node:path';
import { encode, raster } from '../adapters/sharp-adapter.ts';
import { FACES, FACE_NAMES, type Face } from '../reproject/cube-math.ts';
import { renderEquirect, type EquirectGeometry, type Raster } from '../reproject/project.ts';
import { tileCommand } from '../commands/tile.ts';
import { makePreviews } from '../commands/preview.ts';
import { writeGPano } from '../gpano.ts';
import { write } from '../util.ts';
import { drawText, GLYPH_H, textWidth } from './bitmap-font.ts';

type RGB = readonly [number, number, number];

export const FACE_COLORS: Record<Face, RGB> = {
  f: [200, 60, 50], // red
  r: [50, 150, 70], // green
  b: [50, 90, 190], // blue
  l: [220, 170, 30], // yellow
  u: [40, 170, 180], // teal
  d: [140, 70, 160], // purple
};

const GRID = 8;

/** Paints one cube face: its colour, a grid, cell labels and the face name. */
export function paintFace(face: Face, size: number): Raster {
  const img = raster(size, size);
  const d = img.data;
  const [r, g, b] = FACE_COLORS[face];
  const cell = size / GRID;
  const line = Math.max(1, Math.round(size / 512));
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 3;
      // Checker shading so neighbouring cells differ.
      const k = (Math.floor(x / cell) + Math.floor(y / cell)) % 2 ? 0.85 : 1;
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y) < line * 3;
      const grid = x % cell < line || y % cell < line;
      if (edge) d.set([20, 20, 20], o);
      else if (grid) d.set([240, 240, 240], o);
      else d.set([r * k, g * k, b * k], o);
    }
  const small = Math.max(1, Math.round(size / 256));
  const letter = face.toUpperCase();
  for (let row = 0; row < GRID; row++)
    for (let col = 0; col < GRID; col++)
      drawText(d, size, `${letter}${col}${row}`, {
        x: col * cell + line * 4,
        y: row * cell + line * 4,
        scale: small,
        color: [255, 255, 255],
      });
  const name = FACE_NAMES[face].toUpperCase();
  const big = Math.max(2, Math.round(size / 80));
  // The name and an arrow pointing to the top of the face, on a dark band.
  const y0 = Math.round(size / 2 - GLYPH_H * big * 1.75);
  const y1 = Math.round(size / 2 + GLYPH_H * big * 0.75);
  const x0 = Math.round((size - textWidth(name, big)) / 2) - big * 2;
  for (let y = y0; y < y1; y++) d.fill(30, (y * size + x0) * 3, (y * size + size - x0) * 3);
  drawText(d, size, '^', {
    x: Math.round((size - textWidth('^', big)) / 2),
    y: y0 + big,
    scale: big,
    color: [255, 255, 255],
  });
  drawText(d, size, name, {
    x: Math.round((size - textWidth(name, big)) / 2),
    y: Math.round(size / 2 - (GLYPH_H * big) / 4),
    scale: big,
    color: [255, 255, 255],
  });
  return img;
}

/** The partial fixture: half the circle, centred 22.5° up. These angles give whole pixels. */
export const PARTIAL: EquirectGeometry = { haov: 180, vaov: 90, vOffset: 22.5 };

export interface FixtureOptions {
  out: string;
  /** Cube face size. Default 1024. */
  size?: number;
  /** Also build a multires pyramid (slower). Default true. */
  multires?: boolean;
  workers?: number;
  log?: (msg: string) => void;
}

/**
 * Writes the fixture set:
 * - `cube/{front,right,back,left,up,down}.jpg`
 * - `equirect.jpg` (4·size × 2·size) and `equirect-preview.jpg`
 * - `partial.jpg` with Photo Sphere XMP (180° × 90°, centred 22.5° up)
 * - `multires/` tiles from `equirect.jpg`, with `tour.json` next to them
 */
export async function makeFixtures(o: FixtureOptions): Promise<void> {
  const size = o.size ?? 1024;
  const log = o.log ?? (() => {});
  const q = { format: 'jpg', quality: 92 } as const;
  const faces = {} as Record<Face, Raster>;
  log('Painting cube faces');
  for (const f of FACES) {
    faces[f] = paintFace(f, size);
    await write(join(o.out, 'cube', FACE_NAMES[f] + '.jpg'), await encode(faces[f], q));
  }
  const src = { kind: 'cube', faces } as const;

  log('Rendering equirect');
  const eq = raster(size * 4, size * 2);
  eq.data.set(renderEquirect(src, eq.width, eq.height));
  const eqFile = join(o.out, 'equirect.jpg');
  await write(eqFile, await encode(eq, q));
  const previews = await makePreviews(eq);
  await write(join(o.out, 'equirect-preview.jpg'), previews.jpeg);
  await write(join(o.out, 'equirect-preview.txt'), previews.dataUri + '\n');

  log('Rendering partial panorama');
  const pw = Math.round((eq.width * PARTIAL.haov) / 360);
  const ph = Math.round((eq.height * PARTIAL.vaov) / 180);
  const part = raster(pw, ph);
  part.data.set(renderEquirect(src, pw, ph, PARTIAL));
  await write(
    join(o.out, 'partial.jpg'),
    await encode(part, { ...q, xmp: writeGPano(pw, ph, PARTIAL) }),
  );
  await write(join(o.out, 'partial-preview.jpg'), (await makePreviews(part)).jpeg);

  if (o.multires !== false) {
    log('Tiling multires fixture');
    await tileCommand({
      inputs: [eqFile],
      out: join(o.out, 'multires'),
      id: 'multires',
      maxFace: size,
      tileSize: size / 4,
      formats: ['jpg', 'webp'],
      tour: join(o.out, 'tiles-tour.json'),
      workers: o.workers,
    });
  }
}
