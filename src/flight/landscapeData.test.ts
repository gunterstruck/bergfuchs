import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  bboxToLocal,
  CELL_MAGIC,
  cellUrl,
  chooseLandscape,
  decodeCell,
  decodeDetails,
  decodeLine,
  LANDCOVER_COLOURS,
  mercator,
  mercatorToGeo,
  mergeDetails,
  MOSAIC_MAX,
  parseCells,
  parseManifest,
  solidsIn,
  tileBbox,
  TILE,
  type LocalRect,
} from './landscapeData';
import { toLocal } from './localFrame';

const CENTER = { lat: 47.47, lon: 11.12 };
const FRAME: LocalRect = { west: -9_500, east: 9_500, south: -9_500, north: 9_500 };
/** Göttingen: a city with a river, a motorway and a railway, far from the Alps. */
const GOETTINGEN = { lat: 51.533, lon: 9.935 };

// Garmisch lies in the cell 543/358 of zoom 10; the frame reaches north into 543/357.
const manifest = (patch: Record<string, unknown> = {}) => ({
  format: 'bergfuchs-landscape-v2',
  landcover: { url: 'landcover/{z}/{x}/{y}.webp', zoom: 10, pixelZoom: 13, size: 2048, cells: { '357': [[543, 543]], '358': [[543, 544]], '300': [[600, 600]] } },
  details: [{ id: 'base', url: 'osm/base/{z}/{x}/{y}.det', zoom: 10, cells: { '358': [[543, 543]] }, date: '2026-12-05' }],
  areas: [{ id: 'a', name: 'A', bbox: [11.1, 47.45, 11.14, 47.49], features: 'osm/a.json', date: '2026-12-06' }],
  attribution: ['x'],
  ...patch,
});

/** A .det file as scripts/build_landscape_de.py writes it (before gzip). */
function cellFile(origin: [number, number], sections: [number, number[]][]): Uint8Array {
  const out: number[] = [...CELL_MAGIC];
  const unsigned = (value: number, into = out) => {
    let v = value;
    while (v >= 0x80) {
      into.push((v % 128) | 0x80);
      v = Math.floor(v / 128);
    }
    into.push(v);
  };
  const zigzag = (value: number) => (value < 0 ? -2 * value - 1 : 2 * value);
  unsigned(zigzag(origin[0]));
  unsigned(zigzag(origin[1]));
  for (const [layer, numbers] of sections) {
    const body: number[] = [];
    for (const n of numbers) unsigned(n, body);
    unsigned(layer);
    unsigned(body.length);
    out.push(...body);
  }
  return Uint8Array.from(out);
}
const z = (value: number) => (value < 0 ? -2 * value - 1 : 2 * value);

describe('landscape data', () => {
  it('reads the manifest and refuses other formats and unsafe paths', () => {
    const parsed = parseManifest(manifest())!;
    expect(parsed.landcover.zoom).toBe(10);
    expect(parsed.landcover.cells.has('544/358')).toBe(true);
    expect(parsed.landcover.cells.size).toBe(4);
    expect(parsed.details[0].cells.has('543/358')).toBe(true);
    expect(parsed.areas).toHaveLength(1);
    expect(parseManifest(manifest({ format: 'bergfuchs-landscape-v1' }))).toBeNull();
    expect(parseManifest(null)).toBeNull();
    expect(parseManifest(manifest({ areas: [{ id: 'b', bbox: [1, 2, 3, 4], features: '../secret.json' }] }))!.areas).toHaveLength(0);
    expect(parseManifest(manifest({ areas: [{ id: 'b', bbox: [1, 2, 3, 4], features: 'https://example.org/a.json' }] }))!.areas).toHaveLength(0);
    const cover = manifest().landcover;
    expect(parseManifest(manifest({ landcover: { ...cover, url: '../{x}/{y}.webp' } }))).toBeNull();
    expect(parseManifest(manifest({ landcover: { ...cover, url: 'https://example.org/{z}/{x}/{y}.webp' } }))).toBeNull();
    expect(parseManifest(manifest({ landcover: { ...cover, size: 1024 } }))).toBeNull();
    expect(parseManifest(manifest({ details: [{ id: 'base', url: '/osm/{x}/{y}.det', zoom: 10, cells: {} }] }))!.details).toHaveLength(0);
  });

  it('reads cells as rows of runs, and refuses broken ones', () => {
    expect([...parseCells({ '5': [[1, 3]], '6': [[2, 2]] }, 4)!].sort()).toEqual(['1/5', '2/5', '2/6', '3/5']);
    expect(parseCells({ '5': [[3, 1]] }, 4)).toBeNull();
    expect(parseCells({ '5': [[1, 16]] }, 4)).toBeNull();
    expect(parseCells({ x: [[1, 2]] }, 4)).toBeNull();
    expect(parseCells({ '1': [[0, 1_000_000]] }, 20)).toBeNull();
    expect(parseCells([], 4)).toBeNull();
  });

  it('reads the manifest that is served: all of Germany, and the area of full detail', () => {
    const served = parseManifest(JSON.parse(readFileSync('public/data/landscape/manifest.json', 'utf8')))!;
    expect(served.landcover.cells.size).toBeGreaterThan(700);
    expect(served.details.map((d) => d.id)).toContain('base');
    expect(served.details[0].cells.size).toBeGreaterThan(600);
    expect(served.areas.map((a) => a.id)).toContain('partnachklamm');
    expect(chooseLandscape(served, { lat: 51.4076, lon: 7.0335 }, FRAME)?.area?.features).toBe('osm/baldeneysee.json');
    expect(served.attribution.join(' ')).toMatch(/ESA WorldCover.*CC BY 4\.0/);
    expect(served.attribution.join(' ')).toMatch(/OpenStreetMap.*ODbL/);
    // Göttingen, Berlin, the coast at Kiel and the Zugspitze lie in it.
    for (const place of [GOETTINGEN, { lat: 52.52, lon: 13.405 }, { lat: 54.32, lon: 10.14 }, { lat: 47.421, lon: 10.985 }]) {
      const choice = chooseLandscape(served, place, FRAME)!;
      expect(choice.cells.length).toBeGreaterThan(0);
      expect(choice.details[0].cells.length).toBeGreaterThan(0);
    }
    // Paris does not.
    expect(chooseLandscape(served, { lat: 48.857, lon: 2.352 }, FRAME)).toBeNull();
  });

  it('converts between degrees and Web Mercator tiles', () => {
    const m = mercator(47.47, 11.12, 13);
    expect(Math.floor(m.x)).toBe(4349);
    const back = mercatorToGeo(m.x, m.y, 13);
    expect(back.lat).toBeCloseTo(47.47, 9);
    expect(back.lon).toBeCloseTo(11.12, 9);
    const [west, south, east, north] = tileBbox([543, 358], 10);
    expect(west).toBeLessThan(11.12);
    expect(east).toBeGreaterThan(11.12);
    expect(south).toBeLessThan(47.47);
    expect(north).toBeGreaterThan(47.47);
    expect(cellUrl({ url: 'osm/base/{z}/{x}/{y}.det', zoom: 10 }, [543, 357])).toBe('/data/landscape/osm/base/10/543/357.det');
  });

  it('takes the cells, the tiles and the area around a tour, nothing elsewhere', () => {
    const parsed = parseManifest(manifest())!;
    const here = chooseLandscape(parsed, CENTER, FRAME)!;
    // The far cell (600/300) and the one east of the frame (544/358) are not needed; of the
    // others only the tiles over the frame.
    expect(here.cells.map((c) => c.join('/')).sort()).toEqual(['543/357', '543/358']);
    for (const [x, y] of here.tiles) {
      expect([357, 358]).toContain(Math.floor(y / 8));
      expect(intersects(bboxToLocal(CENTER, tileBbox([x, y], 13)), FRAME)).toBe(true);
    }
    // 19 km at some 3.3 km per tile: 7 or 8 tiles across, all of them at full detail.
    expect(here.step).toBe(1);
    expect(here.details[0].cells).toEqual([[543, 358]]);
    expect(here.area?.id).toBe('a');
    expect(here.areaRect!.west).toBeLessThan(0);
    // The cover is cut to the frame.
    expect(here.cover.east).toBeLessThanOrEqual(FRAME.east);
    // Berlin: no landscape layers in this manifest.
    expect(chooseLandscape(parsed, { lat: 52.52, lon: 13.405 }, FRAME)).toBeNull();
  });

  it('thins out the land cover of a long tour, so that it fits on a phone', () => {
    const all: Record<string, number[][]> = {};
    for (let y = 352; y <= 364; y += 1) all[String(y)] = [[536, 550]];
    const parsed = parseManifest(manifest({ landcover: { ...manifest().landcover, cells: all } }))!;
    const wide = { west: -60_000, east: 60_000, south: -60_000, north: 60_000 };
    const choice = chooseLandscape(parsed, CENTER, wide)!;
    const across = new Set(choice.tiles.map(([x]) => x)).size;
    expect(choice.step).toBeGreaterThan(1);
    expect((across * TILE) / choice.step).toBeLessThanOrEqual(MOSAIC_MAX);
  });

  it('decodes the details of a cell: every layer, the chain of points, unknown sections skipped', () => {
    // Origin 11.0°, 47.4°; points in 1e-5°.
    const origin: [number, number] = [1_100_000, 4_740_000];
    const file = cellFile(origin, [
      // A river 12 m wide: two points, (100, 200) and (300, 200).
      [1, [1, 0, 120, 2, z(100), z(200), z(200), z(0)]],
      // A lake: one ring of three points, continuing from nothing (new section).
      [2, [1, 1, 3, z(1_000), z(1_000), z(100), z(0), z(0), z(100)]],
      // A layer of a later version: skipped.
      [9, [2, 7, 7, 7]],
      [3, [1, 0, 80, 2, z(0), z(0), z(0), z(500)]],
      [4, [1, 50, 2, z(10), z(10), z(10), z(10)]],
      [5, [1, 4, 50, 2, z(20), z(20), z(5), z(0)]],
      // A church 16 m high; a building without height is left out.
      [6, [2, 160, 1, 3, z(50), z(50), z(3), z(0), z(0), z(3), 0, 0, 3, z(1), z(1), z(1), z(0), z(0), z(1)]],
    ]);
    const details = decodeCell(file, CENTER)!;
    expect(details).not.toBeNull();
    expect(details.water).toHaveLength(1);
    expect(details.water[0]).toMatchObject({ river: true, width: 12 });
    const at = (lon: number, lat: number) => toLocal(CENTER, lat, lon);
    expect(details.water[0].line[0]).toBeCloseTo(at(11.001, 47.402).east, 6);
    expect(details.water[0].line[3]).toBeCloseTo(at(11.003, 47.402).north, 6);
    expect(details.waterAreas).toHaveLength(1);
    expect(details.waterAreas[0][0][2]).toBeCloseTo(at(11.011, 47.41).east, 6);
    expect(details.roads[0]).toMatchObject({ kind: 0, width: 8 });
    expect(details.rail[0].width).toBe(5);
    expect(details.bridges[0]).toMatchObject({ kind: 4, width: 5 });
    expect(details.buildings).toHaveLength(1);
    expect(details.buildings[0]).toMatchObject({ height: 16, kind: 1 });
    expect(details.buildings[0].ring).toHaveLength(6);
    // Broken files: no magic, cut short, a section longer than the file.
    expect(decodeCell(new Uint8Array([1, 2, 3, 4, 5]), CENTER)).toBeNull();
    expect(decodeCell(file.subarray(0, file.length - 3), CENTER)).toBeNull();
    expect(decodeCell(cellFile(origin, [[1, [1, 0, 120, 200, 1, 1]]]), CENTER)).toBeNull();
  });

  it('merges cells and picks what stands near the tour', () => {
    const file = cellFile([1_100_000, 4_740_000], [
      [5, [2, 0, 80, 2, z(1_000), z(1_000), z(10), z(0), 1, 50, 2, z(50_000), z(0), z(10), z(0)]],
      [6, [1, 160, 1, 3, z(1_200), z(1_400), z(3), z(0), z(0), z(3)]],
    ]);
    const one = decodeCell(file, CENTER)!;
    const merged = mergeDetails([one, one]);
    expect(merged.bridges).toHaveLength(4);
    expect(merged.buildings).toHaveLength(2);
    const near = toLocal(CENTER, 47.41, 11.01);
    const rect = { west: near.east - 3_000, east: near.east + 3_000, south: near.north - 3_000, north: near.north + 3_000 };
    const solids = solidsIn(one, rect);
    // The second bridge lies half a degree east: not near.
    expect(solids.bridges).toHaveLength(1);
    expect(solids.buildings).toHaveLength(1);
  });

  it('decodes the cells that are served: Göttingen with the Leine, the A 7, the railway and its churches', () => {
    const served = parseManifest(JSON.parse(readFileSync('public/data/landscape/manifest.json', 'utf8')))!;
    const choice = chooseLandscape(served, GOETTINGEN, { west: -2_000, east: 2_000, south: -2_000, north: 2_000 })!;
    expect(choice.details[0].cells).toHaveLength(1);
    const cell = choice.details[0].cells[0];
    const bytes = gunzipSync(readFileSync(`public${cellUrl(choice.details[0].layer, cell)}`));
    const details = decodeCell(new Uint8Array(bytes), GOETTINGEN)!;
    expect(details).not.toBeNull();
    expect(details.water.some((w) => w.river)).toBe(true);
    expect(details.roads.length).toBeGreaterThan(500);
    expect(details.rail.length).toBeGreaterThan(50);
    expect(details.bridges.length).toBeGreaterThan(100);
    expect(details.buildings.some((b) => b.kind === 1)).toBe(true);
    // Everything lies in its cell (the lines a little beyond, to meet the neighbours).
    const box = bboxToLocal(GOETTINGEN, tileBbox(cell, 10));
    for (const building of details.buildings) {
      expect(building.ring[0]).toBeGreaterThan(box.west - 300);
      expect(building.ring[0]).toBeLessThan(box.east + 300);
      expect(building.ring[1]).toBeGreaterThan(box.south - 300);
      expect(building.ring[1]).toBeLessThan(box.north + 300);
    }
    for (const road of details.roads) {
      for (let i = 0; i < road.line.length; i += 2) {
        expect(road.line[i]).toBeGreaterThan(box.west - 100);
        expect(road.line[i]).toBeLessThan(box.east + 100);
      }
    }
  });

  it('decodes lines into the local frame', () => {
    const origin: [number, number] = [11.1, 47.45];
    // Two points: the origin, then 0.01° east and 0.005° north of it.
    const line = decodeLine([0, 0, 10_000, 5_000], origin, 1e-6, CENTER);
    const a = toLocal(CENTER, 47.45, 11.1);
    const b = toLocal(CENTER, 47.455, 11.11);
    expect(line[0]).toBeCloseTo(a.east, 6);
    expect(line[1]).toBeCloseTo(a.north, 6);
    expect(line[2]).toBeCloseTo(b.east, 6);
    expect(line[3]).toBeCloseTo(b.north, 6);
  });

  it('decodes the details of an area, drops broken entries and the closing point of rings', () => {
    const square = [0, 0, 100, 0, 0, 100, -100, 0, 0, -100];
    const details = decodeDetails(
      {
        format: 'bergfuchs-landscape-v1',
        origin: [11.1, 47.45],
        scale: 1e-6,
        water: [[0, 10, [0, 0, 500, 0]], [1, 2, [1, 2, 3]]],
        waterAreas: [[square]],
        roads: [[3, 1.5, [0, 0, 0, 300]]],
        rail: [[5, [0, 0, 300, 300]]],
        bridges: [[1, 5, [0, 0, 50, 0]]],
        buildings: [[8.5, 0, square], [0, 0, square], [8, 1, [0, 0, 1, 1]]],
      },
      CENTER,
    )!;
    expect(details.water).toHaveLength(1);
    expect(details.water[0].river).toBe(true);
    expect(details.waterAreas[0][0]).toHaveLength(8);
    expect(details.buildings).toHaveLength(1);
    expect(details.buildings[0].ring).toHaveLength(8);
    expect(details.roads[0].kind).toBe(3);
    expect(details.bridges[0].width).toBe(5);
    expect(decodeDetails({ format: 'nope' }, CENTER)).toBeNull();
  });

  it('decodes the area of full detail that is served, all inside it', () => {
    const json = JSON.parse(readFileSync('public/data/landscape/osm/partnachklamm.json', 'utf8'));
    const details = decodeDetails(json, CENTER)!;
    expect(details.buildings.length).toBeGreaterThan(5_000);
    expect(details.bridges.length).toBeGreaterThan(50);
    expect(details.water.some((w) => w.river)).toBe(true);
    const area = bboxToLocal(CENTER, json.bbox);
    for (const building of details.buildings) {
      expect(building.height).toBeGreaterThan(1);
      expect(building.ring[0]).toBeGreaterThan(area.west - 300);
      expect(building.ring[0]).toBeLessThan(area.east + 300);
    }
    // Nothing but geometry and drawing kinds: no names, ids or times.
    expect(Object.keys(json).sort()).toEqual(['bbox', 'bridges', 'buildings', 'date', 'format', 'origin', 'rail', 'roads', 'scale', 'water', 'waterAreas']);
    expect(JSON.stringify(json)).not.toMatch(/"(name|user|uid|timestamp|id|version)"/);
  });

  it('decodes mapped footpaths, houses and bridges for the Baldeneysee pilot', () => {
    const json = JSON.parse(readFileSync('public/data/landscape/osm/baldeneysee.json', 'utf8'));
    const details = decodeDetails(json, { lat: 51.4076, lon: 7.0335 })!;
    expect(details.roads.some((road) => road.kind === 3)).toBe(true);
    expect(details.buildings.length).toBeGreaterThan(3000);
    expect(details.bridges.length).toBeGreaterThan(10);
  });

  it('has a colour for every WorldCover class', () => {
    for (const code of [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100]) expect(LANDCOVER_COLOURS[code]).toHaveLength(3);
    expect(LANDCOVER_COLOURS[0]).toBeUndefined();
  });
});

function intersects(a: LocalRect, b: LocalRect): boolean {
  return a.west < b.east && b.west < a.east && a.south < b.north && b.south < a.north;
}
