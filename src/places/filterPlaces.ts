import type { Coordinates, PlaceProjection, ReferencePlace } from '../types';
import { initialBearing } from '../geo/bearing';
import { haversineDistance } from '../geo/distance';
import { projectBearingToViewport } from '../geo/projection';

export function nearbyPlaces(
  places: ReferencePlace[],
  observer: Coordinates,
  maxDistanceMeters = 50_000,
): ReferencePlace[] {
  return places.filter((place) => haversineDistance(observer, place) <= maxDistanceMeters);
}

export function visiblePlaces(
  places: ReferencePlace[],
  observer: Coordinates,
  heading: number,
  horizontalFov: number,
  maxDistanceMeters = 50_000,
  limit = 8,
): PlaceProjection[] {
  return places
    .map((place) => {
      const distanceMeters = haversineDistance(observer, place);
      const bearing = initialBearing(observer, place);
      const projection = projectBearingToViewport(bearing, heading, horizontalFov);
      return { ...place, distanceMeters, bearing, ...projection };
    })
    .filter((place) => place.distanceMeters <= maxDistanceMeters && place.visible)
    .sort((left, right) => left.distanceMeters - right.distanceMeters)
    .slice(0, limit)
    .sort((left, right) => left.xPercent - right.xPercent);
}
