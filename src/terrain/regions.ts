import type { Coordinates } from '../types';
import { loadPoiIndex, PoiStore } from '../peaks/loadPeaks';
import { manifestCovers, type TerrainManifest } from './tileSource';

/** Entry of public/data/regions.json. */
export interface RegionConfig {
  id: string;
  name: string;
  /** Base URL of the terrain pack, ending in a slash. */
  terrain: string;
  /** Base URL of the tiled label points, ending in a slash. */
  pois: string;
}

export interface RegionInfo extends RegionConfig {
  manifest: TerrainManifest;
  poiStore: PoiStore;
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${url} konnte nicht geladen werden (${response.status}).`);
  return (await response.json()) as T;
}

/** Regions with their terrain manifest (coverage) and label index; small files from the own origin. */
export async function loadRegions(signal?: AbortSignal): Promise<RegionInfo[]> {
  const configs = await fetchJson<RegionConfig[]>('/data/regions.json', signal);
  return Promise.all(configs.map(async (config) => {
    const [manifest, index] = await Promise.all([
      fetchJson<TerrainManifest>(`${config.terrain}manifest.json`, signal),
      loadPoiIndex(config.pois, signal),
    ]);
    return { ...config, manifest, poiStore: new PoiStore(config.pois, index) };
  }));
}

/** The first region whose finest terrain level covers the observer. */
export function regionFor(regions: RegionInfo[], observer: Coordinates): RegionInfo | null {
  return regions.find((region) => manifestCovers(region.manifest, observer.lat, observer.lon)) ?? null;
}
