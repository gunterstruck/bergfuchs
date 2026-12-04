import { describe, expect, it } from 'vitest';
import { haversineDistance } from '../geo/distance';
import { apparentElevation } from './geodesy';
import { highestNear, locatePosition, locateTappedSummit, lowestNear, rayHit } from './locate';
import { syntheticTerrain } from './synthetic.testutil';

const observer = { lat: 47, lon: 11 };
const observerHeight = 501.6;
const mPerLat = 111_195;
const mPerLon = mPerLat * Math.cos((47 * Math.PI) / 180);
const at = (east: number, north: number) => ({ lat: 47 + north / mPerLat, lon: 11 + east / mPerLon });
/** A hill 7 km north (150 m high, broad) and a large mountain 15 km north behind it. */
const hill = { east: 0, north: 7_000, height: 150, sigma: 600 };
const mountain = { east: 0, north: 15_000, height: 600, sigma: 1_500 };
const terrain = syntheticTerrain([hill, mountain]);
const hillTop = at(0, 7_000);
const hillElevation = apparentElevation(650, 7_000, observerHeight);

describe('rayHit', () => {
  it('meets the terrain where the line of sight crosses it', () => {
    const hit = rayHit(terrain, observer, observerHeight, 0, hillElevation - 0.3, 50_000)!;
    expect(hit).not.toBeNull();
    expect(hit.distance).toBeGreaterThan(5_500);
    expect(hit.distance).toBeLessThan(7_000);
    expect(hit.height).toBeLessThan(650);
  });

  it('returns null for a line of sight into the sky', () => {
    expect(rayHit(terrain, observer, observerHeight, 0, 5, 50_000)).toBeNull();
  });
});

describe('locateTappedSummit', () => {
  const offBy = (point: { lat: number; lon: number }) => haversineDistance(point, hillTop);

  it('finds the summit from a tap on its top', () => {
    const located = locateTappedSummit(terrain, observer, observerHeight, 0, hillElevation - 0.05, 50_000)!;
    expect(offBy(located)).toBeLessThan(40);
    expect(located.ele).toBeCloseTo(650, 0);
    expect(located.distance).toBeCloseTo(7_000, -2);
    expect(located.relief).toBeGreaterThan(140);
  });

  it('finds the summit from a tap on its flank, a little to the side', () => {
    const located = locateTappedSummit(terrain, observer, observerHeight, 0.8, hillElevation - 0.4, 50_000)!;
    expect(offBy(located)).toBeLessThan(40);
  });

  it('lowers a tap just above the silhouette onto the hill', () => {
    const lone = syntheticTerrain([hill]);
    const located = locateTappedSummit(lone, observer, observerHeight, 0.3, hillElevation + 0.4, 50_000)!;
    expect(offBy(located)).toBeLessThan(40);
  });

  it('keeps to the tapped hill although a higher mountain rises behind it', () => {
    const located = locateTappedSummit(terrain, observer, observerHeight, -0.5, hillElevation - 0.15, 50_000)!;
    expect(offBy(located)).toBeLessThan(40);
  });

  it('finds nothing in the open sky', () => {
    expect(locateTappedSummit(syntheticTerrain([hill]), observer, observerHeight, 90, 3, 50_000)).toBeNull();
  });
});

describe('terrain around a point', () => {
  it('finds the highest and lowest terrain nearby', () => {
    const near = at(0, 6_800);
    const top = highestNear(terrain, near.lat, near.lon, 300);
    expect(haversineDistance(top, hillTop)).toBeLessThan(15);
    expect(lowestNear(terrain, hillTop.lat, hillTop.lon, 2_000)).toBeLessThan(510);
  });

  it('describes a known position with the terrain height there', () => {
    const located = locatePosition(terrain, observer, hillTop.lat, hillTop.lon)!;
    expect(located.ele).toBeCloseTo(650, 0);
    expect(located.snapped).toBe(false);
    expect(located.bearing).toBeCloseTo(0, 0);
  });

  it('snaps a spot tapped on the map to the summit nearby', () => {
    const tapped = at(120, 6_900);
    const located = locatePosition(terrain, observer, tapped.lat, tapped.lon, 250)!;
    expect(located.snapped).toBe(true);
    expect(haversineDistance(located, hillTop)).toBeLessThan(15);
    expect(located.ele).toBeCloseTo(650, 0);
  });
});
