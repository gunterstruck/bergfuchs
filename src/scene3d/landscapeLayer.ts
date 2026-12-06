/**
 * The landscape layers of the tour flight: land cover (forest, meadow, rock, snow, water) on the
 * relief, and near the tour water, ways, buildings and bridges. Loaded from the app's own origin
 * (public/data/landscape/, built by scripts/build_landscape.py) only where there are data; switched
 * on and off with "Nur Relief" / "Mit Landschaft". Without data the tour flight stays as it was.
 *
 * Two textures on the ground: a far one over the fine part of the grid (land cover only, some 13 m
 * per pixel) and a near one over the area of details (land cover, water, ways, ground plans, some
 * 3–4 m per pixel). Both are drawn here once, with a 2D canvas.
 */
import { BufferAttribute, BufferGeometry, CanvasTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, type Scene, type ShaderMaterial, type Texture } from 'three';
import {
  chooseLandscape,
  decodeDetails,
  FOREST_CLASS,
  LANDCOVER_COLOURS,
  LANDSCAPE_URL,
  mercator,
  parseManifest,
  type LandscapeChoice,
  type LandscapeDetails,
  type LandscapeManifest,
  type LocalLine,
  type LocalRect,
} from '../flight/landscapeData';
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
const TILE = 256;

const COVER_CREDIT = {
  text: 'Landbedeckung: © ESA WorldCover 2021 (CC BY 4.0)',
  html: 'Landbedeckung: <a href="https://esa-worldcover.org/" target="_blank" rel="noreferrer">© ESA WorldCover 2021</a> (CC BY 4.0)',
};
const OSM_CREDIT = {
  text: '© OpenStreetMap-Mitwirkende (ODbL)',
  html: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap-Mitwirkende</a> (ODbL)',
};

/**
 * The sources of the landscape layers, and what is left of the tour's own credit: a tour from
 * OpenStreetMap (the example tour) shares the line "Karte und Weg" instead of naming it twice.
 */
export function landscapeCredit(layer: LandscapeLayer, format: 'html' | 'text', tourCredit: string | undefined): { credit: string; tour: string | undefined } {
  const cover = COVER_CREDIT[format];
  if (!layer.detailed) return { credit: cover, tour: tourCredit };
  const shared = Boolean(tourCredit?.includes('OpenStreetMap'));
  return { credit: `${cover} · ${shared ? 'Karte und Weg' : 'Karte'}: ${OSM_CREDIT[format]}`, tour: shared ? undefined : tourCredit };
}

/** The data of the landscape around one tour, loaded but not drawn yet. */
export interface LandscapeData {
  manifest: LandscapeManifest;
  choice: LandscapeChoice;
  /** Class codes of the land cover tiles (256 × 256), by "x/y". */
  tiles: Map<string, Uint8Array>;
  details: LandscapeDetails | null;
  /** Time to load (ms). */
  load: number;
}

export interface LandscapeLayer {
  readonly visible: boolean;
  /** Whether there are details (water, ways, buildings) or land cover only. */
  readonly detailed: boolean;
  readonly info: { tiles: number; buildings: number; bridges: number; triangles: number; load: number; build: number; near: number; far: number };
  setVisible(on: boolean): void;
  dispose(): void;
}

/** The part of the landscape whose land cover is drawn: the fine part of the grid and a margin. */
export function farRectOf(frame: TourFrame): LocalRect {
  const { halfEast, halfNorth } = frame.layout;
  return { west: -halfEast - FAR_MARGIN, east: halfEast + FAR_MARGIN, south: -halfNorth - FAR_MARGIN, north: halfNorth + FAR_MARGIN };
}

async function classesOf(blob: Blob): Promise<Uint8Array> {
  // No colour management: the grey values are class codes.
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const canvas = document.createElement('canvas');
  canvas.width = TILE;
  canvas.height = TILE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const rgba = ctx.getImageData(0, 0, TILE, TILE).data;
  const classes = new Uint8Array(TILE * TILE);
  for (let i = 0; i < classes.length; i += 1) classes[i] = rgba[i * 4];
  return classes;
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
  const zoom = manifest.landcover.zoom;
  const tiles = new Map<string, Uint8Array>();
  const queue = [...choice.tiles];
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [x, y] = next;
      const url = LANDSCAPE_URL + manifest.landcover.url.replace('{z}', String(zoom)).replace('{x}', String(x)).replace('{y}', String(y));
      const tile = await fetch(url);
      if (!tile.ok) continue;
      tiles.set(`${x}/${y}`, await classesOf(await tile.blob()));
      if (cancelled()) return;
    }
  };
  const details = choice.area
    ? fetch(LANDSCAPE_URL + choice.area.features)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => decodeDetails(json, frame.center))
      .catch(() => null)
    : Promise.resolve(null);
  await Promise.all(Array.from({ length: 6 }, worker));
  const decoded = await details;
  if (cancelled() || !tiles.size) return null;
  return { manifest, choice, tiles, details: decoded, load: performance.now() - t0 };
}

/** A texture of `rect` with this many metres per pixel at least, and the canvas to draw it on. */
function canvasFor(rect: LocalRect, maxPixels: number, leastMetres: number) {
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
  const keys = [...data.tiles.keys()].map((key) => key.split('/').map(Number));
  const x0 = Math.min(...keys.map((k) => k[0]));
  const y0 = Math.min(...keys.map((k) => k[1]));
  const x1 = Math.max(...keys.map((k) => k[0]));
  const y1 = Math.max(...keys.map((k) => k[1]));
  const canvas = document.createElement('canvas');
  canvas.width = (x1 - x0 + 1) * TILE;
  canvas.height = (y1 - y0 + 1) * TILE;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(TILE, TILE);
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
    ctx.putImageData(image, (x - x0) * TILE, (y - y0) * TILE);
  }
  return { canvas, x0, y0 };
}

/** Texture pixels per block of drawCover: each block has its own affine map. */
const COVER_BLOCK = 384;

/**
 * Draws the land cover into a texture of the local frame. Web Mercator and the local frame differ
 * by an affine map only near a point (over 20 km by some 25 m at the corners), so the texture is
 * drawn in blocks, each with the map at its own middle: well under a pixel everywhere.
 */
function drawCover(ctx: CanvasRenderingContext2D, width: number, height: number, rect: LocalRect, center: GeoPoint, mosaic: ReturnType<typeof coverMosaic>, zoom: number): void {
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
  mosaic: { x0: number; y0: number },
  zoom: number,
  block: readonly [number, number, number, number] = [0, 0, width, height],
): [number, number, number, number, number, number] {
  const mosaicAt = (u: number, v: number) => {
    const east = rect.west + ((rect.east - rect.west) * u) / width;
    const north = rect.north - ((rect.north - rect.south) * v) / height;
    const geo = fromLocal(center, east, north);
    const m = mercator(geo.lat, geo.lon, zoom);
    return { x: (m.x - mosaic.x0) * TILE, y: (m.y - mosaic.y0) * TILE };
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

/** Water, ways and the ground plans of the buildings, in local metres (the transform is set). */
function drawDetails(ctx: CanvasRenderingContext2D, details: LandscapeDetails, metres: number): void {
  const least = (pixels: number, width: number) => Math.max(width, pixels * metres);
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
  for (const kind of [3, 2, 1, 0]) {
    ctx.strokeStyle = ROAD_STYLE[kind];
    for (const road of details.roads) {
      if (road.kind !== kind) continue;
      ctx.lineWidth = least(kind === 3 ? 0.9 : 1.2, road.width);
      ctx.beginPath();
      path(ctx, road.line);
      ctx.stroke();
    }
  }
  // Ground plans, a little darker than the ground: the blocks stand on them.
  ctx.fillStyle = 'rgb(118, 112, 104)';
  ctx.beginPath();
  for (const building of details.buildings) path(ctx, building.ring, true);
  ctx.fill();
}

function texture(canvas: HTMLCanvasElement): Texture {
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

/**
 * Draws the landscape layers into the scene: textures on the terrain material, buildings and
 * bridges as meshes. `ground`: height of the drawn ground at east, north.
 */
export function buildLandscape(data: LandscapeData, frame: TourFrame, ground: GroundAt, scene: Scene, terrain: ShaderMaterial): LandscapeLayer {
  const t0 = performance.now();
  const zoom = data.manifest.landcover.zoom;
  const mosaic = coverMosaic(data);
  const farRect = data.choice.cover;
  const far = canvasFor(farRect, FAR_MAX_PIXELS, FAR_LEAST_METRES);
  drawCover(far.ctx, far.canvas.width, far.canvas.height, farRect, frame.center, mosaic, zoom);
  forestCanopy(far.ctx, far.canvas.width, far.canvas.height, far.metres);
  const uniforms = terrain.uniforms;
  uniforms.landFar.value = texture(far.canvas);
  uniforms.farRect.value.set(farRect.west, -farRect.north, 1 / (farRect.east - farRect.west), 1 / (farRect.north - farRect.south));

  const details = data.details;
  const nearRect = details && data.choice.areaRect;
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
    const blocks = buildingMesh(details.buildings, ground);
    const decks = bridgeMesh(details.bridges, ground);
    for (const mesh of [blocks, decks]) {
      const object = solid(mesh, material);
      if (object) {
        meshes.push(object);
        scene.add(object);
        triangles += mesh.triangles;
      }
    }
    buildings = details.buildings.length;
    bridges = details.bridges.length;
  }
  // The mosaic is no longer needed: free its memory early.
  mosaic.canvas.width = 0;
  mosaic.canvas.height = 0;

  const detailed = meshes.length > 0 || nearMetres > 0;
  let visible = true;
  uniforms.landMix.value = 1;
  const info = { tiles: data.tiles.size, buildings, bridges, triangles, load: data.load, build: performance.now() - t0, near: nearMetres, far: far.metres };
  return {
    get visible() {
      return visible;
    },
    detailed,
    info,
    setVisible(on: boolean) {
      visible = on;
      uniforms.landMix.value = on ? 1 : 0;
      for (const mesh of meshes) mesh.visible = on;
    },
    dispose() {
      for (const key of ['landFar', 'landNear'] as const) (uniforms[key].value as Texture).dispose();
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        scene.remove(mesh);
      }
      if (meshes.length) (meshes[0].material as ShaderMaterial).dispose();
    },
  };
}
