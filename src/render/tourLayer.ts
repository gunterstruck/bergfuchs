/**
 * The active tour on the relief map: the way still ahead in a strong colour with small arrows in the
 * direction of travel, the part already behind you pale, start and finish. If no part of the tour lies
 * on the screen, a pill at the edge points towards it.
 */
import { formatDistance } from '../ui/describe';
import type { MapFrame } from './mapView';

const RAD = Math.PI / 180;
const METERS_PER_DEGREE = 111_320;

export const TOUR_COLOUR = '#ff4d8d';
const DONE_COLOUR = 'rgba(226,232,240,0.8)';
const HALO = 'rgba(7,23,20,0.7)';
/** Screen distance between the arrows on the way ahead. */
const ARROW_SPACING = 74;

export interface MapTour {
  points: readonly { lat: number; lon: number; breakBefore?: true }[];
  /** Metres from the start to each point. */
  along: ArrayLike<number>;
  /** Behind you up to here (m), null when you are not on the tour. */
  done: number | null;
  /** The nearest point of the tour and its distance, for the pill when the tour is off the screen. */
  nearest: { lat: number; lon: number; distance: number } | null;
}

export interface TourPill {
  x0: number;
  y0: number;
  w: number;
  text: string;
  /** Direction from the user towards the tour on the screen (radians). */
  angle: number;
}

interface ScreenPoint {
  x: number;
  y: number;
  along: number;
  breakBefore?: true;
}

/** Screen positions of the tour points, leaving out those closer than a pixel and a half to the previous. */
export function tourScreenPoints(frame: MapFrame, tour: MapTour): ScreenPoint[] {
  const cosLat = Math.cos(frame.center.lat * RAD);
  const c = Math.cos(frame.heading * RAD);
  const s = Math.sin(frame.heading * RAD);
  const out: ScreenPoint[] = [];
  const n = tour.points.length;
  for (let i = 0; i < n; i += 1) {
    const point = tour.points[i];
    const east = (point.lon - frame.center.lon) * METERS_PER_DEGREE * cosLat;
    const north = (point.lat - frame.center.lat) * METERS_PER_DEGREE;
    const x = frame.originX + (east * c - north * s) / frame.mpp;
    const y = frame.originY - (east * s + north * c) / frame.mpp;
    const last = out[out.length - 1];
    if (last && i < n - 1 && !point.breakBefore && !tour.points[i + 1].breakBefore && Math.abs(x - last.x) < 1.5 && Math.abs(y - last.y) < 1.5) continue;
    out.push({ x, y, along: tour.along[i], breakBefore: point.breakBefore });
  }
  return out;
}

/** The screen points split at `done` metres: the part behind and the part ahead (sharing the split point). */
export function splitAt(points: ScreenPoint[], done: number | null): { behind: ScreenPoint[]; ahead: ScreenPoint[] } {
  if (done === null || points.length < 2 || done <= points[0].along) return { behind: [], ahead: points };
  const k = points.findIndex((point) => point.along >= done);
  if (k < 0) return { behind: points, ahead: [] };
  const a = points[k - 1];
  const b = points[k];
  const t = b.along > a.along ? (done - a.along) / (b.along - a.along) : 0;
  const split = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), along: done };
  return { behind: [...points.slice(0, k), split], ahead: [split, ...points.slice(k)] };
}

function stroke(ctx: CanvasRenderingContext2D, points: ScreenPoint[], colour: string, width: number): void {
  if (points.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) {
    const { x, y, breakBefore } = points[i];
    if (breakBefore) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = HALO;
  ctx.lineWidth = width + 3.5;
  ctx.stroke();
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
}

function arrows(ctx: CanvasRenderingContext2D, points: ScreenPoint[], frame: MapFrame): void {
  let next = ARROW_SPACING / 2;
  let run = 0;
  ctx.fillStyle = '#ffffff';
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    if (b.breakBefore) {
      next = ARROW_SPACING / 2;
      run = 0;
      continue;
    }
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    while (length > 0 && run + length >= next) {
      const t = (next - run) / length;
      const x = a.x + t * (b.x - a.x);
      const y = a.y + t * (b.y - a.y);
      next += ARROW_SPACING;
      if (x < 0 || x > frame.width || y < frame.top || y > frame.bottom) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
      ctx.beginPath();
      ctx.moveTo(3.5, 0);
      ctx.lineTo(-2.5, -3);
      ctx.lineTo(-1, 0);
      ctx.lineTo(-2.5, 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    run += length;
  }
}

function startMarker(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.beginPath();
  ctx.arc(x, y, 6.5, 0, Math.PI * 2);
  ctx.fillStyle = '#22c55e';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
}

/** A small chequered flag on a pole, its foot at (x, y). */
function finishMarker(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = HALO;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - 20);
  ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();
  const size = 4;
  ctx.fillStyle = HALO;
  ctx.fillRect(x - 1, y - 21, 3 * size + 2, 2 * size + 2);
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      ctx.fillStyle = (row + col) % 2 ? '#111827' : '#ffffff';
      ctx.fillRect(x + col * size, y - 20 + row * size, size, size);
    }
  }
  ctx.restore();
}

/** Where the line from the user towards (x, y) leaves the inner screen rectangle. */
function edgePoint(frame: MapFrame, x: number, y: number, margin: number): { x: number; y: number } {
  const dx = x - frame.originX;
  const dy = y - frame.originY;
  let t = 1;
  if (dx > 0) t = Math.min(t, (frame.width - margin - frame.originX) / dx);
  if (dx < 0) t = Math.min(t, (margin - frame.originX) / dx);
  if (dy > 0) t = Math.min(t, (frame.bottom - margin - frame.originY) / dy);
  if (dy < 0) t = Math.min(t, (frame.top + margin - frame.originY) / dy);
  return { x: frame.originX + dx * t, y: frame.originY + dy * t };
}

const onScreen = (frame: MapFrame, p: { x: number; y: number }) => p.x >= 0 && p.x <= frame.width && p.y >= frame.top && p.y <= frame.bottom;

/**
 * Draws the tour line and its markers. Returns the pill to show when no part of the tour is on the
 * screen (drawMap draws it last, keeps labels off it and makes it tappable), and the tappable markers.
 */
export function drawTour(
  ctx: CanvasRenderingContext2D,
  frame: MapFrame,
  tour: MapTour,
  measure: (text: string) => number,
): { pill: TourPill | null; hits: { id: string; x0: number; y0: number; x1: number; y1: number }[] } {
  const points = tourScreenPoints(frame, tour);
  if (points.length < 2) return { pill: null, hits: [] };
  const { behind, ahead } = splitAt(points, tour.done);
  ctx.save();
  stroke(ctx, behind, DONE_COLOUR, 3);
  stroke(ctx, ahead, TOUR_COLOUR, 4.5);
  arrows(ctx, ahead, frame);
  const start = points[0];
  const finish = points[points.length - 1];
  finishMarker(ctx, finish.x, finish.y);
  startMarker(ctx, start.x, start.y);
  ctx.restore();
  const hits = [start, finish]
    .filter((p) => onScreen(frame, p))
    .map((p) => ({ id: '__tour', x0: p.x - 12, y0: p.y - 22, x1: p.x + 14, y1: p.y + 10 }));

  // Is any stretch of the tour on the screen? Then no pill.
  const visible = points.some((p) => onScreen(frame, p));
  if (visible || !tour.nearest) return { pill: null, hits };
  const cosLat = Math.cos(frame.center.lat * RAD);
  const east = (tour.nearest.lon - frame.center.lon) * METERS_PER_DEGREE * cosLat;
  const north = (tour.nearest.lat - frame.center.lat) * METERS_PER_DEGREE;
  const c = Math.cos(frame.heading * RAD);
  const s = Math.sin(frame.heading * RAD);
  const target = { x: frame.originX + (east * c - north * s) / frame.mpp, y: frame.originY - (east * s + north * c) / frame.mpp };
  const edge = edgePoint(frame, target.x, target.y, 28);
  const text = `Tour · ${formatDistance(tour.nearest.distance)}`;
  const w = measure(text) + 34;
  const x0 = Math.max(8, Math.min(frame.width - 8 - w, edge.x - w / 2));
  const y0 = Math.max(frame.top + 4, Math.min(frame.bottom - 4 - 28, edge.y - 14));
  const pill = { x0, y0, w, text, angle: Math.atan2(target.y - frame.originY, target.x - frame.originX) };
  return { pill, hits };
}
