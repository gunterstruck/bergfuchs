/**
 * "Ins Bild fliegen": at a photo moment the photo stands as a card in the landscape, square to the
 * flight's line of sight and between the camera and the tour, and the camera flies straight in until
 * the photo fills the picture. Flying along the line of sight keeps the camera on a path the flight
 * already checked for free view. Pure maths, no three.js.
 */
import { cameraPosition, viewDirection, type OrbitState } from './orbit';

type Vec3 = { x: number; y: number; z: number };

/** The card stands this share of the way from the camera to the tour. */
const CARD_AT = 0.6;
/** The full card covers this share of the picture (width or height) as seen from the flight. */
const CARD_SHARE = 0.4;
/** At the end of the way in, the photo fills this share of the picture (width or height). */
const FILL = 0.9;
/** While held, the camera creeps on by this share of its distance to the card. */
const CREEP = 0.07;

export interface PhotoCard {
  /** Middle of the card. */
  center: Vec3;
  /** The camera position the card faces (the flight's camera). */
  facing: Vec3;
  /** Full size in metres. */
  width: number;
  height: number;
  /** 0 to 1: how far the card has grown. */
  scale: number;
  opacity: number;
}

const ease = (u: number) => {
  const v = Math.max(0, Math.min(1, u));
  return v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2;
};

/**
 * The camera and the card for a photo moment. `state`: the flight's camera; `weight` and `progress`
 * from `photoTimeline`; `aspect` of the picture (width / height); `fov` the vertical field of view in
 * degrees; `photoAspect` of the photo (width / height).
 */
export function photoPose(state: OrbitState, weight: number, progress: number, aspect: number, fov: number, photoAspect: number): { state: OrbitState; card: PhotoCard } {
  const eye = cameraPosition(state);
  const dir = viewDirection(state.heading, state.pitch);
  const tanV = Math.tan(((fov / 2) * Math.PI) / 180);
  const tanH = tanV * aspect;
  const cardDistance = state.distance * CARD_AT;
  // Sized by whichever side of the photo meets the picture's edge first.
  const width = 2 * cardDistance * CARD_SHARE * Math.min(tanH, tanV * photoAspect);
  const height = width / photoAspect;
  // Close enough that the photo fills the picture, by whichever side meets the edge first.
  const fill = Math.max(width / (2 * FILL * tanH), height / (2 * FILL * tanV));
  const near = Math.min(fill, cardDistance * 0.95);
  const e = ease(weight);
  const into = (cardDistance - near) * e + near * CREEP * e * progress;
  const center = { x: eye.x + dir.x * cardDistance, y: eye.y + dir.y * cardDistance, z: eye.z + dir.z * cardDistance };
  return {
    state: { ...state, distance: state.distance - into },
    card: { center, facing: eye, width, height, scale: 0.25 + 0.75 * e, opacity: Math.min(1, weight * 1.6) },
  };
}
