/** Speed below which inertia stops, in degrees per second. */
export const STOP_SPEED = 0.5;

/** Velocity in degrees per second. */
export interface Velocity {
  yaw: number;
  pitch: number;
}

/**
 * Advances inertia by `dt` seconds with time-based friction `v *= exp(-friction × dt)`.
 * Integrates the motion exactly, so the result does not depend on the frame rate.
 * Writes the yaw and pitch change into `out` and returns false once the motion has stopped.
 */
export function stepInertia(v: Velocity, friction: number, dt: number, out: Velocity): boolean {
  if (Math.hypot(v.yaw, v.pitch) < STOP_SPEED) {
    v.yaw = v.pitch = out.yaw = out.pitch = 0;
    return false;
  }
  const decay = Math.exp(-friction * dt);
  const k = (1 - decay) / friction;
  out.yaw = v.yaw * k;
  out.pitch = v.pitch * k;
  v.yaw *= decay;
  v.pitch *= decay;
  return true;
}

/** A pointer sample: time in ms and view angles in degrees (yaw unwrapped). */
export interface Sample {
  t: number;
  yaw: number;
  pitch: number;
}

/**
 * Release velocity from the moves of the last `windowMs` (default 100 ms) before the last move.
 * Zero when the pointer rested for longer than `windowMs` before it was released at `now`.
 * The window ends at the last move, not at `now`, so a release that a busy main thread
 * delivers late still flings.
 */
export function releaseVelocity(samples: Sample[], now: number, windowMs = 100): Velocity {
  const last = samples[samples.length - 1];
  if (!last || now - last.t > windowMs) return { yaw: 0, pitch: 0 };
  let first = last;
  for (let i = samples.length - 1; i >= 0 && last.t - samples[i].t <= windowMs; i--)
    first = samples[i];
  const dt = (last.t - first.t) / 1000;
  if (dt <= 0) return { yaw: 0, pitch: 0 };
  return { yaw: (last.yaw - first.yaw) / dt, pitch: (last.pitch - first.pitch) / dt };
}
