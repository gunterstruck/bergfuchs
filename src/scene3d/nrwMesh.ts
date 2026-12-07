import { BufferAttribute, BufferGeometry, DoubleSide, EqualStencilFunc, Mesh, MeshBasicMaterial, ReplaceStencilOp, SRGBColorSpace, Texture, Vector2 } from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import proj4 from 'proj4';
import { CURVATURE, toLocal, type GeoPoint } from '../flight/localFrame';
import { readNrwMesh } from '../flight/nrwMeshData';
import { AERIAL_RADIUS, fetchSceneBytes, findSceneTiles, loadSceneIndex, NRW_SCENES, type SceneTile } from '../flight/nrwScenes';
import { solidMaterial } from './landscape';

const TO_WGS84 = proj4('+proj=utm +zone=32 +ellps=GRS80 +units=m +no_defs', 'WGS84');
const SURFACE_LIFT = 1.5;
const AERIAL_FEATHER = 300;

export interface NrwMesh {
  readonly loaded: number;
  readonly expected: number;
  readonly aerialFailure: boolean;
  readonly buildings: number;
  readonly buildingFailure: boolean;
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

async function loadAerialTile(tile: SceneTile, frame: GeoPoint, centre: Vector2, signal: AbortSignal): Promise<Mesh<BufferGeometry, MeshBasicMaterial>> {
  const [data, jpg] = await Promise.all([
    fetchSceneBytes(`${NRW_SCENES.aerial}/nodes/${tile.geometry}/geometries/0`, signal),
    fetchSceneBytes(`${NRW_SCENES.aerial}/nodes/${tile.texture}/textures/0`, signal),
  ]);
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
    shader.uniforms.aerialCentre = { value: centre };
    shader.vertexShader = `uniform vec2 aerialCentre; varying vec2 vAerialOffset;\n` + shader.vertexShader.replace('#include <project_vertex>', `
      vAerialOffset = transformed.xz - aerialCentre;
      vec2 meshOffset = transformed.xz - cameraPosition.xz;
      transformed.y -= dot(meshOffset, meshOffset) * ${CURVATURE.toPrecision(10)};
      #include <project_vertex>
    `);
    // Leave uncovered samples clear for the relief. On contexts without multisampling the
    // screen-space mask does the same at pixel resolution.
    const threshold = multisampled ? '0.0' : 'fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))';
    shader.fragmentShader = `varying vec2 vAerialOffset;\n` + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
      #include <clipping_planes_fragment>
      float edge = max(abs(vAerialOffset.x), abs(vAerialOffset.y));
      float coverage = 1.0 - smoothstep(${(AERIAL_RADIUS - AERIAL_FEATHER).toFixed(1)}, ${AERIAL_RADIUS.toFixed(1)}, edge);
      if (coverage <= ${threshold}) discard;
    `);
    if (multisampled) shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a = coverage;');
  };
  return new Mesh(geometry, material);
}

async function loadBuildingTile(
  tile: SceneTile, frame: GeoPoint, signal: AbortSignal, draco: DRACOLoader, material: ReturnType<typeof solidMaterial>,
) {
  const data = await fetchSceneBytes(`${NRW_SCENES.buildings}/nodes/${tile.geometry}/geometries/1`, signal);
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
  mesh.renderOrder = 1;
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

export async function fetchNrwMesh(
  frame: GeoPoint, focus: GeoPoint, signal: AbortSignal, attach: (mesh: Mesh) => void,
): Promise<NrwMesh> {
  const focusUtm = TO_WGS84.inverse([focus.lon, focus.lat]);
  const localFocus = toLocal(frame, focus.lat, focus.lon);
  const centre = new Vector2(localFocus.east, -localFocus.north);
  const index = await loadSceneIndex(signal);
  const buildingTiles = findSceneTiles('buildings', index.buildings, focusUtm, signal).catch(() => null);
  const aerial = await findSceneTiles('aerial', index.aerial, focusUtm, signal).catch(() => null);
  signal.throwIfAborted();
  if (!aerial || (!aerial.tiles.length && aerial.incomplete)) {
    throw new Error('Die Luftbilddaten sind gerade nicht erreichbar. Tippe auf „Luftbild-3D“, um es erneut zu versuchen.');
  }
  if (!aerial.tiles.length) throw new Error('Für diese Tourposition gibt es keine Luftbild-3D-Daten aus NRW.');

  const selected = withinBudget(aerial.tiles, 26, 1_600_000);
  const photos: Mesh<BufferGeometry, MeshBasicMaterial>[] = [];
  const houses: Mesh<BufferGeometry, ReturnType<typeof solidMaterial>>[] = [];
  // Soften the deep synthetic shadows where the façades meet the daylight photograph.
  const material = solidMaterial(0.23);
  material.stencilWrite = true;
  material.stencilRef = 1;
  material.stencilFunc = EqualStencilFunc;
  material.stencilWriteMask = 0;
  material.polygonOffset = true;
  material.polygonOffsetFactor = -1;
  material.polygonOffsetUnits = -2;
  const dispose = () => {
    for (const mesh of photos) release(mesh);
    for (const mesh of houses) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    photos.length = 0;
    houses.length = 0;
    material.dispose();
  };
  let loaded = 0;
  let buildings = 0;
  let buildingFailure = false;
  try {
    loaded = await loadTiles(selected, signal, (tile) => loadAerialTile(tile, frame, centre, signal), (mesh) => {
      photos.push(mesh);
      if (!signal.aborted) attach(mesh);
    });
    if (!loaded) throw new Error('Für diesen Ausschnitt konnten keine Luftbildkacheln geladen werden.');
    const available = await buildingTiles;
    const buildingsToLoad = withinBudget(available?.tiles ?? [], 12, 1_000_000);
    buildingFailure = available === null || available.incomplete;
    if (buildingsToLoad.length) {
      const draco = new DRACOLoader().setWorkerLimit(2);
      try {
        const loadedHouses = await loadTiles(
          buildingsToLoad, signal, (tile) => loadBuildingTile(tile, frame, signal, draco, material),
          (mesh, tile) => {
            houses.push(mesh);
            buildings += tile.features;
            if (!signal.aborted) attach(mesh);
          },
        );
        buildingFailure ||= loadedHouses < buildingsToLoad.length;
      } finally {
        draco.dispose();
      }
    }
    signal.throwIfAborted();
  } catch (error) {
    dispose();
    throw error;
  }
  return { loaded, expected: selected.length, aerialFailure: aerial.incomplete, buildings, buildingFailure, dispose };
}
