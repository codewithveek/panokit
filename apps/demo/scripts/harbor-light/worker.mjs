// Paints a band of rows of one room into shared memory.
import { workerData, parentPort } from 'node:worker_threads';
import { paintRows } from './paint.mjs';
import { rooms } from './rooms.mjs';

const { id, w, h, y0, y1, buffer } = workerData;
paintRows(rooms[id], w, h, y0, y1, new Uint8Array(buffer, y0 * w * 3, (y1 - y0) * w * 3));
parentPort.postMessage('done');
