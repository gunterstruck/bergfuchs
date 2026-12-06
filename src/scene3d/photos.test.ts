import { describe, expect, it } from 'vitest';
import { photosInRange } from './flightClip';
import { fitSize, looksLikeHeic, MAX_PHOTOS, PHOTO_MAX_EDGE, type FlightPhoto } from './photos';

describe('photos', () => {
  it('scales a copy down to 1600 px on the longer side, never up', () => {
    expect(PHOTO_MAX_EDGE).toBe(1600);
    expect(fitSize(4032, 3024)).toEqual({ width: 1600, height: 1200 });
    expect(fitSize(3024, 4032)).toEqual({ width: 1200, height: 1600 });
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitSize(10_000, 10)).toEqual({ width: 1600, height: 2 });
  });

  it('knows HEIC photos by type or name', () => {
    expect(looksLikeHeic({ name: 'IMG_0001.HEIC', type: '' })).toBe(true);
    expect(looksLikeHeic({ name: 'bild', type: 'image/heif' })).toBe(true);
    expect(looksLikeHeic({ name: 'IMG_0001.jpg', type: 'image/jpeg' })).toBe(false);
  });

  it('allows a few photos for a first try', () => {
    expect(MAX_PHOTOS).toBe(3);
  });

  it('leaves photos inside a privacy zone out of a video', () => {
    const photo = (along: number) => ({ along, canvas: {} as HTMLCanvasElement }) satisfies FlightPhoto;
    const photos = [photo(100), photo(500), photo(2_000), photo(2_900)];
    expect(photosInRange(photos, null)).toEqual(photos);
    expect(photosInRange(photos, { from: 400, to: 2_600 }).map((p) => p.along)).toEqual([500, 2_000]);
  });
});

describe('placing summary', () => {
  it('says in one sentence what the photos found', async () => {
    const { placingSummary } = await import('./photoPanel');
    expect(placingSummary([{ certainty: 'sicher' }, { certainty: 'sicher' }, { certainty: 'unsicher' }])).toBe('Nach Aufnahmezeit und Ort eingeordnet: 2 sicher, 1 bitte prüfen.');
    expect(placingSummary([{ certainty: 'unsicher' }, { certainty: 'keine' }])).toBe('Nach Aufnahmezeit und Ort eingeordnet: 1 bitte prüfen, 1 nicht zugeordnet.');
    expect(placingSummary([{ certainty: 'keine' }])).toBe('Zeit und Ort des Fotos helfen hier nicht: bitte mit „Hierher“ setzen.');
    expect(placingSummary([{ certainty: 'keine' }, { certainty: 'keine' }])).toBe('Zeit und Ort der Fotos helfen hier nicht: bitte mit „Hierher“ setzen.');
    expect(placingSummary([])).toBe('');
  });
});
