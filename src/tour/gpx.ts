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
  /** When the point was recorded (ms since 1970, UTC), if the file says; planned routes have none. */
  time?: number;
  /** Recorded again at the same place until then (a rest): the time of the last repeat. */
  until?: number;
  /** First point after a gap in the recording. */
  breakBefore?: true;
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

/** Earliest and latest time a track point may carry (GPS week rollovers and empty clocks give 1980 or 2000). */
const FIRST_TIME = Date.UTC(2001, 0, 1);
const LAST_TIME = Date.UTC(2100, 0, 1);

/**
 * The time of a GPX point: ISO 8601 as GPX writes it (`2026-07-18T09:12:31Z`, with fractions or an
 * offset). Without a zone the time counts as UTC, as GPX demands. Null for anything else.
 */
export function gpxTime(text: string | undefined): number | null {
  const match = /^\s*(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:[.,](\d+))?\s*(Z|[+-]\d{2}:?\d{2})?\s*$/i.exec(text ?? '');
  if (!match) return null;
  const [, y, mo, d, h, mi, sec, fraction, zone] = match;
  const month = Number(mo);
  const day = Number(d);
  const hour = Number(h);
  const minute = Number(mi);
  const second = Number(sec);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 60) return null;
  let time = Date.UTC(Number(y), month - 1, day, hour, minute, second) + (fraction ? Math.round(Number(`0.${fraction}`) * 1_000) : 0);
  if (zone && zone.toUpperCase() !== 'Z') {
    const sign = zone[0] === '-' ? -1 : 1;
    const digits = zone.slice(1).replace(':', '');
    time -= sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2))) * 60_000;
  }
  return time >= FIRST_TIME && time < LAST_TIME ? time : null;
}

function readPoints(text: string, tag: 'trkpt' | 'rtept'): TrackPoint[] {
  const pattern = new RegExp(`<${PREFIX}${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${PREFIX}${tag}\\s*>)`, 'g');
  const elePattern = new RegExp(`<${PREFIX}ele\\b[^>]*>([^<]*)<`);
  const timePattern = new RegExp(`<${PREFIX}time\\b[^>]*>([^<]*)<`);
  const points: TrackPoint[] = [];
  for (const match of text.matchAll(pattern)) {
    const lat = attribute(match[1], 'lat');
    const lon = attribute(match[1], 'lon');
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const eleText = match[2] ? elePattern.exec(match[2])?.[1] : undefined;
    const eleValue = eleText !== undefined && eleText.trim() !== '' ? Number(eleText) : Number.NaN;
    const ele = Number.isFinite(eleValue) && eleValue > -500 && eleValue < 9_000 ? eleValue : null;
    const time = match[2] ? gpxTime(timePattern.exec(match[2])?.[1]) : null;
    const last = points[points.length - 1];
    if (last && last.lat === lat && last.lon === lon) {
      if (last.ele === null) last.ele = ele;
      if (time !== null && last.time !== undefined && time > last.time) last.until = time;
      continue;
    }
    points.push(time === null ? { lat, lon, ele } : { lat, lon, ele, time });
  }
  return points;
}

function readSections(text: string, section: 'trkseg' | 'rte', tag: 'trkpt' | 'rtept'): TrackPoint[] {
  const pattern = new RegExp(`<${PREFIX}${section}\\b[^>]*>([\\s\\S]*?)</${PREFIX}${section}\\s*>`, 'g');
  const points: TrackPoint[] = [];
  for (const match of text.matchAll(pattern)) {
    const part = readPoints(match[1], tag);
    if (points.length && part.length) part[0].breakBefore = true;
    for (const point of part) points.push(point);
  }
  return points.length ? points : readPoints(text, tag);
}

/** Track (or route) and name of a GPX file. Throws with a message for the user. */
export function parseGpx(text: string): ParsedGpx {
  if (!new RegExp(`<${PREFIX}gpx\\b`).test(text)) throw new Error('Das ist keine GPX-Datei.');
  // Comments and waypoints could carry names and points that are not part of the tour.
  const body = text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(new RegExp(`<${PREFIX}wpt\\b[^>]*?(?:/>|>[\\s\\S]*?</${PREFIX}wpt\\s*>)`, 'g'), '');
  let points = readSections(body, 'trkseg', 'trkpt');
  let kind: 'trk' | 'rte' = 'trk';
  if (points.length < 2) {
    points = readSections(body, 'rte', 'rtept');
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

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** A GPX 1.1 file with one track, for passing a tour on as a file (Komoot, Garmin and BergFuchs read it). */
export function writeGpx(name: string, points: readonly TrackPoint[], options?: { timestamps: boolean; breaks?: ReadonlySet<number> }): string {
  const safe = escapeXml(name);
  const lines = points.map((point, index) => {
    const position = `lat="${point.lat.toFixed(6)}" lon="${point.lon.toFixed(6)}"`;
    const height = point.ele === null ? '' : `<ele>${point.ele.toFixed(1)}</ele>`;
    const time = options?.timestamps && point.time !== undefined ? `<time>${new Date(point.time).toISOString()}</time>` : '';
    const start = index && (point.breakBefore || options?.breaks?.has(index)) ? '</trkseg><trkseg>\n' : '';
    return start + (height || time ? `<trkpt ${position}>${height}${time}</trkpt>` : `<trkpt ${position}/>`);
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="BergFuchs" xmlns="http://www.topografix.com/GPX/1/1">
 <metadata><name>${safe}</name></metadata>
 <trk><name>${safe}</name><trkseg>
${lines.join('\n')}
 </trkseg></trk>
</gpx>
`;
}

/** A file name from a tour name: letters, digits, dashes; „tour“ if nothing is left. */
export function gpxFileName(name: string): string {
  const umlauts: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss' };
  const base = name.replace(/[äöüÄÖÜß]/g, (char) => umlauts[char]).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `${base || 'tour'}.gpx`;
}
