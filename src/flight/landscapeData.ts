/**
 * The landscape layers of the tour flight as data: the manifest of public/data/landscape/, the
 * colours of the land cover classes, which cells a tour needs, and the details (water, ways,
 * bridges, buildings) decoded into the local frame. Pure, no DOM; drawn by
 * src/scene3d/landscapeLayer.ts. Built by scripts/build_landscape_de.py (Germany and the Alpine countries, in cells)
 * and scripts/build_landscape.py (an area of full detail) from ESA WorldCover (CC BY 4.0) and
 * OpenStreetMap (ODbL), served from the app's own origin.
 */
import { fromLocal, toLocal, type GeoPoint } from './localFrame';

export const LANDSCAPE_URL = '/data/landscape/';
export const LANDSCAPE_FORMAT = 'bergfuchs-landscape-v2';
/** The details of an area of full detail: one JSON file (as built for the Partnachklamm). */
export const AREA_FORMAT = 'bergfuchs-landscape-v1';
/** Pixels of a tile of land cover; a cell holds (2^(pixelZoom − zoom))² of them. */
export const TILE = 256;

/** West, south, east, north in degrees. */
export type Bbox = readonly [number, number, number, number];

/** A Web Mercator tile: x, y. */
export type Cell = readonly [number, number];

export interface LandscapeArea {
  id: string;
  name: string;
  bbox: Bbox;
  /** Path of the details below LANDSCAPE_URL. */
  features: string;
  date: string;
}

/** Files of one layer, one per Web Mercator tile ("cell") of `zoom`, at `url` below LANDSCAPE_URL. */
export interface CellLayer {
  zoom: number;
  url: string;
  /** The cells there are, by "x/y". */
  cells: ReadonlySet<string>;
}

export interface LandscapeManifest {
  /** Land cover: per cell a picture of size × size pixels, those of `pixelZoom`. */
  landcover: CellLayer & { pixelZoom: number; size: number };
  /** Details in cells, in layers ("base": water, main roads, railways, bridges, important buildings). */
  details: readonly (CellLayer & { id: string; date: string })[];
  /** Areas of full detail (all ways and buildings), each one JSON file. */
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

/** A path below LANDSCAPE_URL with {x} and {y} (and {z}) in it: nothing outside, no other host. */
const isCellUrl = (url: unknown): url is string => typeof url === 'string' && url.includes('{x}') && url.includes('{y}') && !url.includes('..') && !/^([a-z]+:|\/)/i.test(url);

/** At most this many cells in a layer (Germany and the Alpine countries have some 1 300). */
const MAX_CELLS = 50_000;

/** Cells as the build writes them, rows of runs: {"y": [[x0, x1], ...]}; null if broken. */
export function parseCells(rows: unknown, zoom: number): Set<string> | null {
  if (!rows || typeof rows !== 'object' || Array.isArray(rows)) return null;
  const n = 2 ** zoom;
  const cells = new Set<string>();
  for (const [key, runs] of Object.entries(rows as Record<string, unknown>)) {
    const y = Number(key);
    if (!Number.isInteger(y) || y < 0 || y >= n || !Array.isArray(runs)) return null;
    for (const run of runs as unknown[]) {
      if (!Array.isArray(run) || run.length !== 2 || !run.every(Number.isInteger) || run[0] < 0 || run[0] > run[1] || run[1] >= n) return null;
      if (cells.size + run[1] - run[0] + 1 > MAX_CELLS) return null;
      for (let x = run[0]; x <= run[1]; x += 1) cells.add(`${x}/${y}`);
    }
  }
  return cells;
}

const zoomOk = (zoom: unknown): zoom is number => Number.isInteger(zoom) && (zoom as number) >= 0 && (zoom as number) <= 16;

/** The manifest, checked; null if it is not one this version can read. */
export function parseManifest(json: unknown): LandscapeManifest | null {
  if (!json || typeof json !== 'object') return null;
  const value = json as Record<string, unknown>;
  if (value.format !== LANDSCAPE_FORMAT) return null;
  const cover = value.landcover as Record<string, unknown> | undefined;
  if (!cover || !zoomOk(cover.zoom) || !zoomOk(cover.pixelZoom) || !isCellUrl(cover.url)) return null;
  const { zoom, pixelZoom } = cover as { zoom: number; pixelZoom: number };
  if (pixelZoom < zoom || pixelZoom - zoom > 4 || cover.size !== TILE * 2 ** (pixelZoom - zoom)) return null;
  const cells = parseCells(cover.cells, zoom);
  if (!cells) return null;
  const details = (Array.isArray(value.details) ? value.details : []).flatMap((entry) => {
    const layer = entry as Record<string, unknown>;
    if (typeof layer?.id !== 'string' || !zoomOk(layer.zoom) || !isCellUrl(layer.url)) return [];
    const layerCells = parseCells(layer.cells, layer.zoom);
    return layerCells ? [{ id: layer.id, zoom: layer.zoom, url: layer.url, cells: layerCells, date: typeof layer.date === 'string' ? layer.date : '' }] : [];
  });
  const areas = (Array.isArray(value.areas) ? value.areas : []).filter((a): a is LandscapeArea => {
    const area = a as Partial<LandscapeArea>;
    return typeof area?.id === 'string' && typeof area.features === 'string' && isBbox(area.bbox) && !area.features.includes('..') && !/^([a-z]+:|\/)/i.test(area.features);
  });
  const attribution = (Array.isArray(value.attribution) ? value.attribution : []).filter((s): s is string => typeof s === 'string');
  return { landcover: { zoom, pixelZoom, size: cover.size as number, url: cover.url, cells }, details, areas, attribution };
}

/** The address of a cell's file. */
export function cellUrl(layer: { url: string; zoom: number }, [x, y]: Cell): string {
  return LANDSCAPE_URL + layer.url.replace('{z}', String(layer.zoom)).replace('{x}', String(x)).replace('{y}', String(y));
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

/** West, south, east, north of a tile. */
export function tileBbox([x, y]: Cell, zoom: number): Bbox {
  const nw = mercatorToGeo(x, y, zoom);
  const se = mercatorToGeo(x + 1, y + 1, zoom);
  return [nw.lon, se.lat, se.lon, nw.lat];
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

/** The tiles of `zoom` that a local rectangle touches. */
export function tilesOver(center: GeoPoint, rect: LocalRect, zoom: number): Cell[] {
  const corners = [
    fromLocal(center, rect.west, rect.south),
    fromLocal(center, rect.east, rect.south),
    fromLocal(center, rect.west, rect.north),
    fromLocal(center, rect.east, rect.north),
  ].map((geo) => mercator(geo.lat, geo.lon, zoom));
  const n = 2 ** zoom;
  // One tile more on each side: the edges of the rectangle bend a little in degrees.
  const x0 = Math.max(0, Math.floor(Math.min(...corners.map((c) => c.x))) - 1);
  const x1 = Math.min(n - 1, Math.floor(Math.max(...corners.map((c) => c.x))) + 1);
  const y0 = Math.max(0, Math.floor(Math.min(...corners.map((c) => c.y))) - 1);
  const y1 = Math.min(n - 1, Math.floor(Math.max(...corners.map((c) => c.y))) + 1);
  const out: Cell[] = [];
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      if (intersect(bboxToLocal(center, tileBbox([x, y], zoom)), rect)) out.push([x, y]);
    }
  }
  return out;
}

/**
 * The land cover of a tour is put together in one picture of at most this many pixels across
 * (phones refuse far larger canvases): for a long tour every second or fourth pixel is taken.
 */
export const MOSAIC_MAX = 3_072;

/** What a tour needs of the landscape layers; null where there are none. */
export interface LandscapeChoice {
  /** Land cover: the part of the frame it covers, its cells, and the tiles needed of them (at the pixel zoom). */
  cover: LocalRect;
  cells: Cell[];
  tiles: Cell[];
  /** Every how manyth pixel of the land cover is taken (1, 2, 4, …), so that it fits MOSAIC_MAX. */
  step: number;
  /** Cells of details over the frame, per layer. */
  details: { id: string; layer: CellLayer; cells: Cell[] }[];
  /** The area of full detail the tour lies in, with its rectangle. */
  area: LandscapeArea | null;
  areaRect: LocalRect | null;
}

/**
 * The cells and the area of full detail for the landscape around a tour. `frame`: the part of the
 * landscape that matters, in the local frame (the fine part of the grid and a little more).
 */
export function chooseLandscape(manifest: LandscapeManifest, center: GeoPoint, frame: LocalRect): LandscapeChoice | null {
  const { zoom, pixelZoom, cells: coverCells } = manifest.landcover;
  const shift = 2 ** (pixelZoom - zoom);
  const parent = ([x, y]: Cell): Cell => [Math.floor(x / shift), Math.floor(y / shift)];
  const tiles = tilesOver(center, frame, pixelZoom).filter((tile) => coverCells.has(parent(tile).join('/')));
  if (!tiles.length) return null;
  const cells = [...new Set(tiles.map((tile) => parent(tile).join('/')))].map((key) => key.split('/').map(Number) as unknown as Cell);
  let held: LocalRect | null = null;
  for (const tile of tiles) {
    const rect = bboxToLocal(center, tileBbox(tile, pixelZoom));
    held = held
      ? { west: Math.min(held.west, rect.west), south: Math.min(held.south, rect.south), east: Math.max(held.east, rect.east), north: Math.max(held.north, rect.north) }
      : rect;
  }
  const cover = intersect(held!, frame);
  if (!cover) return null;
  const across = Math.max(
    Math.max(...tiles.map(([x]) => x)) - Math.min(...tiles.map(([x]) => x)) + 1,
    Math.max(...tiles.map(([, y]) => y)) - Math.min(...tiles.map(([, y]) => y)) + 1,
  );
  let step = 1;
  while ((across * TILE) / step > MOSAIC_MAX && step < 16) step *= 2;
  const details = manifest.details
    .map((layer) => ({ id: layer.id, layer, cells: tilesOver(center, frame, layer.zoom).filter((cell) => layer.cells.has(cell.join('/'))) }))
    .filter((entry) => entry.cells.length > 0);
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
  return { cover, cells, tiles, step, details, area, areaRect };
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

/** The details of an area of full detail in the local frame; entries that do not fit the format are left out. */
export function decodeDetails(json: unknown, center: GeoPoint): LandscapeDetails | null {
  if (!json || typeof json !== 'object') return null;
  const value = json as Record<string, unknown>;
  const origin = value.origin as [number, number];
  const scale = value.scale as number;
  if (value.format !== AREA_FORMAT || !Array.isArray(origin) || !finite(origin[0]) || !finite(origin[1]) || !finite(scale) || scale <= 0) return null;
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

export function emptyDetails(): LandscapeDetails {
  return { water: [], waterAreas: [], roads: [], rail: [], bridges: [], buildings: [] };
}

/** Start of a file of details of one cell (after gunzip): "BFD", version 1. */
export const CELL_MAGIC = [0x42, 0x46, 0x44, 0x01] as const;
/** Coordinates in the cells: units of 1e-5 degree. */
const CELL_UNITS = 1e5;

/**
 * The details of one cell (a .det file of scripts/build_landscape_de.py, unpacked) in the local
 * frame; null if it is not one. Sections of layers this version does not know are skipped.
 */
export function decodeCell(bytes: Uint8Array, center: GeoPoint): LandscapeDetails | null {
  if (bytes.length < CELL_MAGIC.length || CELL_MAGIC.some((b, i) => bytes[i] !== b)) return null;
  let pos: number = CELL_MAGIC.length;
  let end = bytes.length;
  const unsigned = (): number => {
    let value = 0;
    let scale = 1;
    for (;;) {
      if (pos >= end) throw new RangeError('Die Datei endet zu früh.');
      const byte = bytes[pos++];
      value += (byte & 0x7f) * scale;
      if (byte < 0x80) return value;
      scale *= 128;
      if (scale > 2 ** 49) throw new RangeError('Zahl zu lang.');
    }
  };
  const signed = (): number => {
    const value = unsigned();
    return value % 2 ? -(value + 1) / 2 : value / 2;
  };
  const out = emptyDetails();
  try {
    const originLon = signed();
    const originLat = signed();
    while (pos < bytes.length) {
      end = bytes.length;
      const layer = unsigned();
      const length = unsigned();
      if (pos + length > bytes.length) return null;
      end = pos + length;
      if (layer < 1 || layer > 6) {
        pos = end;
        continue;
      }
      const count = unsigned();
      // The points run on from one entry to the next within a section.
      let x = 0;
      let y = 0;
      const line = (): LocalLine => {
        const n = unsigned();
        // Two bytes per point at least.
        if (2 * n > end - pos) throw new RangeError('Zu viele Punkte.');
        const points = new Float64Array(2 * n);
        for (let i = 0; i < n; i += 1) {
          x += signed();
          y += signed();
          const local = toLocal(center, (originLat + y) / CELL_UNITS, (originLon + x) / CELL_UNITS);
          points[2 * i] = local.east;
          points[2 * i + 1] = local.north;
        }
        return points;
      };
      for (let k = 0; k < count; k += 1) {
        if (layer === 2) {
          const rings = Array.from({ length: unsigned() }, line);
          if (rings.length && rings[0].length >= 6) out.waterAreas.push(rings.filter((ring) => ring.length >= 6));
          continue;
        }
        if (layer === 4) {
          const width = unsigned() / 10;
          const points = line();
          if (points.length >= 4) out.rail.push({ width, line: points });
          continue;
        }
        const a = unsigned();
        const b = unsigned();
        const points = line();
        if (layer === 6) {
          if (a > 0 && points.length >= 6) out.buildings.push({ height: a / 10, kind: b, ring: points });
        } else if (points.length >= 4) {
          if (layer === 1) out.water.push({ river: a === 0, width: b / 10, line: points });
          else if (layer === 3) out.roads.push({ kind: a, width: b / 10, line: points });
          else out.bridges.push({ kind: a, width: b / 10, line: points });
        }
      }
      if (pos !== end) return null;
    }
  } catch {
    return null;
  }
  return out;
}

/** The details of several cells as one. */
export function mergeDetails(parts: readonly LandscapeDetails[]): LandscapeDetails {
  const out = emptyDetails();
  for (const part of parts) {
    for (const key of Object.keys(out) as (keyof LandscapeDetails)[]) (out[key] as unknown[]).push(...(part[key] as unknown[]));
  }
  return out;
}

function touches(line: LocalLine, rect: LocalRect): boolean {
  for (let i = 0; i + 1 < line.length; i += 2) {
    if (line[i] >= rect.west && line[i] <= rect.east && line[i + 1] >= rect.south && line[i + 1] <= rect.north) return true;
  }
  return false;
}

/** The buildings and bridges with a point in `rect`: those that stand as blocks and decks. */
export function solidsIn(details: LandscapeDetails, rect: LocalRect): Pick<LandscapeDetails, 'buildings' | 'bridges'> {
  return {
    buildings: details.buildings.filter((building) => touches(building.ring, rect)),
    bridges: details.bridges.filter((bridge) => touches(bridge.line, rect)),
  };
}
