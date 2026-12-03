import { initialBearing } from '../geo/bearing';
import { haversineDistance } from '../geo/distance';
import type { HeightSampler } from './demSampler';
import { DEFAULT_HORIZON_OPTIONS, RayPath, stepAt, type HorizonOptions, type Observer } from './horizonProfile';

export interface PointTarget {
  lat: number;
  lon: number;
  /** Height of the labelled point (summit or top of structure) in metres. */
  ele: number;
}

export interface TargetVisibility {
  visible: boolean;
  bearing: number;
  distance: number;
  /** Apparent elevation angle of the target in degrees (curvature + refraction). */
  elevation: number;
  /** Target elevation minus the highest terrain in front of it (degrees); negative = hidden. */
  clearance: number;
}

export interface VisibilityOptions {
  /** Allowed amount the target may sit below the terrain in front of it (degrees). */
  tolerance: number;
  /** Terrain within this fraction of the distance in front of the target is ignored (its own flank). */
  nearTargetFraction: number;
  nearTargetMin: number;
}

export const DEFAULT_VISIBILITY_OPTIONS: VisibilityOptions = {
  tolerance: 0.05,
  // A broad summit can hide behind its own shoulder; that is still "the mountain".
  nearTargetFraction: 0.08,
  nearTargetMin: 300,
};

const RAD = Math.PI / 180;

/** Casts a ray towards a target and checks if terrain in front of it hides it. */
export function targetVisibility(
  sampler: HeightSampler,
  observer: Observer,
  observerHeight: number,
  target: PointTarget,
  partial: Partial<VisibilityOptions & HorizonOptions> = {},
): TargetVisibility {
  const options = { ...DEFAULT_HORIZON_OPTIONS, ...DEFAULT_VISIBILITY_OPTIONS, ...partial };
  const distance = haversineDistance(observer, target);
  const bearing = initialBearing(observer, target);
  const effectiveRadius2 = (2 * 6_371_000) / (1 - options.refraction);
  const targetTan = (target.ele - (distance * distance) / effectiveRadius2 - observerHeight) / Math.max(distance, 1);
  const limit = distance - Math.max(options.nearTargetMin, distance * options.nearTargetFraction);
  let maxTan = -Infinity;
  if (limit > options.minDistance) {
    const path = new RayPath(observer.lat, observer.lon, bearing, limit, options.knotSpacing);
    const point = { lat: 0, lon: 0 };
    for (let d = options.minDistance; d <= limit; d += stepAt(d, options)) {
      path.at(d, point);
      const h = sampler.heightAt(point.lat, point.lon, d);
      if (Number.isNaN(h)) continue;
      const tan = (h - (d * d) / effectiveRadius2 - observerHeight) / d;
      if (tan > maxTan) maxTan = tan;
    }
  }
  const elevation = Math.atan(targetTan) / RAD;
  const clearance = maxTan === -Infinity ? 90 : elevation - Math.atan(maxTan) / RAD;
  return { visible: clearance >= -options.tolerance, bearing, distance, elevation, clearance };
}
