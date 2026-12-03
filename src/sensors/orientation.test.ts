import { describe, expect, it } from 'vitest';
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
