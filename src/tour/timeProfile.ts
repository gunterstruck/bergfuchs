/**
 * When a recorded tour passed where: a profile of metres along the (simplified) tour against time.
 * Built from the times of a GPX file. It keeps rests (a long stop at the summit), which simplifying the
 * track itself drops, because they decide which photo belongs where. Pure functions, no DOM.
 *
 * The times are personal (when someone was where). They stay on this device with the tour and never go
 * into links, QR codes or GPX files passed on.
 */
import type { TrackPoint } from './gpx';

export interface TimeProfile {
  /** Time of the first sample, ms since 1970 (UTC), whole seconds. */
  start: number;
  /** Seconds after `start`, never decreasing; the first is 0. */
  seconds: number[];
  /** Metres along the tour at those times, never decreasing. */
  along: number[];
}

/** Too few or too short times are no use for photos. */
const MIN_SPAN_SECONDS = 60;
/** Longer than this the times are not one tour (a track recorded over months, or a broken clock). */
const MAX_SPAN_SECONDS = 60 * 24 * 3_600;
/** Points the profile keeps at most; the tolerance grows until it fits. */
export const MAX_PROFILE_POINTS = 2_000;
/** The profile may be this many metres off the recorded track at any time. */
const PROFILE_TOLERANCE = 8;

const RAD = Math.PI / 180;
const METERS_PER_DEGREE = 111_320;

/**
 * The profile from the points of a GPX file (`raw`), the indices of the points the stored tour kept
 * (`kept`, in order, first and last included) and the stored points. Null if the file has no usable
 * times. Each raw point is projected onto the stored segment it lies in, so the metres are those of
 * the stored tour.
 */
export function buildTimeProfile(raw: readonly TrackPoint[], kept: readonly number[], stored: readonly Pick<TrackPoint, 'lat' | 'lon' | 'breakBefore'>[], minSpanSeconds = MIN_SPAN_SECONDS): TimeProfile | null {
  if (raw.length < 2 || kept.length !== stored.length || kept.length < 2) return null;
  const lat0 = stored[0].lat;
  const lon0 = stored[0].lon;
  const cos0 = Math.cos(lat0 * RAD);
  const east = (point: { lon: number }) => (point.lon - lon0) * METERS_PER_DEGREE * cos0;
  const north = (point: { lat: number }) => (point.lat - lat0) * METERS_PER_DEGREE;
  const storedAlong = [0];
  for (let j = 1; j < stored.length; j += 1) {
    storedAlong.push(storedAlong[j - 1] + (stored[j].breakBefore ? 0 : Math.hypot(east(stored[j]) - east(stored[j - 1]), north(stored[j]) - north(stored[j - 1]))));
  }
  const times: number[] = [];
  const alongs: number[] = [];
  const add = (time: number, along: number) => {
    const last = times.length - 1;
    // A clock that jumps back is a glitch of the recorder: that sample is left out.
    if (last >= 0 && time < times[last]) return;
    const value = last >= 0 ? Math.max(alongs[last], along) : along;
    if (last >= 0 && time === times[last]) {
      alongs[last] = value;
      return;
    }
    times.push(time);
    alongs.push(value);
  };
  let segment = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const point = raw[i];
    if (point.time === undefined || !Number.isFinite(point.time)) continue;
    while (segment < kept.length - 2 && kept[segment + 1] <= i) segment += 1;
    const a = stored[segment];
    const b = stored[segment + 1];
    const ax = east(a);
    const ay = north(a);
    const dx = east(b) - ax;
    const dy = north(b) - ay;
    const length2 = b.breakBefore ? 0 : dx * dx + dy * dy;
    const t = length2 > 0 ? Math.max(0, Math.min(1, ((east(point) - ax) * dx + (north(point) - ay) * dy) / length2)) : 0;
    const along = storedAlong[segment] + t * Math.sqrt(length2);
    add(point.time, along);
    if (point.until !== undefined && Number.isFinite(point.until)) add(point.until, along);
  }
  if (times.length < 2) return null;
  const span = (times[times.length - 1] - times[0]) / 1_000;
  if (span < minSpanSeconds || span > MAX_SPAN_SECONDS) return null;
  const start = Math.round(times[0] / 1_000) * 1_000;
  const seconds = times.map((time) => Math.max(0, Math.round((time - start) / 1_000)));
  const along = alongs.map((value) => Math.round(value));
  return simplifyProfile({ start, seconds, along });
}

/** Keeps the samples needed to stay within `tolerance` metres of the profile at every time. */
function keepSamples(seconds: readonly number[], along: readonly number[], tolerance: number): number[] {
  const n = seconds.length;
  if (n <= 2) return seconds.map((_, i) => i);
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    if (last - first < 2) continue;
    const span = seconds[last] - seconds[first];
    let worst = tolerance;
    let worstAt = -1;
    for (let i = first + 1; i < last; i += 1) {
      const t = span > 0 ? (seconds[i] - seconds[first]) / span : 0;
      const error = Math.abs(along[i] - (along[first] + t * (along[last] - along[first])));
      if (error > worst) {
        worst = error;
        worstAt = i;
      }
    }
    if (worstAt > 0) {
      keep[worstAt] = 1;
      stack.push([first, worstAt], [worstAt, last]);
    }
  }
  const kept: number[] = [];
  keep.forEach((flag, i) => {
    if (flag) kept.push(i);
  });
  return kept;
}

/** The profile with as few samples as it needs, at most MAX_PROFILE_POINTS. */
export function simplifyProfile(profile: TimeProfile, maxPoints = MAX_PROFILE_POINTS): TimeProfile {
  let tolerance = PROFILE_TOLERANCE;
  let kept = keepSamples(profile.seconds, profile.along, tolerance);
  while (kept.length > maxPoints) {
    tolerance *= 1.6;
    kept = keepSamples(profile.seconds, profile.along, tolerance);
  }
  return { start: profile.start, seconds: kept.map((i) => profile.seconds[i]), along: kept.map((i) => profile.along[i]) };
}

/** First and last time of the profile (ms, UTC). */
export function profileSpan(profile: TimeProfile): { from: number; to: number } {
  return { from: profile.start, to: profile.start + profile.seconds[profile.seconds.length - 1] * 1_000 };
}

/**
 * Where the tour was at `time` (ms, UTC). `outside` is how far the time lies before the start
 * (negative) or after the end (positive), in ms; 0 within the tour. Outside, `along` is that of the
 * start or the end.
 */
export function alongAtTime(profile: TimeProfile, time: number): { along: number; outside: number } {
  const { seconds, along } = profile;
  const s = (time - profile.start) / 1_000;
  const last = seconds.length - 1;
  if (s <= 0) return { along: along[0], outside: Math.min(0, time - profile.start) };
  if (s >= seconds[last]) return { along: along[last], outside: Math.max(0, time - (profile.start + seconds[last] * 1_000)) };
  let low = 0;
  let high = last;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (seconds[mid] <= s) low = mid;
    else high = mid;
  }
  const span = seconds[high] - seconds[low];
  const t = span > 0 ? (s - seconds[low]) / span : 0;
  return { along: along[low] + t * (along[high] - along[low]), outside: 0 };
}

/** When the tour first reached `along` metres (ms, UTC); null before the first or after the last sample. */
export function timeAtAlong(profile: TimeProfile, along: number): number | null {
  const { seconds } = profile;
  const values = profile.along;
  const last = values.length - 1;
  if (along < values[0] || along > values[last]) return null;
  let low = 0;
  let high = last;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (values[mid] < along) low = mid;
    else high = mid;
  }
  if (values[low] >= along) return profile.start + seconds[low] * 1_000;
  const span = values[high] - values[low];
  const t = span > 0 ? (along - values[low]) / span : 0;
  return profile.start + (seconds[low] + t * (seconds[high] - seconds[low])) * 1_000;
}

/**
 * The stored form: start in whole seconds since 1970, the first metres, then pairs of differences
 * (seconds, metres). All whole numbers, never negative after the first two.
 */
export function encodeProfile(profile: TimeProfile): number[] {
  const out = [Math.round(profile.start / 1_000), profile.along[0]];
  for (let i = 1; i < profile.seconds.length; i += 1) out.push(profile.seconds[i] - profile.seconds[i - 1], profile.along[i] - profile.along[i - 1]);
  return out;
}

/** The profile from its stored form; null if it is not one (the tour then counts as one without times). */
export function decodeProfile(stored: unknown): TimeProfile | null {
  if (!Array.isArray(stored) || stored.length < 4 || stored.length % 2 !== 0) return null;
  if (!stored.every((n) => Number.isInteger(n))) return null;
  const [startSeconds, firstAlong] = stored as number[];
  if (startSeconds <= 0 || firstAlong < 0) return null;
  const seconds = [0];
  const along = [firstAlong];
  for (let i = 2; i < stored.length; i += 2) {
    const ds = stored[i] as number;
    const da = stored[i + 1] as number;
    if (ds < 0 || da < 0) return null;
    seconds.push(seconds[seconds.length - 1] + ds);
    along.push(along[along.length - 1] + da);
  }
  return { start: startSeconds * 1_000, seconds, along };
}
