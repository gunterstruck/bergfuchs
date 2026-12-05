/**
 * The panorama on the computer: what you see from a point, drawn from the terrain model. A strip of
 * directions with true proportions (the same number of pixels per degree across and up), the
 * landscape in layers that grow paler with distance, the summits labelled above the skyline, a
 * compass band below, and a small 360° overview with the part shown. Pure drawing on a canvas, no DOM.
 */
import type { HorizonProfile } from '../terrain/horizonProfile';
import { KIND_ICON, labelPriority } from '../render/labels';
import { TOUR_COLOUR } from '../render/tourLayer';
import type { PoiKind } from '../types';
import { formatDistance, formatNumber } from '../ui/describe';

export interface PanoramaView {
  width: number;
  height: number;
  /** Direction in the middle (degrees, geographic). */
  heading: number;
  /** Pixels per degree, across and up alike. */
  scale: number;
  /** Screen row of the elevation angle 0° (eye level). */
  horizonY: number;
}

/** A summit seen from the point (from the horizon computation). */
export interface PanoramaPoi {
  id: string;
  name: string;
  kind: PoiKind;
  ele: number;
  bearing: number;
  elevation: number;
  distance: number;
  relief?: number;
  links?: number;
  own?: boolean;
}

/** The tour seen from the point (pathSight): solid where in sight, dashed where hidden. */
export interface PanoramaTour {
  bearing: ArrayLike<number>;
  elevation: ArrayLike<number>;
  visible: ArrayLike<number>;
  /** 1 where a new piece starts. */
  start: ArrayLike<number>;
}

export interface PanoramaHit {
  id: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Height of the compass band at the bottom. */
export const COMPASS_HEIGHT = 26;
/** Rows of labels above the skyline, and their height. */
export const LABEL_ROWS = 3;
export const ROW_HEIGHT = 36;
const LABEL_TOP = 8;
const LABEL_BOX = 31;
/** Free space between the lowest label row and the highest skyline in view. */
const SKY_GAP = 22;
const MAX_LABELS = 36;

/** Difference a − b in degrees, in (−180, 180]. */
export function angleDiff(a: number, b: number): number {
  return ((((a - b) % 360) + 540) % 360) - 180;
}

export function normalize(azimuth: number): number {
  return ((azimuth % 360) + 360) % 360;
}

export function panoramaX(view: PanoramaView, azimuth: number): number {
  return view.width / 2 + angleDiff(azimuth, view.heading) * view.scale;
}

export function panoramaY(view: PanoramaView, elevation: number): number {
  return view.horizonY - elevation * view.scale;
}

/** Direction of a screen column. */
export function azimuthAt(view: PanoramaView, x: number): number {
  return normalize(view.heading + (x - view.width / 2) / view.scale);
}

/** Skyline elevation and distance at a direction, between the computed rays. */
export function skylineSample(horizon: HorizonProfile, azimuth: number): { elevation: number; distance: number } {
  let offset = azimuth - horizon.azimuthStart;
  if (horizon.fullCircle) offset = normalize(offset);
  const position = offset / horizon.azimuthStep;
  const n = horizon.count;
  const i0 = Math.floor(position);
  const t = position - i0;
  if (!horizon.fullCircle && (i0 < 0 || i0 >= n - 1)) return { elevation: Number.NaN, distance: Number.NaN };
  const a = ((i0 % n) + n) % n;
  const b = (a + 1) % n;
  return {
    elevation: horizon.elevation[a] + (horizon.elevation[b] - horizon.elevation[a]) * t,
    distance: horizon.distance[a] + (horizon.distance[b] - horizon.distance[a]) * t,
  };
}

/** Lowest and highest skyline within `span` degrees around `heading`. */
export function skylineRange(horizon: HorizonProfile, heading: number, span: number): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  const steps = Math.max(2, Math.ceil(span / horizon.azimuthStep));
  for (let k = 0; k <= steps; k += 1) {
    const { elevation } = skylineSample(horizon, heading - span / 2 + (span * k) / steps);
    if (Number.isNaN(elevation)) continue;
    if (elevation < min) min = elevation;
    if (elevation > max) max = elevation;
  }
  return Number.isFinite(min) ? { min, max } : { min: 0, max: 0 };
}

/** Screen row just below the label rows: the highest skyline in view goes here. */
export const SKYLINE_TOP = LABEL_TOP + LABEL_ROWS * ROW_HEIGHT + SKY_GAP;

/**
 * Where eye level lies on the screen: the highest skyline in view just below the label rows, so
 * the summits have room for their names and the landscape fills the rest.
 */
export function fitHorizonY(horizon: HorizonProfile, width: number, heading: number, scale: number): number {
  return SKYLINE_TOP + skylineRange(horizon, heading, width / scale).max * scale;
}

/** A direction worth looking at first: the one with the most important summits in a window of `span` degrees. */
export function bestHeading(pois: readonly PanoramaPoi[], span: number, fallback = 180): number {
  if (pois.length === 0) return fallback;
  let best = fallback;
  let bestScore = -Infinity;
  for (let heading = 0; heading < 360; heading += 5) {
    let score = 0;
    for (const poi of pois) {
      const off = Math.abs(angleDiff(poi.bearing, heading));
      if (off > span / 2) continue;
      // Summits near the middle count a little more.
      score += Math.max(1, poiPriority(poi)) * (1 - (0.4 * off) / span);
    }
    if (score > bestScore) {
      bestScore = score;
      best = heading;
    }
  }
  return best;
}

export function poiPriority(poi: PanoramaPoi): number {
  return labelPriority(poi.kind, poi.ele, poi.distance, poi.relief ?? 0, poi.links ?? 0) + (poi.own ? 600 : 0);
}

// ---------- colours ----------

type Rgb = [number, number, number];
/** Near (1 km and closer) dark green, middle distance grey-green, far (150 km) pale blue haze. */
const LAYER_STOPS: [number, Rgb][] = [
  [0, [52, 82, 60]],
  [0.42, [96, 122, 124]],
  [0.75, [142, 164, 182]],
  [1, [190, 207, 224]],
];

/** 0 for 1 km and closer, 1 for 150 km and farther (logarithmic, like the eye judges distance). */
export function distanceShade(distance: number): number {
  return Math.max(0, Math.min(1, Math.log(Math.max(distance, 1_000) / 1_000) / Math.log(150)));
}

export function layerColour(distance: number): Rgb {
  const t = distanceShade(distance);
  let i = 1;
  while (i < LAYER_STOPS.length - 1 && t > LAYER_STOPS[i][0]) i += 1;
  const [t0, c0] = LAYER_STOPS[i - 1];
  const [t1, c1] = LAYER_STOPS[i];
  const f = Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));
  return [0, 1, 2].map((k) => Math.round(c0[k] + (c1[k] - c0[k]) * f)) as Rgb;
}

const SHADES = 48;
const fillCache: string[] = [];
const lineCache: string[] = [];
function shadeIndex(distance: number): number {
  return Math.round(distanceShade(distance) * (SHADES - 1));
}
function fillFor(index: number): string {
  if (!fillCache[index]) {
    const [r, g, b] = layerColour(1_000 * 150 ** (index / (SHADES - 1)));
    fillCache[index] = `rgb(${r},${g},${b})`;
    lineCache[index] = `rgba(${Math.round(r * 0.55)},${Math.round(g * 0.55)},${Math.round(b * 0.6)},${(0.85 - 0.45 * (index / (SHADES - 1))).toFixed(2)})`;
  }
  return fillCache[index];
}
function lineFor(index: number): string {
  fillFor(index);
  return lineCache[index];
}

// ---------- landscape ----------

interface Layer {
  y: number;
  distance: number;
}

/** The widest gap (degrees) between the end of one ridge line and the start of another that is bridged. */
export const RIDGE_GAP = 1;
const bridgeCache = new WeakMap<HorizonProfile, Float32Array[]>();

/** How far apart in height (degrees) and distance (share) two ends may be and still be the same crest. */
const BRIDGE_ELEVATION = 0.4;
const BRIDGE_DISTANCE = 0.25;

function bridgeScore(gap: number, e0: number, d0: number, e1: number, d1: number): number {
  const dEl = Math.abs(e1 - e0);
  const dRatio = Math.abs(d1 - d0) / Math.max(d0, d1);
  if (gap <= 0 || gap > RIDGE_GAP || dEl > BRIDGE_ELEVATION || dRatio > BRIDGE_DISTANCE) return Infinity;
  return gap / RIDGE_GAP + dEl / BRIDGE_ELEVATION + dRatio / BRIDGE_DISTANCE;
}

/**
 * Short pieces that close small gaps in the crests. The worker keeps only the strongest few ridges per
 * ray, and a crest that rises out of the skyline starts as a ridge a little later than it left the
 * skyline; drawn as they are, the farther colour shows through as a light stripe down to the bottom.
 * So a ridge's end is joined to the start of a ridge that begins at most RIDGE_GAP later at about the
 * same height and distance, and a ridge's start or end that has no such partner to the ray of the
 * skyline within RIDGE_GAP where the skyline is most like that crest. Computed once per horizon.
 */
export function ridgeBridges(horizon: HorizonProfile): Float32Array[] {
  const cached = bridgeCache.get(horizon);
  if (cached) return cached;
  const lines = horizon.ridges.filter((ridge) => ridge.length >= 3);
  const startUsed = new Array<boolean>(lines.length).fill(false);
  const endUsed = new Array<boolean>(lines.length).fill(false);
  const bridges: Float32Array[] = [];
  const gapTo = (from: number, to: number) => (((to - from) % 360) + 360) % 360;
  // Ridge to ridge, also across north (a line that ends at 359.9° and one that starts at 0.2°).
  lines.forEach((ridge, i) => {
    const last = ridge.length - 3;
    let best = -1;
    let bestScore = Infinity;
    lines.forEach((other, j) => {
      if (startUsed[j] || j === i) return;
      const score = bridgeScore(gapTo(ridge[last], other[0]), ridge[last + 1], ridge[last + 2], other[1], other[2]);
      if (score < bestScore) {
        bestScore = score;
        best = j;
      }
    });
    if (best < 0) return;
    startUsed[best] = true;
    endUsed[i] = true;
    const other = lines[best];
    bridges.push(Float32Array.of(ridge[last], ridge[last + 1], ridge[last + 2], ridge[last] + gapTo(ridge[last], other[0]), other[1], other[2]));
  });
  // Ridge to skyline: the ray within RIDGE_GAP where the skyline is most like the crest.
  const { azimuthStart, azimuthStep, count, fullCircle } = horizon;
  const rays = Math.floor(RIDGE_GAP / azimuthStep);
  const skyAt = (azimuth: number, k: number): [number, number, number] | null => {
    let index = Math.round((azimuth - azimuthStart) / azimuthStep) + k;
    if (fullCircle) index = ((index % count) + count) % count;
    else if (index < 0 || index >= count) return null;
    const elevation = horizon.elevation[index];
    return Number.isNaN(elevation) ? null : [azimuth + k * azimuthStep, elevation, horizon.distance[index]];
  };
  lines.forEach((ridge, i) => {
    const ends: [boolean, number, number][] = [[startUsed[i], 0, -1], [endUsed[i], ridge.length - 3, 1]];
    for (const [used, at, direction] of ends) {
      if (used) continue;
      let best: [number, number, number] | null = null;
      let bestScore = Infinity;
      for (let k = 1; k <= rays; k += 1) {
        const sky = skyAt(ridge[at], direction * k);
        const score = sky ? bridgeScore(k * azimuthStep, ridge[at + 1], ridge[at + 2], sky[1], sky[2]) : Infinity;
        if (score < bestScore) {
          bestScore = score;
          best = sky;
        }
      }
      if (!best) continue;
      bridges.push(direction < 0
        ? Float32Array.of(best[0], best[1], best[2], ridge[at], ridge[at + 1], ridge[at + 2])
        : Float32Array.of(ridge[at], ridge[at + 1], ridge[at + 2], best[0], best[1], best[2]));
    }
  });
  bridgeCache.set(horizon, bridges);
  return bridges;
}

/**
 * For each screen column, the silhouettes in front of each other: the skyline and the inner ridges,
 * farthest first. Each is filled from its line to the bottom, so the nearer ones cover the lower parts.
 */
export function columnLayers(horizon: HorizonProfile, view: PanoramaView): Layer[][] {
  const columns: Layer[][] = Array.from({ length: Math.ceil(view.width) }, () => []);
  for (let x = 0; x < columns.length; x += 1) {
    const sky = skylineSample(horizon, azimuthAt(view, x + 0.5));
    if (!Number.isNaN(sky.elevation)) columns[x].push({ y: panoramaY(view, sky.elevation), distance: sky.distance });
  }
  const halfSpan = view.width / 2 / view.scale + 1;
  for (const ridge of [...horizon.ridges, ...ridgeBridges(horizon)]) {
    for (let i = 3; i < ridge.length; i += 3) {
      const a0 = ridge[i - 3];
      const a1 = ridge[i];
      if (Math.abs(a1 - a0) > RIDGE_GAP + 1e-3) continue;
      const d0 = angleDiff(a0, view.heading);
      const d1 = d0 + (a1 - a0);
      if ((d0 < -halfSpan && d1 < -halfSpan) || (d0 > halfSpan && d1 > halfSpan)) continue;
      const x0 = view.width / 2 + d0 * view.scale;
      const x1 = view.width / 2 + d1 * view.scale;
      const from = Math.max(0, Math.ceil(Math.min(x0, x1) - 0.5));
      const to = Math.min(columns.length - 1, Math.floor(Math.max(x0, x1) - 0.5));
      for (let x = from; x <= to; x += 1) {
        const t = x1 === x0 ? 0 : (x + 0.5 - x0) / (x1 - x0);
        const elevation = ridge[i - 2] + (ridge[i + 1] - ridge[i - 2]) * t;
        const distance = ridge[i - 1] + (ridge[i + 2] - ridge[i - 1]) * t;
        columns[x].push({ y: panoramaY(view, elevation), distance });
      }
    }
  }
  for (const column of columns) column.sort((p, q) => q.distance - p.distance);
  return columns;
}

function strokeLine(ctx: CanvasRenderingContext2D, points: [number, number][]): void {
  if (points.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
  ctx.stroke();
}

function drawLandscape(ctx: CanvasRenderingContext2D, horizon: HorizonProfile, view: PanoramaView): void {
  const { width } = view;
  const bottom = view.height - COMPASS_HEIGHT;
  const sky = ctx.createLinearGradient(0, 0, 0, Math.max(view.horizonY, 60));
  sky.addColorStop(0, '#5f97d0');
  sky.addColorStop(0.7, '#a9cbe9');
  sky.addColorStop(1, '#e3eef6');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, bottom);

  const columns = columnLayers(horizon, view);
  for (let x = 0; x < columns.length; x += 1) {
    for (const layer of columns[x]) {
      if (layer.y >= bottom) continue;
      ctx.fillStyle = fillFor(shadeIndex(layer.distance));
      ctx.fillRect(x, Math.max(0, layer.y), 1, bottom - Math.max(0, layer.y));
    }
  }

  // Lines along the ridges and the skyline, darker for nearer ones.
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.1;
  const halfSpan = width / 2 / view.scale + 1;
  for (const ridge of horizon.ridges) {
    let run: [number, number][] = [];
    let shade = 0;
    const flush = () => {
      if (run.length > 1) {
        ctx.strokeStyle = lineFor(shade);
        strokeLine(ctx, run);
      }
      run = [];
    };
    for (let i = 0; i < ridge.length; i += 3) {
      const off = angleDiff(ridge[i], view.heading);
      if (Math.abs(off) > halfSpan || (run.length && Math.abs(ridge[i] - ridge[i - 3]) > 1)) {
        flush();
        if (Math.abs(off) > halfSpan) continue;
      }
      if (!run.length) shade = shadeIndex(ridge[i + 2]);
      run.push([width / 2 + off * view.scale, panoramaY(view, ridge[i + 1])]);
    }
    flush();
  }
  ctx.lineWidth = 1.5;
  let run: [number, number][] = [];
  let shade = -1;
  for (let x = 0; x <= width; x += 2) {
    const sample = skylineSample(horizon, azimuthAt(view, x));
    if (Number.isNaN(sample.elevation)) {
      if (run.length > 1) {
        ctx.strokeStyle = lineFor(shade);
        strokeLine(ctx, run);
      }
      run = [];
      continue;
    }
    const index = shadeIndex(sample.distance);
    const point: [number, number] = [x, panoramaY(view, sample.elevation)];
    if (shade >= 0 && Math.abs(index - shade) > 3 && run.length > 1) {
      ctx.strokeStyle = lineFor(shade);
      strokeLine(ctx, [...run, point]);
      run = [];
    }
    if (!run.length) shade = index;
    run.push(point);
  }
  if (run.length > 1) {
    ctx.strokeStyle = lineFor(shade);
    strokeLine(ctx, run);
  }
  ctx.restore();

  // A little darker towards the foreground.
  const foot = ctx.createLinearGradient(0, view.horizonY, 0, bottom);
  foot.addColorStop(0, 'rgba(10,30,24,0)');
  foot.addColorStop(1, 'rgba(10,30,24,0.28)');
  ctx.fillStyle = foot;
  ctx.fillRect(0, Math.max(0, view.horizonY), width, bottom - Math.max(0, view.horizonY));
}

function drawTour(ctx: CanvasRenderingContext2D, tour: PanoramaTour, view: PanoramaView): void {
  const halfSpan = view.width / 2 / view.scale + 2;
  const pieces: { points: [number, number][]; visible: boolean }[] = [];
  let current: { points: [number, number][]; visible: boolean } | null = null;
  let lastOff = 0;
  for (let i = 0; i < tour.bearing.length; i += 1) {
    const elevation = tour.elevation[i];
    const off = angleDiff(tour.bearing[i], view.heading);
    const visible = tour.visible[i] === 1;
    const jump = current !== null && Math.abs(off - lastOff) > 30;
    if (Number.isNaN(elevation) || Math.abs(off) > halfSpan || tour.start[i] === 1 || jump) {
      current = null;
      if (Number.isNaN(elevation) || Math.abs(off) > halfSpan) continue;
    }
    const point: [number, number] = [view.width / 2 + off * view.scale, panoramaY(view, elevation)];
    if (current && current.visible !== visible) {
      current.points.push(point);
      current = null;
    }
    if (!current) {
      current = { points: [], visible };
      pieces.push(current);
    }
    current.points.push(point);
    lastOff = off;
  }
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const piece of pieces) {
    ctx.setLineDash(piece.visible ? [] : [5, 5]);
    ctx.strokeStyle = 'rgba(7,23,20,0.55)';
    ctx.lineWidth = piece.visible ? 5 : 3;
    strokeLine(ctx, piece.points);
    ctx.strokeStyle = TOUR_COLOUR;
    ctx.globalAlpha = piece.visible ? 1 : 0.75;
    ctx.lineWidth = piece.visible ? 2.6 : 1.6;
    strokeLine(ctx, piece.points);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

// ---------- labels ----------

export interface PanoramaLabel {
  poi: PanoramaPoi;
  /** The summit on the screen. */
  x: number;
  y: number;
  row: number;
  box: { x0: number; y0: number; x1: number; y1: number };
  title: string;
  subtitle: string;
}

export function labelTitle(poi: PanoramaPoi): string {
  return `${KIND_ICON[poi.kind]} ${poi.name}${poi.own ? ' ★' : ''}`;
}

export function labelSubtitle(poi: PanoramaPoi): string {
  return `${formatNumber(poi.ele)} m · ${formatDistance(poi.distance)}`;
}

/**
 * Labels in rows above the skyline, most important first. A label sits as low as it can above its
 * summit; no two labels overlap, and no leader line runs through another label.
 */
export function layoutPanoramaLabels(pois: readonly PanoramaPoi[], view: PanoramaView, measure: (title: string, subtitle: string) => number, maxLabels = MAX_LABELS): PanoramaLabel[] {
  const candidates = pois
    .map((poi) => ({ poi, x: panoramaX(view, poi.bearing), y: panoramaY(view, poi.elevation) }))
    .filter(({ x, y }) => x >= 2 && x <= view.width - 2 && y > LABEL_TOP + LABEL_BOX + 6 && y < view.height - COMPASS_HEIGHT)
    .sort((a, b) => poiPriority(b.poi) - poiPriority(a.poi));
  const placed: PanoramaLabel[] = [];
  const crosses = (x: number, box: PanoramaLabel['box']) => x > box.x0 - 3 && x < box.x1 + 3;
  for (const { poi, x, y } of candidates) {
    if (placed.length >= maxLabels) break;
    const title = labelTitle(poi);
    const subtitle = labelSubtitle(poi);
    const w = measure(title, subtitle) + 16;
    const x0 = Math.max(4, Math.min(view.width - 4 - w, x - w / 2));
    for (let row = LABEL_ROWS - 1; row >= 0; row -= 1) {
      const y0 = LABEL_TOP + row * ROW_HEIGHT;
      const box = { x0, y0, x1: x0 + w, y1: y0 + LABEL_BOX };
      if (box.y1 > y - 6) continue;
      const blocked = placed.some((other) => {
        if (other.row === row) return box.x0 < other.box.x1 + 6 && other.box.x0 < box.x1 + 6;
        // A label lower down would have this leader line run through it, or the other way round.
        if (other.row > row) return crosses(x, other.box);
        return crosses(other.x, box);
      });
      if (blocked) continue;
      placed.push({ poi, x, y, row, box, title, subtitle });
      break;
    }
  }
  return placed;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawLabels(ctx: CanvasRenderingContext2D, labels: PanoramaLabel[], font: (weight: number, size: number) => string, highlight: string | null): void {
  ctx.save();
  for (const label of labels) {
    const cx = Math.max(label.box.x0 + 8, Math.min(label.box.x1 - 8, label.x));
    ctx.strokeStyle = 'rgba(7,23,20,0.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, label.box.y1);
    ctx.lineTo(label.x, label.y - 3);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(label.x, label.y, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = label.poi.own ? '#fcd34d' : '#ffffff';
    ctx.fill();
    ctx.stroke();
  }
  for (const label of labels) {
    const { x0, y0, x1, y1 } = label.box;
    const active = label.poi.id === highlight;
    roundRect(ctx, x0, y0, x1 - x0, y1 - y0, 8);
    ctx.fillStyle = active ? 'rgba(13,148,136,0.96)' : 'rgba(255,255,255,0.9)';
    ctx.fill();
    ctx.strokeStyle = active ? 'rgba(7,23,20,0.4)' : 'rgba(7,23,20,0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = font(750, 12.5);
    ctx.fillStyle = active ? '#ffffff' : '#10231f';
    ctx.fillText(label.title, x0 + 8, y0 + 14);
    if (label.poi.own && !active) {
      const star = x0 + 8 + ctx.measureText(label.title).width - ctx.measureText('★').width;
      ctx.fillStyle = '#d29b06';
      ctx.fillText('★', star, y0 + 14);
    }
    ctx.font = font(600, 10.5);
    ctx.fillStyle = active ? '#d8faf3' : '#4b5f66';
    ctx.fillText(label.subtitle, x0 + 8, y0 + 26.5);
  }
  ctx.restore();
}

// ---------- compass ----------

const POINTS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];

/** Steps (degrees) of the small and the numbered ticks for a scale: about 8 and 70 px apart. */
export function compassSteps(scale: number): { tick: number; label: number } {
  const tick = [1, 2, 5, 10, 15, 30].find((step) => step * scale >= 8) ?? 45;
  const label = [5, 10, 15, 30, 45, 90].find((step) => step * scale >= 70) ?? 90;
  return { tick, label };
}

function drawCompass(ctx: CanvasRenderingContext2D, view: PanoramaView, font: (weight: number, size: number) => string): void {
  const top = view.height - COMPASS_HEIGHT;
  ctx.save();
  ctx.fillStyle = '#0b1b19';
  ctx.fillRect(0, top, view.width, COMPASS_HEIGHT);
  const { tick, label } = compassSteps(view.scale);
  const left = view.heading - view.width / 2 / view.scale;
  const first = Math.ceil(left / tick) * tick;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let azimuth = first; azimuth <= left + view.width / view.scale; azimuth += tick) {
    const x = panoramaX(view, azimuth);
    const a = normalize(Math.round(azimuth * 10) / 10);
    const point = a % 45 === 0;
    const labelled = point || a % label === 0;
    ctx.strokeStyle = point ? '#ffffff' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = point ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, top + (labelled ? 6 : 4));
    ctx.stroke();
    if (labelled) {
      ctx.font = point ? font(800, 11.5) : font(600, 10);
      ctx.fillStyle = point ? (a === 0 ? '#fca5a5' : '#ffffff') : 'rgba(255,255,255,0.7)';
      ctx.fillText(point ? POINTS[a / 45] : `${a}°`, x, top + 16);
    }
  }
  // The middle.
  ctx.fillStyle = '#5eead4';
  ctx.beginPath();
  ctx.moveTo(view.width / 2 - 5, top);
  ctx.lineTo(view.width / 2 + 5, top);
  ctx.lineTo(view.width / 2, top + 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ---------- the whole picture ----------

export interface PanoramaScene {
  horizon: HorizonProfile;
  pois: readonly PanoramaPoi[];
  tour?: PanoramaTour | null;
  fontFamily: string;
  /** The label to show highlighted (hovered or chosen on the map). */
  highlight?: string | null;
}

/** Draws the panorama; returns the label boxes for hovering and clicking. */
export function drawPanorama(ctx: CanvasRenderingContext2D, view: PanoramaView, scene: PanoramaScene): PanoramaHit[] {
  const font = (weight: number, size: number) => `${weight} ${size}px ${scene.fontFamily}`;
  drawLandscape(ctx, scene.horizon, view);
  if (scene.tour) drawTour(ctx, scene.tour, view);
  const labels = layoutPanoramaLabels(scene.pois, view, (title, subtitle) => {
    ctx.font = font(750, 12.5);
    const a = ctx.measureText(title).width;
    ctx.font = font(600, 10.5);
    return Math.max(a, ctx.measureText(subtitle).width);
  });
  drawLabels(ctx, labels, font, scene.highlight ?? null);
  drawCompass(ctx, view, font);
  return labels.map((label) => ({ id: label.poi.id, ...label.box }));
}

export function panoramaHitAt(hits: readonly PanoramaHit[], x: number, y: number): string | null {
  for (let i = hits.length - 1; i >= 0; i -= 1) {
    const hit = hits[i];
    if (x >= hit.x0 && x <= hit.x1 && y >= hit.y0 && y <= hit.y1) return hit.id;
  }
  return null;
}

// ---------- 360° overview ----------

/** x of a direction in the overview strip: north at the left edge, the full circle across. */
export function overviewX(width: number, azimuth: number): number {
  return (normalize(azimuth) / 360) * width;
}

/** The whole circle as a small silhouette, heights stretched to fit, with the part shown framed. */
export function drawOverview(ctx: CanvasRenderingContext2D, horizon: HorizonProfile, width: number, height: number, heading: number, span: number, fontFamily: string): void {
  ctx.fillStyle = '#dbe8f1';
  ctx.fillRect(0, 0, width, height);
  const { min, max } = skylineRange(horizon, 180, 360);
  const base = height - 4;
  const k = (height - 16) / Math.max(1, max - min);
  ctx.beginPath();
  ctx.moveTo(0, height);
  for (let x = 0; x <= width; x += 1) {
    const { elevation } = skylineSample(horizon, (x / width) * 360);
    ctx.lineTo(x, Number.isNaN(elevation) ? base : base - (elevation - min) * k);
  }
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fillStyle = '#5d7a73';
  ctx.fill();
  ctx.font = `800 10px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(16,35,31,0.75)';
  for (let a = 0; a < 360; a += 90) ctx.fillText(POINTS[a / 45], Math.max(6, overviewX(width, a)), 2);
  // The part shown, also across north.
  const x0 = overviewX(width, heading - span / 2);
  const w = (Math.min(span, 360) / 360) * width;
  ctx.strokeStyle = '#0d9488';
  ctx.lineWidth = 2;
  ctx.fillStyle = 'rgba(13,148,136,0.16)';
  for (const shift of [0, -width, width]) {
    const left = x0 + shift;
    if (left + w < 0 || left > width) continue;
    ctx.fillRect(left, 1, w, height - 2);
    ctx.strokeRect(left, 1, w, height - 2);
  }
}
