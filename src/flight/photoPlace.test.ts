import { describe, expect, it } from 'vitest';
import type { TrackPoint } from '../tour/gpx';
import { prepareTour, TourGeometry } from '../tour/tour';
import type { PhotoTime } from './exif';
import { placePhoto, type PhotoClues } from './photoPlace';

const T0 = Date.UTC(2026, 6, 5, 8, 0, 0);
const MINUTE = 60_000;
const STEP = 0.0001; // about 11.1 m north

/**
 * Out and back from Garmisch: 2.2 km north in 30 minutes, 10 minutes at the top, back on a path 30 m
 * further east in 30 minutes. A point every 10 s.
 */
function outAndBack(): TrackPoint[] {
  const points: TrackPoint[] = [];
  for (let i = 0; i <= 180; i += 1) points.push({ lat: 47.49 + i * 200 * STEP / 180, lon: 11.1, ele: 700 + i, time: T0 + i * 10_000 });
  points.push({ lat: 47.49 + 200 * STEP, lon: 11.1004, ele: 880, time: T0 + 40 * MINUTE });
  for (let i = 1; i <= 180; i += 1) points.push({ lat: 47.49 + (180 - i) * 200 * STEP / 180, lon: 11.1004, ele: 880 - i, time: T0 + 40 * MINUTE + i * 10_000 });
  return points;
}

const prepared = prepareTour(outAndBack());
const geometry = new TourGeometry(prepared.points);
const profile = prepared.times!;
const OUT = 200 * STEP * 111_320; // the way up, about 2226 m

const at = (minutes: number, source: PhotoTime['source'] = 'offset'): PhotoTime => ({ time: T0 + minutes * MINUTE, source });
const where = (north: number, east = 0) => ({ lat: 47.49 + north / 111_320, lon: 11.1 + east / (111_320 * Math.cos(47.49 * Math.PI / 180)) });
const place = (clues: Partial<PhotoClues>, withTimes = true) => placePhoto({ time: null, position: null, ...clues }, geometry, withTimes ? profile : null);

describe('placing a photo on the tour', () => {
  it('is sure where time and place agree, and uses the time to preserve chronology', () => {
    const result = place({ time: at(15), position: where(1_150, 10) });
    expect(result.certainty).toBe('sicher');
    expect(result.reason).toBe('Zeit und Ort passen');
    expect(result.along).toBeCloseTo(OUT / 2, -1);
  });

  it('lets the time decide which passage of an out-and-back tour it was', () => {
    // 1 km up, 30 m east of the way up: on the way back, an hour into the tour.
    const back = place({ time: at(55), position: where(1_000, 30) });
    expect(back.certainty).toBe('sicher');
    expect(back.along!).toBeGreaterThan(OUT + 1_000);
    const up = place({ time: at(14), position: where(1_000, 5) });
    expect(up.along!).toBeLessThan(OUT);
  });

  it('is unsure about a place the tour passes twice without a time', () => {
    const result = place({ position: where(1_000, 15) });
    expect(result.certainty).toBe('unsicher');
    expect(result.reason).toBe('Die Tour kommt hier mehrmals vorbei');
  });

  it('is sure about a place passed once, also without times in the tour', () => {
    // The top: one passage (both ways meet there).
    const result = place({ position: where(OUT - 10, 15) }, false);
    expect(result.certainty).toBe('sicher');
    expect(result.reason).toBe('Ort passt');
  });

  it('is unsure about a view from beside the way, and places nothing far away', () => {
    const beside = place({ position: where(OUT - 10, 200) }, false);
    expect(beside.certainty).toBe('unsicher');
    expect(beside.reason).toMatch(/^Ort passt, \d+ m neben der Tour$/);
    const far = place({ position: where(OUT + 5_000) }, false);
    expect(far).toEqual({ along: null, certainty: 'keine', reason: '5 km von der Tour entfernt aufgenommen' });
    // Far away in whole kilometres.
    expect(place({ position: { lat: 52.52, lon: 13.4 } }, false).reason).toMatch(/^\d{3} km von der Tour entfernt aufgenommen$/);
  });

  it('places by time alone, sure only with the zone from the photo', () => {
    const sure = place({ time: at(15) });
    expect(sure.certainty).toBe('sicher');
    expect(sure.along).toBeCloseTo(OUT / 2, -2);
    // The rest at the top: there for ten minutes.
    expect(place({ time: at(35) }).along).toBeCloseTo(geometry.locate(47.49 + 200 * STEP, 11.1002)!.along, -2);
    expect(place({ time: at(15, 'zone') })).toMatchObject({ certainty: 'unsicher', reason: 'Zeit passt, Zeitzone geschätzt' });
    expect(place({ time: at(15, 'filename') })).toMatchObject({ certainty: 'unsicher', reason: 'Geschätzte Zeit aus Dateiname' });
  });

  it('places photos before the start and after the finish according to capture time', () => {
    expect(place({ time: at(-10) })).toMatchObject({ along: 0, certainty: 'unsicher', reason: 'Kurz vor dem Start aufgenommen' });
    expect(place({ time: at(80) })).toMatchObject({ along: geometry.length, afterTour: { position: null } });
    expect(place({ time: at(-120) })).toEqual({ along: 0, certainty: 'unsicher', reason: 'Vor dem Start aufgenommen' });
  });

  it('suggests the finish for an evening photo near the start, after a morning tour on the same day', () => {
    const time = at(9 * 60 + 13);
    const finish = { along: geometry.length, certainty: 'unsicher', reason: 'Nach Tourende aufgenommen' };
    expect(place({ time, position: where(0) })).toEqual({ ...finish, afterTour: { position: where(0) } });
    expect(place({ time })).toEqual({ ...finish, afterTour: { position: null } });
    expect(place({ time, position: where(OUT + 5_000) }).afterTour?.position).toEqual(where(OUT + 5_000));
  });

  it('also appends a selected photo taken on the following local day', () => {
    const time = at(14 * 60 + 1);
    expect(place({ time, position: where(0) })).toEqual({
      along: geometry.length,
      certainty: 'unsicher',
      reason: 'Nach Tourende aufgenommen',
      afterTour: { position: where(0) },
    });
  });

  it('preserves the ordering of capture times when GPS disagrees', () => {
    // A camera clock an hour off: the time says the way back, the place says the way up only.
    const result = place({ time: at(55), position: where(500, -40) });
    expect(result.certainty).toBe('unsicher');
    expect(result.reason).toBe('Aufnahmezeit verwendet, Ort weicht ab');
    expect(result.along!).toBeGreaterThan(OUT);
  });

  it('says what is missing when nothing fits', () => {
    expect(place({})).toEqual({ along: null, certainty: 'keine', reason: 'Foto ohne Zeit und Ort' });
    expect(place({ time: at(15) }, false)).toEqual({ along: null, certainty: 'keine', reason: 'Die Tour hat keine Zeiten, das Foto keinen Ort' });
    expect(place({ time: at(15), position: where(OUT + 5_000) })).toMatchObject({ certainty: 'unsicher', reason: 'Zeit passt, aber Ort 5 km entfernt' });
  });
});
