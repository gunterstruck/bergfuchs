import { describe, expect, it } from 'vitest';
import { encodePlanarVarint } from './demCodec';
import { maxLabelDistance } from './poiVisibility';
import { levelHasTile, levelRadii, manifestCovers, packTilesAround, TerrainPack, type TerrainLevel, type TerrainManifest } from './tileSource';
import { latToWorldY, lonToWorldX } from './tileMath';
import { poiTilesAround, type PoiIndex } from '../peaks/loadPeaks';

const tileOf = (lat: number, lon: number, z: number) => ({ x: Math.floor(lonToWorldX(lon) * 2 ** z), y: Math.floor(latToWorldY(lat) * 2 ** z) });

// Garmisch at z12 and the neighbouring tiles
const G = tileOf(47.4925, 11.0957, 12);
const level12: TerrainLevel = { z: 12, minX: G.x - 1, maxX: G.x + 1, minY: G.y - 1, maxY: G.y + 1, rows: { [G.y - 1]: [[G.x - 1, G.x + 1]], [G.y]: [[G.x - 1, G.x - 1], [G.x + 1, G.x + 1]], [G.y + 1]: [[G.x, G.x]] } };
const g10 = tileOf(47.4925, 11.0957, 10);
const level10: TerrainLevel = { z: 10, minX: g10.x - 6, maxX: g10.x + 6, minY: g10.y - 6, maxY: g10.y + 6 };
const manifest: TerrainManifest = {
  name: 'test',
  format: 'bergfuchs-dem-v2',
  encoding: 'gzip-varint-zigzag-planar',
  tileSize: 256,
  center: { lat: 47.49, lon: 11.1 },
  levels: [level10, level12],
  attribution: [],
};

describe('Abdeckung eines Höhenpakets', () => {
  it('kennt vorhandene und fehlende Kacheln aus den Zeilen-Runs', () => {
    expect(levelHasTile(level12, G.x - 1, G.y - 1)).toBe(true);
    expect(levelHasTile(level12, G.x, G.y)).toBe(false); // Lücke in der Mitte
    expect(levelHasTile(level12, G.x + 1, G.y)).toBe(true);
    expect(levelHasTile(level12, G.x + 2, G.y)).toBe(false); // außerhalb der Box
    expect(levelHasTile(level10, g10.x, g10.y)).toBe(true); // ohne rows: ganze Box
  });

  it('entscheidet die Abdeckung über die feinste Stufe', () => {
    expect(manifestCovers(manifest, 47.4925, 11.0957)).toBe(false); // Lücke
    const covered = { lat: 47.4925 + 0.05, lon: 11.0957 - 0.088 };
    expect(levelHasTile(level12, tileOf(covered.lat, covered.lon, 12).x, tileOf(covered.lat, covered.lon, 12).y)).toBe(true);
    expect(manifestCovers(manifest, covered.lat, covered.lon)).toBe(true);
  });

  it('lädt feine Stufen nur so weit, wie der Sampler sie nutzt', () => {
    const [fine, coarse] = levelRadii([level12, level10], 47.5, 150_000);
    expect(fine).toBeGreaterThan(24_000); // z10-Pixel (~100 m) sind erst ab ~25 km fein genug
    expect(fine).toBeLessThan(32_000);
    expect(coarse).toBe(150_000);
    const tiles = packTilesAround(manifest, 47.4925, 11.0957, 150_000);
    expect(tiles.filter((tile) => tile.z === 12)).toHaveLength(6); // 9 der Box minus 3 Lücken
    expect(tiles.some((tile) => tile.z === 12 && tile.x === G.x && tile.y === G.y)).toBe(false);
  });

  it('fragt fehlende Kacheln nicht an und verwirft nicht mehr benötigte', async () => {
    const requested: string[] = [];
    const flat = encodePlanarVarint(new Array(256 * 256).fill(500), 256);
    const pack = new TerrainPack(manifest, async (path) => {
      requested.push(path);
      return flat;
    });
    await pack.loadTile(12, G.x, G.y);
    expect(requested).toHaveLength(0);
    await pack.loadAround(47.4925, 11.0957, 150_000, 10);
    const first = pack.tiles.size;
    expect(first).toBeGreaterThan(10);
    // Weit weg (andere Ecke der z10-Box): alte Kacheln fallen raus, weil das Limit überschritten ist.
    await pack.loadAround(47.4925 + 1.2, 11.0957 + 1.7, 20_000, 10);
    expect(pack.tiles.size).toBeLessThan(first);
    expect([...requested].every((path) => !path.startsWith(`12/${G.x}/${G.y}.`))).toBe(true);
  });
});

describe('Ziele: Kacheln und Beschriftungsweite', () => {
  it('wählt nur Ziel-Kacheln im Umkreis', () => {
    const t = tileOf(51.4, 7.0, 8);
    const index: PoiIndex = { name: 'test', tileZoom: 8, count: 3, attribution: [], tiles: [[t.x, t.y, 1], [t.x + 1, t.y, 1], [t.x + 5, t.y, 1]] };
    const around = poiTilesAround(index, 51.4, 7.0, 100_000);
    expect(around).toContainEqual({ x: t.x, y: t.y });
    expect(around).toContainEqual({ x: t.x + 1, y: t.y });
    expect(around).not.toContainEqual({ x: t.x + 5, y: t.y });
  });

  it('beschriftet Gipfel umso weiter, je mehr sie herausragen', () => {
    const base = { id: 1, name: 'X', lat: 0, lon: 0, ele: 500 };
    expect(maxLabelDistance({ ...base, kind: 'hill', relief: 20 })).toBe(8_000);
    expect(maxLabelDistance({ ...base, kind: 'hill', relief: 200 })).toBe(50_000);
    expect(maxLabelDistance({ ...base, kind: 'peak', relief: 1200 })).toBe(100_000);
    expect(maxLabelDistance({ ...base, kind: 'peak' })).toBe(80_000);
    expect(maxLabelDistance({ ...base, kind: 'castle', relief: 900 })).toBe(12_000);
  });
});
