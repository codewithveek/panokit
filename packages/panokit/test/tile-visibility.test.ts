import { describe, expect, it } from 'vitest';
import { halfTans, rotation, unproject, focal } from '../src/core/view/view-math';
import {
  FACE_BASIS,
  keyFace,
  keyLevel,
  keyX,
  keyY,
  levelCount,
  pickLevel,
  quadVisible,
  tileKey,
  visibleTiles,
} from '../src/multires/tile-visibility';

/** The face and face coordinates of a direction (same table as the CLI). */
function dirFace(x: number, y: number, z: number): [number, number, number] {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const az = Math.abs(z);
  if (az >= ax && az >= ay) return z < 0 ? [0, x / az, -y / az] : [2, -x / az, -y / az];
  if (ax >= ay) return x > 0 ? [1, z / ax, -y / ax] : [3, -z / ax, -y / ax];
  return y > 0 ? [4, x / ay, -z / ay] : [5, x / ay, z / ay];
}

/** Tiles under a dense grid of screen samples. */
function bruteForce(yaw: number, pitch: number, fov: number, w: number, h: number, level: number) {
  const rot = new Float64Array(9);
  rotation(yaw, pitch, rot);
  const f = focal(fov, w, h);
  const d = [0, 0, 0];
  const n = 2 ** level;
  const out = new Set<number>();
  for (let y = 0; y <= h; y += 2)
    for (let x = 0; x <= w; x += 2) {
      unproject(rot, f, w, h, x, y, d);
      const [face, a, b] = dirFace(d[0], d[1], d[2]);
      const tx = Math.min(n - 1, Math.floor(((a + 1) / 2) * n));
      const ty = Math.min(n - 1, Math.floor(((b + 1) / 2) * n));
      out.add(tileKey(level, face, tx, ty));
    }
  return out;
}

function computed(yaw: number, pitch: number, fov: number, w: number, h: number, level: number) {
  const rot = new Float64Array(9);
  rotation(yaw, pitch, rot);
  const tan = new Float64Array(2);
  halfTans(fov, w, h, tan);
  return visibleTiles({ rot, tx: tan[0], ty: tan[1] }, level, []);
}

const neighbours = (k: number, set: Set<number>) => {
  const [l, f, x, y] = [keyLevel(k), keyFace(k), keyX(k), keyY(k)];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) if (set.has(tileKey(l, f, x + dx, y + dy))) return true;
  // Tiles on a face edge may border a tile on the next face.
  return x === 0 || y === 0 || x === 2 ** l - 1 || y === 2 ** l - 1;
};

describe('tile keys', () => {
  it('pack and unpack', () => {
    const k = tileKey(5, 3, 31, 17);
    expect([keyLevel(k), keyFace(k), keyX(k), keyY(k)]).toEqual([5, 3, 31, 17]);
    const big = tileKey(13, 5, 8191, 8190);
    expect([keyLevel(big), keyFace(big), keyX(big), keyY(big)]).toEqual([13, 5, 8191, 8190]);
  });

  it('counts levels', () => {
    expect(levelCount(4096, 512)).toBe(4);
    expect(levelCount(512, 512)).toBe(1);
  });
});

describe('face basis', () => {
  it('matches the CLI face table', () => {
    for (let face = 0; face < 6; face++)
      for (const [a, b] of [
        [0.3, -0.7],
        [-0.9, 0.2],
      ]) {
        const B = FACE_BASIS[face];
        const d = [0, 1, 2].map((i) => B[i] + a * B[3 + i] + b * B[6 + i]);
        const [f, a2, b2] = dirFace(d[0], d[1], d[2]);
        expect([f, a2, b2]).toEqual([face, expect.closeTo(a, 12), expect.closeTo(b, 12)]);
      }
  });
});

describe('pickLevel', () => {
  it('picks the first level with at least one face pixel per screen pixel', () => {
    // 1000 px at fov 90 (tan 1) needs 1000 px faces.
    expect(pickLevel(1000, 1, 512, 4)).toBe(1); // 1024
    expect(pickLevel(1024, 1, 512, 4)).toBe(1);
    expect(pickLevel(1025, 1, 512, 4)).toBe(2);
    expect(pickLevel(800, Math.tan((30 * Math.PI) / 360), 512, 4)).toBe(3);
    // Never past the last level, never below 0.
    expect(pickLevel(5000, 0.1, 512, 4)).toBe(3);
    expect(pickLevel(10, 5, 512, 4)).toBe(0);
  });
});

describe('visibleTiles', () => {
  const views: [number, number, number, number, number][] = [
    [0, 0, 90, 800, 600],
    [37, 12, 70, 800, 600],
    [180, 0, 60, 1280, 720],
    [-135, 30, 110, 640, 400],
    [10, 89, 90, 600, 800],
    [-60, -90, 100, 800, 600],
    [45, 45, 30, 400, 400],
    [91, -20, 20, 1000, 500],
  ];
  for (const [yaw, pitch, fov, w, h] of views)
    for (const level of [0, 2, 3])
      it(`matches a brute-force reference at yaw ${yaw}, pitch ${pitch}, fov ${fov}, level ${level}`, () => {
        const ref = bruteForce(yaw, pitch, fov, w, h, level);
        const got = computed(yaw, pitch, fov, w, h, level);
        const set = new Set(got);
        expect(set.size).toBe(got.length);
        // Every tile a screen sample hits is found…
        for (const k of ref) expect(set.has(k)).toBe(true);
        // …and every extra tile is a sliver next to one that is.
        for (const k of got) if (!ref.has(k)) expect(neighbours(k, ref)).toBe(true);
        expect(got.length - ref.size).toBeLessThanOrEqual(Math.max(2, ref.size * 0.25));
      });

  it('finds the face ahead and nothing behind', () => {
    const rot = new Float64Array(9);
    rotation(0, 0, rot);
    const fr = { rot, tx: 0.5, ty: 0.5 };
    expect(quadVisible(fr, 0, -1, -1, 1, 1)).toBe(true);
    expect(quadVisible(fr, 2, -1, -1, 1, 1)).toBe(false);
    // A tile that holds the whole view, with no corner inside it, is still visible.
    expect(quadVisible({ rot, tx: 0.01, ty: 0.01 }, 0, -1, -1, 1, 1)).toBe(true);
    expect(visibleTiles(fr, 0, [])).toEqual([tileKey(0, 0, 0, 0)]);
  });
});
