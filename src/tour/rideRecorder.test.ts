import { describe, expect, it } from 'vitest';
import type { LocationReading } from '../sensors/location';
import { parseGpx, writeGpx } from './gpx';
import { RideRecorder } from './rideRecorder';
import { TourStore } from './tourStore';
import { TourGeometry } from './tour';

function storage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    key: (i) => [...values.keys()][i] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: (key) => { values.delete(key); },
    clear: () => { values.clear(); },
  };
}

const start = Date.UTC(2026, 6, 17, 8);
const fix = (offset: number, dist: number, accuracy = 8): LocationReading => ({
  lat: 47.48, lon: 11.12 + dist * .000015, altitude: 700, altitudeAccuracy: 10, timestamp: start + offset, accuracy,
});

describe('ride recording', () => {
  it('keeps only usable fixes and saves separate segments through a pause and reload', () => {
    const drive = storage();
    let ride = new RideRecorder(drive);
    const guide = 'tour:guide';
    expect(ride.push(fix(0, 0))).toBe(false);
    ride.resume(guide, start);
    expect(ride.push(fix(0, 0))).toBe(true);
    expect(ride.push(fix(900, 0))).toBe(false);
    expect(ride.push(fix(3_000, 4))).toBe(false);
    expect(ride.push(fix(5_000, 99, 150))).toBe(false);
    expect(ride.push(fix(7_000, 25))).toBe(true);
    ride.pause();
    expect(ride.push(fix(10_000, 30))).toBe(false);
    ride = new RideRecorder(drive);
    expect(ride.draft?.guide).toBe(guide);
    expect(ride.recording).toBe(false);
    ride.resume(null, start + 80_000);
    ride.push(fix(80_000, 200));
    ride.push(fix(90_000, 220));
    const points = ride.draft!.points;
    expect(points.map((point) => point.segment)).toEqual([0, 0, 1, 1]);
    expect(ride.distance).toBeLessThan(60);
    expect(ride.canSave).toBe(true);
    const gpx = writeGpx('Probefahrt', points, { timestamps: true, breaks: new Set([2]) });
    expect(gpx.match(/<trkseg>/g)).toHaveLength(2);
    expect(parseGpx(gpx).points.map((point) => point.time)).toEqual(points.map((point) => point.time));
  });

  it('records short motion when GPS reports speed and keeps stationary jitter out', () => {
    const ride = new RideRecorder(storage());
    ride.resume(null, start);
    expect(ride.push(fix(-3_000, 0))).toBe(false);
    expect(ride.push(fix(-1_000, 0))).toBe(true);
    expect(ride.push({ ...fix(2_000, 3.5), speed: 0 })).toBe(false);
    expect(ride.push({ ...fix(2_000, 3.5), speed: 1.8 })).toBe(true);
    expect(ride.distance).toBeGreaterThan(3);
    expect(ride.canSave).toBe(false);
    expect(ride.push({ ...fix(4_000, 7), speed: 1.8 })).toBe(true);
    expect(ride.canSave).toBe(true);

    ride.pause();
    ride.resume(null, start + 50_000);
    expect(ride.push(fix(45_000, 30))).toBe(false);
    expect(ride.push(fix(49_000, 32))).toBe(true);
    expect(ride.draft!.points.at(-1)?.breakBefore).toBe(true);
  });

  it('can retry storing a ride under the same id without replacing the planned tour', () => {
    const drive = storage();
    const tours = new TourStore(drive);
    const points = [fix(0, 0), fix(10_000, 30)].map(({ lat, lon, timestamp, altitude }) => ({ lat, lon, time: timestamp, ele: altitude ?? null }));
    const guide = tours.add({ name: 'Plan', points }).tour;
    const id = 'tour:fahrt-1';
    tours.add({ name: 'Fahrt', points }, '', new Date(start), id);
    tours.add({ name: 'Fahrt', points }, '', new Date(start), id);
    expect(new TourStore(drive).list().map((tour) => tour.id)).toEqual([id, guide.id]);
    expect(tours.get(id)?.times?.start).toBe(start);
  });

  it('keeps the gap out of the distance and climb after storing or re-importing the ride', () => {
    const drive = storage();
    const ride = new RideRecorder(drive);
    ride.resume(null, start);
    ride.push(fix(0, 0));
    ride.push(fix(7_000, 30));
    ride.pause();
    ride.resume(null, start + 80_000);
    ride.push({ ...fix(80_000, 3_900), altitude: 900 });
    ride.push({ ...fix(87_000, 3_930), altitude: 900 });
    const draft = ride.draft!;
    const store = new TourStore(drive);
    store.add({ name: 'Fahrt', points: draft.points }, '', new Date(start), draft.id);
    const stored = new TourStore(drive).get(draft.id)!;
    const exported = parseGpx(writeGpx('Fahrt', stored.points));
    const reimported = store.add(exported).tour;
    for (const tour of [stored, reimported]) {
      const geometry = new TourGeometry(tour.points);
      expect(tour.points.map((point) => point.breakBefore)).toEqual([undefined, undefined, true, undefined]);
      expect(geometry.length).toBeCloseTo(ride.distance, -1);
      expect(geometry.ascent).toBe(0);
      expect(geometry.locate(fix(0, 1_500).lat, fix(0, 1_500).lon)!.offset).toBeGreaterThan(1_000);
    }
    expect(stored.times?.along.at(-1)).toBeCloseTo(ride.distance, -1);
  });
});
