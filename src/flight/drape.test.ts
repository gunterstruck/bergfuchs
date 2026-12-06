import { describe, expect, it } from 'vitest';
import { drapeTour, linePoint, MAX_LINE_POINTS, ribbon, sliceLine } from './drape';
import { fromLocal } from './localFrame';
import { groundHeight } from './terrainMesh';

const center = { lat: 47.47, lon: 11.1 };
const at = (east: number, north: number) => fromLocal(center, east, north);

describe('tour line on the landscape', () => {
  it('keeps every tour point and fills in points at most `step` apart', () => {
    const line = drapeTour([at(0, 0), at(100, 0), at(100, 35)], center, 10, () => 0);
    expect(line.length).toBeCloseTo(135, 6);
    expect(line.along.length).toBe(1 + 10 + 4);
    for (let i = 1; i < line.along.length; i += 1) expect(line.along[i] - line.along[i - 1]).toBeLessThanOrEqual(10 + 1e-9);
    expect(line.positions[10 * 3]).toBeCloseTo(100, 4);
    // z is −north.
    expect(line.positions[14 * 3 + 2]).toBeCloseTo(-35, 4);
  });

  it('sits exactly on the drawn surface', () => {
    const east = Float64Array.from([-90, -60, -30, 0, 30, 60, 90]);
    const north = Float64Array.from([-90, -60, -30, 0, 30, 60, 90]);
    const heights = Float32Array.from({ length: 49 }, (_, k) => 500 + 37 * Math.sin(k * 1.7));
    const surface = (x: number, n: number) => groundHeight(east, north, heights, x, n);
    const line = drapeTour([at(-80, -70), at(75, 80)], center, 7.5, surface);
    for (let i = 0; i < line.along.length; i += 1) {
      const p = line.positions.subarray(i * 3, i * 3 + 3);
      expect(p[1]).toBeCloseTo(surface(p[0], -p[2]), 3);
    }
  });

  it('skips repeated points and caps very long tours', () => {
    const line = drapeTour([at(0, 0), at(0, 0), at(0, 50)], center, 10, () => 0);
    expect(line.along.length).toBe(6);
    const long = drapeTour([at(0, 0), at(0, 900_000)], center, 5, () => 0);
    expect(long.along.length).toBeLessThanOrEqual(MAX_LINE_POINTS + 1);
  });

  it('gives the point at any distance along the line', () => {
    const line = drapeTour([at(0, 0), at(100, 0)], center, 30, (x) => x);
    const p = linePoint(line, 50);
    expect(p.x).toBeCloseTo(50, 3);
    expect(p.y).toBeCloseTo(50, 3);
    expect(linePoint(line, 1_000).x).toBeCloseTo(100, 3);
    expect(linePoint(line, -5).x).toBeCloseTo(0, 3);
  });

  it('turns the line into a band: two vertices per point, two triangles per segment', () => {
    const line = drapeTour([at(0, 0), at(20, 0), at(20, 20)], center, 10, () => 3);
    const band = ribbon(line);
    const n = line.along.length;
    expect(band.position.length).toBe(n * 6);
    expect(Array.from(band.side.slice(0, 4))).toEqual([-1, 1, -1, 1]);
    expect(band.index.length).toBe((n - 1) * 6);
    expect(Math.max(...band.index)).toBe(n * 2 - 1);
    // The first point's previous is itself, the last point's next is itself.
    expect(Array.from(band.previous.slice(0, 3))).toEqual(Array.from(band.position.slice(0, 3)));
    expect(Array.from(band.next.slice(-3))).toEqual(Array.from(band.position.slice(-3)));
    expect(band.along[band.along.length - 1]).toBeCloseTo(line.length, 4);
  });

  it('cuts a piece out of the line, the ends exactly', () => {
    // Points at 0, 25, 50, 75 and 100 m east.
    const line = drapeTour([at(0, 0), at(100, 0)], center, 30, (x) => x / 10);
    const piece = sliceLine(line, 10, 60);
    expect(piece.length).toBeCloseTo(50, 6);
    expect(Array.from(piece.along)).toEqual([0, 15, 40, 50]);
    expect(piece.positions[0]).toBeCloseTo(10, 4);
    expect(piece.positions[1]).toBeCloseTo(1, 4);
    expect(piece.positions[3 * 3]).toBeCloseTo(60, 4);
    // Outside the line: clamped to it.
    expect(sliceLine(line, -20, 500).length).toBeCloseTo(100, 6);
    expect(sliceLine(line, 0, 100).along.length).toBe(line.along.length);
  });
});
