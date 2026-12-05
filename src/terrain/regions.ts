import type { Coordinates } from '../types';
import { loadPoiIndex, PoiStore } from '../peaks/loadPeaks';
import { PlaceStore, type PlaceIndex } from '../places/placeStore';
import { manifestCovers, type TerrainManifest } from './tileSource';

/** Entry of public/data/regions.json. */
export interface RegionConfig {
  id: string;
  name: string;
  /** Base URL of the terrain pack, ending in a slash. */
  terrain: string;
  /** Base URL of the tiled label points, ending in a slash. */
  pois: string;
  /** Base URL of the tiled place names for the map, ending in a slash. */
  places?: string;
}

export interface RegionInfo extends RegionConfig {
  manifest: TerrainManifest;
  poiStore: PoiStore;
  /** Null when the region has no place names (or their index failed to load): the map works without. */
  placeStore: PlaceStore | null;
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
    const places = config.places;
    const [manifest, index, placeIndex] = await Promise.all([
      fetchJson<TerrainManifest>(`${config.terrain}manifest.json`, signal),
      loadPoiIndex(config.pois, signal),
      places ? loadPoiIndex<PlaceIndex>(places, signal).catch(() => null) : null,
    ]);
    return {
      ...config,
      manifest,
      poiStore: new PoiStore(config.pois, index),
      placeStore: places && placeIndex ? new PlaceStore(places, placeIndex) : null,
    };
  }));
}

/** The first region whose finest terrain level covers the observer. */
export function regionFor(regions: RegionInfo[], observer: Coordinates): RegionInfo | null {
  return regions.find((region) => manifestCovers(region.manifest, observer.lat, observer.lon)) ?? null;
}
