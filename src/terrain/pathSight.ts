/**
 * A path on the ground (a tour) seen from the observer: direction, apparent height and whether the
 * terrain in front hides each point. The camera draws visible stretches solid and hidden ones dashed.
 */
import { haversineDistance } from '../geo/distance';
import { initialBearing } from '../geo/bearing';
import type { HeightSampler } from './demSampler';
import { apparentElevation } from './geodesy';
import type { Observer } from './horizonProfile';
import { targetVisibility } from './visibility';

/** The line lies on the ground; a point counts as in sight if a person standing there (this tall, m) would be. */
export const PATH_PERSON = 2;
/** Points closer than this (m) are under your feet: no direction worth drawing. */
export const PATH_NEAR = 12;
/** Closer points count as visible: the terrain model knows nothing finer than the observer's own cell. */
const OPEN_NEAR = 40;

export interface PathSight {
  bearing: Float32Array;
  /** Apparent elevation angle in degrees (curvature and refraction); NaN where the terrain is unknown. */
  elevation: Float32Array;
  distance: Float32Array;
  /** 1 visible, 0 hidden by terrain in front. */
  visible: Uint8Array;
}

export function pathSight(sampler: HeightSampler, observer: Observer, observerHeight: number, lat: ArrayLike<number>, lon: ArrayLike<number>): PathSight {
  const count = lat.length;
  const sight: PathSight = {
    bearing: new Float32Array(count),
    elevation: new Float32Array(count),
    distance: new Float32Array(count),
    visible: new Uint8Array(count),
  };
  for (let i = 0; i < count; i += 1) {
    const point = { lat: lat[i], lon: lon[i] };
    const distance = haversineDistance(observer, point);
    const ground = sampler.heightAt(point.lat, point.lon, distance);
    sight.distance[i] = distance;
    sight.bearing[i] = initialBearing(observer, point);
    if (Number.isNaN(ground) || distance < PATH_NEAR) {
      sight.elevation[i] = Number.NaN;
      continue;
    }
    sight.elevation[i] = apparentElevation(ground, distance, observerHeight);
    const ele = ground + PATH_PERSON;
    if (distance < OPEN_NEAR) {
      sight.visible[i] = 1;
      continue;
    }
    // A point on the ground: only the last few percent in front of it are its own slope.
    const visibility = targetVisibility(sampler, observer, observerHeight, { ...point, ele }, {
      minDistance: 30,
      tolerance: 0.1,
      nearTargetFraction: 0.03,
      nearTargetMin: 35,
    });
    sight.visible[i] = visibility.visible ? 1 : 0;
  }
  return sight;
}
