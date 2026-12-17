const D2R = Math.PI / 180;

/**
 * Where the back of the phone points, as yaw and pitch in degrees, from the W3C device
 * orientation angles. The view has no roll, so the screen's orientation does not change the
 * direction, only which way is up.
 */
export function orientationView(
  alpha: number,
  beta: number,
  gamma: number,
  out: { yaw: number; pitch: number },
): void {
  const a = alpha * D2R;
  const b = beta * D2R;
  const g = gamma * D2R;
  // Minus the device's z axis in the earth frame (x east, y north, z up).
  const e = -(Math.sin(g) * Math.cos(a) + Math.sin(b) * Math.cos(g) * Math.sin(a));
  const n = -(Math.sin(g) * Math.sin(a) - Math.sin(b) * Math.cos(g) * Math.cos(a));
  const u = -(Math.cos(b) * Math.cos(g));
  // Turning the phone to the right (clockwise seen from above) lowers alpha.
  out.yaw = Math.atan2(e, n) / D2R;
  out.pitch = Math.asin(Math.max(-1, Math.min(1, u))) / D2R;
}
