import type { Peak } from '../types';
import { latToWorldY, lonToWorldX } from '../terrain/tileMath';

/** Index of the tiled label points of an area (public/data/pois/<name>/index.json). */
export interface PoiIndex {
  name: string;
  tileZoom: number;
  count: number;
  attribution: string[];
  /** [x, y, count] of every tile that has points. */
  tiles: [number, number, number][];
}

export async function loadPoiIndex(baseUrl: string, signal?: AbortSignal): Promise<PoiIndex> {
  const response = await fetch(`${baseUrl}index.json`, { signal });
  if (!response.ok) throw new Error(`Gipfelverzeichnis konnte nicht geladen werden (${response.status}).`);
  return (await response.json()) as PoiIndex;
}

/** Tiles of the index that intersect the square around a point. */
export function poiTilesAround(index: PoiIndex, lat: number, lon: number, radius: number): { x: number; y: number }[] {
  const n = 2 ** index.tileZoom;
  const dLat = radius / 111_320;
  const dLon = radius / (111_320 * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
  const x0 = Math.floor(lonToWorldX(lon - dLon) * n);
  const x1 = Math.floor(lonToWorldX(lon + dLon) * n);
  const y0 = Math.floor(latToWorldY(lat + dLat) * n);
  const y1 = Math.floor(latToWorldY(lat - dLat) * n);
  return index.tiles.filter(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1).map(([x, y]) => ({ x, y }));
}

/** Loads label points tile by tile from the app's own origin and keeps them for the session. */
export class PoiStore {
  private readonly tiles = new Map<string, Promise<Peak[]>>();

  constructor(private readonly baseUrl: string, readonly index: PoiIndex) {}

  tileUrl(x: number, y: number): string {
    return `${this.baseUrl}${this.index.tileZoom}/${x}/${y}.json`;
  }

  async around(lat: number, lon: number, radius = 100_000): Promise<Peak[]> {
    const parts = await Promise.all(poiTilesAround(this.index, lat, lon, radius).map(({ x, y }) => this.tile(x, y)));
    return parts.flat();
  }

  private tile(x: number, y: number): Promise<Peak[]> {
    const url = this.tileUrl(x, y);
    let job = this.tiles.get(url);
    if (!job) {
      job = fetch(url).then(async (response) => {
        if (!response.ok) throw new Error(`Gipfeldaten konnten nicht geladen werden (${response.status}).`);
        return (await response.json()) as Peak[];
      });
      job.catch(() => this.tiles.delete(url));
      this.tiles.set(url, job);
    }
    return job;
  }
}
