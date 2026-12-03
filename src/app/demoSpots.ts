/** Desk demo locations: no camera or sensors needed, the DEM landscape is drawn instead. */
export interface DemoSpot {
  id: string;
  label: string;
  lat: number;
  lon: number;
  heading: number;
}

export const DEMO_SPOTS: DemoSpot[] = [
  { id: 'garmisch', label: 'Garmisch · Ortsmitte', lat: 47.4925, lon: 11.0957, heading: 207 },
  { id: 'wank', label: 'Garmisch · Wank', lat: 47.5085, lon: 11.1428, heading: 228 },
  { id: 'essen', label: 'Essen-Süd · Neue Isenburg', lat: 51.410278, lon: 7.031111, heading: 335 },
  { id: 'hattingen', label: 'Hattingen · Isenberg', lat: 51.386111, lon: 7.149444, heading: 50 },
  { id: 'velbert', label: 'Velbert · Blick nach Essen', lat: 51.3325, lon: 7.0480, heading: 349 },
  { id: 'feldberg', label: 'Schwarzwald · Feldberg', lat: 47.8740, lon: 8.0047, heading: 225 },
  { id: 'brocken', label: 'Harz · Brocken', lat: 51.7991, lon: 10.6156, heading: 180 },
  { id: 'muenchen', label: 'München · Olympiaberg', lat: 48.1693, lon: 11.5525, heading: 190 },
];

export function demoSpot(id: string | null): DemoSpot {
  return DEMO_SPOTS.find((spot) => spot.id === id) ?? DEMO_SPOTS[0];
}
