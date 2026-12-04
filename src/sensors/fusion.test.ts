import { describe, expect, it } from 'vitest';
import { signedAngleDifference } from '../geo/angles';
import { HeadingFusion, OneEuroFilter, PoseSmoother } from './fusion';

/** Deterministic noise in [-1, 1]. */
function noise(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s / 2147483647) * 2 - 1;
  };
}

const rms = (values: number[]) => Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / values.length);

describe('Kurs aus Gyroskop und Kompass', () => {
  it('folgt Drehungen sofort und lässt das Kompassrauschen weg', () => {
    const fusion = new HeadingFusion();
    const random = noise(7);
    const errors: number[] = [];
    const jitter: number[] = [];
    let previous: number | null = null;
    // 20 s at 60 Hz: still, then a quick 90° turn, then still again. The gyroscope frame is off by 57°.
    for (let i = 0; i < 1200; i += 1) {
      const t = i * 16.7;
      const truth = 120 + (t > 10_000 ? Math.min(90, ((t - 10_000) / 500) * 90) : 0);
      const fused = fusion.relative(truth - 57, t);
      fusion.absolute(truth + 3 * random(), t + 2);
      if (fused === null || t < 6_000) continue;
      errors.push(signedAngleDifference(fused, truth));
      if (previous !== null && (t < 10_000 || t > 10_600)) jitter.push(signedAngleDifference(fused, previous));
      previous = fused;
    }
    expect(rms(errors)).toBeLessThan(0.6); // compass noise ±3° (rms ≈ 1.7°)
    expect(Math.max(...errors.map(Math.abs))).toBeLessThan(1.5); // also during the 180°/s turn
    expect(Math.max(...jitter.map(Math.abs))).toBeLessThan(0.08); // per frame while held still
  });

  it('ignoriert kurze Ausreißer, folgt aber einem dauerhaft neuen Kompasswert', () => {
    const fusion = new HeadingFusion();
    for (let t = 0; t < 3_000; t += 20) {
      fusion.relative(10, t);
      fusion.absolute(t === 2_000 ? 70 : 50, t); // single spike of +20°
    }
    expect(fusion.relative(10, 3_000)).toBeCloseTo(50, 0);
    // Compass recalibrated: +25° from now on
    for (let t = 3_000; t < 4_000; t += 20) {
      fusion.relative(10, t);
      fusion.absolute(75, t);
    }
    expect(fusion.relative(10, 4_000)).toBeCloseTo(75, 0);
  });

  it('wartet auf den Kompass, bevor es einen Kurs nennt', () => {
    const fusion = new HeadingFusion();
    expect(fusion.relative(10, 0)).toBeNull();
    fusion.absolute(100, 400); // too far from the last relative sample
    expect(fusion.ready).toBe(false);
    fusion.relative(12, 410);
    fusion.absolute(100, 415);
    expect(fusion.relative(12, 420)).toBeCloseTo(100, 6);
  });
});

describe('One-Euro-Glättung', () => {
  it('beruhigt Rauschen in Ruhe und läuft bei Bewegung kaum hinterher', () => {
    const filter = new OneEuroFilter(0.3, 0.05, 0.7, 360); // compass-only settings of PoseSmoother
    const random = noise(3);
    const still: number[] = [];
    for (let i = 0; i < 300; i += 1) {
      const value = filter.filter(359 + 2 * random(), i * 16.7); // wraps around north
      if (i > 60) still.push(signedAngleDifference(value, 359));
    }
    expect(rms(still)).toBeLessThan(0.3); // input rms ≈ 1.15°
    let lag = 0;
    for (let i = 0; i < 60; i += 1) {
      const truth = 359 + i * 0.5; // 30°/s
      lag = signedAngleDifference(truth, filter.filter(truth, (300 + i) * 16.7));
    }
    expect(Math.abs(lag)).toBeLessThan(1.2);
  });

  it('PoseSmoother glättet mit Gyroskop schwächer als nur mit Kompass', () => {
    const run = (gyro: boolean) => {
      const smoother = new PoseSmoother();
      let pose = { heading: 0, pitch: 0, roll: 0 };
      for (let i = 0; i <= 30; i += 1) pose = smoother.smooth({ heading: i < 10 ? 0 : 10, pitch: 0, roll: 0 }, gyro, i * 16.7);
      return pose.heading;
    };
    expect(run(true)).toBeGreaterThan(run(false));
    expect(run(true)).toBeGreaterThan(9);
  });
});
