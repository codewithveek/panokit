import type { Decoded } from '../core/render/texture-pool';
import type { LoadOptions } from '../core/viewer/viewer-state';

export interface TileRequest {
  key: number;
  url: string;
  /** `high` for visible tiles, `low` for preloads. */
  priority: 'high' | 'low';
}

export interface TileSchedulerDeps {
  load(url: string, opts: LoadOptions): Promise<Decoded>;
  /** Most requests at once: 6, or 3 on slow networks. */
  max: number;
  loaded(key: number, img: Decoded): void;
  failed(key: number, err: unknown): void;
}

export interface TileScheduler {
  /**
   * Sets the wanted tiles, most important first. Starts requests up to the limit, and aborts
   * running ones that are no longer wanted, unless `keep(key)` says otherwise.
   */
  want(list: readonly TileRequest[], keep?: (key: number) => boolean): void;
  /** Keys being loaded. */
  running(): number[];
  abort(): void;
}

export function createTileScheduler(d: TileSchedulerDeps): TileScheduler {
  const running = new Map<number, AbortController>();
  let last: readonly TileRequest[] = [];
  let lastKeep: ((key: number) => boolean) | undefined;

  function start(r: TileRequest): void {
    const ac = new AbortController();
    running.set(r.key, ac);
    /** Ends the request and starts the next wanted tiles. */
    const end = (): boolean => {
      if (running.get(r.key) !== ac) return false;
      running.delete(r.key);
      last = last.filter((x) => x.key !== r.key);
      return true;
    };
    d.load(r.url, { priority: r.priority, signal: ac.signal }).then(
      (img) => {
        if (!end()) return;
        d.loaded(r.key, img);
        api.want(last, lastKeep);
      },
      (err) => {
        // Aborted requests have already left `running`, so only real failures get here.
        if (!end()) return;
        d.failed(r.key, err);
        api.want(last, lastKeep);
      },
    );
  }

  const api: TileScheduler = {
    want(list, keep) {
      last = list;
      lastKeep = keep;
      const wanted = new Set<number>();
      for (const r of list) wanted.add(r.key);
      for (const [key, ac] of running)
        if (!wanted.has(key) && !keep?.(key)) {
          running.delete(key);
          ac.abort();
        }
      for (const r of list) {
        if (running.size >= d.max) break;
        if (!running.has(r.key)) start(r);
      }
    },
    running: () => [...running.keys()],
    abort() {
      for (const ac of running.values()) ac.abort();
      running.clear();
      last = [];
    },
  };
  return api;
}
