import { describe, expect, it } from 'vitest';
import { gpxTime, parseGpx, type TrackPoint } from './gpx';
import { prepareTour } from './tour';
import { alongAtTime, decodeProfile, encodeProfile, profileSpan, simplifyProfile, timeAtAlong, type TimeProfile } from './timeProfile';
import { decodeTour, encodeTour, TourStore } from './tourStore';

const T0 = Date.UTC(2026, 11, 5, 8, 0, 0);

/**
 * A recorded walk north from Garmisch: a point every 10 s and about 11.1 m, with a rest of 20 minutes
 * at point `rest` (the recorder repeats the same place, as many do).
 */
function walk(n: number, rest = -1): TrackPoint[] {
  const points: TrackPoint[] = [];
  let time = T0;
  for (let i = 0; i < n; i += 1) {
    points.push({ lat: 47.49 + i * 0.0001, lon: 11.1, ele: 700 + i, time });
    time += 10_000;
    if (i === rest) {
      for (let k = 0; k < 120; k += 1) {
        points.push({ lat: 47.49 + i * 0.0001 + (k % 2 ? 0.000004 : -0.000004), lon: 11.1, ele: 700 + i, time });
        time += 10_000;
      }
    }
  }
  return points;
}

function gpxWith(times: (string | null)[]): string {
  const points = times.map((time, i) => `<trkpt lat="${47.49 + i * 0.001}" lon="11.1"><ele>700</ele>${time === null ? '' : `<time>${time}</time>`}</trkpt>`);
  return `<gpx version="1.1"><trk><trkseg>${points.join('')}</trkseg></trk></gpx>`;
}

describe('times in GPX', () => {
  it('reads UTC, fractions and offsets, and nothing else', () => {
    expect(gpxTime('2026-07-18T09:12:31.834Z')).toBe(Date.UTC(2026, 6, 18, 9, 12, 31, 834));
    expect(gpxTime(' 2026-07-18T11:12:31+02:00 ')).toBe(Date.UTC(2026, 6, 18, 9, 12, 31));
    expect(gpxTime('2026-12-05T12:00:00-0230')).toBe(Date.UTC(2026, 11, 5, 14, 30));
    // Without a zone GPX means UTC.
    expect(gpxTime('2026-12-05T08:00:00')).toBe(T0);
    for (const bad of ['', 'gestern', '2026-13-05T08:00:00Z', '2026-12-05 08:00', '1980-01-06T00:00:00Z']) expect(gpxTime(bad)).toBeNull();
    expect(gpxTime(undefined)).toBeNull();
  });

  it('keeps times per point, also where only some points have one', () => {
    const parsed = parseGpx(gpxWith(['2026-12-05T08:00:00Z', null, '2026-12-05T08:05:00Z']));
    expect(parsed.points.map((p) => p.time)).toEqual([T0, undefined, T0 + 300_000]);
  });

  it('remembers how long a recorder stood at the same place', () => {
    const text = `<gpx><trk><trkseg>
      <trkpt lat="47.49" lon="11.1"><time>2026-12-05T08:00:00Z</time></trkpt>
      <trkpt lat="47.49" lon="11.1"><time>2026-12-05T08:10:00Z</time></trkpt>
      <trkpt lat="47.49" lon="11.1"><time>2026-12-05T08:20:00Z</time></trkpt>
      <trkpt lat="47.491" lon="11.1"><time>2026-12-05T08:21:00Z</time></trkpt>
    </trkseg></trk></gpx>`;
    const parsed = parseGpx(text);
    expect(parsed.points).toHaveLength(2);
    expect(parsed.points[0]).toMatchObject({ time: T0, until: T0 + 1_200_000 });
  });
});

describe('time profile', () => {
  it('is null for planned routes and for times that are no tour', () => {
    expect(prepareTour(walk(50).map(({ lat, lon, ele }) => ({ lat, lon, ele }))).times).toBeNull();
    // 30 seconds are no tour to place photos on.
    expect(prepareTour(walk(4)).times).toBeNull();
  });

  it('knows where the tour was at any time and keeps a rest the simplified track drops', () => {
    const { points, times } = prepareTour(walk(200, 100));
    // A straight line: two points are left of the track, but the profile keeps the rest.
    expect(points).toHaveLength(2);
    expect(times).not.toBeNull();
    const profile = times!;
    expect(profile.seconds.length).toBeLessThan(10);
    const restAt = 100 * 11.132;
    // During the 20 minutes at point 100 the tour stays there.
    for (const minutes of [17, 20, 25, 36]) expect(alongAtTime(profile, T0 + minutes * 60_000).along).toBeCloseTo(restAt, -1);
    // Before it the walk goes on steadily.
    expect(alongAtTime(profile, T0 + 500_000).along).toBeCloseTo(50 * 11.132, -1);
    expect(alongAtTime(profile, T0 + 500_000).outside).toBe(0);
    // Just before the rest the time goes on with the walk; past the end there is none.
    expect(timeAtAlong(profile, restAt - 5)! - T0).toBeCloseTo(995_000, -4);
    expect(timeAtAlong(profile, points.length ? profile.along.at(-1)! + 1 : 0)).toBeNull();
  });

  it('says how far a time lies before the start or after the end', () => {
    const profile = prepareTour(walk(100)).times!;
    const { from, to } = profileSpan(profile);
    expect(from).toBe(T0);
    expect(to).toBe(T0 + 990_000);
    expect(alongAtTime(profile, T0 - 60_000)).toEqual({ along: 0, outside: -60_000 });
    const after = alongAtTime(profile, to + 120_000);
    expect(after.outside).toBe(120_000);
    expect(after.along).toBe(profile.along.at(-1));
  });

  it('leaves out a clock that jumps back and never goes backwards on the way', () => {
    const points = walk(60);
    points[30] = { ...points[30], time: T0 - 3_600_000 };
    points[40] = { ...points[40], lat: points[38].lat };
    const profile = prepareTour(points).times!;
    for (let i = 1; i < profile.seconds.length; i += 1) {
      expect(profile.seconds[i]).toBeGreaterThanOrEqual(profile.seconds[i - 1]);
      expect(profile.along[i]).toBeGreaterThanOrEqual(profile.along[i - 1]);
    }
    expect(profile.start).toBe(T0);
  });

  it('stays below its point limit', () => {
    const zigzag: TimeProfile = { start: T0, seconds: Array.from({ length: 5_000 }, (_, i) => i * 10), along: Array.from({ length: 5_000 }, (_, i) => i * 10 + (i % 2) * 40) };
    expect(simplifyProfile(zigzag, 500).seconds.length).toBeLessThanOrEqual(500);
  });

  it('is stored as whole numbers and read back the same', () => {
    const profile = prepareTour(walk(200, 100)).times!;
    const stored = encodeProfile(profile);
    expect(stored.every((n) => Number.isInteger(n))).toBe(true);
    expect(decodeProfile(stored)).toEqual(profile);
    for (const bad of [null, 'x', [1, 2, 3], [1, 2, 3, 4, 5], [100, 0, -5, 3], [100, 0, 5, 1.5], [0, 0, 5, 5]]) expect(decodeProfile(bad)).toBeNull();
  });
});

describe('stored tours with times', () => {
  it('keeps the times with the tour in this browser', () => {
    const memory = new Map<string, string>();
    const storage = { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v), removeItem: (k: string) => void memory.delete(k) };
    const store = new TourStore(storage);
    const { tour } = store.add({ name: 'Rast', points: walk(200, 100) });
    expect(tour.times).toBeTruthy();
    const again = new TourStore(storage).get(tour.id)!;
    expect(again.times).toEqual(tour.times);
  });

  it('still reads tours stored before 0.30, without times', () => {
    // Stored by 0.29: no field t.
    const old = { id: 'tour:alt', name: 'Alt', created: '2026-11-01T10:00:00.000Z', h: true, d: [4749000, 1110000, 7000, 10, 0, 10, 10, 0, 10] };
    const tour = decodeTour(old);
    expect(tour.points).toHaveLength(3);
    expect(tour.times).toBeUndefined();
    expect(encodeTour(tour)).toEqual(old);
  });

  it('keeps a tour whose stored times do not read, without them', () => {
    const tour = decodeTour({ id: 'tour:kaputt', name: 'K', created: '2026-11-01T10:00:00.000Z', h: false, d: [4749000, 1110000, 10, 0], t: [1, 2, 3] });
    expect(tour.points).toHaveLength(2);
    expect(tour.times).toBeUndefined();
  });
});

describe('times stay on this device', () => {
  it('go neither into a link or QR code nor into a GPX file passed on', async () => {
    const { tourCode, decodeTourBytes, fromBase32 } = await import('../share/shareLink');
    const { writeGpx } = await import('./gpx');
    const raw = walk(200, 100);
    const { points, times } = prepareTour(raw);
    expect(times).not.toBeNull();
    const tour = { id: 'tour:x', name: 'Rast', created: '2026-12-05T00:00:00.000Z', points, times };
    const code = tourCode(tour, 2_000)!;
    const withoutTimes = tourCode({ name: tour.name, points }, 2_000)!;
    expect(code.code).toBe(withoutTimes.code);
    const shared = decodeTourBytes(fromBase32(code.code)!)!;
    expect(Object.keys(shared)).toEqual(['name', 'points']);
    expect(shared.points.every((p) => !('time' in p))).toBe(true);
    // Even the raw points with their times write no time.
    expect(writeGpx('Rast', raw)).not.toMatch(/<time>|2026-12-05T/);
  });
});
