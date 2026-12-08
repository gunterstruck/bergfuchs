import { describe, expect, it } from 'vitest';
import { photosInRange } from './flightClip';
import { MAX_PHOTOS } from '../flight/photoTimeline';
import { assignFlightPhoto, fitSize, orderFlightPhotos, PHOTO_MAX_EDGE, readPhoto, type FlightPhoto } from './photos';
import { drapeTour } from '../flight/drape';
import { fromLocal } from '../flight/localFrame';
import { tourFrame } from '../flight/tourFrame';

describe('photos', () => {
  it('scales a copy down to 1600 px on the longer side, never up', () => {
    expect(PHOTO_MAX_EDGE).toBe(1600);
    expect(fitSize(4032, 3024)).toEqual({ width: 1600, height: 1200 });
    expect(fitSize(3024, 4032)).toEqual({ width: 1200, height: 1600 });
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitSize(10_000, 10)).toEqual({ width: 1600, height: 2 });
  });

  it('rejects a PNG even when it is offered as JPEG', async () => {
    const png = new File([Uint8Array.of(0x89, 0x50, 0x4e, 0x47)], 'IMG_0001.jpg', { type: 'image/jpeg' });
    await expect(readPhoto(png)).rejects.toThrow('„IMG_0001.jpg“ ist kein JPEG');
  });

  it('allows five tour photos', () => {
    expect(MAX_PHOTOS).toBe(5);
  });

  it('leaves photos inside a privacy zone out of a video', () => {
    const photo = (along: number) => ({ along, canvas: {} as HTMLCanvasElement }) satisfies FlightPhoto;
    const photos = [photo(0), photo(100), photo(500), photo(2_000), photo(3_000)];
    expect(photosInRange(photos, null)).toEqual(photos);
    expect(photosInRange(photos, { from: 400, to: 2_600 }).map((p) => p.along)).toEqual([500, 2_000]);
  });

  it('uses the real location of a later photo when start and finish are hidden', () => {
    const center = { lat: 48, lon: 9 };
    const path = [center, fromLocal(center, 3000, 0)];
    const line = drapeTour(path, center, 30, () => 0);
    const photo = (position: typeof center | null): FlightPhoto => ({
      along: line.length, canvas: {} as HTMLCanvasElement, afterTour: { position },
    });
    const restaurant = photo(fromLocal(center, -1600, 600));
    const photos = [photo(center), photo(path[1]), photo(null), restaurant, { ...photo(null), afterTour: undefined, along: 1_500, privateCapture: true }];
    expect(photosInRange(photos, { from: 400, to: 2600 }, { line, frame: { ...tourFrame(path), center } })).toEqual([restaurant]);
  });

  it('orders dated photos even on untimed tours and keeps later photos after all route photos', () => {
    const photo = (along: number, takenAt: number, afterTour?: FlightPhoto['afterTour']): FlightPhoto => ({
      along, takenAt, afterTour, canvas: {} as HTMLCanvasElement,
    });
    const photos = [photo(100, 2), photo(800, 1), photo(800, 4, { position: null }), photo(800, 3, { position: null })];
    const ordered = orderFlightPhotos(photos, false);
    expect(ordered.map(({ takenAt }) => takenAt)).toEqual([1, 2, 3, 4]);
    expect(ordered.map(({ along }) => along)).toEqual([100, 800, 800, 800]);
  });

  it('keeps the original start coordinates when the photo is moved to the finish', () => {
    const position = { lat: 48, lon: 9 };
    const photo: FlightPhoto = { canvas: {} as HTMLCanvasElement, along: 0, takenAt: 123, afterTour: { position }, privateCapture: true };
    const alongTheWay = assignFlightPhoto(photo, 500, 3000);
    expect(alongTheWay.afterTour).toBeUndefined();
    expect(alongTheWay.captureLocation).toEqual(position);
    expect(assignFlightPhoto(alongTheWay, 3000, 3000)).toMatchObject({
      along: 3000, takenAt: 123, afterTour: { position }, privateCapture: true,
    });
    expect(assignFlightPhoto(alongTheWay, 500, 3000, true)).toMatchObject({ along: 3000, afterTour: { position } });
  });

  it('still places an ordinary photo without GPS directly at the end of the line', () => {
    const photo: FlightPhoto = { canvas: {} as HTMLCanvasElement, along: 1200 };
    expect(assignFlightPhoto(photo, 3000, 3000).afterTour).toBeUndefined();
  });
});

describe('placing summary', () => {
  it('says in one sentence what the photos found', async () => {
    const { placingSummary } = await import('./photoPanel');
    expect(placingSummary([{ certainty: 'sicher' }, { certainty: 'sicher' }, { certainty: 'unsicher' }])).toBe('Automatische Zuordnung: 2 sicher, 1 bitte prüfen.');
    expect(placingSummary([{ certainty: 'unsicher' }, { certainty: 'keine' }])).toBe('Automatische Zuordnung: 1 bitte prüfen, 1 nicht zugeordnet.');
    expect(placingSummary([{ certainty: 'keine' }])).toBe('Bitte mit „Hierher“ an die passende Stelle setzen.');
    expect(placingSummary([{ certainty: 'keine' }, { certainty: 'keine' }])).toBe('Bitte mit „Hierher“ an die passende Stelle setzen.');
    expect(placingSummary([])).toBe('');
  });
});
