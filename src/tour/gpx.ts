/**
 * Reads the track of a GPX file (Komoot, Outdooractive, Garmin and others): the track points, or the
 * route points if there is no track, with heights, and the tour name. Waypoints are ignored.
 * A small text parser instead of DOMParser, so that it works the same everywhere and in tests.
 */

export interface TrackPoint {
  lat: number;
  lon: number;
  /** Height in metres from the file; null if the file has none here. */
  ele: number | null;
}

export interface ParsedGpx {
  name: string | null;
  points: TrackPoint[];
}

const PREFIX = '(?:[\\w.-]+:)?';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Text content of an element: CDATA unwrapped, entities decoded, white space collapsed. */
export function xmlText(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, inner: string) => inner.replace(/&/g, '&amp;'))
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, code: string) => {
      if (code[0] === '#') {
        const value = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return Number.isFinite(value) && value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : '';
      }
      return ENTITIES[code.toLowerCase()] ?? whole;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function attribute(attributes: string, name: string): number {
  const match = new RegExp(`\\b${name}\\s*=\\s*(["'])\\s*([^"']*?)\\s*\\1`).exec(attributes);
  return match ? Number(match[2]) : Number.NaN;
}

function firstName(block: string): string | null {
  const match = new RegExp(`<${PREFIX}name\\b[^>]*>([\\s\\S]*?)</${PREFIX}name\\s*>`).exec(block);
  const name = match ? xmlText(match[1]) : '';
  return name || null;
}

function readPoints(text: string, tag: 'trkpt' | 'rtept'): TrackPoint[] {
  const pattern = new RegExp(`<${PREFIX}${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${PREFIX}${tag}\\s*>)`, 'g');
  const elePattern = new RegExp(`<${PREFIX}ele\\b[^>]*>([^<]*)<`);
  const points: TrackPoint[] = [];
  for (const match of text.matchAll(pattern)) {
    const lat = attribute(match[1], 'lat');
    const lon = attribute(match[1], 'lon');
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const eleText = match[2] ? elePattern.exec(match[2])?.[1] : undefined;
    const eleValue = eleText !== undefined && eleText.trim() !== '' ? Number(eleText) : Number.NaN;
    const ele = Number.isFinite(eleValue) && eleValue > -500 && eleValue < 9_000 ? eleValue : null;
    const last = points[points.length - 1];
    if (last && last.lat === lat && last.lon === lon) {
      if (last.ele === null) last.ele = ele;
      continue;
    }
    points.push({ lat, lon, ele });
  }
  return points;
}

/** Track (or route) and name of a GPX file. Throws with a message for the user. */
export function parseGpx(text: string): ParsedGpx {
  if (!new RegExp(`<${PREFIX}gpx\\b`).test(text)) throw new Error('Das ist keine GPX-Datei.');
  // Comments and waypoints could carry names and points that are not part of the tour.
  const body = text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(new RegExp(`<${PREFIX}wpt\\b[^>]*?(?:/>|>[\\s\\S]*?</${PREFIX}wpt\\s*>)`, 'g'), '');
  let points = readPoints(body, 'trkpt');
  let kind: 'trk' | 'rte' = 'trk';
  if (points.length < 2) {
    points = readPoints(body, 'rtept');
    kind = 'rte';
  }
  if (points.length < 2) {
    throw new Error(/<(?:[\w.-]+:)?wpt\b/.test(text)
      ? 'Die GPX-Datei enthält nur Wegpunkte, aber keine Strecke.'
      : 'In der GPX-Datei steht keine Strecke.');
  }
  // The name of the track itself (before its first segment or point), else the file's own name
  // (not the author's or the copyright holder's).
  const trackStart = new RegExp(`<${PREFIX}${kind}\\b[^>]*>([\\s\\S]*?)<${PREFIX}(?:trkseg|trkpt|rtept)\\b`).exec(body)?.[1];
  const metadata = new RegExp(`<${PREFIX}metadata\\b[^>]*>([\\s\\S]*?)</${PREFIX}metadata\\s*>`).exec(body)?.[1]
    ?.replace(new RegExp(`<${PREFIX}(author|copyright|link)\\b[\\s\\S]*?</${PREFIX}\\1\\s*>`, 'g'), '');
  const name = (trackStart ? firstName(trackStart) : null) ?? (metadata ? firstName(metadata) : null);
  return { name, points };
}
