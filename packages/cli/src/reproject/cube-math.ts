/**
 * Cube and equirect conventions, shared with the viewer (see packages/panokit/src/multires).
 *
 * World axes: +X right, +Y up, yaw 0 looks along -Z. Yaw grows to the right, pitch up.
 * Faces are seen from inside the cube. For face coordinates s (left→right) and t (top→bottom)
 * in [0, 1], with a = 2s − 1 and b = 2t − 1, the unnormalised direction is:
 *
 *   f (front, -Z): ( a, -b, -1)     b (back, +Z):  (-a, -b,  1)
 *   r (right, +X): ( 1, -b,  a)     l (left, -X):  (-1, -b, -a)
 *   u (up, +Y):    ( a,  1, -b)     d (down, -Y):  ( a, -1,  b)
 *
 * So the up face has the front face along its bottom edge and the down face has it along
 * its top edge, as in most cube-map tools.
 */

export const FACES = ['f', 'r', 'b', 'l', 'u', 'd'] as const;
export type Face = (typeof FACES)[number];

/** Long names of the faces, as used by cube sources in tour.json. */
export const FACE_NAMES: Record<Face, 'front' | 'right' | 'back' | 'left' | 'up' | 'down'> = {
  f: 'front',
  r: 'right',
  b: 'back',
  l: 'left',
  u: 'up',
  d: 'down',
};

/** Writes the (unnormalised) direction of face coordinates (a, b) ∈ [-1, 1]² into `out`. */
export function faceDir(face: Face, a: number, b: number, out: number[] | Float64Array): void {
  switch (face) {
    case 'f':
      out[0] = a;
      out[1] = -b;
      out[2] = -1;
      break;
    case 'b':
      out[0] = -a;
      out[1] = -b;
      out[2] = 1;
      break;
    case 'r':
      out[0] = 1;
      out[1] = -b;
      out[2] = a;
      break;
    case 'l':
      out[0] = -1;
      out[1] = -b;
      out[2] = -a;
      break;
    case 'u':
      out[0] = a;
      out[1] = 1;
      out[2] = -b;
      break;
    case 'd':
      out[0] = a;
      out[1] = -1;
      out[2] = b;
      break;
  }
}

/** The face a direction hits and its face coordinates (a, b) ∈ [-1, 1]². */
export function dirFace(x: number, y: number, z: number): { face: Face; a: number; b: number } {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const az = Math.abs(z);
  if (az >= ax && az >= ay)
    return z < 0 ? { face: 'f', a: x / az, b: -y / az } : { face: 'b', a: -x / az, b: -y / az };
  if (ax >= ay)
    return x > 0 ? { face: 'r', a: z / ax, b: -y / ax } : { face: 'l', a: -z / ax, b: -y / ax };
  return y > 0 ? { face: 'u', a: x / ay, b: -z / ay } : { face: 'd', a: x / ay, b: z / ay };
}

/** Yaw and pitch (degrees) of a direction. */
export function dirAngles(x: number, y: number, z: number): { yaw: number; pitch: number } {
  return {
    yaw: (Math.atan2(x, -z) * 180) / Math.PI,
    pitch: (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI,
  };
}

/** Unit direction of a yaw and pitch (degrees). */
export function anglesDir(yaw: number, pitch: number, out: number[] | Float64Array): void {
  const t = (yaw * Math.PI) / 180;
  const p = (pitch * Math.PI) / 180;
  out[0] = Math.cos(p) * Math.sin(t);
  out[1] = Math.sin(p);
  out[2] = -Math.cos(p) * Math.cos(t);
}
