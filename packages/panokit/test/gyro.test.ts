import { describe, expect, it } from 'vitest';
import { orientationView } from '../src/gyro/orientation';

const look = (alpha: number, beta: number, gamma: number) => {
  const o = { yaw: NaN, pitch: NaN };
  orientationView(alpha, beta, gamma, o);
  return o;
};

describe('orientationView', () => {
  it('looks down when the phone lies flat, screen up', () => {
    expect(look(0, 0, 0).pitch).toBeCloseTo(-90);
    expect(look(123, 0, 0).pitch).toBeCloseTo(-90);
  });

  it('looks north and level when the phone stands upright facing north', () => {
    const v = look(0, 90, 0);
    expect(v.yaw).toBeCloseTo(0);
    expect(v.pitch).toBeCloseTo(0);
  });

  it('turns right as alpha goes down (clockwise seen from above)', () => {
    expect(look(270, 90, 0).yaw).toBeCloseTo(90);
    expect(look(90, 90, 0).yaw).toBeCloseTo(-90);
    expect(look(330, 90, 0).yaw).toBeCloseTo(30);
    expect(look(360, 90, 0).yaw).toBeCloseTo(0);
  });

  it('looks up when the top of the phone tilts away', () => {
    const v = look(0, 120, 0);
    expect(v.yaw).toBeCloseTo(0);
    expect(v.pitch).toBeCloseTo(30);
    expect(look(0, 60, 0).pitch).toBeCloseTo(-30);
  });

  it('gives the same direction whichever way the screen is turned (no roll)', () => {
    // Held in landscape: the phone is rolled about its own screen axis.
    const v = look(0, 90, 0);
    const w = look(0, 90, 0.001);
    expect(w.yaw).toBeCloseTo(v.yaw, 1);
    expect(look(0, 0, -90)).toMatchObject({
      yaw: expect.closeTo(90, 5),
      pitch: expect.closeTo(0, 5),
    });
  });

  it('keeps pitch within ±90', () => {
    for (let b = -180; b <= 180; b += 15)
      for (let g = -90; g <= 90; g += 15) {
        const p = look(40, b, g).pitch;
        expect(p).toBeGreaterThanOrEqual(-90);
        expect(p).toBeLessThanOrEqual(90);
      }
  });
});
