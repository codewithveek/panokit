import { dragTo, RAD, unproject, yawDelta } from '../view/view-math';
import { releaseVelocity, type Sample } from './inertia';
import type { Core, InputKind } from '../viewer/viewer-state';

interface Pt {
  x: number;
  y: number;
}

/**
 * Drag (mouse, touch, pen), pinch and tap through Pointer Events.
 * A drag keeps the grabbed point under the pointer at every zoom level.
 * `onTap` gets taps: a pointer that moved less than 6 px in less than 400 ms.
 */
export function pointerControls(C: Core, onTap: (x: number, y: number, t: number) => void): void {
  const c = C.canvas_;
  const pts = new Map<number, Pt>();
  const dir = [0, 0, 0];
  let rect: DOMRect;
  let samples: Sample[] = [];
  let acc = 0;
  let last = 0;
  let down = { x: 0, y: 0, t: 0, moved: false };
  let pinch: { d: number; tan: number } | null = null;
  let kind: InputKind | null = null;

  const xy = (e: PointerEvent): Pt => ({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  const grab = (p: Pt) => unproject(C.rot_, C.f_, C.w_, C.h_, p.x, p.y, dir);
  const mid = () => {
    const [a, b] = pts.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
  };
  function sample(t: number): void {
    acc += yawDelta(last, C.view_.yaw);
    last = C.view_.yaw;
    samples.push({ t, yaw: acc, pitch: C.view_.pitch });
    if (samples.length > 30) samples.shift();
  }
  function begin(k: InputKind): void {
    if (kind === k) return;
    if (kind) C.input_(kind, false);
    C.input_((kind = k), true);
  }
  function startDrag(t: number): void {
    grab(pts.values().next().value!);
    samples = [];
    acc = last = C.view_.yaw;
    sample(t);
  }

  C.listen_(c, 'pointerdown', (e: PointerEvent) => {
    if (C.busy_ || !C.lim_ || (e.pointerType === 'mouse' && e.button)) return;
    if (!pts.size) rect = c.getBoundingClientRect();
    try {
      c.setPointerCapture(e.pointerId);
    } catch {}
    const p = xy(e);
    pts.set(e.pointerId, p);
    C.vel_.yaw = C.vel_.pitch = 0;
    if (pts.size === 1) {
      down = { ...p, t: e.timeStamp, moved: false };
      begin('drag');
      startDrag(e.timeStamp);
    } else if (pts.size === 2) {
      const m = mid();
      pinch = { d: m.d, tan: Math.tan((C.view_.fov * RAD) / 2) };
      grab(m);
      down.moved = true;
      begin('pinch');
    }
  });

  C.listen_(c, 'pointermove', (e: PointerEvent) => {
    if (!pts.has(e.pointerId) || C.busy_) return;
    const p = xy(e);
    pts.set(e.pointerId, p);
    if (Math.hypot(p.x - down.x, p.y - down.y) > 6) down.moved = true;
    if (!down.moved) return;
    C.box_.classList.add('pk-drag');
    let at: Pt = p;
    if (pinch && pts.size > 1) {
      const m = mid();
      C.view_.fov = (2 * Math.atan((pinch.tan * pinch.d) / m.d)) / RAD;
      C.sync_();
      at = m;
    }
    dragTo(C.view_, dir, C.w_, C.h_, at.x, at.y);
    C.sync_();
    sample(e.timeStamp);
    C.request_();
  });

  function up(e: PointerEvent): void {
    if (!pts.delete(e.pointerId)) return;
    if (pts.size === 1) {
      // A pinch became a one-finger drag.
      pinch = null;
      begin('drag');
      startDrag(e.timeStamp);
      return;
    }
    if (pts.size) return;
    pinch = null;
    C.box_.classList.remove('pk-drag');
    if (!down.moved && e.timeStamp - down.t < 400) onTap(down.x, down.y, e.timeStamp);
    else if (kind === 'drag' && e.type === 'pointerup') {
      sample(e.timeStamp);
      const v = releaseVelocity(samples, e.timeStamp);
      C.vel_.yaw = v.yaw;
      C.vel_.pitch = v.pitch;
    }
    if (kind) C.input_(kind, false);
    kind = null;
    C.request_();
  }
  C.listen_(c, 'pointerup', up);
  C.listen_(c, 'pointercancel', up);
}
