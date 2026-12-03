import { decodeDemTile } from './demCodec';
import { latToWorldY, lonToWorldX } from './tileMath';
import { haversineDistance } from '../geo/distance';

export interface TerrainLevel {
  z: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface TerrainManifest {
  name: string;
  format: 'bergfuchs-dem-v1';
  tileSize: number;
  center: { lat: number; lon: number };
  levels: TerrainLevel[];
  attribution: { text: string; url: string }[];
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

function tileBounds(level: TerrainLevel, z: number, lat: number, lon: number, radius: number) {
  const n = 2 ** z;
  const dLat = radius / 111_320;
  const dLon = radius / (111_320 * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
  const x0 = Math.max(level.minX, Math.floor(lonToWorldX(lon - dLon) * n));
  const x1 = Math.min(level.maxX, Math.floor(lonToWorldX(lon + dLon) * n));
  const y0 = Math.max(level.minY, Math.floor(latToWorldY(lat + dLat) * n));
  const y1 = Math.min(level.maxY, Math.floor(latToWorldY(lat - dLat) * n));
  return { x0, x1, y0, y1 };
}

/** Terrain pack: manifest plus decoded tiles held in memory. */
export class TerrainPack {
  readonly tiles = new Map<number, Int16Array>();
  private readonly pending = new Map<number, Promise<void>>();

  constructor(readonly manifest: TerrainManifest, private readonly fetcher: ByteFetcher) {
    if (manifest.format !== 'bergfuchs-dem-v1') throw new Error(`Unbekanntes Terrainformat ${manifest.format}`);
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

  /** Loads every tile of every level within the radius around a point. */
  async loadAround(lat: number, lon: number, radius: number): Promise<number> {
    const jobs: Promise<void>[] = [];
    for (const level of this.manifest.levels) {
      const { x0, x1, y0, y1 } = tileBounds(level, level.z, lat, lon, radius);
      for (let x = x0; x <= x1; x += 1) {
        for (let y = y0; y <= y1; y += 1) jobs.push(this.loadTile(level.z, x, y));
      }
    }
    await Promise.all(jobs);
    return this.tiles.size;
  }

  loadTile(z: number, x: number, y: number): Promise<void> {
    const key = tileNumericKey(z, x, y);
    if (this.tiles.has(key)) return Promise.resolve();
    const running = this.pending.get(key);
    if (running) return running;
    const job = (async () => {
      const bytes = await this.fetcher(`${z}/${x}/${y}.dem`);
      if (bytes) this.tiles.set(key, await decodeDemTile(bytes, this.manifest.tileSize));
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
