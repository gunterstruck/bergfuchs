/**
 * Handing a destination over to a navigation app: BergFuchs works out no route itself (see
 * docs/POSITIONIERUNG.md). A tap opens a map app with the destination; that app finds the way and
 * your position. Only the destination goes into the link, never where you are.
 *
 * Link formats, as documented by their makers:
 * - Google Maps URLs: https://www.google.com/maps/dir/?api=1&destination=…&travelmode=bicycling|walking
 *   (without origin the app starts from the device's position; opens the app where it is installed).
 * - Apple Maps unified URLs (iOS 18.4, macOS 15.4): https://maps.apple.com/directions?destination=…&mode=cycling|walking.
 *   Older iOS: the classic form ?daddr=…&dirflg=w (walking; no flag for cycling, Maps uses its own mode).
 * - Android: a geo: link with the point and a name; Android asks which map app opens it
 *   (Organic Maps, OsmAnd, Google Maps and others). The mode is chosen there.
 * Pure functions, no DOM.
 */

export type NaviMode = 'bike' | 'foot';
export type NaviPlatform = 'android' | 'apple' | 'other';

export interface NaviTarget {
  lat: number;
  lon: number;
  /** Shown in the geo: link and the dialog; not sent to Google or Apple. */
  name: string;
}

export interface NaviLink {
  id: 'choose' | 'apple' | 'google';
  label: string;
  /** Second line under the label. */
  detail: string;
  href: string;
  /** Opens outside the app (https); a geo: link stays in the window so Android can hand it on. */
  external: boolean;
}

/** About a metre: enough to find a car park or a summit, and the same in every link. */
export function coord(value: number): string {
  return value.toFixed(5);
}

/** For copying into any app: „47.42110, 10.98530“. */
export function coordinateText(target: NaviTarget): string {
  return `${coord(target.lat)}, ${coord(target.lon)}`;
}

/** Android, an Apple device (iPhone, iPad, which may report itself as a Mac, and the Mac), or other. */
export function platformOf(userAgent: string): NaviPlatform {
  if (/Android/i.test(userAgent)) return 'android';
  if (/iPad|iPhone|iPod|Macintosh/.test(userAgent)) return 'apple';
  return 'other';
}

/**
 * The iOS version in the user agent, or null where there is none (Mac, iPad as desktop). Safari on
 * iOS 26 still reports 18_6, which is new enough for the unified links.
 */
export function iosVersion(userAgent: string): number | null {
  const match = /(?:iPhone|iPad|iPod).*? OS (\d+)_(\d+)/.exec(userAgent);
  return match ? Number(match[1]) + Number(match[2]) / 100 : null;
}

/** A name for the geo: link: no brackets (they end the name there), short. */
function geoLabel(name: string): string {
  const clean = name.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  return clean || 'Ziel';
}

export function geoUri(target: NaviTarget): string {
  const point = `${coord(target.lat)},${coord(target.lon)}`;
  return `geo:${point}?q=${point}(${encodeURIComponent(geoLabel(target.name))})`;
}

export function googleUrl(target: NaviTarget, mode: NaviMode): string {
  const travel = mode === 'bike' ? 'bicycling' : 'walking';
  return `https://www.google.com/maps/dir/?api=1&destination=${coord(target.lat)}%2C${coord(target.lon)}&travelmode=${travel}`;
}

export function appleUrl(target: NaviTarget, mode: NaviMode, userAgent: string): string {
  const point = `${coord(target.lat)}%2C${coord(target.lon)}`;
  const ios = iosVersion(userAgent);
  if (ios !== null && ios < 18.04) {
    return `https://maps.apple.com/?daddr=${point}${mode === 'foot' ? '&dirflg=w' : ''}`;
  }
  return `https://maps.apple.com/directions?destination=${point}&mode=${mode === 'bike' ? 'cycling' : 'walking'}`;
}

/** The choices for this device, the most fitting first. */
export function naviLinks(target: NaviTarget, mode: NaviMode, platform: NaviPlatform, userAgent: string): NaviLink[] {
  const google: NaviLink = {
    id: 'google',
    label: 'Google Maps',
    detail: mode === 'bike' ? 'Radroute, als App oder im Browser' : 'Fußweg, als App oder im Browser',
    href: googleUrl(target, mode),
    external: true,
  };
  if (platform === 'android') {
    return [
      { id: 'choose', label: 'Navi-App wählen', detail: 'z. B. Organic Maps, OsmAnd; Rad oder Fuß wählst du dort', href: geoUri(target), external: false },
      google,
    ];
  }
  if (platform === 'apple') {
    const old = (iosVersion(userAgent) ?? 99) < 18.04;
    const detail = mode === 'bike'
      ? (old ? 'Ziel gesetzt; Rad wählst du in Karten' : 'Radroute in Apple Karten')
      : 'Fußweg in Apple Karten';
    return [{ id: 'apple', label: 'Apple Karten', detail, href: appleUrl(target, mode, userAgent), external: true }, google];
  }
  return [google];
}
