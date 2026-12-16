import { reducedMotion } from '../dom/dom';
import type { AutorotateOptions } from '../tour/tour-types';
import type { Core } from '../viewer/viewer-state';

export interface Autorotate {
  /** Turns auto-rotate on or off with these settings. Stays off with reduced motion. */
  set(on: boolean, o?: AutorotateOptions | false): void;
  /** Called on user input: rotation pauses, then starts again after `resumeAfterMs`. */
  pause(): void;
  step(dt: number, now: number): boolean;
}

/** Turns the yaw slowly. Any input stops it; it starts again after a pause. */
export function autorotate(C: Core): Autorotate {
  let on = false;
  let speed = 3;
  let resume = 6000;
  let until = 0;
  let cancel: (() => void) | undefined;
  return {
    set(o, opts) {
      on = o && !reducedMotion();
      if (opts) {
        speed = opts.degPerSec ?? 3;
        resume = opts.resumeAfterMs ?? 6000;
      }
      until = 0;
      C.request_();
    },
    pause() {
      if (!on) return;
      until = performance.now() + resume;
      cancel?.();
      cancel = C.timer_(C.request_, resume + 16);
    },
    step(dt, now) {
      if (!on || C.gesture_ || C.busy_ || now < until || document.hidden) return false;
      C.view_.yaw += speed * dt;
      return true;
    },
  };
}
