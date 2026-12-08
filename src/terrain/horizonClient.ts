import type { Peak } from '../types';
import type { HorizonRequest, HorizonResponse } from './horizon.worker';
import type { ReliefRequest } from './reliefMap';
import type { GridLayout } from '../flight/terrainMesh';

export type HorizonResult = Extract<HorizonResponse, { type: 'result' }>;
export type Inspection = Extract<HorizonResponse, { type: 'inspection' }>;
export type Located = Extract<HorizonResponse, { type: 'located' }>;
export type Relief = Extract<HorizonResponse, { type: 'relief' }>;
export type PathSightResult = Extract<HorizonResponse, { type: 'path' }>;
export type Heights = Extract<HorizonResponse, { type: 'heights' }>;
export type Landscape = Extract<HorizonResponse, { type: 'grid' }>;
type Answer = HorizonResult | Inspection | Located | Relief | PathSightResult | Heights | Landscape;
export type InspectTarget = Extract<HorizonRequest, { type: 'inspect' }>['targets'][number];

/** Runs horizon computations in a Web Worker. */
export class HorizonClient {
  private worker: Worker | null = null;
  private closed = false;
  private nextId = 1;
  private readonly waiting = new Map<number, { resolve: (value: Answer) => void; reject: (error: Error) => void }>();

  private openWorker(): Worker {
    const worker = new Worker(new URL('./horizon.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<HorizonResponse>) => {
      const data = event.data;
      const handlers = this.waiting.get(data.id);
      if (!handlers) return;
      this.waiting.delete(data.id);
      if (data.type === 'error') handlers.reject(new Error(data.message));
      else handlers.resolve(data);
    };
    const failed = () => {
      if (this.worker !== worker) return;
      this.resetWorker(new Error('Die Höhenberechnung konnte nicht gestartet oder abgeschlossen werden. Bitte versuche es erneut.'));
    };
    worker.onerror = failed;
    worker.onmessageerror = failed;
    return worker;
  }

  private send<T extends Answer>(request: HorizonRequest): Promise<T> {
    return new Promise((resolve, reject) => {
      if (this.closed) {
        reject(new Error('Die Berechnung wurde beendet.'));
        return;
      }
      const worker = this.worker ??= this.openWorker();
      this.waiting.set(request.id, { resolve: resolve as (value: Answer) => void, reject });
      try {
        worker.postMessage(request);
      } catch (error) {
        this.waiting.delete(request.id);
        reject(error);
      }
    });
  }

  compute(terrainUrl: string, observer: { lat: number; lon: number }, pois: Peak[]): Promise<HorizonResult> {
    return this.send({ type: 'compute', id: this.nextId++, terrainUrl, observer, pois });
  }

  /** Visibility of points from the last computed location; with `section`, the terrain section to the first one. */
  inspect(targets: InspectTarget[], section = false): Promise<Inspection> {
    return this.send({ type: 'inspect', id: this.nextId++, targets, section });
  }

  /** Summit at a direction tapped in the camera image, from the location of the last horizon. */
  locateTap(azimuth: number, elevation: number): Promise<Located> {
    return this.send({ type: 'locate', id: this.nextId++, tap: { azimuth, elevation } });
  }

  /** A known position (where the user stands, a spot on the map) with its terrain height and relief. */
  locatePosition(lat: number, lon: number, snap = 0): Promise<Located> {
    return this.send({ type: 'locate', id: this.nextId++, position: { lat, lon, snap } });
  }

  /** Shaded relief map around a point (terrain of the last horizon). */
  relief(request: ReliefRequest): Promise<Relief> {
    return this.send({ type: 'relief', id: this.nextId++, ...request });
  }

  /** A path on the ground (the tour) seen from a point near the last horizon (where you stand now). */
  pathSight(observer: { lat: number; lon: number }, lat: Float64Array, lon: Float64Array): Promise<PathSightResult> {
    return this.send({ type: 'path', id: this.nextId++, observer, lat, lon });
  }

  /** Shaded relief of any area; the worker loads the terrain it needs (the map on the computer). */
  area(terrainUrl: string, request: ReliefRequest): Promise<Relief> {
    return this.send({ type: 'area', id: this.nextId++, terrainUrl, ...request });
  }

  /** Terrain heights under the points (NaN where the pack has none). */
  heights(terrainUrl: string, lat: Float64Array, lon: Float64Array): Promise<Heights> {
    return this.send({ type: 'heights', id: this.nextId++, terrainUrl, lat, lon });
  }

  /** The landscape of the tour flight around a centre: height grid and mesh (the worker loads the terrain). */
  landscape(terrainUrl: string, center: { lat: number; lon: number }, layout: GridLayout): Promise<Landscape> {
    return this.send({ type: 'grid', id: this.nextId++, terrainUrl, center, layout });
  }

  /** Ends the worker; requests still waiting fail, so nobody waits for an answer that never comes. */
  terminate(): void {
    this.closed = true;
    this.resetWorker(new Error('Die Berechnung wurde beendet.'));
  }

  private resetWorker(error: Error): void {
    this.worker?.terminate();
    this.worker = null;
    for (const handlers of this.waiting.values()) handlers.reject(error);
    this.waiting.clear();
  }
}
