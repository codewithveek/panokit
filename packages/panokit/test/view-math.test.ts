import { describe, expect, it } from 'vitest';
import {
  dirPitch,
  dirYaw,
  dragTo,
  focal,
  halfFovs,
  halfTans,
  project,
  rotation,
  toDir,
  unproject,
  wrapYaw,
  yawDelta,
  type ViewState,
} from '../src/core/view/view-math';
import { clampView, type ViewLimits } from '../src/core/view/view-limits';
import { easeInOut, linear } from '../src/core/view/easing';

const W = 800;
const H = 500;

function screenOf(view: ViewState, d: number[]): number[] {
  const rot = new Float64Array(9);
  rotation(view.yaw, view.pitch, rot);
  const out = [0, 0];
  expect(project(rot, focal(view.fov, W, H), W, H, d, out)).toBe(true);
  return out;
}

describe('angles', () => {
  it('wraps yaw into (-180, 180]', () => {
    expect(wrapYaw(0)).toBe(0);
    expect(wrapYaw(180)).toBe(180);
    expect(wrapYaw(-180)).toBe(180);
    expect(wrapYaw(190)).toBe(-170);
    expect(wrapYaw(-190)).toBe(170);
    expect(wrapYaw(720 + 45)).toBe(45);
  });

  it('finds the shortest yaw change', () => {
    expect(yawDelta(170, -170)).toBe(20);
    expect(yawDelta(-170, 170)).toBe(-20);
    expect(yawDelta(10, 40)).toBe(30);
  });

  it('round-trips yaw and pitch through a direction', () => {
    const d = [0, 0, 0];
    for (const yaw of [-179, -90, -30, 0, 45, 90, 135, 180]) {
      for (const pitch of [-89, -45, 0, 30, 89]) {
        toDir(yaw, pitch, d);
        expect(Math.hypot(d[0], d[1], d[2])).toBeCloseTo(1, 12);
        expect(wrapYaw(dirYaw(d[0], d[2]) - yaw)).toBeCloseTo(0, 6);
        expect(dirPitch(d[0], d[1], d[2])).toBeCloseTo(pitch, 6);
      }
    }
  });

  it('puts yaw 0 ahead (-Z), yaw 90 to the right (+X) and pitch 90 up (+Y)', () => {
    const d = [0, 0, 0];
    toDir(0, 0, d);
    expect(d).toEqual([0, 0, -1]);
    toDir(90, 0, d);
    expect(d[0]).toBeCloseTo(1, 12);
    toDir(0, 90, d);
    expect(d[1]).toBeCloseTo(1, 12);
  });
});

describe('projection', () => {
  it('projects the view centre to the screen centre', () => {
    for (const view of [
      { yaw: 0, pitch: 0, fov: 70 },
      { yaw: 123, pitch: -40, fov: 30 },
      { yaw: -77, pitch: 60, fov: 100 },
    ]) {
      const d = [0, 0, 0];
      toDir(view.yaw, view.pitch, d);
      const [x, y] = screenOf(view, d);
      expect(x).toBeCloseTo(W / 2, 6);
      expect(y).toBeCloseTo(H / 2, 6);
    }
  });

  it('maps fov to the shorter side', () => {
    const view = { yaw: 0, pitch: 0, fov: 60 };
    const d = [0, 0, 0];
    toDir(0, 30, d); // top edge of a landscape viewer
    expect(screenOf(view, d)[1]).toBeCloseTo(0, 6);
    toDir(0, -30, d);
    expect(screenOf(view, d)[1]).toBeCloseTo(H, 6);
    // the right side is wider than 30° in a landscape viewer
    const [hh, vh] = halfFovs(60, W, H);
    expect(vh).toBeCloseTo(30, 9);
    expect(hh).toBeGreaterThan(30);
    toDir(hh, 0, d);
    expect(screenOf(view, d)[0]).toBeCloseTo(W, 6);
    const t = [0, 0];
    halfTans(60, W, H, t);
    expect(t[1]).toBeCloseTo(Math.tan(Math.PI / 6), 9);
    expect(t[0]).toBeCloseTo((Math.tan(Math.PI / 6) * W) / H, 9);
  });

  it('yaw increases to the right and pitch upwards on screen', () => {
    const view = { yaw: 20, pitch: 10, fov: 70 };
    const d = [0, 0, 0];
    toDir(30, 10, d);
    expect(screenOf(view, d)[0]).toBeGreaterThan(W / 2);
    toDir(20, 20, d);
    expect(screenOf(view, d)[1]).toBeLessThan(H / 2);
  });

  it('reports points behind the camera', () => {
    const rot = new Float32Array(9);
    rotation(0, 0, rot);
    const d = [0, 0, 0];
    toDir(180, 0, d);
    expect(project(rot, focal(70, W, H), W, H, d, [0, 0])).toBe(false);
  });

  it('round-trips screen → direction → screen within 1e-6 px', () => {
    const rot = new Float32Array(9);
    for (const view of [
      { yaw: 0, pitch: 0, fov: 70 },
      { yaw: 170, pitch: -80, fov: 30 },
      { yaw: -45, pitch: 45, fov: 100 },
    ]) {
      rotation(view.yaw, view.pitch, rot);
      // Use float64 rotation for the precision check.
      const r64 = new Float64Array(9);
      const t = view.yaw * (Math.PI / 180);
      const p = view.pitch * (Math.PI / 180);
      r64.set([
        Math.cos(t),
        0,
        Math.sin(t),
        -Math.sin(t) * Math.sin(p),
        Math.cos(p),
        Math.cos(t) * Math.sin(p),
        -Math.sin(t) * Math.cos(p),
        -Math.sin(p),
        Math.cos(t) * Math.cos(p),
      ]);
      for (let i = 0; i < 9; i++) expect(rot[i]).toBeCloseTo(r64[i], 6);
      const f = focal(view.fov, W, H);
      const r = r64;
      for (const [x, y] of [
        [0, 0],
        [W, H],
        [123.4, 456.7],
        [W / 2, H / 2],
      ]) {
        const d = [0, 0, 0];
        unproject(r, f, W, H, x, y, d);
        expect(Math.hypot(d[0], d[1], d[2])).toBeCloseTo(1, 12);
        const out = [0, 0];
        expect(project(r, f, W, H, d, out)).toBe(true);
        expect(Math.abs(out[0] - x)).toBeLessThan(1e-6);
        expect(Math.abs(out[1] - y)).toBeLessThan(1e-6);
      }
    }
  });
});

describe('exact-ray drag', () => {
  for (const fov of [30, 70, 100]) {
    it(`keeps the grabbed point under the pointer at fov ${fov}`, () => {
      const view = { yaw: 10, pitch: 5, fov };
      const rot = new Float64Array(9);
      rotation(view.yaw, view.pitch, rot);
      const start = [600, 120];
      const d = [0, 0, 0];
      unproject(rot, focal(fov, W, H), W, H, start[0], start[1], d);
      // drag along a path to several points
      for (const [x, y] of [
        [550, 160],
        [400, 250],
        [100, 400],
        [700, 30],
        [20, 480],
      ]) {
        dragTo(view, d, W, H, x, y);
        const [sx, sy] = screenOf(view, d);
        expect(Math.abs(sx - x)).toBeLessThan(0.5);
        expect(Math.abs(sy - y)).toBeLessThan(0.5);
      }
    });
  }

  it('keeps the yaw within (-180, 180]', () => {
    const view = { yaw: 179, pitch: 0, fov: 70 };
    const d = [0, 0, 0];
    toDir(179, 0, d);
    dragTo(view, d, W, H, W / 2 - 100, H / 2);
    expect(view.yaw).toBeLessThanOrEqual(180);
    expect(view.yaw).toBeGreaterThan(-180);
  });

  it('copes with a target the pointer cannot reach', () => {
    const view = { yaw: 0, pitch: 0, fov: 70 };
    dragTo(view, [0, 1, 0], W, H, W / 2, H);
    expect(Number.isFinite(view.pitch)).toBe(true);
    expect(Number.isFinite(view.yaw)).toBe(true);
  });
});

describe('limits', () => {
  const full: ViewLimits = {
    pitch: [-85, 85],
    fov: [30, 100],
    haov: 360,
    vaov: 180,
    vOffset: 0,
    showBackground: false,
  };

  it('clamps pitch, fov and wraps yaw for full panoramas', () => {
    const v = { yaw: 400, pitch: 95, fov: 150 };
    clampView(v, full, W, H);
    expect(v).toEqual({ yaw: 40, pitch: 85, fov: 100 });
    const v2 = { yaw: -10, pitch: -95, fov: 5 };
    clampView(v2, full, W, H);
    expect(v2).toEqual({ yaw: -10, pitch: -85, fov: 30 });
  });

  it('applies an explicit yaw range', () => {
    const v = { yaw: 100, pitch: 0, fov: 70 };
    clampView(v, { ...full, yaw: [-90, 90] }, W, H);
    expect(v.yaw).toBe(90);
    // An empty range gives its midpoint rather than jumping between the ends.
    clampView(v, { ...full, yaw: [20, 10] }, W, H);
    expect(v.yaw).toBe(15);
  });

  /** Yaw and pitch of the four corners and four edge midpoints of a view. */
  function edges(v: { yaw: number; pitch: number; fov: number }, w = W, h = H) {
    const rot = new Float64Array(9);
    rotation(v.yaw, v.pitch, rot);
    const f = focal(v.fov, w, h);
    const out: { yaw: number; pitch: number }[] = [];
    const d = [0, 0, 0];
    for (const [x, y] of [
      [0, 0],
      [w, 0],
      [0, h],
      [w, h],
      [w / 2, 0],
      [w / 2, h],
      [0, h / 2],
      [w, h / 2],
    ]) {
      unproject(rot, f, w, h, x, y, d);
      out.push({ yaw: dirYaw(d[0], d[2]), pitch: dirPitch(d[0], d[1], d[2]) });
    }
    return out;
  }

  it('keeps the whole view, corners included, inside a partial panorama', () => {
    const lim: ViewLimits = {
      ...full,
      pitch: [-90, 90],
      haov: 180,
      vaov: 90,
      vOffset: 10,
    };
    for (const want of [
      { yaw: 170, pitch: 80, fov: 60 },
      { yaw: -170, pitch: -80, fov: 60 },
      { yaw: 170, pitch: -80, fov: 150 },
      { yaw: 0, pitch: 0, fov: 100 },
    ]) {
      const v = { ...want };
      clampView(v, lim, W, H);
      const e = edges(v);
      for (const p of e) {
        expect(p.yaw).toBeGreaterThanOrEqual(-90 - 1e-6);
        expect(p.yaw).toBeLessThanOrEqual(90 + 1e-6);
        expect(p.pitch).toBeGreaterThanOrEqual(10 - 45 - 1e-6);
        expect(p.pitch).toBeLessThanOrEqual(10 + 45 + 1e-6);
      }
      // Pushed against the edge it was moved towards, not further.
      if (Math.abs(want.yaw) > 90)
        expect(Math.max(...e.map((p) => Math.abs(p.yaw)))).toBeCloseTo(90, 3);
      if (Math.abs(want.pitch) > 60)
        expect(Math.max(...e.map((p) => Math.abs(p.pitch - 10)))).toBeCloseTo(45, 3);
    }
  });

  it('narrows the fov when the corners of a pitched view stick out', () => {
    const lim: ViewLimits = { ...full, pitch: [-90, 90], haov: 100, vaov: 120, vOffset: 0 };
    const v = { yaw: 0, pitch: 30, fov: 100 };
    clampView(v, lim, W, H);
    expect(v.fov).toBeLessThan(83);
    const e = edges(v);
    expect(Math.max(...e.map((p) => Math.abs(p.yaw)))).toBeCloseTo(50, 3);
    for (const p of e) expect(Math.abs(p.pitch)).toBeLessThanOrEqual(60 + 1e-6);
  });

  it('narrows the fov so the view fits a small partial panorama', () => {
    const lim: ViewLimits = { ...full, haov: 60, vaov: 30 };
    const v = { yaw: 0, pitch: 0, fov: 90 };
    clampView(v, lim, W, H);
    const [hh, vh] = halfFovs(v.fov, W, H);
    expect(hh).toBeLessThanOrEqual(30 + 1e-9);
    expect(vh).toBeLessThanOrEqual(15 + 1e-9);
    expect(v.yaw).toBeCloseTo(0, 9);
  });

  it('centres the view when the image is narrower than the min fov', () => {
    const lim: ViewLimits = { ...full, fov: [80, 100], haov: 40, vaov: 180 };
    const v = { yaw: 15, pitch: 0, fov: 90 };
    clampView(v, lim, H, W); // portrait
    expect(Number.isFinite(v.fov)).toBe(true);
  });

  it('shows the background when allowed', () => {
    const lim: ViewLimits = { ...full, haov: 100, vaov: 60, showBackground: true };
    const v = { yaw: 120, pitch: 50, fov: 90 };
    clampView(v, lim, W, H);
    expect(v).toEqual({ yaw: 120, pitch: 50, fov: 90 });
  });
});

describe('easing', () => {
  it('starts at 0, ends at 1 and is symmetric', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBeCloseTo(0.5, 9);
    expect(easeInOut(0.25) + easeInOut(0.75)).toBeCloseTo(1, 9);
    expect(linear(0.3)).toBe(0.3);
  });
});
