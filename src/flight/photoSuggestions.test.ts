import { expect, it } from 'vitest';
import type { PhotoMatch } from './photoSuggestions';
import { suggestTourPhotos } from './photoSuggestions';

it('suggests distinct parts of the route and one later GPS photo from a larger selection', () => {
  const photos: (PhotoMatch | null)[] = [100, 130, 300, 540, 750, 980].map((along) => ({ place: { along, certainty: 'sicher', reason: '' } }));
  photos.push(null, { place: { along: 1_000, certainty: 'unsicher', reason: '', afterTour: { position: { lat: 47, lon: 11 } } }, takenAt: 4_000 });
  photos.push({ place: { along: 1_000, certainty: 'unsicher', reason: '', afterTour: { position: null } }, takenAt: 4_100 });
  expect(suggestTourPhotos(photos, 5, 1_000)).toEqual([1, 2, 3, 5, 7]);
});
