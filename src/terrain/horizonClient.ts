import type { Peak } from '../types';
import type { HorizonRequest, HorizonResponse } from './horizon.worker';

export type HorizonResult = Extract<HorizonResponse, { type: 'result' }>;

/** Runs horizon computations in a Web Worker; only the newest request wins. */
export class HorizonClient {
  private readonly worker = new Worker(new URL('./horizon.worker.ts', import.meta.url), { type: 'module' });
  private nextId = 1;
  private readonly waiting = new Map<number, { resolve: (value: HorizonResult) => void; reject: (error: Error) => void }>();

  constructor() {
    this.worker.onmessage = (event: MessageEvent<HorizonResponse>) => {
      const data = event.data;
      const handlers = this.waiting.get(data.id);
      if (!handlers) return;
      this.waiting.delete(data.id);
      if (data.type === 'result') handlers.resolve(data);
      else handlers.reject(new Error(data.message));
    };
  }

  compute(terrainUrl: string, observer: { lat: number; lon: number }, pois: Peak[]): Promise<HorizonResult> {
    const id = this.nextId++;
    const request: HorizonRequest = { type: 'compute', id, terrainUrl, observer, pois };
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.worker.postMessage(request);
    });
  }

  terminate(): void {
    this.worker.terminate();
  }
}
