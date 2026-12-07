import { classifyRings, VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import { linePoint, type DrapedLine } from './drape';
import { bboxToLocal, decodeCell, emptyDetails, LANDSCAPE_URL, mercatorToGeo, tileBbox, tilesOver, type Cell, type LandscapeDetails, type LocalLine, type LocalRect } from './landscapeData';
import { parseDetailIndex } from './localDetails';
import { toLocal, type GeoPoint } from './localFrame';
import { fetchSceneBytes } from './nrwScenes';
import { gunzip, isGzip } from '../terrain/demCodec';

const PACK = `${LANDSCAPE_URL}osm/local/`;
const HOSTED_PACK = import.meta.env.VITE_OSM_DETAILS_PACK?.trim();
const TILES = 'https://tiles.versatiles.org/tiles/osm-vector';
const ROAD_REACH = 2_400;
const BUILDING_REACH = 1_200;
const ROAD_ZOOM = 13;
const BUILDING_ZOOM = 14;
const REMOTE_TILE_LIMIT = 144;
const PATHS = new Set(['path', 'footway', 'cycleway', 'bridleway', 'steps', 'pedestrian']);
const STREETS = new Set(['residential', 'living_street', 'service', 'unclassified', 'road']);

let retryTilesAt = 0;

export function insideRect(rect: LocalRect, east: number, north: number): boolean {
  return east >= rect.west && east <= rect.east && north >= rect.south && north <= rect.north;
}

function localLine(points: readonly { x: number; y: number }[], cell: Cell, zoom: number, extent: number, frame: GeoPoint): LocalLine {
  const line = new Float64Array(points.length * 2);
  points.forEach(({ x, y }, i) => {
    const geo = mercatorToGeo(cell[0] + x / extent, cell[1] + y / extent, zoom);
    const point = toLocal(frame, geo.lat, geo.lon);
    line[2 * i] = point.east;
    line[2 * i + 1] = point.north;
  });
  return line;
}

function addRoads(tile: VectorTile, cell: Cell, frame: GeoPoint, roads: LandscapeDetails['roads']): void {
  const layer = tile.layers.streets;
  for (let i = 0; layer && i < layer.length; i += 1) {
    const feature = layer.feature(i);
    const { kind, bridge, tunnel } = feature.properties;
    if (feature.type !== 2 || typeof kind !== 'string' || bridge === true || tunnel === true) continue;
    // The base layer already contains main roads, rail and bridge decks.
    const style = PATHS.has(kind) ? 3 : kind === 'track' ? 2 : STREETS.has(kind) ? 1 : 0;
    if (!style) continue;
    for (const part of feature.loadGeometry()) {
      if (part.length < 2) continue;
      roads.push({ kind: style, width: style === 3 ? 2 : style === 2 ? 3 : 5, line: localLine(part, cell, ROAD_ZOOM, feature.extent, frame) });
    }
  }
}

function addBuildings(tile: VectorTile, cell: Cell, frame: GeoPoint, buildings: LandscapeDetails['buildings']): void {
  const layer = tile.layers.buildings;
  for (let i = 0; layer && i < layer.length; i += 1) {
    const feature = layer.feature(i);
    const { height, part } = feature.properties;
    // Building parts in Shortbread have offsets; the scenery uses a single block per footprint.
    if (feature.type !== 3 || part === true) continue;
    for (const [outer] of classifyRings(feature.loadGeometry())) {
      if (outer.length < 4) continue;
      const roof = typeof height === 'number' && height > 0 ? Math.min(170, height) : 6;
      buildings.push({ kind: 0, height: roof, ring: localLine(outer.slice(0, -1), cell, BUILDING_ZOOM, feature.extent, frame) });
    }
  }
}

async function vectorTile(cell: Cell, zoom: number, signal: AbortSignal): Promise<VectorTile | null> {
  if (Date.now() < retryTilesAt) return null;
  const response = await fetch(`${TILES}/${zoom}/${cell[0]}/${cell[1]}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    credentials: 'omit',
    referrerPolicy: 'origin',
  });
  if (response.status === 429) {
    const retry = response.headers.get('Retry-After');
    const seconds = retry === null ? NaN : Number(retry);
    const delay = Number.isFinite(seconds) ? seconds * 1_000 : Date.parse(retry ?? '') - Date.now();
    retryTilesAt = Date.now() + (Number.isFinite(delay) ? Math.max(1_000, delay) : 60_000);
    await response.body?.cancel();
    return null;
  }
  if (!response.ok) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  return new VectorTile(new Pbf(isGzip(bytes) ? new Uint8Array(await gunzip(bytes)) : bytes));
}

type RoutePoint = { x: number; z: number };

function cellsNear(frame: GeoPoint, points: readonly RoutePoint[], zoom: number, radius: number, skip: LocalRect | null): Cell[] {
  const cells = new Map<string, Cell>();
  for (const { x, z } of points) {
    const around = { west: x - radius, east: x + radius, south: -z - radius, north: -z + radius };
    for (const cell of tilesOver(frame, around, zoom)) cells.set(cell.join('/'), cell);
  }
  if (!skip) return [...cells.values()];
  return [...cells.values()].filter((cell) => {
    const box = bboxToLocal(frame, tileBbox(cell, zoom));
    return !insideRect(skip, box.west, box.south) || !insideRect(skip, box.east, box.north);
  });
}

function evenlySpaced<T>(items: readonly T[], limit: number): T[] {
  if (items.length <= limit) return [...items];
  return Array.from({ length: limit }, (_, i) => items[Math.floor((i + 0.5) * items.length / limit)]);
}

async function loadPack(root: string, frame: GeoPoint, cells: readonly Cell[], details: LandscapeDetails, filled: Set<string>, signal: AbortSignal): Promise<void> {
  const index = await fetch(`${root}manifest.json`, { signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]), credentials: 'omit' })
    .then(async (response) => response.ok ? parseDetailIndex(await response.json()) : null)
    .catch(() => null);
  if (!index || index.zoom !== ROAD_ZOOM) return;

  const available = cells.filter((cell) => index.cells.has(cell.join('/')) && !filled.has(cell.join('/')));
  for (let cursor = 0; cursor < available.length; cursor += 4) {
    signal.throwIfAborted();
    const batch = available.slice(cursor, cursor + 4);
    const parts = await Promise.allSettled(batch.map(async (cell) => {
      const bytes = await fetchSceneBytes(`${root}${index.zoom}/${cell[0]}/${cell[1]}.det`, signal);
      return decodeCell(bytes, frame);
    }));
    parts.forEach((result, i) => {
      const data = result.status === 'fulfilled' ? result.value : null;
      if (!data || (!data.roads.length && !data.buildings.length)) return;
      details.roads.push(...data.roads);
      details.buildings.push(...data.buildings);
      filled.add(batch[i].join('/'));
    });
  }
}

/** Assemble the OSM details for this tour. The shipped BFD cells take precedence over Shortbread. */
export async function loadMapDetails(frame: GeoPoint, line: DrapedLine, skip: LocalRect | null, signal: AbortSignal) {
  const count = Math.max(1, Math.min(320, Math.ceil(line.length / 500)));
  const points = Array.from({ length: count + 1 }, (_, i) => linePoint(line, line.length * i / count));
  if (skip && points.every(({ x, z }) => insideRect(skip, x, -z))) return null;
  const rect = {
    west: Math.min(...points.map(({ x }) => x)) - ROAD_REACH,
    east: Math.max(...points.map(({ x }) => x)) + ROAD_REACH,
    south: Math.min(...points.map(({ z }) => -z)) - ROAD_REACH,
    north: Math.max(...points.map(({ z }) => -z)) + ROAD_REACH,
  };

  const roadCells = cellsNear(frame, points, ROAD_ZOOM, ROAD_REACH, skip);
  const details = emptyDetails();
  const packed = new Set<string>();
  await loadPack(PACK, frame, roadCells, details, packed, signal);
  if (HOSTED_PACK) await loadPack(HOSTED_PACK.replace(/\/?$/, '/'), frame, roadCells, details, packed, signal);
  signal.throwIfAborted();
  const roadTiles = roadCells.filter((cell) => !packed.has(cell.join('/')));
  const needsBuildings = ([x, y]: Cell) => !packed.has(`${Math.floor(x / 2)}/${Math.floor(y / 2)}`);
  const buildingTiles = cellsNear(frame, points, BUILDING_ZOOM, BUILDING_REACH, skip).filter(needsBuildings);

  // Keep requests bounded to this view. On long tours the route itself gets priority over its surroundings.
  const offered = roadTiles.length + buildingTiles.length;
  let roads = roadTiles;
  let buildings = buildingTiles;
  if (offered > REMOTE_TILE_LIMIT) {
    const nearRoads = cellsNear(frame, points, ROAD_ZOOM, 650, skip).filter((cell) => !packed.has(cell.join('/')));
    const nearBuildings = cellsNear(frame, points, BUILDING_ZOOM, 450, skip).filter(needsBuildings);
    const roadBudget = Math.min(roadTiles.length, Math.max(Math.floor(REMOTE_TILE_LIMIT / 2), nearRoads.length));
    roads = evenlySpaced(nearRoads, Math.min(roadBudget, REMOTE_TILE_LIMIT));
    buildings = evenlySpaced(nearBuildings, REMOTE_TILE_LIMIT - roads.length);
  }
  const requests = [
    ...roads.map((cell) => ({ cell, zoom: ROAD_ZOOM })),
    ...buildings.map((cell) => ({ cell, zoom: BUILDING_ZOOM })),
  ];
  let received = 0;
  for (let cursor = 0; cursor < requests.length; cursor += 4) {
    signal.throwIfAborted();
    const batch = requests.slice(cursor, cursor + 4);
    const parts = await Promise.allSettled(batch.map(async ({ cell, zoom }) => {
      const tile = await vectorTile(cell, zoom, signal);
      if (!tile) return null;
      const roads: LandscapeDetails['roads'] = [];
      const buildings: LandscapeDetails['buildings'] = [];
      if (zoom === ROAD_ZOOM) addRoads(tile, cell, frame, roads);
      else addBuildings(tile, cell, frame, buildings);
      return { roads, buildings };
    }));
    for (const result of parts) {
      if (result.status !== 'fulfilled' || !result.value) continue;
      details.roads.push(...result.value.roads);
      details.buildings.push(...result.value.buildings);
      received += 1;
    }
    if (Date.now() < retryTilesAt) break;
  }
  signal.throwIfAborted();
  return { details, rect, points, partial: received < offered };
}
