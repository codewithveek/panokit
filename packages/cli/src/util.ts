import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, relative, sep } from 'node:path';

/** Writes a file, creating its folder first. */
export async function write(file: string, data: string | Uint8Array): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, data);
}

/** A relative path with forward slashes, as used in URLs. */
export function urlPath(from: string, to: string): string {
  return relative(from, to).split(sep).join('/') || '.';
}

/** Runs `task` for every item with at most `limit` running at once. Keeps the order of results. */
export async function pool<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const run = async (): Promise<void> => {
    while (next < items.length) {
      const i = next++;
      out[i] = await task(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return out;
}

export const isPow2 = (n: number): boolean => Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0;

/** The power of 2 nearest to `n` (on a log scale). */
export function nearestPow2(n: number): number {
  return 2 ** Math.max(0, Math.round(Math.log2(Math.max(1, n))));
}

/** Formats a byte count for people. */
export function bytes(n: number): string {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' kB';
  return (n / 1024 / 1024).toFixed(1) + ' MB';
}
