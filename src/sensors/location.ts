import type { Coordinates } from '../types';

export interface LocationReading extends Coordinates {
  accuracy: number;
  altitudeAccuracy: number | null;
  timestamp: number;
}

export function watchLocation(
  onReading: (reading: LocationReading) => void,
  onError: (message: string) => void,
): () => void {
  if (!navigator.geolocation) {
    onError('Dieser Browser unterstützt keine Standortabfrage.');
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
      }),
    (error) => {
      const messages: Record<number, string> = {
        1: 'Ohne Standort kann BergFuchs nicht wissen, welche Berge um dich herum stehen.',
        2: 'Dein Standort ist gerade nicht verfügbar.',
        3: 'Die Standortbestimmung hat zu lange gedauert. Bitte versuche es erneut.',
      };
      onError(messages[error.code] ?? 'Der Standort konnte nicht bestimmt werden.');
    },
    { enableHighAccuracy: true, maximumAge: 2_000, timeout: 20_000 },
  );

  return () => navigator.geolocation.clearWatch(watchId);
}
