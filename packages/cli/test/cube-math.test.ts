import { describe, expect, it } from 'vitest';
import { anglesDir, dirAngles, dirFace, faceDir, FACES } from '../src/reproject/cube-math.ts';

describe('cube faces', () => {
  it('maps face coordinates to directions and back', () => {
    const d = [0, 0, 0];
    for (const face of FACES)
      for (const a of [-0.9, -0.3, 0, 0.5, 0.99])
        for (const b of [-0.8, 0, 0.25, 0.9]) {
          faceDir(face, a, b, d);
          const r = dirFace(d[0] * 3, d[1] * 3, d[2] * 3);
          expect(r.face).toBe(face);
          expect(r.a).toBeCloseTo(a, 12);
          expect(r.b).toBeCloseTo(b, 12);
        }
  });

  it('puts face centres at the expected angles', () => {
    const d = [0, 0, 0];
    const want = { f: [0, 0], r: [90, 0], b: [180, 0], l: [-90, 0], u: [null, 90], d: [null, -90] };
    for (const face of FACES) {
      faceDir(face, 0, 0, d);
      const { yaw, pitch } = dirAngles(d[0], d[1], d[2]);
      const [y, p] = want[face];
      expect(pitch).toBeCloseTo(p as number, 9);
      if (y !== null) expect(Math.abs(yaw)).toBeCloseTo(Math.abs(y), 9);
    }
  });

  it('joins neighbouring edges without gaps', () => {
    const p = [0, 0, 0];
    const q = [0, 0, 0];
    // [face, a, b] pairs that should be the same direction.
    const pairs: [Parameters<typeof faceDir>, Parameters<typeof faceDir>][] = [
      [
        ['f', 1, 0.3, p],
        ['r', -1, 0.3, q],
      ],
      [
        ['r', 1, -0.4, p],
        ['b', -1, -0.4, q],
      ],
      [
        ['b', 1, 0.1, p],
        ['l', -1, 0.1, q],
      ],
      [
        ['l', 1, 0.7, p],
        ['f', -1, 0.7, q],
      ],
      // The up face has the front along its bottom edge, the down face along its top edge.
      [
        ['u', 0.2, 1, p],
        ['f', 0.2, -1, q],
      ],
      [
        ['d', 0.2, -1, p],
        ['f', 0.2, 1, q],
      ],
      [
        ['u', 0.5, -1, p],
        ['b', -0.5, -1, q],
      ],
      [
        ['u', 1, 0.3, p],
        ['r', -0.3, -1, q],
      ],
    ];
    for (const [x, y] of pairs) {
      faceDir(...x);
      faceDir(...y);
      expect(p).toEqual(q.map((v) => expect.closeTo(v, 12)));
    }
  });

  it('converts angles to directions', () => {
    const d = [0, 0, 0];
    anglesDir(30, -20, d);
    const r = dirAngles(d[0], d[1], d[2]);
    expect(r.yaw).toBeCloseTo(30, 9);
    expect(r.pitch).toBeCloseTo(-20, 9);
    expect(Math.hypot(d[0], d[1], d[2])).toBeCloseTo(1, 12);
  });
});
