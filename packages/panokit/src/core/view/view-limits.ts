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

/**
 * Clamps `view` in place to the limits. `w` and `h` are the viewer size in CSS pixels.
 * Around a partial panorama the whole view stays on the image, corners included.
 */
export function clampView(view: ViewState, lim: ViewLimits, w: number, h: number): void {
  const partial = !lim.showBackground;
  const short = Math.min(w, h);
  let fovMax = lim.fov[1];
  if (partial && lim.haov < 360) fovMax = Math.min(fovMax, fitFov(lim.haov, w, short));
  if (partial && lim.vaov < 180) fovMax = Math.min(fovMax, fitFov(lim.vaov, h, short));
  const want = view.pitch;

  /** Sets fov and pitch, and returns how far the view reaches in yaw from its centre. */
  const reach = (fov: number): number => {
    const [hh, vh] = halfFovs(fov, w, h);
    let p0 = lim.pitch[0];
    let p1 = lim.pitch[1];
    if (partial && lim.vaov < 180) {
      p0 = Math.max(p0, lim.vOffset - lim.vaov / 2 + vh);
      p1 = Math.min(p1, lim.vOffset + lim.vaov / 2 - vh);
    }
    view.fov = fov;
    view.pitch = clamp(want, p0, p1);
    // A pitched view is widest at its top (or bottom) corners.
    const p = Math.abs(view.pitch) * RAD;
    return Math.atan2(Math.tan(hh * RAD), Math.cos(p) - Math.tan(vh * RAD) * Math.sin(p)) / RAD;
  };

  let ext = reach(clamp(view.fov, Math.min(lim.fov[0], fovMax), fovMax));
  const half = lim.haov / 2;
  const sides = partial && lim.haov < 360;
  if (sides && ext > half) {
    // Too wide at this pitch: find the widest fov that fits.
    let lo = 0;
    let hi = view.fov;
    for (let i = 0; i < 24; i++) {
      const m = (lo + hi) / 2;
      if (reach(m) > half) hi = m;
      else lo = m;
    }
    ext = reach(lo);
  }

  let yaw = wrapYaw(view.yaw);
  if (lim.yaw) yaw = clamp(yaw, lim.yaw[0], lim.yaw[1]);
  if (sides) yaw = clamp(yaw, -half + ext, half - ext);
  view.yaw = yaw;
}
