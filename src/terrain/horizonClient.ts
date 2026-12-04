import type { Peak } from '../types';
import type { HorizonRequest, HorizonResponse } from './horizon.worker';

export type HorizonResult = Extract<HorizonResponse, { type: 'result' }>;
export type Inspection = Extract<HorizonResponse, { type: 'inspection' }>;
export type InspectTarget = Extract<HorizonRequest, { type: 'inspect' }>['targets'][number];

/** Runs horizon computations in a Web Worker. */
export class HorizonClient {
  private readonly worker = new Worker(new URL('./horizon.worker.ts', import.meta.url), { type: 'module' });
  private nextId = 1;
  private readonly waiting = new Map<number, { resolve: (value: HorizonResult | Inspection) => void; reject: (error: Error) => void }>();

  constructor() {
    this.worker.onmessage = (event: MessageEvent<HorizonResponse>) => {
      const data = event.data;
      const handlers = this.waiting.get(data.id);
      if (!handlers) return;
      this.waiting.delete(data.id);
      if (data.type === 'error') handlers.reject(new Error(data.message));
      else handlers.resolve(data);
    };
  }

  private send<T extends HorizonResult | Inspection>(request: HorizonRequest): Promise<T> {
    return new Promise((resolve, reject) => {
      this.waiting.set(request.id, { resolve: resolve as (value: HorizonResult | Inspection) => void, reject });
      this.worker.postMessage(request);
    });
  }

  compute(terrainUrl: string, observer: { lat: number; lon: number }, pois: Peak[]): Promise<HorizonResult> {
    return this.send({ type: 'compute', id: this.nextId++, terrainUrl, observer, pois });
  }

  /** Visibility of points from the last computed location; with `section`, the terrain section to the first one. */
  inspect(targets: InspectTarget[], section = false): Promise<Inspection> {
    return this.send({ type: 'inspect', id: this.nextId++, targets, section });
  }

  terminate(): void {
    this.worker.terminate();
  }
}
