import { describe, expect, it } from 'vitest';
import { PHOTO_MOMENT, photoTimeline } from './photoTimeline';

const { brake, hold } = PHOTO_MOMENT;

describe('photoTimeline', () => {
  it('is the plain flight without photos', () => {
    const line = photoTimeline(30, []);
    expect(line.duration).toBe(30);
    for (const t of [0, 7.5, 30]) {
      expect(line.clockAt(t)).toBeCloseTo(t);
      expect(line.timeAt(t)).toBeCloseTo(t);
      expect(line.momentAt(t)).toBeNull();
    }
  });

  it('brakes, holds at the photo and moves off again', () => {
    const line = photoTimeline(30, [10]);
    expect(line.duration).toBeCloseTo(30 + brake + hold);
    const start = 10 - brake / 2;
    expect(line.clockAt(start - 1)).toBeCloseTo(start - 1);
    expect(line.clockAt(start + brake)).toBeCloseTo(10);
    expect(line.clockAt(start + brake + hold / 2)).toBe(10);
    expect(line.clockAt(start + 2 * brake + hold)).toBeCloseTo(10 + brake / 2);
    expect(line.clockAt(line.duration)).toBeCloseTo(30);
    // Smooth: never backwards, never faster than the flight itself.
    let last = 0;
    for (let t = 0; t <= line.duration; t += 0.01) {
      const clock = line.clockAt(t);
      expect(clock).toBeGreaterThanOrEqual(last - 1e-9);
      expect(clock - last).toBeLessThanOrEqual(0.01 + 1e-9);
      last = clock;
    }
  });

  it('shows the photo fully while holding, not before or after', () => {
    const line = photoTimeline(30, [10]);
    const start = 10 - brake / 2;
    expect(line.momentAt(start - 0.5)).toBeNull();
    expect(line.momentAt(start + 0.1)).toBeNull();
    const held = line.momentAt(start + brake + 1)!;
    expect(held.index).toBe(0);
    expect(held.weight).toBe(1);
    expect(held.progress).toBeGreaterThan(0.3);
    expect(line.momentAt(start + 2 * brake + hold + 0.1)).toBeNull();
    const fading = line.momentAt(start + brake * 0.8)!;
    expect(fading.weight).toBeGreaterThan(0);
    expect(fading.weight).toBeLessThan(1);
  });

  it('finds the show time for a point of the flight, at a photo the start of the hold', () => {
    const line = photoTimeline(30, [10, 20]);
    for (const clock of [3, 9.5, 10, 10.5, 15, 25]) expect(line.clockAt(line.timeAt(clock))).toBeCloseTo(clock, 6);
    expect(line.momentAt(line.timeAt(10))!.weight).toBe(1);
    expect(line.timeAt(25)).toBeCloseTo(25 + 2 * (brake + hold));
  });

  it('keeps the order of the list and gives photos at the same place a stop each', () => {
    const line = photoTimeline(30, [12, 12, 0]);
    expect(line.duration).toBeCloseTo(30 + 3 * (brake + hold));
    const seen: number[] = [];
    for (let t = 0; t <= line.duration; t += 0.05) {
      const moment = line.momentAt(t);
      if (moment && moment.weight === 1 && seen.at(-1) !== moment.index) seen.push(moment.index);
    }
    expect(seen).toEqual([2, 0, 1]);
  });

  it('shows five photos, including repeated stops at the exact start and finish', () => {
    const line = photoTimeline(30, [0, 0, 12, 30, 30]);
    expect(line.duration).toBeCloseTo(30 + 5 * (brake + hold));
    for (const [clock, index] of [[0, 0], [30, 3]]) {
      const time = line.timeAt(clock);
      expect(line.momentAt(time)).toMatchObject({ index, weight: 1 });
      expect(line.clockAt(time)).toBe(clock);
    }
    const seen = new Map<number, number>();
    for (let t = 0; t < line.duration; t += 0.02) {
      const photo = line.momentAt(t);
      if (photo?.weight === 1 && !seen.has(photo.index)) seen.set(photo.index, line.clockAt(t));
    }
    expect([...seen]).toEqual([[0, 0], [1, 0], [2, 12], [3, 30], [4, 30]]);
    expect(line.momentAt(line.duration)).toBeNull();
  });

  it('fits distinct stops when many photos are close together on a short ride', () => {
    const line = photoTimeline(1.5, [0.2, 0.2, 0.2, 0.3, 0.3]);
    const seen = new Set<number>();
    let previous = 0;
    for (let t = 0; t <= line.duration; t += 0.02) {
      const photo = line.momentAt(t);
      if (photo?.weight === 1) seen.add(photo.index);
      const clock = line.clockAt(t);
      expect(clock).toBeGreaterThanOrEqual(previous - 1e-8);
      expect(clock).toBeLessThanOrEqual(previous + 0.02 + 1e-8);
      previous = clock;
    }
    expect([...seen]).toEqual([0, 1, 2, 3, 4]);
  });
});
