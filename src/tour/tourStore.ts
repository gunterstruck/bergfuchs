import type { ParsedGpx } from './gpx';
import { prepareTour, type Tour, type TourPoint } from './tour';
import { decodeProfile, encodeProfile } from './timeProfile';

/** Tours live in this browser only (localStorage), like the own targets. */
export const TOURS_KEY = 'bergfuchs.touren.v1';
export const ACTIVE_TOUR_KEY = 'bergfuchs.tour.aktiv.v1';
export const MAX_TOURS = 30;
export const MAX_TOUR_NAME = 80;

/**
 * Compact stored form: coordinates in 1e-5° (about a metre) and heights in decimetres, each as the
 * difference to the previous point. A day tour takes some 30–80 kB.
 */
interface StoredTour {
  id: string;
  name: string;
  created: string;
  /** Heights included. */
  h: boolean;
  d: number[];
  /** Point indices where a new section begins. */
  b?: number[];
  /**
   * When the tour passed where (encodeProfile), only for recorded tours; tours stored before 0.30 have
   * none. Stays in this browser like the tour itself.
   */
  t?: number[];
}

export function cleanTourName(name: string): string {
  return name.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TOUR_NAME).trim();
}

export function encodeTour(tour: Tour): StoredTour {
  const heights = tour.points.every((point) => point.ele !== null);
  const d: number[] = [];
  let lat = 0;
  let lon = 0;
  let ele = 0;
  for (const point of tour.points) {
    const qLat = Math.round(point.lat * 1e5);
    const qLon = Math.round(point.lon * 1e5);
    d.push(qLat - lat, qLon - lon);
    lat = qLat;
    lon = qLon;
    if (heights) {
      const qEle = Math.round(point.ele! * 10);
      d.push(qEle - ele);
      ele = qEle;
    }
  }
  const entry: StoredTour = { id: tour.id, name: tour.name, created: tour.created, h: heights, d };
  const breaks = tour.points.flatMap((point, i) => i > 0 && point.breakBefore ? [i] : []);
  if (breaks.length) entry.b = breaks;
  if (tour.times) entry.t = encodeProfile(tour.times);
  return entry;
}

export function decodeTour(stored: StoredTour): Tour {
  const step = stored.h ? 3 : 2;
  const points: TourPoint[] = [];
  const breaks = new Set(Array.isArray(stored.b) ? stored.b : []);
  let lat = 0;
  let lon = 0;
  let ele = 0;
  for (let i = 0; i + step <= stored.d.length; i += step) {
    lat += stored.d[i];
    lon += stored.d[i + 1];
    if (stored.h) ele += stored.d[i + 2];
    const point: TourPoint = { lat: lat / 1e5, lon: lon / 1e5, ele: stored.h ? ele / 10 : null };
    if (points.length && breaks.has(points.length)) point.breakBefore = true;
    points.push(point);
  }
  const tour: Tour = { id: stored.id, name: stored.name, created: stored.created, points };
  // Times that do not read (damaged, or from a later version) leave the tour without times, not lost.
  const times = stored.t === undefined ? null : decodeProfile(stored.t);
  if (times) tour.times = times;
  return tour;
}

function isStoredTour(value: unknown): value is StoredTour {
  if (!value || typeof value !== 'object') return false;
  const t = value as Record<string, unknown>;
  return typeof t.id === 'string' && t.id.startsWith('tour:') && typeof t.name === 'string' && typeof t.created === 'string'
    && typeof t.h === 'boolean' && Array.isArray(t.d) && t.d.length >= 4 && t.d.every((n) => Number.isInteger(n));
}

function randomId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return `tour:${Date.now().toString(36)}${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/** A name for a tour without one: from the file name, else the date. */
export function tourName(parsed: ParsedGpx, fileName = '', now = new Date()): string {
  const fromFile = fileName.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[_]+/g, ' ');
  return cleanTourName(parsed.name ?? '') || cleanTourName(fromFile)
    || `Tour vom ${now.toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric', year: 'numeric' })}`;
}

export interface TourSummary {
  id: string;
  name: string;
  created: string;
}

type TourStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Storage that lives only in memory: what a film puts in is gone when it ends. */
function memoryStorage(): TourStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: (key) => { values.delete(key); },
  };
}

/** The imported tours in localStorage, newest first, and which one is shown. */
export class TourStore {
  private stored: StoredTour[] = [];
  private activeId: string | null;
  private snapshot: string | null | undefined;
  private cache = new Map<string, Tour>();
  private sessionChanges = new Map<string, StoredTour | null>();
  private storage: TourStorage | null;
  /** While a film has borrowed the store: everything as it was before, to give back. */
  private lent: { storage: TourStorage | null; stored: StoredTour[]; activeId: string | null; snapshot: string | null | undefined; sessionChanges: Map<string, StoredTour | null> } | null = null;

  constructor(storage: TourStorage | null = TourStore.defaultStorage()) {
    this.storage = storage;
    this.refresh();
    let active: string | null = null;
    try { active = this.storage?.getItem(ACTIVE_TOUR_KEY) ?? null; } catch { /* No persisted selection. */ }
    this.activeId = active && this.stored.some((tour) => tour.id === active) ? active : null;
  }

  private static defaultStorage(): Storage | null {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null;
    }
  }

  /**
   * A film borrows the store: until giveBack() it starts empty and keeps what is added in memory. The
   * tours on this device are neither shown nor changed, not even by MAX_TOURS making room.
   */
  borrow(): void {
    if (this.lent) return;
    this.lent = { storage: this.storage, stored: this.stored, activeId: this.activeId, snapshot: this.snapshot, sessionChanges: this.sessionChanges };
    this.storage = memoryStorage();
    this.stored = [];
    this.activeId = null;
    this.snapshot = undefined;
    this.sessionChanges = new Map();
    this.cache.clear();
  }

  /** Ends borrow(): the film's tours are gone, the device's tours and choice are back as they were. */
  giveBack(): void {
    const lent = this.lent;
    if (!lent) return;
    this.lent = null;
    this.storage = lent.storage;
    this.stored = lent.stored;
    this.activeId = lent.activeId;
    this.snapshot = lent.snapshot;
    this.sessionChanges = lent.sessionChanges;
    this.cache.clear();
    this.refresh();
    if (this.activeId && !this.stored.some((tour) => tour.id === this.activeId)) this.activeId = null;
  }

  get borrowed(): boolean {
    return this.lent !== null;
  }

  /** Serialize read-modify-write operations across tabs of this app. */
  async edit<T>(run: () => T): Promise<T> {
    let started = false;
    try {
      const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
      if (locks) return await locks.request(TOURS_KEY, () => {
        started = true;
        return run();
      });
    } catch (error) {
      if (started) throw error;
      // Some browser contexts deny Web Locks. Mutations still refresh from storage before writing.
    }
    return run();
  }

  private refresh(): void {
    try {
      const snapshot = this.storage?.getItem(TOURS_KEY) ?? null;
      if (snapshot === this.snapshot) return;
      const parsed: unknown = JSON.parse(snapshot ?? '[]');
      const persisted = Array.isArray(parsed) ? parsed.filter(isStoredTour) : [];
      const local = this.stored.filter((entry) => this.sessionChanges.get(entry.id) === entry);
      this.stored = [...local, ...persisted.filter((entry) => !this.sessionChanges.has(entry.id))];
      this.snapshot = snapshot;
      this.cache.clear();
    } catch {
      // Keep session data if storage is unavailable or unreadable.
    }
  }

  /** False if the browser refused to store (private mode, storage full). */
  private write(tours: StoredTour[]): boolean {
    try {
      if (!this.storage) return false;
      const snapshot = JSON.stringify(tours);
      this.storage.setItem(TOURS_KEY, snapshot);
      this.snapshot = snapshot;
      this.sessionChanges.clear();
      return true;
    } catch {
      return false;
    }
  }

  private writeActive(): void {
    try {
      if (this.activeId) this.storage?.setItem(ACTIVE_TOUR_KEY, this.activeId);
      else this.storage?.removeItem(ACTIVE_TOUR_KEY);
    } catch {
      /* the choice then holds for this session only */
    }
  }

  list(): TourSummary[] {
    this.refresh();
    return this.stored.map(({ id, name, created }) => ({ id, name, created }));
  }

  get(id: string): Tour | null {
    const cached = this.cache.get(id);
    if (cached) return cached;
    const stored = this.stored.find((tour) => tour.id === id);
    if (!stored) return null;
    const tour = decodeTour(stored);
    this.cache.set(id, tour);
    return tour;
  }

  active(): Tour | null {
    return this.activeId ? this.get(this.activeId) : null;
  }

  setActive(id: string | null): void {
    this.refresh();
    this.activeId = id && this.stored.some((tour) => tour.id === id) ? id : null;
    this.writeActive();
  }

  /**
   * Adds a tour from a GPX file and makes it the active one. If the browser cannot store it, the tour
   * still holds for this session (`stored` false). Beyond MAX_TOURS the oldest tours make room.
   */
  add(parsed: ParsedGpx, fileName = '', now = new Date(), recordingId?: string): { tour: Tour; stored: boolean; dropped: number } {
    // Imported files can carry near-identical, meaningless times. A recorded ride has a real clock.
    const prepared = prepareTour(parsed.points, undefined, recordingId ? 2 : undefined);
    const id = recordingId ?? randomId();
    const tour: Tour = { id, name: tourName(parsed, fileName, now), created: now.toISOString(), points: prepared.points };
    if (prepared.times) tour.times = prepared.times;
    const entry = encodeTour(tour);
    this.refresh();
    const others = this.stored.filter((saved) => saved.id !== id);
    let next = [entry, ...others];
    let dropped = 0;
    while (next.length > MAX_TOURS) {
      next = next.slice(0, -1);
      dropped += 1;
    }
    let stored = this.write(next);
    // Storage full: make room with the oldest tours, but never drop more than three for a new one.
    while (!stored && next.length > 1 && dropped < 3) {
      next = next.slice(0, -1);
      dropped += 1;
      stored = this.write(next);
    }
    if (!stored) {
      next = [entry, ...others];
      dropped = 0;
      this.sessionChanges.set(id, entry);
    }
    this.stored = next;
    for (const id of this.cache.keys()) {
      if (!next.some((entry) => entry.id === id)) this.cache.delete(id);
    }
    this.cache.set(tour.id, tour);
    this.activeId = tour.id;
    this.writeActive();
    return { tour, stored, dropped };
  }

  rename(id: string, name: string): boolean {
    this.refresh();
    const clean = cleanTourName(name);
    const entry = this.stored.find((tour) => tour.id === id);
    if (!entry || !clean) return false;
    entry.name = clean;
    const cached = this.cache.get(id);
    if (cached) cached.name = clean;
    const stored = this.write(this.stored);
    if (!stored) this.sessionChanges.set(id, entry);
    return stored;
  }

  remove(id: string): boolean {
    this.refresh();
    const before = this.stored.length;
    this.stored = this.stored.filter((tour) => tour.id !== id);
    this.cache.delete(id);
    if (this.stored.length === before) return false;
    if (this.activeId === id) {
      this.activeId = null;
      this.writeActive();
    }
    if (!this.write(this.stored)) this.sessionChanges.set(id, null);
    return true;
  }
}
