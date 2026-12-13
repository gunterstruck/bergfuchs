/**
 * The print for a mug, drawn into a canvas at 300 DPI: the route on decorative contour lines, title,
 * figures and height profile, and on the side a photo or the BergFuchs stamp. Everything is drawn here
 * on the device from the points of the tour; no map tiles, no pictures from elsewhere.
 *
 * The functions without a canvas (layout, projection, contours, texts) are pure and tested.
 */
import { formatDistance, formatNumber } from '../ui/describe';
import { profileSamples } from '../tour/profile';
import { TourGeometry, type TourPoint } from '../tour/tour';
import type { TimeProfile } from '../tour/timeProfile';
import { MUG_FORMATS, printSize, type MugFormat } from './mugFormats';
import type { MugGround } from './mugGround';

export interface MugTour {
  name: string;
  points: readonly TourPoint[];
  times?: TimeProfile | null;
}

export type MugBackground = 'weiss' | 'sand' | 'nacht';

export interface MugPalette {
  bg: string;
  ink: string;
  muted: string;
  chip: string;
  contour: string;
  divider: string;
  dark: boolean;
}

export const MUG_BACKGROUNDS: Record<MugBackground, { label: string; palette: MugPalette }> = {
  weiss: { label: 'Reinweiß', palette: { bg: '#ffffff', ink: '#144234', muted: '#55665d', chip: '#f1eee7', contour: 'rgba(20, 66, 52, 0.085)', divider: '#e3ddd2', dark: false } },
  sand: { label: 'Sand', palette: { bg: '#f6f1e7', ink: '#144234', muted: '#55625a', chip: '#ebe3d4', contour: 'rgba(20, 66, 52, 0.1)', divider: '#dcd3c1', dark: false } },
  nacht: { label: 'Alpin-Nacht', palette: { bg: '#10302a', ink: '#f4f7f5', muted: '#a9c2b8', chip: 'rgba(255, 255, 255, 0.1)', contour: 'rgba(159, 226, 206, 0.12)', divider: 'rgba(255, 255, 255, 0.18)', dark: true } },
};

export interface TrackColor {
  id: string;
  label: string;
  color: string;
  /** On the dark background a lighter shade of the same colour. */
  onDark: string;
}

export const TRACK_COLORS: readonly TrackColor[] = [
  { id: 'orange', label: 'Fuchs-Orange', color: '#d6561e', onDark: '#f07a3e' },
  { id: 'wald', label: 'Waldgrün', color: '#1c5a47', onDark: '#4cc79b' },
  { id: 'magenta', label: 'Magenta', color: '#d91e63', onDark: '#ff4f8f' },
  { id: 'blau', label: 'Gletscherblau', color: '#1d6fb8', onDark: '#5fb2f2' },
];

export interface MugDesign {
  format: MugFormat;
  title: string;
  subtitle: string;
  note: string;
  background: MugBackground;
  /** Id of a TRACK_COLORS entry. */
  track: string;
  /** Highest point with its coordinates. Off by default: the user decides what goes on the mug. */
  peak: boolean;
  /** Under the route: invented contour lines, or the landscape of the tour in a light (mugGround). */
  ground: MugGround;
}

/** The landscape under the route, drawn by src/scene3d/mugLandscape.ts for the route zone of the format. */
export interface GroundPicture {
  image: CanvasImageSource;
  /** Sources, printed small on the picture. */
  credit: string;
}

export interface MugPeak {
  ele: number;
  lat: number;
  lon: number;
}

export interface MugFacts {
  distance: string;
  ascent: string | null;
  descent: string | null;
  duration: string | null;
  /** „14. September 2026“ from the times of a recorded tour, else null. */
  date: string | null;
  /** „Montag“: the day of the week of `date`. */
  weekday: string | null;
  year: number | null;
  peak: MugPeak | null;
}

/** „6:45 h“, „45 min“ */
export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')} h`;
}

/** „47,4211° N · 11,0634° O“: four decimals, about ten metres. */
export function formatCoordinate(lat: number, lon: number): string {
  const f = (value: number) => Math.abs(value).toLocaleString('de-DE', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  return `${f(lat)}° ${lat >= 0 ? 'N' : 'S'} · ${f(lon)}° ${lon >= 0 ? 'O' : 'W'}`;
}

/** The figures of a tour for the print. */
export function mugFacts(tour: MugTour, geometry = new TourGeometry(tour.points)): MugFacts {
  let peak: MugPeak | null = null;
  if (geometry.hasHeights) {
    for (const point of tour.points) {
      if (point.ele !== null && (!peak || point.ele > peak.ele)) peak = { ele: point.ele, lat: point.lat, lon: point.lon };
    }
  }
  const times = tour.times ?? null;
  const span = times?.seconds.at(-1) ?? 0;
  const start = times ? new Date(times.start) : null;
  return {
    distance: formatDistance(geometry.length),
    ascent: geometry.hasHeights ? `↑ ${formatNumber(geometry.ascent)} m` : null,
    descent: geometry.hasHeights ? `↓ ${formatNumber(geometry.descent)} m` : null,
    duration: span > 0 ? formatDuration(span) : null,
    date: start ? start.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }) : null,
    weekday: start ? start.toLocaleDateString('de-DE', { weekday: 'long' }) : null,
    year: start ? start.getFullYear() : null,
    peak,
  };
}

/**
 * Where the date under the title comes from, as a hint beside its field: taken from the tour file (the
 * day of its first time, which for a route planned in advance may be the day of planning), none in the
 * file, or null once the text is one's own.
 */
export function dateHint(facts: Pick<MugFacts, 'date' | 'weekday' | 'duration'>, subtitle: string): string | null {
  const text = subtitle.trim();
  if (facts.date && text === facts.date) {
    const duration = facts.duration ? ` Auch die Dauer (${facts.duration}) kommt aus diesen Zeiten.` : '';
    return `Aus der Tourdatei: ${facts.weekday ? `${facts.weekday}, ` : ''}${facts.date}, der Tag ihrer ersten Zeitangabe.${duration} Bei einer vorab geplanten Route kann das der Tag der Planung sein – bitte prüfen.`;
  }
  if (!facts.date && !text) return 'Die Tourdatei enthält keine Zeiten und damit kein Datum.';
  return null;
}

/** The first design for a tour: its name as title, the date of a recorded tour below, real landscape behind the route. */
export function defaultDesign(tour: MugTour, facts: MugFacts): MugDesign {
  return { format: 'panorama', title: tour.name, subtitle: facts.date ?? '', note: '', background: 'weiss', track: TRACK_COLORS[0].id, peak: false, ground: 'day' };
}

/** „Höllental · Tag 2“ → „hoellental-tag-2“ (for file names: umlauts written out, at most 48 characters). */
export function fileSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '');
}

export function mugFileName(title: string): string {
  return `bergfuchs-tasse-${fileSlug(title) || 'tour'}.png`;
}

// ---------- title ----------

/** Font sizes of the title (px at 300 DPI): one line down to oneLineMin, then two lines from twoLineMax to min. */
export interface TitleSizes {
  max: number;
  oneLineMin: number;
  twoLineMax: number;
  min: number;
}

export const TITLE_SIZES: Record<MugFormat, TitleSizes> = {
  panorama: { max: 66, oneLineMin: 50, twoLineMax: 52, min: 34 },
  emaille: { max: 60, oneLineMin: 44, twoLineMax: 44, min: 34 },
};

export interface TitleFit {
  lines: string[];
  size: number;
}

/** Words that never start the second line: „AB3 –“ stays together. */
const JOINERS = new Set(['-', '–', '—', '·', '|', '/', '&', '+']);

/** The text, cut with „…“ until it fits. */
function ellipsize(text: string, fits: (text: string) => boolean): string {
  if (fits(text)) return text;
  let cut = text;
  while (cut.length > 1 && !fits(`${cut.trimEnd()}…`)) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/**
 * Sets the title: on one line as long as it fits at oneLineMin or larger, otherwise on two lines at the
 * largest size where some break between words fits; of those breaks the one whose longer line is
 * shortest, so both lines are about equally long. Only a title too long even for two lines at the
 * smallest size is cut with „…“ (at the end of the second line). `measure` gives the width of a text
 * at a font size, in the same unit as `width`.
 */
export function fitTitle(text: string, width: number, measure: (text: string, size: number) => number, sizes: TitleSizes): TitleFit {
  for (let size = sizes.max; size >= sizes.oneLineMin; size -= 2) {
    if (measure(text, size) <= width) return { lines: [text], size };
  }
  const words = text.split(/\s+/).filter(Boolean);
  const min = sizes.min;
  const fitsAtMin = (line: string) => measure(line, min) <= width;
  if (words.length < 2) return { lines: [ellipsize(text, fitsAtMin)], size: min };
  for (let size = Math.min(sizes.twoLineMax, sizes.max); size >= min; size -= 2) {
    let best: string[] | null = null;
    let bestWidth = Infinity;
    for (let i = 1; i < words.length; i++) {
      if (JOINERS.has(words[i])) continue;
      const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
      const wider = Math.max(measure(lines[0], size), measure(lines[1], size));
      if (wider <= width && wider < bestWidth) {
        best = lines;
        bestWidth = wider;
      }
    }
    if (best) return { lines: best, size };
  }
  // Too long for two lines: as many words as fit on the first, the rest cut on the second.
  let i = 1;
  while (i < words.length - 1 && fitsAtMin(words.slice(0, i + 1).join(' '))) i++;
  if (JOINERS.has(words[i]) && i < words.length - 1 && fitsAtMin(words.slice(0, i + 1).join(' '))) i++;
  return { lines: [ellipsize(words.slice(0, i).join(' '), fitsAtMin), ellipsize(words.slice(i).join(' '), fitsAtMin)], size: min };
}

/** How far the title moves what follows down: 62 px for one line as before, two lines need more. */
export function titleAdvance(fit: TitleFit): number {
  return fit.lines.length < 2 ? 62 : Math.round(fit.size * 0.98) + Math.round(fit.size * 1.12);
}

/** Height of the heading for a fit: brand line (panorama), title, subtitle and the row of figures. */
export function headingHeight(format: MugFormat, fit: TitleFit, subtitle: boolean): number {
  const panorama = format === 'panorama';
  return (panorama ? 44 : 0) + titleAdvance(fit) + (subtitle ? 48 : 0) + 26 + (panorama ? 60 : 54);
}

/** The profile box, moved below the heading if a two-line title pushed it down (only the enamel mug). */
export function profileBelow(profile: Box, headingBottom: number, gap = 10): Box {
  const top = headingBottom + gap;
  if (top <= profile.y) return profile;
  return { ...profile, y: top, height: profile.y + profile.height - top };
}

// ---------- layout ----------

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MugLayout {
  width: number;
  height: number;
  safe: number;
  route: Box;
  /** Title, subtitle and figures. */
  heading: Box;
  profile: Box;
  /** Note and highest point, one line each. */
  footer: Box;
  /** Photo or stamp. */
  side: Box;
  /** Thin vertical lines between the zones of the panorama. */
  dividers: number[];
}

/** Where everything goes. All boxes keep inside the safe margin (tested). */
export function mugLayout(format: MugFormat): MugLayout {
  const spec = MUG_FORMATS[format];
  const { width, height } = printSize(spec);
  const safe = spec.safePx;
  if (format === 'panorama') {
    // Three zones of the wrap: route left, title and profile in the middle, photo or stamp right.
    return {
      width, height, safe,
      route: { x: 84, y: 84, width: 668, height: height - 168 },
      heading: { x: 832, y: 92, width: 640, height: 290 },
      profile: { x: 832, y: 400, width: 640, height: 344 },
      footer: { x: 832, y: 760, width: 640, height: 104 },
      side: { x: 1562, y: 84, width: width - 1562 - 84, height: height - 168 },
      dividers: [792, 1517],
    };
  }
  // One side: the route with the photo or stamp beside it above, the words and the profile below.
  return {
    width, height, safe,
    route: { x: 72, y: 72, width: 640, height: 354 },
    side: { x: 724, y: 72, width: width - 724 - 72, height: 354 },
    heading: { x: 84, y: 446, width: width - 168, height: 190 },
    profile: { x: 84, y: 646, width: width - 168, height: 184 },
    footer: { x: 84, y: 834, width: width - 168, height: 56 },
    dividers: [],
  };
}

export function insideSafe(box: Box, layout: MugLayout): boolean {
  const { safe, width, height } = layout;
  return box.x >= safe && box.y >= safe && box.x + box.width <= width - safe && box.y + box.height <= height - safe;
}

// ---------- route ----------

export interface TrackFit {
  /** Canvas position of a point. */
  project(point: { lat: number; lon: number }): [number, number];
  /** The point at a canvas position (the reverse of project). */
  unproject(x: number, y: number): { lat: number; lon: number };
  /** Metres on the ground per canvas pixel. */
  metresPerPixel: number;
}

const METRES_PER_DEGREE = 111_320;

/**
 * Fits the tour into a box, north up, with the same scale in both directions (east–west shrunk by the
 * cosine of the latitude), centred.
 */
export function fitTrack(points: readonly { lat: number; lon: number }[], box: Box, padding: number): TrackFit {
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  for (const p of points) {
    minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat);
    minLon = Math.min(minLon, p.lon); maxLon = Math.max(maxLon, p.lon);
  }
  if (!points.length) { minLat = maxLat = minLon = maxLon = 0; }
  const cos = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
  const spanX = Math.max((maxLon - minLon) * cos, 1e-6);
  const spanY = Math.max(maxLat - minLat, 1e-6);
  const usableW = Math.max(1, box.width - 2 * padding);
  const usableH = Math.max(1, box.height - 2 * padding);
  const scale = Math.min(usableW / spanX, usableH / spanY);
  const offsetX = box.x + (box.width - spanX * scale) / 2;
  const offsetY = box.y + (box.height - spanY * scale) / 2;
  return {
    project: (p) => [offsetX + (p.lon - minLon) * cos * scale, offsetY + (maxLat - p.lat) * scale],
    unproject: (x, y) => ({ lat: maxLat - (y - offsetY) / scale, lon: minLon + (x - offsetX) / (cos * scale) }),
    metresPerPixel: METRES_PER_DEGREE / scale,
  };
}

/** Size of the route zone's drawings for a format (the enamel mug is smaller). */
export function routeScale(format: MugFormat): number {
  return format === 'panorama' ? 1 : 0.72;
}

/** Font size of the sources on a landscape (never below 15 px, about 3.6 pt at 300 DPI). */
function creditSize(scale: number): number {
  return Math.max(15, 17 * scale);
}

/** Room for the sources along the bottom of a landscape: up to three lines (heights, land cover, map). */
export function creditSpace(scale: number): number {
  return Math.round(CREDIT_LINES * creditSize(scale) * 1.3 + 12 * scale);
}

const CREDIT_LINES = 3;

/** Where the route is fitted in the route zone: above the sources if a landscape lies under it. */
export function routeBox(route: Box, onPicture: boolean, scale: number): Box {
  return onPicture ? { ...route, height: route.height - creditSpace(scale) } : route;
}

/**
 * How the tour lies in the route zone of a format: the same fit for the route and for the
 * landscape under it (`ground` other than 'lines' keeps room for the sources at the bottom).
 */
export function routeFit(points: readonly { lat: number; lon: number }[], format: MugFormat, ground: MugGround = 'lines'): TrackFit {
  const scale = routeScale(format);
  return fitTrack(points, routeBox(mugLayout(format).route, ground !== 'lines', scale), 70 * scale);
}

/** A round length for the scale bar (1, 2 or 5 times a power of ten) no longer than `maxPx`. */
export function niceScale(metresPerPixel: number, maxPx: number): { metres: number; px: number; label: string } {
  const max = metresPerPixel * maxPx;
  const power = 10 ** Math.floor(Math.log10(max));
  const step = [5, 2, 1].map((f) => f * power).find((value) => value <= max) ?? power;
  const label = step >= 1_000 ? `${formatNumber(step / 1_000, step % 1_000 ? 1 : 0)} km` : `${formatNumber(step)} m`;
  return { metres: step, px: step / metresPerPixel, label };
}

// ---------- decorative contour lines ----------

/** A small deterministic random generator (mulberry32) seeded from a text: the same tour, the same lines. */
export function seededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A smooth imaginary landscape of soft hills on a grid of cols × rows values, gently warped so that the
 * lines wander like contour lines and do not look drawn with a compass.
 */
export function hillField(cols: number, rows: number, seed: string, hills = 14): Float32Array {
  const random = seededRandom(seed);
  const size = Math.max(cols, rows);
  const bumps = Array.from({ length: hills }, () => ({
    x: random() * cols, y: random() * rows,
    r: (0.05 + random() * 0.12) * size, h: 0.3 + random() * 0.9,
  }));
  const phase = [random(), random(), random(), random()].map((value) => value * Math.PI * 2);
  const field = new Float32Array(cols * rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const wx = x + 2.6 * Math.sin(y * 0.11 + phase[0]) + 1.4 * Math.sin(x * 0.23 + phase[1]);
      const wy = y + 2.6 * Math.sin(x * 0.09 + phase[2]) + 1.4 * Math.sin(y * 0.21 + phase[3]);
      let value = 0;
      for (const b of bumps) value += b.h * Math.exp(-((wx - b.x) ** 2 + (wy - b.y) ** 2) / (2 * b.r * b.r));
      field[y * cols + x] = value;
    }
  }
  return field;
}

/**
 * Marching squares: the line where the field crosses `level`, as segments [x1, y1, x2, y2, …] in grid
 * units. Saddles are decided by the mean of the four corners.
 */
export function contourSegments(field: Float32Array, cols: number, rows: number, level: number): number[] {
  const out: number[] = [];
  const at = (x: number, y: number) => field[y * cols + x];
  const lerp = (a: number, b: number) => (level - a) / (b - a);
  for (let y = 0; y < rows - 1; y++) {
    for (let x = 0; x < cols - 1; x++) {
      const tl = at(x, y), tr = at(x + 1, y), br = at(x + 1, y + 1), bl = at(x, y + 1);
      const index = (tl > level ? 8 : 0) | (tr > level ? 4 : 0) | (br > level ? 2 : 0) | (bl > level ? 1 : 0);
      if (index === 0 || index === 15) continue;
      const top: [number, number] = [x + lerp(tl, tr), y];
      const right: [number, number] = [x + 1, y + lerp(tr, br)];
      const bottom: [number, number] = [x + lerp(bl, br), y + 1];
      const left: [number, number] = [x, y + lerp(tl, bl)];
      const push = (a: [number, number], b: [number, number]) => out.push(a[0], a[1], b[0], b[1]);
      const high = (tl + tr + br + bl) / 4 > level;
      switch (index) {
        case 1: case 14: push(left, bottom); break;
        case 2: case 13: push(bottom, right); break;
        case 3: case 12: push(left, right); break;
        case 4: case 11: push(top, right); break;
        case 6: case 9: push(top, bottom); break;
        case 7: case 8: push(left, top); break;
        case 5: if (high) { push(left, top); push(bottom, right); } else { push(left, bottom); push(top, right); } break;
        case 10: if (high) { push(top, right); push(left, bottom); } else { push(left, top); push(bottom, right); } break;
      }
    }
  }
  return out;
}

// ---------- drawing ----------

type Ctx = CanvasRenderingContext2D;
type Picture = CanvasImageSource & { width: number; height: number };

const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace';

function font(weight: number, size: number, family = SANS): string {
  return `${weight} ${Math.round(size)}px ${family}`;
}

/** Sets the largest font (down to minSize) at which the text fits; cuts it with „…“ if even that is too wide. */
function fitText(ctx: Ctx, text: string, weight: number, maxSize: number, minSize: number, width: number, family = SANS): string {
  let size = maxSize;
  ctx.font = font(weight, size, family);
  while (size > minSize && ctx.measureText(text).width > width) {
    size -= 2;
    ctx.font = font(weight, size, family);
  }
  if (ctx.measureText(text).width <= width) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function trackColor(design: MugDesign): string {
  const entry = TRACK_COLORS.find((color) => color.id === design.track) ?? TRACK_COLORS[0];
  return MUG_BACKGROUNDS[design.background].palette.dark ? entry.onDark : entry.color;
}

/** #rrggbb with an alpha between 0 and 1. */
function withAlpha(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

function drawContours(ctx: Ctx, layout: MugLayout, palette: MugPalette, seed: string): void {
  const cell = 16;
  const cols = Math.ceil(layout.width / cell) + 1;
  const rows = Math.ceil(layout.height / cell) + 1;
  const field = hillField(cols, rows, seed);
  let min = Infinity, max = -Infinity;
  for (const value of field) { min = Math.min(min, value); max = Math.max(max, value); }
  ctx.save();
  ctx.strokeStyle = palette.contour;
  ctx.lineCap = 'round';
  const levels = 14;
  for (let i = 1; i < levels; i++) {
    const segments = contourSegments(field, cols, rows, min + ((max - min) * i) / levels);
    ctx.lineWidth = i % 5 === 0 ? 4 : 2.2;
    ctx.beginPath();
    for (let s = 0; s < segments.length; s += 4) {
      ctx.moveTo(segments[s] * cell, segments[s + 1] * cell);
      ctx.lineTo(segments[s + 2] * cell, segments[s + 3] * cell);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** Splits a credit line at its „ · “ into lines no wider than `width`. */
function wrapCredit(ctx: Ctx, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const part of text.split(' · ')) {
    const next = line ? `${line} · ${part}` : part;
    if (!line || ctx.measureText(next).width <= width) line = next;
    else {
      lines.push(line);
      line = part;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** The landscape in the route zone: a picture with rounded corners, its sources small along the bottom. */
function drawGround(ctx: Ctx, picture: GroundPicture, box: Box, palette: MugPalette, scale: number): void {
  const radius = 30 * scale;
  ctx.save();
  roundRect(ctx, box.x, box.y, box.width, box.height, radius);
  ctx.save();
  ctx.clip();
  ctx.drawImage(picture.image, box.x, box.y, box.width, box.height);
  const size = creditSize(scale);
  ctx.font = font(600, size);
  const pad = 12 * scale;
  const lines = wrapCredit(ctx, picture.credit, box.width - 2 * pad - radius);
  const strip = lines.length * size * 1.3 + pad;
  const top = box.y + box.height - strip;
  ctx.fillStyle = withAlpha(palette.bg, 0.82);
  ctx.fillRect(box.x, top, box.width, strip);
  ctx.fillStyle = palette.muted;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  lines.forEach((line, i) => ctx.fillText(line, box.x + pad + radius / 2, top + pad / 2 + 1 + i * size * 1.3));
  ctx.restore();
  ctx.lineWidth = 4;
  ctx.strokeStyle = withAlpha(palette.ink, 0.2);
  ctx.stroke();
  ctx.restore();
}

function drawRoute(ctx: Ctx, geometry: TourGeometry, box: Box, palette: MugPalette, color: string, facts: MugFacts, scale: number, onPicture: boolean): void {
  const points = geometry.points;
  if (points.length < 2) return;
  const fit = fitTrack(points, box, 70 * scale);
  const path = new Path2D();
  for (const { first, last } of geometry.sections) {
    for (let i = first; i <= last; i++) {
      const [x, y] = fit.project(points[i]);
      if (i === first) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
  }
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = withAlpha(color, 0.16);
  ctx.lineWidth = 40 * scale;
  ctx.stroke(path);
  ctx.strokeStyle = palette.bg;
  ctx.lineWidth = 22 * scale;
  ctx.stroke(path);
  ctx.strokeStyle = color;
  ctx.lineWidth = 12 * scale;
  ctx.stroke(path);

  // Highest point: a small triangle on the line, as on the profile.
  if (facts.peak) {
    const [px, py] = fit.project(facts.peak);
    const s = 17 * scale;
    ctx.beginPath();
    ctx.moveTo(px, py - s * 1.25);
    ctx.lineTo(px + s, py + s * 0.6);
    ctx.lineTo(px - s, py + s * 0.6);
    ctx.closePath();
    ctx.fillStyle = palette.ink;
    ctx.strokeStyle = palette.bg;
    ctx.lineWidth = 5 * scale;
    ctx.stroke();
    ctx.fill();
  }

  // Start and finish, with words beside them.
  const start = fit.project(points[0]);
  const end = fit.project(points[points.length - 1]);
  const r = 19 * scale;
  const loop = Math.hypot(end[0] - start[0], end[1] - start[1]) < r * 3;
  const marker = ([x, y]: [number, number], fill: string, radius: number) => {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 7 * scale;
    ctx.strokeStyle = palette.bg;
    ctx.stroke();
  };
  if (!loop) marker(end, color, r * 0.9);
  marker(start, '#0f9d75', r);
  ctx.font = font(800, 26 * scale);
  ctx.fillStyle = palette.ink;
  ctx.textBaseline = 'middle';
  const label = ([x, y]: [number, number], text: string) => {
    const w = ctx.measureText(text).width;
    const right = x + r + 14 * scale + w <= box.x + box.width;
    ctx.textAlign = right ? 'left' : 'right';
    ctx.lineWidth = 8 * scale;
    ctx.strokeStyle = palette.bg;
    ctx.lineJoin = 'round';
    const tx = right ? x + r + 14 * scale : x - r - 14 * scale;
    ctx.strokeText(text, tx, y);
    ctx.fillText(text, tx, y);
  };
  label(start, loop ? 'Start · Ziel' : 'Start');
  if (!loop) label(end, 'Ziel');

  // North arrow and scale bar in the lower left corner of the route zone; on a landscape on a pale card.
  const bar = niceScale(fit.metresPerPixel, 200 * scale);
  const inset = onPicture ? 30 : 8;
  const bx = box.x + inset * scale;
  const by = box.y + box.height - (onPicture ? 22 : 10) * scale;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (onPicture) {
    ctx.font = font(700, 24 * scale);
    const w = Math.max(bar.px, ctx.measureText(bar.label).width, 30 * scale) + 32 * scale;
    roundRect(ctx, bx - 16 * scale, by - 150 * scale, w, 166 * scale, 16 * scale);
    ctx.fillStyle = withAlpha(palette.bg, 0.86);
    ctx.fill();
  }
  ctx.strokeStyle = palette.muted;
  ctx.fillStyle = palette.muted;
  ctx.lineWidth = 4 * scale;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(bx, by - 14 * scale);
  ctx.lineTo(bx, by);
  ctx.lineTo(bx + bar.px, by);
  ctx.lineTo(bx + bar.px, by - 14 * scale);
  ctx.stroke();
  ctx.font = font(700, 24 * scale);
  ctx.fillText(bar.label, bx, by - 24 * scale);
  const nx = bx + 12 * scale;
  const ny = by - 92 * scale;
  ctx.beginPath();
  ctx.moveTo(nx, ny - 26 * scale);
  ctx.lineTo(nx + 11 * scale, ny + 6 * scale);
  ctx.lineTo(nx, ny);
  ctx.lineTo(nx - 11 * scale, ny + 6 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.font = font(800, 22 * scale);
  ctx.textAlign = 'center';
  ctx.fillText('N', nx, ny - 34 * scale);
  ctx.restore();
}

/** Draws the heading and returns the y of its bottom edge. */
function drawHeading(ctx: Ctx, design: MugDesign, facts: MugFacts, box: Box, palette: MugPalette, panorama: boolean): number {
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  let y = box.y;
  if (panorama) {
    ctx.fillStyle = palette.muted;
    ctx.font = font(800, 25);
    ctx.letterSpacing = '4px';
    ctx.fillText('BERGFUCHS · TOUR-ERINNERUNG', box.x, y + 26);
    ctx.letterSpacing = '0px';
    y += 44;
  }
  ctx.fillStyle = palette.ink;
  const measure = (text: string, size: number) => {
    ctx.font = font(850, size);
    return ctx.measureText(text).width;
  };
  const title = fitTitle(design.title.trim() || 'Meine Tour', box.width, measure, TITLE_SIZES[design.format]);
  ctx.font = font(850, title.size);
  if (title.lines.length < 2) {
    ctx.fillText(title.lines[0], box.x, y + 62);
  } else {
    const first = y + Math.round(title.size * 0.98);
    ctx.fillText(title.lines[0], box.x, first);
    ctx.fillText(title.lines[1], box.x, first + Math.round(title.size * 1.12));
  }
  y += titleAdvance(title);
  if (design.subtitle.trim()) {
    ctx.fillStyle = palette.muted;
    ctx.fillText(fitText(ctx, design.subtitle.trim(), 600, 32, 22, box.width), box.x, y + 48);
    y += 48;
  }
  // Figures as chips: smaller (down to three quarters) before one has to be left out.
  const chips = [facts.distance, facts.ascent, facts.descent, facts.duration].filter((text): text is string => Boolean(text));
  let x = box.x;
  const top = y + 26;
  const h = panorama ? 60 : 54;
  const base = panorama ? 29 : 26;
  let k = 1;
  const rowWidth = () => chips.reduce((sum, text) => sum + ctx.measureText(text).width + 44 * k, 0) + 14 * k * (chips.length - 1);
  ctx.font = font(800, base);
  while (k > 0.76 && rowWidth() > box.width) {
    k -= 0.04;
    ctx.font = font(800, base * k);
  }
  for (const text of chips) {
    const w = ctx.measureText(text).width + 44 * k;
    if (x + w > box.x + box.width) break;
    roundRect(ctx, x, top, w, h, h / 2);
    ctx.fillStyle = palette.chip;
    ctx.fill();
    ctx.fillStyle = palette.ink;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 22 * k, top + h / 2 + 1);
    ctx.textBaseline = 'alphabetic';
    x += w + 14 * k;
  }
  ctx.restore();
  return top + h;
}

function drawProfile(ctx: Ctx, geometry: TourGeometry, facts: MugFacts, box: Box, palette: MugPalette, color: string): void {
  ctx.save();
  if (!geometry.hasHeights || geometry.minEle === null || geometry.maxEle === null || geometry.length <= 0) {
    // Without heights: the distance large instead of a profile.
    ctx.fillStyle = palette.ink;
    ctx.textBaseline = 'middle';
    ctx.font = font(900, Math.min(150, box.height * 0.55));
    ctx.fillText(facts.distance, box.x, box.y + box.height * 0.45);
    ctx.fillStyle = palette.muted;
    ctx.font = font(600, 28);
    ctx.fillText('Diese Tour hat keine Höhenangaben.', box.x, box.y + box.height * 0.85);
    ctx.restore();
    return;
  }
  const labelSpace = box.height < 250 ? 38 : 44;
  const plot = { x: box.x, y: box.y + labelSpace, width: box.width, height: box.height - labelSpace - (box.height < 250 ? 36 : 40) };
  const span = Math.max(40, geometry.maxEle - geometry.minEle);
  const low = geometry.minEle - (span - (geometry.maxEle - geometry.minEle)) / 2;
  const px = (along: number) => plot.x + (along / geometry.length) * plot.width;
  const py = (ele: number) => plot.y + plot.height - ((ele - low) / span) * plot.height;
  const base = plot.y + plot.height;
  const sections = profileSamples(geometry, 0, geometry.length, 420);
  const gradient = ctx.createLinearGradient(0, plot.y, 0, base);
  gradient.addColorStop(0, withAlpha(color, 0.34));
  gradient.addColorStop(1, withAlpha(color, 0.03));
  for (const samples of sections) {
    ctx.beginPath();
    ctx.moveTo(px(samples[0][0]), base);
    for (const [along, ele] of samples) ctx.lineTo(px(along), py(ele));
    ctx.lineTo(px(samples[samples.length - 1][0]), base);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.beginPath();
    samples.forEach(([along, ele], i) => (i ? ctx.lineTo(px(along), py(ele)) : ctx.moveTo(px(along), py(ele))));
    ctx.strokeStyle = color;
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.strokeStyle = palette.divider;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(plot.x, base + 2);
  ctx.lineTo(plot.x + plot.width, base + 2);
  ctx.stroke();

  // The highest point with its height.
  let top = 0;
  for (let i = 1; i < geometry.points.length; i++) {
    if ((geometry.points[i].ele ?? -Infinity) > (geometry.points[top].ele ?? -Infinity)) top = i;
  }
  const tx = px(geometry.along[top]);
  const ty = py(geometry.points[top].ele!);
  ctx.beginPath();
  ctx.arc(tx, ty, 11, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = palette.bg;
  ctx.stroke();
  const text = `▲ ${formatNumber(geometry.maxEle)} m`;
  ctx.font = font(800, 28);
  const w = ctx.measureText(text).width;
  ctx.fillStyle = palette.ink;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, Math.min(Math.max(tx - w / 2, plot.x), plot.x + plot.width - w), Math.max(ty - 24, box.y + 28));

  // Distance at both ends of the axis.
  ctx.fillStyle = palette.muted;
  ctx.font = font(700, 23);
  ctx.textAlign = 'left';
  ctx.fillText('0 km', plot.x, base + 34);
  ctx.textAlign = 'right';
  ctx.fillText(facts.distance, plot.x + plot.width, base + 34);
  ctx.restore();
}

function drawFooter(ctx: Ctx, design: MugDesign, facts: MugFacts, box: Box, palette: MugPalette, panorama: boolean): void {
  const lines: { text: string; mono: boolean }[] = [];
  if (design.note.trim()) lines.push({ text: design.note.trim(), mono: false });
  if (design.peak && facts.peak) lines.push({ text: `▲ ${formatNumber(facts.peak.ele)} m · ${formatCoordinate(facts.peak.lat, facts.peak.lon)}`, mono: true });
  if (!lines.length) return;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (!panorama && lines.length === 2) {
    // The one-sided mug has room for one line: both parts in it.
    ctx.fillStyle = palette.muted;
    ctx.fillText(fitText(ctx, `${lines[0].text} · ${lines[1].text}`, 650, 26, 18, box.width), box.x, box.y + 40);
    ctx.restore();
    return;
  }
  let y = box.y + 40;
  for (const line of lines) {
    ctx.fillStyle = line.mono ? palette.muted : palette.ink;
    const text = line.mono ? fitText(ctx, line.text, 650, 27, 18, box.width) : fitText(ctx, line.text, 650, panorama ? 32 : 28, 20, box.width);
    ctx.fillText(text, box.x, y);
    y += 52;
  }
  ctx.restore();
}

// The fox of the BergFuchs sign (public/icons/bergfuchs.svg, viewBox 0 0 100 100), drawn as vectors so
// that it stays sharp at 300 DPI.
const FOX_PARTS: [string, string][] = [
  ['#f97316', 'M26 22 L40 40 L24 46 Z'],
  ['#f97316', 'M74 22 L60 40 L76 46 Z'],
  ['#7c2d12', 'M29 26 L38 38 L28 42 Z'],
  ['#7c2d12', 'M71 26 L62 38 L72 42 Z'],
  ['#f97316', 'M50 32 C64 32 76 42 76 54 C76 66 64 80 50 80 C36 80 24 66 24 54 C24 42 36 32 50 32 Z'],
  ['#ffedd5', 'M30 52 C30 62 38 74 50 78 C42 78 28 68 27 56 Z'],
  ['#ffedd5', 'M70 52 C70 62 62 74 50 78 C58 78 72 68 73 56 Z'],
  ['#ffedd5', 'M50 58 C55 58 59 62 59 66 C59 72 54 77 50 77 C46 77 41 72 41 66 C41 62 45 58 50 58 Z'],
  ['#99f6e4', 'M50 9 L63 29 L37 29 Z'],
  ['#ffffff', 'M50 9 L55.4 17.3 L52.6 19.6 L50 17.6 L47.4 19.6 L44.6 17.3 Z'],
];

/** The fox in a teal disc, centred at (cx, cy). */
export function drawFoxBadge(ctx: Ctx, cx: number, cy: number, radius: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#0d9488';
  ctx.fill();
  const size = radius * 1.55;
  ctx.translate(cx - size / 2, cy - size / 2 - radius * 0.02);
  ctx.scale(size / 100, size / 100);
  for (const [fill, d] of FOX_PARTS) {
    ctx.fillStyle = fill;
    ctx.fill(new Path2D(d));
  }
  ctx.fillStyle = '#431407';
  for (const [x, y, r] of [[50, 66, 4.2], [39, 52, 3.4], [61, 52, 3.4]]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Letters along a circle: on the upper arc read clockwise, on the lower arc upright from left to right. */
function textOnArc(ctx: Ctx, text: string, cx: number, cy: number, radius: number, centre: number, upper: boolean): void {
  const letters = [...text];
  const widths = letters.map((letter) => ctx.measureText(letter).width);
  const total = widths.reduce((sum, w) => sum + w, 0);
  let angle = centre - (upper ? 1 : -1) * (total / radius) / 2;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  letters.forEach((letter, i) => {
    const step = widths[i] / radius;
    const a = angle + (upper ? 1 : -1) * step / 2;
    ctx.save();
    ctx.translate(cx + radius * Math.cos(a), cy + radius * Math.sin(a));
    ctx.rotate(upper ? a + Math.PI / 2 : a - Math.PI / 2);
    ctx.fillText(letter, 0, 0);
    ctx.restore();
    angle += (upper ? 1 : -1) * step;
  });
  ctx.restore();
}

function drawStamp(ctx: Ctx, box: Box, facts: MugFacts, palette: MugPalette, color: string, scale: number): void {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const r = Math.min(box.width, box.height) / 2 - 8 * scale;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 7 * scale;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 4 * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2.5 * scale;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 26 * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.58, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = font(800, 31 * scale);
  ctx.letterSpacing = `${3.5 * scale}px`;
  textOnArc(ctx, 'BERGFUCHS · TOUR-ERINNERUNG', cx, cy, r - 62 * scale, -Math.PI / 2, true);
  const below = [facts.distance, facts.ascent, facts.year ? String(facts.year) : null].filter(Boolean).join(' · ').toUpperCase();
  ctx.font = font(800, 31 * scale);
  textOnArc(ctx, below, cx, cy, r - 62 * scale, Math.PI / 2, false);
  ctx.letterSpacing = '0px';
  // Small stars where the two texts meet.
  for (const side of [-1, 1]) {
    const a = side < 0 ? Math.PI : 0;
    ctx.beginPath();
    ctx.arc(cx + (r - 62 * scale) * Math.cos(a), cy + (r - 62 * scale) * Math.sin(a), 7 * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  drawFoxBadge(ctx, cx, cy, r * 0.5);
  if (palette.dark) {
    // A thin light ring keeps the teal disc apart from the dark background.
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawPolaroid(ctx: Ctx, photo: Picture, box: Box, caption: string, scale: number): void {
  const frameW = Math.min(box.width * 0.8, box.height * 0.68);
  const frameH = frameW * 1.18;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(0.035);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.24)';
  ctx.shadowBlur = 34 * scale;
  ctx.shadowOffsetY = 14 * scale;
  roundRect(ctx, -frameW / 2, -frameH / 2, frameW, frameH, 14 * scale);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  const pad = frameW * 0.055;
  const imgW = frameW - 2 * pad;
  const imgH = frameH - pad - frameH * 0.17;
  const x = -frameW / 2 + pad;
  const y = -frameH / 2 + pad;
  const ratio = imgW / imgH;
  let sw = photo.width, sh = photo.height, sx = 0, sy = 0;
  if (photo.width / photo.height > ratio) { sw = photo.height * ratio; sx = (photo.width - sw) / 2; }
  else { sh = photo.width / ratio; sy = (photo.height - sh) / 2; }
  ctx.save();
  roundRect(ctx, x, y, imgW, imgH, 6 * scale);
  ctx.clip();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(photo, sx, sy, sw, sh, x, y, imgW, imgH);
  ctx.restore();
  if (caption) {
    ctx.fillStyle = '#3f4e46';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = fitText(ctx, caption, 650, frameW * 0.052, 16 * scale, frameW - 2 * pad);
    ctx.fillText(text, 0, frameH / 2 - frameH * 0.085);
  }
  ctx.restore();
}

/**
 * Draws the print into `canvas` (which gets the size of the format). `photo`, if given, takes the
 * place of the stamp.
 */
export function drawMugArt(canvas: HTMLCanvasElement, tour: MugTour, design: MugDesign, photo: Picture | null, geometry = new TourGeometry(tour.points), facts = mugFacts(tour, geometry), ground: GroundPicture | null = null): MugLayout {
  const layout = mugLayout(design.format);
  if (canvas.width !== layout.width) canvas.width = layout.width;
  if (canvas.height !== layout.height) canvas.height = layout.height;
  const ctx = canvas.getContext('2d')!;
  const palette = MUG_BACKGROUNDS[design.background].palette;
  const color = trackColor(design);
  const panorama = design.format === 'panorama';
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  drawContours(ctx, layout, palette, `${tour.name}|${tour.points.length}`);
  ctx.strokeStyle = palette.divider;
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 14]);
  for (const x of layout.dividers) {
    ctx.beginPath();
    ctx.moveTo(x, layout.route.y + 70);
    ctx.lineTo(x, layout.route.y + layout.route.height - 70);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  const small = routeScale(design.format);
  const picture = design.ground !== 'lines' ? ground : null;
  if (picture) drawGround(ctx, picture, layout.route, palette, small);
  drawRoute(ctx, geometry, routeBox(layout.route, Boolean(picture), small), palette, color, facts, small, Boolean(picture));
  const headingBottom = drawHeading(ctx, design, facts, layout.heading, palette, panorama);
  drawProfile(ctx, geometry, facts, profileBelow(layout.profile, headingBottom), palette, color);
  drawFooter(ctx, design, facts, layout.footer, palette, panorama);
  if (photo) drawPolaroid(ctx, photo, layout.side, '', small);
  else drawStamp(ctx, layout.side, facts, palette, color, panorama ? 0.88 : 0.66);
  ctx.restore();
  return layout;
}

/** Guides for the preview of the sheet only, never in the saved file: safe margin and zones. */
export function drawGuides(ctx: Ctx, layout: MugLayout, scale = 1): void {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.strokeStyle = 'rgba(214, 86, 30, 0.8)';
  ctx.lineWidth = 4;
  ctx.setLineDash([16, 12]);
  ctx.strokeRect(layout.safe, layout.safe, layout.width - 2 * layout.safe, layout.height - 2 * layout.safe);
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(214, 86, 30, 0.95)';
  ctx.font = font(700, 22, MONO);
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(`SICHERHEITSRAND ${layout.safe} PX · NICHT IM DRUCK`, layout.safe + 12, layout.safe - 12);
  ctx.restore();
}
