/**
 * Where on the tour a photo belongs, from what the photo itself says: when it was taken (against the
 * times of a recorded tour) and where (against the line of the tour). Each result says how sure it is
 * and why, so the photo panel can mark what should be checked; "Hierher" corrects it. Pure, no DOM.
 */
import type { TourGeometry } from '../tour/tour';
import { alongAtTime, type TimeProfile } from '../tour/timeProfile';
import type { GeoPoint } from './localFrame';
import type { PhotoTime } from './exif';

export type PlaceCertainty = 'sicher' | 'unsicher' | 'keine';

export interface PhotoClues {
  time: PhotoTime | null;
  position: GeoPoint | null;
}

export interface PhotoPlace {
  /** Metres along the tour; null if nothing in the photo fits the tour. */
  along: number | null;
  certainty: PlaceCertainty;
  /** Why, in a few words for the photo panel. */
  reason: string;
  /** A separate photograph after the recorded hike. The position is where it was taken. */
  afterTour?: { position: GeoPoint | null };
}

/** A photo this close to the line was taken on the tour. */
export const NEAR = 100;
/** Up to this far it may be a view from beside the way, or an inexact position. */
export const AROUND = 300;
/** Time and place agree if they point to places this close along the tour. */
export const AGREE = 300;
/** How close to departure a photo is described as taken shortly before the start. */
export const TIME_SLACK = 15 * 60_000;
/** Two passages of the tour this far apart along it are different visits of the same place. */
const OTHER_PASSAGE = 2 * AROUND;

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
 * - With a recorded GPX time, keep the order of the capture times. GPS helps assess the match.
 * - Only the place, close to the line, the tour there once: sure. Several passages, or farther off: unsure.
 * - Only the time, with the zone from the photo: sure. Without zone, or just outside the tour: unsure.
 * - Taken after the recording: append the chosen photo after the hike and keep its location for the film.
 * - Neither fits: none; the photo is spread over the tour and set with "Hierher".
 */
export function placePhoto(clues: PhotoClues, geometry: TourGeometry, profile: TimeProfile | null): PhotoPlace {
  let byTime: { along: number; zoneKnown: boolean } | null = null;
  if (clues.time && profile) {
    const { along, outside } = alongAtTime(profile, clues.time.time);
    if (outside > 0) {
      return {
        along: geometry.length,
        certainty: 'unsicher',
        reason: 'Nach Tourende aufgenommen',
        afterTour: { position: clues.position },
      };
    }
    if (outside < 0) return { along: 0, certainty: 'unsicher', reason: outside >= -TIME_SLACK ? 'Kurz vor dem Start aufgenommen' : 'Vor dem Start aufgenommen' };
    byTime = { along, zoneKnown: clues.time.source === 'gps' || clues.time.source === 'offset' };
  }

  if (clues.position && geometry.points.length >= 2) {
    const found = passages(geometry, clues.position.lat, clues.position.lon, byTime?.along ?? null);
    const nearest = Math.min(...found.map((p) => p.offset));
    if (nearest <= AROUND) {
      const usable = found.filter((p) => p.offset <= AROUND);
      const chosen = byTime
        ? usable.reduce((a, b) => (Math.abs(b.along - byTime!.along) < Math.abs(a.along - byTime!.along) ? b : a))
        : usable.reduce((a, b) => (b.along < a.along ? b : a));
      const beside = chosen.offset > NEAR ? `, ${distance(chosen.offset)} neben der Tour` : '';
      if (byTime) {
        if (Math.abs(chosen.along - byTime.along) <= AGREE) {
          return { along: byTime.along, certainty: chosen.offset <= NEAR ? 'sicher' : 'unsicher', reason: `Zeit und Ort passen${beside}` };
        }
        return { along: byTime.along, certainty: 'unsicher', reason: 'Aufnahmezeit verwendet, Ort weicht ab' };
      }
      const ambiguous = usable.some((p) => Math.abs(p.along - chosen.along) > OTHER_PASSAGE);
      if (ambiguous) return { along: chosen.along, certainty: 'unsicher', reason: 'Die Tour kommt hier mehrmals vorbei' };
      return { along: chosen.along, certainty: chosen.offset <= NEAR ? 'sicher' : 'unsicher', reason: `Ort passt${beside}` };
    }
    if (byTime) return { along: byTime.along, certainty: 'unsicher', reason: `Zeit passt, aber Ort ${distance(nearest)} entfernt` };
    return { along: null, certainty: 'keine', reason: `${distance(nearest)} von der Tour entfernt aufgenommen` };
  }

  if (byTime) {
    if (!byTime.zoneKnown) {
      const reason = clues.time?.source === 'filename' ? 'Geschätzte Zeit aus Dateiname' : 'Zeit passt, Zeitzone geschätzt';
      return { along: byTime.along, certainty: 'unsicher', reason };
    }
    return { along: byTime.along, certainty: 'sicher', reason: 'Aufnahmezeit passt' };
  }
  if (clues.time) return { along: null, certainty: 'keine', reason: 'Die Tour hat keine Zeiten, das Foto keinen Ort' };
  return { along: null, certainty: 'keine', reason: 'Foto ohne Zeit und Ort' };
}
