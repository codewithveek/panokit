import { halfFovs, RAD, wrapYaw, type ViewState } from './view-math';

/** Resolved limits for one scene, in degrees. */
export interface ViewLimits {
  /** Allowed yaw range of the view centre. Only used when `haov` < 360. */
  yaw?: [number, number];
  pitch: [number, number];
  fov: [number, number];
  /** Horizontal angle of view of the image (360 for a full panorama). */
  haov: number;
  /** Vertical angle of view of the image (180 for a full panorama). */
  vaov: number;
  /** Pitch of the centre of the image. */
  vOffset: number;
  /** When true, a partial panorama may show its background around the image. */
  showBackground: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return lo > hi ? (lo + hi) / 2 : v < lo ? lo : v > hi ? hi : v;
}

/** The largest fov at which a `w` × `h` view fits inside an angle of view `aov` on side `side`. */
function fitFov(aov: number, side: number, short: number): number {
  return (2 * Math.atan((Math.tan((Math.min(aov, 179.9) * RAD) / 2) * short) / side)) / RAD;
}

/** Clamps `view` in place to the limits. `w` and `h` are the viewer size in CSS pixels. */
export function clampView(view: ViewState, lim: ViewLimits, w: number, h: number): void {
  const partial = !lim.showBackground;
  const short = Math.min(w, h);
  let fovMax = lim.fov[1];
  if (partial && lim.haov < 360) fovMax = Math.min(fovMax, fitFov(lim.haov, w, short));
  if (partial && lim.vaov < 180) fovMax = Math.min(fovMax, fitFov(lim.vaov, h, short));
  view.fov = clamp(view.fov, Math.min(lim.fov[0], fovMax), fovMax);

  const [hh, vh] = halfFovs(view.fov, w, h);
  let p0 = lim.pitch[0];
  let p1 = lim.pitch[1];
  if (partial && lim.vaov < 180) {
    p0 = Math.max(p0, lim.vOffset - lim.vaov / 2 + vh);
    p1 = Math.min(p1, lim.vOffset + lim.vaov / 2 - vh);
  }
  view.pitch = clamp(view.pitch, p0, p1);

  let yaw = wrapYaw(view.yaw);
  if (lim.yaw) yaw = clamp(yaw, lim.yaw[0], lim.yaw[1]);
  if (partial && lim.haov < 360) yaw = clamp(yaw, -lim.haov / 2 + hh, lim.haov / 2 - hh);
  view.yaw = yaw;
}
