/**
 * The local frame of the tour flight: metres east and north of a centre point.
 * East is measured along the parallel of the point itself (a sinusoidal projection around the
 * centre meridian), which keeps distances right to well under a percent within ±60 km.
 * The 3D scene uses x = east, y = height, z = −north (three.js: y up, the camera looks along −z).
 */
import { EARTH_RADIUS, REFRACTION_K } from '../terrain/geodesy';

const RAD = Math.PI / 180;
const METERS_PER_DEGREE = EARTH_RADIUS * RAD;

export interface GeoPoint {
  lat: number;
  lon: number;
}

export function toLocal(center: GeoPoint, lat: number, lon: number): { east: number; north: number } {
  return {
    east: (lon - center.lon) * METERS_PER_DEGREE * Math.cos(lat * RAD),
    north: (lat - center.lat) * METERS_PER_DEGREE,
  };
}

export function fromLocal(center: GeoPoint, east: number, north: number): GeoPoint {
  const lat = center.lat + north / METERS_PER_DEGREE;
  return { lat, lon: center.lon + east / (METERS_PER_DEGREE * Math.cos(lat * RAD)) };
}

/**
 * Earth curvature with refraction, as in the panorama: a point at horizontal distance d lies
 * d² · CURVATURE below the observer's level. The 3D view applies it per vertex relative to the
 * camera, so distant ranges sink below the horizon as they do outside.
 */
export const CURVATURE = (1 - REFRACTION_K) / (2 * EARTH_RADIUS);
