import { latToWorldY, lonToWorldX, metersPerPixel } from './tileMath';
import { tileNumericKey, type TerrainLevel } from './tileSource';

/** Anything that returns terrain height in metres (NaN where unknown). */
export interface HeightSampler {
  /** distance: distance from the observer, used to pick a suitable resolution. */
  heightAt(lat: number, lon: number, distance: number): number;
  /** The same in Web-Mercator world coordinates (0..1), for grids that reuse a row's y. */
  heightAtWorld?(wx: number, wy: number, distance: number): number;
}

interface LevelState {
  z: number;
  scale: number;
  /** Ground resolution in metres per pixel at the reference latitude. */
  mpp: number;
}

/**
 * Bilinear multi-resolution sampler over decoded 256 px tiles.
 * Picks the finest level whose pixel size is small compared to the distance
 * (no point in 25 m pixels at 100 km), falling back to any level that has data.
 */
export class DemSampler implements HeightSampler {
  private readonly levels: LevelState[];
  private lastKey = -1;
  private lastTile: Int16Array | undefined;

  constructor(
    private readonly tiles: Map<number, Int16Array>,
    levels: TerrainLevel[],
    referenceLat: number,
    private readonly tileSize = 256,
    /** A level is preferred when its pixel size is at most this fraction of the distance. */
    private readonly detailFactor = 0.004,
  ) {
    this.levels = [...levels]
      .sort((a, b) => b.z - a.z)
      .map((level) => ({ z: level.z, scale: 2 ** level.z * tileSize, mpp: metersPerPixel(referenceLat, level.z, tileSize) }));
  }

  heightAt(lat: number, lon: number, distance = 0): number {
    return this.heightAtWorld(lonToWorldX(lon), latToWorldY(lat), distance);
  }

  heightAtWorld(wx: number, wy: number, distance = 0): number {
    const allowed = Math.max(30, distance * this.detailFactor);
    let start = 0;
    while (start < this.levels.length - 1 && this.levels[start].mpp < allowed && this.levels[start + 1].mpp <= allowed) start += 1;
    for (let i = start; i < this.levels.length; i += 1) {
      const value = this.sampleLevel(this.levels[i], wx, wy);
      if (!Number.isNaN(value)) return value;
    }
    for (let i = start - 1; i >= 0; i -= 1) {
      const value = this.sampleLevel(this.levels[i], wx, wy);
      if (!Number.isNaN(value)) return value;
    }
    return Number.NaN;
  }

  private pixel(z: number, gx: number, gy: number): number {
    const size = this.tileSize;
    const tx = Math.floor(gx / size);
    const ty = Math.floor(gy / size);
    const key = tileNumericKey(z, tx, ty);
    let tile: Int16Array | undefined;
    if (key === this.lastKey) tile = this.lastTile;
    else {
      tile = this.tiles.get(key);
      this.lastKey = key;
      this.lastTile = tile;
    }
    if (!tile) return Number.NaN;
    return tile[(gy - ty * size) * size + (gx - tx * size)];
  }

  private sampleLevel(level: LevelState, wx: number, wy: number): number {
    const px = wx * level.scale - 0.5;
    const py = wy * level.scale - 0.5;
    const x0 = Math.floor(px);
    const y0 = Math.floor(py);
    const fx = px - x0;
    const fy = py - y0;
    const a = this.pixel(level.z, x0, y0);
    const b = this.pixel(level.z, x0 + 1, y0);
    const c = this.pixel(level.z, x0, y0 + 1);
    const d = this.pixel(level.z, x0 + 1, y0 + 1);
    const top = a + (b - a) * fx;
    const bottom = c + (d - c) * fx;
    return top + (bottom - top) * fy;
  }
}
