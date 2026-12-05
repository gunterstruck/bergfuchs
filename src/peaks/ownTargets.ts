import { haversineDistance } from '../geo/distance';
import type { Peak } from '../types';

/** A point the user added in the app. Stored in this browser only, never sent anywhere. */
export interface OwnTarget {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Height of the point (m), from the terrain model. */
  ele: number;
  /** Height above the lowest terrain within 2 km (m). */
  relief: number;
  /** ISO date of creation. */
  created: string;
}

export const OWN_TARGETS_KEY = 'bergfuchs.eigeneZiele.v1';
export const MAX_NAME_LENGTH = 60;

/** Name as stored: single spaces, no control characters, at most MAX_NAME_LENGTH characters. */
export function cleanName(name: string): string {
  return name.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH).trim();
}

/** Summits with a relief of 250 m and more are "Gipfel", everything else "Hügel" (as in the build). */
export function ownTargetToPeak(target: OwnTarget): Peak {
  return {
    id: target.id,
    name: target.name,
    lat: target.lat,
    lon: target.lon,
    ele: target.ele,
    relief: target.relief,
    kind: target.relief >= 250 ? 'peak' : 'hill',
    source: 'own',
    eleSource: 'dem',
    created: target.created,
  };
}

function isOwnTarget(value: unknown): value is OwnTarget {
  if (!value || typeof value !== 'object') return false;
  const t = value as Record<string, unknown>;
  return typeof t.id === 'string' && t.id.startsWith('own:') && typeof t.name === 'string' && cleanName(t.name).length > 0
    && [t.lat, t.lon, t.ele, t.relief].every((n) => typeof n === 'number' && Number.isFinite(n))
    && Math.abs(t.lat as number) <= 90 && Math.abs(t.lon as number) <= 180 && typeof t.created === 'string';
}

/** Same form as a freshly added target: clean name, coordinates to 1e-6°, whole metres. */
function normalized(target: OwnTarget): OwnTarget {
  return {
    id: target.id,
    name: cleanName(target.name),
    lat: Math.round(target.lat * 1e6) / 1e6,
    lon: Math.round(target.lon * 1e6) / 1e6,
    ele: Math.round(target.ele),
    relief: Math.round(target.relief),
    created: target.created,
  };
}

/** Marks an exported file, so that a wrong file is recognised. */
export const OWN_EXPORT_FORMAT = 'bergfuchs-eigene-ziele';

/** The content of an export file: a small JSON that any device can import again. */
export function serializeOwnTargets(targets: OwnTarget[], now = new Date()): string {
  return JSON.stringify({ format: OWN_EXPORT_FORMAT, version: 1, exported: now.toISOString(), targets: targets.map(normalized) }, null, 1);
}

/** Targets from an export file (or a bare list of targets). Throws with a message for the user. */
export function parseOwnTargets(text: string): OwnTarget[] {
  const wrong = 'Das ist keine BergFuchs-Datei mit eigenen Zielen.';
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(wrong);
  }
  const record = data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : null;
  const list = Array.isArray(data) ? data : record?.format === OWN_EXPORT_FORMAT ? record.targets : null;
  if (!Array.isArray(list)) throw new Error(wrong);
  const targets = list.filter(isOwnTarget).map(normalized);
  if (list.length > 0 && targets.length === 0) throw new Error('In der Datei steht kein lesbares Ziel.');
  return targets;
}

/** Two entries for the same place: the same name (ignoring case) within this distance (m). */
const SAME_PLACE = 50;

/** A new id for an own target (also for one received from another device). */
export function newOwnTargetId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return `own:${Date.now().toString(36)}${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/** The user's own targets in localStorage. Works without storage too (then only for the session). */
export class OwnTargetStore {
  private targets: OwnTarget[];

  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null = OwnTargetStore.defaultStorage()) {
    this.targets = this.read();
  }

  private static defaultStorage(): Storage | null {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null;
    }
  }

  private read(): OwnTarget[] {
    try {
      const parsed: unknown = JSON.parse(this.storage?.getItem(OWN_TARGETS_KEY) ?? '[]');
      return Array.isArray(parsed) ? parsed.filter(isOwnTarget).map((t) => ({ ...t, name: cleanName(t.name) })) : [];
    } catch {
      return [];
    }
  }

  /** False if the browser refused to store (private mode, storage full). */
  private write(): boolean {
    try {
      this.storage?.setItem(OWN_TARGETS_KEY, JSON.stringify(this.targets));
      return this.storage !== null;
    } catch {
      return false;
    }
  }

  list(): OwnTarget[] {
    return [...this.targets];
  }

  get(id: string): OwnTarget | undefined {
    return this.targets.find((target) => target.id === id);
  }

  add(input: Omit<OwnTarget, 'id' | 'created' | 'name'> & { name: string }, now = new Date()): { target: OwnTarget; stored: boolean } {
    const name = cleanName(input.name);
    if (!name) throw new Error('Bitte gib dem Ziel einen Namen.');
    const target: OwnTarget = {
      id: newOwnTargetId(),
      name,
      lat: Math.round(input.lat * 1e6) / 1e6,
      lon: Math.round(input.lon * 1e6) / 1e6,
      ele: Math.round(input.ele),
      relief: Math.round(input.relief),
      created: now.toISOString(),
    };
    this.targets.push(target);
    return { target, stored: this.write() };
  }

  rename(id: string, name: string): OwnTarget | null {
    const clean = cleanName(name);
    const target = this.get(id);
    if (!target || !clean) return null;
    target.name = clean;
    this.write();
    return { ...target };
  }

  /**
   * Adds targets from another device. Skips the ones already here: the same id (imported before,
   * or exported from here), or the same name at nearly the same place.
   */
  merge(incoming: OwnTarget[]): { added: OwnTarget[]; skipped: number; stored: boolean } {
    const added: OwnTarget[] = [];
    let skipped = 0;
    for (const candidate of incoming) {
      const target = normalized(candidate);
      const key = target.name.toLocaleLowerCase('de');
      const known = this.targets.some((other) => other.id === target.id
        || (other.name.toLocaleLowerCase('de') === key && haversineDistance(other, target) <= SAME_PLACE));
      if (known || !target.name) {
        skipped += 1;
        continue;
      }
      this.targets.push(target);
      added.push({ ...target });
    }
    return { added, skipped, stored: added.length ? this.write() : true };
  }

  remove(id: string): boolean {
    const before = this.targets.length;
    this.targets = this.targets.filter((target) => target.id !== id);
    if (this.targets.length === before) return false;
    this.write();
    return true;
  }
}
