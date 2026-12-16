import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { poiIndexUrl, PoiStore, type PoiIndex } from '../peaks/loadPeaks';
import { PlaceStore, type PlaceIndex } from '../places/placeStore';
import type { RegionInfo } from '../terrain/regions';
import { packTilesAround, type TerrainManifest } from '../terrain/tileSource';
import { TourGeometry, type TourPoint } from '../tour/tour';
import { fetchForOffline, MAX_OFFLINE_TERRAIN, OFFLINE_VIEW, OFFLINE_VIEW_SHORT, offlinePlan, spotsAlong, terrainPathsFor, TOUR_SPOT_SPACING } from './offline';

const json = <T>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T;
const manifest = json<TerrainManifest>('public/data/terrain/de/manifest.json');
const region: RegionInfo = {
  id: 'de',
  name: 'Deutschland',
  terrain: '/data/terrain/de/',
  pois: '/data/pois/de/',
  places: '/data/places/de/',
  manifest,
  poiStore: new PoiStore('/data/pois/de/', json<PoiIndex>('public/data/pois/de/index.json')),
  placeStore: new PlaceStore('/data/places/de/', json<PlaceIndex>('public/data/places/de/index.json')),
};

/** A straight tour from Garmisch towards the east, `km` long. */
function tourEast(km: number): TourGeometry {
  const points: TourPoint[] = Array.from({ length: km + 1 }, (_, i) => ({ lat: 47.49, lon: 11.1 + (i * 1_000) / (111_320 * Math.cos((47.49 * Math.PI) / 180)), ele: null }));
  return new TourGeometry(points);
}

describe('saving for use without network', () => {
  it('puts a spot at least every kilometre along a tour, both ends included', () => {
    const tour = tourEast(7);
    const spots = spotsAlong(tour.length, (along) => tour.at(along));
    expect(spots).toHaveLength(Math.ceil(tour.length / 1_000) + 1);
    expect(spots[0]).toEqual({ lat: tour.points[0].lat, lon: tour.points[0].lon });
    expect(spots[spots.length - 1].lon).toBeCloseTo(tour.points[7].lon, 9);
    for (let i = 1; i < spots.length; i += 1) expect(Math.abs(spots[i].lon - spots[i - 1].lon) * 111_320 * Math.cos((47.49 * Math.PI) / 180)).toBeLessThanOrEqual(1_000);
    expect(spotsAlong(0, () => ({ lat: 1, lon: 2 }))).toHaveLength(2);
  });

  it('saves around one spot exactly the tiles the horizon loads there', () => {
    const spot = { lat: 47.4925, lon: 11.0957 };
    const paths = terrainPathsFor(manifest, [spot], OFFLINE_VIEW);
    expect(paths.sort()).toEqual(packTilesAround(manifest, spot.lat, spot.lon, OFFLINE_VIEW).map(({ z, x, y }) => `${z}/${x}/${y}.dem`).sort());
  });

  it('covers a whole tour with one set of files, each only once', () => {
    const tour = tourEast(30);
    const spots = spotsAlong(tour.length, (along) => tour.at(along));
    const plan = offlinePlan(region, spots, TOUR_SPOT_SPACING)!;
    expect(plan.view).toBe(OFFLINE_VIEW);
    expect(new Set(plan.urls).size).toBe(plan.urls.length);
    expect(plan.urls).toContain('/data/terrain/de/manifest.json');
    expect(plan.urls).toContain('/data/places/de/index.json');
    expect(plan.urls).toContain(poiIndexUrl(region.pois));
    expect(plan.urls.some((url) => /^\/data\/pois\/de\/\d+\/\d+\/\d+\.json\?v=.+/.test(url))).toBe(true);
    // More than around the start alone, far less than one full set per kilometre.
    const start = terrainPathsFor(manifest, [spots[0]], OFFLINE_VIEW).length;
    expect(plan.terrain).toBeGreaterThan(start);
    expect(plan.terrain).toBeLessThan(start * 3);
    // Every spot along the way has every tile its horizon needs.
    const saved = new Set(plan.urls);
    for (const spot of spots.slice(0, 30)) {
      for (const tile of packTilesAround(manifest, spot.lat, spot.lon, OFFLINE_VIEW)) expect(saved.has(`/data/terrain/de/${tile.z}/${tile.x}/${tile.y}.dem`)).toBe(true);
    }
  });

  it('shortens the far view when the files would not fit, and gives up when even that is too much', () => {
    const tour = tourEast(7);
    const spots = spotsAlong(tour.length, (along) => tour.at(along));
    const full = offlinePlan(region, spots, TOUR_SPOT_SPACING)!;
    expect(full.view).toBe(OFFLINE_VIEW);
    const short = offlinePlan(region, spots, TOUR_SPOT_SPACING, full.terrain - 1)!;
    expect(short.view).toBe(OFFLINE_VIEW_SHORT);
    expect(short.terrain).toBeLessThan(full.terrain);
    expect(offlinePlan(region, spots, TOUR_SPOT_SPACING, short.terrain - 1)).toBeNull();
    // A long tour through Germany (500 km) still fits with the full far view.
    const north = new TourGeometry(Array.from({ length: 501 }, (_, i): TourPoint => ({ lat: 47.5 + i * 0.009, lon: 10, ele: null })));
    expect(offlinePlan(region, spotsAlong(north.length, (along) => north.at(along)), TOUR_SPOT_SPACING)!.terrain).toBeLessThanOrEqual(MAX_OFFLINE_TERRAIN);
  });

  it('fetches every file once, counts bytes and failures, and reports progress', async () => {
    const asked: string[] = [];
    const fetcher = (async (url: string) => {
      asked.push(url);
      if (url.endsWith('missing')) return new Response('', { status: 404 });
      if (url.endsWith('offline')) throw new TypeError('Failed to fetch');
      return new Response(new Uint8Array(1_000));
    }) as typeof fetch;
    const progress: number[] = [];
    const result = await fetchForOffline(['a', 'b', 'missing', 'offline', 'c'], (done) => progress.push(done), fetcher, 2);
    expect(result).toEqual({ files: 5, failed: 2, bytes: 3_000 });
    expect(asked.sort()).toEqual(['a', 'b', 'c', 'missing', 'offline']);
    expect(progress).toEqual([1, 2, 3, 4, 5]);
  });
});
