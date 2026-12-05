import { describe, expect, it } from 'vitest';
import { TourGeometry, type TourPoint } from '../tour/tour';
import { alongAtX, highestIndex, kmLabel, profileLayout, profileSvg, profileX, profileY } from './deskProfile';

/** 10 km eastwards at 47.5°, up from 700 m to 1 700 m at km 6 and down to 900 m. */
function tour(): TourGeometry {
  const points: TourPoint[] = [];
  for (let i = 0; i <= 100; i += 1) {
    const km = i / 10;
    const ele = km <= 6 ? 700 + (1_000 * km) / 6 : 1_700 - (800 * (km - 6)) / 4;
    points.push({ lat: 47.5, lon: 11 + (km * 1_000) / (111_320 * Math.cos((47.5 * Math.PI) / 180)), ele });
  }
  return new TourGeometry(points);
}

describe('Höhenprofil am Rechner', () => {
  const geometry = tour();
  const layout = profileLayout(geometry, 800, 200)!;

  it('spannt Achsen mit runden Marken über Tour und Höhen', () => {
    expect(geometry.length).toBeGreaterThan(9_900);
    expect(layout.low).toBeLessThanOrEqual(700);
    expect(layout.high).toBeGreaterThanOrEqual(1_700);
    expect(layout.xTicks[0]).toBe(0);
    expect(layout.xTicks.length).toBeGreaterThanOrEqual(5);
    expect(layout.xTicks.length).toBeLessThanOrEqual(11);
    expect(layout.yTicks.every((ele) => ele % 100 === 0)).toBe(true);
  });

  it('rechnet zwischen Bildschirm und Tour hin und zurück', () => {
    const x = profileX(layout, 4_000);
    expect(alongAtX(layout, x)).toBeCloseTo(4_000, 6);
    expect(alongAtX(layout, -50)).toBe(0);
    expect(alongAtX(layout, 5_000)).toBe(geometry.length);
    expect(profileY(layout, layout.low)).toBe(200 - layout.bottom);
    expect(profileY(layout, layout.high)).toBe(layout.top);
  });

  it('zeichnet Fläche, höchsten Punkt und die Wahl', () => {
    expect(highestIndex(geometry)).toBe(60);
    const svg = profileSvg(geometry, layout, 2_500);
    expect(svg).toContain('desk-profile-area');
    expect(svg).toContain('1.700 m');
    expect(svg).toContain('desk-profile-pick');
    expect(profileSvg(geometry, layout, null)).not.toContain('desk-profile-pick');
    expect(svg).toContain('>0 km<');
  });

  it('beschriftet Kilometer kurz', () => {
    expect(kmLabel(0)).toBe('0 km');
    expect(kmLabel(2_000)).toBe('2 km');
    expect(kmLabel(2_500)).toBe('2,5 km');
    expect(kmLabel(500)).toBe('500 m');
  });

  it('braucht Höhen und etwas Platz', () => {
    const flat = new TourGeometry([{ lat: 47.5, lon: 11, ele: null }, { lat: 47.51, lon: 11, ele: null }]);
    expect(profileLayout(flat, 800, 200)).toBeNull();
    expect(profileLayout(geometry, 80, 200)).toBeNull();
  });
});
