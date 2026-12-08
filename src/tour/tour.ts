/**
 * A tour from a GPX file: simplified for storage, with length, ascent and descent, and where along
 * the tour a position lies. Pure functions, no DOM.
 */
import type { TrackPoint } from './gpx';
import { buildTimeProfile, type TimeProfile } from './timeProfile';

export interface TourPoint {
  lat: number;
  lon: number;
  /** Height (m); null for the whole tour if the file had no heights. */
  ele: number | null;
  breakBefore?: true;
}

export interface Tour {
  id: string;
  name: string;
  /** ISO date of the import. */
  created: string;
  points: TourPoint[];
  /**
   * When the tour passed where, from a recorded GPX file (planned routes have no times). Stays on this
   * device: never in links, QR codes or GPX files passed on.
   */
  times?: TimeProfile | null;
}

const RAD = Math.PI / 180;
const METERS_PER_DEGREE = 111_320;

/** Points a stored tour keeps at most (a long day tour fits easily, a week-long one gets coarser). */
export const MAX_TOUR_POINTS = 6_000;
/** Height changes below this are noise, not climbing (hysteresis for ascent and descent). */
export const CLIMB_THRESHOLD = 3;

/** Inclusive point ranges along a track. A single point can be a whole section. */
export function trackSections(points: readonly { breakBefore?: true }[]): { first: number; last: number }[] {
  if (!points.length) return [];
  const sections: { first: number; last: number }[] = [];
  let first = 0;
  for (let i = 1; i < points.length; i += 1) {
    if (!points[i].breakBefore) continue;
    sections.push({ first, last: i - 1 });
    first = i;
  }
  sections.push({ first, last: points.length - 1 });
  return sections;
}

interface Planar {
  x: Float64Array;
  y: Float64Array;
  lat0: number;
  lon0: number;
  cos0: number;
}

/** Metres east and north of the first point (flat, fine for the length of a tour). */
function planar(points: readonly { lat: number; lon: number }[]): Planar {
  const lat0 = points[0]?.lat ?? 0;
  const lon0 = points[0]?.lon ?? 0;
  const cos0 = Math.cos(lat0 * RAD);
  const x = new Float64Array(points.length);
  const y = new Float64Array(points.length);
  points.forEach((point, i) => {
    x[i] = (point.lon - lon0) * METERS_PER_DEGREE * cos0;
    y[i] = (point.lat - lat0) * METERS_PER_DEGREE;
  });
  return { x, y, lat0, lon0, cos0 };
}

/**
 * Missing heights between known ones are interpolated along the way, at the ends the nearest known
 * height is used. Without any height the tour keeps null everywhere.
 */
export function fillHeights(points: readonly TrackPoint[]): TourPoint[] {
  const sections = trackSections(points);
  if (sections.length > 1) return sections.flatMap(({ first, last }) => fillHeights(points.slice(first, last + 1)));
  const known = points.map((point, i) => (point.ele === null ? -1 : i)).filter((i) => i >= 0);
  const result: TourPoint[] = points.map(({ lat, lon, ele, breakBefore }) => ({ lat, lon, ele, ...(breakBefore && { breakBefore }) }));
  if (known.length === 0) return result;
  const { x, y } = planar(points);
  const along = new Float64Array(points.length);
  for (let i = 1; i < points.length; i += 1) along[i] = along[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]);
  let previous = -1;
  for (const next of [...known, -1]) {
    const from = previous + 1;
    const to = next === -1 ? points.length : next;
    for (let i = from; i < to; i += 1) {
      const a = previous >= 0 ? points[previous].ele! : null;
      const b = next >= 0 ? points[next].ele! : null;
      if (a !== null && b !== null) {
        const span = along[next] - along[previous];
        result[i].ele = span > 0 ? a + ((b - a) * (along[i] - along[previous])) / span : a;
      } else result[i].ele = a ?? b;
    }
    previous = next;
  }
  return result;
}

/**
 * Douglas–Peucker: keeps the points needed to stay within `tolerance` metres of the track and within
 * `heightTolerance` metres of its height profile.
 */
export function simplifyTrack(points: readonly TourPoint[], tolerance: number, heightTolerance = 6): TourPoint[] {
  return simplifyIndices(points, tolerance, heightTolerance).map((i) => ({ ...points[i] }));
}

/** The indices of the points simplifyTrack keeps, in order. */
export function simplifyIndices(points: readonly TourPoint[], tolerance: number, heightTolerance = 6): number[] {
  if (points.length <= 2) return points.map((_, i) => i);
  const { x, y } = planar(points);
  const keep = new Uint8Array(points.length);
  const stack: [number, number][] = trackSections(points).map(({ first, last }) => {
    keep[first] = keep[last] = 1;
    return [first, last];
  });
  while (stack.length) {
    const [first, last] = stack.pop()!;
    if (last - first < 2) continue;
    const dx = x[last] - x[first];
    const dy = y[last] - y[first];
    const length2 = dx * dx + dy * dy;
    const eleA = points[first].ele;
    const eleB = points[last].ele;
    let worst = 0;
    let worstAt = -1;
    for (let i = first + 1; i < last; i += 1) {
      const t = length2 > 0 ? Math.max(0, Math.min(1, ((x[i] - x[first]) * dx + (y[i] - y[first]) * dy) / length2)) : 0;
      const off = Math.hypot(x[i] - (x[first] + t * dx), y[i] - (y[first] + t * dy)) / tolerance;
      const ele = points[i].ele;
      const height = eleA !== null && eleB !== null && ele !== null ? Math.abs(ele - (eleA + t * (eleB - eleA))) / heightTolerance : 0;
      const error = Math.max(off, height);
      if (error > worst) {
        worst = error;
        worstAt = i;
      }
    }
    if (worst > 1 && worstAt > 0) {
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

/** The stored form of a track: heights filled in, simplified to at most `maxPoints` points. */
export function prepareTrack(points: readonly TrackPoint[], maxPoints = MAX_TOUR_POINTS): TourPoint[] {
  return prepareTour(points, maxPoints).points;
}

/**
 * The stored form of a track with its times: the simplified points, and, if the file has times, when
 * the tour passed where (a profile of its own, so that rests stay in it although simplifying drops the
 * points where one stood still).
 */
export function prepareTour(points: readonly TrackPoint[], maxPoints = MAX_TOUR_POINTS, minTimeSpan?: number): { points: TourPoint[]; times: TimeProfile | null } {
  const filled = fillHeights(points);
  // The endpoints of all sections must survive even a very coarse simplification.
  const limit = Math.max(maxPoints, trackSections(filled).reduce((count, { first, last }) => count + Math.min(2, last - first + 1), 0));
  let tolerance = 2;
  let kept = simplifyIndices(filled, tolerance);
  while (kept.length > limit) {
    tolerance *= 1.6;
    kept = simplifyIndices(filled, tolerance, 6 * tolerance / 2);
  }
  const simplified = kept.map((i) => ({ ...filled[i] }));
  return { points: simplified, times: buildTimeProfile(points, kept, simplified, minTimeSpan) };
}

/** Where a position lies relative to the tour. */
export interface TourPosition {
  /** Metres along the tour from the start to the nearest point on it. */
  along: number;
  /** Distance (m) from the position to that point. */
  offset: number;
  lat: number;
  lon: number;
  /** End of this section when another section starts after a recording gap. */
  sectionEnd?: { along: number; point: TourPoint };
}

export interface TourRest {
  distance: number;
  /** Null when the tour has no heights. */
  ascent: number | null;
  descent: number | null;
}

/** Candidates for the nearest point may be this much farther than the nearest one (out-and-back tours). */
const SAME_WAY = 25;

/** Length, heights and positions along one tour. Built once per tour, then cheap per GPS fix. */
export class TourGeometry {
  readonly points: readonly TourPoint[];
  readonly sections: ReturnType<typeof trackSections>;
  /** Metres from the start to each point. */
  readonly along: Float64Array;
  readonly length: number;
  readonly hasHeights: boolean;
  /** Ascent and descent (m) from the start to each point, with CLIMB_THRESHOLD as hysteresis. */
  readonly ascentTo: Float64Array;
  readonly descentTo: Float64Array;
  readonly ascent: number;
  readonly descent: number;
  readonly minEle: number | null;
  readonly maxEle: number | null;
  private readonly plane: Planar;

  constructor(points: readonly TourPoint[]) {
    this.points = points;
    this.sections = trackSections(points);
    this.plane = planar(points);
    const { x, y } = this.plane;
    const n = points.length;
    this.along = new Float64Array(n);
    for (let i = 1; i < n; i += 1) {
      this.along[i] = this.along[i - 1] + (points[i].breakBefore ? 0 : Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
    }
    this.length = n ? this.along[n - 1] : 0;
    this.hasHeights = n > 0 && points.every((point) => point.ele !== null);
    this.ascentTo = new Float64Array(n);
    this.descentTo = new Float64Array(n);
    let up = 0;
    let down = 0;
    let min: number | null = null;
    let max: number | null = null;
    if (this.hasHeights) {
      let reference = points[0].ele!;
      for (let i = 0; i < n; i += 1) {
        const ele = points[i].ele!;
        min = min === null ? ele : Math.min(min, ele);
        max = max === null ? ele : Math.max(max, ele);
        if (points[i].breakBefore) reference = ele;
        if (ele - reference >= CLIMB_THRESHOLD) {
          up += ele - reference;
          reference = ele;
        } else if (reference - ele >= CLIMB_THRESHOLD) {
          down += reference - ele;
          reference = ele;
        }
        this.ascentTo[i] = up;
        this.descentTo[i] = down;
      }
    }
    this.ascent = up;
    this.descent = down;
    this.minEle = min;
    this.maxEle = max;
  }

  /** Index of the segment that contains `along` (its first point). */
  private segmentAt(along: number): number {
    let low = 0;
    let high = this.points.length - 1;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (this.along[mid] <= along) low = mid;
      else high = mid;
    }
    return low;
  }

  /** Position and height at `along` metres from the start. */
  at(along: number): TourPoint {
    const n = this.points.length;
    if (n === 0) return { lat: 0, lon: 0, ele: null };
    if (along <= 0) return this.points[0];
    if (along >= this.length) return this.points[n - 1];
    const clamped = Math.max(0, Math.min(this.length, along));
    const i = Math.min(this.segmentAt(clamped), Math.max(0, n - 2));
    const a = this.points[i];
    const b = this.points[Math.min(i + 1, n - 1)];
    const span = this.along[Math.min(i + 1, n - 1)] - this.along[i];
    const t = span > 0 ? Math.max(0, Math.min(1, (clamped - this.along[i]) / span)) : 0;
    return {
      lat: a.lat + t * (b.lat - a.lat),
      lon: a.lon + t * (b.lon - a.lon),
      ele: a.ele !== null && b.ele !== null ? a.ele + t * (b.ele - a.ele) : null,
    };
  }

  /**
   * The nearest point of the tour. Where the tour passes the same spot twice (out and back, or a loop
   * that crosses itself), the passage nearest to `hint` (the last known `along`) wins; without a hint the
   * earlier one.
   */
  locate(lat: number, lon: number, hint: number | null = null): TourPosition | null {
    const n = this.points.length;
    if (n === 0) return null;
    const { x, y, lat0, lon0, cos0 } = this.plane;
    const px = (lon - lon0) * METERS_PER_DEGREE * cos0;
    const py = (lat - lat0) * METERS_PER_DEGREE;
    const offsets = new Float64Array(n).fill(Infinity);
    const alongs = new Float64Array(n);
    const fractions = new Float64Array(n);
    let best = Infinity;
    for (const { first, last } of this.sections) {
      for (let i = first; i <= Math.max(first, last - 1); i += 1) {
        const j = Math.min(i + 1, last);
        const dx = x[j] - x[i];
        const dy = y[j] - y[i];
        const length2 = dx * dx + dy * dy;
        const t = length2 > 0 ? Math.max(0, Math.min(1, ((px - x[i]) * dx + (py - y[i]) * dy) / length2)) : 0;
        offsets[i] = Math.hypot(px - (x[i] + t * dx), py - (y[i] + t * dy));
        alongs[i] = this.along[i] + t * Math.sqrt(length2);
        fractions[i] = t;
        if (offsets[i] < best) best = offsets[i];
      }
    }
    // Passages: the places where the line comes nearest (the local minima of the distance), if not much
    // farther than the nearest one. With a hint the passage nearest to it wins, where a step on counts
    // half of a step back: at the turning point of an out-and-back tour you go on with the way back.
    let chosen = -1;
    let cost = Infinity;
    for (let i = 0; i < offsets.length; i += 1) {
      if (offsets[i] > best + SAME_WAY) continue;
      if ((i > 0 && !this.points[i].breakBefore && offsets[i - 1] < offsets[i]) || (i < n - 1 && !this.points[i + 1].breakBefore && offsets[i + 1] < offsets[i])) continue;
      const c = hint === null ? alongs[i] : alongs[i] >= hint ? alongs[i] - hint : 2 * (hint - alongs[i]);
      if (c < cost || (c === cost && offsets[i] < offsets[chosen])) {
        cost = c;
        chosen = i;
      }
    }
    const a = this.points[chosen];
    const b = this.points[chosen + 1] ?? a;
    const t = fractions[chosen];
    const position: TourPosition = { along: alongs[chosen], offset: offsets[chosen], lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t };
    if (this.sections.length > 1) {
      const { last } = this.sections.find((section) => chosen <= section.last)!;
      if (last < n - 1) position.sectionEnd = { along: this.along[last], point: this.points[last] };
    }
    return position;
  }

  /** What is left from `along` to the finish. */
  rest(along: number): TourRest {
    const clamped = Math.max(0, Math.min(this.length, along));
    if (!this.hasHeights) return { distance: this.length - clamped, ascent: null, descent: null };
    const i = this.segmentAt(clamped);
    return {
      distance: this.length - clamped,
      ascent: Math.max(0, this.ascent - this.ascentTo[i]),
      descent: Math.max(0, this.descent - this.descentTo[i]),
    };
  }
}
