import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildTerrainMesh, type GridLayout } from '../flight/terrainMesh';
import { fromLocal } from '../flight/localFrame';
import { DemSampler } from './demSampler';
import { fsFetcher } from './fsFetcher.testutil';
import { syntheticTerrain } from './synthetic.testutil';
import { gridForLayout, loadGridTerrain, sampleHeightGrid } from './terrainGrid';
import { TerrainPack } from './tileSource';

describe('height grid of the tour flight', () => {
  it('samples the terrain at every node, south to north', () => {
    const center = { lat: 47, lon: 11 };
    const sampler = syntheticTerrain([{ east: 600, north: -300, height: 800, sigma: 400 }]);
    const { east, north } = gridForLayout({ halfEast: 900, halfNorth: 600, spacing: 300, outer: 3_000, growth: 0.2 });
    const grid = sampleHeightGrid(sampler, center, east, north);
    expect(grid.heights.length).toBe(east.length * north.length);
    const i = east.indexOf(600);
    const j = north.indexOf(-300);
    expect(grid.heights[j * east.length + i]).toBeCloseTo(1_300, 0);
    expect(grid.heights[0]).toBeCloseTo(500, 0);
  });

  it('fills nodes without data from their row', () => {
    const center = { lat: 47, lon: 11 };
    const sampler = { heightAt: (_lat: number, lon: number) => (lon > 11.01 ? Number.NaN : 700) };
    const { east, north } = gridForLayout({ halfEast: 2_000, halfNorth: 300, spacing: 300, outer: 3_000, growth: 0.2 });
    const grid = sampleHeightGrid(sampler, center, east, north);
    expect(grid.heights.every((h) => h === 700)).toBe(true);
  });

  it('builds Garmisch from the height pack: fine near, coarser levels far out', async () => {
    const center = { lat: 47.4211, lon: 10.9853 };
    const layout: GridLayout = { halfEast: 1_500, halfNorth: 1_500, spacing: 30, outer: 12_000, growth: 0.05 };
    const pack = await TerrainPack.open(fsFetcher(join(process.cwd(), 'public/data/terrain/de')));
    await loadGridTerrain(pack, center, layout);
    const zooms = new Set([...pack.tiles.keys()].map((key) => Math.floor(key / 2 ** 42)));
    expect([...zooms].sort()).toEqual([10, 12, 8]);
    const { east, north } = gridForLayout(layout);
    const sampler = new DemSampler(pack.tiles, pack.levels, center.lat);
    const grid = sampleHeightGrid(sampler, center, east, north);
    const mesh = buildTerrainMesh(grid.east, grid.north, grid.heights);
    // The Zugspitze (2962 m) is the centre: on a 30 m grid of the 26 m terrain the summit comes out a little lower.
    expect(mesh.maxHeight).toBeGreaterThan(2_900);
    expect(mesh.maxHeight).toBeLessThan(2_970);
    // Eibsee (973 m) is 4 km to the north-west, in the coarser part.
    expect(mesh.minHeight).toBeLessThan(1_000);
    // Fine nodes have exactly the finest terrain the camera view uses.
    const i = east.indexOf(600);
    const j = north.indexOf(-300);
    const node = fromLocal(center, 600, -300);
    expect(grid.heights[j * east.length + i]).toBeCloseTo(sampler.heightAt(node.lat, node.lon, 0), 2);
  });
});
