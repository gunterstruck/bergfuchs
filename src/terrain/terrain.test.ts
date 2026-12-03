import { describe, expect, it } from 'vitest';
import { decodeDemTile, decodePlanarVarint, decodeTerrarium, decodeTerrariumPixels, encodePlanarVarint, encodeRowDelta } from './demCodec';
import { apparentElevation, curvatureDrop, destination } from './geodesy';
import { computeHorizon, skylineAt } from './horizonProfile';
import type { HeightSampler } from './demSampler';
import { syntheticTerrain } from './synthetic.testutil';
import { targetVisibility } from './visibility';
import { haversineDistance } from '../geo/distance';
import { initialBearing } from '../geo/bearing';

describe('Terrarium und .dem', () => {
  it('dekodiert Terrarium-Farben', () => {
    expect(decodeTerrarium(128, 0, 0)).toBe(0);
    expect(decodeTerrarium(139, 146, 0)).toBe(2962);
    expect(decodeTerrarium(127, 255, 128)).toBeCloseTo(-0.5, 6);
    const pixels = decodeTerrariumPixels(new Uint8Array([128, 1, 0, 255, 128, 0, 64, 255]));
    expect(Array.from(pixels)).toEqual([1, 0.25]);
  });

  it('kodiert und dekodiert Zeilen-Delta mit und ohne gzip', async () => {
    const size = 4;
    const heights = [0, 10, -5, 2962, 4000, 3999, 4001, 100, 1, 2, 3, 4, -400, 0, 400, 800];
    const raw = encodeRowDelta(heights, size);
    expect(Array.from(await decodeDemTile(raw, size))).toEqual(heights);
    const zipped = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
    expect(Array.from(await decodeDemTile(zipped, size))).toEqual(heights);
  });

  it('kodiert und dekodiert v2 (planar, zigzag, varint) bis an die Int16-Grenzen', async () => {
    const size = 4;
    const heights = [0, 10, -5, 2962, 4000, 3999, 4001, 100, 1, 2, 3, 4, -400, 0, 32767, -32768];
    const raw = encodePlanarVarint(heights, size);
    expect(Array.from(decodePlanarVarint(raw, size))).toEqual(heights);
    expect(Array.from(await decodeDemTile(raw, size, 'gzip-varint-zigzag-planar'))).toEqual(heights);
    expect(() => decodePlanarVarint(raw.subarray(0, raw.length - 1), size)).toThrow(RangeError);
  });

  it('liest v2-Kacheln, die das Python-Build-Skript erzeugt hat', async () => {
    // python3: build_terrain_pack.encode_dem(np.array(heights).reshape(4, 4)), base64
    const fromPython = Uint8Array.from(atob('H4sIAAAAAAAC/2MQkV2nd8BOVGl59l47FsY/NgvZ5rH9+c/8/z87AAv1ug4bAAAA'), (c) => c.charCodeAt(0));
    const heights = [0, 10, -5, 2962, 4000, 3999, 4001, 100, 1, 2, 3, 4, -400, 0, 32767, -32768];
    expect(Array.from(await decodeDemTile(fromPython, 4, 'gzip-varint-zigzag-planar'))).toEqual(heights);
  });
});

describe('Erdkrümmung und Refraktion', () => {
  it('liefert bekannte Absenkungen mit k = 0,13', () => {
    // d² / (2R / (1 - k)): 10 km → 6,83 m, 100 km → 682,8 m
    expect(curvatureDrop(10_000)).toBeCloseTo(6.828, 2);
    expect(curvatureDrop(100_000)).toBeCloseTo(682.79, 1);
    expect(curvatureDrop(100_000, 0)).toBeCloseTo(784.8, 1);
  });

  it('berechnet scheinbare Elevationswinkel', () => {
    expect(apparentElevation(1000, 1000, 0, 0)).toBeCloseTo(45, 2);
    expect(apparentElevation(0, 50_000, 0)).toBeLessThan(0);
  });

  it('Zielpunkt und Bearing sind zueinander konsistent', () => {
    const point = destination(47.5, 11, 225, 12_000);
    expect(haversineDistance({ lat: 47.5, lon: 11 }, point)).toBeCloseTo(12_000, 0);
    expect(initialBearing({ lat: 47.5, lon: 11 }, point)).toBeCloseTo(225, 6);
  });
});

/** Reference: sample every 5 m without any of the optimisations of computeHorizon. */
function bruteForceSkyline(terrain: HeightSampler, azimuth: number, maxDistance: number): number {
  let best = -90;
  for (let d = 60; d <= maxDistance; d += 5) {
    const p = destination(47, 11, azimuth, d);
    best = Math.max(best, apparentElevation(terrain.heightAt(p.lat, p.lon, d), d, 501.6));
  }
  return best;
}

describe('Horizont und Sichtbarkeit (synthetisches DEM)', () => {
  const observer = { lat: 47, lon: 11 };
  // A wall due south at 3 km and a higher, distant peak behind it at 15 km.
  const terrain = syntheticTerrain([
    { east: 0, north: -3_000, height: 900, sigma: 500 },
    { east: 0, north: -15_000, height: 2_000, sigma: 1_500 },
    { east: 8_000, north: 0, height: 1_500, sigma: 1_200 },
  ]);

  it('findet die Skyline über dem höheren Hindernis', () => {
    const horizon = computeHorizon(terrain, observer, { maxDistance: 40_000, maxTerrainHeight: 3_000 });
    for (const azimuth of [90, 135, 180, 200]) {
      expect(Math.abs(skylineAt(horizon, azimuth) - bruteForceSkyline(terrain, azimuth, 40_000))).toBeLessThan(0.05);
    }
    expect(horizon.observerHeight).toBeCloseTo(501.6, 3);
  });

  it('erkennt innere Grate vor der Skyline', () => {
    const lowWall = syntheticTerrain([
      { east: 0, north: -3_000, height: 300, sigma: 400 },
      { east: 0, north: -20_000, height: 2_500, sigma: 2_000 },
    ]);
    const horizon = computeHorizon(lowWall, observer, { azimuthStart: 170, azimuthSpan: 20, maxDistance: 40_000, maxTerrainHeight: 3_200 });
    expect(horizon.ridges.length).toBeGreaterThan(0);
    const ridge = horizon.ridges[0];
    const meanDistance = ridge.filter((_, i) => i % 3 === 2).reduce((sum, d) => sum + d, 0) / (ridge.length / 3);
    expect(meanDistance).toBeGreaterThan(2_500);
    expect(meanDistance).toBeLessThan(4_500);
  });

  it('Gipfel hinter einer Wand ist unsichtbar, freier Gipfel sichtbar', () => {
    const wallTerrain = syntheticTerrain([
      { east: 0, north: -3_000, height: 1_500, sigma: 500 },
      { east: 0, north: -15_000, height: 1_500, sigma: 1_200 },
      { east: 8_000, north: 0, height: 1_500, sigma: 1_200 },
    ]);
    const hiddenPeak = { ...destination(47, 11, 180, 15_000), ele: 2_000 };
    const freePeak = { ...destination(47, 11, 90, 8_000), ele: 2_000 };
    expect(targetVisibility(wallTerrain, observer, 501.6, hiddenPeak).visible).toBe(false);
    const free = targetVisibility(wallTerrain, observer, 501.6, freePeak);
    expect(free.visible).toBe(true);
    expect(free.bearing).toBeCloseTo(90, 3);
  });
});
