import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, ReplaceStencilOp, SRGBColorSpace, Texture, Vector3 } from 'three';
import proj4 from 'proj4';
import { CURVATURE, toLocal, type GeoPoint } from '../flight/localFrame';
import { readNrwMesh } from '../flight/nrwMeshData';
import { gunzip, isGzip } from '../terrain/demCodec';

const LAYER = 'https://www.gis.nrw.de/geobasis/3D_mesh/SceneServer/layers/0';
const INDEX = '/data/demo/baldeney-mesh.json';
const TO_WGS84 = proj4('+proj=utm +zone=32 +ellps=GRS80 +units=m +no_defs', 'WGS84');
const MAX_VERTICES = 1_600_000;
const MAX_TILES = 26;

interface Tile {
  origin: [number, number, number];
  geometry: number;
  texture: number;
  vertices: number;
}

export interface NrwMesh {
  readonly loaded: number;
  readonly expected: number;
  /** Returns the top of the photographic mesh at the route position, where a tile covers it. */
  ground(x: number, z: number): number | undefined;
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

async function loadTile(tile: Tile, frame: GeoPoint, signal: AbortSignal): Promise<Mesh<BufferGeometry, MeshBasicMaterial>> {
  const [data, jpg] = await Promise.all([
    download(`${LAYER}/nodes/${tile.geometry}/geometries/0`, signal),
    download(`${LAYER}/nodes/${tile.texture}/textures/0`, signal),
  ]);
  const { position, uv } = readNrwMesh(data, tile.vertices);
  const [x, y, height] = tile.origin;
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
  for (let i = 0; i < position.length; i += 3) {
    const de = position[i];
    const dn = position[i + 1];
    const dy = position[i + 2];
    position[i] = origin.east + de * ee + dn * ne;
    position[i + 1] = height + dy + 1.5;
    position[i + 2] = -(origin.north + de * en + dn * nn);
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
  geometry.computeBoundingBox();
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
  const dispose = () => {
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
    if (signal.aborted) throw new DOMException('Abgebrochen', 'AbortError');
    if (!meshes.length) throw new Error('Für diesen Ausschnitt konnten keine Luftbildkacheln geladen werden.');
  } catch (error) {
    dispose();
    throw error;
  }
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0), 0, 3_000);
  return {
    loaded: meshes.length,
    expected: selected.length,
    ground(east, south) {
      ray.ray.origin.set(east, 2_000, south);
      let top: number | undefined;
      for (const mesh of meshes) {
        const { min, max } = mesh.geometry.boundingBox!;
        if (east < min.x || east > max.x || south < min.z || south > max.z) continue;
        const height = ray.intersectObject(mesh, false)[0]?.point.y;
        if (height !== undefined && (top === undefined || height > top)) top = height;
      }
      return top;
    },
    dispose,
  };
}
