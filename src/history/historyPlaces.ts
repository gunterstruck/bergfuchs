/**
 * „Damals und heute“: aerial images of chosen places from two years, cut beforehand from the
 * Land's service and served by BergFuchs itself (public/data/history, built and checked with
 * scripts/build_history.py). This file holds the pure parts: the data, the projection of a tour
 * onto the image and the credit lines each licence asks for.
 */

export interface HistoryLicence {
  id: string;
  name: string;
  url: string;
}

export interface HistoryImage {
  year: number;
  /** Served path of the WebP. */
  file: string;
  service: string;
  layer: string;
  licence: HistoryLicence;
  /** The source note in the wording the provider asks for. */
  attribution: string;
  /** URI of the data set. */
  dataset: string;
  /** What BergFuchs changed (named in the credit where the licence asks for it). */
  changes: string;
  /** The service's licence sentence, word for word, as last checked. */
  serviceText: string;
  /** Date of the last successful check (YYYY-MM-DD). */
  checked: string;
}

export interface HistoryBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface HistoryPlace {
  id: string;
  name: string;
  /** Latitude and longitude of the image edges (the image is linear in both, EPSG:4326). */
  bbox: HistoryBox;
  /** Width and height in pixels. */
  size: [number, number];
  metresPerPixel: number;
  /** A tour drawn over both years (served GPX), optional. */
  tour?: string;
  tourCredit?: string;
  /** Oldest first. */
  images: HistoryImage[];
}

export interface HistoryIndex {
  version: number;
  places: HistoryPlace[];
}

export const HISTORY_URL = '/data/history/places.json';

/** Licences under which an image may be cut, scaled, blended and shown in a shared film. */
export const OPEN_LICENCES: Readonly<Record<string, { attribution: boolean; markChanges: boolean }>> = {
  'dl-de/zero-2-0': { attribution: false, markChanges: false },
  'dl-de/by-2-0': { attribution: true, markChanges: true },
  'cc-by-4.0': { attribution: true, markChanges: true },
};

/** Pixel position of a point on the image (may lie outside). */
export function toImage(lat: number, lon: number, place: Pick<HistoryPlace, 'bbox' | 'size'>): { x: number; y: number } {
  const { south, west, north, east } = place.bbox;
  const [width, height] = place.size;
  return { x: ((lon - west) / (east - west)) * width, y: ((north - lat) / (north - south)) * height };
}

/** SVG path of a line on the image, one decimal; a new segment where the line breaks. */
export function trackPath(points: readonly { lat: number; lon: number; breakBefore?: boolean }[], place: Pick<HistoryPlace, 'bbox' | 'size'>): string {
  let path = '';
  points.forEach((point, index) => {
    const { x, y } = toImage(point.lat, point.lon, place);
    path += `${index === 0 || point.breakBefore ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  return path;
}

/** Centre of the line's extent on the image, to start the view there. */
export function trackCentre(points: readonly { lat: number; lon: number }[], place: Pick<HistoryPlace, 'bbox' | 'size'>): { x: number; y: number } {
  if (!points.length) return { x: place.size[0] / 2, y: place.size[1] / 2 };
  const xs = points.map((p) => toImage(p.lat, p.lon, place).x);
  const ys = points.map((p) => toImage(p.lat, p.lon, place).y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/** Where the divider stands on the image (CSS pixels of the scaled image) for a share of the visible width. */
export function dividerX(share: number, scrollLeft: number, visibleWidth: number, imageWidth: number): number {
  const x = scrollLeft + Math.min(1, Math.max(0, share)) * visibleWidth;
  return Math.min(imageWidth, Math.max(0, x));
}

/** Scale that fills the view with the image (it overflows in one direction and can be moved). */
export function fillScale(viewWidth: number, viewHeight: number, size: readonly [number, number], zoom = 1): number {
  return Math.max(viewWidth / size[0], viewHeight / size[1]) * zoom;
}

/** Plain text of the source note for one image, as the licence asks. */
export function creditText(image: HistoryImage): string {
  const rules = OPEN_LICENCES[image.licence.id];
  const parts = [`Luftbild ${image.year}: ${image.attribution}`, image.licence.id];
  if (rules?.attribution) parts.push(`Datensatz ${image.dataset}`);
  if (rules?.markChanges) parts.push(`Daten geändert (${image.changes})`);
  return parts.join(' · ');
}

/** Is an entry complete enough to be shown? Licence known, source note, check date and file. */
export function usableImage(image: HistoryImage): boolean {
  const rules = OPEN_LICENCES[image.licence?.id];
  if (!rules) return false;
  if (!image.file || !image.serviceText || !/^\d{4}-\d{2}-\d{2}$/.test(image.checked ?? '')) return false;
  if (rules.attribution && (!image.attribution || !image.dataset)) return false;
  if (rules.markChanges && !image.changes) return false;
  return true;
}
