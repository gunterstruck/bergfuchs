import { haversineDistance } from '../geo/distance';
import type { Peak, PoiKind } from '../types';
import type { HeightSampler } from './demSampler';
import type { Observer } from './horizonProfile';
import { targetVisibility } from './visibility';

export interface VisiblePoi {
  id: number | string;
  name: string;
  ele: number;
  kind: PoiKind;
  prominence?: number;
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

export function visiblePois(
  sampler: HeightSampler,
  observer: Observer,
  observerHeight: number,
  pois: Peak[],
  minDistance = 150,
): VisiblePoi[] {
  const result: VisiblePoi[] = [];
  for (const poi of pois) {
    const kind = poi.kind ?? 'peak';
    const distance = haversineDistance(observer, poi);
    if (distance < minDistance || distance > MAX_DISTANCE_BY_KIND[kind]) continue;
    const visibility = targetVisibility(sampler, observer, observerHeight, poi);
    if (!visibility.visible) continue;
    result.push({
      id: poi.id,
      name: poi.name,
      ele: poi.ele,
      kind,
      prominence: poi.prominence,
      bearing: visibility.bearing,
      distance: visibility.distance,
      elevation: visibility.elevation,
      clearance: visibility.clearance,
    });
  }
  return result;
}
