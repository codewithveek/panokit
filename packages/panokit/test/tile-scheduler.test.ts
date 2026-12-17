import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTileScheduler, type TileRequest } from '../src/multires/tile-scheduler';
import { cacheBudget, createTileCache, type CacheEntry } from '../src/multires/tile-cache';
import { createImageLoader } from '../src/core/sources/image-loader';
import type { Decoded } from '../src/core/render/texture-pool';

interface Pending {
  url: string;
  priority?: string;
  signal?: AbortSignal;
  resolve: (img: Decoded) => void;
  reject: (err: unknown) => void;
}

function setup(max = 2) {
  const pending: Pending[] = [];
  const loaded: number[] = [];
  const failed: number[] = [];
  const s = createTileScheduler({
    max,
    load: (url, o) =>
      new Promise<Decoded>((resolve, reject) => {
        const p = { url, priority: o.priority, signal: o.signal, resolve, reject };
        pending.push(p);
        o.signal?.addEventListener('abort', () => reject(o.signal!.reason));
      }),
    loaded: (k) => loaded.push(k),
    failed: (k) => failed.push(k),
  });
  return { s, pending, loaded, failed };
}

const req = (key: number, priority: 'high' | 'low' = 'high'): TileRequest => ({
  key,
  url: 'u' + key,
  priority,
});
const img = {} as Decoded;
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('tile scheduler', () => {
  it('starts the most important tiles first, up to the limit', () => {
    const { s, pending } = setup(2);
    s.want([req(1), req(2), req(3, 'low')]);
    expect(pending.map((p) => p.url)).toEqual(['u1', 'u2']);
    expect(s.running()).toEqual([1, 2]);
  });

  it('starts the next tile when one finishes', async () => {
    const { s, pending, loaded } = setup(2);
    s.want([req(1), req(2), req(3, 'low')]);
    pending[0].resolve(img);
    await tick();
    expect(loaded).toEqual([1]);
    expect(pending.map((p) => [p.url, p.priority])).toEqual([
      ['u1', 'high'],
      ['u2', 'high'],
      ['u3', 'low'],
    ]);
  });

  it('aborts tiles that leave the view, unless kept', async () => {
    const { s, pending, failed } = setup(3);
    s.want([req(1), req(2), req(3)]);
    s.want([req(3), req(4)], (k) => k === 2);
    expect(pending[0].signal!.aborted).toBe(true);
    expect(pending[1].signal!.aborted).toBe(false);
    // Kept tiles still count towards the limit of 3.
    expect(s.running().sort()).toEqual([2, 3, 4]);
    await tick();
    // An aborted tile is not a failure.
    expect(failed).toEqual([]);
  });

  it('ignores a tile that arrives after it was aborted', async () => {
    let done!: (img: Decoded) => void;
    const loaded: number[] = [];
    const s = createTileScheduler({
      max: 2,
      // A loader that does not listen to the signal.
      load: () => new Promise<Decoded>((r) => (done = r)),
      loaded: (k) => loaded.push(k),
      failed: () => {},
    });
    s.want([req(1)]);
    s.want([]);
    done(img);
    await tick();
    expect(loaded).toEqual([]);
    expect(s.running()).toEqual([]);
  });

  it('reports failures and moves on', async () => {
    const { s, pending, failed } = setup(1);
    s.want([req(1), req(2)]);
    pending[0].reject(new Error('404'));
    await tick();
    expect(failed).toEqual([1]);
    expect(pending[1].url).toBe('u2');
  });

  it('aborts everything on a scene change', () => {
    const { s, pending } = setup(4);
    s.want([req(1), req(2)]);
    s.abort();
    expect(pending.every((p) => p.signal!.aborted)).toBe(true);
    expect(s.running()).toEqual([]);
  });

  it('ignores results of tiles that were aborted and asked for again', async () => {
    const { s, pending, loaded } = setup(2);
    s.want([req(1)]);
    s.want([]);
    s.want([req(1)]);
    pending[0].resolve(img); // the first, aborted request
    await tick();
    expect(loaded).toEqual([]);
    pending[1].resolve(img);
    await tick();
    expect(loaded).toEqual([1]);
  });
});

describe('tile cache', () => {
  const entry = (o: Partial<CacheEntry> & { owner: object }): CacheEntry => ({
    tex: {} as WebGLTexture,
    bytes: 10,
    used: 0,
    pinned: false,
    ...o,
  });

  it('uses 96 MB on small or unknown devices and 192 MB on others', () => {
    expect(cacheBudget(undefined)).toBe(96 * 1024 * 1024);
    expect(cacheBudget(4)).toBe(96 * 1024 * 1024);
    expect(cacheBudget(8)).toBe(192 * 1024 * 1024);
  });

  it('evicts the least recently used tiles to stay within budget', () => {
    const freed: CacheEntry[] = [];
    const c = createTileCache(30, (e) => freed.push(e));
    const o = {};
    const es = [1, 2, 3, 4, 5].map((used) => entry({ owner: o, used }));
    es.forEach(c.add);
    expect(c.bytes()).toBe(50);
    c.evict(10);
    expect(freed).toEqual([es[0], es[1]]);
    expect(c.bytes()).toBe(30);
    expect(c.count()).toBe(3);
  });

  it('never evicts level 0 or tiles drawn in this frame', () => {
    const freed: CacheEntry[] = [];
    const c = createTileCache(0, (e) => freed.push(e));
    const o = {};
    const pinned = entry({ owner: o, pinned: true });
    const onScreen = entry({ owner: o, used: 7 });
    const old = entry({ owner: o, used: 3 });
    [pinned, onScreen, old].forEach(c.add);
    c.evict(7);
    expect(freed).toEqual([old]);
    expect(c.bytes()).toBe(20);
  });

  it('frees every tile of a scene', () => {
    const freed: CacheEntry[] = [];
    const c = createTileCache(1000, (e) => freed.push(e));
    const a = {};
    const b = {};
    c.add(entry({ owner: a }));
    c.add(entry({ owner: b, pinned: true }));
    c.add(entry({ owner: b }));
    c.drop(b);
    expect(freed.length).toBe(2);
    expect(c.count()).toBe(1);
    c.drop(b);
    expect(freed.length).toBe(2);
  });
});

describe('image loader retries', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('retries after 500 ms and 2000 ms, then fails', async () => {
    vi.useFakeTimers();
    const calls: number[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        calls.push(Date.now());
        return new Response('', { status: 503 });
      }),
    );
    const loader = createImageLoader('https://hotel.example', () => {});
    const t0 = Date.now();
    const p = loader.load('https://hotel.example/t.jpg');
    const result = p.then(
      () => 'ok',
      (e: { code: string }) => e.code,
    );
    await vi.advanceTimersByTimeAsync(499);
    expect(calls.length).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.length).toBe(2);
    await vi.advanceTimersByTimeAsync(1999);
    expect(calls.length).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.map((t) => t - t0)).toEqual([0, 500, 2500]);
    expect(await result).toBe('IMAGE_LOAD_FAILED');
  });

  it('does not retry an aborted request', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(async (_u: string, o: RequestInit) => {
      await new Promise((_, reject) =>
        o.signal!.addEventListener('abort', () => reject(o.signal!.reason)),
      );
      return new Response('');
    });
    vi.stubGlobal('fetch', fetch);
    const loader = createImageLoader('https://hotel.example', () => {});
    const ac = new AbortController();
    const p = loader.load('https://hotel.example/t.jpg', { signal: ac.signal }).catch((e) => e);
    ac.abort();
    await vi.advanceTimersByTimeAsync(5000);
    await p;
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('decodes a base64 data: URI without fetch, so a strict connect-src allows it', async () => {
    // Under `connect-src 'self'`, fetch('data:…') is refused.
    const fetch = vi.fn(async () => {
      throw new TypeError('Refused to connect: Content Security Policy');
    });
    vi.stubGlobal('fetch', fetch);
    const seen: Blob[] = [];
    vi.stubGlobal('createImageBitmap', async (b: Blob) => (seen.push(b), { width: 2 }));
    const loader = createImageLoader('https://hotel.example', () => {});
    const bytes = [0xff, 0xd8, 0xff, 0x00, 0x2c, 0xd9];
    const uri = 'data:image/jpeg;base64,' + btoa(String.fromCharCode(...bytes));
    expect(await loader.load(uri)).toEqual({ width: 2 });
    expect(fetch).not.toHaveBeenCalled();
    expect([...new Uint8Array(await seen[0]!.arrayBuffer())]).toEqual(bytes);
  });
});
