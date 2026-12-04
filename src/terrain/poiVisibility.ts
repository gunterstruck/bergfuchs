import { haversineDistance } from '../geo/distance';
import type { Peak, PoiKind } from '../types';
import type { HeightSampler } from './demSampler';
import type { HorizonProfile, Observer } from './horizonProfile';
import { apparentElevation } from './geodesy';
import { initialBearing } from '../geo/bearing';
import { DEFAULT_VISIBILITY_OPTIONS, targetVisibility } from './visibility';

export interface VisiblePoi {
  id: number | string;
  name: string;
  lat: number;
  lon: number;
  source?: Peak['source'];
  ele: number;
  kind: PoiKind;
  prominence?: number;
  relief?: number;
  links?: number;
  bearing: number;
  distance: number;
  elevation: number;
  clearance: number;
}

/** Beyond these distances a point of that kind is not worth a label. */
export const MAX_DISTANCE_BY_KIND: Record<PoiKind, number> = {
  peak: 80_000,
  hill: 20_000,
  tower: 30_000,
  building: 15_000,
  castle: 12_000,
};

/**
 * How far a point is worth a label. Summits with a known relief (height above the lowest terrain
 * within 2 km) are labelled the farther the more they stand out: 40 m relief ~ 10 km, 200 m ~ 50 km,
 * 400 m and more ~ 100 km. Everything else uses the distance of its kind.
 */
export function maxLabelDistance(poi: Peak): number {
  // The user's own targets always get a label within the range of the label points.
  if (poi.source === 'own') return 100_000;
  const kind = poi.kind ?? 'peak';
  if ((kind === 'peak' || kind === 'hill') && poi.relief !== undefined) return Math.min(100_000, Math.max(8_000, poi.relief * 250));
  return MAX_DISTANCE_BY_KIND[kind];
}

/** A target this far below a skyline that lies in front of it is hidden for sure (no ray needed). */
const PREFILTER_MARGIN = 0.3;

/**
 * Cheap, conservative test against the 360° horizon: hidden if, at both azimuth samples around the
 * target's bearing, the skyline is formed by terrain clearly in front of the target (the last part
 * before the target is ignored, as in targetVisibility) and the target appears below the lower of
 * the two skyline elevations. Anything else is left to the exact ray.
 */
export function hiddenBehindSkyline(horizon: HorizonProfile, observer: Observer, observerHeight: number, poi: Peak, distance: number): boolean {
  if (!horizon.fullCircle) return false;
  const bearing = initialBearing(observer, poi);
  const position = ((((bearing - horizon.azimuthStart) % 360) + 360) % 360) / horizon.azimuthStep;
  const i0 = Math.floor(position) % horizon.count;
  const i1 = (i0 + 1) % horizon.count;
  const limit = distance - Math.max(DEFAULT_VISIBILITY_OPTIONS.nearTargetMin, distance * DEFAULT_VISIBILITY_OPTIONS.nearTargetFraction);
  if (!(horizon.distance[i0] < limit && horizon.distance[i1] < limit)) return false;
  const skyline = Math.min(horizon.elevation[i0], horizon.elevation[i1]);
  return apparentElevation(poi.ele, distance, observerHeight) < skyline - PREFILTER_MARGIN;
}

export function visiblePois(
  sampler: HeightSampler,
  observer: Observer,
  observerHeight: number,
  pois: Peak[],
  minDistance = 150,
  horizon?: HorizonProfile,
): VisiblePoi[] {
  const result: VisiblePoi[] = [];
  for (const poi of pois) {
    const kind = poi.kind ?? 'peak';
    const distance = haversineDistance(observer, poi);
    if (distance < minDistance || distance > maxLabelDistance(poi)) continue;
    if (horizon && hiddenBehindSkyline(horizon, observer, observerHeight, poi, distance)) continue;
    const visibility = targetVisibility(sampler, observer, observerHeight, poi);
    if (!visibility.visible) continue;
    result.push({
      id: poi.id,
      name: poi.name,
      lat: poi.lat,
      lon: poi.lon,
      source: poi.source,
      ele: poi.ele,
      kind,
      prominence: poi.prominence,
      relief: poi.relief,
      links: poi.links,
      bearing: visibility.bearing,
      distance: visibility.distance,
      elevation: visibility.elevation,
      clearance: visibility.clearance,
    });
  }
  return result;
}
