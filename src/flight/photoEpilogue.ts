import type { MemoryFilmDuration } from './director';
import { toLocal, type GeoPoint } from './localFrame';
import { blend, normalizeHeading, ORBIT_LIMITS, type OrbitState } from './orbit';
import { PHOTO_MOMENT, type PhotoMoment } from './photoTimeline';
import type { TourFrame } from './tourFrame';

const TRANSFER_SHARE = 0.55;
const FADE_SHARE = (1 - TRANSFER_SHARE) * 0.18;
const HOLD_SHARE = 1 - TRANSFER_SHARE - 2 * FADE_SHARE;

export function afterTourSeconds(count: number, film?: MemoryFilmDuration): number {
  if (!count) return 0;
  const normal = film === 30 ? Math.min(10, count * 3.2) : count * (PHOTO_MOMENT.brake + PHOTO_MOMENT.hold);
  return normal + (normal / count) * HOLD_SHARE;
}

/** Leave enough room around the image location for the camera in the terrain already loaded. */
export function photoLocationInScene(position: GeoPoint, frame: TourFrame): { x: number; z: number } | null {
  const { east, north } = toLocal(frame.center, position.lat, position.lon);
  const limit = frame.layout.outer - 2_500;
  return Math.max(Math.abs(east), Math.abs(north)) <= limit ? { x: east, z: -north } : null;
}

/** A camera transfer through the landscape. The route and its progress do not change. */
export function planAfterTour(
  finish: OrbitState,
  spots: readonly ({ x: number; z: number } | null)[],
  ground: (x: number, z: number) => number,
  duration: number,
) {
  let state = finish;
  const stops = spots.map((spot) => {
    const from = state;
    const dx = (spot?.x ?? from.target.x) - from.target.x;
    const dz = (spot?.z ?? from.target.z) - from.target.z;
    const distance = Math.hypot(dx, dz);
    if (spot) state = {
      ...from,
      target: { ...spot, y: ground(spot.x, spot.z) },
      heading: distance > 30 ? normalizeHeading(Math.atan2(dx, -dz) * 180 / Math.PI) : from.heading,
      pitch: Math.max(43, from.pitch),
      distance: Math.min(1_750, from.distance),
    };
    return { from, to: state, rise: distance * 0.6 };
  });
  // The added hold belongs only to the last photo and leaves every transfer and fade intact.
  const chapterEnd = stops.length + HOLD_SHARE;
  const secondsPerPhoto = duration / chapterEnd;
  return {
    finish: state,
    frameAt(seconds: number): { state: OrbitState; photo: number; moment: PhotoMoment | null } {
      if (seconds >= duration) return { state, photo: stops.length - 1, moment: null };
      const step = Math.max(0, seconds / secondsPerPhoto);
      const photo = Math.min(stops.length - 1, Math.floor(step));
      const local = step - photo;
      const { from, to, rise } = stops[photo];
      if (local < TRANSFER_SHARE) {
        const progress = local / TRANSFER_SHARE;
        const view = blend(from, to, progress);
        const y = Math.max(view.target.y, ground(view.target.x, view.target.z));
        const distance = Math.min(ORBIT_LIMITS.maxDistance, view.distance + rise * Math.sin(Math.PI * progress) ** 2);
        return { state: { ...view, target: { ...view.target, y }, distance }, photo, moment: null };
      }
      const end = photo === stops.length - 1 ? 1 + HOLD_SHARE : 1;
      const progress = (local - TRANSFER_SHARE) / (end - TRANSFER_SHARE);
      const fade = Math.max(0, Math.min(1, (local - TRANSFER_SHARE) / FADE_SHARE, (end - local) / FADE_SHARE));
      const weight = fade * fade * (3 - 2 * fade);
      return { state: to, photo, moment: weight ? { index: photo, progress, weight } : null };
    },
  };
}
