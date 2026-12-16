import { describe, expect, it } from 'vitest';
import { releaseVelocity, stepInertia, STOP_SPEED } from '../src/core/controls/inertia';

function run(fps: number, v0: number, friction = 4): { yaw: number; t: number } {
  const v = { yaw: v0, pitch: v0 / 3 };
  const out = { yaw: 0, pitch: 0 };
  let yaw = 0;
  let t = 0;
  const dt = 1 / fps;
  while (stepInertia(v, friction, dt, out)) {
    yaw += out.yaw;
    t += dt;
  }
  return { yaw, t };
}

describe('inertia', () => {
  it('gives the same end yaw at 30, 60 and 120 fps (±0.1°)', () => {
    for (const v0 of [20, 120, 600]) {
      const a = run(30, v0).yaw;
      const b = run(60, v0).yaw;
      const c = run(120, v0).yaw;
      expect(Math.abs(a - b)).toBeLessThan(0.1);
      expect(Math.abs(b - c)).toBeLessThan(0.1);
      // and close to the analytic distance v0 / friction
      expect(Math.abs(c - v0 / 4)).toBeLessThan(0.2);
    }
  });

  it('stops faster with higher friction', () => {
    expect(run(60, 100, 12).t).toBeLessThan(run(60, 100, 4).t);
  });

  it('stops below 0.5°/s', () => {
    const v = { yaw: STOP_SPEED * 0.9, pitch: 0 };
    const out = { yaw: 1, pitch: 1 };
    expect(stepInertia(v, 4, 1 / 60, out)).toBe(false);
    expect(out).toEqual({ yaw: 0, pitch: 0 });
    expect(v).toEqual({ yaw: 0, pitch: 0 });
  });
});

describe('release velocity', () => {
  it('uses the last 100 ms of samples', () => {
    const samples = [
      { t: 0, yaw: 0, pitch: 0 },
      { t: 900, yaw: 100, pitch: 0 },
      { t: 950, yaw: 105, pitch: 2 },
      { t: 1000, yaw: 110, pitch: 4 },
    ];
    const v = releaseVelocity(samples, 1000);
    expect(v.yaw).toBeCloseTo(100, 9);
    expect(v.pitch).toBeCloseTo(40, 9);
  });

  it('is zero when the pointer rested before release', () => {
    expect(
      releaseVelocity(
        [
          { t: 0, yaw: 0, pitch: 0 },
          { t: 10, yaw: 5, pitch: 0 },
        ],
        500,
      ),
    ).toEqual({
      yaw: 0,
      pitch: 0,
    });
  });

  it('measures up to the last move when the release comes late', () => {
    const samples = [
      { t: 900, yaw: 0, pitch: 0 },
      { t: 950, yaw: 5, pitch: 0 },
      { t: 1000, yaw: 10, pitch: 0 },
    ];
    expect(releaseVelocity(samples, 1060).yaw).toBeCloseTo(100, 9);
  });

  it('is zero with no samples or a single sample', () => {
    expect(releaseVelocity([], 0)).toEqual({ yaw: 0, pitch: 0 });
    expect(releaseVelocity([{ t: 0, yaw: 1, pitch: 1 }], 0)).toEqual({ yaw: 0, pitch: 0 });
  });
});
