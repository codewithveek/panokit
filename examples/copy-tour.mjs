// Copies the example tour's photos from the demo (made by `pnpm fixtures`) into examples/tour/,
// and with an argument, copies the whole tour into that folder too.
// Usage: node examples/copy-tour.mjs [destination]
import { copyFileSync, cpSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TOUR = fileURLToPath(new URL('tour', import.meta.url));
const DEMO = fileURLToPath(new URL('../apps/demo/public/tours/harbor-light', import.meta.url));
const FILES = {
  'lobby.jpg': 'lobby.jpg',
  'lobby-preview.jpg': 'tiles/lobby/preview.jpg',
  'deluxe-king.jpg': 'deluxe-king.jpg',
  'deluxe-king-preview.jpg': 'deluxe-king-preview.jpg',
  'terrace.jpg': 'terrace.jpg',
  'terrace-preview.jpg': 'terrace-preview.jpg',
};

if (existsSync(join(DEMO, 'lobby.jpg')))
  for (const [to, from] of Object.entries(FILES)) copyFileSync(join(DEMO, from), join(TOUR, to));
else console.warn('No photos yet: run `pnpm fixtures` at the repository root to make them.');
const dest = process.argv[2];
if (dest) {
  mkdirSync(dest, { recursive: true });
  cpSync(TOUR, dest, { recursive: true });
}
