/**
 * View maths. All public angles are degrees.
 *
 * World axes: +X right, +Y up, the camera looks along -Z at yaw 0, pitch 0.
 * Yaw grows to the right, a positive pitch looks up.
 * The direction for (yaw θ, pitch φ) is (cos φ sin θ, sin φ, -cos φ cos θ).
 *
 * The camera rotation is R = Ry(-θ) · Rx(φ). It maps camera space to world space.
 */

/** Degrees to radians. */
export const RAD = Math.PI / 180;

/** A column-major 3×3 matrix. */
export type Mat3 = Float32Array | Float64Array;

/** A 2- or 3-component vector. */
export type Vec = Float32Array | Float64Array | number[];

/** A view: yaw, pitch and the field of view across the shorter side, in degrees. */
export interface ViewState {
  yaw: number;
  pitch: number;
  fov: number;
}

/** Wraps a yaw into (-180, 180]. */
export function wrapYaw(yaw: number): number {
  const y = (((yaw + 180) % 360) + 360) % 360;
  return y === 0 ? 180 : y - 180;
}

/** The signed shortest yaw change from `a` to `b`, in (-180, 180]. */
export function yawDelta(a: number, b: number): number {
  return wrapYaw(b - a);
}

/** Writes the unit direction for a yaw and pitch into `out`. */
export function toDir(yaw: number, pitch: number, out: Vec): void {
  const t = yaw * RAD;
  const p = pitch * RAD;
  const c = Math.cos(p);
  out[0] = c * Math.sin(t);
  out[1] = Math.sin(p);
  out[2] = -c * Math.cos(t);
}

/** Yaw of a direction (need not be normalised). */
export function dirYaw(x: number, z: number): number {
  return Math.atan2(x, -z) / RAD;
}

/** Pitch of a direction (need not be normalised). */
export function dirPitch(x: number, y: number, z: number): number {
  return Math.atan2(y, Math.hypot(x, z)) / RAD;
}

/**
 * Writes the camera rotation R = Ry(-yaw) · Rx(pitch) into `out` as a column-major 3×3 matrix,
 * ready for `uniformMatrix3fv`.
 */
export function rotation(yaw: number, pitch: number, out: Mat3): void {
  const t = yaw * RAD;
  const p = pitch * RAD;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const cp = Math.cos(p);
  const sp = Math.sin(p);
  out[0] = c;
  out[1] = 0;
  out[2] = s;
  out[3] = -s * sp;
  out[4] = cp;
  out[5] = c * sp;
  out[6] = -s * cp;
  out[7] = -sp;
  out[8] = c * cp;
}

/** tan(fov / 2) scaled to each side of a `w` × `h` viewer. Writes [tanX, tanY] into `out`. */
export function halfTans(fov: number, w: number, h: number, out: Vec): void {
  const t = Math.tan((fov * RAD) / 2) / Math.min(w, h);
  out[0] = t * w;
  out[1] = t * h;
}

/** The focal length in pixels: the distance from the eye to the screen plane. */
export function focal(fov: number, w: number, h: number): number {
  return Math.min(w, h) / 2 / Math.tan((fov * RAD) / 2);
}

/** Horizontal and vertical half field of view in degrees for a `w` × `h` viewer. */
export function halfFovs(fov: number, w: number, h: number): [number, number] {
  const t = Math.tan((fov * RAD) / 2) / Math.min(w, h);
  return [Math.atan(t * w) / RAD, Math.atan(t * h) / RAD];
}

/**
 * Projects a world direction to screen pixels (origin top-left).
 * `rot` comes from {@link rotation}. Writes [x, y] into `out` and returns false if the
 * direction is behind the camera.
 */
export function project(rot: Mat3, f: number, w: number, h: number, d: Vec, out: Vec): boolean {
  // camera = Rᵀ · d
  const cx = rot[0] * d[0] + rot[1] * d[1] + rot[2] * d[2];
  const cy = rot[3] * d[0] + rot[4] * d[1] + rot[5] * d[2];
  const cz = rot[6] * d[0] + rot[7] * d[1] + rot[8] * d[2];
  if (cz > -1e-6) return false;
  out[0] = w / 2 - (f * cx) / cz;
  out[1] = h / 2 + (f * cy) / cz;
  return true;
}

/** Unprojects a screen point to a unit world direction, written into `out`. */
export function unproject(
  rot: Mat3,
  f: number,
  w: number,
  h: number,
  x: number,
  y: number,
  out: Vec,
): void {
  const cx = x - w / 2;
  const cy = h / 2 - y;
  const cz = -f;
  const n = Math.hypot(cx, cy, cz);
  out[0] = (rot[0] * cx + rot[3] * cy + rot[6] * cz) / n;
  out[1] = (rot[1] * cx + rot[4] * cy + rot[7] * cz) / n;
  out[2] = (rot[2] * cx + rot[5] * cy + rot[8] * cz) / n;
}

/**
 * Exact-ray drag: changes `view.yaw` and `view.pitch` so that the world direction `d`
 * appears under the screen point (x, y). `view.fov` is kept.
 */
export function dragTo(view: ViewState, d: Vec, w: number, h: number, x: number, y: number): void {
  const f = focal(view.fov, w, h);
  // camera-space ray of the screen point
  const cx = x - w / 2;
  const cy = h / 2 - y;
  const n = Math.hypot(cx, cy, f);
  const a = cy / n;
  const b = f / n; // = -cz
  // Solve a·cos φ + b·sin φ = d.y for the pitch φ.
  const r = Math.hypot(a, b);
  const k = Math.max(-1, Math.min(1, d[1] / r));
  const p = Math.atan2(b, a) - Math.acos(k);
  // After Rx(φ) the ray is (cx/n, ·, a·sin φ - b·cos φ). Its yaw plus the view yaw is d's yaw.
  const vz = a * Math.sin(p) - b * Math.cos(p);
  view.pitch = p / RAD;
  view.yaw = wrapYaw(dirYaw(d[0], d[2]) - dirYaw(cx / n, vz));
}
