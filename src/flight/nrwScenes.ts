import { gunzip, isGzip } from '../terrain/demCodec';
import type { GeoPoint } from './localFrame';

export const NRW_SCENES = {
  aerial: 'https://www.gis.nrw.de/geobasis/3D_mesh/SceneServer/layers/0',
  buildings: 'https://www.gis.nrw.de/geobasis/LOD2/SceneServer/layers/0',
};
export const AERIAL_RADIUS = 1550;

/** Skip trips well outside the state. The service tree determines actual coverage at the border. */
export function nearNrw({ lat, lon }: GeoPoint): boolean {
  return lat >= 50.29 && lat <= 52.56 && lon >= 5.82 && lon <= 9.49;
}

type Triple = [number, number, number];
interface Box {
  center: Triple;
  halfSize: Triple;
  quaternion: [number, number, number, number];
}

interface SceneNode {
  index: number;
  obb: Box;
  children?: number[];
  mesh?: {
    geometry: { definition: number; resource: number; vertexCount: number; featureCount: number };
    material: { resource: number };
  };
}

interface SceneLayer {
  version: string;
  spatialReference: { wkid: number };
  nodePages: { rootIndex?: number; nodesPerPage: number };
}

interface SceneIndex {
  version: string;
  nodes: SceneNode[];
}

export interface SceneTile {
  origin: Triple;
  halfSize: [number, number];
  version: string;
  geometry: number;
  texture: number;
  vertices: number;
  features: number;
}

interface SceneSelection {
  tiles: SceneTile[];
  incomplete: boolean;
}
export type ScenePageCache = Map<string, Promise<{ nodes: SceneNode[] }>>;

async function fetchSceneFile(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  signal.throwIfAborted();
  const request = new AbortController();
  const abort = () => request.abort();
  signal.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 15_000);
  try {
    const options = { signal: request.signal, credentials: 'omit' } as const;
    let response = await fetch(url, options);
    if (response.status === 503 || response.status === 502 || response.status === 504) {
      await response.body?.cancel();
      await new Promise((resolve) => setTimeout(resolve, 300));
      response = await fetch(url, options);
    }
    if (!response.ok) throw new Error(`Geobasis NRW antwortet mit HTTP ${response.status}.`);
    return await response.arrayBuffer();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

export async function fetchSceneBytes(url: string, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = new Uint8Array(await fetchSceneFile(url, signal));
  // The NRW service can send the same gzip file with or without a Content-Encoding header.
  return isGzip(bytes) ? new Uint8Array(await gunzip(bytes)) : bytes;
}

/** Downloads the original file into the browser cache without allocating decoded geometry. */
export async function preloadSceneFile(url: string, signal: AbortSignal): Promise<void> {
  await fetchSceneFile(url, signal);
}

async function json<T>(url: string, signal: AbortSignal): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await fetchSceneBytes(url, signal))) as T;
}

export function loadSceneIndex(signal: AbortSignal): Promise<Partial<Record<keyof typeof NRW_SCENES, SceneIndex>>> {
  return json<Partial<Record<keyof typeof NRW_SCENES, SceneIndex>>>('/data/nrw/scene-roots.json', signal).catch(() => ({}));
}

/** Horizontal extent of an oriented 3D bounding box in UTM, regardless of axis order. */
function horizontalHalfSize({ halfSize: [a, b, c], quaternion: [x, y, z, w] }: Box): [number, number] {
  return [
    Math.abs(1 - 2 * (y * y + z * z)) * a + Math.abs(2 * (x * y - z * w)) * b + Math.abs(2 * (x * z + y * w)) * c,
    Math.abs(2 * (x * y + z * w)) * a + Math.abs(1 - 2 * (x * x + z * z)) * b + Math.abs(2 * (y * z - x * w)) * c,
  ];
}

export async function findSceneTiles(
  kind: keyof typeof NRW_SCENES, index: SceneIndex | undefined, focus: readonly number[], signal: AbortSignal,
  route?: { points: readonly (readonly number[])[]; halfSize: number; radius?: number; pages?: ScenePageCache },
): Promise<SceneSelection> {
  const layer = NRW_SCENES[kind];
  const metadata = await json<SceneLayer>(`${layer}?f=json`, signal);
  if (metadata.spatialReference.wkid !== 25832) throw new Error('Das Koordinatensystem des NRW-Dienstes wurde geändert.');
  const { rootIndex = 0, nodesPerPage } = metadata.nodePages;
  const pages = new Map<number, Map<number, SceneNode>>();
  async function fetchPage(page: number): Promise<void> {
    const url = `${layer}/nodepages/${page}?f=json`;
    let response = route?.pages?.get(url);
    if (!response) {
      response = json<{ nodes: SceneNode[] }>(url, signal);
      route?.pages?.set(url, response);
    }
    pages.set(page, new Map((await response).nodes.map((node) => [node.index, node])));
  }

  const aerial = kind === 'aerial';
  const radius = aerial ? route?.radius ?? AERIAL_RADIUS : 950;
  const points = route?.points ?? [focus];
  let candidates = index?.version === metadata.version ? index.nodes : [];
  if (!candidates.length) {
    await fetchPage(Math.floor(rootIndex / nodesPerPage));
    const root = pages.get(Math.floor(rootIndex / nodesPerPage))?.get(rootIndex);
    if (root) candidates = [root];
  }
  const tiles = new Map<number, SceneTile>();
  const visited = new Set<number>();
  const unavailable = new Set<number>();
  for (let depth = 0; candidates.length && depth < 32; depth += 1) {
    signal.throwIfAborted();
    const following = new Set<number>();
    for (const candidate of candidates) {
      if (visited.has(candidate.index)) continue;
      visited.add(candidate.index);
      const { obb, mesh, children } = candidate;
      const [x, y] = obb.center;
      const [hx, hy] = horizontalHalfSize(obb);
      if (!points.some(([east, north]) => Math.abs(east - x) <= hx + radius && Math.abs(north - y) <= hy + radius)) continue;
      if (mesh && (!children?.length || (aerial && Math.max(hx, hy) <= (route?.halfSize ?? 850)))) {
        const { geometry, material } = mesh;
        if (!aerial || geometry.definition === 0) {
          tiles.set(geometry.resource, {
            origin: obb.center, halfSize: [hx, hy], version: metadata.version, geometry: geometry.resource, texture: material.resource,
            vertices: geometry.vertexCount, features: geometry.featureCount,
          });
        }
      } else {
        for (const id of children ?? []) following.add(id);
      }
    }

    const missing = [...new Set([...following].map((id) => Math.floor(id / nodesPerPage)))]
      .filter((page) => !pages.has(page) && !unavailable.has(page));
    for (let cursor = 0; cursor < missing.length; cursor += 6) {
      const batch = missing.slice(cursor, cursor + 6);
      const results = await Promise.allSettled(batch.map(fetchPage));
      signal.throwIfAborted();
      results.forEach((result, i) => {
        if (result.status === 'rejected') unavailable.add(batch[i]);
      });
    }
    candidates = [...following].flatMap((id) => {
      const node = pages.get(Math.floor(id / nodesPerPage))?.get(id);
      return node ? [node] : [];
    });
  }
  return {
    tiles: [...tiles.values()].sort((a, b) => distance(a) - distance(b)),
    incomplete: unavailable.size > 0,
  };

  function distance(tile: SceneTile): number {
    return Math.hypot(tile.origin[0] - focus[0], tile.origin[1] - focus[1]);
  }
}
