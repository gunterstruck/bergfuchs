import { describe, expect, it } from 'vitest';
import { computeHorizon, skylineAt } from './horizonProfile';
import { targetVisibility } from './visibility';
import { loadRegionSampler } from './fsFetcher.testutil';

// Ortsmitte Garmisch (Marienplatz)
const GARMISCH = { lat: 47.4925, lon: 11.0957 };
// Reference geometry from the summit coordinates alone (OSM / Wikidata), independent of the DEM.
const ZUGSPITZE = { lat: 47.421215, lon: 10.986297, ele: 2962 };
const ALPSPITZE = { lat: 47.429444, lon: 11.0475, ele: 2628 };
// Wank summit plateau, a few metres below the cross
const WANK = { lat: 47.5085, lon: 11.1428 };

function localMaximum(horizon: ReturnType<typeof computeHorizon>, around: number, window = 1) {
  let best = { azimuth: around, elevation: -90 };
  for (let azimuth = around - window; azimuth <= around + window; azimuth += 0.01) {
    const elevation = skylineAt(horizon, azimuth);
    if (elevation > best.elevation) best = { azimuth, elevation };
  }
  return best;
}

async function horizonFor(region: string, at: { lat: number; lon: number }) {
  const { pack, sampler } = await loadRegionSampler(region, at.lat, at.lon);
  const horizon = computeHorizon(sampler, at, {
    maxDistance: Math.min(150_000, pack.coverageRadius(at.lat, at.lon)),
    maxTerrainHeight: pack.maxLoadedHeight() + 5,
  });
  return { sampler, horizon };
}

function expectOnSkyline(
  sampler: Awaited<ReturnType<typeof horizonFor>>['sampler'],
  horizon: ReturnType<typeof computeHorizon>,
  at: { lat: number; lon: number },
  summit: { lat: number; lon: number; ele: number },
  window: number,
) {
  const reference = targetVisibility(sampler, at, horizon.observerHeight, summit);
  expect(reference.visible).toBe(true);
  const peak = localMaximum(horizon, reference.bearing, window);
  expect(Math.abs(peak.azimuth - reference.bearing)).toBeLessThan(0.2);
  expect(Math.abs(peak.elevation - reference.elevation)).toBeLessThan(0.2);
}

describe('Golden Test Garmisch (echtes Höhenpaket)', async () => {
  const town = await horizonFor('garmisch', GARMISCH);
  const wank = await horizonFor('garmisch', WANK);

  it('Ortsmitte: Alpspitze sichtbar, Azimut und Elevation ±0,2°', () => {
    expectOnSkyline(town.sampler, town.horizon, GARMISCH, ALPSPITZE, 0.6);
  });

  it('Ortsmitte: Zugspitze liegt laut DEM knapp hinter dem Waxensteinkamm', () => {
    const zugspitze = targetVisibility(town.sampler, GARMISCH, town.horizon.observerHeight, ZUGSPITZE);
    expect(zugspitze.bearing).toBeCloseTo(226.1, 0);
    expect(zugspitze.clearance).toBeLessThan(0.3);
    expect(zugspitze.clearance).toBeGreaterThan(-1.5);
  });

  for (const [name, summit, window] of [['Zugspitze', ZUGSPITZE, 0.5], ['Alpspitze', ALPSPITZE, 0.5]] as const) {
    it(`Wank: ${name} sichtbar, Azimut und Elevation ±0,2°`, () => {
      expectOnSkyline(wank.sampler, wank.horizon, WANK, summit, window);
    });
  }

  it('Standorthöhe aus dem DEM ist plausibel (Garmisch ≈ 700–720 m)', () => {
    expect(town.horizon.groundHeight).toBeGreaterThan(690);
    expect(town.horizon.groundHeight).toBeLessThan(730);
  });
});

describe('Ruhrgebiet-Süd (echtes Höhenpaket)', async () => {
  // Hattingen, Isenberg (Gipfelplateau)
  const HATTINGEN = { lat: 51.386111, lon: 7.149444 };
  const { pack, sampler } = await loadRegionSampler('ruhr-sued', HATTINGEN.lat, HATTINGEN.lon, 60_000);
  const horizon = computeHorizon(sampler, HATTINGEN, { maxDistance: pack.coverageRadius(HATTINGEN.lat, HATTINGEN.lon), maxTerrainHeight: pack.maxLoadedHeight() + 5 });

  it('liefert eine vollständige, flache Skyline', () => {
    const values = Array.from(horizon.elevation);
    expect(values.every(Number.isFinite)).toBe(true);
    expect(Math.max(...values)).toBeLessThan(10);
    expect(horizon.groundHeight).toBeGreaterThan(120);
    expect(horizon.groundHeight).toBeLessThan(220);
  });

  it('Sender Langenberg ist vom Isenberg aus sichtbar', () => {
    const sender = { lat: 51.355278, lon: 7.135556, ele: 531 };
    expect(targetVisibility(sampler, HATTINGEN, horizon.observerHeight, sender).visible).toBe(true);
  });
});

describe('Performance', async () => {
  const { pack, sampler } = await loadRegionSampler('garmisch', GARMISCH.lat, GARMISCH.lon);
  it('Horizont für 65° FOV in 0,1°-Schritten unter 1 s', () => {
    const started = performance.now();
    computeHorizon(sampler, GARMISCH, { azimuthStart: 190, azimuthSpan: 65, maxTerrainHeight: pack.maxLoadedHeight() + 5, maxDistance: 150_000 });
    const elapsed = performance.now() - started;
    expect(elapsed).toBeLessThan(1_000);
  });

  it('voller 360°-Horizont (Info)', () => {
    const started = performance.now();
    const horizon = computeHorizon(sampler, GARMISCH, { maxTerrainHeight: pack.maxLoadedHeight() + 5, maxDistance: 150_000 });
    const elapsed = performance.now() - started;
    console.info(`360° Horizont: ${elapsed.toFixed(0)} ms, ${horizon.ridges.length} Gratlinien`);
    expect(elapsed).toBeLessThan(8_000);
  });
});
