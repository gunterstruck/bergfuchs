/**
 * Saving data for use without network: every terrain, label and place-name file that the horizon,
 * the labels and the map need around one spot ("Umgebung offline speichern") or along a whole tour.
 * The files come from the app's own origin; the service worker keeps them (CacheFirst for terrain).
 */
import { poiIndexUrl, poiTilesAround } from '../peaks/loadPeaks';
import type { RegionInfo } from '../terrain/regions';
import { levelHasTile, levelRadii, tileBounds, tileNumericKey, type TerrainManifest } from '../terrain/tileSource';

/** Far view saved around each spot (m), as far as the horizon reaches. */
export const OFFLINE_VIEW = 150_000;
/** A shorter far view for long tours, so they still fit. */
export const OFFLINE_VIEW_SHORT = 60_000;
/** Labels and place names around each spot (m), as in the live view and on the map. */
export const OFFLINE_LABELS = 100_000;
export const OFFLINE_PLACES = 30_000;
/** Most terrain files in one save: the service worker keeps 2 500 in its cache. */
export const MAX_OFFLINE_TERRAIN = 2_000;
/** Spots along a tour are this far apart (m); each tile radius gets the same margin. */
export const TOUR_SPOT_SPACING = 1_000;

export interface Spot {
  lat: number;
  lon: number;
}

/** Spots along a line at most `spacing` apart, both ends included. */
export function spotsAlong(length: number, at: (along: number) => Spot, spacing = TOUR_SPOT_SPACING): Spot[] {
  const count = Math.max(1, Math.ceil(length / spacing));
  return Array.from({ length: count + 1 }, (_, i) => {
    const point = at((length * i) / count);
    return { lat: point.lat, lon: point.lon };
  });
}

/** Paths (z/x/y.dem) of the terrain tiles that horizons at all spots use, each level as far as the sampler uses it. */
export function terrainPathsFor(manifest: TerrainManifest, spots: Spot[], view: number, margin = 0): string[] {
  const levels = [...manifest.levels].sort((a, b) => b.z - a.z);
  const seen = new Set<number>();
  const paths: string[] = [];
  for (const spot of spots) {
    const radii = levelRadii(levels, spot.lat, view, manifest.tileSize);
    levels.forEach((level, i) => {
      const { x0, x1, y0, y1 } = tileBounds(level, level.z, spot.lat, spot.lon, radii[i] + margin);
      for (let x = x0; x <= x1; x += 1) {
        for (let y = y0; y <= y1; y += 1) {
          const key = tileNumericKey(level.z, x, y);
          if (seen.has(key) || !levelHasTile(level, x, y)) continue;
          seen.add(key);
          paths.push(`${level.z}/${x}/${y}.dem`);
        }
      }
    });
  }
  return paths;
}

function uniqueTiles(lists: { x: number; y: number }[][]): { x: number; y: number }[] {
  const seen = new Map<string, { x: number; y: number }>();
  for (const list of lists) for (const tile of list) seen.set(`${tile.x}/${tile.y}`, tile);
  return [...seen.values()];
}

export interface OfflinePlan {
  urls: string[];
  terrain: number;
  /** The far view that fits (m); shorter than OFFLINE_VIEW for long tours. */
  view: number;
}

/**
 * Every file for the spots: terrain manifest and tiles, label index and tiles, place names.
 * Null if the terrain alone would not fit into the cache even with the shorter far view.
 */
export function offlinePlan(region: RegionInfo, spots: Spot[], margin = 0, limit = MAX_OFFLINE_TERRAIN): OfflinePlan | null {
  for (const view of [OFFLINE_VIEW, OFFLINE_VIEW_SHORT]) {
    const terrain = terrainPathsFor(region.manifest, spots, view, margin);
    if (terrain.length > limit) continue;
    const labels = uniqueTiles(spots.map((spot) => poiTilesAround(region.poiStore.index, spot.lat, spot.lon, OFFLINE_LABELS + margin)));
    const store = region.placeStore;
    const places = store ? uniqueTiles(spots.map((spot) => poiTilesAround(store.index, spot.lat, spot.lon, OFFLINE_PLACES + margin))) : [];
    const urls = [
      `${region.terrain}manifest.json`,
      poiIndexUrl(region.pois),
      ...terrain.map((path) => `${region.terrain}${path}`),
      ...labels.map(({ x, y }) => region.poiStore.tileUrl(x, y)),
      // Place names: all cities and towns, and the villages as far as the map names them.
      ...(store && region.places ? [`${region.places}index.json`, store.majorUrl, ...places.map(({ x, y }) => store.tiles.tileUrl(x, y))] : []),
    ];
    return { urls, terrain: terrain.length, view };
  }
  return null;
}

export interface OfflineResult {
  files: number;
  failed: number;
  bytes: number;
}

/** Fetches the files a few at a time (the service worker keeps them) and reports progress. */
export async function fetchForOffline(urls: string[], onProgress: (done: number, total: number) => void, fetcher: typeof fetch = fetch, parallel = 6): Promise<OfflineResult> {
  const queue = [...urls];
  const result: OfflineResult = { files: urls.length, failed: 0, bytes: 0 };
  let done = 0;
  const worker = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      try {
        const response = await fetcher(url);
        if (response.ok) {
          // Read first, then add: `bytes += await …` would add to a stale value while others finish.
          const size = (await response.arrayBuffer()).byteLength;
          result.bytes += size;
        } else result.failed += 1;
      } catch {
        result.failed += 1;
      }
      done += 1;
      onProgress(done, urls.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, Math.max(1, urls.length)) }, worker));
  return result;
}

/** How many of the files the browser already keeps (any cache of this app). */
export async function countCached(urls: string[]): Promise<number> {
  if (typeof caches === 'undefined') return 0;
  return urls.length - (await uncached(urls)).length;
}

async function uncached(urls: string[]): Promise<string[]> {
  const missing: string[] = [];
  for (let i = 0; i < urls.length; i += 16) {
    const batch = urls.slice(i, i + 16);
    const stored = await Promise.all(batch.map((url) => caches.match(url)));
    missing.push(...batch.filter((_, j) => !stored[j]?.ok));
  }
  return missing;
}

/** Downloads are offline-ready only after the app's Service Worker has stored the files. */
export async function saveForOffline(urls: string[], onProgress: (done: number, total: number) => void): Promise<OfflineResult> {
  if (!offlineStorageActive()) {
    throw new Error('Offline-Speichern ist hier gerade nicht verfügbar. Lade BergFuchs neu und versuche es erneut.');
  }
  const result = await fetchForOffline(urls, onProgress);
  let missing = await uncached(urls);
  if (missing.length && !result.failed) {
    // Workbox can finish the last cache writes just after the response bodies arrive.
    await new Promise<void>((resolve) => setTimeout(resolve, 300));
    missing = await uncached(missing);
  }
  return { ...result, failed: missing.length };
}

export function offlineStorageActive(): boolean {
  return Boolean(navigator.serviceWorker?.controller && typeof caches !== 'undefined');
}

/** Asks the browser not to clear the saved data when space runs short (best effort, no prompt on most browsers). */
export async function keepStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
