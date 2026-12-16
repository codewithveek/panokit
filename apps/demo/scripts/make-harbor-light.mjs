// Makes the Harbor Light demo tour: paints the rooms, tiles the lobby for panokit/multires,
// writes previews and, the first time, tour.json. Later runs keep the hotspots in tour.json.
// Usage: node scripts/make-harbor-light.mjs [room ...]
import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import sharp from 'sharp';
import { tile, preview } from '@panokit/cli';
import { rooms, hotspots } from './harbor-light/rooms.mjs';

const OUT = fileURLToPath(new URL('../public/tours/harbor-light/', import.meta.url));
const TOUR = join(OUT, 'tour.json');
const only = process.argv.slice(2);

/** Paints a room with one worker per band of rows. Returns RGB bytes. */
async function paint(id, w) {
  const h = w / 2;
  const buffer = new SharedArrayBuffer(w * h * 3);
  const n = availableParallelism() * 2;
  const step = Math.ceil(h / n);
  const jobs = [];
  for (let y0 = 0; y0 < h; y0 += step)
    jobs.push(
      new Promise((resolve, reject) => {
        const worker = new Worker(new URL('./harbor-light/worker.mjs', import.meta.url), {
          workerData: { id, w, h, y0, y1: Math.min(h, y0 + step), buffer },
        });
        worker.once('message', resolve);
        worker.once('error', reject);
      }),
    );
  await Promise.all(jobs);
  return new Uint8Array(buffer);
}

mkdirSync(OUT, { recursive: true });
const sources = {};
for (const [id, room] of Object.entries(rooms)) {
  const w = room.width || 4096;
  const file = join(OUT, id + '.jpg');
  if (!only.length || only.includes(id)) {
    const t0 = performance.now();
    const rgb = await paint(id, w);
    await sharp(Buffer.from(rgb.buffer), { raw: { width: w, height: w / 2, channels: 3 } })
      .jpeg({ quality: 88, mozjpeg: true })
      .toFile(file);
    console.log(
      `${id}: painted ${w} × ${w / 2} in ${((performance.now() - t0) / 1000).toFixed(1)} s`,
    );
  }
  if (id === 'lobby') {
    // The lobby is tiled, to show panokit/multires. Its preview is inline, so the first
    // scene shows as soon as tour.json arrives.
    const r = await tile({
      inputs: [file],
      out: join(OUT, 'tiles', id),
      id,
      tileSize: 512,
      inlinePreview: true,
    });
    sources[id] = { ...r.scene.source, base: 'tiles/' + id };
  } else {
    await preview({ inputs: [file], out: join(OUT, id + '-preview.jpg') });
    sources[id] = { type: 'equirect', url: id + '.jpg', preview: id + '-preview.jpg' };
  }
}

// tour.json: made once; later runs only update the image sources.
let tour;
if (existsSync(TOUR)) {
  tour = JSON.parse(readFileSync(TOUR, 'utf8'));
  for (const [id, source] of Object.entries(sources))
    if (tour.scenes[id]) tour.scenes[id].source = source;
} else {
  tour = {
    $schema: '../../../../../packages/panokit/schema/tour.schema.json',
    version: 1,
    title: 'Harbor Light Hotel',
    firstScene: 'lobby',
    defaults: {
      view: { fov: 80 },
      limits: { fov: [30, 100] },
      transition: { type: 'crossfade' },
    },
    scenes: Object.fromEntries(
      Object.entries(rooms).map(([id, r]) => [
        id,
        {
          title: r.title,
          description: r.description,
          source: sources[id],
          ...(id !== 'lobby' && { view: { yaw: 0, pitch: -5 } }),
          hotspots: hotspots(id),
          ...(r.roomType && { data: { roomType: r.roomType } }),
        },
      ]),
    ),
  };
}
writeFileSync(TOUR, JSON.stringify(tour, null, 2) + '\n');
console.log('Wrote ' + TOUR);
