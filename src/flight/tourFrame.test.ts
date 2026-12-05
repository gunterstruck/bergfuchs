import { describe, expect, it } from 'vitest';
import { fromLocal, toLocal } from './localFrame';
import { FRAME, gridPoints, mountainHeading, overviewState, tourFrame } from './tourFrame';

const origin = { lat: 47.47, lon: 11.1 };
const at = (east: number, north: number) => fromLocal(origin, east, north);

describe('landscape around a tour', () => {
  it('centres a short hike with the fine 30 m grid around it', () => {
    const frame = tourFrame([at(0, 0), at(1_000, 2_400), at(-200, 1_000)]);
    const middle = toLocal(origin, frame.center.lat, frame.center.lon);
    expect(middle.east).toBeCloseTo(400, 0);
    expect(middle.north).toBeCloseTo(1_200, 0);
    expect(frame.layout.spacing).toBe(30);
    expect(frame.layout.halfEast).toBe(FRAME.minHalf);
    expect(frame.layout.halfNorth).toBe(FRAME.minHalf);
    expect(frame.layout.outer).toBe(FRAME.minOuter);
    expect(frame.radius).toBeCloseTo(Math.hypot(600, 1_200), -1);
  });

  it('keeps long tours inside the fine part with a coarser grid, and every landscape within budget', () => {
    for (const [east, north] of [[1_000, 2_400], [3_000, 30_000], [80_000, 60_000], [150_000, 5_000]]) {
      const frame = tourFrame([at(0, 0), at(east, north)]);
      expect(frame.layout.halfEast).toBeGreaterThanOrEqual(east / 2 + FRAME.margin - 10);
      expect(frame.layout.halfNorth).toBeGreaterThanOrEqual(north / 2 + FRAME.margin - 10);
      expect(frame.layout.outer).toBeGreaterThan(Math.max(frame.layout.halfEast, frame.layout.halfNorth));
      expect(gridPoints(frame.layout)).toBeLessThan(600_000);
      expect((2 * Math.max(frame.layout.halfEast, frame.layout.halfNorth)) / frame.layout.spacing).toBeLessThanOrEqual(FRAME.fineLines + 1);
    }
    expect(tourFrame([at(0, 0), at(80_000, 60_000)]).layout.spacing).toBeGreaterThan(150);
  });

  it('looks towards the mountains for the overview', () => {
    // High ground to the east (x > 0): the overview looks east.
    const ground = (x: number) => 400 + Math.max(0, x) * 0.2;
    expect(mountainHeading(ground)).toBeGreaterThanOrEqual(75);
    expect(mountainHeading(ground)).toBeLessThanOrEqual(120);
    // Flat land: towards the south-south-west, as in the panorama.
    expect(mountainHeading(() => 100)).toBe(195);
    const frame = tourFrame([at(0, 0), at(2_000, 0)]);
    const view = overviewState(frame, () => 700);
    expect(view.target).toEqual({ x: 0, y: 700, z: 0 });
    expect(view.distance).toBeGreaterThanOrEqual(2_500);
  });

  it('steps farther back on a phone held upright, so the tour fits from side to side', () => {
    const frame = tourFrame([at(0, 0), at(5_000, 3_000)]);
    const wide = overviewState(frame, () => 700, 195, 1.6);
    const upright = overviewState(frame, () => 700, 195, 0.46);
    expect(upright.heading).toBe(wide.heading);
    expect(upright.pitch).toBe(wide.pitch);
    expect(upright.distance / wide.distance).toBeCloseTo(0.85 / 0.46, 6);
    // A square window is treated like a wide one.
    expect(overviewState(frame, () => 700, 195, 1).distance).toBe(wide.distance);
  });
});
