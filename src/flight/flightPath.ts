/**
 * The tour flight as a camera path: like a drone behind and above a walker, looking at the point of
 * the tour where the flight is, heading roughly the way the tour goes. Computed once per tour from
 * the line on the landscape; the view asks `cameraAt` for every frame, and a film export later can
 * ask it frame by frame (t = i / 30) for the same path.
 *
 * Steadiness: the heading is the direction of the tour smoothed over a few hundred metres, so zig-zags
 * up a slope become one calm climb. Safety: at every station the camera tilts down as steeply as needed
 * to stay above the ground and to see the tour point over all terrain in between; the tilt is raised
 * ahead of obstacles and smoothed, never below what a station needs.
 */
import type { DrapedLine } from './drape';
import { linePoint } from './drape';
import { normalizeHeading, viewDirection, type OrbitState } from './orbit';

export const FLIGHT = {
  basePitch: 26,
  maxPitch: 80,
  /** Metres above the ground the camera keeps along the path. */
  clearance: 80,
  /** The line of sight passes the ground with at least this margin (m). */
  sightMargin: 6,
};

export interface FlightPlan {
  /** Length of the tour (m) and duration of the flight (s). */
  length: number;
  duration: number;
  /** Metres along the tour of each station. A cut has two stations at the same distance. */
  stations: Float64Array;
  states: OrbitState[];
}

type Ground = (x: number, z: number) => number;

/** How a video looks at the tour: from above at a slant, or low behind the way like a drone. */
export type FlightView = 'above' | 'drone';

/**
 * The drone view of the videos: closer and lower than the view from above, so the landscape passes
 * as if one rode along. The tilt down to the tour point starts here and still rises as far as a station
 * needs for a free view; `droneLook` (filmHorizon) then lifts the gaze towards the horizon.
 */
export const DRONE = {
  basePitch: 11,
  /** Share of the usual distance to the tour point, and the least distance (m). */
  distanceShare: 0.55,
  minDistance: 450,
  /** In a film ride the way moves at most this share of the camera's distance per second (FILM.pace from
   * above), with the camera at most `reach` times the usual distance back (3 from above) … */
  pace: 0.5,
  reach: 1.5,
  /** … and tilting with the ground over these seconds of the ride (FILM.pitchSeconds from above). */
  pitchSeconds: 0.35,
  /**
   * The drone needs a free view of a point this many metres above the way only: in a narrow gorge or
   * behind a crest the way may hide for a moment (its line goes on dashed, the dot of the current point
   * stays on top), and the drone stays low instead of tilting down steeply.
   */
  sightLift: 30,
};

/** Distance from the camera to the tour point: closer on a short hike, farther on a long ride. */
export function flightDistance(length: number): number {
  return Math.max(650, Math.min(3_000, 450 + 0.05 * length));
}

/** Seconds for the flight: about half a minute for a short hike, at most 80 s. */
export function flightDuration(length: number): number {
  return Math.max(25, Math.min(80, 20 + length / 450));
}

/** Values smoothed with a Gaussian of `sigma` samples (the ends with what is there). */
export function gaussianSmooth(values: Float64Array, sigma: number): Float64Array {
  if (sigma <= 0) return values.slice();
  const radius = Math.min(values.length - 1, Math.ceil(sigma * 2.5));
  const weights = Array.from({ length: radius * 2 + 1 }, (_, k) => Math.exp(-(((k - radius) / sigma) ** 2) / 2));
  const out = new Float64Array(values.length);
  for (let i = 0; i < values.length; i += 1) {
    let sum = 0;
    let weight = 0;
    for (let k = -radius; k <= radius; k += 1) {
      const j = i + k;
      if (j < 0 || j >= values.length) continue;
      sum += values[j] * weights[k + radius];
      weight += weights[k + radius];
    }
    out[i] = sum / weight;
  }
  return out;
}

/** Each value the largest within `radius` samples. */
export function maxFilter(values: Float64Array, radius: number): Float64Array {
  return Float64Array.from(values, (_, i) => {
    let m = -Infinity;
    for (let j = Math.max(0, i - radius); j <= Math.min(values.length - 1, i + radius); j += 1) m = Math.max(m, values[j]);
    return m;
  });
}

/** Whether the camera stands clear above the ground and sees the target over the terrain between. */
export function clearView(target: { x: number; y: number; z: number }, camera: { x: number; y: number; z: number }, ground: Ground, clearance = FLIGHT.clearance): boolean {
  if (camera.y < ground(camera.x, camera.z) + clearance) return false;
  const samples = 32;
  for (let k = 2; k < samples; k += 1) {
    const t = k / samples;
    const x = target.x + (camera.x - target.x) * t;
    const y = target.y + (camera.y - target.y) * t;
    const z = target.z + (camera.z - target.z) * t;
    if (y < ground(x, z) + FLIGHT.sightMargin) return false;
  }
  return true;
}

/**
 * Whether the camera sees the way at `target` freely enough for `view`: from above the point itself,
 * the drone a point `DRONE.sightLift` above it (the camera stays where it is).
 */
export function seesWay(target: { x: number; y: number; z: number }, camera: { x: number; y: number; z: number }, ground: Ground, view: FlightView = 'above'): boolean {
  return clearView(view === 'drone' ? { ...target, y: target.y + DRONE.sightLift } : target, camera, ground);
}

function cameraFrom(target: { x: number; y: number; z: number }, heading: number, pitch: number, distance: number) {
  const d = viewDirection(heading, pitch);
  return { x: target.x - d.x * distance, y: target.y - d.y * distance, z: target.z - d.z * distance };
}

/**
 * How much farther the camera stays on a screen in portrait: the picture is narrow there, and at the
 * same distance it would show only a strip of the landscape around the tour.
 */
export function portraitScale(aspect: number): number {
  return aspect >= 1 ? 1 : Math.min(1.8, 1 / Math.sqrt(Math.max(0.2, aspect)));
}

/** The usual distance from the camera to the tour point for a picture of `aspect` (width / height). */
export function viewDistance(length: number, aspect: number, view: FlightView = 'above'): number {
  const distance = flightDistance(length) * portraitScale(aspect);
  return view === 'drone' ? Math.max(DRONE.minDistance, distance * DRONE.distanceShare) : distance;
}

/**
 * Changes for a faster ride (the memory film): `distance` from the camera to the tour point instead
 * of `viewDistance`; `headingSigma` and `pitchSigma`, metres over which heading and tilt are
 * smoothed at least; `view`, the drone view (lower and closer).
 */
export interface FlightOptions {
  distance?: number;
  headingSigma?: number;
  pitchSigma?: number;
  view?: FlightView;
}

/** Plans the flight along a line on the landscape (`aspect`: width / height of the picture). */
export function planFlight(line: DrapedLine, ground: Ground, aspect = 1.6, options: FlightOptions = {}): FlightPlan {
  const length = Math.max(1, line.length);
  const count = Math.round(Math.max(100, Math.min(600, length / 15))) + 1;
  const distance = options.distance ?? viewDistance(length, aspect, options.view);
  if (!line.breaks?.length || line.length <= 0) return planSection(line, ground, distance, count, options);

  const stations: number[] = [];
  const states: OrbitState[] = [];
  let first = 0;
  for (const end of [...line.breaks, line.along.length]) {
    const offset = line.along[first];
    const finish = end === line.along.length ? line.length : line.along[end - 1];
    const partLength = finish - offset;
    if (partLength > 0) {
      const part = {
        positions: line.positions.subarray(first * 3, end * 3),
        along: line.along.subarray(first, end).map((value) => value - offset),
        length: partLength,
      };
      const partCount = Math.max(2, Math.round(count * partLength / length));
      const plan = planSection(part, ground, distance, partCount, options);
      for (let i = 0; i < plan.states.length; i += 1) {
        stations.push(i === plan.states.length - 1 ? finish : offset + plan.stations[i]);
        states.push(plan.states[i]);
      }
    }
    first = end;
  }
  return { length, duration: flightDuration(length), stations: Float64Array.from(stations), states };
}

function planSection(line: DrapedLine, ground: Ground, distance: number, count: number, options: FlightOptions): FlightPlan {
  const length = line.length > 0 ? line.length : 1;
  const spacing = length / (count - 1);
  const stations = Float64Array.from({ length: count }, (_, i) => i * spacing);
  // Target: the tour point, smoothed a little (tight zig-zags would make the picture wobble).
  const raw = Array.from(stations, (s) => linePoint(line, s));
  const targetRadius = Math.max(1, Math.round(60 / spacing));
  const tx = gaussianSmooth(Float64Array.from(raw, (p) => p.x), targetRadius);
  const tz = gaussianSmooth(Float64Array.from(raw, (p) => p.z), targetRadius);
  // Heading: the way the tour goes over a stretch, unwrapped and smoothed.
  const reach = Math.max(120, 0.02 * length);
  const headings = new Float64Array(count);
  let previous: number | null = null;
  for (let i = 0; i < count; i += 1) {
    const a = linePoint(line, stations[i] - reach);
    const b = linePoint(line, stations[i] + reach);
    let heading = (Math.atan2(b.x - a.x, -(b.z - a.z)) * 180) / Math.PI;
    if (!Number.isFinite(heading) || (a.x === b.x && a.z === b.z)) heading = previous ?? 0;
    if (previous !== null) heading = previous + ((((heading - previous) % 360) + 540) % 360) - 180;
    headings[i] = heading;
    previous = heading;
  }
  const smoothHeadings = gaussianSmooth(headings, Math.max(200, 0.035 * length, options.headingSigma ?? 0) / spacing);
  // Tilt: the least each station needs, raised ahead of obstacles, smoothed, never below the need.
  const need = new Float64Array(count);
  const targets = Array.from(stations, (_, i) => ({ x: tx[i], y: ground(tx[i], tz[i]) + 2, z: tz[i] }));
  for (let i = 0; i < count; i += 1) {
    let pitch = options.view === 'drone' ? DRONE.basePitch : FLIGHT.basePitch;
    while (pitch < FLIGHT.maxPitch && !seesWay(targets[i], cameraFrom(targets[i], smoothHeadings[i], pitch, distance), ground, options.view)) pitch += 2;
    need[i] = pitch;
  }
  // The drone view tilts with the ground nearby only, so its gaze stays low between the hills.
  const pitchSigma = Math.max(150, (options.view === 'drone' ? 0.01 : 0.02) * length, options.pitchSigma ?? 0) / spacing;
  const pitches = gaussianSmooth(maxFilter(need, Math.ceil(pitchSigma * 2.5)), pitchSigma);
  const states = Array.from(stations, (_, i): OrbitState => ({
    target: targets[i],
    heading: normalizeHeading(smoothHeadings[i]),
    pitch: Math.min(FLIGHT.maxPitch, Math.max(need[i], pitches[i])),
    distance,
  }));
  return { length, duration: flightDuration(length), stations, states };
}

/** Share of the time spent speeding up at the start and slowing down at the end. */
function ramp(plan: FlightPlan): number {
  return Math.min(0.12, 3 / plan.duration);
}

/**
 * Metres after `seconds` of a ride of `length` metres in `duration` seconds that speeds up during the
 * first `share` of the time, slows down during the last, and goes steadily in between.
 */
export function rampAlong(length: number, duration: number, seconds: number, share: number): number {
  const a = Math.max(1e-6, Math.min(0.5, share));
  const u = duration > 0 ? Math.max(0, Math.min(1, seconds / duration)) : 1;
  const v = 1 / (1 - a);
  let s: number;
  if (u < a) s = (v * u * u) / (2 * a);
  else if (u <= 1 - a) s = v * (u - a / 2);
  else s = 1 - (v * (1 - u) ** 2) / (2 * a);
  return s * length;
}

/** The seconds at which such a ride is `along` metres in (inverse of `rampAlong`). */
export function rampTime(length: number, duration: number, along: number, share: number): number {
  const a = Math.max(1e-6, Math.min(0.5, share));
  const v = 1 / (1 - a);
  const s = length > 0 ? Math.max(0, Math.min(1, along / length)) : 0;
  let u: number;
  if (s < (v * a) / 2) u = Math.sqrt((2 * a * s) / v);
  else if (s <= 1 - (v * a) / 2) u = s / v + a / 2;
  else u = 1 - Math.sqrt((2 * a * (1 - s)) / v);
  return u * duration;
}

/** Metres along the tour after `seconds` of flight: gentle start and stop, steady in between. */
export function flightAlong(plan: FlightPlan, seconds: number): number {
  return rampAlong(plan.length, plan.duration, seconds, ramp(plan));
}

/** The flight time at which the flight is `along` metres into the tour (inverse of `flightAlong`). */
export function flightTime(plan: FlightPlan, along: number): number {
  return rampTime(plan.length, plan.duration, along, ramp(plan));
}

/** The camera at `along` metres into the tour (between stations: blended, the short way round). */
export function cameraAt(plan: FlightPlan, along: number): OrbitState {
  const last = plan.states.length - 1;
  const distance = Math.max(0, Math.min(plan.length, along));
  if (distance >= plan.stations[last]) return plan.states[last];
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (plan.stations[mid] <= distance) lo = mid;
    else hi = mid;
  }
  const span = plan.stations[hi] - plan.stations[lo];
  const t = span > 0 ? Math.max(0, (distance - plan.stations[lo]) / span) : 0;
  const a = plan.states[lo];
  const b = plan.states[hi];
  const mix = (u: number, w: number) => u + (w - u) * t;
  const turn = ((b.heading - a.heading + 540) % 360) - 180;
  return {
    target: { x: mix(a.target.x, b.target.x), y: mix(a.target.y, b.target.y), z: mix(a.target.z, b.target.z) },
    heading: normalizeHeading(a.heading + turn * t),
    pitch: mix(a.pitch, b.pitch),
    distance: mix(a.distance, b.distance),
  };
}
