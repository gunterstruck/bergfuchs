import type { Coordinates } from '../types';

export interface LocationReading extends Coordinates {
  accuracy: number;
  altitudeAccuracy: number | null;
  timestamp: number;
  /** m/s and degrees from north while moving, if the device gives them (bike mode). */
  speed?: number | null;
  heading?: number | null;
}

export function watchLocation(
  onReading: (reading: LocationReading) => void,
  /** code: 1 denied, 2 unavailable, 3 timeout (the watch keeps trying after 2 and 3). */
  onError: (message: string, code: number) => void,
): () => void {
  if (!navigator.geolocation) {
    onError('Dieser Browser unterstützt keine Standortabfrage.', 0);
    return () => undefined;
  }

  const watchId = navigator.geolocation.watchPosition(
    ({ coords, timestamp }) =>
      onReading({
        lat: coords.latitude,
        lon: coords.longitude,
        altitude: coords.altitude,
        accuracy: coords.accuracy,
        altitudeAccuracy: coords.altitudeAccuracy,
        timestamp,
        speed: coords.speed,
        heading: coords.heading,
      }),
    (error) => {
      const messages: Record<number, string> = {
        1: 'Ohne Standort kann BergFuchs nicht wissen, welche Berge um dich herum stehen.',
        2: 'Dein Standort ist gerade nicht verfügbar.',
        3: 'Die Standortbestimmung hat zu lange gedauert. Bitte versuche es erneut.',
      };
      onError(messages[error.code] ?? 'Der Standort konnte nicht bestimmt werden.', error.code);
    },
    { enableHighAccuracy: true, maximumAge: 2_000, timeout: 20_000 },
  );

  return () => navigator.geolocation.clearWatch(watchId);
}
