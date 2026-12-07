/**
 * The landscape layers of the tour flight: land cover (forest, meadow, rock, snow, water) on the
 * relief, rivers, lakes, main roads and railways, and near the tour bridges and the buildings that
 * stand out (churches, castles, towers, huts); in an area of full detail (the Partnachklamm) all
 * ways and buildings. Loaded from the app's own origin (public/data/landscape/, built by
 * scripts/build_landscape_de.py for all of Germany and scripts/build_landscape.py for an area) only
 * where there are data; switched on and off with "Nur Relief" / "Mit Landschaft". Without data the
 * tour flight stays as it was.
 *
 * Two textures on the ground: a far one over the fine part of the grid and beyond (land cover,
 * rivers, lakes, main roads, railways; some 12 m per pixel) and a near one around the tour (also
 * streams and ground plans, some 3–6 m per pixel). Both are drawn here once, with a 2D canvas.
 */
import { BufferAttribute, BufferGeometry, CanvasTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, type Scene, type ShaderMaterial, type Texture } from 'three';
import {
  cellUrl,
  chooseLandscape,
  decodeCell,
  decodeDetails,
  FOREST_CLASS,
  intersect,
  LANDCOVER_COLOURS,
  LANDSCAPE_URL,
  mercator,
  mergeDetails,
  parseManifest,
  solidsIn,
  TILE,
  type Cell,
  type LandscapeChoice,
  type LandscapeDetails,
  type LandscapeManifest,
  type LocalLine,
  type LocalRect,
} from '../flight/landscapeData';
import { detailCells, LOCAL_DETAIL_RADIUS, parseDetailIndex, type DetailCentre } from '../flight/localDetails';
import type { DrapedLine } from '../flight/drape';
import { gunzip, isGzip } from '../terrain/demCodec';
import { fromLocal, type GeoPoint } from '../flight/localFrame';
import type { TourFrame } from '../flight/tourFrame';
import { solidMaterial } from './landscape';
import { bridgeMesh, buildingMesh, type GroundAt, type SolidMesh } from './landscapeMesh';

/** How far the far texture reaches beyond the fine part of the grid (m). */
const FAR_MARGIN = 3_000;
const FAR_MAX_PIXELS = 1_536;
const FAR_LEAST_METRES = 12;
const NEAR_MAX_PIXELS = 2_048;
const NEAR_LEAST_METRES = 3;
/** Without an area of full detail, the near texture leaves out this much of the fine part's edge (m)… */
const NEAR_INSET = 2_500;
/** …but reaches at least this far from the centre. */
const NEAR_LEAST_HALF = 4_000;

const COVER_CREDIT = {
  text: 'Landbedeckung: © ESA WorldCover 2021 (CC BY 4.0)',
  html: 'Landbedeckung: <a href="https://esa-worldcover.org/" target="_blank" rel="noreferrer">© ESA WorldCover 2021</a> (CC BY 4.0)',
};
const OSM_CREDIT = {
  text: '© OpenStreetMap-Mitwirkende (ODbL)',
  html: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap-Mitwirkende</a> (ODbL)',
};
const WAY_CREDIT = {
  text: 'Wege und Gebäude: © GeoBasis-DE / BKG (2026) CC BY 4.0, für 3D aufbereitet',
  html: 'Wege und Gebäude: © GeoBasis-DE / <a href="https://www.bkg.bund.de" target="_blank" rel="noreferrer">BKG</a> (2026) <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, für 3D aufbereitet',
};

/**
 * The sources of the landscape layers, and what is left of the tour's own credit: a tour from
 * OpenStreetMap (the example tour) shares the line "Karte und Weg" instead of naming it twice.
 */
export function landscapeCredit(layer: LandscapeLayer, format: 'html' | 'text', tourCredit: string | undefined): { credit: string; tour: string | undefined } {
  const cover = COVER_CREDIT[format];
  if (!layer.detailed) return { credit: cover, tour: tourCredit };
  const shared = Boolean(tourCredit?.includes('OpenStreetMap'));
  const ways = layer.wayDetails && layer.visible ? ` · ${WAY_CREDIT[format]}` : '';
  return { credit: `${cover} · ${shared ? 'Karte und Weg' : 'Karte'}: ${OSM_CREDIT[format]}${ways}`, tour: shared ? undefined : tourCredit };
}

/** The data of the landscape around one tour, loaded but not drawn yet. */
export interface LandscapeData {
  manifest: LandscapeManifest;
  choice: LandscapeChoice;
  /** Class codes of the land cover tiles (256 × 256 at the pixel zoom, or every `choice.step`th pixel), by "x/y". */
  tiles: Map<string, Uint8Array>;
  /** The details of the area of full detail the tour lies in. */
  area: LandscapeDetails | null;
  /** The details of the cells around the tour (water, main roads, railways, bridges, important buildings). */
  base: LandscapeDetails | null;
  /** Time to load (ms). */
  load: number;
}

export interface LandscapeLayer {
  readonly visible: boolean;
  /** Whether there are details (water, ways, buildings) or land cover only. */
  readonly detailed: boolean;
  readonly wayDetails: { roads: number; buildings: number } | null;
  readonly info: { cells: number; tiles: number; buildings: number; bridges: number; triangles: number; load: number; build: number; near: number; far: number; full: boolean };
  setVisible(on: boolean): void;
  setAerialView(on: boolean): void;
  prepareWays(line: DrapedLine): Promise<void>;
  loadLocal(centre: DetailCentre, progress: (info: LocalDetailProgress) => void): Promise<void>;
  setLocalVisible(on: boolean): void;
  clearLocal(): void;
  dispose(): void;
}

/** The part of the landscape whose land cover is drawn: the fine part of the grid and a margin. */
export function farRectOf(frame: TourFrame): LocalRect {
  const { halfEast, halfNorth } = frame.layout;
  return { west: -halfEast - FAR_MARGIN, east: halfEast + FAR_MARGIN, south: -halfNorth - FAR_MARGIN, north: halfNorth + FAR_MARGIN };
}

/** Where the near texture lies without an area of full detail: around the tour, inside the fine part. */
export function nearRectOf(frame: TourFrame): LocalRect {
  const half = (fine: number) => Math.min(fine, Math.max(NEAR_LEAST_HALF, fine - NEAR_INSET));
  const east = half(frame.layout.halfEast);
  const north = half(frame.layout.halfNorth);
  return { west: -east, east, south: -north, north };
}

/**
 * The class codes of the wanted tiles of one cell of land cover (a picture of size × size with
 * the code as grey), every `step`th pixel. Only the part with wanted tiles is unpacked into pixels.
 */
async function tilesOfCell(blob: Blob, cell: Cell, size: number, wanted: readonly Cell[], step: number, into: Map<string, Uint8Array>): Promise<void> {
  // No colour management: the grey values are class codes.
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  try {
    if (bitmap.width !== size || bitmap.height !== size) return;
    const per = size / TILE;
    const mine = wanted.filter(([x, y]) => Math.floor(x / per) === cell[0] && Math.floor(y / per) === cell[1]);
    if (!mine.length) return;
    const x0 = Math.min(...mine.map(([x]) => x - cell[0] * per));
    const y0 = Math.min(...mine.map(([, y]) => y - cell[1] * per));
    const x1 = Math.max(...mine.map(([x]) => x - cell[0] * per));
    const y1 = Math.max(...mine.map(([, y]) => y - cell[1] * per));
    const width = (x1 - x0 + 1) * TILE;
    const height = (y1 - y0 + 1) * TILE;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bitmap, x0 * TILE, y0 * TILE, width, height, 0, 0, width, height);
    const rgba = ctx.getImageData(0, 0, width, height).data;
    canvas.width = 0;
    for (const [x, y] of mine) {
      const left = (x - cell[0] * per - x0) * TILE;
      const top = (y - cell[1] * per - y0) * TILE;
      const side = TILE / step;
      const classes = new Uint8Array(side * side);
      for (let row = 0; row < side; row += 1) {
        const from = ((top + row * step) * width + left) * 4;
        for (let column = 0; column < side; column += 1) classes[row * side + column] = rgba[from + column * step * 4];
      }
      into.set(`${x}/${y}`, classes);
    }
  } finally {
    bitmap.close();
  }
}

async function detailsOfCell(url: string, center: GeoPoint, signal?: AbortSignal): Promise<LandscapeDetails | null> {
  const response = await fetch(url, { signal });
  if (!response.ok) return null;
  let bytes: Uint8Array = new Uint8Array(await response.arrayBuffer());
  // Packed with gzip; unpacked already where the server sent it as such.
  if (isGzip(bytes)) bytes = await gunzip(bytes);
  return decodeCell(bytes, center);
}

/** Runs the jobs, `lanes` at a time. */
async function inLanes<T>(jobs: readonly T[], lanes: number, run: (job: T) => Promise<void>, cancelled: () => boolean): Promise<void> {
  const queue = [...jobs];
  const lane = async () => {
    for (let next = queue.shift(); next !== undefined && !cancelled(); next = queue.shift()) await run(next).catch(() => undefined);
  };
  await Promise.all(Array.from({ length: lanes }, lane));
}

/** Loads the landscape data for a tour; null where there are none (or they cannot be read). */
export async function loadLandscape(frame: TourFrame, cancelled: () => boolean = () => false): Promise<LandscapeData | null> {
  const t0 = performance.now();
  const response = await fetch(`${LANDSCAPE_URL}manifest.json`);
  if (!response.ok) return null;
  const manifest = parseManifest(await response.json());
  if (!manifest || cancelled()) return null;
  const choice = chooseLandscape(manifest, frame.center, farRectOf(frame));
  if (!choice) return null;
  const { landcover } = manifest;
  const tiles = new Map<string, Uint8Array>();
  const cover = inLanes(
    choice.cells,
    4,
    async (cell) => {
      const file = await fetch(cellUrl(landcover, cell));
      if (file.ok) await tilesOfCell(await file.blob(), cell, landcover.size, choice.tiles, choice.step, tiles);
    },
    cancelled,
  );
  const parts: LandscapeDetails[] = [];
  const cells = choice.details.flatMap(({ layer, cells: list }) => list.map((cell) => cellUrl(layer, cell)));
  const base = inLanes(
    cells,
    3,
    async (url) => {
      const part = await detailsOfCell(url, frame.center);
      if (part) parts.push(part);
    },
    cancelled,
  );
  const area = choice.area
    ? fetch(LANDSCAPE_URL + choice.area.features)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => decodeDetails(json, frame.center))
      .catch(() => null)
    : Promise.resolve(null);
  await Promise.all([cover, base]);
  const areaDetails = await area;
  if (cancelled() || !tiles.size) return null;
  return { manifest, choice, tiles, area: areaDetails, base: parts.length ? mergeDetails(parts) : null, load: performance.now() - t0 };
}

/** A texture of `rect` with this many metres per pixel at least, and the canvas to draw it on. */
export function canvasFor(rect: LocalRect, maxPixels: number, leastMetres: number) {
  const width = rect.east - rect.west;
  const depth = rect.north - rect.south;
  const metres = Math.max(leastMetres, Math.max(width, depth) / maxPixels);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width / metres));
  canvas.height = Math.max(1, Math.round(depth / metres));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  return { canvas, ctx, metres: width / canvas.width, metresY: depth / canvas.height };
}

/** The land cover tiles as one picture in Web Mercator pixels, in the colours of the classes. */
function coverMosaic(data: LandscapeData) {
  const tile = TILE / data.choice.step;
  const keys = [...data.tiles.keys()].map((key) => key.split('/').map(Number));
  const x0 = Math.min(...keys.map((k) => k[0]));
  const y0 = Math.min(...keys.map((k) => k[1]));
  const x1 = Math.max(...keys.map((k) => k[0]));
  const y1 = Math.max(...keys.map((k) => k[1]));
  const canvas = document.createElement('canvas');
  canvas.width = (x1 - x0 + 1) * tile;
  canvas.height = (y1 - y0 + 1) * tile;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(tile, tile);
  for (const [key, classes] of data.tiles) {
    const [x, y] = key.split('/').map(Number);
    for (let i = 0; i < classes.length; i += 1) {
      const colour = LANDCOVER_COLOURS[classes[i]];
      const o = i * 4;
      if (colour) {
        image.data[o] = colour[0];
        image.data[o + 1] = colour[1];
        image.data[o + 2] = colour[2];
        // Forest is marked with an alpha of 254, for the canopy (forestCanopy), then made opaque.
        image.data[o + 3] = classes[i] === FOREST_CLASS ? 254 : 255;
      } else image.data[o + 3] = 0;
    }
    ctx.putImageData(image, (x - x0) * tile, (y - y0) * tile);
  }
  return { canvas, x0, y0, tile };
}

/** Texture pixels per block of drawCover: each block has its own affine map. */
const COVER_BLOCK = 384;

/**
 * Draws the land cover into a texture of the local frame. Web Mercator and the local frame differ
 * by an affine map only near a point (over 20 km by some 25 m at the corners), so the texture is
 * drawn in blocks, each with the map at its own middle: well under a pixel everywhere.
 */
export function drawCover(ctx: CanvasRenderingContext2D, width: number, height: number, rect: LocalRect, center: GeoPoint, mosaic: ReturnType<typeof coverMosaic>, zoom: number): void {
  const columns = Math.max(1, Math.ceil(width / COVER_BLOCK));
  const rows = Math.max(1, Math.ceil(height / COVER_BLOCK));
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const u0 = Math.round((width * column) / columns);
      const u1 = Math.round((width * (column + 1)) / columns);
      const v0 = Math.round((height * row) / rows);
      const v1 = Math.round((height * (row + 1)) / rows);
      ctx.save();
      ctx.beginPath();
      ctx.rect(u0, v0, u1 - u0, v1 - v0);
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.setTransform(...coverTransform(width, height, rect, center, mosaic, zoom, [u0, v0, u1, v1]));
      ctx.drawImage(mosaic.canvas, 0, 0);
      ctx.restore();
    }
  }
}

/**
 * The canvas transform from mosaic pixels to texture pixels (a, b, c, d, e, f), exact at the middle
 * of `block` (texture pixels west, north, east, south; the whole texture if left out).
 */
export function coverTransform(
  width: number,
  height: number,
  rect: LocalRect,
  center: GeoPoint,
  mosaic: { x0: number; y0: number; tile?: number },
  zoom: number,
  block: readonly [number, number, number, number] = [0, 0, width, height],
): [number, number, number, number, number, number] {
  const mosaicAt = (u: number, v: number) => {
    const east = rect.west + ((rect.east - rect.west) * u) / width;
    const north = rect.north - ((rect.north - rect.south) * v) / height;
    const geo = fromLocal(center, east, north);
    const m = mercator(geo.lat, geo.lon, zoom);
    const tile = mosaic.tile ?? TILE;
    return { x: (m.x - mosaic.x0) * tile, y: (m.y - mosaic.y0) * tile };
  };
  const u0 = (block[0] + block[2]) / 2;
  const v0 = (block[1] + block[3]) / 2;
  // Derivatives by central differences over the block.
  const du = Math.max(1, (block[2] - block[0]) / 2);
  const dv = Math.max(1, (block[3] - block[1]) / 2);
  const m0 = mosaicAt(u0, v0);
  const ue = mosaicAt(u0 + du, v0);
  const uw = mosaicAt(u0 - du, v0);
  const vs = mosaicAt(u0, v0 + dv);
  const vn = mosaicAt(u0, v0 - dv);
  // Mosaic = A · (texture − middle) + m0, with the columns of A per texture pixel.
  const a11 = (ue.x - uw.x) / (2 * du);
  const a21 = (ue.y - uw.y) / (2 * du);
  const a12 = (vs.x - vn.x) / (2 * dv);
  const a22 = (vs.y - vn.y) / (2 * dv);
  const det = a11 * a22 - a12 * a21;
  // Texture = A⁻¹ · (mosaic − m0) + middle.
  const i11 = a22 / det;
  const i12 = -a12 / det;
  const i21 = -a21 / det;
  const i22 = a11 / det;
  return [i11, i21, i12, i22, u0 - i11 * m0.x - i12 * m0.y, v0 - i21 * m0.x - i22 * m0.y];
}

/** A canopy of trees on the forest (marked with alpha 254), lighter and darker crowns. */
function forestCanopy(ctx: CanvasRenderingContext2D, width: number, height: number, metres: number): void {
  const image = ctx.getImageData(0, 0, width, height);
  const d = image.data;
  // Crowns some 7 m across.
  const crown = Math.max(1, Math.round(7 / metres));
  const hash = (x: number, y: number) => {
    const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return h - Math.floor(h);
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const o = (y * width + x) * 4;
      const alpha = d[o + 3];
      if (alpha === 0) continue;
      // Forest: alpha between 250 and 254 (blended at its edges); elsewhere a faint grain.
      const forest = alpha >= 250 && alpha <= 254 ? 1 : 0;
      const n = hash(Math.floor(x / crown), Math.floor(y / crown)) * 0.65 + hash(x, y) * 0.35;
      const f = 1 + (n - 0.5) * (forest ? 0.55 : 0.12);
      d[o] = Math.min(255, d[o] * f);
      d[o + 1] = Math.min(255, d[o + 1] * f);
      d[o + 2] = Math.min(255, d[o + 2] * f);
      if (alpha >= 250) d[o + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

function path(ctx: CanvasRenderingContext2D, line: LocalLine, close = false): void {
  ctx.moveTo(line[0], line[1]);
  for (let i = 2; i + 1 < line.length; i += 2) ctx.lineTo(line[i], line[i + 1]);
  if (close) ctx.closePath();
}

const WATER = 'rgb(72, 112, 150)';
const ROAD_STYLE = ['rgb(226, 220, 206)', 'rgb(212, 206, 194)', 'rgb(178, 158, 122)', 'rgba(198, 180, 142, 0.85)'];

/**
 * Water, ways and the ground plans of the buildings, in local metres (the transform is set). On
 * the far texture (`far`) only what can be seen from afar: rivers, lakes, main roads, railways.
 */
function drawDetails(ctx: CanvasRenderingContext2D, details: LandscapeDetails, metres: number, far = false): void {
  const least = (pixels: number, width: number) => Math.max(width, pixels * (far ? 0.6 : 1) * metres);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.fillStyle = WATER;
  for (const rings of details.waterAreas) {
    ctx.beginPath();
    for (const ring of rings) path(ctx, ring, true);
    ctx.fill('evenodd');
  }
  ctx.strokeStyle = WATER;
  for (const water of details.water) {
    if (far && !water.river) continue;
    ctx.lineWidth = least(water.river ? 2 : 1.2, water.width);
    ctx.beginPath();
    path(ctx, water.line);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgb(96, 92, 88)';
  for (const rail of details.rail) {
    ctx.lineWidth = least(1, rail.width);
    ctx.beginPath();
    path(ctx, rail.line);
    ctx.stroke();
  }
  // Paths first, main roads last (on top).
  for (const kind of far ? [0] : [3, 2, 1, 0]) {
    ctx.strokeStyle = ROAD_STYLE[kind];
    for (const road of details.roads) {
      if (road.kind !== kind) continue;
      ctx.lineWidth = least(kind === 3 ? 0.9 : 1.2, road.width);
      ctx.beginPath();
      path(ctx, road.line);
      ctx.stroke();
    }
    // Afar no decks stand on the bridges: their roads and railways are drawn on the ground.
    if (far) {
      for (const bridge of details.bridges) {
        if (bridge.kind !== 0 && bridge.kind !== 4) continue;
        ctx.strokeStyle = bridge.kind === 4 ? 'rgb(96, 92, 88)' : ROAD_STYLE[0];
        ctx.lineWidth = least(1.2, bridge.width);
        ctx.beginPath();
        path(ctx, bridge.line);
        ctx.stroke();
      }
    }
  }
  if (far) return;
  // Ground plans, a little darker than the ground: the blocks stand on them.
  ctx.fillStyle = 'rgb(118, 112, 104)';
  ctx.beginPath();
  for (const building of details.buildings) path(ctx, building.ring, true);
  ctx.fill();
}

export function texture(canvas: HTMLCanvasElement): Texture {
  const result = new CanvasTexture(canvas);
  // Row 0 is the north edge, as the shader reads it.
  result.flipY = false;
  result.generateMipmaps = true;
  result.minFilter = LinearMipmapLinearFilter;
  result.magFilter = LinearFilter;
  // Seen at a slant from the drone: sharper with anisotropic filtering (three takes the device's most).
  result.anisotropy = 8;
  result.needsUpdate = true;
  return result;
}

function solid(mesh: SolidMesh, material: ShaderMaterial): Mesh | null {
  if (!mesh.triangles) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
  geometry.setAttribute('tint', new BufferAttribute(mesh.tints, 3));
  geometry.computeBoundingSphere();
  if (geometry.boundingSphere) geometry.boundingSphere.radius += 400;
  return new Mesh(geometry, material);
}

const LOCAL_DETAIL_URL = `${LANDSCAPE_URL}osm/local/`;
const LOCAL_BUILDING_RADIUS = 2_500;
const LOCAL_BUILDING_LIMIT = 4_000;
const LOCAL_LANES = 3;

export interface LocalDetailProgress {
  done: number;
  loaded: number;
  total: number;
  available: number;
  roads: number;
  buildings: number;
}

function localLandscape(frame: TourFrame, ground: GroundAt, scene: Scene, terrain: ShaderMaterial) {
  const { uniforms } = terrain;
  let controller: AbortController | null = null;
  let overlay: { texture: Texture; canvas: HTMLCanvasElement; material: ShaderMaterial; meshes: Mesh[] } | null = null;
  let visible = false;

  function setVisible(on: boolean): void {
    visible = on;
    uniforms.localVisible.value = on && !!overlay;
    for (const mesh of overlay?.meshes ?? []) mesh.visible = on;
  }

  function clear(): void {
    controller?.abort();
    controller = null;
    setVisible(false);
    if (!overlay) return;
    uniforms.landLocal.value = null;
    overlay.texture.dispose();
    overlay.canvas.width = overlay.canvas.height = 0;
    for (const mesh of overlay.meshes) {
      mesh.geometry.dispose();
      scene.remove(mesh);
    }
    overlay.material.dispose();
    overlay = null;
  }

  async function load(centre: DetailCentre, report: (info: LocalDetailProgress) => void): Promise<void> {
    clear();
    const request = new AbortController();
    controller = request;
    setVisible(true);
    const { signal } = request;
    const response = await fetch(`${LOCAL_DETAIL_URL}manifest.json`, { signal });
    if (!response.ok) throw new Error('Das Detailpaket ist gerade nicht erreichbar.');
    const index = parseDetailIndex(await response.json());
    if (!index) throw new Error('Das Detailpaket ließ sich nicht lesen.');
    if (signal.aborted) return;
    const cells = detailCells(frame.center, centre, index.zoom);
    const available = cells.filter(([x, y]) => index.cells.has(`${x}/${y}`));
    const progress = { done: 0, loaded: 0, total: cells.length, available: available.length, roads: 0, buildings: 0 };
    report({ ...progress });
    if (!available.length) return;

    const radius = LOCAL_DETAIL_RADIUS;
    const rect = { west: centre.east - radius, east: centre.east + radius, south: centre.north - radius, north: centre.north + radius };
    const { canvas, ctx, metres, metresY } = canvasFor(rect, 2_048, 3);
    const image = texture(canvas);
    const material = solidMaterial();
    const meshes: Mesh[] = [];
    overlay = { texture: image, canvas, material, meshes };
    uniforms.landLocal.value = image;
    uniforms.localRect.value.set(rect.west, -rect.north, 1 / (2 * radius), 1 / (2 * radius));
    ctx.setTransform(1 / metres, 0, 0, -1 / metresY, -rect.west / metres, rect.north / metresY);
    ctx.beginPath();
    ctx.arc(centre.east, centre.north, radius, 0, 2 * Math.PI);
    ctx.clip();
    setVisible(visible);

    let blocks = 0;
    let drawn = false;
    for (let cursor = 0; cursor < available.length && !signal.aborted; cursor += LOCAL_LANES) {
      const wave = available.slice(cursor, cursor + LOCAL_LANES);
      const parts = await Promise.all(wave.map(([x, y]) =>
        detailsOfCell(`${LOCAL_DETAIL_URL}${index.zoom}/${x}/${y}.det`, frame.center, signal).catch(() => null)));
      if (signal.aborted) return;
      for (const details of parts) {
        if (!details) continue;
        progress.loaded += 1;
        progress.roads += details.roads.length;
        progress.buildings += details.buildings.length;
        drawDetails(ctx, details, Math.min(metres, 5));
        const near = blocks >= LOCAL_BUILDING_LIMIT ? [] : details.buildings.filter(({ ring }) =>
          Math.hypot(ring[0] - centre.east, ring[1] - centre.north) < LOCAL_BUILDING_RADIUS);
        const selected = near.slice(0, Math.max(0, LOCAL_BUILDING_LIMIT - blocks));
        const object = solid(buildingMesh(selected, ground), material);
        if (object) {
          blocks += selected.length;
          meshes.push(object);
          object.visible = visible;
          scene.add(object);
        }
      }
      const firstDraw = !drawn && progress.loaded > 0;
      progress.done += wave.length;
      // Upload the first detail immediately, then group updates to the 2,048 px texture.
      if (firstDraw || progress.done % 12 === 0 || progress.done === available.length) {
        drawn ||= progress.loaded > 0;
        image.needsUpdate = true;
        report({ ...progress });
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }
  }

  return { load, clear, setVisible };
}

/**
 * Draws the landscape layers into the scene: textures on the terrain material, buildings and
 * bridges as meshes. `ground`: height of the drawn ground at east, north.
 */
export function buildLandscape(data: LandscapeData, frame: TourFrame, ground: GroundAt, scene: Scene, terrain: ShaderMaterial): LandscapeLayer {
  const t0 = performance.now();
  const zoom = data.manifest.landcover.pixelZoom;
  const mosaic = coverMosaic(data);
  const farRect = data.choice.cover;
  const far = canvasFor(farRect, FAR_MAX_PIXELS, FAR_LEAST_METRES);
  drawCover(far.ctx, far.canvas.width, far.canvas.height, farRect, frame.center, mosaic, zoom);
  forestCanopy(far.ctx, far.canvas.width, far.canvas.height, far.metres);
  if (data.base) {
    far.ctx.setTransform(1 / far.metres, 0, 0, -1 / far.metresY, -farRect.west / far.metres, farRect.north / far.metresY);
    drawDetails(far.ctx, data.base, far.metres, true);
  }
  const local = localLandscape(frame, ground, scene, terrain);
  const uniforms = terrain.uniforms;
  uniforms.landFar.value = texture(far.canvas);
  uniforms.farRect.value.set(farRect.west, -farRect.north, 1 / (farRect.east - farRect.west), 1 / (farRect.north - farRect.south));

  // Near the tour: the area of full detail if it lies in one, else the details of the cells.
  const full = Boolean(data.area && data.choice.areaRect);
  const details = full ? data.area : data.base;
  const nearRect = full ? data.choice.areaRect : details ? intersect(nearRectOf(frame), farRect) : null;
  let nearMetres = 0;
  const meshes: Mesh[] = [];
  let buildings = 0;
  let bridges = 0;
  let triangles = 0;
  if (details && nearRect) {
    const near = canvasFor(nearRect, NEAR_MAX_PIXELS, NEAR_LEAST_METRES);
    nearMetres = near.metres;
    drawCover(near.ctx, near.canvas.width, near.canvas.height, nearRect, frame.center, mosaic, zoom);
    forestCanopy(near.ctx, near.canvas.width, near.canvas.height, near.metres);
    near.ctx.setTransform(1 / near.metres, 0, 0, -1 / near.metresY, -nearRect.west / near.metres, nearRect.north / near.metresY);
    drawDetails(near.ctx, details, near.metres);
    uniforms.landNear.value = texture(near.canvas);
    uniforms.nearRect.value.set(nearRect.west, -nearRect.north, 1 / (nearRect.east - nearRect.west), 1 / (nearRect.north - nearRect.south));
    const material = solidMaterial();
    const solids = full ? details : solidsIn(details, nearRect);
    const blocks = buildingMesh(solids.buildings, ground);
    const decks = bridgeMesh(solids.bridges, ground);
    for (const mesh of [blocks, decks]) {
      const object = solid(mesh, material);
      if (object) {
        meshes.push(object);
        scene.add(object);
        triangles += mesh.triangles;
      }
    }
    buildings = solids.buildings.length;
    bridges = solids.bridges.length;
  }
  // The mosaic is no longer needed: free its memory early.
  mosaic.canvas.width = 0;
  mosaic.canvas.height = 0;

  const detailed = meshes.length > 0 || nearMetres > 0 || Boolean(data.base);
  let visible = true;
  let aerialView = false;
  const wayRequest = new AbortController();
  let wayJob: Promise<void> | null = null;
  let wayLayer: { image: Texture; canvas: HTMLCanvasElement; object: Mesh | null; material: ShaderMaterial; roads: number; buildings: number } | null = null;
  const updateVisibility = () => {
    uniforms.landMix.value = visible || aerialView ? 1 : 0;
    uniforms.waysVisible.value = visible && !aerialView && !!wayLayer;
    for (const mesh of meshes) mesh.visible = visible && !aerialView;
    if (wayLayer?.object) wayLayer.object.visible = visible && !aerialView;
  };
  async function addWays(line: DrapedLine): Promise<void> {
    const { insideRect, loadMapDetails } = await import('../flight/mapDetails');
    const skip = full ? data.choice.areaRect : null;
    const result = await loadMapDetails(frame.center, line, skip, wayRequest.signal);
    if (!result || wayRequest.signal.aborted) return;
    const { details, points, rect } = result;
    if (!details.roads.length && !details.buildings.length) return;
    // Keep houses spread over the route even if one of its towns contains thousands of footprints.
    const counts = new Map<string, number>();
    const buildings = details.buildings.filter(({ ring: [east, north] }) => {
      if (skip && insideRect(skip, east, north)) return false;
      if (!points.some(({ x, z }) => (x - east) ** 2 + (z + north) ** 2 < 1_500 ** 2)) return false;
      const key = `${Math.floor(east / 600)}/${Math.floor(north / 600)}`;
      const count = counts.get(key) ?? 0;
      if (count >= 55) return false;
      counts.set(key, count + 1);
      return true;
    }).slice(0, 4_000);
    const { canvas, ctx, metres, metresY } = canvasFor(rect, 3_072, 2.5);
    ctx.setTransform(1 / metres, 0, 0, -1 / metresY, -rect.west / metres, rect.north / metresY);
    if (skip) {
      ctx.beginPath();
      ctx.rect(rect.west, rect.south, rect.east - rect.west, rect.north - rect.south);
      ctx.rect(skip.west, skip.south, skip.east - skip.west, skip.north - skip.south);
      ctx.clip('evenodd');
    }
    drawDetails(ctx, { ...details, buildings }, Math.min(metres, 6));
    const material = solidMaterial();
    const object = solid(buildingMesh(buildings, ground), material);
    if (object) scene.add(object);
    const image = texture(canvas);
    uniforms.landWays.value = image;
    uniforms.waysRect.value.set(rect.west, -rect.north, 1 / (rect.east - rect.west), 1 / (rect.north - rect.south));
    wayLayer = { image, canvas, object, material, roads: details.roads.length, buildings: buildings.length };
    updateVisibility();
  }
  uniforms.landMix.value = 1;
  const info = {
    cells: data.choice.cells.length,
    tiles: data.tiles.size,
    buildings,
    bridges,
    triangles,
    load: data.load,
    build: performance.now() - t0,
    near: nearMetres,
    far: far.metres,
    full,
  };
  return {
    get visible() {
      return visible;
    },
    detailed,
    get wayDetails() { return aerialView ? null : wayLayer; },
    info,
    setVisible(on: boolean) {
      visible = on;
      updateVisibility();
    },
    setAerialView(on: boolean) {
      aerialView = on;
      updateVisibility();
    },
    prepareWays(line) {
      wayJob ??= addWays(line).catch(() => { wayJob = null; });
      return wayJob;
    },
    loadLocal: local.load,
    clearLocal: local.clear,
    setLocalVisible: local.setVisible,
    dispose() {
      wayRequest.abort();
      if (wayLayer) {
        wayLayer.image.dispose();
        wayLayer.canvas.width = wayLayer.canvas.height = 0;
        if (wayLayer.object) {
          scene.remove(wayLayer.object);
          wayLayer.object.geometry.dispose();
        }
        wayLayer.material.dispose();
        wayLayer = null;
      }
      local.clear();
      for (const key of ['landFar', 'landNear'] as const) (uniforms[key].value as Texture).dispose();
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        scene.remove(mesh);
      }
      if (meshes.length) (meshes[0].material as ShaderMaterial).dispose();
    },
  };
}
