import { haversineDistance } from '../geo/distance';
import { initialBearing } from '../geo/bearing';
import type { HeightSampler } from './demSampler';
import { curvatureDrop } from './geodesy';
import { DEFAULT_HORIZON_OPTIONS, RayPath, type Observer } from './horizonProfile';
import type { PointTarget } from './visibility';

/**
 * Terrain section from the observer to a target, as seen along the line of sight: heights are
 * lowered by earth curvature and refraction, so the line of sight is a straight line from
 * (0, observerHeight) to (distance, targetHeight).
 */
export interface TerrainSection {
  /** Distance from the observer per sample (m). */
  distance: Float32Array;
  /** Terrain height minus curvature drop per sample (m); NaN where there is no data. */
  height: Float32Array;
  observerHeight: number;
  /** Target top minus curvature drop (m). */
  targetHeight: number;
  total: number;
}

export function terrainSection(sampler: HeightSampler, observer: Observer, observerHeight: number, target: PointTarget, samples = 200): TerrainSection {
  const total = haversineDistance(observer, target);
  const bearing = initialBearing(observer, target);
  const path = new RayPath(observer.lat, observer.lon, bearing, total, DEFAULT_HORIZON_OPTIONS.knotSpacing);
  const distance = new Float32Array(samples + 1);
  const height = new Float32Array(samples + 1);
  const point = { lat: 0, lon: 0 };
  for (let i = 0; i <= samples; i += 1) {
    const d = (total * i) / samples;
    path.at(d, point);
    distance[i] = d;
    height[i] = sampler.heightAt(point.lat, point.lon, d) - curvatureDrop(d);
  }
  return { distance, height, observerHeight, targetHeight: target.ele - curvatureDrop(total), total };
}
