/** Worker thread: renders cube faces from a source held in shared memory. */
import { parentPort, workerData } from 'node:worker_threads';
import { renderFace, type Source } from './project.ts';
import type { FaceJob } from './render-faces.ts';

const src = workerData as Source;

parentPort?.on('message', (job: FaceJob) => {
  const px = renderFace(src, job.face, job.size, job.border);
  parentPort?.postMessage({ face: job.face, px }, [px.buffer]);
});
