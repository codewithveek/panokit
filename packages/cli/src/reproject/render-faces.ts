import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { FACES, type Face } from './cube-math.ts';
import { renderFace, type Raster, type Source } from './project.ts';

export interface FaceJob {
  face: Face;
  size: number;
  border: number;
}

export interface RenderFacesOptions {
  /** Face size in pixels, without the border. */
  size: number;
  /** Pixels added beyond each face edge. */
  border: number;
  /** Worker threads to use. 0 renders on the calling thread. Default: one per CPU, at most 6. */
  workers?: number;
}

// Built: dist/reproject-worker.js next to the bundle. From source: the .ts file (Node strips types).
const WORKER = new URL(
  import.meta.url.endsWith('.ts') ? './reproject-worker.ts' : './reproject-worker.js',
  import.meta.url,
);

/**
 * Renders the six cube faces of a source, each in its own worker thread.
 * Each face is (size + 2·border)² RGB pixels.
 */
export async function renderFaces(
  src: Source,
  { size, border, workers = Math.min(6, availableParallelism()) }: RenderFacesOptions,
): Promise<Record<Face, Raster>> {
  const n = size + 2 * border;
  const out = {} as Record<Face, Raster>;
  if (workers < 1) {
    for (const face of FACES)
      out[face] = { data: renderFace(src, face, size, border), width: n, height: n };
    return out;
  }
  const queue = [...FACES];
  const pool = Array.from({ length: Math.min(workers, FACES.length) }, () => {
    const w = new Worker(WORKER, { workerData: src });
    return new Promise<void>((resolve, reject) => {
      const next = (): void => {
        const face = queue.shift();
        if (face) w.postMessage({ face, size, border } satisfies FaceJob);
        else w.terminate().then(() => resolve(), reject);
      };
      w.on('message', (m: { face: Face; px: Uint8Array }) => {
        out[m.face] = { data: m.px, width: n, height: n };
        next();
      });
      w.on('error', reject);
      next();
    });
  });
  await Promise.all(pool);
  return out;
}
