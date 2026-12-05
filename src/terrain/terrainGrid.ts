/**
 * Terrain heights on the grid of the tour flight. Each node takes the terrain level that fits its
 * cell: about 26 m where the cells are fine, coarser levels far out, so distant ranges are not
 * sampled from a few random 26 m pixels.
 */
import { cellSizes, gridLines, type GridLayout } from '../flight/terrainMesh';
import { fromLocal, type GeoPoint } from '../flight/localFrame';
import type { HeightSampler } from './demSampler';
import { metersPerPixel } from './tileMath';
import type { TerrainPack } from './tileSource';

/** The DemSampler picks a level whose pixels are at most this share of the distance it is given. */
const DETAIL_FACTOR = 0.004;

export interface HeightGrid {
  east: Float64Array;
  north: Float64Array;
  /** One height per node, row by row from south to north (m). */
  heights: Float32Array;
}

/**
 * Loads the tiles the grid needs: each level over the square where the grid's cells are fine
 * enough for it, the coarsest level over the whole grid. Returns the number of tiles held.
 */
export async function loadGridTerrain(pack: TerrainPack, center: GeoPoint, layout: GridLayout): Promise<number> {
  const levels = pack.levels;
  const tileSize = pack.manifest.tileSize;
  const half = Math.max(layout.halfEast, layout.halfNorth);
  for (let i = 0; i < levels.length; i += 1) {
    const mpp = metersPerPixel(center.lat, levels[i].z, tileSize);
    const coarser = levels[i + 1];
    // A level serves the cells up to the pixel size of the next coarser one; one more cell as margin.
    const reach = coarser
      ? Math.min(layout.outer, half + Math.max(0, metersPerPixel(center.lat, coarser.z, tileSize) - layout.spacing) / layout.growth + 2 * metersPerPixel(center.lat, coarser.z, tileSize))
      : layout.outer;
    // Just above the level's own pixel size, so loadArea picks exactly this level.
    await pack.loadArea(center.lat, center.lon, reach + layout.spacing, mpp * 1.01);
  }
  return pack.tiles.size;
}

export function gridForLayout(layout: GridLayout): { east: Float64Array; north: Float64Array } {
  return {
    east: gridLines(layout.halfEast, layout.spacing, layout.outer, layout.growth),
    north: gridLines(layout.halfNorth, layout.spacing, layout.outer, layout.growth),
  };
}

/** Samples the heights of a grid around `center`. Nodes without data take the nearest known height of their row, or the lowest known height. */
export function sampleHeightGrid(sampler: HeightSampler, center: GeoPoint, east: Float64Array, north: Float64Array): HeightGrid {
  const nx = east.length;
  const nz = north.length;
  const sizeEast = cellSizes(east);
  const sizeNorth = cellSizes(north);
  const heights = new Float32Array(nx * nz);
  let lowest = Infinity;
  for (let j = 0; j < nz; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      const { lat, lon } = fromLocal(center, east[i], north[j]);
      const cell = Math.max(sizeEast[i], sizeNorth[j]);
      const h = sampler.heightAt(lat, lon, cell / DETAIL_FACTOR);
      heights[j * nx + i] = h;
      if (h < lowest) lowest = h;
    }
  }
  fillGaps(heights, nx, nz, Number.isFinite(lowest) ? lowest : 0);
  return { east, north, heights };
}

function fillGaps(heights: Float32Array, nx: number, nz: number, fallback: number): void {
  for (let j = 0; j < nz; j += 1) {
    const row = j * nx;
    let last = Number.NaN;
    for (let i = 0; i < nx; i += 1) {
      if (Number.isNaN(heights[row + i])) heights[row + i] = last;
      else last = heights[row + i];
    }
    last = Number.NaN;
    for (let i = nx - 1; i >= 0; i -= 1) {
      if (!Number.isNaN(heights[row + i])) last = heights[row + i];
      else heights[row + i] = last;
    }
    for (let i = 0; i < nx; i += 1) if (Number.isNaN(heights[row + i])) heights[row + i] = fallback;
  }
}
