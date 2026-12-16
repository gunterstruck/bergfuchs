import { afterEach, describe, expect, it, vi } from 'vitest';
import { poiIndexUrl } from '../peaks/loadPeaks';
import { loadRegions } from './regions';

const index = { name: 'de', tileZoom: 8, count: 1, attribution: ['Wikidata (CC0)'], tiles: [[132, 85, 1]] };
// Rüttenscheid (51.43, 7.00) lies in zoom-10 tile 531/340.
const placeIndex = { ...index, tileZoom: 10, count: 2, major: 'major.json', tiles: [[531, 340, 1]] };
const files: Record<string, unknown> = {
  '/data/terrain/de/manifest.json': { levels: [] },
  [poiIndexUrl('/data/pois/de/')]: index,
  '/data/places/de/index.json': placeIndex,
  '/data/places/de/major.json': [{ id: 'wd:Q2066', name: 'Essen', lat: 51.4508, lon: 7.0131, kind: 'city', pop: 573_618 }],
  '/data/places/de/10/531/340.json': [{ id: 'wd:Q2165', name: 'Rüttenscheid', lat: 51.43, lon: 7.0, kind: 'village' }],
};
const requested: string[] = [];

function serve(regions: unknown[], missing: string[] = []): void {
  vi.stubGlobal('fetch', async (url: string) => {
    requested.push(url);
    const body = url === '/data/regions.json' ? regions : files[url];
    if (body === undefined || missing.includes(url)) return new Response('', { status: 404 });
    return new Response(JSON.stringify(body));
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('loadRegions', () => {
  const region = { id: 'de', name: 'Deutschland', terrain: '/data/terrain/de/', pois: '/data/pois/de/' };

  it('loads cities and towns at once, villages tile by tile', async () => {
    serve([{ ...region, places: '/data/places/de/' }]);
    const [loaded] = await loadRegions();
    const store = loaded.placeStore!;
    expect((await store.major()).map((place) => place.name)).toEqual(['Essen']);
    expect((await store.minorAround(51.43, 7.0, 3_000)).map((place) => place.name)).toEqual(['Rüttenscheid']);
    expect(await store.minorAround(48.1, 11.5, 3_000)).toEqual([]);
    // Loaded once.
    await store.major();
    expect(requested.filter((url) => url.endsWith('major.json'))).toHaveLength(1);
  });

  it('works without place names, also when their index is missing', async () => {
    serve([region]);
    expect((await loadRegions())[0].placeStore).toBeNull();
    serve([{ ...region, places: '/data/places/de/' }], ['/data/places/de/index.json']);
    const [loaded] = await loadRegions();
    expect(loaded.placeStore).toBeNull();
    expect(loaded.poiStore.index.count).toBe(1);
  });
});
