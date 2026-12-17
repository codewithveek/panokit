/**
 * Which tiles of a cube pyramid a view needs. Pure functions, no allocations per call.
 *
 * Faces `f r b l u d`. A point on a face at face coordinates (a, b) ∈ [-1, 1]², with a to the
 * right and b down as seen from inside the cube, has the direction C + a·U + b·V. These are
 * the same conventions as the `@panokit/cli` tiler.
 */

/** Per face: centre C, a-axis U, b-axis V. */
export const FACE_BASIS: readonly (readonly number[])[] = [
  [0, 0, -1, 1, 0, 0, 0, -1, 0], // f
  [1, 0, 0, 0, 0, 1, 0, -1, 0], // r
  [0, 0, 1, -1, 0, 0, 0, -1, 0], // b
  [-1, 0, 0, 0, 0, -1, 0, -1, 0], // l
  [0, 1, 0, 1, 0, 0, 0, 0, -1], // u
  [0, -1, 0, 1, 0, 0, 0, 0, 1], // d
];
export const FACE_NAMES = 'frblud';

/** Tile key: level, face, row and column packed in one number. */
export const tileKey = (level: number, face: number, x: number, y: number): number =>
  ((level * 6 + face) * 16384 + y) * 16384 + x;
export const keyLevel = (k: number): number => Math.floor(k / (6 * 16384 * 16384));
export const keyFace = (k: number): number => Math.floor(k / (16384 * 16384)) % 6;
export const keyY = (k: number): number => Math.floor(k / 16384) % 16384;
export const keyX = (k: number): number => k % 16384;

/** Number of levels: level 0 is one tile per face, each level doubles the face size. */
export const levelCount = (faceSize: number, tileSize: number): number =>
  Math.round(Math.log2(faceSize / tileSize)) + 1;

/**
 * The level whose face size gives at least one face pixel per screen pixel at the view centre.
 * `shortPx`: the shorter side of the drawing buffer in device pixels; `tanHalf`: tan of half
 * the fov across that side.
 */
export function pickLevel(
  shortPx: number,
  tanHalf: number,
  tileSize: number,
  levels: number,
): number {
  const need = shortPx / tanHalf;
  let level = 0;
  while (level < levels - 1 && tileSize * 2 ** level < need) level++;
  return level;
}

/** Camera-space view frustum: camera-to-world rotation (column-major) and half-angle tans. */
export interface Frustum {
  rot: ArrayLike<number>;
  tx: number;
  ty: number;
}

// Scratch space for clipping: up to 4 + 4 vertices, 3 numbers each, two buffers.
const bufA = new Float64Array(24);
const bufB = new Float64Array(24);

/**
 * True if the tile [a0, a1] × [b0, b1] of `face` is inside the view, even in part.
 * Clips the tile quad, in camera space, against the four planes of the view pyramid.
 */
export function quadVisible(
  fr: Frustum,
  face: number,
  a0: number,
  b0: number,
  a1: number,
  b1: number,
): boolean {
  const B = FACE_BASIS[face];
  const r = fr.rot;
  let src = bufA;
  let dst = bufB;
  let n = 4;
  for (let i = 0; i < 4; i++) {
    const a = i === 1 || i === 2 ? a1 : a0;
    const b = i >= 2 ? b1 : b0;
    const wx = B[0] + a * B[3] + b * B[6];
    const wy = B[1] + a * B[4] + b * B[7];
    const wz = B[2] + a * B[5] + b * B[8];
    // World to camera: the transpose of the camera-to-world rotation.
    src[i * 3] = r[0] * wx + r[1] * wy + r[2] * wz;
    src[i * 3 + 1] = r[3] * wx + r[4] * wy + r[5] * wz;
    src[i * 3 + 2] = r[6] * wx + r[7] * wy + r[8] * wz;
  }
  // Planes through the eye: kx·x + ky·y + kz·z ≥ 0 inside.
  for (let p = 0; p < 4 && n; p++) {
    const kx = p === 0 ? -1 : p === 1 ? 1 : 0;
    const ky = p === 2 ? -1 : p === 3 ? 1 : 0;
    const kz = -(p < 2 ? fr.tx : fr.ty);
    let m = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const di = kx * src[i * 3] + ky * src[i * 3 + 1] + kz * src[i * 3 + 2];
      const dj = kx * src[j * 3] + ky * src[j * 3 + 1] + kz * src[j * 3 + 2];
      if (di >= 0) {
        dst[m * 3] = src[i * 3];
        dst[m * 3 + 1] = src[i * 3 + 1];
        dst[m * 3 + 2] = src[i * 3 + 2];
        m++;
      }
      if (di >= 0 !== dj >= 0) {
        const t = di / (di - dj);
        for (let c = 0; c < 3; c++)
          dst[m * 3 + c] = src[i * 3 + c] + t * (src[j * 3 + c] - src[i * 3 + c]);
        m++;
      }
    }
    n = m;
    const s = src;
    src = dst;
    dst = s;
  }
  return n >= 3;
}

/**
 * Appends to `out` the keys of the tiles of `level` that the view needs, walking each face as
 * a quadtree from level 0. Returns `out`.
 */
export function visibleTiles(fr: Frustum, level: number, out: number[]): number[] {
  for (let face = 0; face < 6; face++) walk(fr, face, 0, 0, 0, level, out);
  return out;
}

function walk(
  fr: Frustum,
  face: number,
  l: number,
  x: number,
  y: number,
  level: number,
  out: number[],
): void {
  const n = 2 ** l;
  const a0 = (x / n) * 2 - 1;
  const b0 = (y / n) * 2 - 1;
  if (!quadVisible(fr, face, a0, b0, a0 + 2 / n, b0 + 2 / n)) return;
  if (l === level) {
    out.push(tileKey(l, face, x, y));
    return;
  }
  for (let k = 0; k < 4; k++) walk(fr, face, l + 1, x * 2 + (k & 1), y * 2 + (k >> 1), level, out);
}
