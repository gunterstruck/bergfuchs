import type { PhotoPlace } from './photoPlace';

export interface PhotoMatch {
  place: PhotoPlace;
  takenAt?: number;
}

const confidenceCost = { sicher: 0, hand: 0, unsicher: 0.18, keine: 0.32 } as const;

/** Offer a spread along the route, plus the latest usable photo from after the ride or hike. */
export function suggestTourPhotos(matches: readonly (PhotoMatch | null)[], count: number, length: number): number[] {
  if (count < 1) return [];
  const scale = Math.max(1, length);
  const candidates = matches.flatMap((match, index) => match ? [{ ...match, index }] : []);
  const endings = candidates.filter(({ place }) => place.afterTour)
    .sort((a, b) => Number(Boolean(b.place.afterTour?.position)) - Number(Boolean(a.place.afterTour?.position))
      || (b.takenAt ?? 0) - (a.takenAt ?? 0));
  const ending = endings[0];
  const keep: number[] = [];
  const onTour = candidates.filter(({ place }) => !place.afterTour);
  const slots = Math.min(onTour.length, count - Number(Boolean(ending)));
  for (let i = 0; i < slots; i += 1) {
    const target = scale * (i + 0.5) / slots;
    const cost = ({ place, index }: typeof onTour[number]) => {
      const along = place.along ?? scale * (index + 0.5) / matches.length;
      return Math.abs(target - along) / scale + confidenceCost[place.certainty];
    };
    let best = 0;
    for (let j = 1; j < onTour.length; j += 1) if (cost(onTour[j]) < cost(onTour[best])) best = j;
    keep.push(onTour.splice(best, 1)[0].index);
  }
  keep.push(...endings.slice(0, Math.max(0, count - keep.length)).map(({ index }) => index));
  return keep;
}
