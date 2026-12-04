import { initialBearing } from '../geo/bearing';
import { haversineDistance } from '../geo/distance';
import type { HeightSampler } from './demSampler';
import { EARTH_RADIUS } from './geodesy';
import { DEFAULT_HORIZON_OPTIONS, RayPath, stepAt, type HorizonOptions, type Observer } from './horizonProfile';

const RAD = Math.PI / 180;
const METERS_PER_DEGREE = 111_320;

export interface RayHit {
  lat: number;
  lon: number;
  /** Distance from the observer along the ground (m). */
  distance: number;
  /** Terrain height at the hit (m). */
  height: number;
}

/**
 * Where a line of sight (azimuth, elevation in degrees, as seen in the camera image) first meets the
 * terrain, with earth curvature and refraction as in the horizon. Null if it runs into the sky.
 */
export function rayHit(
  sampler: HeightSampler,
  observer: Observer,
  observerHeight: number,
  azimuth: number,
  elevation: number,
  maxDistance: number,
  partial: Partial<HorizonOptions> = {},
): RayHit | null {
  const options = { ...DEFAULT_HORIZON_OPTIONS, ...partial };
  const effectiveRadius2 = (2 * EARTH_RADIUS) / (1 - options.refraction);
  const rayTan = Math.tan(elevation * RAD);
  const path = new RayPath(observer.lat, observer.lon, azimuth, maxDistance, options.knotSpacing);
  const point = { lat: 0, lon: 0 };
  /** Terrain angle minus ray angle at distance d (as tangents); positive where the ray is blocked. */
  const excess = (d: number): number => {
    path.at(d, point);
    const h = sampler.heightAt(point.lat, point.lon, d);
    return Number.isNaN(h) ? Number.NaN : (h - (d * d) / effectiveRadius2 - observerHeight) / d - rayTan;
  };
  let previous = options.minDistance;
  for (let d = options.minDistance; d <= maxDistance; d += stepAt(d, options)) {
    const value = excess(d);
    if (Number.isNaN(value)) continue;
    if (value >= 0) {
      // Bisect between the last free sample and this one.
      let lo = previous;
      let hi = d;
      for (let i = 0; i < 12 && hi - lo > 2; i += 1) {
        const mid = (lo + hi) / 2;
        if (excess(mid) >= 0) hi = mid;
        else lo = mid;
      }
      path.at(hi, point);
      return { lat: point.lat, lon: point.lon, distance: hi, height: sampler.heightAt(point.lat, point.lon, hi) };
    }
    previous = d;
  }
  return null;
}

/** Highest terrain within `radius` metres of a point: coarse grid, then a finer one around the best. */
export function highestNear(sampler: HeightSampler, lat: number, lon: number, radius: number): { lat: number; lon: number; height: number } {
  const mLon = METERS_PER_DEGREE * Math.cos(lat * RAD);
  let best = { lat, lon, height: sampler.heightAt(lat, lon, 0) };
  const scan = (centerLat: number, centerLon: number, spacing: number, steps: number, limit: number) => {
    for (let i = -steps; i <= steps; i += 1) {
      for (let j = -steps; j <= steps; j += 1) {
        const north = i * spacing;
        const east = j * spacing;
        const candidateLat = centerLat + north / METERS_PER_DEGREE;
        const candidateLon = centerLon + east / mLon;
        if (Math.hypot((candidateLat - lat) * METERS_PER_DEGREE, (candidateLon - lon) * mLon) > limit) continue;
        const height = sampler.heightAt(candidateLat, candidateLon, 0);
        if (height > best.height) best = { lat: candidateLat, lon: candidateLon, height };
      }
    }
  };
  const spacing = Math.max(5, radius / 12);
  scan(lat, lon, spacing, Math.ceil(radius / spacing), radius);
  scan(best.lat, best.lon, spacing / 4, 4, radius + spacing);
  return best;
}

/** Lowest terrain within `radius` metres, on a grid of about `spacing` metres. */
export function lowestNear(sampler: HeightSampler, lat: number, lon: number, radius: number, spacing = 100): number {
  const mLon = METERS_PER_DEGREE * Math.cos(lat * RAD);
  const steps = Math.ceil(radius / spacing);
  let lowest = Infinity;
  for (let i = -steps; i <= steps; i += 1) {
    for (let j = -steps; j <= steps; j += 1) {
      if (Math.hypot(i, j) * spacing > radius) continue;
      const height = sampler.heightAt(lat + (i * spacing) / METERS_PER_DEGREE, lon + (j * spacing) / mLon, 0);
      if (height < lowest) lowest = height;
    }
  }
  return lowest;
}

export interface LocatedPoint {
  lat: number;
  lon: number;
  /** Height of the point (m), the summit height if snapped. */
  ele: number;
  /** Height above the lowest terrain within 2 km (m), the measure the labels use for summits. */
  relief: number;
  distance: number;
  bearing: number;
  /** True if the point was moved to the highest terrain near the tapped spot. */
  snapped: boolean;
}

function describePoint(sampler: HeightSampler, observer: Observer, lat: number, lon: number, ele: number, snapped: boolean): LocatedPoint {
  const low = lowestNear(sampler, lat, lon, 2_000);
  return {
    lat,
    lon,
    ele,
    relief: Number.isFinite(low) ? Math.max(0, ele - low) : 0,
    distance: haversineDistance(observer, { lat, lon }),
    bearing: initialBearing(observer, { lat, lon }),
    snapped,
  };
}

/** Step of the sideways search for the silhouette top (degrees) and how far it may go. */
const SEARCH_STEP = 0.1;
const SEARCH_SPAN = 1.5;

/**
 * Topmost visible terrain along one azimuth within a distance band, as a tangent of the apparent
 * elevation; -Infinity if nearer terrain hides the whole band.
 */
function bandTop(
  sampler: HeightSampler,
  observer: Observer,
  observerHeight: number,
  azimuth: number,
  bandStart: number,
  bandEnd: number,
  options: HorizonOptions,
): { tan: number; lat: number; lon: number; distance: number } {
  const effectiveRadius2 = (2 * EARTH_RADIUS) / (1 - options.refraction);
  const path = new RayPath(observer.lat, observer.lon, azimuth, bandEnd, options.knotSpacing);
  const point = { lat: 0, lon: 0 };
  let nearMax = -Infinity;
  const best = { tan: -Infinity, lat: 0, lon: 0, distance: 0 };
  for (let d = options.minDistance; d <= bandEnd; d += stepAt(d, options)) {
    path.at(d, point);
    const h = sampler.heightAt(point.lat, point.lon, d);
    if (Number.isNaN(h)) continue;
    const tan = (h - (d * d) / effectiveRadius2 - observerHeight) / d;
    if (d < bandStart) nearMax = Math.max(nearMax, tan);
    else if (tan > best.tan) Object.assign(best, { tan, lat: point.lat, lon: point.lon, distance: d });
  }
  return best.tan > nearMax ? best : { ...best, tan: -Infinity };
}

/**
 * The summit the user tapped in the camera image.
 *
 * 1. Line of sight into the terrain. A tap a little above the silhouette (finger, compass error)
 *    runs into the sky; then it is lowered in steps of 0.15° up to 1°.
 * 2. Around that hit, the silhouette of the same hill is followed sideways (up to 1.5°) to its top:
 *    the visible terrain point with the largest elevation angle, within a distance band around the
 *    hit, so a higher ridge far behind is not taken instead.
 * 3. The point is moved to the highest terrain within a short radius (the top seen from the side
 *    lies slightly in front of the real summit).
 *
 * Null if the line of sight finds no terrain.
 */
export function locateTappedSummit(
  sampler: HeightSampler,
  observer: Observer,
  observerHeight: number,
  azimuth: number,
  elevation: number,
  maxDistance: number,
): LocatedPoint | null {
  const options = DEFAULT_HORIZON_OPTIONS;
  let hit: RayHit | null = null;
  for (let lowered = 0; lowered <= 1.0001 && !hit; lowered += 0.15) {
    hit = rayHit(sampler, observer, observerHeight, azimuth, elevation - lowered, maxDistance);
  }
  if (!hit) return null;
  const bandStart = Math.max(options.minDistance, hit.distance - Math.max(300, hit.distance * 0.2));
  const bandEnd = Math.min(maxDistance, hit.distance + Math.max(600, hit.distance * 0.25));
  const steps = Math.round(SEARCH_SPAN / SEARCH_STEP);
  const tops = new Map<number, ReturnType<typeof bandTop>>();
  const top = (k: number) => {
    let value = tops.get(k);
    if (!value) {
      value = bandTop(sampler, observer, observerHeight, azimuth + k * SEARCH_STEP, bandStart, bandEnd, options);
      tops.set(k, value);
    }
    return value;
  };
  // Climb along the silhouette from the tapped azimuth to its nearest top.
  let k = 0;
  for (;;) {
    const here = top(k).tan;
    const left = k > -steps ? top(k - 1).tan : -Infinity;
    const right = k < steps ? top(k + 1).tan : -Infinity;
    if (left > here && left >= right) k -= 1;
    else if (right > here) k += 1;
    else break;
  }
  const silhouette = top(k);
  const start = silhouette.tan === -Infinity ? { lat: hit.lat, lon: hit.lon, distance: hit.distance } : silhouette;
  const summit = highestNear(sampler, start.lat, start.lon, Math.min(300, Math.max(60, start.distance * 0.01)));
  return describePoint(sampler, observer, summit.lat, summit.lon, summit.height, true);
}

/**
 * A point at a known position (where the user stands, or a spot tapped on the map), with the terrain
 * height there. With snapRadius it moves to the highest terrain within that many metres.
 */
export function locatePosition(sampler: HeightSampler, observer: Observer, lat: number, lon: number, snapRadius = 0): LocatedPoint | null {
  const height = sampler.heightAt(lat, lon, 0);
  if (Number.isNaN(height)) return null;
  if (snapRadius > 0) {
    const top = highestNear(sampler, lat, lon, snapRadius);
    return describePoint(sampler, observer, top.lat, top.lon, top.height, true);
  }
  return describePoint(sampler, observer, lat, lon, height, false);
}
