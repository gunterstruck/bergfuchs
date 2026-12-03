import { describe, expect, it } from 'vitest';
import { declinationAt, decimalYear, magneticField } from './wmm';

// Official WMM2025 test values (NOAA NCEI, WMM2025_TEST_VALUES.txt):
// year, height km, lat, lon, X, Y, Z (nT), inclination, declination (deg)
const TEST_VALUES = [
  [2025.0, 0, 80, 0, 6521.6, 145.9, 54791.5, 83.21, 1.28],
  [2025.0, 0, 0, 120, 39677.8, -109.6, -10580.2, -14.93, -0.16],
  [2025.0, 0, -80, 240, 6117.5, 15751.9, -52022.5, -72.0, 68.78],
  [2025.0, 100, 80, 0, 6216.0, 92.4, 52598.8, 83.26, 0.85],
  [2025.0, 100, 0, 120, 37688.6, -96.2, -10152.1, -15.08, -0.15],
  [2025.0, 100, -80, 240, 5907.6, 14780.3, -49540.7, -72.19, 68.21],
  [2027.5, 0, 80, 0, 6500.8, 294.5, 54869.4, 83.24, 2.59],
  [2027.5, 0, 0, 120, 39701.6, -167.4, -10381.8, -14.65, -0.24],
  [2027.5, 0, -80, 240, 6200.7, 15730.3, -51783.7, -71.92, 68.49],
  [2027.5, 100, 80, 0, 6196.7, 233.8, 52670.5, 83.29, 2.16],
  [2027.5, 100, 0, 120, 37711.5, -148.7, -9969.8, -14.81, -0.23],
  [2027.5, 100, -80, 240, 5984.0, 14760.1, -49317.7, -72.1, 67.93],
] as const;

describe('Weltmagnetfeldmodell WMM2025', () => {
  it.each(TEST_VALUES)('trifft die NOAA-Testwerte (%s, %s km, %s°, %s°)', (year, height, lat, lon, x, y, z, inclination, declination) => {
    const field = magneticField(lat, lon, height, year);
    expect(field.x).toBeCloseTo(x, 0);
    expect(field.y).toBeCloseTo(y, 0);
    expect(field.z).toBeCloseTo(z, 0);
    expect(Math.abs(field.inclination - inclination)).toBeLessThan(0.006);
    expect(Math.abs(field.declination - declination)).toBeLessThan(0.006);
  });

  it('rechnet Datumsangaben in Dezimaljahre um', () => {
    expect(decimalYear(new Date(Date.UTC(2026, 0, 1)))).toBe(2026);
    expect(decimalYear(new Date(Date.UTC(2026, 6, 2, 12)))).toBeCloseTo(2026.5, 3);
  });

  it('liefert für Deutschland plausible Missweisungen (Westen kleiner als Osten)', () => {
    const date = new Date(Date.UTC(2026, 11, 3));
    const aachen = declinationAt(50.776, 6.084, 200, date);
    const garmisch = declinationAt(47.492, 11.096, 700, date);
    const goerlitz = declinationAt(51.152, 14.987, 200, date);
    expect(aachen).toBeGreaterThan(1.5);
    expect(goerlitz).toBeLessThan(6.5);
    expect(aachen).toBeLessThan(garmisch);
    expect(garmisch).toBeLessThan(goerlitz);
  });
});
