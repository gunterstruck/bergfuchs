import type { Peak } from '../types';
import { DemSampler } from './demSampler';
import { computeHorizon, type HorizonOptions, type HorizonProfile } from './horizonProfile';
import { visiblePois, type VisiblePoi } from './poiVisibility';
import { terrainSection, type TerrainSection } from './terrainProfile';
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
  | { type: 'inspect'; id: number; targets: { id: string; lat: number; lon: number; ele: number }[]; section: boolean };

export type HorizonResponse =
  | { type: 'result'; id: number; horizon: HorizonProfile; pois: VisiblePoi[]; attribution: { text: string; url: string }[]; timings: { load: number; horizon: number; pois: number } }
  | { type: 'inspection'; id: number; visibility: (TargetVisibility & { id: string })[]; section: TerrainSection | null }
  | { type: 'error'; id: number; message: string };

const packs = new Map<string, Promise<TerrainPack>>();
/** Minimal worker scope typing; avoids mixing the DOM and WebWorker libs. */
interface WorkerScope {
  onmessage: ((event: MessageEvent<HorizonRequest>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
}
const scope = self as unknown as WorkerScope;

/** Terrain of the last computed location, kept for inspect requests. */
let current: { sampler: DemSampler; observer: { lat: number; lon: number }; observerHeight: number } | null = null;

scope.onmessage = async (event: MessageEvent<HorizonRequest>) => {
  const request = event.data;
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
    if (!packs.has(request.terrainUrl)) packs.set(request.terrainUrl, TerrainPack.open(httpFetcher(request.terrainUrl)));
    const pack = await packs.get(request.terrainUrl)!;
    const { lat, lon } = request.observer;
    const maxDistance = Math.min(request.options?.maxDistance ?? 150_000, pack.coverageRadius(lat, lon));
    await pack.loadAround(lat, lon, maxDistance);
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
    current = { sampler, observer: request.observer, observerHeight: horizon.observerHeight };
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
