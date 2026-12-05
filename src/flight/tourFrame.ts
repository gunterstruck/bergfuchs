/**
 * The landscape around a tour: where its grid is centred, how large the fine part is, and the view
 * over the whole tour. A short hike gets the 30 m grid of the height pack; a long ride a coarser one,
 * so that every tour keeps about the same number of points (and runs on the same phones).
 */
import { toLocal, type GeoPoint } from './localFrame';
import { gridLines, type GridLayout } from './terrainMesh';
import { ORBIT_LIMITS, type OrbitState } from './orbit';

export const FRAME = {
  /** The fine part reaches at least this far from the centre (m)… */
  minHalf: 6_500,
  /** …and this far beyond the tour. */
  margin: 4_000,
  /** Grid lines across the fine part at most (13 km at 30 m). */
  fineLines: 440,
  finest: 30,
  growth: 0.025,
  /** Ranges beyond the fine part, for the far view. */
  beyond: 38_000,
  minOuter: 45_000,
};

export interface TourFrame {
  center: GeoPoint;
  layout: GridLayout;
  /** Farthest tour point from the centre (m). */
  radius: number;
}

export function tourFrame(points: readonly GeoPoint[]): TourFrame {
  if (!points.length) throw new Error('Die Tour hat keine Punkte.');
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const point of points) {
    minLat = Math.min(minLat, point.lat);
    maxLat = Math.max(maxLat, point.lat);
    minLon = Math.min(minLon, point.lon);
    maxLon = Math.max(maxLon, point.lon);
  }
  const center = { lat: (minLat + maxLat) / 2, lon: (minLon + maxLon) / 2 };
  let east = 0;
  let north = 0;
  let radius = 0;
  for (const point of points) {
    const local = toLocal(center, point.lat, point.lon);
    east = Math.max(east, Math.abs(local.east));
    north = Math.max(north, Math.abs(local.north));
    radius = Math.max(radius, Math.hypot(local.east, local.north));
  }
  const halfEast = Math.ceil(Math.max(FRAME.minHalf, east + FRAME.margin) / 10) * 10;
  const halfNorth = Math.ceil(Math.max(FRAME.minHalf, north + FRAME.margin) / 10) * 10;
  const spacing = Math.max(FRAME.finest, Math.ceil((2 * Math.max(halfEast, halfNorth)) / FRAME.fineLines / 10) * 10);
  const outer = Math.max(FRAME.minOuter, Math.max(halfEast, halfNorth) + FRAME.beyond);
  return { center, layout: { halfEast, halfNorth, spacing, outer, growth: FRAME.growth }, radius };
}

/** Number of grid points of a layout (the vertex count of the landscape). */
export function gridPoints(layout: GridLayout): number {
  const across = (half: number) => gridLines(half, layout.spacing, layout.outer, layout.growth).length;
  return across(layout.halfEast) * across(layout.halfNorth);
}

/**
 * The compass direction in which the land around the centre is highest on average: looking that
 * way, mountains stand behind the tour (in flat land any direction will do).
 */
export function mountainHeading(ground: (x: number, z: number) => number, distance = 9_000): number {
  let best = 200;
  let highest = -Infinity;
  for (let heading = 0; heading < 360; heading += 15) {
    let sum = 0;
    for (const step of [0.5, 0.75, 1, 1.25, 1.5]) {
      for (const spread of [-12, 0, 12]) {
        const h = ((heading + spread) * Math.PI) / 180;
        sum += ground(Math.sin(h) * distance * step, -Math.cos(h) * distance * step);
      }
    }
    // A slight preference for looking south (side light from the west-south-west, as in the panorama).
    const score = sum / 15 + 40 * Math.cos(((heading - 200) * Math.PI) / 180);
    if (score > highest) {
      highest = score;
      best = heading;
    }
  }
  return best;
}

/** The view over the whole tour: the centre in the middle, looking towards the mountains. */
export function overviewState(frame: TourFrame, ground: (x: number, z: number) => number, heading = mountainHeading(ground), aspect = 1.6): OrbitState {
  // In portrait the width limits the picture: farther back, so the tour fits from side to side.
  const narrow = aspect < 1 ? Math.max(1, 0.85 / aspect) : 1;
  const distance = Math.min(ORBIT_LIMITS.maxDistance * 0.8, Math.max(2_500, (frame.radius / Math.tan((25 * Math.PI) / 180)) * 1.35 * narrow));
  return { target: { x: 0, y: ground(0, 0), z: 0 }, heading, pitch: 38, distance };
}
