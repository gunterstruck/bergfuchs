import type { Coordinates, Peak, PeakProjection } from '../types';
import { initialBearing } from '../geo/bearing';
import { haversineDistance } from '../geo/distance';
import { projectBearingToViewport } from '../geo/projection';

export function nearbyPeaks(
  peaks: Peak[],
  observer: Coordinates,
  maxDistanceMeters = 50_000,
): Peak[] {
  return peaks.filter((peak) => haversineDistance(observer, peak) <= maxDistanceMeters);
}

export function visiblePeaks(
  peaks: Peak[],
  observer: Coordinates,
  heading: number,
  horizontalFov: number,
  maxDistanceMeters = 50_000,
  limit = 12,
): PeakProjection[] {
  return peaks
    .map((peak) => {
      const distanceMeters = haversineDistance(observer, peak);
      const bearing = initialBearing(observer, peak);
      const projection = projectBearingToViewport(bearing, heading, horizontalFov);
      return { ...peak, distanceMeters, bearing, ...projection };
    })
    .filter((peak) => peak.distanceMeters <= maxDistanceMeters && peak.visible)
    .sort((left, right) => {
      const leftScore = (left.prominence ?? left.ele * 0.2) - left.distanceMeters / 120;
      const rightScore = (right.prominence ?? right.ele * 0.2) - right.distanceMeters / 120;
      return rightScore - leftScore;
    })
    .slice(0, limit)
    .sort((left, right) => left.xPercent - right.xPercent);
}
