import type { FlightTour, PhotoTransition } from '../flight/flightTour';
import type { AtmosphereChoice } from '../flight/atmosphere';
import type { MemoryFilmDuration } from '../flight/director';
import type { PhotoPlace } from '../flight/photoPlace';
import type { GeoPoint } from '../flight/localFrame';

export interface VideoChoices {
  kind: 'Erinnerungsfilm' | 'Tourflug';
  seconds?: MemoryFilmDuration;
  music: boolean;
  name: boolean;
  photos: boolean;
  privacy: boolean;
  weather?: boolean;
  time?: boolean;
  date?: boolean;
  landmarks?: boolean;
  /** Drone view instead of the view from above, landscape instead of portrait (both later additions). */
  view?: 'above' | 'drone';
  format?: 'portrait' | 'landscape';
}

export interface SavedTourPhoto {
  image: Blob;
  along: number;
  takenAt?: number;
  captureLocation?: GeoPoint;
  afterTour?: PhotoPlace['afterTour'];
  privateCapture?: boolean;
  assignedByHand?: boolean;
}

export interface Memory {
  id: string;
  updated: number;
  tour: FlightTour;
  photos: SavedTourPhoto[];
  transition: PhotoTransition;
  landscape: boolean;
  detailedLandscape?: boolean;
  atmosphere?: AtmosphereChoice;
  choices?: VideoChoices;
  film?: { blob: Blob; name: string };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('bergfuchs-memories', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('memories', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('memories', mode);
      const request = run(tx.objectStore('memories'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(request.error ?? tx.error ?? new Error('Speichern abgebrochen.'));
    });
  } finally {
    db.close();
  }
}

export function listMemories(): Promise<Memory[]> {
  return transaction('readonly', (store) => store.getAll());
}

export function getMemory(id: string): Promise<Memory | undefined> {
  return transaction('readonly', (store) => store.get(id));
}

export async function saveMemory(memory: Memory): Promise<void> {
  await transaction('readwrite', (store) => store.put(memory));
}

export async function deleteMemory(id: string): Promise<void> {
  await transaction('readwrite', (store) => store.delete(id));
}
