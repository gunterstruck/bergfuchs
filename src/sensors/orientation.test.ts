import { describe, expect, it } from 'vitest';
import { alphaFromCompassHeading, iosAbsoluteAlpha, mapHeadingFromDeviceOrientation, poseFromDeviceOrientation } from './devicePose';
import { readingFromRaw, type RawOrientation } from './orientation';

const upright: RawOrientation = {
  alpha: 0, beta: 90, gamma: 0, absolute: false, absoluteEvent: false,
  compassHeading: null, compassAccuracy: null, screenAngle: 0,
};

describe('Orientierungsquellen', () => {
  it('iOS-Kompass plus Missweisung', () => {
    const reading = readingFromRaw({ ...upright, alpha: 77, compassHeading: 200, compassAccuracy: 10 }, 4.4);
    expect(reading.source).toBe('ios-compass');
    expect(reading.heading).toBeCloseTo(204.4, 6);
    expect(reading.needsCalibration).toBe(false);
  });

  it('iOS-Kalibrierhinweis ab ±15°', () => {
    expect(readingFromRaw({ ...upright, compassHeading: 10, compassAccuracy: 25 }, 0).needsCalibration).toBe(true);
    expect(readingFromRaw({ ...upright, compassHeading: 10, compassAccuracy: -1 }, 0).needsCalibration).toBe(true);
  });

  it('Android absolut wird akzeptiert', () => {
    const reading = readingFromRaw({ ...upright, alpha: 90, absoluteEvent: true }, 3);
    expect(reading.source).toBe('absolute-orientation');
    expect(reading.heading).toBeCloseTo(273, 6);
  });

  it('relatives Alpha liefert kein Heading, aber Pitch', () => {
    const reading = readingFromRaw({ ...upright, alpha: 90, beta: 95 }, 3);
    expect(reading.source).toBe('relative-orientation');
    expect(reading.heading).toBeNull();
    expect(reading.pitch).toBeCloseTo(5, 6);
  });
});

// ---- iOS: webkitCompassHeading in every way the phone is held ----

const RAD = Math.PI / 180;
type Matrix = number[][];
const multiply = (a: Matrix, b: Matrix): Matrix => a.map((row) => b[0].map((_, j) => row.reduce((sum, value, k) => sum + value * b[k][j], 0)));
const rotZ = (d: number): Matrix => { const c = Math.cos(d * RAD), s = Math.sin(d * RAD); return [[c, -s, 0], [s, c, 0], [0, 0, 1]]; };
const rotX = (d: number): Matrix => { const c = Math.cos(d * RAD), s = Math.sin(d * RAD); return [[1, 0, 0], [0, c, -s], [0, s, c]]; };
const azimuth = (v: number[]) => ((Math.atan2(v[0], v[1]) / RAD) + 360) % 360;
const angleDiff = (a: number, b: number) => ((a - b + 540) % 360) - 180;

/** Euler angles exactly as WebKit derives them (WebCoreMotionManager.mm), from device → East-North-Up. */
function webkitAngles(m: Matrix) {
  const R = m.flat();
  let z: number, x: number, y: number;
  if (R[8] > 0) { z = Math.atan2(-R[1], R[4]); x = Math.asin(R[7]); y = Math.atan2(-R[6], R[8]); }
  else { z = Math.atan2(R[1], -R[4]); x = -Math.asin(R[7]); x += x >= 0 ? -Math.PI : Math.PI; y = Math.atan2(R[6], -R[8]); }
  return { alpha: (z > 0 ? z : 2 * Math.PI + z) / RAD, beta: x / RAD, gamma: y / RAD };
}

/**
 * Phone held like a camera: lens towards azimuth A, elevation E, screen rotated by `screen`.
 * compassHeading follows Core Location's default reference, the top of the device in portrait:
 * the top edge where it is roughly horizontal, the camera direction while it points up.
 */
function iosSample(screen: number, A: number, E: number) {
  const turn = { 0: 0, 90: 90, 270: -90 }[screen as 0 | 90 | 270];
  const R = multiply(multiply(rotZ(360 - A), rotX(90 + E)), rotZ(turn));
  const { alpha, beta, gamma } = webkitAngles(R);
  const top = [R[0][1], R[1][1], R[2][1]];
  const compassHeading = Math.hypot(top[0], top[1]) >= 0.7 ? azimuth(top) : A;
  // Relative alpha: WebKit's reference frame has an arbitrary zero, here 123° beside north.
  const raw: RawOrientation = { alpha: (alpha + 123) % 360, beta, gamma, absolute: false, absoluteEvent: false, compassHeading, compassAccuracy: 5, screenAngle: screen };
  return { raw, trueAlpha: alpha };
}

describe('iOS-Kompass in jeder Haltung', () => {
  it('Simulation trifft die echten Euler-Winkel', () => {
    for (const screen of [0, 90, 270]) {
      for (const E of [-20, 0, 20]) {
        const { raw, trueAlpha } = iosSample(screen, 37, E);
        const pose = poseFromDeviceOrientation(trueAlpha, raw.beta!, raw.gamma!, screen);
        expect(angleDiff(pose.heading, 37)).toBeCloseTo(0, 6);
        expect(pose.pitch).toBeCloseTo(E, 6);
        expect(pose.roll).toBeCloseTo(0, 6);
      }
    }
  });

  it('Hoch- und Querformat, Kamera über und unter dem Horizont: Richtung auf 0,5° genau', () => {
    for (const screen of [0, 90, 270]) {
      for (const A of [0, 37, 200, 333]) {
        for (const E of [-30, -10, -2, 0, 2, 10, 30]) {
          const { raw } = iosSample(screen, A, E);
          // With the offset the fusion already holds, every sample is usable.
          const reading = readingFromRaw(raw, 0, 0, 123);
          expect(reading.source).toBe('ios-compass');
          expect(Math.abs(angleDiff(reading.heading!, A)), `screen ${screen} A ${A} E ${E}`).toBeLessThan(0.5);
          // Without it, only ambiguous samples (portrait, 17–45° away from upright) are skipped.
          const first = readingFromRaw(raw, 0);
          if (first.heading !== null) expect(Math.abs(angleDiff(first.heading, A))).toBeLessThan(0.5);
          else expect(screen === 0 && Math.abs(E) > 17).toBe(true);
        }
      }
    }
  });

  it('Regression: Querformat, leicht nach oben – die alte Formel lag 180° daneben', () => {
    const { raw } = iosSample(90, 37, 10);
    const old = poseFromDeviceOrientation(alphaFromCompassHeading(raw.compassHeading!), raw.beta!, raw.gamma!, 90);
    expect(Math.abs(angleDiff(old.heading, 37))).toBeGreaterThan(170);
    expect(readingFromRaw(raw, 0).heading).toBeCloseTo(37, 4);
  });

  it('mehrdeutige Probe: die zum bisherigen Versatz passende Deutung gewinnt', () => {
    // Portrait, 30° nach oben: Oberkante und Kamera zeigen in entgegengesetzte Richtungen.
    const { raw } = iosSample(0, 200, 30);
    const asTop = { ...raw, compassHeading: 20 }; // falls iOS hier doch die Oberkante meldet
    expect(iosAbsoluteAlpha(raw.alpha!, raw.beta!, raw.gamma!, raw.compassHeading!)).toBeNull();
    expect(readingFromRaw(raw, 0, 0, 123).heading).toBeCloseTo(200, 4);
    expect(readingFromRaw(asTop, 0, 0, 123).heading).toBeCloseTo(200, 4);
  });
});

describe('Kartenrichtung', () => {
  const angle = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

  it('follows the camera when held upright and the top edge when lying flat', () => {
    expect(angle(mapHeadingFromDeviceOrientation(0, 90, 0), 0)).toBeLessThan(1e-6); // upright, facing north
    expect(angle(mapHeadingFromDeviceOrientation(0, 30, 0), 0)).toBeLessThan(1e-6); // tilted back 60°
    expect(angle(mapHeadingFromDeviceOrientation(0, 0, 0), 0)).toBeLessThan(1e-6); // flat, top to the north
    expect(angle(mapHeadingFromDeviceOrientation(270, 0, 0), 90)).toBeLessThan(1e-6); // flat, top to the east
  });

  it('stays put where the camera azimuth flips (phone flat)', () => {
    // A tenth of a degree either side of flat: the camera heading jumps by 180°, the map does not.
    expect(angle(poseFromDeviceOrientation(30, 0.1, 0).heading, poseFromDeviceOrientation(30, -0.1, 0).heading)).toBeGreaterThan(170);
    expect(angle(mapHeadingFromDeviceOrientation(30, 0.1, 0), mapHeadingFromDeviceOrientation(30, -0.1, 0))).toBeLessThan(0.5);
    // Slight roll while flat changes little.
    expect(angle(mapHeadingFromDeviceOrientation(30, 1, 3), mapHeadingFromDeviceOrientation(30, 1, -3))).toBeLessThan(6);
  });

  it('is part of an absolute reading, with the declination', () => {
    const reading = readingFromRaw({ alpha: 270, beta: 2, gamma: 0, absolute: true, absoluteEvent: true, compassHeading: null, compassAccuracy: null, screenAngle: 0 }, 3);
    expect(angle(reading.mapHeading!, 93)).toBeLessThan(0.5);
  });
});
