/**
 * Where on the tour a photo belongs, from what the photo itself says: when it was taken (against the
 * times of a recorded tour) and where (against the line of the tour). Each result says how sure it is
 * and why, so the photo panel can mark what should be checked; "Hierher" corrects it. Pure, no DOM.
 */
import type { TourGeometry } from '../tour/tour';
import { alongAtTime, profileSpan, type TimeProfile } from '../tour/timeProfile';
import { TOUR_ZONE, type PhotoTime } from './exif';

export type PlaceCertainty = 'sicher' | 'unsicher' | 'keine';

export interface PhotoClues {
  time: PhotoTime | null;
  position: { lat: number; lon: number } | null;
}

export interface PhotoPlace {
  /** Metres along the tour; null if nothing in the photo fits the tour. */
  along: number | null;
  certainty: PlaceCertainty;
  /** Why, in a few words for the photo panel. */
  reason: string;
}

/** A photo this close to the line was taken on the tour. */
export const NEAR = 100;
/** Up to this far it may be a view from beside the way, or an inexact position. */
export const AROUND = 300;
/** Time and place agree if they point to places this close along the tour. */
export const AGREE = 300;
/** A photo shortly before the start or after the end still belongs to the tour (at its start or end). */
export const TIME_SLACK = 15 * 60_000;
/** Two passages of the tour this far apart along it are different visits of the same place. */
const OTHER_PASSAGE = 2 * AROUND;
const tourDay = new Intl.DateTimeFormat('de-DE', { timeZone: TOUR_ZONE, dateStyle: 'short' });

function distance(metres: number): string {
  if (metres < 1_000) return `${Math.round(metres / 10) * 10} m`;
  return `${(metres / 1_000).toLocaleString('de-DE', { maximumFractionDigits: metres < 10_000 ? 1 : 0 })} km`;
}

interface Passage {
  along: number;
  offset: number;
}

/** The passages of the tour nearest to a position: the first, the last, and the one nearest to `hint`. */
function passages(geometry: TourGeometry, lat: number, lon: number, hint: number | null): Passage[] {
  const found: Passage[] = [];
  for (const h of [null, geometry.length, hint]) {
    const at = geometry.locate(lat, lon, h);
    if (at && !found.some((p) => Math.abs(p.along - at.along) < 1)) found.push({ along: at.along, offset: at.offset });
  }
  return found;
}

/**
 * The place of a photo on the tour. `profile`: the times of the tour (null for a planned route without
 * times). Rules:
 * - Time and place agree: sure, at the place (the position of the photo is more exact than the time
 *   interpolated along the tour).
 * - Only the place, close to the line, the tour there once: sure. Several passages, or farther off: unsure.
 * - Only the time, with the zone from the photo: sure. Without zone, or just outside the tour: unsure.
 * - Taken later on the day the tour ends: suggest the finish, unless GPS places the photo far from the tour.
 * - Neither fits: none; the photo is spread over the tour and set with "Hierher".
 */
export function placePhoto(clues: PhotoClues, geometry: TourGeometry, profile: TimeProfile | null): PhotoPlace {
  let byTime: { along: number; zoneKnown: boolean; edge: number } | null = null;
  let timeOutside = false;
  let afterTour: PhotoPlace | null = null;
  if (clues.time && profile) {
    const { along, outside } = alongAtTime(profile, clues.time.time);
    if (Math.abs(outside) <= TIME_SLACK) byTime = { along, zoneKnown: clues.time.source !== 'zone', edge: outside };
    else {
      timeOutside = true;
      if (outside > 0 && tourDay.format(clues.time.time) === tourDay.format(profileSpan(profile).to)) {
        afterTour = { along: geometry.length, certainty: 'unsicher', reason: 'Nach Tourende am selben Tag aufgenommen' };
      }
    }
  }

  if (clues.position && geometry.points.length >= 2) {
    const found = passages(geometry, clues.position.lat, clues.position.lon, byTime?.along ?? null);
    const nearest = Math.min(...found.map((p) => p.offset));
    if (nearest <= AROUND) {
      if (afterTour) return afterTour;
      const usable = found.filter((p) => p.offset <= AROUND);
      const chosen = byTime
        ? usable.reduce((a, b) => (Math.abs(b.along - byTime!.along) < Math.abs(a.along - byTime!.along) ? b : a))
        : usable.reduce((a, b) => (b.along < a.along ? b : a));
      const beside = chosen.offset > NEAR ? `, ${distance(chosen.offset)} neben der Tour` : '';
      if (byTime) {
        if (Math.abs(chosen.along - byTime.along) <= AGREE) {
          return { along: chosen.along, certainty: chosen.offset <= NEAR ? 'sicher' : 'unsicher', reason: `Zeit und Ort passen${beside}` };
        }
        return { along: chosen.along, certainty: 'unsicher', reason: 'Ort und Zeit passen nicht zusammen' };
      }
      const ambiguous = usable.some((p) => Math.abs(p.along - chosen.along) > OTHER_PASSAGE);
      if (timeOutside) return { along: chosen.along, certainty: 'unsicher', reason: 'Ort passt, aber zu einer anderen Zeit aufgenommen' };
      if (ambiguous) return { along: chosen.along, certainty: 'unsicher', reason: 'Die Tour kommt hier mehrmals vorbei' };
      return { along: chosen.along, certainty: chosen.offset <= NEAR ? 'sicher' : 'unsicher', reason: `Ort passt${beside}` };
    }
    if (byTime) return { along: byTime.along, certainty: 'unsicher', reason: `Zeit passt, aber Ort ${distance(nearest)} entfernt` };
    return { along: null, certainty: 'keine', reason: `${distance(nearest)} von der Tour entfernt aufgenommen` };
  }

  if (afterTour) return afterTour;
  if (byTime) {
    if (byTime.edge < 0) return { along: byTime.along, certainty: 'unsicher', reason: 'Kurz vor dem Start aufgenommen' };
    if (byTime.edge > 0) return { along: byTime.along, certainty: 'unsicher', reason: 'Kurz nach dem Ende aufgenommen' };
    if (!byTime.zoneKnown) return { along: byTime.along, certainty: 'unsicher', reason: 'Zeit passt, Zeitzone geschätzt' };
    return { along: byTime.along, certainty: 'sicher', reason: 'Aufnahmezeit passt' };
  }
  if (timeOutside) return { along: null, certainty: 'keine', reason: 'Aufgenommen außerhalb der Tourzeit' };
  if (clues.time) return { along: null, certainty: 'keine', reason: 'Die Tour hat keine Zeiten, das Foto keinen Ort' };
  return { along: null, certainty: 'keine', reason: 'Foto ohne Zeit und Ort' };
}
