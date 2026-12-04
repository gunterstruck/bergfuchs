import { describe, expect, it } from 'vitest';
import { contourIntervalFor, fromLocal, renderRelief, toLocal } from './reliefMap';

const center = { lat: 51.4, lon: 7.0 };

/** A round hill of 300 m on a 100 m plain, 1.5 km wide, at the centre; no data east of 2.5 km. */
const hill = {
  heightAt(lat: number, lon: number): number {
    const { east, north } = toLocal(center, lat, lon);
    if (east > 2_500) return Number.NaN;
    return 100 + 300 * Math.exp(-(east * east + north * north) / (2 * 750 * 750));
  },
};

function pixel(image: ReturnType<typeof renderRelief>, east: number, north: number): number[] {
  const mpp = (2 * image.halfSide) / image.size;
  const col = Math.floor((east + image.halfSide) / mpp);
  const row = Math.floor((image.halfSide - north) / mpp);
  const o = (row * image.size + col) * 4;
  return [...image.pixels.slice(o, o + 4)];
}

const brightness = (rgba: number[]) => rgba[0] + rgba[1] + rgba[2];

describe('local coordinates', () => {
  it('round-trips and has north and east the right way', () => {
    const p = fromLocal(center, 1_000, -2_000);
    expect(p.lat).toBeLessThan(center.lat);
    expect(p.lon).toBeGreaterThan(center.lon);
    const back = toLocal(center, p.lat, p.lon);
    expect(back.east).toBeCloseTo(1_000, 6);
    expect(back.north).toBeCloseTo(-2_000, 6);
  });
});

describe('renderRelief', () => {
  const image = renderRelief(hill, { center, halfSide: 4_000, size: 160, lightAzimuth: 315 });

  it('fills an opaque RGBA image and spans the terrain heights', () => {
    expect(image.pixels).toHaveLength(160 * 160 * 4);
    expect(image.pixels.filter((_, i) => i % 4 === 3).every((a) => a === 255)).toBe(true);
    expect(image.low).toBeCloseTo(100, 0);
    expect(image.high).toBeGreaterThan(300);
    expect(image.contourInterval).toBe(contourIntervalFor(image.high - image.low));
    expect([20, 25]).toContain(image.contourInterval);
  });

  it('colours the summit lighter than the plain', () => {
    expect(brightness(pixel(image, 0, 0))).toBeGreaterThan(brightness(pixel(image, -3_500, -3_500)) + 150);
  });

  it('lights the slope that faces the light and shades the other one', () => {
    const lit = pixel(image, -600, 600); // north-west flank, light from the north-west
    const shaded = pixel(image, 600, -600);
    expect(brightness(lit)).toBeGreaterThan(brightness(shaded) * 1.5);
    const turned = renderRelief(hill, { center, halfSide: 4_000, size: 160, lightAzimuth: 135 });
    expect(brightness(pixel(turned, 600, -600))).toBeGreaterThan(brightness(pixel(turned, -600, 600)) * 1.5);
  });

  it('marks places without data', () => {
    expect(pixel(image, 3_500, 0).slice(0, 3)).toEqual([14, 26, 23]);
  });

  it('draws contour lines', () => {
    // Along a line from the plain to the summit some pixels are darkened by contours.
    const row = Array.from({ length: 40 }, (_, k) => brightness(pixel(image, -2_000 + k * 50, 0)));
    const drops = row.filter((value, k) => k > 0 && k < row.length - 1 && value < row[k - 1] * 0.9 && value < row[k + 1] * 0.9);
    expect(drops.length).toBeGreaterThanOrEqual(3);
  });

  it('does not exaggerate a nearly flat area', () => {
    const flat = renderRelief({ heightAt: () => 60 }, { center, halfSide: 1_000, size: 20, lightAzimuth: 315 });
    expect(flat.high - flat.low).toBeGreaterThanOrEqual(150);
    expect(contourIntervalFor(150)).toBe(20);
  });
});
