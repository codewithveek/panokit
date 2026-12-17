import { describe, expect, it } from 'vitest';
import { clipNear } from '../src/multires/tile-program';
import { FACE_BASIS } from '../src/multires/tile-visibility';
import { rotation } from '../src/core/view/view-math';

const view = (yaw: number, pitch = 0) => {
  const r = new Float64Array(9);
  rotation(yaw, pitch, r);
  return r;
};
const face = (i: number) => FACE_BASIS[i];
const points = (n: number, out: Float32Array) =>
  Array.from({ length: n }, (_, i) => [+out[i * 2].toFixed(3), +out[i * 2 + 1].toFixed(3)]);
const whole = new Float32Array([-1, -1, 1, 1]);

describe('clipNear', () => {
  it('keeps a quad in front of the camera as it is', () => {
    const out = new Float32Array(10);
    expect(clipNear(view(0), face(0), whole, out)).toBe(4);
    expect(points(4, out)).toEqual([
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]);
  });

  it('drops a quad behind the camera', () => {
    const out = new Float32Array(10);
    expect(clipNear(view(180), face(0), whole, out)).toBe(0);
  });

  it('cuts a face seen edge-on at the near plane', () => {
    // Looking ahead, the right face runs from depth 1 (a = -1) to depth -1 (a = 1).
    const out = new Float32Array(10);
    const n = clipNear(view(0), face(1), whole, out);
    expect(n).toBe(4);
    const a = points(n, out).map((p) => p[0]);
    expect(Math.min(...a)).toBe(-1);
    expect(Math.max(...a)).toBeCloseTo(-0.1, 3);
  });

  it('cuts one corner off into a pentagon', () => {
    const out = new Float32Array(10);
    // Turned so that only one corner of the right face is nearer than the plane.
    expect(clipNear(view(60, 40), face(1), whole, out)).toBe(5);
  });

  it('works on a part of a face', () => {
    const out = new Float32Array(10);
    expect(clipNear(view(0), face(1), new Float32Array([-1, -1, -0.5, -0.5]), out)).toBe(4);
    expect(clipNear(view(0), face(1), new Float32Array([0.5, -1, 1, 1]), out)).toBe(0);
  });
});
