/** Mean earth radius in metres. */
export const EARTH_RADIUS = 6_371_000;
/** Standard terrestrial refraction coefficient. */
export const REFRACTION_K = 0.13;

const RAD = Math.PI / 180;

/**
 * Apparent drop of a distant point below the observer's tangent plane,
 * combining earth curvature and atmospheric refraction: d² / (2R'), R' = R / (1 - k).
 */
export function curvatureDrop(distance: number, k = REFRACTION_K, radius = EARTH_RADIUS): number {
  const effectiveRadius = radius / (1 - k);
  return (distance * distance) / (2 * effectiveRadius);
}

/** Elevation angle in degrees of a point at height h and distance d seen from height hObs. */
export function apparentElevation(height: number, distance: number, observerHeight: number, k = REFRACTION_K): number {
  if (distance <= 0) return height >= observerHeight ? 90 : -90;
  return Math.atan2(height - curvatureDrop(distance, k) - observerHeight, distance) / RAD;
}

/** Great-circle destination point. Bearing in degrees, distance in metres. */
export function destination(lat: number, lon: number, bearing: number, distance: number): { lat: number; lon: number } {
  const delta = distance / EARTH_RADIUS;
  const theta = bearing * RAD;
  const phi1 = lat * RAD;
  const lambda1 = lon * RAD;
  const sinPhi2 = Math.sin(phi1) * Math.cos(delta) + Math.cos(phi1) * Math.sin(delta) * Math.cos(theta);
  const phi2 = Math.asin(sinPhi2);
  const lambda2 = lambda1 + Math.atan2(
    Math.sin(theta) * Math.sin(delta) * Math.cos(phi1),
    Math.cos(delta) - Math.sin(phi1) * sinPhi2,
  );
  return { lat: phi2 / RAD, lon: lambda2 / RAD };
}
