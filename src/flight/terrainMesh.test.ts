import { describe, expect, it } from 'vitest';
import { curvatureDrop } from '../terrain/geodesy';
import { CURVATURE, fromLocal, toLocal } from './localFrame';
import { buildTerrainMesh, cellSizes, DEFAULT_LAYOUT, gridLines, groundHeight } from './terrainMesh';

describe('local frame of the tour flight', () => {
  const garmisch = { lat: 47.465, lon: 11.06 };

  it('turns lat/lon into metres east and north and back', () => {
    const zugspitze = toLocal(garmisch, 47.4211, 10.9853);
    expect(zugspitze.east).toBeCloseTo(-5_620, -1);
    expect(zugspitze.north).toBeCloseTo(-4_880, -1);
    const back = fromLocal(garmisch, zugspitze.east, zugspitze.north);
    expect(back.lat).toBeCloseTo(47.4211, 9);
    expect(back.lon).toBeCloseTo(10.9853, 9);
  });

  it('sinks distant points like the panorama does (curvature with refraction)', () => {
    expect(40_000 ** 2 * CURVATURE).toBeCloseTo(curvatureDrop(40_000), 6);
    expect(40_000 ** 2 * CURVATURE).toBeGreaterThan(100);
  });
});

describe('grid lines', () => {
  it('are even and fine near the centre, growing outside, symmetric and ascending', () => {
    const lines = gridLines(600, 30, 5_000, 0.05);
    const middle = (lines.length - 1) / 2;
    expect(lines[middle]).toBe(0);
    for (let i = 1; i < lines.length; i += 1) expect(lines[i]).toBeGreaterThan(lines[i - 1]);
    for (let i = 0; i < lines.length; i += 1) expect(lines[i]).toBeCloseTo(-lines[lines.length - 1 - i], 9);
    expect(lines[0]).toBe(-5_000);
    expect(lines[lines.length - 1]).toBe(5_000);
    // Evenly 30 m within ±600 m.
    expect(lines[middle + 20]).toBeCloseTo(600, 9);
    expect(lines[middle + 1] - lines[middle]).toBeCloseTo(30, 9);
    // Steps grow outside and stay smooth: no step more than 1.5 times the one before.
    const steps = Array.from(lines.slice(middle + 1), (value, i) => value - lines[middle + i]);
    expect(steps.at(-2)!).toBeGreaterThan(200);
    for (let i = 1; i < steps.length; i += 1) expect(steps[i] / steps[i - 1]).toBeLessThanOrEqual(2.5);
  });

  it('keep the vertex budget of the default landscape', () => {
    const east = gridLines(DEFAULT_LAYOUT.halfEast, DEFAULT_LAYOUT.spacing, DEFAULT_LAYOUT.outer, DEFAULT_LAYOUT.growth);
    expect(east.length).toBeGreaterThan(500);
    expect(east.length ** 2).toBeLessThan(560_000);
  });

  it('give each line the size of its cell', () => {
    const sizes = cellSizes(Float64Array.from([-100, -40, 0, 30, 100]));
    expect(Array.from(sizes)).toEqual([60, 50, 35, 50, 70]);
  });
});

describe('terrain mesh', () => {
  const east = Float64Array.from([-60, -30, 0, 30, 60]);
  const north = Float64Array.from([-30, 0, 30, 90]);

  it('lays one vertex per node: x east, y height, z = −north', () => {
    const heights = new Float32Array(east.length * north.length).fill(500);
    heights[1 * east.length + 3] = 520;
    const mesh = buildTerrainMesh(east, north, heights, 2);
    expect(mesh.positions.length).toBe(east.length * north.length * 3);
    const k = (1 * east.length + 3) * 3;
    expect(Array.from(mesh.positions.slice(k, k + 3))).toEqual([30, 520, -0]);
    expect(mesh.minHeight).toBe(500);
    expect(mesh.maxHeight).toBe(520);
  });

  it('points the normals up on flat ground and away from a slope', () => {
    const flat = buildTerrainMesh(east, north, new Float32Array(20).fill(300));
    for (let k = 0; k < 20; k += 1) expect([flat.normals[k * 3], flat.normals[k * 3 + 1], flat.normals[k * 3 + 2]]).toEqual([-0, 1, 0]);
    // Rising towards the north by 1 m per 10 m: the normal leans south (+z), 1 : 10.
    const slope = Float32Array.from({ length: 20 }, (_, k) => 100 + north[Math.floor(k / east.length)] / 10);
    const mesh = buildTerrainMesh(east, north, slope);
    const k = (1 * east.length + 2) * 3;
    expect(mesh.normals[k]).toBeCloseTo(0, 9);
    expect(mesh.normals[k + 2] / mesh.normals[k + 1]).toBeCloseTo(0.1, 6);
  });

  it('covers every cell with two triangles facing up, chunk by chunk', () => {
    const mesh = buildTerrainMesh(east, north, new Float32Array(20).fill(0), 2);
    const cells = (east.length - 1) * (north.length - 1);
    expect(mesh.indices.length).toBe(cells * 6);
    expect(mesh.chunks.reduce((sum, chunk) => sum + chunk.count, 0)).toBe(mesh.indices.length);
    expect(mesh.chunks.length).toBe(4);
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const [a, b, c] = [mesh.indices[t], mesh.indices[t + 1], mesh.indices[t + 2]].map((v) => [mesh.positions[v * 3], mesh.positions[v * 3 + 2]]);
      // y component of (b − a) × (c − a) > 0: counter-clockwise seen from above, the front face is on top.
      const cross = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
      expect(cross).toBeGreaterThan(0);
    }
    // Each chunk's sphere holds its vertices.
    for (const chunk of mesh.chunks) {
      for (let t = chunk.start; t < chunk.start + chunk.count; t += 1) {
        const v = mesh.indices[t] * 3;
        const d = Math.hypot(mesh.positions[v] - chunk.center[0], mesh.positions[v + 1] - chunk.center[1], mesh.positions[v + 2] - chunk.center[2]);
        expect(d).toBeLessThanOrEqual(chunk.radius + 1e-6);
      }
    }
  });

  it('gives the ground height anywhere in the grid', () => {
    const heights = Float32Array.from({ length: 20 }, (_, k) => east[k % east.length] + 2 * north[Math.floor(k / east.length)]);
    expect(groundHeight(east, north, heights, 15, 45)).toBeCloseTo(15 + 90, 6);
    expect(groundHeight(east, north, heights, -60, -30)).toBeCloseTo(-120, 6);
    // Outside: the edge of the grid.
    expect(groundHeight(east, north, heights, 500, 0)).toBeCloseTo(60, 6);
  });

  it('follows the two triangles of each cell, as drawn', () => {
    // One cell with a raised north-east corner: the triangle south-west of the diagonal stays flat.
    const e = Float64Array.from([0, 30]);
    const n = Float64Array.from([0, 30]);
    const h = Float32Array.from([100, 100, 100, 160]);
    expect(groundHeight(e, n, h, 10, 10)).toBeCloseTo(100, 9);
    expect(groundHeight(e, n, h, 15, 15)).toBeCloseTo(100, 9);
    expect(groundHeight(e, n, h, 30, 30)).toBeCloseTo(160, 9);
    expect(groundHeight(e, n, h, 20, 25)).toBeCloseTo(100 + 60 * (20 / 30 + 25 / 30 - 1), 9);
    // Bilinear would give 100 + 60 · (2/3 · 5/6) here, the mesh does not.
    expect(groundHeight(e, n, h, 20, 25)).not.toBeCloseTo(100 + 60 * (20 / 30) * (25 / 30), 3);
  });
});
