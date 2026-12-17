import { describe, expect, it } from 'vitest';
import { FACES, type Face } from '../src/reproject/cube-math.ts';
import { renderEquirect, renderFace, type Raster, type Source } from '../src/reproject/project.ts';
import { renderFaces } from '../src/reproject/render-faces.ts';
import { FACE_COLORS, paintFace } from '../src/fixtures/make-fixtures.ts';

function solid(face: Face, size: number): Raster {
  const data = new Uint8Array(size * size * 3);
  for (let i = 0; i < data.length; i += 3) data.set(FACE_COLORS[face], i);
  return { data, width: size, height: size };
}

const px = (r: { data: Uint8Array; width: number }, x: number, y: number) =>
  Array.from(r.data.subarray((y * r.width + x) * 3, (y * r.width + x) * 3 + 3));

describe('reprojection', () => {
  const faces = {} as Record<Face, Raster>;
  for (const f of FACES) faces[f] = solid(f, 16);
  const cube: Source = { kind: 'cube', faces };

  it('puts each face where it belongs in an equirect', () => {
    const eq = { data: renderEquirect(cube, 64, 32), width: 64 };
    expect(px(eq, 32, 16)).toEqual([...FACE_COLORS.f]); // yaw 0
    expect(px(eq, 48, 16)).toEqual([...FACE_COLORS.r]); // yaw 90
    expect(px(eq, 16, 16)).toEqual([...FACE_COLORS.l]); // yaw -90
    expect(px(eq, 0, 16)).toEqual([...FACE_COLORS.b]); // yaw -180
    expect(px(eq, 10, 0)).toEqual([...FACE_COLORS.u]);
    expect(px(eq, 10, 31)).toEqual([...FACE_COLORS.d]);
  });

  it('round-trips cube → equirect → cube without shifting pixels', () => {
    const n = 96;
    const big = {} as Record<Face, Raster>;
    for (const f of FACES) big[f] = paintFace(f, n);
    const eq: Raster = {
      data: renderEquirect({ kind: 'cube', faces: big }, n * 8, n * 4),
      width: n * 8,
      height: n * 4,
    };
    const full = { haov: 360, vaov: 180, vOffset: 0 };
    for (const face of FACES) {
      const back = renderFace({ kind: 'equirect', img: eq, ...full }, face, n);
      // Mean difference against the original moved by (dx, dy): smallest with no move.
      const diff = (dx: number, dy: number) => {
        let sum = 0;
        let count = 0;
        for (let y = 2; y < n - 2; y++)
          for (let x = 2; x < n - 2; x++)
            for (let c = 0; c < 3; c++) {
              sum += Math.abs(
                back[(y * n + x) * 3 + c] - big[face].data[((y + dy) * n + x + dx) * 3 + c],
              );
              count++;
            }
        return sum / count;
      };
      // Text strokes are one pixel wide, so two resamplings blur them: compare with a move.
      const d0 = diff(0, 0);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ])
        expect(d0).toBeLessThan(diff(dx, dy) * 0.6);
    }
  });

  it('renders borders from the neighbouring faces', () => {
    const f = { data: renderFace(cube, 'f', 8, 2), width: 12 };
    expect(px(f, 6, 6)).toEqual([...FACE_COLORS.f]);
    expect(px(f, 11, 6)).toEqual([...FACE_COLORS.r]);
    expect(px(f, 0, 6)).toEqual([...FACE_COLORS.l]);
    expect(px(f, 6, 0)).toEqual([...FACE_COLORS.u]);
    expect(px(f, 6, 11)).toEqual([...FACE_COLORS.d]);
  });

  it('leaves the area outside a partial panorama black', () => {
    const img = solid('f', 32);
    const src: Source = { kind: 'equirect', img, haov: 90, vaov: 90, vOffset: 0 };
    const f = { data: renderFace(src, 'f', 8), width: 8 };
    const b = { data: renderFace(src, 'b', 8), width: 8 };
    expect(px(f, 4, 4)).toEqual([...FACE_COLORS.f]);
    expect(px(b, 4, 4)).toEqual([0, 0, 0]);
  });

  it('gives the same pixels with worker threads', async () => {
    const big = {} as Record<Face, Raster>;
    for (const f of FACES) big[f] = paintFace(f, 32);
    const src: Source = { kind: 'cube', faces: big };
    const inline = await renderFaces(src, { size: 32, border: 2, workers: 0 });
    const threaded = await renderFaces(src, { size: 32, border: 2, workers: 3 });
    for (const f of FACES) {
      expect(threaded[f].width).toBe(36);
      expect(Buffer.from(threaded[f].data).equals(Buffer.from(inline[f].data))).toBe(true);
    }
  });
});
