import { dragTo, unproject } from '../view/view-math';
import type { Core } from '../viewer/viewer-state';

/** Pixels per wheel line, for `deltaMode` 1. */
const LINE = 16;

/**
 * Wheel and trackpad zoom: `fov *= exp(deltaY × 0.0015)`, towards the pointer.
 * In `smart` mode the wheel zooms only when the viewer has focus or is fullscreen (or with
 * Ctrl, which is also how trackpads report a pinch). Otherwise the page scrolls and `hint()`
 * tells the user how to zoom.
 */
export function wheelControls(C: Core, hint: () => void): void {
  const dir = [0, 0, 0];
  let end: (() => void) | null = null;
  C.listen_(
    C.box_,
    'wheel',
    (e: WheelEvent) => {
      const mode = C.opts_.wheel || 'smart';
      const tg = e.target as Element;
      // Only over the image and the hotspots: a card or a control may scroll.
      if (mode === 'off' || C.busy_ || !C.lim_ || (tg !== C.canvas_ && !tg.closest('.pk-hs')))
        return;
      if (mode === 'smart' && !e.ctrlKey && !C.box_.matches(':focus-within') && !C.isFullscreen_())
        return hint();
      e.preventDefault();
      if (end) end();
      else C.input_('wheel', true);
      end = C.timer_(() => {
        end = null;
        C.input_('wheel', false);
      }, 200);
      const r = C.box_.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      const dy = e.deltaY * (e.deltaMode === 1 ? LINE : e.deltaMode === 2 ? C.h_ : 1);
      unproject(C.rot_, C.f_, C.w_, C.h_, x, y, dir);
      C.view_.fov *= Math.exp(dy * 0.0015);
      C.sync_();
      dragTo(C.view_, dir, C.w_, C.h_, x, y);
      C.sync_();
      C.request_();
    },
    { passive: false },
  );
}
