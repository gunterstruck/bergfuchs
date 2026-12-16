import { PerspectiveCamera } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { drapeTour } from '../flight/drape';
import { FlightLandmarks, landmarksOutsidePrivateZones, projectFlightLabel, type FlightLandmark } from './flightLandmarks';

const flat = () => 0;
const castle = (x: number): FlightLandmark => ({ id: String(x), kind: 'castle', title: 'Burg', priority: 1, x, y: 30, z: 0 });

describe('sights in a tour flight', () => {
  it('omits sights near either end in a privacy-cropped film', () => {
    const start = { lat: 50, lon: 8 };
    const line = drapeTour([start, { ...start, lon: 8.03 }], start, 30, flat);
    const points = [castle(30), castle(900), castle(line.length - 30)];
    expect(landmarksOutsidePrivateZones(points, line)).toEqual([points[1]]);
  });

  it('shows a sight on visible ground and drops it behind a ridge', () => {
    const camera = new PerspectiveCamera(50, 1, 10, 50_000);
    camera.position.set(0, 100, 1_000);
    camera.lookAt(0, 30, 0);
    camera.updateMatrixWorld();
    expect(projectFlightLabel(castle(0), camera, flat, 400, 400)).toEqual({ x: 200, y: expect.closeTo(200, 0) });
    expect(projectFlightLabel(castle(0), camera, (_x, z) => z > 400 && z < 600 ? 200 : 0, 400, 400)).toBeNull();
  });
});

describe('loading sights for preview and film', () => {
  // A synthetic track across the boundary between two zoom-8 tiles.
  const west = { lat: 46.5, lon: 14.05 };
  const east = { lat: 46.5, lon: 14.08 };
  const line = drapeTour([west, east], west, 30, flat);
  const index = { tileZoom: 8, tiles: [[137, 90, 1], [138, 90, 1]] };
  const point = { ...west, id: 1, ele: 550, name: 'Testberg' };
  afterEach(() => vi.unstubAllGlobals());

  it('shares one load and versions both the index and the tiles', async () => {
    const fetcher = vi.fn(async (url: string) => Response.json(url.includes('index.json')
      ? { ...index, tiles: [index.tiles[0]] } : [point]));
    vi.stubGlobal('fetch', fetcher);
    const sights = new FlightLandmarks(west, line, flat);
    const pending = sights.pending;
    expect(pending).not.toBeNull();
    sights.load();
    expect(sights.pending).toBe(pending);
    await pending;
    const urls = fetcher.mock.calls.map(([url]) => url);
    expect(urls).toHaveLength(2);
    expect(urls[0]).toMatch(/index\.json\?v=.+/);
    expect(urls[1]).toBe(urls[0].replace('index.json', '8/137/90.json'));
    expect(sights.items.map((item) => item.title)).toEqual(['▲ Testberg']);
    expect(sights.pending).toBeNull();
    expect(sights.incomplete).toBe(false);
  });

  it('keeps neighbouring sights when a tile fails and refreshes a stale tile on retry', async () => {
    let bad: 'offline' | 'stale' | null = 'offline';
    const fetcher = vi.fn(async (url: string, _init: RequestInit) => {
      if (url.includes('index.json')) return Response.json(index);
      if (url.includes('/137/')) return Response.json([point]);
      if (bad === 'offline') return new Response(null, { status: 503 });
      return Response.json(bad === 'stale' ? [] : [{ ...point, ...east, id: 2 }]);
    });
    vi.stubGlobal('fetch', fetcher);
    const sights = new FlightLandmarks(west, line, flat);
    await sights.pending;
    expect(sights.incomplete).toBe(true);
    expect(sights.items).toHaveLength(1);
    bad = 'stale';
    sights.load();
    await sights.pending;
    expect(sights.incomplete).toBe(true);
    expect(sights.items).toHaveLength(1);
    bad = null;
    sights.load();
    await sights.pending;
    expect(sights.incomplete).toBe(false);
    expect(sights.items).toHaveLength(2);
    expect(fetcher.mock.calls.slice(-3).map(([, init]) => init.cache)).toEqual(['reload', 'reload', 'reload']);
  });

  it('distinguishes an unavailable index from a genuinely empty area', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(Response.json({ ...index, tiles: [] })));
    const sights = new FlightLandmarks(west, line, flat);
    await sights.pending;
    expect(sights.incomplete).toBe(true);
    const change = sights.onChange = vi.fn();
    sights.load();
    await sights.pending;
    expect(change).toHaveBeenCalledTimes(2);
    expect(sights.items).toEqual([]);
    expect(sights.incomplete).toBe(false);
  });
});
