/**
 * Which points of a tour the camera image needs: dense near the viewer, sparse far away, nothing
 * beyond the range in which a line on the ground is still worth drawing.
 */
import { haversineDistance } from '../geo/distance';
import type { TourGeometry } from './tour';

/** Farthest tour point drawn in the camera image (m): farther, the line is thinner than a hair. */
export const SIGHT_RANGE = 30_000;
/** Most points sent to the worker; a tour that winds around the viewer gets sparser steps. */
export const MAX_SIGHT_POINTS = 2_500;
/** Step between points relative to their distance (1.2 % ≈ 0.7° on the screen). */
const STEP_FACTOR = 0.012;
const MIN_STEP = 8;
const MAX_STEP = 400;

export interface SightSamples {
  lat: Float64Array;
  lon: Float64Array;
  /** Metres from the start of the tour. */
  along: Float32Array;
  /** 1 at each recording gap or where the tour comes back into range. */
  start: Uint8Array;
  count: number;
}

/** `scale` widens every step (also the shortest and longest) until the points fit the limit. */
function sampleOnce(tour: TourGeometry, here: { lat: number; lon: number }, range: number, scale: number): { lat: number; lon: number; along: number; start: boolean }[] {
  const samples: { lat: number; lon: number; along: number; start: boolean }[] = [];
  for (const { first, last } of tour.sections) {
    const from = tour.along[first];
    const end = tour.along[last];
    let along = from;
    let gap = true;
    for (;;) {
      const point = along === from ? tour.points[first] : along === end ? tour.points[last] : tour.at(along);
      const distance = haversineDistance(here, point);
      if (distance <= range) {
        samples.push({ lat: point.lat, lon: point.lon, along, start: gap });
        gap = false;
      } else gap = true;
      if (along >= end) break;
      // Out of range: this section cannot come back within reach before it has run (distance − range).
      const step = distance > range
        ? Math.max(MIN_STEP * scale, (distance - range) * 0.9)
        : Math.min(MAX_STEP * scale, Math.max(MIN_STEP * scale, distance * STEP_FACTOR * scale));
      along = Math.min(end, along + step);
    }
  }
  return samples;
}

/** Points along the tour for the camera image, as seen from `here`. */
export function sightSamples(tour: TourGeometry, here: { lat: number; lon: number }, range = SIGHT_RANGE, maxPoints = MAX_SIGHT_POINTS): SightSamples {
  let scale = 1;
  let samples = sampleOnce(tour, here, range, scale);
  const limit = Math.max(maxPoints, tour.sections.length * 2);
  while (samples.length > limit) {
    // The count falls roughly in proportion; a few rounds at most.
    scale *= Math.max(1.3, (samples.length / limit) * 1.1);
    samples = sampleOnce(tour, here, range, scale);
  }
  const count = samples.length;
  const result: SightSamples = { lat: new Float64Array(count), lon: new Float64Array(count), along: new Float32Array(count), start: new Uint8Array(count), count };
  samples.forEach((sample, i) => {
    result.lat[i] = sample.lat;
    result.lon[i] = sample.lon;
    result.along[i] = sample.along;
    result.start[i] = sample.start ? 1 : 0;
  });
  return result;
}
