import { haversineDistance } from '../geo/distance';
import type { LocationReading } from '../sensors/location';
import type { TrackPoint } from './gpx';

export const RIDE_DRAFT_KEY = 'bergfuchs.fahrt.entwurf.v1';
export const RIDE_ACCURACY = 60;
export const MAX_START_FIX_AGE = 2_000;
const MAX_POINTS = 15_000;

export function usableRideFix(fix: LocationReading | null): fix is LocationReading {
  return fix !== null && Number.isFinite(fix.accuracy) && fix.accuracy >= 0 && fix.accuracy <= RIDE_ACCURACY
    && Number.isFinite(fix.timestamp) && Number.isFinite(fix.lat) && Number.isFinite(fix.lon)
    && Math.abs(fix.lat) <= 90 && Math.abs(fix.lon) <= 180;
}

export interface RidePoint extends TrackPoint {
  time: number;
  segment: number;
}

export interface RideDraft {
  id: string;
  guide: string | null;
  started: number;
  points: RidePoint[];
}

function readDraft(storage: Storage | null): RideDraft | null {
  try {
    const draft: RideDraft | null = JSON.parse(storage?.getItem(RIDE_DRAFT_KEY) ?? 'null');
    if (!draft?.id?.startsWith('tour:fahrt-') || !Number.isFinite(draft.started) || !Array.isArray(draft.points)) return null;
    for (let i = 1; i < draft.points.length; i += 1) {
      if (draft.points[i].segment !== draft.points[i - 1].segment) draft.points[i].breakBefore = true;
    }
    return draft;
  } catch {
    return null;
  }
}

/** Record only while the map is open. The draft stays recoverable after a reload or a lost signal. */
export class RideRecorder {
  draft: RideDraft | null;
  recording = false;
  storageFailed = false;
  distance = 0;
  private segment = 0;
  private resumedAt = 0;
  private lastWrite = 0;

  constructor(private readonly storage: Storage | null) {
    this.draft = readDraft(storage);
    if (this.draft) this.restoreDistance();
  }

  private restoreDistance(): void {
    this.distance = 0;
    this.segment = 0;
    let previous: RidePoint | undefined;
    for (const point of this.draft?.points ?? []) {
      if (previous?.segment === point.segment) this.distance += haversineDistance(previous, point);
      this.segment = point.segment;
      previous = point;
    }
  }

  resume(guide: string | null, now = Date.now()): void {
    if (this.recording || this.full) return;
    if (!this.draft) this.draft = { id: `tour:fahrt-${crypto.randomUUID()}`, guide, started: now, points: [] };
    if (this.draft.points.length) this.segment = this.draft.points.at(-1)!.segment + 1;
    this.resumedAt = now;
    this.recording = true;
    this.flush();
  }

  get full(): boolean {
    return (this.draft?.points.length ?? 0) >= MAX_POINTS;
  }

  get canSave(): boolean {
    return (this.draft?.points.length ?? 0) >= 2 && this.distance >= 6;
  }

  push(fix: LocationReading): boolean {
    const draft = this.draft;
    if (!this.recording || !draft || !usableRideFix(fix) || fix.timestamp < this.resumedAt - MAX_START_FIX_AGE) return false;
    const previous = draft.points.at(-1);
    const meters = previous ? haversineDistance(previous, fix) : 0;
    if (previous) {
      const elapsed = fix.timestamp - previous.time;
      // Sensor-confirmed motion can be recorded sooner. Position-only fixes need more separation.
      const moving = typeof fix.speed === 'number' && Number.isFinite(fix.speed) && fix.speed >= 0.6;
      const minTravel = Math.max(moving ? 3 : 6, fix.accuracy * 0.4);
      if (elapsed < (moving ? 1_000 : 2_500) || (previous.segment === this.segment && meters < minTravel)) return false;
      if (previous.segment === this.segment) {
        if (elapsed > 45_000 && meters > 60) this.segment += 1;
        else if (meters / (elapsed / 1_000) > 45) return false;
        else this.distance += meters;
      }
    }
    const altitude = fix.altitude;
    const point: RidePoint = { lat: fix.lat, lon: fix.lon, ele: altitude != null && Number.isFinite(altitude) ? altitude : null, time: fix.timestamp, segment: this.segment };
    if (previous && previous.segment !== point.segment) point.breakBefore = true;
    draft.points.push(point);
    if (this.full) this.pause();
    else if (!previous || fix.timestamp - this.lastWrite >= 8_000) {
      this.lastWrite = fix.timestamp;
      this.flush();
    }
    return true;
  }

  pause(): void {
    if (!this.recording) return;
    this.recording = false;
    this.flush();
  }

  flush(): void {
    if (!this.draft) return;
    try {
      if (!this.storage) throw new Error();
      this.storage.setItem(RIDE_DRAFT_KEY, JSON.stringify(this.draft));
      this.storageFailed = false;
    } catch {
      this.storageFailed = true;
    }
  }

  /** A second tab takes over the stored draft. Nothing is written back by this tab. */
  restore(): void {
    this.recording = false;
    this.draft = readDraft(this.storage);
    this.storageFailed = false;
    this.lastWrite = 0;
    this.restoreDistance();
  }

  clear(): void {
    try {
      this.storage?.removeItem(RIDE_DRAFT_KEY);
    } catch { /* The same ride id is reused if it has to be saved again. */ }
    this.recording = false;
    this.draft = null;
    this.distance = 0;
    this.segment = 0;
    this.lastWrite = 0;
    this.storageFailed = false;
  }
}
