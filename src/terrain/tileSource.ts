import { decodeDemTile, type DemEncoding } from './demCodec';
import { latToWorldY, lonToWorldX, metersPerPixel } from './tileMath';
import { haversineDistance } from '../geo/distance';

export interface TerrainLevel {
  z: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  /** Tiles that exist, per row y: inclusive [x0, x1] runs. Missing: every tile of the bounding box exists. */
  rows?: Record<string, [number, number][]>;
}

export interface TerrainManifest {
  name: string;
  format: 'bergfuchs-dem-v1' | 'bergfuchs-dem-v2';
  encoding?: DemEncoding;
  tileSize: number;
  center: { lat: number; lon: number };
  levels: TerrainLevel[];
  attribution: { text: string; url: string }[];
}

/** Whether a level of the pack has the tile x/y (no request for tiles outside the coverage). */
export function levelHasTile(level: TerrainLevel, x: number, y: number): boolean {
  if (x < level.minX || x > level.maxX || y < level.minY || y > level.maxY) return false;
  if (!level.rows) return true;
  const runs = level.rows[String(y)];
  return Boolean(runs?.some(([x0, x1]) => x >= x0 && x <= x1));
}

/** Whether the finest level covers the point: the pack is meant for observers there. */
export function manifestCovers(manifest: TerrainManifest, lat: number, lon: number): boolean {
  const finest = [...manifest.levels].sort((a, b) => b.z - a.z)[0];
  if (!finest) return false;
  const n = 2 ** finest.z;
  return levelHasTile(finest, Math.floor(lonToWorldX(lon) * n), Math.floor(latToWorldY(lat) * n));
}

/**
 * Distance up to which each level is needed, finest first: the DemSampler switches to the next
 * coarser level once its pixels are at most detailFactor times the distance.
 */
export function levelRadii(levels: TerrainLevel[], lat: number, maxDistance: number, tileSize = 256, detailFactor = 0.004): number[] {
  const sorted = [...levels].sort((a, b) => b.z - a.z);
  return sorted.map((_, i) => {
    if (i === sorted.length - 1) return maxDistance;
    const coarser = metersPerPixel(lat, sorted[i + 1].z, tileSize);
    return Math.min(maxDistance, (Math.max(30, coarser) / detailFactor) * 1.1 + 2_000);
  });
}

/** Reads a file of the pack (path relative to the pack root); null if missing. */
export type ByteFetcher = (path: string) => Promise<Uint8Array | null>;

/** Fetches from the app's own origin only. No third-party hosts at runtime. */
export function httpFetcher(baseUrl: string): ByteFetcher {
  return async (path) => {
    const response = await fetch(baseUrl + path);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Höhendaten ${path}: HTTP ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  };
}

export function tileNumericKey(z: number, x: number, y: number): number {
  return z * 2 ** 42 + x * 2 ** 21 + y;
}

export function tileBounds(level: TerrainLevel, z: number, lat: number, lon: number, radius: number) {
  const n = 2 ** z;
  const dLat = radius / 111_320;
  const dLon = radius / (111_320 * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
  const x0 = Math.max(level.minX, Math.floor(lonToWorldX(lon - dLon) * n));
  const x1 = Math.min(level.maxX, Math.floor(lonToWorldX(lon + dLon) * n));
  const y0 = Math.max(level.minY, Math.floor(latToWorldY(lat + dLat) * n));
  const y1 = Math.min(level.maxY, Math.floor(latToWorldY(lat - dLat) * n));
  return { x0, x1, y0, y1 };
}

export interface TileRef {
  z: number;
  x: number;
  y: number;
  key: number;
}

/** Tiles of every level that the horizon around a point uses (finest levels only nearby). */
export function packTilesAround(manifest: TerrainManifest, lat: number, lon: number, maxDistance: number): TileRef[] {
  const levels = [...manifest.levels].sort((a, b) => b.z - a.z);
  const radii = levelRadii(levels, lat, maxDistance, manifest.tileSize);
  const result: TileRef[] = [];
  levels.forEach((level, i) => {
    const { x0, x1, y0, y1 } = tileBounds(level, level.z, lat, lon, radii[i]);
    for (let x = x0; x <= x1; x += 1) {
      for (let y = y0; y <= y1; y += 1) if (levelHasTile(level, x, y)) result.push({ z: level.z, x, y, key: tileNumericKey(level.z, x, y) });
    }
  });
  return result;
}

/** Terrain pack: manifest plus decoded tiles held in memory. */
export class TerrainPack {
  readonly tiles = new Map<number, Int16Array>();
  private readonly pending = new Map<number, Promise<void>>();

  constructor(readonly manifest: TerrainManifest, private readonly fetcher: ByteFetcher) {
    if (manifest.format !== 'bergfuchs-dem-v1' && manifest.format !== 'bergfuchs-dem-v2') throw new Error(`Unbekanntes Terrainformat ${manifest.format}`);
  }

  static async open(fetcher: ByteFetcher): Promise<TerrainPack> {
    const bytes = await fetcher('manifest.json');
    if (!bytes) throw new Error('Terrain-Manifest fehlt.');
    return new TerrainPack(JSON.parse(new TextDecoder().decode(bytes)) as TerrainManifest, fetcher);
  }

  /** Levels from finest to coarsest. */
  get levels(): TerrainLevel[] {
    return [...this.manifest.levels].sort((a, b) => b.z - a.z);
  }

  /** Distance from a point to the farthest covered edge of the coarsest level (upper bound for rays). */
  coverageRadius(lat: number, lon: number): number {
    const coarse = this.levels[this.levels.length - 1];
    const n = 2 ** coarse.z;
    const westLon = (coarse.minX / n) * 360 - 180;
    const eastLon = ((coarse.maxX + 1) / n) * 360 - 180;
    const toLat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
    const corners = [
      { lat: toLat(coarse.minY), lon: westLon },
      { lat: toLat(coarse.minY), lon: eastLon },
      { lat: toLat(coarse.maxY + 1), lon: westLon },
      { lat: toLat(coarse.maxY + 1), lon: eastLon },
    ];
    return Math.max(...corners.map((corner) => haversineDistance({ lat, lon }, corner)));
  }

  /** Tiles each level needs around a point (only tiles the pack has). */
  tilesAround(lat: number, lon: number, maxDistance: number): TileRef[] {
    return packTilesAround(this.manifest, lat, lon, maxDistance);
  }

  /**
   * Loads the tiles needed around a point: each level only up to the distance at which the
   * sampler still uses it. Tiles no longer needed are dropped once the cache grows past the limit.
   */
  async loadAround(lat: number, lon: number, maxDistance: number, keepLimit = 600): Promise<number> {
    const needed = this.tilesAround(lat, lon, maxDistance);
    await Promise.all(needed.map((tile) => this.loadTile(tile.z, tile.x, tile.y)));
    if (this.tiles.size > keepLimit) {
      const keep = new Set(needed.map((tile) => tile.key));
      for (const key of [...this.tiles.keys()]) if (!keep.has(key)) this.tiles.delete(key);
    }
    return this.tiles.size;
  }

  loadTile(z: number, x: number, y: number): Promise<void> {
    const key = tileNumericKey(z, x, y);
    if (this.tiles.has(key)) return Promise.resolve();
    const running = this.pending.get(key);
    if (running) return running;
    const job = (async () => {
      const level = this.manifest.levels.find((candidate) => candidate.z === z);
      if (!level || !levelHasTile(level, x, y)) return;
      const bytes = await this.fetcher(`${z}/${x}/${y}.dem`);
      if (bytes) this.tiles.set(key, await decodeDemTile(bytes, this.manifest.tileSize, this.manifest.encoding));
    })().finally(() => this.pending.delete(key));
    this.pending.set(key, job);
    return job;
  }

  /** Highest height of all loaded tiles (for early ray termination). */
  maxLoadedHeight(): number {
    let max = -Infinity;
    for (const tile of this.tiles.values()) for (let i = 0; i < tile.length; i += 1) if (tile[i] > max) max = tile[i];
    return max;
  }
}
