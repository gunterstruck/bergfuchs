import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { encodePlanarVarint } from './demCodec';
import { DemSampler } from './demSampler';
import { fsFetcher } from './fsFetcher.testutil';
import { renderRelief } from './reliefMap';
import { latToWorldY, lonToWorldX, metersPerPixel } from './tileMath';
import { levelForPixel, MAX_AREA_TILES, TerrainPack, tilesAtPoints, tilesInBox, type TerrainLevel, type TerrainManifest } from './tileSource';

const tileOf = (lat: number, lon: number, z: number) => ({ x: Math.floor(lonToWorldX(lon) * 2 ** z), y: Math.floor(latToWorldY(lat) * 2 ** z) });
const box = (lat: number, lon: number, z: number, r: number): TerrainLevel => {
  const t = tileOf(lat, lon, z);
  return { z, minX: t.x - r, maxX: t.x + r, minY: t.y - r, maxY: t.y + r };
};
const manifest: TerrainManifest = {
  name: 'test',
  format: 'bergfuchs-dem-v2',
  encoding: 'gzip-varint-zigzag-planar',
  tileSize: 256,
  center: { lat: 47.49, lon: 11.1 },
  levels: [box(47.49, 11.1, 8, 3), box(47.49, 11.1, 10, 12), box(47.49, 11.1, 12, 40)],
  attribution: [],
};

describe('Höhen für eine Karte am Rechner', () => {
  it('nimmt die Stufe, die der Sampler für die Pixelgröße wählt', () => {
    const levels = manifest.levels;
    expect(levelForPixel(levels, 47.5, 10)).toBe(12);
    expect(levelForPixel(levels, 47.5, 40)).toBe(12);
    // z10-Pixel (~105 m) erst, wenn die Karte selbst so grob ist.
    expect(levelForPixel(levels, 47.5, metersPerPixel(47.5, 10) + 1)).toBe(10);
    expect(levelForPixel(levels, 47.5, 2_000)).toBe(8);
  });

  it('findet die Kacheln eines Ausschnitts und unter einem Weg', () => {
    const tiles = tilesInBox(manifest, 12, 47.49, 11.1, 5_000);
    // 10 km Seite, z12-Kacheln sind hier gut 6,6 km breit: 2 bis 3 je Richtung.
    expect(tiles.length).toBeGreaterThanOrEqual(4);
    expect(tiles.length).toBeLessThanOrEqual(9);
    expect(tiles.every((tile) => tile.z === 12)).toBe(true);
    const lat = Float64Array.from({ length: 200 }, (_, i) => 47.49 + i * 0.0002);
    const lon = Float64Array.from({ length: 200 }, () => 11.1);
    const under = tilesAtPoints(manifest, 12, lat, lon);
    expect(under.length).toBeGreaterThanOrEqual(1);
    expect(under.length).toBeLessThanOrEqual(2);
    expect(new Set(under.map((tile) => tile.key)).size).toBe(under.length);
  });

  it('lädt für eine große Karte eine gröbere Stufe statt hunderter feiner Kacheln', async () => {
    const requested: string[] = [];
    const flat = encodePlanarVarint(new Array(256 * 256).fill(700), 256);
    const pack = new TerrainPack(manifest, async (path) => {
      requested.push(path);
      return flat;
    });
    // 25 m Pixel auf 120 km Seite: auf z12 wären das über 300 Kacheln.
    expect(tilesInBox(manifest, 12, 47.49, 11.1, 60_000).length).toBeGreaterThan(MAX_AREA_TILES);
    const z = await pack.loadArea(47.49, 11.1, 60_000, 25);
    expect(z).toBe(10);
    expect(requested.some((path) => path.startsWith('12/'))).toBe(false);
    expect(requested.some((path) => path.startsWith('8/'))).toBe(true);
    // Ein kleiner Ausschnitt nimmt z12; die Kacheln des letzten Horizonts bleiben, andere fallen bei vollem Speicher.
    const protect = new Set([...pack.tiles.keys()].slice(0, 3));
    await pack.loadArea(47.49, 11.1, 3_000, 10, protect, 5);
    expect([...protect].every((key) => pack.tiles.has(key))).toBe(true);
    expect([...pack.tiles.keys()].some((key) => Math.floor(key / 2 ** 42) === 12)).toBe(true);
    expect(pack.tiles.size).toBeLessThan(20);
  });

  it('zeichnet das Relief um die Zugspitze aus dem echten Paket', async () => {
    const pack = await TerrainPack.open(fsFetcher(join(process.cwd(), 'public/data/terrain/de')));
    const center = { lat: 47.4211, lon: 10.9853 };
    await pack.loadArea(center.lat, center.lon, 6_000, 30);
    const image = renderRelief(new DemSampler(pack.tiles, pack.levels, center.lat), { center, halfSide: 6_000, size: 200, lightAzimuth: 315 });
    expect(image.high).toBeGreaterThan(2_500);
    expect(image.low).toBeLessThan(1_500);
    // Keine Lücken: jedes Pixel hat eine Höhe (Farbe nicht die der fehlenden Daten).
    let gaps = 0;
    for (let i = 0; i < image.pixels.length; i += 4) if (image.pixels[i] === 14 && image.pixels[i + 1] === 26 && image.pixels[i + 2] === 23) gaps += 1;
    expect(gaps).toBe(0);
  });

  it('liest Höhen unter den Punkten eines Wegs', async () => {
    const pack = await TerrainPack.open(fsFetcher(join(process.cwd(), 'public/data/terrain/de')));
    // Garmisch Ortsmitte (~708 m) und Gipfel des Wank (1 780 m).
    const lat = Float64Array.from([47.4925, 47.5085]);
    const lon = Float64Array.from([11.0957, 11.1428]);
    const z = await pack.loadPoints(lat, lon);
    expect(z).toBe(12);
    const sampler = new DemSampler(pack.tiles, pack.levels, lat[0]);
    expect(sampler.heightAt(lat[0], lon[0], 0)).toBeGreaterThan(650);
    expect(sampler.heightAt(lat[0], lon[0], 0)).toBeLessThan(780);
    expect(sampler.heightAt(lat[1], lon[1], 0)).toBeGreaterThan(1_650);
  });
});
