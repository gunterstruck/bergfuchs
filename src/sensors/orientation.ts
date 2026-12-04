import type { OrientationReading, OrientationSource } from '../types';
import { normalizeDegrees, signedAngleDifference } from '../geo/angles';
import { alphaFromCompassHeading, iosAbsoluteAlpha, mapHeadingFromDeviceOrientation, poseFromDeviceOrientation } from './devicePose';
import { HeadingFusion } from './fusion';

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
 * alpha (Android `deviceorientation` without `absolute`) gives no heading on its own,
 * because Chrome PWAs were seen to report ~90° regardless of the real direction;
 * watchOrientation uses it only for changes, anchored to the compass (HeadingFusion).
 * Both accepted sources are magnetic, so the declination is added.
 */
export function readingFromRaw(raw: RawOrientation, declination: number, timestamp = Date.now(), iosOffset: number | null = null): OrientationReading {
  const base = { accuracy: raw.compassAccuracy, needsCalibration: false, raw, timestamp };
  if (raw.beta === null || raw.gamma === null) {
    return { ...base, heading: null, pitch: null, roll: null, source: 'unavailable' };
  }
  let source: OrientationSource;
  let alpha: number;
  if (raw.compassHeading !== null && raw.compassHeading >= 0) {
    source = 'ios-compass';
    if (raw.alpha === null) alpha = alphaFromCompassHeading(raw.compassHeading);
    else {
      const absolute = iosAbsoluteAlpha(raw.alpha, raw.beta, raw.gamma, raw.compassHeading, iosOffset);
      if (!absolute) {
        // Ambiguous compass sample (phone half way between portrait and flat): tilt only.
        const pose = poseFromDeviceOrientation(raw.alpha, raw.beta, raw.gamma, raw.screenAngle);
        return { ...base, heading: null, pitch: pose.pitch, roll: pose.roll, source };
      }
      alpha = absolute.alpha;
    }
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
    mapHeading: normalizeDegrees(mapHeadingFromDeviceOrientation(alpha, raw.beta, raw.gamma, raw.screenAngle) + declination),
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
  const fusion = new HeadingFusion();
  let lastAbsolute: OrientationReading | null = null;
  let lastAbsoluteTime = 0;
  let lastFusedTime = 0;
  let last: OrientationReading | null = null;
  let unsettledUntil = 0;
  const emit = (reading: OrientationReading) => {
    const now = reading.timestamp;
    if (last?.heading != null && reading.heading !== null && now - last.timestamp < 150
      && Math.abs(signedAngleDifference(reading.heading, last.heading)) > JUMP_LIMIT) {
      unsettledUntil = now + 3_000;
    }
    if (now < unsettledUntil) reading.needsCalibration = true;
    last = reading;
    onReading(reading);
  };
  // Android: absolute (compass) events. While the gyroscope stream runs, they only steer the fusion.
  const onAbsolute = (event: DeviceOrientationEvent) => {
    const now = Date.now();
    const reading = readingFromRaw(rawFromEvent(event, true), declination(), now);
    lastAbsolute = reading;
    lastAbsoluteTime = now;
    if (reading.mapHeading != null) fusion.absolute(reading.mapHeading, now);
    if (now - lastFusedTime < 300) return;
    emit({ ...reading, fused: false });
  };
  // Relative events: gyroscope based on Android, and on iOS also carrying the compass heading.
  const onRelative = (event: DeviceOrientationEvent) => {
    const now = Date.now();
    const raw = rawFromEvent(event, false);
    const compass = raw.compassHeading !== null && raw.compassHeading >= 0;
    if (raw.alpha === null || raw.beta === null || raw.gamma === null || (raw.absolute && !compass)) {
      // No usable gyroscope stream: behave as before (absolute values or no heading).
      if (now - lastAbsoluteTime < 1_000) return;
      emit({ ...readingFromRaw(raw, declination(), now), fused: false });
      return;
    }
    const gyro = poseFromDeviceOrientation(raw.alpha, raw.beta, raw.gamma, raw.screenAngle);
    // The fusion pairs gyroscope and compass by the map direction: unlike the camera azimuth it stays
    // well defined when the phone lies flat. The offset between both is the same for any direction.
    const gyroMap = mapHeadingFromDeviceOrientation(raw.alpha, raw.beta, raw.gamma, raw.screenAngle);
    fusion.relative(gyroMap, now);
    let reference = lastAbsolute;
    if (compass) {
      // The offset the fusion holds (minus the declination) resolves ambiguous iOS samples.
      const offset = fusion.offset === null ? null : normalizeDegrees(fusion.offset - declination());
      reference = readingFromRaw(raw, declination(), now, offset === null ? null : offset > 180 ? offset - 360 : offset);
      if (reference.mapHeading != null) fusion.absolute(reference.mapHeading, now);
    } else if (now - lastAbsoluteTime > 2_000) {
      reference = null;
    }
    const mapHeading = fusion.ready && reference ? fusion.relative(gyroMap, now) : null;
    const heading = mapHeading === null || fusion.offset === null ? null : normalizeDegrees(gyro.heading + fusion.offset);
    if (heading === null || !reference) {
      if (now - lastAbsoluteTime < 1_000) return;
      emit({ ...readingFromRaw(raw, declination(), now), fused: false });
      return;
    }
    lastFusedTime = now;
    emit({ ...reference, heading, mapHeading, pitch: gyro.pitch, roll: gyro.roll, fused: true, raw, timestamp: now });
  };
  window.addEventListener('deviceorientationabsolute', onAbsolute as EventListener, true);
  window.addEventListener('deviceorientation', onRelative, true);
  return () => {
    window.removeEventListener('deviceorientationabsolute', onAbsolute as EventListener, true);
    window.removeEventListener('deviceorientation', onRelative, true);
  };
}
