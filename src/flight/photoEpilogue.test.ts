import { describe, expect, it } from 'vitest';
import { afterTourSeconds, photoLocationInScene, planAfterTour } from './photoEpilogue';
import { fromLocal } from './localFrame';
import { tourFrame } from './tourFrame';

describe('the photos after the tour', () => {
  it('flies from the route finish to the photo before showing it and then holds the last view', () => {
    const finish = { target: { x: 0, y: 180, z: 0 }, distance: 500, heading: 150, pitch: 30 };
    const ground = (x: number) => 180 + x / 100;
    const seconds = afterTourSeconds(2, 60);
    const chapter = planAfterTour(finish, [{ x: 3000, z: 900 }, null], ground, seconds);
    expect(chapter.frameAt(0)).toEqual({ state: finish, photo: 0, moment: null });
    const first = chapter.frameAt(seconds * 0.4);
    expect(first.state.target).toEqual({ x: 3000, y: 210, z: 900 });
    expect(first.moment).toMatchObject({ index: 0, weight: 1 });
    expect(chapter.frameAt(seconds * 0.9)).toMatchObject({ state: { target: first.state.target }, moment: { index: 1, weight: 1 } });
    expect(chapter.finish).toEqual(first.state);
  });

  it('lets the camera use loaded terrain and keeps distant photos as an overlay', () => {
    const center = { lat: 48, lon: 9 };
    const frame = tourFrame([center, { lat: 48.02, lon: 9 }]);
    expect(photoLocationInScene(center, frame)?.z).toBeCloseTo(1112, 0);
    expect(photoLocationInScene(fromLocal(center, 100_000, 0), frame)).toBeNull();
    expect(afterTourSeconds(5, 30)).toBe(10);
  });
});
