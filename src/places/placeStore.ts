import { PoiStore, type PoiIndex } from '../peaks/loadPeaks';
import type { Place } from '../types';

/** Index of the place names of an area (public/data/places/<name>/index.json). */
export interface PlaceIndex extends PoiIndex {
  /** File with every city and town, relative to the base URL; the tiles hold the smaller places. */
  major: string;
}

/**
 * Place names for the map: all cities and towns from one small file, villages, districts and
 * hamlets tile by tile (they are only named when zoomed in). Both come from the app's own origin.
 */
export class PlaceStore {
  readonly tiles: PoiStore<Place>;
  private majorJob: Promise<Place[]> | null = null;

  constructor(private readonly baseUrl: string, readonly index: PlaceIndex) {
    this.tiles = new PoiStore<Place>(baseUrl, index, 'Ortsnamen');
  }

  get majorUrl(): string {
    return `${this.baseUrl}${this.index.major}`;
  }

  /** Cities and towns of the whole area, loaded once (tried again after an error). */
  major(): Promise<Place[]> {
    if (!this.majorJob) {
      const job = fetch(this.majorUrl).then(async (response) => {
        if (!response.ok) throw new Error(`Ortsnamen konnten nicht geladen werden (${response.status}).`);
        return (await response.json()) as Place[];
      });
      job.catch(() => {
        if (this.majorJob === job) this.majorJob = null;
      });
      this.majorJob = job;
    }
    return this.majorJob;
  }

  /** Villages, districts and hamlets within the radius. */
  minorAround(lat: number, lon: number, radius: number): Promise<Place[]> {
    return this.tiles.around(lat, lon, radius);
  }
}
