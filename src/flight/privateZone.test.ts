import { describe, expect, it } from 'vitest';
import { drapeTour, linePoint } from './drape';
import { fromLocal } from './localFrame';
import { PRIVATE_RADIUS, privateRange } from './privateZone';

const center = { lat: 47.47, lon: 11.1 };
const at = (east: number, north: number) => fromLocal(center, east, north);
const line = (...points: [number, number][]) => drapeTour(points.map(([e, n]) => at(e, n)), center, 10, () => 0);
const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

describe('privacy zone around start and finish', () => {
  it('leaves out the first and last 400 m of a straight walk', () => {
    const range = privateRange(line([0, 0], [3_000, 0]))!;
    expect(range.from).toBeCloseTo(PRIVATE_RADIUS, 1);
    expect(range.to).toBeCloseTo(3_000 - PRIVATE_RADIUS, 1);
  });

  it('cuts a round walk where it leaves and meets the circle around the front door', () => {
    const round = line([0, 0], [1_000, 0], [1_000, 1_000], [0, 1_000], [0, 0]);
    const range = privateRange(round)!;
    expect(range.from).toBeCloseTo(400, 1);
    expect(range.to).toBeCloseTo(3_600, 1);
    const start = linePoint(round, 0);
    // The shown ends lie on the circle, nothing shown lies closer to the start at the ends.
    expect(distance(linePoint(round, range.from), start)).toBeCloseTo(PRIVATE_RADIUS, 1);
    expect(distance(linePoint(round, range.to), start)).toBeCloseTo(PRIVATE_RADIUS, 1);
  });

  it('cuts at the circle, not at the next point, on long straight pieces', () => {
    // One straight piece of 2 km: the line has points every 10 m, the cut falls between them.
    const range = privateRange(line([0, 0], [1_234.5, 0], [2_000, 0]), 333)!;
    expect(range.from).toBeCloseTo(333, 1);
    expect(range.to).toBeCloseTo(2_000 - 333, 1);
  });

  it('takes the first way out of the circle, even after a detour inside it', () => {
    // 300 m out, back to 100 m, then away for good.
    const range = privateRange(line([0, 0], [300, 0], [100, 0], [100, 2_000]))!;
    expect(range.from).toBeCloseTo(300 + 200 + Math.sqrt(400 ** 2 - 100 ** 2), 0);
  });

  it('keeps a pass through a circle between start and finish', () => {
    // Out east, back past the start to the west, finish far west.
    const range = privateRange(line([0, 0], [1_500, 0], [-3_000, 0]))!;
    expect(range.from).toBeCloseTo(400, 1);
    expect(range.to).toBeCloseTo(1_500 + 4_500 - 400, 1);
  });

  it('gives up on tours too short to hide both ends', () => {
    expect(privateRange(line([0, 0], [600, 0]))).toBeNull();
    expect(privateRange(line([0, 0], [300, 0], [0, 0]))).toBeNull();
    // Out and back, just beyond the circle: 200 m left to show.
    expect(privateRange(line([0, 0], [500, 0], [0, 0]))).toBeNull();
    // A tour that leaves the circle more than once keeps everything between: here 1 km of 1.8 km.
    expect(privateRange(line([0, 0], [450, 0], [0, 10], [450, 20], [0, 30]))?.to).toBeCloseTo(1_400, -1);
  });
});
