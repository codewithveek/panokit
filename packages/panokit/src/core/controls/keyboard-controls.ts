import type { Core } from '../viewer/viewer-state';

// 0 left, 1 right, 2 up, 3 down, 4 zoom in, 5 zoom out
const KEYS: Record<string, number> = {
  ArrowLeft: 0,
  a: 0,
  ArrowRight: 1,
  d: 1,
  ArrowUp: 2,
  w: 2,
  ArrowDown: 3,
  s: 3,
  '+': 4,
  '=': 4,
  '-': 5,
  _: 5,
};

/**
 * Keyboard control while the viewer or a hotspot has focus: arrows or WASD look around,
 * + and - zoom, Home returns to the start view, Escape closes the card. Tab is never captured.
 * Returns a frame step that moves the view while keys are held.
 */
export function keyboardControls(C: Core): (dt: number) => boolean {
  const held = new Set<number>();
  const box = C.box_;
  const keyOf = (e: KeyboardEvent) => KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  function stop(k?: number): void {
    const had = held.size;
    if (k === undefined) held.clear();
    else held.delete(k);
    if (had && !held.size) C.input_('key', false);
  }

  C.listen_(box, 'keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (C.closeCard_()) e.preventDefault();
      return;
    }
    const t = e.target as HTMLElement;
    if (e.ctrlKey || e.metaKey || e.altKey || C.busy_ || !C.lim_) return;
    if (t !== box && !t.classList.contains('pk-h')) return;
    if (e.key === 'Home') {
      e.preventDefault();
      C.lookAt_(C.home_());
      return;
    }
    const k = keyOf(e);
    if (k === undefined) return;
    e.preventDefault();
    if (!held.size) C.input_('key', true);
    held.add(k);
    C.request_();
  });
  C.listen_(box, 'keyup', (e: KeyboardEvent) => {
    const k = keyOf(e);
    if (k !== undefined) stop(k);
  });
  C.listen_(box, 'focusout', () => stop());

  return (dt) => {
    if (!held.size) return false;
    const v = C.view_;
    const s = v.fov * 1.2 * dt;
    if (held.has(0)) v.yaw -= s;
    if (held.has(1)) v.yaw += s;
    if (held.has(2)) v.pitch += s;
    if (held.has(3)) v.pitch -= s;
    if (held.has(4)) v.fov *= Math.exp(-1.2 * dt);
    if (held.has(5)) v.fov *= Math.exp(1.2 * dt);
    return true;
  };
}
