import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DrapedLine } from './drape';
import { tileBbox } from './landscapeData';
import { loadMapDetails } from './mapDetails';

const line: DrapedLine = {
  positions: new Float32Array([0, 0, 0, 100, 0, 0]),
  along: new Float32Array([0, 100]),
  length: 100,
};
const signal = () => new AbortController().signal;
const tileOrigin = 'https://tiles.versatiles.org/tiles/osm-vector/';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('OpenStreetMap details along the tour', () => {
  it('uses the bundled detail cell and requests roads and buildings for the uncovered area', async () => {
    const [west, south, east, north] = tileBbox([4403, 2738], 13);
    const frame = { lat: (south + north) / 2, lon: (west + east) / 2 };
    const crossing: DrapedLine = {
      positions: new Float32Array([0, 0, 0, 2_300, 0, 0]),
      along: new Float32Array([0, 2_300]),
      length: 2_300,
    };
    const bundled = readFileSync('public/data/landscape/osm/local/13/4403/2738.det');
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith('manifest.json')) {
        return Response.json({ format: 'bergfuchs-local-details-v1', zoom: 13, cells: { '2738': [[4403, 4403]] } });
      }
      if (url.endsWith('/4403/2738.det')) return new Response(new Uint8Array(bundled));
      return new Response(new Uint8Array());
    });
    vi.stubGlobal('fetch', fetch);

    const landscape = await loadMapDetails(frame, crossing, null, signal());
    expect(landscape?.details.roads.length).toBeGreaterThan(0);
    expect(landscape?.details.buildings.length).toBeGreaterThan(0);
    expect(landscape?.partial).toBe(false);
    const urls = fetch.mock.calls.map(([url]) => url);
    expect(urls).toContain('/data/landscape/osm/local/13/4403/2738.det');
    expect(urls.some((url) => url.startsWith(`${tileOrigin}13/`))).toBe(true);
    expect(urls.some((url) => url.startsWith(`${tileOrigin}14/`))).toBe(true);
    expect(urls).not.toContain(`${tileOrigin}13/4403/2738`);
    expect(urls).not.toContain(`${tileOrigin}14/8806/5476`);
  });

  it('makes no request when the whole tour is inside a full detail area', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const area = { west: -500, east: 500, south: -500, north: 500 };

    const landscape = await loadMapDetails({ lat: 47.48, lon: 11.12 }, line, area, signal());
    expect(landscape).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});
