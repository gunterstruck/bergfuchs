import { describe, expect, it } from 'vitest';
import { computeHorizon, skylineAt } from './horizonProfile';
import { targetVisibility } from './visibility';
import { loadRegionSampler } from './fsFetcher.testutil';
import { manifestCovers } from './tileSource';
import { visiblePois } from './poiVisibility';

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

describe('Golden Test Garmisch (Deutschland-Paket)', async () => {
  const town = await horizonFor('de', GARMISCH);
  const wank = await horizonFor('de', WANK);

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

describe('Ruhrgebiet-Süd (Deutschland-Paket)', async () => {
  // Hattingen, Isenberg (Gipfelplateau)
  const HATTINGEN = { lat: 51.386111, lon: 7.149444 };
  const { pack, sampler } = await loadRegionSampler('de', HATTINGEN.lat, HATTINGEN.lon);
  const horizon = computeHorizon(sampler, HATTINGEN, { maxDistance: 150_000, maxTerrainHeight: pack.maxLoadedHeight() + 5 });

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

describe('Deutschland: Abdeckung, Gipfelhöhen, Fernsicht', async () => {
  const { pack } = await loadRegionSampler('de', GARMISCH.lat, GARMISCH.lon, 1_000);

  it('deckt Deutschland samt Grenzgebiet ab, aber nicht Paris oder Prag', () => {
    const inside = [[54.78, 9.43], [51.152, 14.987], [47.66, 9.18], [50.776, 6.084], [53.55, 10.0], [47.56, 7.59]];
    for (const [lat, lon] of inside) expect(manifestCovers(pack.manifest, lat, lon)).toBe(true);
    expect(manifestCovers(pack.manifest, 48.85, 2.35)).toBe(false);
    expect(manifestCovers(pack.manifest, 50.08, 14.42)).toBe(false);
  });

  it('braucht pro Standort höchstens ~260 Kacheln (fein nur im Nahbereich)', () => {
    for (const [lat, lon] of [[GARMISCH.lat, GARMISCH.lon], [51.7991, 10.6156], [54.78, 9.43]]) {
      const tiles = pack.tilesAround(lat, lon, 150_000);
      expect(tiles.length).toBeLessThan(260);
      expect(tiles.filter((tile) => tile.z === 12).length).toBeLessThan(130);
    }
  });

  for (const [name, at, height] of [
    ['Feldberg (1493 m)', { lat: 47.874, lon: 8.0047 }, 1493],
    ['Brocken (1141 m)', { lat: 51.7991, lon: 10.6156 }, 1141],
  ] as const) {
    it(`Standorthöhe ${name} aus dem DEM ±5 m`, async () => {
      const { sampler } = await loadRegionSampler('de', at.lat, at.lon, 2_000);
      expect(Math.abs(sampler.heightAt(at.lat, at.lon, 0) - height)).toBeLessThan(5);
    });
  }

  it('München (Olympiaberg): Zugspitze in 93 km sichtbar', async () => {
    const MUENCHEN = { lat: 48.1693, lon: 11.5525 };
    const { sampler, horizon } = await horizonFor('de', MUENCHEN);
    const zugspitze = targetVisibility(sampler, MUENCHEN, horizon.observerHeight, ZUGSPITZE);
    expect(zugspitze.visible).toBe(true);
    expect(zugspitze.distance).toBeGreaterThan(92_000);
    expect(zugspitze.bearing).toBeCloseTo(207.2, 0);
    expect(zugspitze.elevation).toBeGreaterThan(0.9);
  }, 20_000);
});

describe('Performance', async () => {
  const { pack, sampler } = await loadRegionSampler('de', GARMISCH.lat, GARMISCH.lon);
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

describe('Vorfilter der Sichtbarkeit (Skyline statt Strahl)', async () => {
  for (const [name, at] of [['Garmisch', GARMISCH], ['München', { lat: 48.1693, lon: 11.5525 }]] as const) {
    it(`${name}: versteckt keinen sichtbaren Punkt und spart Strahlen`, async () => {
      const { sampler, horizon } = await horizonFor('de', at);
      // Raster aus Geländepunkten bis 90 km, je 1,5 km, 5 m über dem DEM
      const targets = [];
      for (let dy = -90; dy <= 90; dy += 1.5) {
        for (let dx = -90; dx <= 90; dx += 1.5) {
          const lat = at.lat + dy / 111.32;
          const lon = at.lon + dx / (111.32 * Math.cos((at.lat * Math.PI) / 180));
          const ground = sampler.heightAt(lat, lon, Math.hypot(dx, dy) * 1000);
          if (Number.isFinite(ground)) targets.push({ id: targets.length, name: 'p', lat, lon, ele: ground + 5, kind: 'peak' as const, relief: 400 });
        }
      }
      const t0 = performance.now();
      const full = visiblePois(sampler, at, horizon.observerHeight, targets);
      const t1 = performance.now();
      const filtered = visiblePois(sampler, at, horizon.observerHeight, targets, 150, horizon);
      const t2 = performance.now();
      expect(filtered.map((poi) => poi.id)).toEqual(full.map((poi) => poi.id));
      console.info(`${name}: ${targets.length} Punkte, ${full.length} sichtbar, Strahlen ${(t1 - t0).toFixed(0)} ms, mit Vorfilter ${(t2 - t1).toFixed(0)} ms`);
      expect(t2 - t1).toBeLessThan(t1 - t0);
    }, 60_000);
  }
});

describe('Alpenländer: Abdeckung, Gipfelhöhen, Fernsicht', async () => {
  const { pack } = await loadRegionSampler('de', GARMISCH.lat, GARMISCH.lon, 1_000);

  it('deckt Österreich, Schweiz, Liechtenstein, Slowenien und Norditalien ab, aber nicht Florenz, Rom oder Budapest', () => {
    const inside = [
      [48.208, 16.373], [47.074, 12.694], [46.204, 6.143], [46.004, 8.951], [47.141, 9.521], [46.498, 11.354],
      [46.056, 14.506], [45.528, 13.568], [45.464, 9.19], [44.494, 11.343], [44.128, 9.71], [45.924, 6.869],
    ];
    for (const [lat, lon] of inside) expect(manifestCovers(pack.manifest, lat, lon)).toBe(true);
    for (const [lat, lon] of [[43.77, 11.25], [41.9, 12.5], [47.5, 19.04]]) expect(manifestCovers(pack.manifest, lat, lon)).toBe(false);
  });

  // The 26 m grid rounds off sharp summits: the highest grid point within 150 m, ±25 m.
  for (const [name, summit] of [
    ['Monte Rosa (4634 m)', { lat: 45.9369, lon: 7.8668, ele: 4634 }],
    ['Matterhorn (4478 m)', { lat: 45.9763, lon: 7.6586, ele: 4478 }],
    ['Großglockner (3798 m)', { lat: 47.0745, lon: 12.6941, ele: 3798 }],
    ['Triglav (2864 m)', { lat: 46.3783, lon: 13.8367, ele: 2864 }],
  ] as const) {
    it(`Gipfelhöhe ${name} aus dem DEM ±25 m`, async () => {
      const { sampler } = await loadRegionSampler('de', summit.lat, summit.lon, 3_000);
      let highest = -Infinity;
      for (let dy = -10; dy <= 10; dy += 1) {
        for (let dx = -10; dx <= 10; dx += 1) highest = Math.max(highest, sampler.heightAt(summit.lat + dy * 0.00015, summit.lon + dx * 0.0002, 0));
      }
      expect(Math.abs(highest - summit.ele)).toBeLessThan(25);
    });
  }

  for (const [name, at, summit, km] of [
    ['Mailand (Dom): Monte Rosa', { lat: 45.4642, lon: 9.19 }, { lat: 45.9369, lon: 7.8668, ele: 4634 }, 115],
    ['Ljubljana (Burgberg): Triglav', { lat: 46.049, lon: 14.5086 }, { lat: 46.3783, lon: 13.8367, ele: 2864 }, 63],
    ['Zermatt: Matterhorn', { lat: 46.0207, lon: 7.7491 }, { lat: 45.9763, lon: 7.6586, ele: 4478 }, 8.6],
  ] as const) {
    it(`${name} in ${km} km sichtbar`, async () => {
      const { sampler, horizon } = await horizonFor('de', at);
      const view = targetVisibility(sampler, at, horizon.observerHeight, summit);
      expect(view.visible).toBe(true);
      expect(Math.abs(view.distance / 1000 - km)).toBeLessThan(1);
    }, 20_000);
  }
});
