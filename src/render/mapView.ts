import { toLocal } from '../terrain/reliefMap';
import type { Place, PlaceKind, PoiKind } from '../types';
import { formatDistance } from '../ui/describe';
import { KIND_ICON } from './labels';
import { drawTour, TOUR_COLOUR, type MapTour, type TourPill } from './tourLayer';
import { drawSkyOnMap } from './skyLayer';
import type { SkySnapshot } from '../sky/skyModel';

const RAD = Math.PI / 180;

/** How the map lies on the screen. */
export interface MapFrame {
  width: number;
  height: number;
  /** Screen position of the user. */
  originX: number;
  originY: number;
  /** Direction at the top of the screen (degrees). */
  heading: number;
  /** Metres per CSS pixel. */
  mpp: number;
  /** The user's position. */
  center: { lat: number; lon: number };
  /** Screen rows covered by the header (top) and the footer (bottom): no labels there. */
  top: number;
  bottom: number;
}

/** Where the user stands on the screen: a little below the middle, so more lies ahead. */
export function mapOrigin(width: number, height: number): { x: number; y: number } {
  return { x: width / 2, y: height * (height > width ? 0.62 : 0.58) };
}

export function localToScreen(frame: MapFrame, east: number, north: number): { x: number; y: number } {
  const c = Math.cos(frame.heading * RAD);
  const s = Math.sin(frame.heading * RAD);
  return { x: frame.originX + (east * c - north * s) / frame.mpp, y: frame.originY - (east * s + north * c) / frame.mpp };
}

export function mapPoint(frame: MapFrame, lat: number, lon: number): { x: number; y: number } {
  const { east, north } = toLocal(frame.center, lat, lon);
  return localToScreen(frame, east, north);
}

/** Distance (m) from the user to the farthest screen corner: what a map image must cover at any rotation. */
export function coverRadius(frame: Pick<MapFrame, 'width' | 'height' | 'originX' | 'originY' | 'mpp'>): number {
  const dx = Math.max(frame.originX, frame.width - frame.originX);
  const dy = Math.max(frame.originY, frame.height - frame.originY);
  return Math.hypot(dx, dy) * frame.mpp;
}

/** Ring distances are round: "500 m", "2 km", "20 km". */
export function ringLabel(meters: number): string {
  return meters < 1_000 ? `${Math.round(meters)} m` : `${(meters / 1_000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} km`;
}

/** The largest of 1, 2, 5 × 10ⁿ that is not above the value. */
export function niceStep(value: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(value, 1e-9)));
  const unit = value / power;
  return (unit >= 5 ? 5 : unit >= 2 ? 2 : 1) * power;
}

export interface MapPoi {
  id: string;
  name: string;
  lat: number;
  lon: number;
  kind: PoiKind;
  ele: number;
  /** An own target (star). */
  own: boolean;
  /** Visible from here (white) or hidden behind terrain (grey). */
  visible: boolean;
  /** The guided target. */
  target: boolean;
  /** Higher goes first when labels compete for space. */
  priority: number;
}

export interface ReliefLayer {
  bitmap: CanvasImageSource;
  center: { lat: number; lon: number };
  halfSide: number;
}

export interface MapScene {
  relief: ReliefLayer | null;
  /** Draws the selected map layer below the GPX route, labels and rider. */
  landscape?: (ctx: CanvasRenderingContext2D, frame: MapFrame) => void;
  pois: MapPoi[];
  /** Place names around (all kinds; drawMap picks those that suit the scale). */
  places: Place[];
  target: { name: string; lat: number; lon: number; distance: number } | null;
  /** The active tour, drawn under the points and labels. */
  tour?: MapTour | null;
  /** Recent recorded fixes, with breaks where recording paused. */
  ride?: readonly { lat: number; lon: number; segment: number }[];
  /** Sun and moon as a sun path chart around you (switch under ⚙), under everything but the rings. */
  sky?: SkySnapshot | null;
  /** GPS accuracy (m), drawn as a circle; null in the demo. */
  accuracy: number | null;
  fontFamily: string;
  /**
   * The map around the user (default): distance rings, viewing cone and the user's dot at the origin.
   * False for the map on the computer: a scale bar instead, nothing at the origin.
   */
  self?: boolean;
}

/** A scale bar for the map on the computer: a round length of about 80–200 px and its label. */
export function scaleBar(mpp: number, maxPx = 200): { meters: number; px: number; label: string } {
  let meters = niceStep(maxPx * mpp);
  if (meters / mpp < 60) meters *= 2;
  return { meters, px: meters / mpp, label: ringLabel(meters) };
}

/** A tappable area of the map, in CSS pixels. */
export interface MapHit {
  id: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

const TEAL = '#0d9488';
const LABEL_HEIGHT = 22;
const MAX_LABELS = 32;
const MAX_PLACE_LABELS = 24;
const widthCache = new Map<string, number>();

const PLACE_ORDER: Record<PlaceKind, number> = { city: 0, town: 1, village: 2, suburb: 3, hamlet: 4 };
/** Up to which scale (metres per CSS pixel) a kind of place is named: villages only when zoomed in. */
export const PLACE_MAX_MPP: Record<PlaceKind, number> = { city: Infinity, town: 160, village: 45, suburb: 14, hamlet: 9 };
const PLACE_STYLE: Record<PlaceKind, { font: string; size: number; colour: string }> = {
  city: { font: '800 16px', size: 16, colour: '#fffaf0' },
  town: { font: '700 14px', size: 14, colour: '#fffaf0' },
  village: { font: '600 12.5px', size: 12.5, colour: '#f3eee4' },
  suburb: { font: '600 11.5px', size: 11.5, colour: 'rgba(243,238,228,0.9)' },
  hamlet: { font: 'italic 500 11px', size: 11, colour: 'rgba(243,238,228,0.85)' },
};

/** Order among places of one kind: bigger, better known and nearer first. */
export function placeScore(place: Pick<Place, 'pop' | 'links'>, distance: number): number {
  return 40 * Math.log10(1 + (place.pop ?? 0)) + 25 * Math.log1p(place.links ?? 0) - 30 * Math.log(Math.max(distance, 300) / 1_000);
}

export interface PlaceCandidate {
  place: Place;
  x: number;
  y: number;
}

/**
 * Place names that suit the scale and lie on the screen, in the order they get room: cities, towns,
 * villages, districts, hamlets, and within a kind by placeScore.
 */
export function placeCandidates(frame: MapFrame, places: Place[]): PlaceCandidate[] {
  return places
    .filter((place) => frame.mpp <= PLACE_MAX_MPP[place.kind])
    .map((place) => {
      const { east, north } = toLocal(frame.center, place.lat, place.lon);
      return { place, ...localToScreen(frame, east, north), score: placeScore(place, Math.hypot(east, north)) };
    })
    .filter(({ x, y }) => x > -60 && x < frame.width + 60 && y > frame.top - 10 && y < frame.bottom + 10)
    .sort((a, b) => PLACE_ORDER[a.place.kind] - PLACE_ORDER[b.place.kind] || b.score - a.score)
    .slice(0, 400)
    .map(({ place, x, y }) => ({ place, x, y }));
}

function textWidth(ctx: CanvasRenderingContext2D, text: string): number {
  const key = `${ctx.font}|${text}`;
  let width = widthCache.get(key);
  if (width === undefined) {
    width = ctx.measureText(text).width;
    if (widthCache.size > 2_000) widthCache.clear();
    widthCache.set(key, width);
  }
  return width;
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

/** Text with a dark halo, readable on any part of the relief. */
function haloText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, colour = '#ffffff', halo = 3.5): void {
  ctx.lineJoin = 'round';
  ctx.lineWidth = halo;
  ctx.strokeStyle = 'rgba(7,23,20,0.85)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

/** Where the line from the origin towards (x, y) leaves the inner screen rectangle. */
function edgePoint(frame: MapFrame, x: number, y: number, margin: number): { x: number; y: number } {
  const dx = x - frame.originX;
  const dy = y - frame.originY;
  const left = margin;
  const right = frame.width - margin;
  const top = frame.top + margin;
  const bottom = frame.bottom - margin;
  let t = 1;
  if (dx > 0) t = Math.min(t, (right - frame.originX) / dx);
  if (dx < 0) t = Math.min(t, (left - frame.originX) / dx);
  if (dy > 0) t = Math.min(t, (bottom - frame.originY) / dy);
  if (dy < 0) t = Math.min(t, (top - frame.originY) / dy);
  return { x: frame.originX + dx * t, y: frame.originY + dy * t };
}

/**
 * Draws the map in viewing direction: relief, distance rings, points with labels, the line to the
 * guided target, the user and a north arrow. Returns the tappable label areas.
 */
export function drawMap(ctx: CanvasRenderingContext2D, frame: MapFrame, scene: MapScene): MapHit[] {
  const { width, height, originX, originY, mpp } = frame;
  ctx.fillStyle = '#0e1a17';
  ctx.fillRect(0, 0, width, height);

  // Relief, north up in its own frame, turned so that the viewing direction points up.
  if (scene.relief) {
    const { bitmap, center, halfSide } = scene.relief;
    const offset = toLocal(frame.center, center.lat, center.lon);
    ctx.save();
    ctx.translate(originX, originY);
    ctx.rotate(-frame.heading * RAD);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, (offset.east - halfSide) / mpp, (-offset.north - halfSide) / mpp, (2 * halfSide) / mpp, (2 * halfSide) / mpp);
    ctx.restore();
  }
  scene.landscape?.(ctx, frame);

  // Darker at the top and bottom, behind the header and footer.
  const shade = ctx.createLinearGradient(0, 0, 0, height);
  shade.addColorStop(0, 'rgba(7,23,20,0.55)');
  shade.addColorStop(Math.min(0.3, (frame.top + 30) / height), 'rgba(7,23,20,0)');
  shade.addColorStop(Math.max(0.7, (frame.bottom - 30) / height), 'rgba(7,23,20,0)');
  shade.addColorStop(1, 'rgba(7,23,20,0.6)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);

  const font = (weight: number, size: number) => `${weight} ${size}px ${scene.fontFamily}`;

  // Distance rings, about two within the shorter half of the screen.
  const self = scene.self !== false;
  const step = niceStep((Math.min(width, height) / 2) * mpp / 2);
  const farthest = self && !scene.landscape ? coverRadius(frame) : 0;
  ctx.save();
  ctx.font = font(700, 11);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const reserved: Box[] = [];
  if (!self) {
    // Scale bar at the lower left.
    const bar = scaleBar(mpp);
    const x0 = 16;
    const y0 = frame.bottom - 18;
    ctx.lineCap = 'butt';
    for (const [colour, lineWidth] of [['rgba(7,23,20,0.75)', 6], ['#ffffff', 2.5]] as const) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.moveTo(x0, y0 - 6);
      ctx.lineTo(x0, y0);
      ctx.lineTo(x0 + bar.px, y0);
      ctx.lineTo(x0 + bar.px, y0 - 6);
      ctx.stroke();
    }
    ctx.textAlign = 'left';
    haloText(ctx, bar.label, x0 + 6, y0 - 12, 'rgba(255,255,255,0.95)');
    reserved.push({ x0: x0 - 4, y0: y0 - 22, x1: x0 + Math.max(bar.px, 60) + 4, y1: y0 + 6 });
  }
  for (let r = step; r < farthest && r / step <= 12; r += step) {
    // Set each time: the halo of the ring label changes the stroke.
    ctx.setLineDash([5, 6]);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.arc(originX, originY, r / mpp, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Label where the ring crosses the line to the lower right (rarely where the labels are).
    const lx = originX + (r / mpp) * Math.SQRT1_2;
    const ly = originY + (r / mpp) * Math.SQRT1_2;
    if (lx < width - 24 && ly < frame.bottom - 10) {
      haloText(ctx, ringLabel(r), lx, ly, 'rgba(255,255,255,0.92)');
      reserved.push({ x0: lx - 22, y0: ly - 8, x1: lx + 22, y1: ly + 8 });
    }
  }
  ctx.restore();

  if (self && scene.sky) drawSkyOnMap(ctx, frame, scene.sky, scene.fontFamily);

  // The active tour: under the target line, the points and the labels.
  let tourPill: TourPill | null = null;
  const tourHits: MapHit[] = [];
  if (scene.tour) {
    const drawn = drawTour(ctx, frame, scene.tour, (text) => {
      ctx.font = font(800, 12.5);
      return textWidth(ctx, text);
    });
    tourPill = drawn.pill;
    tourHits.push(...drawn.hits);
  }
  if (scene.ride?.length) {
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.beginPath();
    let segment = -1;
    for (const point of scene.ride) {
      const { x, y } = mapPoint(frame, point.lat, point.lon);
      if (point.segment === segment) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
      segment = point.segment;
    }
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#071714c9';
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = '#79f5dd';
    ctx.stroke();
    ctx.restore();
  }

  // Line to the guided target.
  let targetEdge: { x: number; y: number } | null = null;
  if (scene.target) {
    const p = mapPoint(frame, scene.target.lat, scene.target.lon);
    const inside = p.x > 12 && p.x < width - 12 && p.y > frame.top + 12 && p.y < frame.bottom - 12;
    const end = inside ? p : edgePoint(frame, p.x, p.y, 28);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(7,23,20,0.55)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(originX, originY);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([10, 8]);
    ctx.stroke();
    ctx.restore();
    if (!inside) targetEdge = end;
  }
  // The pill for a target beyond the edge (drawn last); computed here so labels keep off it.
  let targetPill: { x0: number; y0: number; w: number; text: string } | null = null;
  if (scene.target && targetEdge) {
    ctx.font = font(800, 12.5);
    const text = `${scene.target.name} · ${formatDistance(scene.target.distance)}`;
    const w = textWidth(ctx, text) + 34;
    const x0 = Math.max(8, Math.min(width - 8 - w, targetEdge.x - w / 2));
    const y0 = Math.max(frame.top + 4, Math.min(frame.bottom - 4 - 28, targetEdge.y - 14));
    targetPill = { x0, y0, w, text };
  }

  // Accuracy circle and viewing cone.
  if (self && scene.accuracy !== null && scene.accuracy / mpp > 10) {
    ctx.beginPath();
    ctx.arc(originX, originY, scene.accuracy / mpp, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(94,234,212,0.12)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(94,234,212,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  if (self) {
    const cone = ctx.createRadialGradient(originX, originY, 4, originX, originY, 90);
    cone.addColorStop(0, 'rgba(94,234,212,0.55)');
    cone.addColorStop(1, 'rgba(94,234,212,0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(originX, originY);
    ctx.arc(originX, originY, 90, -Math.PI / 2 - 0.42, -Math.PI / 2 + 0.42);
    ctx.closePath();
    ctx.fill();
  }

  // Points: markers for all, labels for the most important ones that find room. Place names share
  // the room: own targets and the guided target first, then cities and towns, then the other points,
  // then villages, districts and hamlets. A name sits on its place, or just above or below it where
  // that keeps it off the markers; a city or town that finds no such spot still gets its name, over markers.
  const hits: MapHit[] = [];
  const labelHits: MapHit[] = [];
  const placed: Box[] = [...reserved, ...(self ? [{ x0: originX - 14, y0: originY - 14, x1: originX + 14, y1: originY + 14 }] : [])];
  if (targetPill) placed.push({ x0: targetPill.x0, y0: targetPill.y0, x1: targetPill.x0 + targetPill.w, y1: targetPill.y0 + 28 });
  if (tourPill) placed.push({ x0: tourPill.x0, y0: tourPill.y0, x1: tourPill.x0 + tourPill.w, y1: tourPill.y0 + 28 });
  // Start and finish of the tour can be tapped where no point lies on top.
  hits.push(...tourHits);
  const onScreen = scene.pois
    .map((poi) => ({ poi, ...mapPoint(frame, poi.lat, poi.lon) }))
    .filter(({ x, y }) => x > -10 && x < width + 10 && y > frame.top - 10 && y < frame.bottom + 10)
    .sort((a, b) => b.poi.priority - a.poi.priority)
    .slice(0, 400);
  const markers: Box[] = onScreen.map(({ x, y }) => ({ x0: x - 6, y0: y - 6, x1: x + 6, y1: y + 6 }));
  for (const { poi, x, y } of onScreen) hits.push({ id: poi.id, x0: x - 12, y0: y - 12, x1: x + 12, y1: y + 12 });
  const fits = (box: Box) => box.x0 > 4 && box.x1 < width - 4 && box.y0 > frame.top && box.y1 < frame.bottom && !placed.some((other) => overlaps(box, other));

  let labels = 0;
  const drawnLabels: { poi: MapPoi; x: number; y: number; box: Box; text: string }[] = [];
  const labelPoi = ({ poi, x, y }: (typeof onScreen)[number]) => {
    if (labels >= MAX_LABELS && !poi.target) return;
    ctx.font = font(700, 12.5);
    const text = `${KIND_ICON[poi.kind]} ${poi.name}${poi.own ? ' ★' : ''}`;
    const w = textWidth(ctx, text) + 16;
    const above = { x0: x - w / 2, y0: y - 9 - LABEL_HEIGHT, x1: x + w / 2, y1: y - 9 };
    const below = { x0: x - w / 2, y0: y + 9, x1: x + w / 2, y1: y + 9 + LABEL_HEIGHT };
    const box = fits(above) ? above : fits(below) ? below : null;
    if (!box) return;
    placed.push(box);
    labels += 1;
    drawnLabels.push({ poi, x, y, box, text });
    labelHits.push({ id: poi.id, ...box });
  };

  const names: { place: Place; x: number; y: number }[] = [];
  const candidates = placeCandidates(frame, scene.places);
  const nameFont = (kind: PlaceKind) => `${PLACE_STYLE[kind].font} ${scene.fontFamily}`;
  const labelPlace = ({ place, x, y }: PlaceCandidate) => {
    if (names.length >= MAX_PLACE_LABELS) return;
    ctx.font = nameFont(place.kind);
    const half = textWidth(ctx, place.name) / 2 + 3;
    const halfHeight = PLACE_STYLE[place.kind].size / 2 + 2;
    const boxAt = ([dx, dy]: [number, number]) => ({ x0: x + dx - half, y0: y + dy - halfHeight, x1: x + dx + half, y1: y + dy + halfHeight });
    const clear = (box: Box) => fits(box) && !markers.some((marker) => overlaps(box, marker));
    const shift = 2 * halfHeight + 2;
    const side = half + 8;
    // Cities and towns may move further, e.g. off the user's own dot in the town centre, and if
    // markers leave no room they cover a few rather than lose their name.
    const major = PLACE_ORDER[place.kind] <= PLACE_ORDER.town;
    const spots: [number, number][] = major
      ? [[0, 0], [0, -shift], [0, shift], [side, 0], [-side, 0], [0, -2 * shift], [0, 2 * shift]]
      : [[0, 0], [0, -shift], [0, shift]];
    const spot = spots.find((at) => clear(boxAt(at))) ?? (major ? spots.find((at) => fits(boxAt(at))) : undefined);
    if (!spot) return;
    placed.push(boxAt(spot));
    names.push({ place, x: x + spot[0], y: y + spot[1] });
  };
  const isMajor = (candidate: PlaceCandidate) => PLACE_ORDER[candidate.place.kind] <= PLACE_ORDER.town;

  for (const entry of onScreen) if (entry.poi.target || entry.poi.own) labelPoi(entry);
  for (const candidate of candidates) if (isMajor(candidate)) labelPlace(candidate);
  for (const entry of onScreen) if (!entry.poi.target && !entry.poi.own) labelPoi(entry);
  for (const candidate of candidates) if (!isMajor(candidate)) labelPlace(candidate);

  // Labels win over markers they cover (hitAt searches from the end).
  hits.push(...labelHits);
  // Markers first, labels on top.
  for (const { poi, x, y } of onScreen) {
    ctx.beginPath();
    ctx.arc(x, y, poi.target ? 6 : 4, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    if (poi.target) {
      ctx.fillStyle = '#5eead4';
      ctx.strokeStyle = '#071714';
      ctx.fill();
      ctx.stroke();
    } else if (poi.visible) {
      ctx.fillStyle = poi.own ? '#fcd34d' : '#ffffff';
      ctx.strokeStyle = 'rgba(7,23,20,0.9)';
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(7,23,20,0.7)';
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.strokeStyle = poi.own ? '#fcd34d' : 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
  // Place names over the markers (a city name may cover a few), below the labels of points.
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  for (const { place, x, y } of names) {
    ctx.font = nameFont(place.kind);
    haloText(ctx, place.name, x, y + 0.5, PLACE_STYLE[place.kind].colour, place.kind === 'city' ? 4 : 3.5);
  }
  ctx.textAlign = 'left';
  ctx.font = font(700, 12.5);
  for (const { poi, box, text } of drawnLabels) {
    roundRect(ctx, box.x0, box.y0, box.x1 - box.x0, LABEL_HEIGHT, 9);
    ctx.fillStyle = poi.target ? 'rgba(13,148,136,0.95)' : poi.visible ? 'rgba(7,23,20,0.82)' : 'rgba(7,23,20,0.62)';
    ctx.fill();
    ctx.fillStyle = poi.visible || poi.target ? '#ffffff' : 'rgba(255,255,255,0.78)';
    ctx.fillText(text, box.x0 + 8, (box.y0 + box.y1) / 2 + 0.5);
    if (poi.own) {
      // Colour the star like the camera labels.
      const starX = box.x0 + 8 + textWidth(ctx, text) - textWidth(ctx, '★');
      ctx.fillStyle = '#fcd34d';
      ctx.fillText('★', starX, (box.y0 + box.y1) / 2 + 0.5);
    }
  }

  // The guided target beyond the screen edge: a pill with its name and distance.
  if (targetPill && targetEdge) {
    const { x0, y0, w, text } = targetPill;
    ctx.font = font(800, 12.5);
    roundRect(ctx, x0, y0, w, 28, 14);
    ctx.fillStyle = 'rgba(13,148,136,0.96)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, x0 + 26, y0 + 14.5);
    // Arrow towards the target.
    const angle = Math.atan2(targetEdge.y - originY, targetEdge.x - originX);
    ctx.save();
    ctx.translate(x0 + 14, y0 + 14);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-5, -5.5);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-5, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    hits.push({ id: '__target', x0, y0, x1: x0 + w, y1: y0 + 28 });
  }

  // The tour beyond the screen edge: a pill in the tour colour with its distance.
  if (tourPill) {
    const { x0, y0, w, text, angle } = tourPill;
    ctx.font = font(800, 12.5);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    roundRect(ctx, x0, y0, w, 28, 14);
    ctx.fillStyle = TOUR_COLOUR;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(7,23,20,0.6)';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, x0 + 26, y0 + 14.5);
    ctx.save();
    ctx.translate(x0 + 14, y0 + 14);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-5, -5.5);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-5, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    hits.push({ id: '__tour', x0, y0, x1: x0 + w, y1: y0 + 28 });
  }

  // The user.
  if (self) {
    ctx.beginPath();
    ctx.arc(originX, originY, 8, 0, Math.PI * 2);
    ctx.fillStyle = TEAL;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  }

  // North arrow below the header, on the right.
  const nx = width - 34;
  const ny = frame.top + 34;
  ctx.beginPath();
  ctx.arc(nx, ny, 21, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(7,23,20,0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.save();
  ctx.translate(nx, ny);
  ctx.rotate(-frame.heading * RAD);
  ctx.beginPath();
  ctx.moveTo(0, -15);
  ctx.lineTo(5, -2);
  ctx.lineTo(-5, -2);
  ctx.closePath();
  ctx.fillStyle = '#f87171';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, 15);
  ctx.lineTo(5, 2);
  ctx.lineTo(-5, 2);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fill();
  ctx.restore();
  ctx.font = font(800, 10);
  ctx.textAlign = 'center';
  const north = { x: nx - Math.sin(frame.heading * RAD) * 29, y: ny - Math.cos(frame.heading * RAD) * 29 };
  haloText(ctx, 'N', north.x, north.y);
  hits.push({ id: '__north', x0: nx - 22, y0: ny - 22, x1: nx + 22, y1: ny + 22 });

  return hits;
}

/** The topmost tappable area at a point (later entries lie on top). */
export function hitAt(hits: MapHit[], x: number, y: number): string | null {
  for (let i = hits.length - 1; i >= 0; i -= 1) {
    const hit = hits[i];
    if (x >= hit.x0 && x <= hit.x1 && y >= hit.y0 && y <= hit.y1) return hit.id;
  }
  return null;
}
