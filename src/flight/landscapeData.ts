/**
 * The landscape layers of the tour flight as data: the manifest of public/data/landscape/, the
 * colours of the land cover classes, which tiles and which area of details a tour needs, and the
 * details (water, ways, bridges, buildings) decoded into the local frame. Pure, no DOM; drawn by
 * src/scene3d/landscapeLayer.ts. Built by scripts/build_landscape.py from ESA WorldCover (CC BY 4.0)
 * and OpenStreetMap (ODbL), served from the app's own origin.
 */
import { toLocal, type GeoPoint } from './localFrame';

export const LANDSCAPE_URL = '/data/landscape/';
export const LANDSCAPE_FORMAT = 'bergfuchs-landscape-v1';

/** West, south, east, north in degrees. */
export type Bbox = readonly [number, number, number, number];

export interface LandscapeArea {
  id: string;
  name: string;
  bbox: Bbox;
  /** Path of the details below LANDSCAPE_URL. */
  features: string;
  date: string;
}

export interface LandscapeManifest {
  landcover: { zoom: number; url: string; bbox: Bbox; tiles: readonly (readonly [number, number])[] };
  areas: readonly LandscapeArea[];
  attribution: readonly string[];
}

/** A rectangle in the local frame, metres east and north of the centre. */
export interface LocalRect {
  west: number;
  south: number;
  east: number;
  north: number;
}

type Rgb = readonly [number, number, number];

/**
 * Colours of the WorldCover classes, matched to the relief's own (meadow, forest, rock, snow) so
 * that both look like one landscape.
 */
export const LANDCOVER_COLOURS: Readonly<Record<number, Rgb>> = {
  10: [50, 80, 54], // tree cover
  20: [92, 116, 70], // shrubland
  30: [112, 144, 84], // grassland
  40: [164, 160, 104], // cropland
  50: [150, 142, 134], // built-up
  60: [162, 156, 144], // bare or sparse vegetation: rock and scree
  70: [238, 241, 244], // snow and ice
  80: [72, 112, 150], // permanent water
  90: [98, 128, 102], // herbaceous wetland
  95: [60, 96, 70], // mangroves
  100: [138, 144, 118], // moss and lichen
};

export const FOREST_CLASS = 10;

const isBbox = (value: unknown): value is Bbox =>
  Array.isArray(value) && value.length === 4 && value.every((n) => typeof n === 'number' && Number.isFinite(n)) && value[0] < value[2] && value[1] < value[3];

/** The manifest, checked; null if it is not one this version can read. */
export function parseManifest(json: unknown): LandscapeManifest | null {
  if (!json || typeof json !== 'object') return null;
  const value = json as Record<string, unknown>;
  if (value.format !== LANDSCAPE_FORMAT) return null;
  const cover = value.landcover as Record<string, unknown> | undefined;
  if (!cover || !Number.isInteger(cover.zoom) || typeof cover.url !== 'string' || !isBbox(cover.bbox) || !Array.isArray(cover.tiles)) return null;
  const tiles = (cover.tiles as unknown[]).filter((t): t is [number, number] => Array.isArray(t) && t.length === 2 && t.every(Number.isInteger));
  const areas = (Array.isArray(value.areas) ? value.areas : []).filter((a): a is LandscapeArea => {
    const area = a as Partial<LandscapeArea>;
    return typeof area?.id === 'string' && typeof area.features === 'string' && isBbox(area.bbox) && !area.features.includes('..');
  });
  const attribution = (Array.isArray(value.attribution) ? value.attribution : []).filter((s): s is string => typeof s === 'string');
  return { landcover: { zoom: cover.zoom as number, url: cover.url, bbox: cover.bbox, tiles }, areas, attribution };
}

/** Web Mercator: the tile coordinates of a point (fractional: the part after the point is the place in the tile). */
export function mercator(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = 2 ** zoom;
  const phi = (lat * Math.PI) / 180;
  return { x: ((lon + 180) / 360) * n, y: ((1 - Math.asinh(Math.tan(phi)) / Math.PI) / 2) * n };
}

/** Degrees of a tile corner (x, y may be fractional). */
export function mercatorToGeo(x: number, y: number, zoom: number): GeoPoint {
  const n = 2 ** zoom;
  return { lon: (x / n) * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI };
}

/** The local rectangle that holds a box of degrees. */
export function bboxToLocal(center: GeoPoint, bbox: Bbox): LocalRect {
  const corners = [
    toLocal(center, bbox[1], bbox[0]),
    toLocal(center, bbox[1], bbox[2]),
    toLocal(center, bbox[3], bbox[0]),
    toLocal(center, bbox[3], bbox[2]),
  ];
  return {
    west: Math.min(...corners.map((c) => c.east)),
    east: Math.max(...corners.map((c) => c.east)),
    south: Math.min(...corners.map((c) => c.north)),
    north: Math.max(...corners.map((c) => c.north)),
  };
}

export function intersect(a: LocalRect, b: LocalRect): LocalRect | null {
  const rect = { west: Math.max(a.west, b.west), south: Math.max(a.south, b.south), east: Math.min(a.east, b.east), north: Math.min(a.north, b.north) };
  return rect.west < rect.east && rect.south < rect.north ? rect : null;
}

/** What a tour needs of the landscape layers; null where there are none. */
export interface LandscapeChoice {
  /** Land cover: the part of the frame it covers, and its tiles there. */
  cover: LocalRect;
  tiles: (readonly [number, number])[];
  /** The area of details (water, ways, buildings) the tour lies in, with its rectangle. */
  area: LandscapeArea | null;
  areaRect: LocalRect | null;
}

/**
 * The tiles and the area of details for the landscape around a tour. `frame`: the part of the
 * landscape that matters, in the local frame (the fine part of the grid and a little more).
 */
export function chooseLandscape(manifest: LandscapeManifest, center: GeoPoint, frame: LocalRect): LandscapeChoice | null {
  const cover = intersect(bboxToLocal(center, manifest.landcover.bbox), frame);
  if (!cover) return null;
  const zoom = manifest.landcover.zoom;
  const tiles = manifest.landcover.tiles.filter(([x, y]) => {
    const nw = mercatorToGeo(x, y, zoom);
    const se = mercatorToGeo(x + 1, y + 1, zoom);
    return intersect(bboxToLocal(center, [nw.lon, se.lat, se.lon, nw.lat]), cover) !== null;
  });
  if (!tiles.length) return null;
  // The area with the largest share of the frame (a tour lies in at most one in practice).
  let area: LandscapeArea | null = null;
  let areaRect: LocalRect | null = null;
  let best = 0;
  for (const candidate of manifest.areas) {
    const rect = intersect(bboxToLocal(center, candidate.bbox), frame);
    const size = rect ? (rect.east - rect.west) * (rect.north - rect.south) : 0;
    if (rect && size > best) {
      best = size;
      area = candidate;
      areaRect = bboxToLocal(center, candidate.bbox);
    }
  }
  return { cover, tiles, area, areaRect };
}

/** One line or ring of the details: metres east and north of the centre, in pairs. */
export type LocalLine = Float64Array;

export interface LandscapeDetails {
  water: { river: boolean; width: number; line: LocalLine }[];
  /** Lakes and wide rivers: outer ring first, then holes. */
  waterAreas: LocalLine[][];
  /** kind 0 main road, 1 street, 2 track, 3 path. */
  roads: { kind: number; width: number; line: LocalLine }[];
  rail: { width: number; line: LocalLine }[];
  /** kind as roads, 4 railway. */
  bridges: { kind: number; width: number; line: LocalLine }[];
  /** kind 0 house, 1 church, 2 wooden hut or barn, 3 industry and trade. Ring without the repeated first point. */
  buildings: { height: number; kind: number; ring: LocalLine }[];
}

/** Coordinates as the build writes them: millionths of a degree from `origin`, as differences. */
export function decodeLine(coords: readonly number[], origin: readonly [number, number], scale: number, center: GeoPoint): LocalLine {
  const out = new Float64Array(coords.length);
  let x = 0;
  let y = 0;
  for (let i = 0; i + 1 < coords.length; i += 2) {
    x += coords[i];
    y += coords[i + 1];
    const local = toLocal(center, origin[1] + y * scale, origin[0] + x * scale);
    out[i] = local.east;
    out[i + 1] = local.north;
  }
  return out;
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const coordsOk = (c: unknown): c is number[] => Array.isArray(c) && c.length >= 4 && c.length % 2 === 0 && c.every(Number.isInteger);

/** The details of an area in the local frame; entries that do not fit the format are left out. */
export function decodeDetails(json: unknown, center: GeoPoint): LandscapeDetails | null {
  if (!json || typeof json !== 'object') return null;
  const value = json as Record<string, unknown>;
  const origin = value.origin as [number, number];
  const scale = value.scale as number;
  if (value.format !== LANDSCAPE_FORMAT || !Array.isArray(origin) || !finite(origin[0]) || !finite(origin[1]) || !finite(scale) || scale <= 0) return null;
  const list = (key: string): unknown[][] => (Array.isArray(value[key]) ? (value[key] as unknown[]).filter((e): e is unknown[] => Array.isArray(e)) : []);
  const line = (c: number[]) => decodeLine(c, origin, scale, center);
  const ring = (c: number[]) => {
    const decoded = line(c);
    const n = decoded.length;
    // Without the closing point: the first again.
    return n >= 4 && decoded[0] === decoded[n - 2] && decoded[1] === decoded[n - 1] ? decoded.subarray(0, n - 2) : decoded;
  };
  return {
    water: list('water').filter(([k, w, c]) => finite(k) && finite(w) && coordsOk(c)).map(([k, w, c]) => ({ river: k === 0, width: w as number, line: line(c as number[]) })),
    waterAreas: list('waterAreas')
      .filter((rings) => rings.length > 0 && rings.every((c) => coordsOk(c) && (c as number[]).length >= 8))
      .map((rings) => rings.map((c) => ring(c as number[]))),
    roads: list('roads').filter(([k, w, c]) => finite(k) && finite(w) && coordsOk(c)).map(([k, w, c]) => ({ kind: k as number, width: w as number, line: line(c as number[]) })),
    rail: list('rail').filter(([w, c]) => finite(w) && coordsOk(c)).map(([w, c]) => ({ width: w as number, line: line(c as number[]) })),
    bridges: list('bridges').filter(([k, w, c]) => finite(k) && finite(w) && coordsOk(c)).map(([k, w, c]) => ({ kind: k as number, width: w as number, line: line(c as number[]) })),
    buildings: list('buildings')
      .filter(([h, k, c]) => finite(h) && h > 0 && finite(k) && coordsOk(c) && (c as number[]).length >= 8)
      .map(([h, k, c]) => ({ height: h as number, kind: k as number, ring: ring(c as number[]) }))
      .filter((b) => b.ring.length >= 6),
  };
}
