/**
 * The tour laid on the landscape: a point every few metres, at the height of the drawn surface (not
 * the heights in the GPX file, which come from other models and would float or sink), and the
 * ribbon arrays the line shader turns into a band of constant width on screen.
 */
import { toLocal, type GeoPoint } from './localFrame';

export interface DrapedLine {
  /** x = east, y = ground height, z = −north (m), one point after the other. */
  positions: Float32Array;
  /** Metres along the tour to each point. */
  along: Float32Array;
  /** Indices of the first points after a gap. Both sides share the same distance. */
  breaks?: readonly number[];
  length: number;
}

/** At most this many points on the line (a long tour gets a longer step). */
export const MAX_LINE_POINTS = 40_000;

/**
 * Lays the tour on the surface: every tour point and between them at most `step` metres apart, so
 * the line follows the ground over each cell of the grid. `surface(x, north)` gives the height.
 */
export function drapeTour(points: readonly (GeoPoint & { breakBefore?: true })[], center: GeoPoint, step: number, surface: (x: number, north: number) => number): DrapedLine {
  const local = points.map((point) => toLocal(center, point.lat, point.lon));
  let total = 0;
  for (let i = 1; i < local.length; i += 1) {
    if (!points[i].breakBefore) total += Math.hypot(local[i].east - local[i - 1].east, local[i].north - local[i - 1].north);
  }
  const spacing = Math.max(step, total / MAX_LINE_POINTS);
  const xs: number[] = [];
  const ns: number[] = [];
  const along: number[] = [];
  const breaks: number[] = [];
  let distance = 0;
  local.forEach((point, i) => {
    if (i === 0 || points[i].breakBefore) {
      if (i > 0) breaks.push(along.length);
      xs.push(point.east);
      ns.push(point.north);
      along.push(distance);
      return;
    }
    const from = local[i - 1];
    const length = Math.hypot(point.east - from.east, point.north - from.north);
    if (length === 0) return;
    const pieces = Math.max(1, Math.ceil(length / spacing - 1e-9));
    for (let k = 1; k <= pieces; k += 1) {
      const t = k / pieces;
      xs.push(from.east + (point.east - from.east) * t);
      ns.push(from.north + (point.north - from.north) * t);
      along.push(distance + length * t);
    }
    distance += length;
  });
  const positions = new Float32Array(xs.length * 3);
  for (let i = 0; i < xs.length; i += 1) {
    positions[i * 3] = xs[i];
    positions[i * 3 + 1] = surface(xs[i], ns[i]);
    positions[i * 3 + 2] = -ns[i];
  }
  return { positions, along: Float32Array.from(along), length: distance, ...(breaks.length && { breaks }) };
}

/**
 * The piece of the line from `from` to `to` metres, as a line of its own (along counted from its
 * start). The ends are cut exactly, between two points if need be.
 */
export function sliceLine(line: DrapedLine, from: number, to: number): DrapedLine {
  const start = Math.max(0, Math.min(line.length, from));
  const end = Math.max(start, Math.min(line.length, to));
  const xs: number[] = [];
  const along: number[] = [];
  const breaks: number[] = [];
  const originalBreaks = new Set(line.breaks);
  const push = (point: { x: number; y: number; z: number }, at: number) => {
    xs.push(point.x, point.y, point.z);
    along.push(at - start);
  };
  push(linePoint(line, start), start);
  for (let i = 0; i < line.along.length; i += 1) {
    const at = line.along[i];
    if (at <= start || at >= end) continue;
    if (originalBreaks.has(i)) breaks.push(along.length);
    push({ x: line.positions[i * 3], y: line.positions[i * 3 + 1], z: line.positions[i * 3 + 2] }, at);
  }
  if (end > start) push(linePoint(line, end, true), end);
  return { positions: Float32Array.from(xs), along: Float32Array.from(along), length: end - start, ...(breaks.length && { breaks }) };
}

/** The point of the line at `along` metres (between two points: in a straight line). */
export function linePoint(line: DrapedLine, along: number, beforeBreak = false): { x: number; y: number; z: number } {
  const n = line.along.length;
  const s = Math.max(0, Math.min(line.length, along));
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (line.along[mid] < s || (!beforeBreak && line.along[mid] === s)) lo = mid;
    else hi = mid;
  }
  const span = line.along[hi] - line.along[lo];
  const t = span > 0 ? Math.max(0, Math.min(1, (s - line.along[lo]) / span)) : beforeBreak ? 0 : 1;
  const p = line.positions;
  return {
    x: p[lo * 3] + (p[hi * 3] - p[lo * 3]) * t,
    y: p[lo * 3 + 1] + (p[hi * 3 + 1] - p[lo * 3 + 1]) * t,
    z: p[lo * 3 + 2] + (p[hi * 3 + 2] - p[lo * 3 + 2]) * t,
  };
}

export interface Ribbon {
  /** Each line point twice (one per side of the band). */
  position: Float32Array;
  previous: Float32Array;
  next: Float32Array;
  /** −1 left, +1 right. */
  side: Float32Array;
  along: Float32Array;
  /** Two triangles per segment. */
  index: Uint32Array;
}

/**
 * The arrays for a band along the line: the shader pushes each vertex sideways on screen, at right
 * angles to the line through its neighbours, by half the band's width in pixels.
 */
export function ribbon(line: DrapedLine): Ribbon {
  const n = line.along.length;
  const p = line.positions;
  const position = new Float32Array(n * 6);
  const previous = new Float32Array(n * 6);
  const next = new Float32Array(n * 6);
  const side = new Float32Array(n * 2);
  const along = new Float32Array(n * 2);
  const breaks = new Set(line.breaks);
  for (let i = 0; i < n; i += 1) {
    const before = breaks.has(i) ? i : Math.max(0, i - 1);
    const after = breaks.has(i + 1) ? i : Math.min(n - 1, i + 1);
    for (let s = 0; s < 2; s += 1) {
      const v = i * 2 + s;
      for (let axis = 0; axis < 3; axis += 1) {
        position[v * 3 + axis] = p[i * 3 + axis];
        previous[v * 3 + axis] = p[before * 3 + axis];
        next[v * 3 + axis] = p[after * 3 + axis];
      }
      side[v] = s === 0 ? -1 : 1;
      along[v] = line.along[i];
    }
  }
  const index = new Uint32Array(Math.max(0, n - 1 - breaks.size) * 6);
  let write = 0;
  for (let i = 0; i < n - 1; i += 1) {
    if (breaks.has(i + 1)) continue;
    const a = i * 2;
    index.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], write);
    write += 6;
  }
  return { position, previous, next, side, along, index };
}
