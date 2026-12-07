import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, ReplaceStencilOp, SRGBColorSpace, Texture } from 'three';
import proj4 from 'proj4';
import { CURVATURE, toLocal, type GeoPoint } from '../flight/localFrame';
import { readNrwMesh } from '../flight/nrwMeshData';
import { gunzip, isGzip } from '../terrain/demCodec';
import { solidMaterial } from './landscape';

const LAYER = 'https://www.gis.nrw.de/geobasis/3D_mesh/SceneServer/layers/0';
const INDEX = '/data/demo/baldeney-mesh.json';
const BUILDINGS = '/data/demo/baldeney-buildings.bin';
const TO_WGS84 = proj4('+proj=utm +zone=32 +ellps=GRS80 +units=m +no_defs', 'WGS84');
const MAX_VERTICES = 1_600_000;
const MAX_TILES = 26;
const SURFACE_LIFT = 1.5;

interface Tile {
  origin: [number, number, number];
  geometry: number;
  texture: number;
  vertices: number;
}

export interface NrwMesh {
  readonly loaded: number;
  readonly expected: number;
  readonly buildings: number;
  dispose(): void;
}

async function download(url: string, signal: AbortSignal): Promise<Uint8Array> {
  const request = new AbortController();
  const cancel = () => request.abort();
  signal.addEventListener('abort', cancel, { once: true });
  if (signal.aborted) cancel();
  const timer = setTimeout(cancel, 12_000);
  try {
    const response = await fetch(url, { signal: request.signal, credentials: 'omit' });
    if (!response.ok) throw new Error('Die Luftbilddaten sind gerade nicht erreichbar.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    return isGzip(bytes) ? gunzip(bytes) : bytes;
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error('Die Luftbilddaten sind gerade nicht erreichbar.');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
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

async function loadTile(tile: Tile, frame: GeoPoint, signal: AbortSignal): Promise<Mesh<BufferGeometry, MeshBasicMaterial>> {
  const [data, jpg] = await Promise.all([
    download(`${LAYER}/nodes/${tile.geometry}/geometries/0`, signal),
    download(`${LAYER}/nodes/${tile.texture}/textures/0`, signal),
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
  const bitmap = await createImageBitmap(new Blob([new Uint8Array(jpg)], { type: 'image/jpeg' }));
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
    map: texture, side: DoubleSide,
    stencilWrite: true, stencilRef: 1, stencilZPass: ReplaceStencilOp,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
      vec2 meshOffset = transformed.xz - cameraPosition.xz;
      transformed.y -= dot(meshOffset, meshOffset) * ${CURVATURE.toPrecision(10)};
      #include <project_vertex>
    `);
  };
  return new Mesh(geometry, material);
}

function buildHouses(data: Uint8Array, frame: GeoPoint) {
  // BLD1 from scripts/build_baldeney_buildings.py: locally quantized triangles in ETRS89 / UTM 32.
  const header = 20;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.length < header || view.getUint32(0) !== 0x424c4431) throw new Error('Ungültige Gebäudedaten.');
  const buildings = view.getUint32(12, true);
  const roofVertices = view.getUint32(16, true);
  const vertexCount = (data.length - header) / 6;
  if (!buildings || !vertexCount || vertexCount % 3 || roofVertices % 3 || roofVertices > vertexCount) {
    throw new Error('Ungültige Gebäudedaten.');
  }
  const project = projectPatch(frame, view.getInt32(4, true), view.getInt32(8, true));
  const position = new Float32Array(vertexCount * 3);
  const tint = new Float32Array(position.length);
  const roof = [0.46, 0.44, 0.42];
  const wall = [0.79, 0.77, 0.72];
  for (let v = 0; v < vertexCount; v += 1) {
    const at = v * 3;
    const offset = header + v * 6;
    project(position, at, view.getInt16(offset, true) / 10, view.getInt16(offset + 2, true) / 10, view.getInt16(offset + 4, true) / 10);
    tint.set(v < roofVertices ? roof : wall, at);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('tint', new BufferAttribute(tint, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  if (geometry.boundingSphere) geometry.boundingSphere.radius += 40;
  const material = solidMaterial();
  // Give coincident roof faces priority over the triangulated aerial surface.
  material.polygonOffset = true;
  material.polygonOffsetFactor = -1;
  material.polygonOffsetUnits = -2;
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 1;
  return { mesh, buildings, dispose() {
    mesh.removeFromParent();
    geometry.dispose();
    material.dispose();
  } };
}

function release(mesh: Mesh<BufferGeometry, MeshBasicMaterial>): void {
  mesh.removeFromParent();
  mesh.geometry.dispose();
  const texture = mesh.material.map;
  if (texture?.image instanceof ImageBitmap) texture.image.close();
  texture?.dispose();
  mesh.material.dispose();
}

export async function fetchNrwMesh(
  frame: GeoPoint, focus: GeoPoint, signal: AbortSignal, attach: (mesh: Mesh) => void,
): Promise<NrwMesh> {
  const [manifest, source] = await Promise.all([download(INDEX, signal), download(`${LAYER}?f=json`, signal)]);
  const decoder = new TextDecoder();
  const { version, tiles } = JSON.parse(decoder.decode(manifest)) as { version: string; tiles: Tile[] };
  const layer = JSON.parse(decoder.decode(source)) as { version?: string; spatialReference?: { wkid?: number } };
  if (layer.version !== version || layer.spatialReference?.wkid !== 25832) {
    throw new Error('Geobasis NRW hat die Mesh-Daten aktualisiert. Der Baldeneysee-Index muss erneuert werden.');
  }
  const [x, y] = TO_WGS84.inverse([focus.lon, focus.lat]);
  const ordered = [...tiles].sort((a, b) => Math.hypot(a.origin[0] - x, a.origin[1] - y) - Math.hypot(b.origin[0] - x, b.origin[1] - y));
  const selected: Tile[] = [];
  let budget = MAX_VERTICES;
  for (const tile of ordered) {
    if (selected.length >= MAX_TILES || tile.vertices > budget) break;
    selected.push(tile);
    budget -= tile.vertices;
  }
  const meshes: Mesh<BufferGeometry, MeshBasicMaterial>[] = [];
  const houseData = download(BUILDINGS, signal).catch(() => null);
  let houses: ReturnType<typeof buildHouses> | undefined;
  const dispose = () => {
    houses?.dispose();
    for (const mesh of meshes) release(mesh);
    meshes.length = 0;
  };
  try {
    for (let cursor = 0; cursor < selected.length; cursor += 3) {
      if (signal.aborted) throw new DOMException('Abgebrochen', 'AbortError');
      const wave = await Promise.allSettled(selected.slice(cursor, cursor + 3).map((tile) => loadTile(tile, frame, signal)));
      for (const result of wave) {
        if (result.status !== 'fulfilled') continue;
        meshes.push(result.value);
        if (!signal.aborted) attach(result.value);
      }
    }
    if (!meshes.length) throw new Error('Für diesen Ausschnitt konnten keine Luftbildkacheln geladen werden.');
    const data = await houseData;
    if (signal.aborted) throw new DOMException('Abgebrochen', 'AbortError');
    if (data) {
      try {
        houses = buildHouses(data, frame);
      } catch {
        // Keep the aerial view when the optional building layer is unavailable.
      }
      if (houses) attach(houses.mesh);
    }
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    loaded: meshes.length,
    expected: selected.length,
    buildings: houses?.buildings ?? 0,
    dispose,
  };
}
