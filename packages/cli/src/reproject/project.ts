import { dirFace, faceDir, type Face } from './cube-math.ts';

/** An RGB image in memory. `data` may live in a SharedArrayBuffer. */
export interface Raster {
  data: Uint8Array;
  width: number;
  height: number;
}

/** Angles of view of a (possibly partial) equirect, in degrees. */
export interface EquirectGeometry {
  haov: number;
  vaov: number;
  vOffset: number;
}

export type Source =
  | ({ kind: 'equirect'; img: Raster } & EquirectGeometry)
  | { kind: 'cube'; faces: Record<Face, Raster> };

export const FULL: EquirectGeometry = { haov: 360, vaov: 180, vOffset: 0 };

/** Bilinear sample at pixel coordinates (x, y), with pixel centres at +0.5. Adds into `acc`. */
function bilinear(img: Raster, x: number, y: number, wrap: boolean, acc: Float64Array): void {
  const { data, width: w, height: h } = img;
  x -= 0.5;
  y -= 0.5;
  let x0 = Math.floor(x);
  let y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  let x1 = x0 + 1;
  let y1 = y0 + 1;
  if (wrap) {
    x0 = ((x0 % w) + w) % w;
    x1 = ((x1 % w) + w) % w;
  } else {
    x0 = x0 < 0 ? 0 : x0 >= w ? w - 1 : x0;
    x1 = x1 < 0 ? 0 : x1 >= w ? w - 1 : x1;
  }
  y0 = y0 < 0 ? 0 : y0 >= h ? h - 1 : y0;
  y1 = y1 < 0 ? 0 : y1 >= h ? h - 1 : y1;
  const i00 = (y0 * w + x0) * 3;
  const i10 = (y0 * w + x1) * 3;
  const i01 = (y1 * w + x0) * 3;
  const i11 = (y1 * w + x1) * 3;
  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;
  for (let c = 0; c < 3; c++)
    acc[c] += data[i00 + c] * w00 + data[i10 + c] * w10 + data[i01 + c] * w01 + data[i11 + c] * w11;
}

/** Adds the colour of `src` in direction (x, y, z) into `acc`. Outside a partial panorama: black. */
export function sample(src: Source, x: number, y: number, z: number, acc: Float64Array): void {
  if (src.kind === 'cube') {
    const { face, a, b } = dirFace(x, y, z);
    const img = src.faces[face];
    bilinear(img, ((a + 1) / 2) * img.width, ((b + 1) / 2) * img.height, false, acc);
    return;
  }
  const img = src.img;
  const yaw = (Math.atan2(x, -z) * 180) / Math.PI;
  const pitch = (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI;
  const u = yaw / src.haov + 0.5;
  const v = 0.5 - (pitch - src.vOffset) / src.vaov;
  if (u < 0 || u > 1 || v < 0 || v > 1) return;
  bilinear(img, u * img.width, v * img.height, src.haov >= 360, acc);
}

// 2×2 sub-pixel offsets
const SUB = [0.25, 0.75];

/**
 * Renders one cube face of `size` pixels plus a `border` of pixels from beyond the face edge
 * on every side (so tiles cut from it overlap their neighbours). Samples a 2×2 grid per pixel.
 * Returns RGB data of (size + 2·border)² pixels.
 */
export function renderFace(
  src: Source,
  face: Face,
  size: number,
  border = 0,
): Uint8Array<ArrayBuffer> {
  const n = size + 2 * border;
  const out = new Uint8Array(n * n * 3);
  const d = new Float64Array(3);
  const acc = new Float64Array(3);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      acc.fill(0);
      for (const sy of SUB)
        for (const sx of SUB) {
          faceDir(face, ((i - border + sx) / size) * 2 - 1, ((j - border + sy) / size) * 2 - 1, d);
          sample(src, d[0], d[1], d[2], acc);
        }
      const o = (j * n + i) * 3;
      out[o] = Math.round(acc[0] / 4);
      out[o + 1] = Math.round(acc[1] / 4);
      out[o + 2] = Math.round(acc[2] / 4);
    }
  }
  return out;
}

/**
 * Renders an equirect of `width` × `height` from any source, with 2×2 samples per pixel.
 * `geo` gives the angles it covers: the full sphere by default, or part of it.
 */
export function renderEquirect(
  src: Source,
  width: number,
  height: number,
  geo: EquirectGeometry = FULL,
): Uint8Array {
  const out = new Uint8Array(width * height * 3);
  const acc = new Float64Array(3);
  const rad = Math.PI / 180;
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      acc.fill(0);
      for (const sy of SUB)
        for (const sx of SUB) {
          const yaw = ((i + sx) / width - 0.5) * geo.haov * rad;
          const pitch = ((0.5 - (j + sy) / height) * geo.vaov + geo.vOffset) * rad;
          const c = Math.cos(pitch);
          sample(src, c * Math.sin(yaw), Math.sin(pitch), -c * Math.cos(yaw), acc);
        }
      const o = (j * width + i) * 3;
      out[o] = Math.round(acc[0] / 4);
      out[o + 1] = Math.round(acc[1] / 4);
      out[o + 2] = Math.round(acc[2] / 4);
    }
  }
  return out;
}
