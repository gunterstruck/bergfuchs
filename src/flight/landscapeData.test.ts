import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bboxToLocal, chooseLandscape, decodeDetails, decodeLine, LANDCOVER_COLOURS, mercator, mercatorToGeo, parseManifest, type LocalRect } from './landscapeData';
import { toLocal } from './localFrame';

const CENTER = { lat: 47.47, lon: 11.12 };
const FRAME: LocalRect = { west: -9_500, east: 9_500, south: -9_500, north: 9_500 };

const manifest = (patch: Record<string, unknown> = {}) => ({
  format: 'bergfuchs-landscape-v1',
  landcover: { zoom: 13, url: 'landcover/{z}/{x}/{y}.png', bbox: [11.0, 47.4, 11.2, 47.55], tiles: [[4349, 2864], [4350, 2864], [4400, 2864]] },
  areas: [{ id: 'a', name: 'A', bbox: [11.1, 47.45, 11.14, 47.49], features: 'osm/a.json', date: '2026-12-06' }],
  attribution: ['x'],
  ...patch,
});

describe('landscape data', () => {
  it('reads the manifest and refuses other formats and unsafe paths', () => {
    const parsed = parseManifest(manifest())!;
    expect(parsed.landcover.zoom).toBe(13);
    expect(parsed.areas).toHaveLength(1);
    expect(parseManifest(manifest({ format: 'other' }))).toBeNull();
    expect(parseManifest(null)).toBeNull();
    expect(parseManifest(manifest({ areas: [{ id: 'b', bbox: [1, 2, 3, 4], features: '../secret.json' }] }))!.areas).toHaveLength(0);
    expect(parseManifest(manifest({ landcover: { zoom: 13, url: 'x', bbox: [2, 2, 1, 1], tiles: [] } }))).toBeNull();
  });

  it('reads the manifest that is served', () => {
    const served = parseManifest(JSON.parse(readFileSync('public/data/landscape/manifest.json', 'utf8')))!;
    expect(served.landcover.tiles.length).toBeGreaterThan(50);
    expect(served.areas.map((a) => a.id)).toContain('partnachklamm');
    expect(served.attribution.join(' ')).toMatch(/ESA WorldCover.*CC BY 4\.0/);
    expect(served.attribution.join(' ')).toMatch(/OpenStreetMap.*ODbL/);
  });

  it('converts between degrees and Web Mercator tiles', () => {
    const m = mercator(47.47, 11.12, 13);
    expect(Math.floor(m.x)).toBe(4349);
    const back = mercatorToGeo(m.x, m.y, 13);
    expect(back.lat).toBeCloseTo(47.47, 9);
    expect(back.lon).toBeCloseTo(11.12, 9);
  });

  it('takes the tiles and the area around a tour, nothing elsewhere', () => {
    const parsed = parseManifest(manifest())!;
    const here = chooseLandscape(parsed, CENTER, FRAME)!;
    // The far tile (x 4400, some 250 km east) is not needed.
    expect(here.tiles.map(([x]) => x)).toEqual([4349, 4350]);
    expect(here.area?.id).toBe('a');
    expect(here.areaRect!.west).toBeLessThan(0);
    // The cover is cut to the frame.
    expect(here.cover.east).toBeLessThanOrEqual(FRAME.east);
    // Berlin: no landscape layers.
    expect(chooseLandscape(parsed, { lat: 52.52, lon: 13.405 }, FRAME)).toBeNull();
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

  it('decodes details, drops broken entries and the closing point of rings', () => {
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

  it('decodes the details that are served, all inside their area', () => {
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

  it('has a colour for every WorldCover class', () => {
    for (const code of [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100]) expect(LANDCOVER_COLOURS[code]).toHaveLength(3);
    expect(LANDCOVER_COLOURS[0]).toBeUndefined();
  });
});
