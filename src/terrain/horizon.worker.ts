import type { Peak } from '../types';
import { DemSampler } from './demSampler';
import { computeHorizon, DEFAULT_HORIZON_OPTIONS, type HorizonOptions, type HorizonProfile } from './horizonProfile';
import { locatePosition, locateTappedSummit, type LocatedPoint } from './locate';
import { pathSight, type PathSight } from './pathSight';
import { renderRelief, type ReliefImage, type ReliefRequest } from './reliefMap';
import { visiblePois, type VisiblePoi } from './poiVisibility';
import { terrainSection, type TerrainSection } from './terrainProfile';
import { gridForLayout, loadGridTerrain, sampleHeightGrid, type HeightGrid } from './terrainGrid';
import { buildTerrainMesh, type GridLayout, type TerrainMesh } from '../flight/terrainMesh';
import { httpFetcher, TerrainPack } from './tileSource';
import { targetVisibility, type TargetVisibility } from './visibility';

export type HorizonRequest =
  | {
    type: 'compute';
    id: number;
    terrainUrl: string;
    observer: { lat: number; lon: number };
    pois: Peak[];
    options?: Partial<HorizonOptions>;
  }
  /** Visibility of single points from the last computed location, optionally with a terrain section to the first. */
  | { type: 'inspect'; id: number; targets: { id: string; lat: number; lon: number; ele: number }[]; section: boolean }
  /** A new own target: the summit at a tapped direction, or a known position (where the user stands). */
  | { type: 'locate'; id: number; tap?: { azimuth: number; elevation: number }; position?: { lat: number; lon: number; snap?: number } }
  /** Shaded relief map around a point, from the terrain loaded for the last horizon. */
  | ({ type: 'relief'; id: number } & ReliefRequest)
  /** A path on the ground (the tour) seen from a point near the last horizon, in its terrain. */
  | { type: 'path'; id: number; observer: { lat: number; lon: number }; lat: Float64Array; lon: Float64Array }
  /** Shaded relief of any area (the map on the computer): loads the terrain it needs itself. */
  | ({ type: 'area'; id: number; terrainUrl: string } & ReliefRequest)
  /** Terrain heights under the points of a path (a tour from a file without heights). */
  | { type: 'heights'; id: number; terrainUrl: string; lat: Float64Array; lon: Float64Array }
  /** The landscape of the tour flight: height grid and mesh around a centre; loads the terrain it needs itself. */
  | { type: 'grid'; id: number; terrainUrl: string; center: { lat: number; lon: number }; layout: GridLayout };

export type HorizonResponse =
  | { type: 'result'; id: number; horizon: HorizonProfile; pois: VisiblePoi[]; attribution: { text: string; url: string }[]; timings: { load: number; horizon: number; pois: number } }
  | { type: 'inspection'; id: number; visibility: (TargetVisibility & { id: string })[]; section: TerrainSection | null }
  | { type: 'located'; id: number; point: LocatedPoint | null; visibility: TargetVisibility | null }
  | { type: 'relief'; id: number; image: ReliefImage; ms: number }
  | { type: 'path'; id: number; sight: PathSight; ms: number }
  | { type: 'heights'; id: number; heights: Float32Array; ms: number }
  | { type: 'grid'; id: number; grid: HeightGrid; mesh: TerrainMesh; tiles: number; timings: { load: number; build: number } }
  | { type: 'error'; id: number; message: string };

const packs = new Map<string, Promise<TerrainPack>>();
/** Minimal worker scope typing; avoids mixing the DOM and WebWorker libs. */
interface WorkerScope {
  onmessage: ((event: MessageEvent<HorizonRequest>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
}
const scope = self as unknown as WorkerScope;

/** Terrain of the last computed location, kept for inspect requests. */
let current: { sampler: DemSampler; observer: { lat: number; lon: number }; observerHeight: number; maxDistance: number } | null = null;
/** Tiles of the last horizon: maps and profiles loaded later must not drop them. */
let currentTiles: ReadonlySet<number> = new Set();

function openPack(url: string): Promise<TerrainPack> {
  if (!packs.has(url)) packs.set(url, TerrainPack.open(httpFetcher(url)));
  return packs.get(url)!;
}

function fail(id: number, error: unknown): void {
  scope.postMessage({ type: 'error', id, message: error instanceof Error ? error.message : String(error) } satisfies HorizonResponse);
}

scope.onmessage = async (event: MessageEvent<HorizonRequest>) => {
  const request = event.data;
  if (request.type === 'area') {
    try {
      const t0 = performance.now();
      const { center, halfSide, size, lightAzimuth } = request;
      const pack = await openPack(request.terrainUrl);
      await pack.loadArea(center.lat, center.lon, halfSide, (2 * halfSide) / size, currentTiles);
      const image = renderRelief(new DemSampler(pack.tiles, pack.levels, center.lat), { center, halfSide, size, lightAzimuth });
      scope.postMessage({ type: 'relief', id: request.id, image, ms: performance.now() - t0 } satisfies HorizonResponse, [image.pixels.buffer]);
    } catch (error) {
      fail(request.id, error);
    }
    return;
  }
  if (request.type === 'grid') {
    try {
      const t0 = performance.now();
      const pack = await openPack(request.terrainUrl);
      const tiles = await loadGridTerrain(pack, request.center, request.layout);
      const t1 = performance.now();
      const { east, north } = gridForLayout(request.layout);
      const grid = sampleHeightGrid(new DemSampler(pack.tiles, pack.levels, request.center.lat), request.center, east, north);
      const mesh = buildTerrainMesh(grid.east, grid.north, grid.heights);
      const response: HorizonResponse = { type: 'grid', id: request.id, grid, mesh, tiles, timings: { load: t1 - t0, build: performance.now() - t1 } };
      scope.postMessage(response, [grid.east.buffer, grid.north.buffer, grid.heights.buffer, mesh.positions.buffer, mesh.normals.buffer, mesh.indices.buffer]);
    } catch (error) {
      fail(request.id, error);
    }
    return;
  }
  if (request.type === 'heights') {
    try {
      const t0 = performance.now();
      const pack = await openPack(request.terrainUrl);
      await pack.loadPoints(request.lat, request.lon, currentTiles);
      const sampler = new DemSampler(pack.tiles, pack.levels, request.lat[0] ?? 50);
      const heights = Float32Array.from(request.lat, (lat, i) => sampler.heightAt(lat, request.lon[i], 0));
      scope.postMessage({ type: 'heights', id: request.id, heights, ms: performance.now() - t0 } satisfies HorizonResponse, [heights.buffer]);
    } catch (error) {
      fail(request.id, error);
    }
    return;
  }
  if (request.type === 'relief') {
    if (!current) {
      scope.postMessage({ type: 'error', id: request.id, message: 'Noch keine Höhendaten geladen.' } satisfies HorizonResponse);
      return;
    }
    const t0 = performance.now();
    const { center, halfSide, size, lightAzimuth } = request;
    const image = renderRelief(current.sampler, { center, halfSide, size, lightAzimuth });
    scope.postMessage({ type: 'relief', id: request.id, image, ms: performance.now() - t0 } satisfies HorizonResponse, [image.pixels.buffer]);
    return;
  }
  if (request.type === 'path') {
    if (!current) {
      scope.postMessage({ type: 'error', id: request.id, message: 'Noch kein Horizont berechnet.' } satisfies HorizonResponse);
      return;
    }
    const t0 = performance.now();
    // Where you stand now; the terrain loaded for the last horizon reaches far enough around it.
    const ground = current.sampler.heightAt(request.observer.lat, request.observer.lon, 0);
    const observerHeight = Number.isNaN(ground) ? current.observerHeight : ground + DEFAULT_HORIZON_OPTIONS.eyeHeight;
    const sight = pathSight(current.sampler, request.observer, observerHeight, request.lat, request.lon);
    const response: HorizonResponse = { type: 'path', id: request.id, sight, ms: performance.now() - t0 };
    scope.postMessage(response, [sight.bearing.buffer, sight.elevation.buffer, sight.distance.buffer, sight.visible.buffer]);
    return;
  }
  if (request.type === 'locate') {
    if (!current) {
      scope.postMessage({ type: 'error', id: request.id, message: 'Noch kein Horizont berechnet.' } satisfies HorizonResponse);
      return;
    }
    const { sampler, observer, observerHeight, maxDistance } = current;
    try {
      const point = request.tap
        ? locateTappedSummit(sampler, observer, observerHeight, request.tap.azimuth, request.tap.elevation, maxDistance)
        : request.position ? locatePosition(sampler, observer, request.position.lat, request.position.lon, request.position.snap) : null;
      const visibility = point && point.distance >= 150 ? targetVisibility(sampler, observer, observerHeight, point) : null;
      scope.postMessage({ type: 'located', id: request.id, point, visibility } satisfies HorizonResponse);
    } catch (error) {
      scope.postMessage({ type: 'error', id: request.id, message: error instanceof Error ? error.message : String(error) } satisfies HorizonResponse);
    }
    return;
  }
  if (request.type === 'inspect') {
    if (!current) {
      scope.postMessage({ type: 'error', id: request.id, message: 'Noch kein Horizont berechnet.' } satisfies HorizonResponse);
      return;
    }
    const { sampler, observer, observerHeight } = current;
    const visibility = request.targets.map((target) => ({ id: target.id, ...targetVisibility(sampler, observer, observerHeight, target) }));
    const section = request.section && request.targets[0] ? terrainSection(sampler, observer, observerHeight, request.targets[0]) : null;
    const response: HorizonResponse = { type: 'inspection', id: request.id, visibility, section };
    scope.postMessage(response, section ? [section.distance.buffer, section.height.buffer] : []);
    return;
  }
  try {
    const t0 = performance.now();
    const pack = await openPack(request.terrainUrl);
    const { lat, lon } = request.observer;
    const maxDistance = Math.min(request.options?.maxDistance ?? 150_000, pack.coverageRadius(lat, lon));
    await pack.loadAround(lat, lon, maxDistance);
    currentTiles = new Set(pack.tilesAround(lat, lon, maxDistance).map((tile) => tile.key));
    const sampler = new DemSampler(pack.tiles, pack.levels, lat);
    const t1 = performance.now();
    const horizon = computeHorizon(sampler, request.observer, {
      maxTerrainHeight: pack.maxLoadedHeight() + 5,
      ...request.options,
      maxDistance,
    });
    const t2 = performance.now();
    const pois = visiblePois(sampler, request.observer, horizon.observerHeight, request.pois, 150, horizon);
    const t3 = performance.now();
    current = { sampler, observer: request.observer, observerHeight: horizon.observerHeight, maxDistance };
    const response: HorizonResponse = {
      type: 'result',
      id: request.id,
      horizon,
      pois,
      attribution: pack.manifest.attribution,
      timings: { load: t1 - t0, horizon: t2 - t1, pois: t3 - t2 },
    };
    scope.postMessage(response, [horizon.elevation.buffer, horizon.distance.buffer, ...horizon.ridges.map((ridge) => ridge.buffer)]);
  } catch (error) {
    const response: HorizonResponse = { type: 'error', id: request.id, message: error instanceof Error ? error.message : String(error) };
    scope.postMessage(response);
  }
};
