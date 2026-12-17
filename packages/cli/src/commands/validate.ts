import { access, readFile } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';
// The viewer's own checks, built with every development check on.
import { checkTour } from '../../../panokit/src/core/tour/validate-tour.ts';
import type { Tour } from '../../../panokit/src/core/tour/tour-types.ts';

export interface ValidateResult {
  errors: string[];
  /** Local files that were checked. */
  checked: number;
}

// A fake origin: URLs that resolve onto it are files next to tour.json. The deep path keeps
// `../` links from being clamped at the root.
const ROOT = 'https://local.invalid/';
const BASE = ROOT + 'd/'.repeat(16);

/** The local path of a resolved URL, or null for remote URLs and data URIs. */
function localPath(url: string, tourDir: string): string | null {
  if (!url.startsWith(ROOT)) return null;
  const path = decodeURIComponent(new URL(url).pathname);
  return join(tourDir, posix.relative(new URL(BASE).pathname, path));
}

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

/** Every file a scene needs, as [json path, url]. */
function sceneFiles(id: string, s: Tour['scenes'][string]): [string, string][] {
  const p = `scenes.${id}.source`;
  const src = s.source as unknown as Record<string, unknown>;
  const out: [string, string][] = [];
  const add = (path: string, v: unknown) => typeof v === 'string' && out.push([path, v]);
  add(p + '.preview', src.preview);
  if (src.type === 'equirect') add(p + '.url', src.url);
  if (src.type === 'cube')
    for (const k of ['front', 'right', 'back', 'left', 'up', 'down']) add(`${p}.${k}`, src[k]);
  if (src.type === 'multires' && typeof src.base === 'string') {
    const { faceSize, tileSize } = src as { faceSize: number; tileSize: number };
    const formats = (src.formats as string[] | undefined) ?? ['jpg'];
    for (let level = 0, n = tileSize; n <= faceSize; level++, n *= 2)
      for (const face of 'frblud')
        for (let y = 0; y < n / tileSize; y++)
          for (let x = 0; x < n / tileSize; x++)
            for (const f of formats)
              add(`${p}.base`, `${src.base}/${level}/${face}/${y}_${x}.${f}`);
  }
  s.hotspots?.forEach((h, i) => {
    if (h.type === 'info') add(`scenes.${id}.hotspots[${i}].image`, h.image);
  });
  return out;
}

/** Checks a tour object, and that every local file it links to exists. */
export async function validateTour(input: unknown, tourDir: string): Promise<ValidateResult> {
  const { tour, errors } = checkTour(input, BASE);
  let checked = 0;
  if (tour) {
    const missing = new Map<string, number>();
    for (const [id, s] of Object.entries(tour.scenes)) {
      for (const [path, url] of sceneFiles(id, s)) {
        const file = localPath(url, tourDir);
        if (!file) continue;
        checked++;
        if (await exists(file)) continue;
        if (path.endsWith('.base')) missing.set(path, (missing.get(path) ?? 0) + 1);
        else errors.push(`${path}: file not found: ${file}`);
      }
    }
    for (const [path, n] of missing) errors.push(`${path}: ${n} tile files not found`);
  }
  return { errors, checked };
}

/** `panokit validate`: checks a tour.json file. */
export async function validateCommand(file: string): Promise<ValidateResult> {
  let input: unknown;
  try {
    input = JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    return { errors: [`${file}: ${(err as Error).message}`], checked: 0 };
  }
  return validateTour(input, dirname(file));
}
