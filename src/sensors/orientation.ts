import type { OrientationReading } from '../types';
import { normalizeDegrees } from '../geo/angles';

interface WebKitOrientationEvent extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
}

interface OrientationEventConstructorWithPermission {
  requestPermission?: (absolute?: boolean) => Promise<'granted' | 'denied'>;
}

export async function requestOrientationPermission(): Promise<boolean> {
  const constructor = DeviceOrientationEvent as unknown as OrientationEventConstructorWithPermission;
  if (!constructor.requestPermission) return true;
  try {
    return (await constructor.requestPermission(true)) === 'granted';
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return (await constructor.requestPermission()) === 'granted';
  }
}

function screenAngle(): number {
  return screen.orientation?.angle ?? (window.orientation as number | undefined) ?? 0;
}

function readingFromEvent(event: DeviceOrientationEvent): OrientationReading {
  const webkitEvent = event as WebKitOrientationEvent;
  if (typeof webkitEvent.webkitCompassHeading === 'number') {
    return {
      heading: normalizeDegrees(webkitEvent.webkitCompassHeading + screenAngle()),
      pitch: event.beta,
      roll: event.gamma,
      accuracy: webkitEvent.webkitCompassAccuracy ?? null,
      source: 'ios-compass',
    };
  }

  if (typeof event.alpha === 'number') {
    return {
      heading: normalizeDegrees(360 - event.alpha + screenAngle()),
      pitch: event.beta,
      roll: event.gamma,
      accuracy: null,
      source: event.absolute ? 'absolute-orientation' : 'relative-orientation',
    };
  }

  return { heading: null, pitch: event.beta, roll: event.gamma, accuracy: null, source: 'unavailable' };
}

export function watchOrientation(onReading: (reading: OrientationReading) => void): () => void {
  let lastAbsoluteReading = 0;
  const onAbsolute = (event: DeviceOrientationEvent) => {
    lastAbsoluteReading = Date.now();
    onReading(readingFromEvent(event));
  };
  const onRelative = (event: DeviceOrientationEvent) => {
    if (Date.now() - lastAbsoluteReading < 1_000) return;
    onReading(readingFromEvent(event));
  };
  window.addEventListener('deviceorientationabsolute', onAbsolute, true);
  window.addEventListener('deviceorientation', onRelative, true);
  return () => {
    window.removeEventListener('deviceorientationabsolute', onAbsolute, true);
    window.removeEventListener('deviceorientation', onRelative, true);
  };
}
