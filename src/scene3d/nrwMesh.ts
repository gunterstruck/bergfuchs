import { BufferAttribute, BufferGeometry, DataTexture, DoubleSide, EqualStencilFunc, LinearFilter, Mesh, MeshBasicMaterial, RedFormat, ReplaceStencilOp, SRGBColorSpace, Texture, Vector4 } from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import proj4 from 'proj4';
import { linePoint, type DrapedLine } from '../flight/drape';
import { CURVATURE, fromLocal, toLocal, type GeoPoint } from '../flight/localFrame';
import { readNrwMesh } from '../flight/nrwMeshData';
import { AERIAL_RADIUS, fetchSceneBytes, findSceneTiles, loadSceneIndex, nearNrw, NRW_SCENES, preloadSceneFile, type ScenePageCache, type SceneTile } from '../flight/nrwScenes';
import { solidMaterial, type LandscapeLight } from './landscape';

const TO_WGS84 = proj4('+proj=utm +zone=32 +ellps=GRS80 +units=m +no_defs', 'WGS84');
const SURFACE_LIFT = 1.5;
const AERIAL_FEATHER = 300;
/** Keep only the tiles near the shot in video memory. */
const WINDOW_METRES = 1_000;

type SceneMesh = Mesh<BufferGeometry, MeshBasicMaterial>;

export interface AerialProgress {
  done: number;
  total: number;
  failed: number;
}

export interface NrwMesh {
  readonly loaded: number;
  readonly expected: number;
  readonly aerialFailure: boolean;
  readonly buildings: number;
  readonly buildingFailure: boolean;
  readonly hasBuildings: boolean;
  readonly hasMesh: boolean;
  readonly coversRoute: boolean;
  prepare(along: number): Promise<void>;
  preload(progress: (status: AerialProgress) => void): Promise<void>;
  dispose(): void;
}

function projectPatch(frame: GeoPoint, x: number, y: number) {
  const local = (e: number, n: number) => {
    const [lon, lat] = TO_WGS84.forward([e, n]);
    return toLocal(frame, lat, lon);
  };
  const origin = local(x, y);
  // Approximate the projection with its two tangent vectors at the centre of this small tile.
  const east = local(x + 100, y);
  const north = local(x, y + 100);
  const ee = (east.east - origin.east) / 100;
  const en = (east.north - origin.north) / 100;
  const ne = (north.east - origin.east) / 100;
  const nn = (north.north - origin.north) / 100;
  return (position: Float32Array, i: number, de: number, dn: number, height: number) => {
    position[i] = origin.east + de * ee + dn * ne;
    position[i + 1] = height + SURFACE_LIFT;
    position[i + 2] = -(origin.north + de * en + dn * nn);
  };
}

function aerialFiles(tile: SceneTile): [string, string] {
  const base = `${NRW_SCENES.aerial}/nodes`;
  return [`${base}/${tile.geometry}/geometries/0?v=${tile.version}`, `${base}/${tile.texture}/textures/0?v=${tile.version}`];
}

function buildingFile(tile: SceneTile): string {
  return `${NRW_SCENES.buildings}/nodes/${tile.geometry}/geometries/1?v=${tile.version}`;
}

function corridorMask(points: readonly { x: number; z: number }[], radius: number) {
  const west = Math.min(...points.map(({ x }) => x)) - radius;
  const south = Math.min(...points.map(({ z }) => z)) - radius;
  const width = Math.max(...points.map(({ x }) => x)) + radius - west;
  const height = Math.max(...points.map(({ z }) => z)) + radius - south;
  const step = Math.max(75, width / 512, height / 512);
  const nx = Math.ceil(width / step);
  const nz = Math.ceil(height / step);
  const bytes = new Uint8Array(nx * nz);
  for (const point of points) {
    const x = (point.x - west) / step;
    const z = (point.z - south) / step;
    const reach = radius / step;
    for (let j = Math.max(0, Math.floor(z - reach)); j < Math.min(nz, Math.ceil(z + reach)); j += 1) {
      for (let i = Math.max(0, Math.floor(x - reach)); i < Math.min(nx, Math.ceil(x + reach)); i += 1) {
        const d = step * Math.hypot(i + 0.5 - x, j + 0.5 - z);
        const t = Math.max(0, Math.min(1, (radius - d) / AERIAL_FEATHER));
        bytes[j * nx + i] = Math.max(bytes[j * nx + i], Math.round(255 * t * t * (3 - 2 * t)));
      }
    }
  }
  const texture = new DataTexture(bytes, nx, nz, RedFormat);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return { texture, rect: new Vector4(west, south, 1 / (nx * step), 1 / (nz * step)) };
}

async function loadAerialTile(
  tile: SceneTile, frame: GeoPoint, mask: ReturnType<typeof corridorMask>, signal: AbortSignal, light: LandscapeLight,
): Promise<SceneMesh> {
  const [geometryUrl, textureUrl] = aerialFiles(tile);
  const [data, jpg] = await Promise.all([fetchSceneBytes(geometryUrl, signal), fetchSceneBytes(textureUrl, signal)]);
  const { position, uv } = readNrwMesh(data, tile.vertices);
  const [x, y, height] = tile.origin;
  const project = projectPatch(frame, x, y);
  for (let i = 0; i < position.length; i += 3) {
    const de = position[i];
    const dn = position[i + 1];
    const dy = position[i + 2];
    project(position, i, de, dn, height + dy);
  }
  const bitmap = await createImageBitmap(new Blob([jpg], { type: 'image/jpeg' }));
  if (signal.aborted) {
    bitmap.close();
    throw new DOMException('Abgebrochen', 'AbortError');
  }
  const texture = new Texture(bitmap);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.computeBoundingSphere();
  if (geometry.boundingSphere) geometry.boundingSphere.radius += 40;
  const material = new MeshBasicMaterial({
    map: texture, side: DoubleSide, alphaToCoverage: true,
    stencilWrite: true, stencilRef: 1, stencilZPass: ReplaceStencilOp,
  });
  material.onBeforeCompile = (shader, renderer) => {
    const gl = renderer.getContext();
    const multisampled = gl.getParameter(gl.SAMPLES) > 1;
    shader.uniforms.aerialRect = { value: mask.rect };
    shader.uniforms.aerialMask = { value: mask.texture };
    shader.uniforms.photoTint = light.photoTint;
    shader.vertexShader = `uniform vec4 aerialRect; varying vec2 vAerialUv;\n` + shader.vertexShader.replace('#include <project_vertex>', `
      vAerialUv = (transformed.xz - aerialRect.xy) * aerialRect.zw;
      vec2 meshOffset = transformed.xz - cameraPosition.xz;
      transformed.y -= dot(meshOffset, meshOffset) * ${CURVATURE.toPrecision(10)};
      #include <project_vertex>
    `);
    // Leave uncovered samples clear for the relief. On contexts without multisampling the
    // screen-space mask does the same at pixel resolution.
    const threshold = multisampled ? '0.0' : 'fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))';
    shader.fragmentShader = `uniform sampler2D aerialMask; uniform vec3 photoTint; varying vec2 vAerialUv;\n` + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
      #include <clipping_planes_fragment>
      if (any(lessThan(vAerialUv, vec2(0.0))) || any(greaterThan(vAerialUv, vec2(1.0)))) discard;
      float coverage = texture2D(aerialMask, vAerialUv).r;
      if (coverage <= ${threshold}) discard;
    `).replace('#include <opaque_fragment>', 'outgoingLight *= photoTint * photoTint;\n#include <opaque_fragment>');
    if (multisampled) shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a = coverage;');
  };
  return new Mesh(geometry, material);
}

async function loadBuildingTile(
  tile: SceneTile, frame: GeoPoint, signal: AbortSignal, draco: DRACOLoader, material: ReturnType<typeof solidMaterial>,
) {
  const data = await fetchSceneBytes(buildingFile(tile), signal);
  const geometry = await new Promise<BufferGeometry>((resolve, reject) => draco.parse(data.buffer, resolve, reject));
  const position = geometry.getAttribute('position');
  if (signal.aborted || position.itemSize !== 3 || position.count > tile.vertices || !geometry.index) {
    geometry.dispose();
    signal.throwIfAborted();
    throw new Error('Das Format der Gebäudedaten hat sich geändert.');
  }
  const [x, y, height] = tile.origin;
  const project = projectPatch(frame, x, y);
  const positions = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) {
    project(positions, i * 3, position.getX(i), position.getY(i), height + position.getZ(i));
  }
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.deleteAttribute('normal');
  geometry.deleteAttribute('uv');
  geometry.deleteAttribute('color');
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal');
  const tint = new Float32Array(positions.length);
  const roof = [0.46, 0.44, 0.42];
  const wall = [0.79, 0.77, 0.72];
  for (let i = 0; i < position.count; i += 1) {
    tint.set(Math.abs(normals.getY(i)) > 0.3 ? roof : wall, i * 3);
  }
  geometry.setAttribute('tint', new BufferAttribute(tint, 3));
  geometry.computeBoundingSphere();
  if (geometry.boundingSphere) geometry.boundingSphere.radius += 40;
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 2;
  return mesh;
}

function release(mesh: Mesh<BufferGeometry, MeshBasicMaterial>): void {
  mesh.removeFromParent();
  mesh.geometry.dispose();
  const texture = mesh.material.map;
  if (texture?.image instanceof ImageBitmap) texture.image.close();
  texture?.dispose();
  mesh.material.dispose();
}

function withinBudget(ordered: SceneTile[], tileLimit: number, vertexLimit: number): SceneTile[] {
  const tiles = [];
  let remaining = vertexLimit;
  for (const tile of ordered) {
    if (tiles.length >= tileLimit) break;
    if (tile.vertices > remaining) continue;
    tiles.push(tile);
    remaining -= tile.vertices;
  }
  return tiles;
}

async function loadTiles<T>(
  tiles: SceneTile[], signal: AbortSignal, load: (tile: SceneTile) => Promise<T>, attach: (mesh: T, tile: SceneTile) => void,
): Promise<number> {
  let loaded = 0;
  for (let cursor = 0; cursor < tiles.length; cursor += 3) {
    signal.throwIfAborted();
    const wave = tiles.slice(cursor, cursor + 3);
    const results = await Promise.allSettled(wave.map(load));
    results.forEach((result, i) => {
      if (result.status !== 'fulfilled') return;
      attach(result.value, wave[i]);
      loaded += 1;
    });
  }
  signal.throwIfAborted();
  return loaded;
}

function tileDistance(tile: SceneTile, point: readonly number[]): number {
  return Math.hypot(
    Math.max(0, Math.abs(tile.origin[0] - point[0]) - tile.halfSize[0]),
    Math.max(0, Math.abs(tile.origin[1] - point[1]) - tile.halfSize[1]),
  );
}

function utmAt(frame: GeoPoint, point: { x: number; z: number }): number[] {
  const { lon, lat } = fromLocal(frame, point.x, -point.z);
  return TO_WGS84.inverse([lon, lat]);
}

export async function fetchNrwMesh(
  frame: GeoPoint, line: DrapedLine, along: number, signal: AbortSignal, attach: (mesh: Mesh) => void,
  changed: () => void, light: LandscapeLight,
): Promise<NrwMesh> {
  const pieces = Math.max(1, Math.min(220, Math.ceil(line.length / 500)));
  const samples = Array.from({ length: pieces + 1 }, (_, i) => linePoint(line, line.length * i / pieces));
  const points = samples.map((point) => utmAt(frame, point));
  const inNrw = points.filter((_, i) => nearNrw(fromLocal(frame, samples[i].x, -samples[i].z)));
  const focus = utmAt(frame, linePoint(line, along));
  const index = await loadSceneIndex(signal);
  const pages: ScenePageCache = new Map();
  const close = { points: inNrw, halfSize: 850, pages };
  const fine = findSceneTiles('aerial', index.aerial, focus, signal, close).catch(() => null);
  const buildings = findSceneTiles('buildings', index.buildings, focus, signal, close).catch(() => null);
  const mask = corridorMask(samples, AERIAL_RADIUS);
  const detail = new Map<number, SceneMesh>();
  const houses = new Map<number, Mesh<BufferGeometry, ReturnType<typeof solidMaterial>>>();
  const material = solidMaterial(0.23, light);
  material.stencilWrite = true;
  material.stencilRef = 1;
  material.stencilFunc = EqualStencilFunc;
  material.stencilWriteMask = 0;
  material.polygonOffset = true;
  material.polygonOffsetFactor = -1;
  material.polygonOffsetUnits = -2;
  const draco = new DRACOLoader().setWorkerLimit(2);
  const releaseHouse = (mesh: Mesh) => {
    mesh.removeFromParent();
    mesh.geometry.dispose();
  };
  let disposed = false;
  let active: Promise<void> = Promise.resolve();
  let window = -1;
  let houseCount = 0;
  let buildingFailure = false;
  let expected = 0;
  let aerialFailure = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const mesh of detail.values()) release(mesh);
    for (const mesh of houses.values()) releaseHouse(mesh);
    detail.clear();
    houses.clear();
    mask.texture.dispose();
    material.dispose();
    void active.finally(() => draco.dispose());
  };

  function nearby(tiles: SceneTile[], at: readonly number[], radius: number, count: number, vertices: number): SceneTile[] {
    const ordered = tiles.map((tile) => ({ tile, distance: tileDistance(tile, at) }))
      .filter(({ distance }) => distance <= radius)
      .sort((a, b) => a.distance - b.distance || a.tile.geometry - b.tile.geometry);
    return withinBudget(ordered.map(({ tile }) => tile), count, vertices);
  }

  function prepare(position: number): Promise<void> {
    const next = Math.floor(position / WINDOW_METRES);
    if (window === next || signal.aborted || disposed) return active;
    window = next;
    active = active.then(async () => {
      if (window !== next || signal.aborted || disposed) return;
      const at = utmAt(frame, linePoint(line, Math.min(line.length, (next + 0.5) * WINDOW_METRES)));
      const [fineTiles, houseTiles] = await Promise.all([fine, buildings]);
      if (signal.aborted || disposed) return;
      const wanted = nearby(fineTiles?.tiles ?? [], at, AERIAL_RADIUS, 16, 950_000);
      const wantedHouses = nearby(houseTiles?.tiles ?? [], at, 950, 10, 800_000);
      const keep = new Set(wanted.map((tile) => tile.geometry));
      const keepHouses = new Set(wantedHouses.map((tile) => tile.geometry));
      for (const [id, mesh] of detail) {
        if (keep.has(id)) continue;
        release(mesh);
        detail.delete(id);
      }
      for (const [id, mesh] of houses) {
        if (keepHouses.has(id)) continue;
        releaseHouse(mesh);
        houses.delete(id);
      }
      await loadTiles(wanted.filter((tile) => !detail.has(tile.geometry)), signal, (tile) => loadAerialTile(tile, frame, mask, signal, light), (mesh, tile) => {
        if (disposed || signal.aborted) {
          release(mesh);
          return;
        }
        detail.set(tile.geometry, mesh);
        attach(mesh);
      });
      expected = wanted.length;
      aerialFailure = fineTiles === null || fineTiles.incomplete || detail.size < expected;
      const missingHouses = wantedHouses.filter((tile) => !houses.has(tile.geometry));
      const count = await loadTiles(missingHouses, signal, (tile) => loadBuildingTile(tile, frame, signal, draco, material), (mesh, tile) => {
        if (disposed || signal.aborted) {
          releaseHouse(mesh);
          return;
        }
        houses.set(tile.geometry, mesh);
        attach(mesh);
      });
      buildingFailure = houseTiles === null || houseTiles.incomplete || count < missingHouses.length;
      houseCount = wantedHouses.reduce((sum, tile) => sum + (houses.has(tile.geometry) ? tile.features : 0), 0);
      changed();
    }).catch(() => undefined);
    return active;
  }

  await prepare(along);
  const [fineTiles, houseTiles] = await Promise.all([fine, buildings]);
  if (signal.aborted) {
    dispose();
    signal.throwIfAborted();
  }
  const files = [...new Set([
    ...(fineTiles?.tiles ?? []).filter((tile) => !detail.has(tile.geometry)).flatMap(aerialFiles),
    ...(houseTiles?.tiles ?? []).filter((tile) => !houses.has(tile.geometry)).map(buildingFile),
  ])];
  return {
    get loaded() { return detail.size; },
    get expected() { return expected; },
    get aerialFailure() { return aerialFailure; },
    get buildings() { return houseCount; },
    get buildingFailure() { return buildingFailure; },
    hasBuildings: Boolean(houseTiles?.tiles.length),
    hasMesh: Boolean(fineTiles?.tiles.length),
    coversRoute: Boolean(fineTiles && points.every((point) => fineTiles.tiles.some((tile) => tileDistance(tile, point) < 70))),
    prepare,
    async preload(progress) {
      let failed = 0;
      let reported = 0;
      for (let cursor = 0; cursor < files.length; cursor += 3) {
        await active;
        signal.throwIfAborted();
        const results = await Promise.allSettled(files.slice(cursor, cursor + 3).map((url) => preloadSceneFile(url, signal)));
        failed += results.filter((result) => result.status === 'rejected').length;
        const done = Math.min(files.length, cursor + 3);
        if (!signal.aborted && (done === files.length || done - reported >= files.length / 20)) {
          progress({ done, total: files.length, failed });
          reported = done;
        }
      }
    },
    dispose,
  };
}
