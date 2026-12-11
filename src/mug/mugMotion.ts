/**
 * The choreography of the 3D mug, without three.js: where the print sits on the mug, which side faces
 * the viewer at the end, and what the entrance looks like at each moment. Pure functions, tested.
 *
 * Angles follow three.js: a point at angle θ around the mug lies at x = r·sin θ, z = r·cos θ (θ = 0
 * faces the camera, θ = π/2 points right). Turning the mug by φ moves θ to θ + φ.
 */
import { wrapShare, type MugFormatSpec } from './mugFormats';

/** The handle points to the right of the unturned mug. */
export const HANDLE_ANGLE = Math.PI / 2;

export interface BandAngles {
  /** Angle where the left edge of the print (u = 0) sits. */
  start: number;
  /** Angle the print covers. */
  length: number;
}

/**
 * Where the print sits. All the way round (panorama): centred opposite the handle, so the gap is at the
 * handle. One side (enamel): centred a quarter turn from the handle, facing you when the handle is right.
 */
export function bandAngles(spec: MugFormatSpec): BandAngles {
  const length = wrapShare(spec) * Math.PI * 2;
  const centre = spec.mug.kind === 'keramik' && length > Math.PI ? HANDLE_ANGLE + Math.PI : 0;
  return { start: centre - length / 2, length };
}

/** Angle on the mug of a horizontal position u (0 to 1) in the print. */
export function printAngle(band: BandAngles, u: number): number {
  return band.start + u * band.length;
}

/** Turn of the mug at which `angle` faces the camera, tilted by `offset`. */
export function facing(angle: number, offset = 0): number {
  return -angle + offset;
}

/**
 * The turn shown after the entrance, as in a product photo with the handle to the right: on the
 * panorama the photo or stamp zone (its centre at about u = 0.82, see mugLayout; title and profile sit
 * opposite the handle and come next as the mug turns), on the enamel mug the printed side.
 */
export function heroTurn(spec: MugFormatSpec): number {
  const band = bandAngles(spec);
  if (band.length > Math.PI) return facing(printAngle(band, 0.824), 0.12);
  return facing(printAngle(band, 0.5), 0.22);
}

/** Centre of the route zone across the panorama print (x 84 + 668 / 2 of 2244 px, see mugLayout). */
export const ROUTE_CENTRE_U = 418 / 2244;

/**
 * The turn that shows the route and what lies under it (a new map under the route): on the panorama
 * its zone straight ahead, on the enamel mug the printed side as after the entrance.
 */
export function routeTurn(spec: MugFormatSpec): number {
  const band = bandAngles(spec);
  if (band.length > Math.PI) return facing(printAngle(band, ROUTE_CENTRE_U));
  return heroTurn(spec);
}

// ---------- looking closer (full screen) ----------

/** How close the mug comes in full screen: 1 shows all of it, 3.5 the print filling the screen. */
export const ZOOM_RANGE = { min: 1, max: 3.5 } as const;

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return ZOOM_RANGE.min;
  return Math.min(ZOOM_RANGE.max, Math.max(ZOOM_RANGE.min, zoom));
}

/** One step of the + and − buttons: half as close again, or back; near 1 it snaps to the whole mug. */
export function zoomStep(zoom: number, direction: 1 | -1): number {
  const next = clampZoom(direction > 0 ? zoom * 1.5 : zoom / 1.5);
  return next < 1.1 ? 1 : next;
}

/** Zoom while two fingers spread or close: the zoom at the start times the change in their distance. */
export function pinchZoom(startZoom: number, startDistance: number, distance: number): number {
  if (!(startDistance > 0) || !(distance > 0)) return clampZoom(startZoom);
  return clampZoom(startZoom * (distance / startDistance));
}

/**
 * How far the view may move up or down when close (world units, either way): none for the whole mug,
 * up to half the mug's height at the closest, so the view never leaves the mug.
 */
export function panLimit(zoom: number, height: number): number {
  return height * 0.5 * (1 - 1 / clampZoom(zoom));
}

export function clampPan(pan: number, zoom: number, height: number): number {
  const limit = panLimit(zoom, height);
  return Math.min(limit, Math.max(-limit, pan));
}

/**
 * Where the camera looks when close: from the point that frames mug and handle (zoom 1) towards the
 * middle of the print, the more the closer, plus the view moved by hand.
 */
export function zoomFocus(zoom: number, frame: { x: number; y: number }, printCentre: number, pan: number): { x: number; y: number } {
  const toward = 1 - 1 / clampZoom(zoom);
  return { x: frame.x * (1 - toward), y: frame.y + (printCentre - frame.y) * toward + pan };
}

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
export const easeOutCubic = (t: number) => 1 - (1 - clamp01(t)) ** 3;
export const easeInOutSine = (t: number) => (1 - Math.cos(Math.PI * clamp01(t))) / 2;
export function easeOutBack(t: number): number {
  const c = 1.4;
  const x = clamp01(t) - 1;
  return 1 + (c + 1) * x ** 3 + c * x ** 2;
}

/** Seconds of the entrance; afterwards the mug turns slowly by itself. */
export const ENTRANCE = { rise: 1.0, wipeFrom: 0.85, wipeTo: 2.35, settle: 2.9 } as const;

export interface EntranceFrame {
  /** Height offset of the mug (cm, 0 = on the table). */
  lift: number;
  /** Turn relative to the final one (radians). */
  spin: number;
  scale: number;
  /** 0 to 1: how far the print has been laid on from left to right. */
  wipe: number;
  /** Brightness of the printing light bar, 0 to 1. */
  beam: number;
  /** A short glow of the whole print when it is complete, 0 to 1. */
  flash: number;
  /** Ring on the table when the print is done: 0 to 1 growth, and its opacity. */
  ring: number;
  ringAlpha: number;
  /** Steam from the coffee, 0 to 1. */
  steam: number;
  /** Shadow on the table, 0 to 1. */
  shadow: number;
  /** Camera distance as a factor of the final one (a slow move in). */
  dolly: number;
  done: boolean;
}

/** The entrance at `t` seconds. With reduced motion everything is in place at once. */
export function entranceAt(t: number, reducedMotion = false): EntranceFrame {
  if (reducedMotion || t >= ENTRANCE.settle + 1.2) {
    return { lift: 0, spin: 0, scale: 1, wipe: 1, beam: 0, flash: 0, ring: 1, ringAlpha: 0, steam: 1, shadow: 1, dolly: 1, done: true };
  }
  const rise = t / ENTRANCE.rise;
  const wipe = (t - ENTRANCE.wipeFrom) / (ENTRANCE.wipeTo - ENTRANCE.wipeFrom);
  const after = t - ENTRANCE.wipeTo;
  const ring = clamp01(after / 0.9);
  return {
    lift: -2.4 * (1 - easeOutCubic(rise)),
    spin: -Math.PI * (1 - easeOutCubic(rise * 0.92)),
    scale: 0.84 + 0.16 * easeOutBack(rise),
    wipe: easeInOutSine(wipe),
    beam: wipe <= 0 ? 0 : wipe < 1 ? Math.min(1, wipe * 6) : clamp01(1 - after / 0.35),
    flash: after <= 0 ? 0 : clamp01(1 - after / 0.6) * clamp01(after / 0.08),
    ring,
    ringAlpha: after <= 0 ? 0 : (1 - ring) * 0.55,
    steam: clamp01((t - ENTRANCE.settle) / 1.2),
    shadow: easeOutCubic(rise * 1.2),
    dolly: 1 + 0.14 * (1 - easeOutCubic(t / ENTRANCE.settle)),
    done: false,
  };
}

/**
 * The slow turn after the entrance, relative to the hero turn: all the way round for the panorama
 * (about 9° a second), a gentle sway for a print on one side, whose back is plain white.
 */
export function idleTurn(seconds: number, allRound: boolean): number {
  if (seconds <= 0) return 0;
  // Speeds up gently over the first two seconds instead of starting with a jolt.
  // Positive: from the photo or stamp on to title and profile, then the route.
  if (allRound) return 0.16 * (seconds < 2 ? (seconds * seconds) / 4 : seconds - 1);
  return Math.sin(seconds * (Math.PI * 2 / 9)) * 0.55 * Math.min(1, seconds / 3);
}
