import type { VectorTile } from '@mapbox/vector-tile';
import { mercatorToGeo, tileBbox } from '../flight/landscapeData';
import { fromLocal, toLocal } from '../terrain/reliefMap';
import { latToWorldY, lonToWorldX, metersPerPixel, tileKey } from '../terrain/tileMath';
import { loadOsmVectorTile, osmRetryAt } from '../terrain/osmVectorTiles';
import type { MapFrame } from './mapView';

const RAD = Math.PI / 180;
const MAX_LAT = 85.05112878;
const MAX_TILES = 72;
const MAX_REQUESTS = 4;
const PATHS = new Set(['path', 'footway', 'pedestrian', 'bridleway', 'steps']);
const MAJOR_ROADS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']);
const OPEN_LAND = new Set(['grass', 'grassland', 'meadow', 'park', 'recreation_ground', 'pasture']);
const CROP_LAND = new Set(['farmland', 'farmyard', 'orchard', 'vineyard']);

// Road widths and dashes are in screen pixels, independent of the tile's resolution.
const STYLES = {
  grass: { fill: '#adc37b66' },
  field: { fill: '#d3c27f59' },
  forest: { fill: '#254c31a8' },
  // Glaciers come in the water layer; near-white like snow and ice in the tour flight, under lakes.
  glacier: { fill: '#eef1f4e0' },
  water: { fill: '#4d8fa8' },
  building: { fill: '#c4b8aaae' },
  stream: { stroke: '#71a2b9', width: 1.1 },
  rail: { stroke: '#c3c0b7ad', width: 1, dash: [3, 3] },
  road: { stroke: '#f1ead6', width: 1.45 },
  major: { stroke: '#e7cc88', width: 2.2 },
  track: { stroke: '#edd0a0', width: 1.45, dash: [4, 2] },
  path: { stroke: '#f5ead2', width: 1.25, dash: [1, 2.6] },
  cycle: { stroke: '#92e3db', width: 1.75, dash: [5, 2] },
} satisfies Record<string, { fill: string } | { stroke: string; width: number; dash?: number[] }>;

type Style = keyof typeof STYLES;
type Tile = { z: number; x: number; y: number; key: string };
type PaintedTile = { lat: number; lon: number; width: number; height: number; paths: Map<Style, Path2D> };
type CacheEntry = { tile: PaintedTile } | { retryAt: number };

function landStyle(kind: unknown): Style | undefined {
  if (typeof kind !== 'string') return;
  if (kind === 'forest' || kind === 'wood') return 'forest';
  if (OPEN_LAND.has(kind)) return 'grass';
  if (CROP_LAND.has(kind)) return 'field';
}

/** Style of a water polygon: VersaTiles (Shortbread) lists glaciers there too, and they are not water. */
export function waterStyle(kind: unknown): 'glacier' | 'water' {
  return kind === 'glacier' ? 'glacier' : 'water';
}

function streetStyle(properties: Record<string, unknown>, z: number): Style | undefined {
  const { kind, rail, tunnel } = properties;
  if (tunnel === true || typeof kind !== 'string') return;
  if (rail === true) return z >= 11 ? 'rail' : undefined;
  if (MAJOR_ROADS.has(kind)) return 'major';
  if (kind === 'cycleway') return 'cycle';
  if (kind === 'track') return 'track';
  if (PATHS.has(kind)) return 'path';
  return z >= 12 ? 'road' : undefined;
}

function paintTile(source: VectorTile, { z, x, y }: Tile): PaintedTile {
  const [lon, south, east, lat] = tileBbox([x, y], z);
  const origin = { lat, lon };
  const width = toLocal(origin, lat, east).east;
  const height = -toLocal(origin, south, lon).north;
  const paths = new Map<Style, Path2D>();

  function collect(layerName: string, type: number, styleFor: (properties: Record<string, unknown>) => Style | undefined): void {
    const layer = source.layers[layerName];
    for (let i = 0; layer && i < layer.length; i += 1) {
      const feature = layer.feature(i);
      if (feature.type !== type) continue;
      const style = styleFor(feature.properties);
      if (!style) continue;
      let path = paths.get(style);
      if (!path) paths.set(style, path = new Path2D());
      for (const part of feature.loadGeometry()) {
        part.forEach((point, index) => {
          const pointLat = mercatorToGeo(x, y + point.y / feature.extent, z).lat;
          const px = point.x * width / feature.extent;
          const py = -toLocal(origin, pointLat, lon).north;
          if (index === 0) path.moveTo(px, py);
          else path.lineTo(px, py);
        });
        if (type === 3) path.closePath();
      }
    }
  }

  collect('land', 3, ({ kind }) => landStyle(kind));
  collect('ocean', 3, () => 'water');
  collect('water_polygons', 3, ({ kind }) => waterStyle(kind));
  collect('water_lines', 2, ({ tunnel }) => tunnel === true ? undefined : 'stream');
  collect('buildings', 3, ({ part }) => part === true ? undefined : 'building');
  collect('streets', 2, (properties) => streetStyle(properties, z));
  return { ...origin, width, height, paths };
}

/** A tile rectangle bounding the rotated viewport. Zoom out on large screens to bound requests. */
export function mapTileWindow(frame: MapFrame) {
  const lat = Math.max(-MAX_LAT, Math.min(MAX_LAT, frame.center.lat));
  const tilePixels = Math.max(220, Math.max(frame.width, frame.height) / 4);
  const zoom = Math.max(0, Math.min(14, Math.ceil(Math.log2(metersPerPixel(lat, 0, tilePixels) / frame.mpp))));
  const n = 2 ** zoom;
  const c = Math.cos(frame.heading * RAD);
  const s = Math.sin(frame.heading * RAD);
  const corners = [[0, 0], [frame.width, 0], [0, frame.height], [frame.width, frame.height]].map(([x, y]) => {
    const dx = (x - frame.originX) * frame.mpp;
    const dy = (y - frame.originY) * frame.mpp;
    return fromLocal({ lat, lon: frame.center.lon }, dx * c - dy * s, -dx * s - dy * c);
  });
  const xs = corners.map((point) => lonToWorldX(point.lon) * n);
  const ys = corners.map((point) => latToWorldY(Math.max(-MAX_LAT, Math.min(MAX_LAT, point.lat))) * n);
  return {
    zoom,
    left: Math.max(0, Math.floor(Math.min(...xs))), right: Math.min(n - 1, Math.floor(Math.max(...xs))),
    top: Math.max(0, Math.floor(Math.min(...ys))), bottom: Math.min(n - 1, Math.floor(Math.max(...ys))),
  };
}

function drawTile(ctx: CanvasRenderingContext2D, frame: MapFrame, tile: PaintedTile): void {
  const offset = toLocal(frame.center, tile.lat, tile.lon);
  ctx.save();
  ctx.translate(offset.east / frame.mpp, -offset.north / frame.mpp);
  ctx.scale(Math.cos(frame.center.lat * RAD) / Math.cos(tile.lat * RAD) / frame.mpp, 1 / frame.mpp);
  ctx.beginPath();
  ctx.rect(0, 0, tile.width, tile.height);
  ctx.clip();
  ctx.lineJoin = 'round';
  for (const [style, paint] of Object.entries(STYLES)) {
    const path = tile.paths.get(style as Style);
    if (!path) continue;
    if ('fill' in paint) {
      ctx.fillStyle = paint.fill;
      ctx.fill(path);
    } else {
      ctx.setLineDash('dash' in paint ? paint.dash.map((px) => px * frame.mpp) : []);
      ctx.strokeStyle = paint.stroke;
      ctx.lineWidth = paint.width * frame.mpp;
      ctx.stroke(path);
    }
  }
  ctx.restore();
}

/** Draws OSM over the relief, keeping the map usable while tiles load or when offline. */
export class MapLandscape {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly active = new Map<string, AbortController>();
  private wanted: Tile[] = [];
  private window = '';

  constructor(private readonly redraw: () => void, private readonly status: (text: string) => void) {}

  stop(): void {
    this.wanted = [];
    this.window = '';
    for (const request of this.active.values()) request.abort();
    this.active.clear();
    this.status('');
  }

  reconnect(): void {
    for (const [key, entry] of this.cache) if ('retryAt' in entry) this.cache.delete(key);
    this.redraw();
  }

  private load(): void {
    if (Date.now() < osmRetryAt()) return;
    for (const tile of this.wanted) {
      if (this.active.size >= MAX_REQUESTS) return;
      const cached = this.cache.get(tile.key);
      if (this.active.has(tile.key) || (cached && ('tile' in cached || cached.retryAt > Date.now()))) continue;
      const request = new AbortController();
      this.active.set(tile.key, request);
      void loadOsmVectorTile(tile.z, tile.x, tile.y, request.signal)
        .then((source) => source && !request.signal.aborted ? { tile: paintTile(source, tile) } : null)
        .catch(() => null)
        .then((entry) => {
          if (request.signal.aborted) return;
          this.cache.delete(tile.key);
          this.cache.set(tile.key, entry ?? { retryAt: Math.max(Date.now() + 45_000, osmRetryAt()) });
          if (this.cache.size > MAX_TILES) this.cache.delete(this.cache.keys().next().value!);
          this.active.delete(tile.key);
          this.redraw();
        });
    }
  }

  draw = (ctx: CanvasRenderingContext2D, frame: MapFrame): void => {
    const { zoom, left, right, top, bottom } = mapTileWindow(frame);
    const key = `${zoom}/${left}/${right}/${top}/${bottom}`;
    if (key !== this.window) {
      this.window = key;
      const tiles: Tile[] = [];
      for (let y = top; y <= bottom; y += 1) for (let x = left; x <= right; x += 1) tiles.push({ z: zoom, x, y, key: tileKey(zoom, x, y) });
      // Draw the part nearest the rider first; during zoom and panning stop requests for tiles left behind.
      const n = 2 ** zoom;
      const midX = lonToWorldX(frame.center.lon) * n;
      const midY = latToWorldY(frame.center.lat) * n;
      const distance = ({ x, y }: Tile) => Math.hypot(x + 0.5 - midX, y + 0.5 - midY);
      this.wanted = tiles.sort((a, b) => distance(a) - distance(b));
      const visible = new Set(tiles.map((tile) => tile.key));
      for (const [id, request] of this.active) {
        if (visible.has(id)) continue;
        request.abort();
        this.active.delete(id);
      }
    }
    this.load();
    ctx.save();
    ctx.translate(frame.originX, frame.originY);
    ctx.rotate(-frame.heading * RAD);
    let drawn = 0;
    for (const tile of this.wanted) {
      const cached = this.cache.get(tile.key);
      if (!cached || !('tile' in cached)) continue;
      drawTile(ctx, frame, cached.tile);
      drawn += 1;
    }
    ctx.restore();
    this.status(drawn ? '' : this.active.size ? 'Wege werden geladen …' : 'Wege gerade nicht verfügbar');
  };
}
