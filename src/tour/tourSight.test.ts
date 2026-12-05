import { describe, expect, it } from 'vitest';
import { haversineDistance } from '../geo/distance';
import { tourCameraPieces, type CameraTour } from '../render/tourCamera';
import { pathSight, PATH_NEAR } from '../terrain/pathSight';
import { syntheticTerrain } from '../terrain/synthetic.testutil';
import { TourGeometry, type TourPoint } from './tour';
import { sightSamples, SIGHT_RANGE } from './tourSight';

const M_PER_LAT = 111_195;
const north = (metres: number) => metres / M_PER_LAT;

/** 60 km straight north from (47, 11), one point every 100 m. */
const longTour = new TourGeometry(Array.from({ length: 601 }, (_, i): TourPoint => ({ lat: 47 + north(i * 100), lon: 11, ele: 500 })));

describe('tour points for the camera image', () => {
  it('takes dense steps near you and sparse ones far away, and nothing beyond the range', () => {
    const here = { lat: 47, lon: 11 };
    const samples = sightSamples(longTour, here);
    expect(samples.count).toBeGreaterThan(100);
    expect(samples.count).toBeLessThan(600);
    const step = (i: number) => samples.along[i + 1] - samples.along[i];
    expect(step(0)).toBeCloseTo(8, 0);
    const far = Array.from(samples.along).findIndex((along) => along > 20_000);
    expect(step(far)).toBeGreaterThan(200);
    const last = { lat: samples.lat[samples.count - 1], lon: samples.lon[samples.count - 1] };
    expect(haversineDistance(here, last)).toBeLessThanOrEqual(SIGHT_RANGE);
    expect(samples.start[0]).toBe(1);
    expect(Array.from(samples.start).slice(1).every((value) => value === 0)).toBe(true);
  });

  it('starts a new piece where the tour comes back into range', () => {
    // Out 60 km and back: seen from the start, the far end is out of range.
    const back = new TourGeometry([...longTour.points, ...[...longTour.points].reverse().slice(1)]);
    const samples = sightSamples(back, { lat: 47, lon: 11 });
    const starts = Array.from(samples.start).map((value, i) => (value ? i : -1)).filter((i) => i >= 0);
    expect(starts).toHaveLength(2);
    expect(samples.along[starts[1]]).toBeGreaterThan(90_000);
    expect(sightSamples(longTour, { lat: 48, lon: 13 }).count).toBe(0);
  });

  it('keeps a tour that winds around you within the limit', () => {
    const zigzag = new TourGeometry(Array.from({ length: 4_000 }, (_, i): TourPoint => ({ lat: 47 + north((i % 2) * 2_000), lon: 11 + i * 0.000_02, ele: null })));
    expect(sightSamples(zigzag, { lat: 47.009, lon: 11.04 }, SIGHT_RANGE, 1_000).count).toBeLessThanOrEqual(1_000);
  });
});

describe('tour seen through the terrain', () => {
  // A ridge 3 km north of the observer, 300 m high: the way up its face is in sight, the far side hidden.
  const terrain = syntheticTerrain([{ east: 0, north: 3_000, height: 300, sigma: 400 }]);
  const distances = [5, 500, 2_000, 2_700, 3_600, 4_500];
  const lat = Float64Array.from(distances, (d) => 47 + north(d));
  const lon = Float64Array.from(distances, () => 11);
  const sight = pathSight(terrain, { lat: 47, lon: 11 }, 501.6, lat, lon);

  it('marks what the ridge hides', () => {
    expect(Array.from(sight.visible)).toEqual([0, 1, 1, 1, 0, 0]);
    expect(sight.distance[1]).toBeCloseTo(500, -1);
    expect(sight.bearing[2]).toBeCloseTo(0, 3);
  });

  it('lays the line on the ground and leaves out the spot under your feet', () => {
    expect(distances[0]).toBeLessThan(PATH_NEAR);
    expect(sight.elevation[0]).toBeNaN();
    // 500 m away on flat ground, 1.6 m below the eye.
    expect(sight.elevation[1]).toBeCloseTo((Math.atan2(-1.6, 500) * 180) / Math.PI, 2);
    expect(sight.elevation[3]).toBeGreaterThan(sight.elevation[2]);
  });
});

describe('tour in the camera image', () => {
  const tour: CameraTour = {
    along: [0, 100, 200, 300, 400],
    start: [1, 0, 0, 1, 0],
    bearing: [0, 0, 0, 0, 0],
    elevation: [-2, -1, 0, 1, 2],
    distance: [100, 200, 2_000, 3_000, 9_000],
    visible: [1, 1, 0, 0, 0],
    done: 120,
  };
  const intrinsics = { focal: 500, cx: 200, cy: 400 };

  it('splits the line where the sight changes and where a new piece starts', () => {
    const pieces = tourCameraPieces(tour, { heading: 0, pitch: 0, roll: 0 }, intrinsics, 400, 800);
    // 0–1 visible, 1–2 half visible and half hidden; 2–3 is the gap; 3–4 hidden.
    expect(pieces.map((piece) => piece.visible)).toEqual([true, true, false, false]);
    expect(pieces[0]).toMatchObject({ x0: 200, behind: true, size: 0 });
    expect(pieces[1].behind).toBe(false);
    expect(pieces[1].y1).toBeCloseTo(pieces[2].y0, 6);
    expect(pieces[3].size).toBe(3);
    expect(pieces[0].y0).toBeGreaterThan(pieces[3].y1);
  });

  it('draws nothing when you look the other way', () => {
    expect(tourCameraPieces(tour, { heading: 180, pitch: 0, roll: 0 }, intrinsics, 400, 800)).toHaveLength(0);
  });
});
