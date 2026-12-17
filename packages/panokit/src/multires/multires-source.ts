import type { Decoded } from '../core/render/texture-pool';
import type { CustomSource, MultiresSource } from '../core/tour/tour-types';
import type {
  FrameInfo,
  SourceContext,
  SourceInstance,
  SourceType,
} from '../core/viewer/viewer-state';
import { pickFormat } from './formats';
import { cacheBudget, createTileCache, type CacheEntry, type TileCache } from './tile-cache';
import { tileProgram } from './tile-program';
import { createTileScheduler, type TileRequest } from './tile-scheduler';
import {
  FACE_BASIS,
  FACE_NAMES,
  keyFace,
  keyLevel,
  keyX,
  keyY,
  levelCount,
  pickLevel,
  tileKey,
  visibleTiles,
  type Frustum,
} from './tile-visibility';

const FADE = 150;

interface Tile {
  entry?: CacheEntry;
  /** Load time, for the fade-in. */
  t: number;
  failed?: boolean;
}

// One GPU cache per texture pool (one per WebGL context), shared by all multires scenes.
const caches = new WeakMap<object, TileCache>();

const faceMats = FACE_BASIS.map((b) => new Float32Array(b));

// The rotation of the frame being drawn, for sorting tiles by distance to the view centre.
let rotNow: ArrayLike<number> = faceMats[0];

/** Cosine of the angle between a tile's centre and the view direction (camera -Z). */
function score(k: number): number {
  const n = 2 ** keyLevel(k);
  const B = FACE_BASIS[keyFace(k)];
  const a = ((keyX(k) + 0.5) / n) * 2 - 1;
  const b = ((keyY(k) + 0.5) / n) * 2 - 1;
  const x = B[0] + a * B[3] + b * B[6];
  const y = B[1] + a * B[4] + b * B[7];
  const z = B[2] + a * B[5] + b * B[8];
  const r = rotNow;
  return -(r[6] * x + r[7] * y + r[8] * z) / Math.hypot(x, y, z);
}
const nearestFirst = (a: number, b: number): number => score(b) - score(a);

/** The tile source of `panokit/multires`. */
export function multiresSource(): SourceType {
  const urlOf = (def: MultiresSource, key: number, ext: string): string =>
    `${def.base}/${keyLevel(key)}/${FACE_NAMES[keyFace(key)]}/${keyY(key)}_${keyX(key)}.${ext}` +
    (def.version ? '?v=' + def.version : '');

  return {
    preload(d, ctx) {
      const def = d as unknown as MultiresSource;
      void pickFormat(def.formats || ['jpg']).then((ext) => {
        for (let f = 0; f < 6; f++) ctx.prefetch(urlOf(def, tileKey(0, f, 0, 0), ext));
      });
    },

    create(d: CustomSource, ctx: SourceContext): SourceInstance {
      const def = d as unknown as MultiresSource;
      const { textures } = ctx;
      const T = def.tileSize;
      const levels = levelCount(def.faceSize, T);
      const tiles = new Map<number, Tile>();
      const owner = {};
      let cache = caches.get(textures);
      if (!cache) {
        const mem = (navigator as { deviceMemory?: number }).deviceMemory;
        cache = createTileCache(cacheBudget(mem), (e) => textures.remove(e.tex));
        caches.set(textures, cache);
      }
      const tc = cache;
      const prog = tileProgram(ctx);
      let ext = '';
      let frame = 0;
      let sharp = false;
      let reported = false;
      let alive = true;
      // Scratch, so drawing allocates nothing per frame.
      const q = new Float32Array(4);
      const w = new Float32Array(4);
      const visible: number[] = [];
      const around: number[] = [];
      const wanted: TileRequest[] = [];
      const fr: Frustum = { rot: faceMats[0], tx: 1, ty: 1 };
      const wide: Frustum = { rot: faceMats[0], tx: 1, ty: 1 };
      const queued = new Set<number>();

      const sched = createTileScheduler({
        load: ctx.load,
        // Tiles are small, so on slow networks latency, not bandwidth, sets the pace.
        max: 6,
        loaded(key, img: Decoded) {
          if (!alive) return void ('close' in img && img.close());
          const t = tile(key);
          const tex = ctx.upload(img);
          t.entry = {
            tex,
            bytes: (T + 2) * (T + 2) * 4 * 1.34,
            used: frame,
            pinned: keyLevel(key) === 0,
            owner,
          };
          t.t = performance.now();
          tc.add(t.entry);
          if (!keyLevel(key)) done(true);
          ctx.request();
        },
        failed(key, err) {
          if (!alive) return;
          tile(key).failed = true;
          if (!keyLevel(key)) return done(false, err);
          // Keep the parent tile on screen and report once per scene.
          if (!reported) {
            reported = true;
            const e = err as { code?: 'IMAGE_LOAD_FAILED'; message?: string; url?: string };
            ctx.error(
              e.code || 'IMAGE_LOAD_FAILED',
              e.message || 'A tile could not be loaded',
              e.url,
            );
          }
          ctx.request();
        },
      });

      function tile(key: number): Tile {
        let t = tiles.get(key);
        if (!t) tiles.set(key, (t = { t: 0 }));
        return t;
      }
      const has = (key: number): boolean => !!tiles.get(key)?.entry;
      const parent = (key: number): number =>
        tileKey(keyLevel(key) - 1, keyFace(key), keyX(key) >> 1, keyY(key) >> 1);

      // The scene is ready when the six tiles of level 0 are on the GPU. With a preview on
      // screen, the visible tiles come first and level 0 after them (see `draw`).
      const level0: TileRequest[] = [];
      for (let f = 0; f < 6; f++)
        level0.push({ key: tileKey(0, f, 0, 0), url: '', priority: 'high' });
      let done: (ok: boolean, err?: unknown) => void = () => {};
      const ready = pickFormat(def.formats || ['jpg']).then((e) => {
        ext = e;
        for (const r of level0) r.url = urlOf(def, r.key, ext);
        return new Promise<void>((resolve, reject) => {
          done = (ok, err) => {
            if (!ok) reject(err);
            else if (level0.every((r) => has(r.key))) resolve();
          };
          if (!def.preview) sched.want(level0);
        });
      });
      ctx.signal.addEventListener('abort', () => sched.abort());

      function add(key: number, priority: 'high' | 'low'): void {
        const t = tiles.get(key);
        if (t?.entry || t?.failed || queued.has(key)) return;
        queued.add(key);
        wanted.push({ key, url: urlOf(def, key, ext), priority });
      }

      /** Draws tile `key`, or the area it covers of its nearest loaded ancestor. */
      function drawTile(key: number, alpha: number, now: number): boolean {
        const level = keyLevel(key);
        const face = keyFace(key);
        const n = 2 ** level;
        const x = keyX(key);
        const y = keyY(key);
        q[0] = (x / n) * 2 - 1;
        q[1] = (y / n) * 2 - 1;
        q[2] = q[0] + 2 / n;
        q[3] = q[1] + 2 / n;
        const t = tiles.get(key);
        const k = t?.entry ? Math.min(1, (now - t.t) / FADE) : 0;
        if (k < 1) {
          // The nearest loaded ancestor, cut to this tile's area.
          let a = key;
          let d = 0;
          while (keyLevel(a) > 0 && !has(a)) {
            a = parent(a);
            d++;
          }
          if (d && has(a)) {
            const e = tiles.get(a)!.entry!;
            e.used = frame;
            const m = 2 ** d;
            const s = T / (T + 2) / m;
            w[0] = 1 / (T + 2) + (x - (keyX(a) << d)) * s;
            w[1] = 1 / (T + 2) + (y - (keyY(a) << d)) * s;
            w[2] = w[0] + s;
            w[3] = w[1] + s;
            prog.draw(e.tex, faceMats[face], q, w, alpha);
          }
        }
        if (t?.entry) {
          t.entry.used = frame;
          // Texture area inside the 1-pixel overlap.
          w[0] = w[1] = 1 / (T + 2);
          w[2] = w[3] = (T + 1) / (T + 2);
          prog.draw(t.entry.tex, faceMats[face], q, w, alpha * k);
        }
        // More frames only while the tile fades in.
        return !!t?.entry && k < 1;
      }

      return {
        ready,
        sharp: () => sharp,
        draw(f: FrameInfo, alpha: number): boolean {
          if (!ext) return false;
          frame++;
          const now = f.now || performance.now();
          const short = Math.min(f.w, f.h);
          const tanShort = f.w < f.h ? f.tan[0] : f.tan[1];
          const level = pickLevel(short, tanShort, T, levels);
          fr.rot = f.rot;
          fr.tx = f.tan[0];
          fr.ty = f.tan[1];
          visible.length = 0;
          visibleTiles(fr, level, visible);
          rotNow = f.rot;
          visible.sort(nearestFirst);

          prog.begin(f.rot, f.tan);
          let more = false;
          let all = true;
          for (const key of visible) {
            if (drawTile(key, alpha, now)) more = true;
            if (!has(key) && !tiles.get(key)?.failed) all = false;
          }
          sharp = all && !more;

          // Queue: visible tiles, then their parents, then tiles just around the view.
          wanted.length = 0;
          queued.clear();
          for (const key of visible) add(key, 'high');
          for (const key of visible)
            for (let p = key; keyLevel(p) > 1;) add((p = parent(p)), 'high');
          for (const r of level0) add(r.key, 'low');
          if (!ctx.net.saveData && ctx.visible()) {
            around.length = 0;
            wide.rot = f.rot;
            wide.tx = fr.tx * 1.3;
            wide.ty = fr.ty * 1.3;
            visibleTiles(wide, level, around);
            for (const key of around) add(key, 'low');
          }
          // Parents and level 0 may finish loading even when out of view.
          sched.want(wanted, (key) => keyLevel(key) < level);
          tc.evict(frame);
          return more;
        },
        destroy() {
          alive = false;
          sched.abort();
          tc.drop(owner);
          tiles.clear();
        },
      };
    },
  };
}
