/**
 * Automatischer lokaler Arbeitsstand pro Tour (IndexedDB): speichert die Karten-Landschaft der
 * Startseiten-Karte, erzeugte Kurzfilme sowie die Tassen-Konfiguration aus dem Tassen-Studio, damit
 * Ergebnisse auf der Startseite sofort sichtbar bleiben und beim Zurückspringen nichts verloren geht.
 * Schreibzugriffe pro Tour werden serialisiert und im Speicher gecacht.
 */
import type { MugDesign } from '../mug/mugArt';

export interface SavedMugDraft {
  design: MugDesign;
  photo?: { blob: Blob; name: string } | null;
  /** Gerendertes 2D-Druckbild (inkl. gewählter Landschaft) für die 3D-Tasse auf der Startseite. */
  print?: Blob | null;
}

export interface SavedFilmDraft {
  blob: Blob;
  name: string;
  durationSeconds: number;
  poster?: Blob | null;
  /** Landscape (16:9) instead of portrait. */
  wide?: boolean;
}

export interface TourDraft {
  id: string;
  updated: number;
  routeLandscape?: Blob | null;
  film?: SavedFilmDraft | null;
  mug?: SavedMugDraft | null;
}

export type TourDraftPatch = Partial<Omit<TourDraft, 'id' | 'updated'>>;

const DB_NAME = 'bergfuchs-drafts';
const STORE_NAME = 'drafts';

/** Sitzungs-Cache pro Tour, falls IndexedDB langsam/gesperrt ist oder Updates parallel laufen. */
const memoryDrafts = new Map<string, TourDraft>();
const writeQueues = new Map<string, Promise<unknown>>();

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function runTx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      const request = run(tx.objectStore(STORE_NAME));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(request.error ?? tx.error ?? new Error('Speichern abgebrochen.'));
    });
  } finally {
    db.close();
  }
}

export function emptyDraft(id: string): TourDraft {
  return { id, updated: Date.now() };
}

export async function getTourDraft(id: string): Promise<TourDraft | null> {
  const cached = memoryDrafts.get(id);
  if (typeof indexedDB === 'undefined') return cached ?? null;
  try {
    const stored = await runTx<TourDraft | undefined>('readonly', (store) => store.get(id));
    if (stored) {
      if (!cached || stored.updated >= cached.updated) {
        memoryDrafts.set(id, stored);
        return stored;
      }
    }
    return cached ?? null;
  } catch {
    return cached ?? null;
  }
}

export function updateTourDraft(id: string, patch: TourDraftPatch): Promise<TourDraft> {
  const previous = writeQueues.get(id) ?? Promise.resolve();
  const task = previous.catch(() => undefined).then(async () => {
    const existing = memoryDrafts.get(id) ?? (await getTourDraft(id)) ?? emptyDraft(id);
    const next: TourDraft = {
      ...existing,
      ...patch,
      id,
      updated: Date.now(),
    };
    memoryDrafts.set(id, next);
    if (typeof indexedDB !== 'undefined') {
      try {
        await runTx('readwrite', (store) => store.put(next));
      } catch {
        // Privater Modus oder Speicher voll: Zustand bleibt zumindest in dieser Sitzung im Speicher.
      }
    }
    return next;
  });
  writeQueues.set(id, task);
  return task;
}

export async function deleteTourDraft(id: string): Promise<void> {
  memoryDrafts.delete(id);
  if (typeof indexedDB === 'undefined') return;
  try {
    await runTx('readwrite', (store) => store.delete(id));
  } catch {
    // Ignorieren, wenn der lokale Speicher nicht verfügbar ist.
  }
}
