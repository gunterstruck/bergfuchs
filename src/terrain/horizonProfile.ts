import type { HeightSampler } from './demSampler';
import { curvatureDrop, destination, REFRACTION_K } from './geodesy';

export interface HorizonOptions {
  /** First azimuth in degrees (inclusive). */
  azimuthStart: number;
  /** Covered azimuth range in degrees (360 = full panorama). */
  azimuthSpan: number;
  azimuthStep: number;
  /** Start of each ray; skips the DEM cell the observer stands in. */
  minDistance: number;
  maxDistance: number;
  eyeHeight: number;
  refraction: number;
  /** Sample step = clamp(distance * stepFactor, minStep, maxStep). */
  stepFactor: number;
  minStep: number;
  maxStep: number;
  /** Spacing of exact great-circle points; samples in between are interpolated. */
  knotSpacing: number;
  /** Upper bound of terrain heights; lets rays stop once nothing can rise above the skyline. */
  maxTerrainHeight: number;
  maxRidgesPerRay: number;
  /** A silhouette counts as an inner ridge if the terrain behind it reappears at least this much farther away. */
  ridgeDepthRatio: number;
  ridgeDepthMin: number;
  /** Ridges closer than this to the skyline (degrees) are dropped. */
  ridgeMinSeparation: number;
  /** Linking of ridge points between neighbouring rays. */
  ridgeLinkElevation: number;
  ridgeLinkDistanceRatio: number;
  ridgeMinPoints: number;
}

export const DEFAULT_HORIZON_OPTIONS: HorizonOptions = {
  azimuthStart: 0,
  azimuthSpan: 360,
  azimuthStep: 0.1,
  minDistance: 60,
  maxDistance: 150_000,
  eyeHeight: 1.6,
  refraction: REFRACTION_K,
  stepFactor: 0.004,
  minStep: 12,
  maxStep: 250,
  knotSpacing: 2_000,
  maxTerrainHeight: 4_810,
  maxRidgesPerRay: 4,
  ridgeDepthRatio: 1.25,
  ridgeDepthMin: 150,
  ridgeMinSeparation: 0.15,
  ridgeLinkElevation: 0.3,
  ridgeLinkDistanceRatio: 0.25,
  ridgeMinPoints: 6,
};

export interface Observer {
  lat: number;
  lon: number;
}

/** Ridge polyline as flat triples [azimuth, elevation, distance, ...]; azimuth is unwrapped. */
export type RidgeLine = Float32Array;

export interface HorizonProfile {
  lat: number;
  lon: number;
  azimuthStart: number;
  azimuthStep: number;
  count: number;
  /** True if the profile covers the full circle (index wraps around). */
  fullCircle: boolean;
  /** Skyline elevation angle per azimuth in degrees. */
  elevation: Float32Array;
  /** Distance of the skyline point per azimuth in metres. */
  distance: Float32Array;
  ridges: RidgeLine[];
  groundHeight: number;
  observerHeight: number;
}

const RAD = Math.PI / 180;

/** Pre-computed great-circle knots along a ray for cheap interpolation. */
export class RayPath {
  private readonly lats: Float64Array;
  private readonly lons: Float64Array;

  constructor(lat: number, lon: number, azimuth: number, maxDistance: number, private readonly spacing: number) {
    const count = Math.ceil(maxDistance / spacing) + 2;
    this.lats = new Float64Array(count);
    this.lons = new Float64Array(count);
    for (let i = 0; i < count; i += 1) {
      const point = destination(lat, lon, azimuth, i * spacing);
      this.lats[i] = point.lat;
      this.lons[i] = point.lon;
    }
  }

  at(distance: number, out: { lat: number; lon: number }): void {
    const position = distance / this.spacing;
    const index = Math.min(Math.floor(position), this.lats.length - 2);
    const t = position - index;
    out.lat = this.lats[index] + (this.lats[index + 1] - this.lats[index]) * t;
    out.lon = this.lons[index] + (this.lons[index + 1] - this.lons[index]) * t;
  }
}

export function stepAt(distance: number, options: Pick<HorizonOptions, 'stepFactor' | 'minStep' | 'maxStep'>): number {
  return Math.min(options.maxStep, Math.max(options.minStep, distance * options.stepFactor));
}

interface RayResult {
  skyTan: number;
  skyDistance: number;
  ridgeTan: number[];
  ridgeDistance: number[];
}

/** Marches one ray and returns the skyline point plus inner ridge silhouettes. */
export function castRay(
  sampler: HeightSampler,
  observer: Observer,
  observerHeight: number,
  azimuth: number,
  options: HorizonOptions,
): RayResult {
  const path = new RayPath(observer.lat, observer.lon, azimuth, options.maxDistance, options.knotSpacing);
  const point = { lat: 0, lon: 0 };
  const effectiveRadius2 = (2 * 6_371_000) / (1 - options.refraction);
  let runMax = -Infinity;
  let runDistance = options.minDistance;
  let visible = false;
  let lastVisibleTan = 0;
  let lastVisibleDistance = 0;
  let pendingTan = Number.NaN;
  let pendingDistance = 0;
  const candidates: { tan: number; distance: number; jump: number }[] = [];

  for (let d = options.minDistance; d <= options.maxDistance; d += stepAt(d, options)) {
    const drop = (d * d) / effectiveRadius2;
    if (runMax > -Infinity && (options.maxTerrainHeight - drop - observerHeight) / d < runMax) break;
    path.at(d, point);
    const h = sampler.heightAt(point.lat, point.lon, d);
    if (Number.isNaN(h)) continue;
    const tan = (h - drop - observerHeight) / d;
    if (tan >= runMax) {
      if (!visible && !Number.isNaN(pendingTan)) {
        if (d > pendingDistance * options.ridgeDepthRatio + options.ridgeDepthMin) {
          candidates.push({ tan: pendingTan, distance: pendingDistance, jump: d / pendingDistance });
        }
        pendingTan = Number.NaN;
      }
      runMax = tan;
      runDistance = d;
      visible = true;
      lastVisibleTan = tan;
      lastVisibleDistance = d;
    } else if (visible) {
      pendingTan = lastVisibleTan;
      pendingDistance = lastVisibleDistance;
      visible = false;
    }
  }

  const skyElevation = Math.atan(runMax) / RAD;
  const kept = candidates
    .filter((ridge) => skyElevation - Math.atan(ridge.tan) / RAD >= options.ridgeMinSeparation)
    .sort((a, b) => b.jump - a.jump)
    .slice(0, options.maxRidgesPerRay);
  return {
    skyTan: runMax,
    skyDistance: runDistance,
    ridgeTan: kept.map((ridge) => ridge.tan),
    ridgeDistance: kept.map((ridge) => ridge.distance),
  };
}

/** Links per-ray ridge points into polylines. */
export function linkRidges(
  azimuthStart: number,
  azimuthStep: number,
  perRay: { elevation: number[]; distance: number[] }[],
  options: Pick<HorizonOptions, 'ridgeLinkElevation' | 'ridgeLinkDistanceRatio' | 'ridgeMinPoints'>,
): RidgeLine[] {
  const lines: number[][] = [];
  let open: { line: number[]; elevation: number; distance: number }[] = [];
  for (let i = 0; i < perRay.length; i += 1) {
    const azimuth = azimuthStart + i * azimuthStep;
    const { elevation, distance } = perRay[i];
    const next: typeof open = [];
    const used = new Set<number>();
    for (let k = 0; k < elevation.length; k += 1) {
      let best = -1;
      let bestScore = Infinity;
      for (let j = 0; j < open.length; j += 1) {
        if (used.has(j)) continue;
        const dEl = Math.abs(open[j].elevation - elevation[k]);
        const dRatio = Math.abs(open[j].distance - distance[k]) / Math.max(open[j].distance, distance[k]);
        if (dEl > options.ridgeLinkElevation || dRatio > options.ridgeLinkDistanceRatio) continue;
        const score = dEl / options.ridgeLinkElevation + dRatio / options.ridgeLinkDistanceRatio;
        if (score < bestScore) {
          bestScore = score;
          best = j;
        }
      }
      const line = best >= 0 ? open[best].line : [];
      if (best >= 0) used.add(best);
      else lines.push(line);
      line.push(azimuth, elevation[k], distance[k]);
      next.push({ line, elevation: elevation[k], distance: distance[k] });
    }
    open = next;
  }
  return lines.filter((line) => line.length / 3 >= options.ridgeMinPoints).map((line) => Float32Array.from(line));
}

/** Computes skyline and inner ridges by ray casting over the DEM. */
export function computeHorizon(
  sampler: HeightSampler,
  observer: Observer,
  partial: Partial<HorizonOptions> = {},
): HorizonProfile {
  const options = { ...DEFAULT_HORIZON_OPTIONS, ...partial };
  const groundHeight = sampler.heightAt(observer.lat, observer.lon, 0);
  if (Number.isNaN(groundHeight)) throw new RangeError('Keine Höhendaten am Standort.');
  const observerHeight = groundHeight + options.eyeHeight;
  const count = Math.round(options.azimuthSpan / options.azimuthStep);
  const elevation = new Float32Array(count);
  const distance = new Float32Array(count);
  const perRay: { elevation: number[]; distance: number[] }[] = [];
  for (let i = 0; i < count; i += 1) {
    const azimuth = options.azimuthStart + i * options.azimuthStep;
    const ray = castRay(sampler, observer, observerHeight, azimuth, options);
    elevation[i] = Math.atan(ray.skyTan) / RAD;
    distance[i] = ray.skyDistance;
    perRay.push({ elevation: ray.ridgeTan.map((tan) => Math.atan(tan) / RAD), distance: ray.ridgeDistance });
  }
  return {
    lat: observer.lat,
    lon: observer.lon,
    azimuthStart: options.azimuthStart,
    azimuthStep: options.azimuthStep,
    count,
    fullCircle: Math.abs(options.azimuthSpan - 360) < 1e-9,
    elevation,
    distance,
    ridges: linkRidges(options.azimuthStart, options.azimuthStep, perRay, options),
    groundHeight,
    observerHeight,
  };
}

/** Skyline elevation at an arbitrary azimuth (linear interpolation, wraps for full circle). NaN outside. */
export function skylineAt(profile: HorizonProfile, azimuth: number): number {
  return sampleProfile(profile, profile.elevation, azimuth);
}

export function skylineDistanceAt(profile: HorizonProfile, azimuth: number): number {
  return sampleProfile(profile, profile.distance, azimuth);
}

function sampleProfile(profile: HorizonProfile, values: Float32Array, azimuth: number): number {
  let offset = azimuth - profile.azimuthStart;
  if (profile.fullCircle) offset = ((offset % 360) + 360) % 360;
  const position = offset / profile.azimuthStep;
  const i0 = Math.floor(position);
  const t = position - i0;
  const n = profile.count;
  if (profile.fullCircle) {
    const a = values[((i0 % n) + n) % n];
    const b = values[(((i0 + 1) % n) + n) % n];
    return a + (b - a) * t;
  }
  if (i0 < 0 || i0 >= n - 1) return i0 === n - 1 && t === 0 ? values[n - 1] : Number.NaN;
  return values[i0] + (values[i0 + 1] - values[i0]) * t;
}

export { curvatureDrop };
