import type { OrientationReading, OrientationSource } from '../types';
import { normalizeDegrees, signedAngleDifference } from '../geo/angles';
import { alphaFromCompassHeading, poseFromDeviceOrientation } from './devicePose';

interface WebKitOrientationEvent extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
}

interface OrientationEventConstructorWithPermission {
  requestPermission?: (absolute?: boolean) => Promise<'granted' | 'denied'>;
}

/** iOS reports ±degrees; above this the compass needs a figure-eight calibration. */
export const CALIBRATION_ACCURACY_LIMIT = 15;
/** A jump of this many degrees between two events within 150 ms marks an unsettled compass. */
const JUMP_LIMIT = 25;

export async function requestOrientationPermission(): Promise<boolean> {
  if (typeof DeviceOrientationEvent === 'undefined') return false;
  const constructor = DeviceOrientationEvent as unknown as OrientationEventConstructorWithPermission;
  if (!constructor.requestPermission) return true;
  try {
    return (await constructor.requestPermission(true)) === 'granted';
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return (await constructor.requestPermission()) === 'granted';
  }
}

export function screenAngle(): number {
  return screen.orientation?.angle ?? (window.orientation as number | undefined) ?? 0;
}

export interface RawOrientation {
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
  absolute: boolean;
  /** The event came from `deviceorientationabsolute`. */
  absoluteEvent: boolean;
  compassHeading: number | null;
  compassAccuracy: number | null;
  screenAngle: number;
}

/**
 * Turns raw sensor values into a camera pose. Accepted heading sources:
 * iOS webkitCompassHeading, or an absolute event on other browsers. Relative
 * alpha (Android `deviceorientation` without `absolute`) gives no heading,
 * because Chrome PWAs were seen to report ~90° regardless of the real direction.
 * Both accepted sources are magnetic, so the regional declination is added.
 */
export function readingFromRaw(raw: RawOrientation, declination: number, timestamp = Date.now()): OrientationReading {
  const base = { accuracy: raw.compassAccuracy, needsCalibration: false, raw, timestamp };
  if (raw.beta === null || raw.gamma === null) {
    return { ...base, heading: null, pitch: null, roll: null, source: 'unavailable' };
  }
  let source: OrientationSource;
  let alpha: number;
  if (raw.compassHeading !== null && raw.compassHeading >= 0) {
    source = 'ios-compass';
    alpha = alphaFromCompassHeading(raw.compassHeading);
  } else if (raw.alpha !== null && (raw.absolute || raw.absoluteEvent)) {
    source = 'absolute-orientation';
    alpha = raw.alpha;
  } else {
    const pose = poseFromDeviceOrientation(raw.alpha ?? 0, raw.beta, raw.gamma, raw.screenAngle);
    return { ...base, heading: null, pitch: pose.pitch, roll: pose.roll, source: 'relative-orientation' };
  }
  const pose = poseFromDeviceOrientation(alpha, raw.beta, raw.gamma, raw.screenAngle);
  const accuracy = raw.compassAccuracy;
  return {
    ...base,
    heading: normalizeDegrees(pose.heading + declination),
    pitch: pose.pitch,
    roll: pose.roll,
    source,
    needsCalibration: accuracy !== null && (accuracy < 0 || accuracy > CALIBRATION_ACCURACY_LIMIT),
  };
}

function rawFromEvent(event: DeviceOrientationEvent, absoluteEvent: boolean): RawOrientation {
  const webkitEvent = event as WebKitOrientationEvent;
  return {
    alpha: event.alpha,
    beta: event.beta,
    gamma: event.gamma,
    absolute: event.absolute === true,
    absoluteEvent,
    compassHeading: typeof webkitEvent.webkitCompassHeading === 'number' ? webkitEvent.webkitCompassHeading : null,
    compassAccuracy: typeof webkitEvent.webkitCompassAccuracy === 'number' ? webkitEvent.webkitCompassAccuracy : null,
    screenAngle: screenAngle(),
  };
}

export function watchOrientation(
  onReading: (reading: OrientationReading) => void,
  declination: () => number,
): () => void {
  let lastAbsoluteReading = 0;
  let last: OrientationReading | null = null;
  let unsettledUntil = 0;
  const emit = (raw: RawOrientation) => {
    const now = Date.now();
    const reading = readingFromRaw(raw, declination(), now);
    if (last?.heading != null && reading.heading !== null && now - last.timestamp < 150
      && Math.abs(signedAngleDifference(reading.heading, last.heading)) > JUMP_LIMIT) {
      unsettledUntil = now + 3_000;
    }
    if (now < unsettledUntil) reading.needsCalibration = true;
    last = reading;
    onReading(reading);
  };
  const onAbsolute = (event: DeviceOrientationEvent) => {
    lastAbsoluteReading = Date.now();
    emit(rawFromEvent(event, true));
  };
  const onRelative = (event: DeviceOrientationEvent) => {
    if (Date.now() - lastAbsoluteReading < 1_000) return;
    emit(rawFromEvent(event, false));
  };
  window.addEventListener('deviceorientationabsolute', onAbsolute as EventListener, true);
  window.addEventListener('deviceorientation', onRelative, true);
  return () => {
    window.removeEventListener('deviceorientationabsolute', onAbsolute as EventListener, true);
    window.removeEventListener('deviceorientation', onRelative, true);
  };
}
