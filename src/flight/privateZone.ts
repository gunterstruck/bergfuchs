/**
 * Privacy zone for a video: start and finish are often the front door. Around each a circle is left
 * out; the video shows the line only from where it first leaves the circle around the start to where
 * it last enters the circle around the finish. A pass through a circle in between stays visible.
 */
import type { DrapedLine } from './drape';
import { toLocal, type GeoPoint } from './localFrame';

/** Radius of the circles around start and finish, metres. */
export const PRIVATE_RADIUS = 400;

/** A piece of the line, metres along it. */
export interface LineRange {
  from: number;
  to: number;
}

/** Shorter than this, or than this share of the tour, there is too little left to show. */
const MIN_SHOWN = 300;
const MIN_SHARE = 0.3;

const point = (line: DrapedLine, i: number) => ({ x: line.positions[i * 3], z: line.positions[i * 3 + 2] });

export function positionInPrivateZone(position: GeoPoint, center: GeoPoint, line: DrapedLine): boolean {
  const { east, north } = toLocal(center, position.lat, position.lon);
  return [point(line, 0), point(line, line.along.length - 1)].some(({ x, z }) => Math.hypot(x - east, z + north) <= PRIVATE_RADIUS);
}

/**
 * Where the segment a→b crosses the circle of `radius` around c, as metres along it from a; a lies
 * inside, b outside.
 */
function crossing(a: { x: number; z: number }, b: { x: number; z: number }, c: { x: number; z: number }, radius: number): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const fx = a.x - c.x;
  const fz = a.z - c.z;
  const qa = dx * dx + dz * dz;
  const qb = 2 * (fx * dx + fz * dz);
  const qc = fx * fx + fz * fz - radius * radius;
  const t = qa > 0 ? (-qb + Math.sqrt(Math.max(0, qb * qb - 4 * qa * qc))) / (2 * qa) : 0;
  return Math.max(0, Math.min(1, t)) * Math.sqrt(qa);
}

/**
 * The piece of the line a video may show with start and finish hidden, or null if too little of the
 * tour lies outside the two circles.
 */
export function privateRange(line: DrapedLine, radius = PRIVATE_RADIUS): LineRange | null {
  const n = line.along.length;
  if (n < 2) return null;
  const start = point(line, 0);
  const finish = point(line, n - 1);
  const away = (p: { x: number; z: number }, c: { x: number; z: number }) => Math.hypot(p.x - c.x, p.z - c.z) > radius;
  let i = 1;
  while (i < n && !away(point(line, i), start)) i += 1;
  if (i >= n) return null;
  const from = line.breaks?.includes(i) ? line.along[i] : line.along[i - 1] + crossing(point(line, i - 1), point(line, i), start, radius);
  let j = n - 2;
  while (j >= 0 && !away(point(line, j), finish)) j -= 1;
  if (j < 0) return null;
  const to = line.breaks?.includes(j + 1) ? line.along[j] : line.along[j + 1] - crossing(point(line, j + 1), point(line, j), finish, radius);
  const shown = to - from;
  if (shown < MIN_SHOWN || shown < MIN_SHARE * line.length) return null;
  return { from, to };
}
