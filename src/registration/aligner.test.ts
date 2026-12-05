import { describe, expect, it } from 'vitest';
import { computeHorizon, skylineAt, type HorizonProfile } from '../terrain/horizonProfile';
import { syntheticTerrain } from '../terrain/synthetic.testutil';
import { project, unproject, focalFromLongSideFov, type Intrinsics, type Pose } from '../render/projection';
import { extractSkyline } from '../vision/skyline';
import { alignSkyline } from './aligner';
import { OffsetFilter } from './offsetFilter';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WIDTH = 320;
const HEIGHT = 240;
const intrinsics: Intrinsics = { focal: focalFromLongSideFov(WIDTH, 64), cx: WIDTH / 2, cy: HEIGHT / 2 };

function buildHorizon(hard = false): HorizonProfile {
  const random = rng(7);
  const mountains = Array.from({ length: 60 }, () => {
    const angle = random() * Math.PI * 2;
    // hard: near, high mountains whose skyline often leaves the frame
    const distance = hard ? 3_000 + random() * 27_000 : 5_000 + random() * 25_000;
    return { east: Math.sin(angle) * distance, north: Math.cos(angle) * distance, height: hard ? 500 + random() * 1_700 : 300 + random() * 1_200, sigma: 400 + random() * 1_100 };
  });
  return computeHorizon(syntheticTerrain(mountains), { lat: 47, lon: 11 }, { maxDistance: 45_000, maxTerrainHeight: 4_000 });
}

/** Sky above the DEM skyline, textured ground below; optional foreground blocks and noise. */
function renderFrame(horizon: HorizonProfile, pose: Pose, seed: number, occluded: number, noise = 8): Uint8ClampedArray {
  const random = rng(seed);
  const rgba = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  const skylineY = new Float32Array(WIDTH);
  for (let x = 0; x < WIDTH; x += 1) {
    const { azimuth } = unproject(pose, intrinsics, x, HEIGHT / 2);
    skylineY[x] = project(pose, intrinsics, azimuth, skylineAt(horizon, azimuth)).y;
  }
  // Foreground blocks (trees) covering the requested share of columns, rising above the skyline.
  const blocked = new Float32Array(WIDTH).fill(Infinity);
  let covered = 0;
  while (covered < occluded * WIDTH) {
    const width = Math.min(Math.round(10 + random() * 30), Math.ceil(occluded * WIDTH - covered));
    const start = Math.floor(random() * (WIDTH - width + 1));
    const top = Math.max(0, Math.min(...Array.from(skylineY.subarray(start, start + width))) - 15 - random() * 40);
    for (let x = start; x < start + width; x += 1) {
      if (blocked[x] === Infinity) covered += 1;
      blocked[x] = Math.min(blocked[x], top + 6 * Math.sin(x * 0.7));
    }
  }
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const p = (y * WIDTH + x) * 4;
      const n = () => (random() - 0.5) * 2 * noise;
      const isGround = y >= skylineY[x] || y >= blocked[x];
      if (isGround) {
        const texture = (random() - 0.5) * 50;
        const shade = y >= blocked[x] && y < skylineY[x] ? 50 : 95;
        rgba[p] = shade + texture + n();
        rgba[p + 1] = shade + 12 + texture + n();
        rgba[p + 2] = shade - 10 + texture + n();
      } else {
        rgba[p] = 120 + y * 0.2 + n();
        rgba[p + 1] = 165 + y * 0.15 + n();
        rgba[p + 2] = 220 + n();
      }
      rgba[p + 3] = 255;
    }
  }
  return rgba;
}

describe('Skyline-Abgleich (synthetisch)', () => {
  const horizon = buildHorizon();

  it('findet die Bild-Skyline bei klarer Sicht', () => {
    const truth = { heading: 200, pitch: 2, roll: 0 };
    const skyline = extractSkyline(renderFrame(horizon, truth, 1, 0), WIDTH, HEIGHT);
    expect(skyline.coverage).toBeGreaterThan(0.8);
    const { azimuth } = unproject(truth, intrinsics, 160, HEIGHT / 2);
    expect(Math.abs(skyline.y[160] - project(truth, intrinsics, azimuth, skylineAt(horizon, azimuth)).y)).toBeLessThan(2);
  });

  it('holt Heading ±8°, Pitch/Roll ±1° bei 20 % Verdeckung und Rauschen zurück (Median ≤ 0,3°)', () => {
    const random = rng(42);
    const errors: number[] = [];
    let accepted = 0;
    const cases = 12;
    for (let i = 0; i < cases; i += 1) {
      const truth = { heading: random() * 360, pitch: (random() - 0.5) * 4, roll: (random() - 0.5) * 2 };
      const prior = {
        heading: truth.heading + (random() - 0.5) * 16,
        pitch: truth.pitch + (random() - 0.5) * 2,
        roll: truth.roll + (random() - 0.5) * 2,
      };
      const skyline = extractSkyline(renderFrame(horizon, truth, 100 + i, 0.2), WIDTH, HEIGHT);
      const result = alignSkyline(horizon, skyline, intrinsics, prior);
      if (!result.ok) {
        console.info(`abgelehnt: ${result.reason}, sharp ${result.sharpness.toFixed(2)}, cost ${result.cost.toFixed(2)}, amb ${result.ambiguity.toFixed(2)}, inl ${result.inliers.toFixed(2)}, cov ${result.coverage.toFixed(2)}, err ${(((result.pose.heading - truth.heading + 540) % 360) - 180).toFixed(2)}`);
        continue;
      }
      accepted += 1;
      errors.push(Math.abs(((result.pose.heading - truth.heading + 540) % 360) - 180));
    }
    errors.sort((a, b) => a - b);
    const median = errors[Math.floor(errors.length / 2)];
    console.info(`Abgleich: ${accepted}/${cases} akzeptiert, Heading-Fehler Median ${median?.toFixed(3)}°, max ${errors.at(-1)?.toFixed(3)}°`);
    expect(accepted).toBeGreaterThanOrEqual(cases * 0.75);
    expect(median).toBeLessThanOrEqual(0.3);
    expect(errors.at(-1)!).toBeLessThan(1);
  });

  it('rastet in schwierigem Gelände nie mehr als 1° daneben ein', () => {
    const hard = buildHorizon(true);
    const random = rng(4242);
    let worst = 0;
    for (let i = 0; i < 20; i += 1) {
      const truth = { heading: random() * 360, pitch: (random() - 0.5) * 4, roll: (random() - 0.5) * 2 };
      const prior = { heading: truth.heading + (random() - 0.5) * 16, pitch: truth.pitch + (random() - 0.5) * 2, roll: truth.roll + (random() - 0.5) * 2 };
      const result = alignSkyline(hard, extractSkyline(renderFrame(hard, truth, 300 + i, 0.2), WIDTH, HEIGHT), intrinsics, prior);
      if (result.ok) worst = Math.max(worst, Math.abs(((result.pose.heading - truth.heading + 540) % 360) - 180));
    }
    expect(worst).toBeLessThan(1);
    // Zwanzig volle Abgleiche: lokal knapp 3 s, auf dem CI-Rechner neben den anderen Dateien bis gut 5 s.
  }, 20_000);

  it('meldet bei 100 % Verdeckung keine Konfidenz', () => {
    const truth = { heading: 120, pitch: 0, roll: 0 };
    const skyline = extractSkyline(renderFrame(horizon, truth, 5, 1), WIDTH, HEIGHT);
    const result = alignSkyline(horizon, skyline, intrinsics, { heading: 125, pitch: 0, roll: 0 });
    expect(result.ok).toBe(false);
  });

  it('meldet bei einfarbigem Bild (Nebel) keine Konfidenz', () => {
    const fog = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(200);
    const skyline = extractSkyline(fog, WIDTH, HEIGHT);
    expect(skyline.coverage).toBe(0);
    expect(alignSkyline(horizon, skyline, intrinsics, { heading: 0, pitch: 0, roll: 0 }).ok).toBe(false);
  });
});

describe('Offset-Filter', () => {
  it('rastet erst nach drei übereinstimmenden Messungen ein', () => {
    const filter = new OffsetFilter();
    expect(filter.push({ heading: 5, pitch: 1, roll: 0 }, 0)).toBe(false);
    expect(filter.push({ heading: 5.2, pitch: 1.1, roll: 0 }, 500)).toBe(false);
    expect(filter.push({ heading: 5.1, pitch: 1, roll: 0 }, 1_000)).toBe(true);
    expect(filter.isLocked(1_000)).toBe(true);
    expect(filter.offset.heading).toBeCloseTo(5.1, 6);
  });

  it('ignoriert einen Ausreißer und verliert die Verriegelung nach Timeout', () => {
    const filter = new OffsetFilter();
    [0, 500, 1_000].forEach((t) => filter.push({ heading: 2, pitch: 0, roll: 0 }, t));
    expect(filter.push({ heading: 12, pitch: 0, roll: 0 }, 1_500)).toBe(false);
    expect(filter.offset.heading).toBeCloseTo(2, 6);
    expect(filter.isLocked(20_000)).toBe(false);
  });
});
