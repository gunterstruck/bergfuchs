import { classifyRings, VectorTile, type VectorTileFeature } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import { linePoint, type DrapedLine } from './drape';
import { bboxToLocal, emptyDetails, mercatorToGeo, tileBbox, tilesOver, type Cell, type LandscapeDetails, type LocalLine, type LocalRect } from './landscapeData';
import { toLocal, type GeoPoint } from './localFrame';
import { fetchSceneBytes } from './nrwScenes';

const TILES = 'https://sgx.geodatenzentrum.de/gdz_basemapde_vektor/tiles/v2/bm_web_de_3857';
const RADIUS = 2_400;
const PATH = new Set(['Weg, Pfad, Steig', 'Fußweg', '(Kletter-)Steig im Gebirge', 'Rad- und Fußweg', 'Radweg', 'Reitweg', 'Skaterstrecke']);
const TRACK = new Set(['Wirtschaftsweg', 'Hauptwirtschaftsweg']);
const STREET = new Set(['Gemeindestraße', 'Nicht öffentliche Straße', 'Sonstige öffentliche Straße']);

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

function surfaceRoad(feature: VectorTileFeature): number {
  const { klasse, bauwerk, zustand } = feature.properties;
  if (typeof klasse !== 'string' || bauwerk === 'Tunnel, Unterführung' || zustand === 'Im Bau' ||
      zustand === 'Außer Betrieb, stillgelegt, verlassen') return 0;
  if (PATH.has(klasse)) return 3;
  if (TRACK.has(klasse)) return 2;
  return STREET.has(klasse) ? 1 : 0;
}

function addTile(bytes: Uint8Array, cell: Cell, zoom: number, frame: GeoPoint, details: LandscapeDetails): void {
  const tile = new VectorTile(new Pbf(bytes));
  const roads = tile.layers.Verkehrslinie;
  for (let i = 0; roads && i < roads.length; i += 1) {
    const feature = roads.feature(i);
    const kind = surfaceRoad(feature);
    if (feature.type !== 2 || !kind) continue;
    for (const part of feature.loadGeometry()) {
      if (part.length < 2) continue;
      details.roads.push({ kind, width: kind === 3 ? 2 : kind === 2 ? 3 : 5, line: localLine(part, cell, zoom, feature.extent, frame) });
    }
  }
  const buildings = tile.layers.Gebaeudeflaeche;
  for (let i = 0; buildings && i < buildings.length; i += 1) {
    const feature = buildings.feature(i);
    const { klasse, lage, hoehe } = feature.properties;
    if (feature.type !== 3 || lage === 'Unter der Erdoberfläche') continue;
    for (const [outer] of classifyRings(feature.loadGeometry())) {
      if (outer.length < 4) continue;
      const height = typeof hoehe === 'number' && hoehe > 0 ? Math.min(120, hoehe) : 6;
      const kind = klasse === 'Kirche' || klasse === 'Kapelle' ? 1 : 0;
      details.buildings.push({ kind, height, ring: localLine(outer.slice(0, -1), cell, zoom, feature.extent, frame) });
    }
  }
}

/** Downloads detail for the land along a single tour. The rectangles of the local OSM packages
 * stay available and the renderer can leave them untouched when compositing this source. */
export async function loadMapDetails(frame: GeoPoint, line: DrapedLine, skip: LocalRect | null, signal: AbortSignal) {
  const count = Math.max(1, Math.min(320, Math.ceil(line.length / 500)));
  const points = Array.from({ length: count + 1 }, (_, i) => linePoint(line, line.length * i / count));
  if (skip && points.every(({ x, z }) => insideRect(skip, x, -z))) return null;
  const rect = {
    west: Math.min(...points.map(({ x }) => x)) - RADIUS,
    east: Math.max(...points.map(({ x }) => x)) + RADIUS,
    south: Math.min(...points.map(({ z }) => -z)) - RADIUS,
    north: Math.max(...points.map(({ z }) => -z)) + RADIUS,
  };

  function cellsNear(zoom: number): Cell[] {
    const cells = new Map<string, Cell>();
    for (const { x, z } of points) {
      const around = { west: x - RADIUS, east: x + RADIUS, south: -z - RADIUS, north: -z + RADIUS };
      for (const cell of tilesOver(frame, around, zoom)) cells.set(cell.join('/'), cell);
    }
    return [...cells.values()].filter((cell) => {
      if (!skip) return true;
      const box = bboxToLocal(frame, tileBbox(cell, zoom));
      return !insideRect(skip, box.west, box.south) || !insideRect(skip, box.east, box.north);
    });
  }

  const close = cellsNear(13);
  const zoom = close.length <= 120 ? 13 : 12;
  const cells = zoom === 13 ? close : cellsNear(zoom);
  const details = emptyDetails();
  for (let cursor = 0; cursor < cells.length; cursor += 6) {
    signal.throwIfAborted();
    const wave = cells.slice(cursor, cursor + 6);
    await Promise.allSettled(wave.map(async (cell) => {
      const bytes = await fetchSceneBytes(`${TILES}/${zoom}/${cell[0]}/${cell[1]}.pbf`, signal);
      signal.throwIfAborted();
      addTile(bytes, cell, zoom, frame, details);
    }));
  }
  signal.throwIfAborted();
  return { details, rect, points };
}
