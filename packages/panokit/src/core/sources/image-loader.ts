import { panokitError, type ErrorCode } from '../events/panokit-error';
import { isCrossOrigin } from '../tour/resolve-urls';
import type { Decoded } from '../render/texture-pool';
import type { LoadOptions } from '../viewer/viewer-state';

/** Fetches and decodes images, retries failures and keeps a small cache of preloaded files. */
export interface ImageLoader {
  load(url: string, opts?: LoadOptions): Promise<Decoded>;
  /** Fetches a file into the cache at low priority, for a later `load`. */
  prefetch(url: string, signal?: AbortSignal): void;
  /** Requests in flight. */
  busy(): number;
  clear(): void;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(signal.reason);
    });
  });
}

/** Decodes off the main thread with createImageBitmap, or falls back to <img> and decode(). */
async function decode(blob: Blob, url: string): Promise<Decoded> {
  try {
    return await createImageBitmap(blob);
  } catch {
    const img = new Image();
    const src = URL.createObjectURL(blob);
    img.src = src;
    try {
      await img.decode();
      return img;
    } catch {
      throw panokitError('IMAGE_LOAD_FAILED', 'Could not decode the image', url);
    } finally {
      URL.revokeObjectURL(src);
    }
  }
}

export function createImageLoader(origin: string, onIdle: () => void): ImageLoader {
  let inflight = 0;
  const cache = new Map<string, Promise<Blob>>();

  async function get(url: string, opts: LoadOptions): Promise<Blob> {
    // Base64 data: URIs, such as inline previews, are decoded here: fetching them would need
    // `data:` in the site's connect-src.
    const b64 = /^data:[^,]*;base64,/.exec(url);
    if (b64)
      return new Blob([Uint8Array.from(atob(url.slice(b64[0].length)), (c) => c.charCodeAt(0))]);
    inflight++;
    try {
      let res: Response;
      try {
        res = await fetch(url, { mode: 'cors', signal: opts.signal, priority: opts.priority });
      } catch (err) {
        if (opts.signal?.aborted) throw err;
        if (isCrossOrigin(url, origin)) {
          if (__DEV__)
            console.warn(
              `Panokit: ${url} was blocked. If CORS blocked it, the server must send ` +
                `"Access-Control-Allow-Origin: ${origin}" (or "*").`,
            );
          throw panokitError('CORS_BLOCKED', 'The server blocked the image', url);
        }
        throw panokitError('IMAGE_LOAD_FAILED', 'Network error', url);
      }
      if (!res.ok) throw panokitError('IMAGE_LOAD_FAILED', 'HTTP ' + res.status, url);
      return await res.blob();
    } finally {
      if (!--inflight) onIdle();
    }
  }

  return {
    async load(url, opts = {}) {
      const delays = opts.retries ?? [500, 2000];
      for (let i = 0; ; i++) {
        try {
          const cached = cache.get(url);
          cache.delete(url);
          return await decode(await (cached || get(url, opts)), url);
        } catch (err) {
          const code = (err as { code?: ErrorCode }).code;
          if (opts.signal?.aborted || code === 'CORS_BLOCKED' || i >= delays.length) throw err;
          await sleep(delays[i], opts.signal);
        }
      }
    },
    prefetch(url, signal) {
      if (cache.has(url)) return;
      const p = get(url, { priority: 'low', signal });
      p.catch(() => cache.delete(url));
      cache.set(url, p);
      if (cache.size > 24) cache.delete(cache.keys().next().value!);
    },
    busy: () => inflight,
    clear() {
      cache.clear();
    },
  };
}
