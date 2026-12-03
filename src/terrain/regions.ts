import { haversineDistance } from '../geo/distance';
import type { Coordinates } from '../types';

export interface RegionInfo {
  id: string;
  name: string;
  center: { lat: number; lon: number };
  radiusKm: number;
  /** Base URL of the terrain pack, ending in a slash. */
  terrain: string;
  pois: string;
  /** Magnetic declination in degrees east (approximation for the region; TODO WMM). */
  declination: number;
  poiAttribution: string[];
}

export async function loadRegions(signal?: AbortSignal): Promise<RegionInfo[]> {
  const response = await fetch('/data/regions.json', { signal });
  if (!response.ok) throw new Error(`Regionsliste konnte nicht geladen werden (${response.status}).`);
  return (await response.json()) as RegionInfo[];
}

/** The region whose centre is closest, if the observer lies within its radius. */
export function regionFor(regions: RegionInfo[], observer: Coordinates): RegionInfo | null {
  let best: RegionInfo | null = null;
  let bestDistance = Infinity;
  for (const region of regions) {
    const distance = haversineDistance(observer, region.center);
    if (distance <= region.radiusKm * 1000 && distance < bestDistance) {
      best = region;
      bestDistance = distance;
    }
  }
  return best;
}
