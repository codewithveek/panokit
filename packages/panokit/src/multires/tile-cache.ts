/** A tile texture in the GPU cache. */
export interface CacheEntry {
  tex: WebGLTexture;
  bytes: number;
  /** Frame stamp of the last draw. Tiles drawn in the current frame are never evicted. */
  used: number;
  /** Level 0 stays loaded. */
  pinned: boolean;
  owner: object;
}

export interface TileCache {
  add(e: CacheEntry): void;
  /** Frees least recently used tiles until the cache is within budget. */
  evict(frame: number): void;
  /** Frees every tile of one scene. */
  drop(owner: object): void;
  bytes(): number;
  count(): number;
}

/** GPU budget: 96 MB on devices with 4 GB of memory or less (or unknown), else 192 MB. */
export function cacheBudget(deviceMemory?: number): number {
  return (deviceMemory && deviceMemory > 4 ? 192 : 96) * 1024 * 1024;
}

/**
 * A texture cache with a byte budget, shared by every multires scene of one viewer.
 * `free` deletes a texture and tells its owner it is gone.
 */
export function createTileCache(budget: number, free: (e: CacheEntry) => void): TileCache {
  const all = new Set<CacheEntry>();
  let total = 0;
  const remove = (e: CacheEntry): void => {
    if (!all.delete(e)) return;
    total -= e.bytes;
    free(e);
  };
  return {
    add(e) {
      all.add(e);
      total += e.bytes;
    },
    evict(frame) {
      if (total <= budget) return;
      const list = [...all]
        .filter((e) => !e.pinned && e.used < frame)
        .sort((a, b) => a.used - b.used);
      for (const e of list) {
        if (total <= budget) break;
        remove(e);
      }
    },
    drop(owner) {
      for (const e of [...all]) if (e.owner === owner) remove(e);
    },
    bytes: () => total,
    count: () => all.size,
  };
}
