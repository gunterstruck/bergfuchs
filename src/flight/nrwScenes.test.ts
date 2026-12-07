import { afterEach, describe, expect, it, vi } from 'vitest';
import { findSceneTiles, NRW_SCENES } from './nrwScenes';

const position = [360_000, 5_700_000] as const;
const layer = {
  version: 'current',
  spatialReference: { wkid: 25832 },
  nodePages: { rootIndex: 0, nodesPerPage: 64 },
};

function box(east: number) {
  return {
    center: [east, position[1], 100] as [number, number, number],
    halfSize: [300, 300, 40] as [number, number, number],
    quaternion: [0, 0, 0, 1] as [number, number, number, number],
  };
}

function node(index: number, east: number) {
  return {
    index, obb: box(east),
    mesh: {
      geometry: { definition: 0, resource: index + 10, vertexCount: 30, featureCount: 2 },
      material: { resource: index + 20 },
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('selection of NRW scene tiles', () => {
  it('selects both ends of a long route without loading tiles away from the track', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(layer)));
    const index = {
      version: 'current',
      nodes: [node(64, position[0]), node(128, position[0] + 8000), node(192, position[0] + 16000)],
    };
    const result = await findSceneTiles('aerial', index, position, new AbortController().signal, {
      points: [position, [position[0] + 16000, position[1]]],
      halfSize: 850,
    });
    expect(result.tiles.map(({ geometry }) => geometry)).toEqual([74, 202]);
  });

  it('only follows metadata pages overlapping the chosen position', async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith('nodepages/3?f=json')) return Response.json({ nodes: [node(192, position[0])] });
      return Response.json(layer);
    });
    vi.stubGlobal('fetch', fetch);
    const index = {
      version: 'current',
      nodes: [
        { index: 64, obb: box(position[0]), children: [192] },
        { index: 128, obb: box(position[0] + 8000), children: [256] },
      ],
    };
    const result = await findSceneTiles('aerial', index, position, new AbortController().signal);
    expect(result.tiles.map(({ geometry }) => geometry)).toEqual([202]);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      `${NRW_SCENES.aerial}?f=json`,
      `${NRW_SCENES.aerial}/nodepages/3?f=json`,
    ]);
  });

  it('falls back to the current source tree and retains the tiles whose pages are available', async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith('nodepages/0?f=json')) {
        return Response.json({ nodes: [{ index: 0, obb: box(position[0]), children: [64, 128] }] });
      }
      if (url.endsWith('nodepages/1?f=json')) return Response.json({ nodes: [node(64, position[0])] });
      if (url.endsWith('nodepages/2?f=json')) return new Response(null, { status: 404 });
      return Response.json(layer);
    });
    vi.stubGlobal('fetch', fetch);
    const stale = { version: 'old', nodes: [node(500, position[0])] };
    const result = await findSceneTiles('aerial', stale, position, new AbortController().signal);
    expect(result.tiles.map(({ geometry }) => geometry)).toEqual([74]);
    expect(result.incomplete).toBe(true);
  });
});
