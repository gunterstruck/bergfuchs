import { Vector3, type PerspectiveCamera } from 'three';
import { linePoint, type DrapedLine } from '../flight/drape';
import { CURVATURE, fromLocal, toLocal, type GeoPoint } from '../flight/localFrame';
import { PRIVATE_RADIUS } from '../flight/privateZone';
import { loadPoiIndex, PoiStore, poiTilesAround } from '../peaks/loadPeaks';
import { KIND_ICON, labelPriority, layoutLabels, type LabelCandidate, type PlacedLabel } from '../render/labels';
import type { Peak } from '../types';

const POIS = '/data/pois/de/';
const CORRIDOR = 2_500;
const MAX_LABELS = 2;
const CREDIT = 'Sehenswürdigkeiten: © OpenStreetMap-Mitwirkende (ODbL) · Wikidata (CC0)';
type Ground = (x: number, z: number) => number;
type WorldPoint = { x: number; y: number; z: number };
type ScreenPoint = { x: number; y: number };

export interface FlightLandmark extends WorldPoint {
  id: string;
  title: string;
  kind: NonNullable<Peak['kind']>;
  priority: number;
}

export { CREDIT as LANDMARK_CREDIT, MAX_LABELS as MAX_FLIGHT_LANDMARKS };

/** One request shared by the preview and the film, even if the dialog opens mid-load. */
export class FlightLandmarks {
  items: readonly FlightLandmark[] = [];
  incomplete = false;
  pending: Promise<void> | null = null;
  onChange?: () => void;
  private request?: AbortController;

  constructor(private readonly center: GeoPoint, private readonly line: DrapedLine, private readonly ground: Ground) {
    this.load();
  }

  load(): void {
    if (this.pending) return;
    const request = this.request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 15_000);
    const cache = this.incomplete ? 'reload' : 'default';
    this.pending = loadFlightLandmarks(this.center, this.line, this.ground, request.signal, cache).then(
      ({ landmarks, incomplete }) => {
        // A retry can reach different tiles. Keep the good results from both attempts.
        const items = new Map((incomplete ? this.items : []).map((item) => [item.id, item]));
        for (const item of landmarks) items.set(item.id, item);
        this.items = [...items.values()];
        this.incomplete = incomplete;
      },
      () => { this.incomplete = true; },
    ).finally(() => {
      clearTimeout(timeout);
      this.pending = null;
      this.onChange?.();
    });
    this.onChange?.();
  }

  dispose(): void {
    this.onChange = undefined;
    this.request?.abort();
  }
}

/** Load each intersecting tile once. One unavailable tile must not hide its neighbours. */
async function loadFlightLandmarks(center: GeoPoint, line: DrapedLine, ground: Ground, signal: AbortSignal, cache: RequestCache) {
  const index = await loadPoiIndex(POIS, signal, cache);
  const store = new PoiStore(POIS, index);
  const count = Math.max(1, Math.min(140, Math.ceil(line.length / 5_000)));
  const tiles = new Map<string, { x: number; y: number }>();
  for (let i = 0; i <= count; i++) {
    const { x, z } = linePoint(line, i * line.length / count);
    const { lat, lon } = fromLocal(center, x, -z);
    for (const tile of poiTilesAround(index, lat, lon, CORRIDOR + line.length / count / 2)) {
      tiles.set(store.tileUrl(tile.x, tile.y), tile);
    }
  }
  const loaded = await Promise.allSettled([...tiles.values()].map(({ x, y }) => store.tile(x, y, { signal, cache })));
  const pois = new Map<number | string, Peak>();
  for (const tile of loaded) {
    if (tile.status === 'fulfilled') for (const poi of tile.value) pois.set(poi.id, poi);
  }
  const samples = Math.max(1, Math.min(1_200, Math.ceil(line.length / 350)));
  const route = Array.from({ length: samples + 1 }, (_, i) => linePoint(line, i * line.length / samples));
  const landmarks: FlightLandmark[] = [];
  for (const poi of pois.values()) {
    const { east: x, north } = toLocal(center, poi.lat, poi.lon);
    const z = -north;
    let nearest = Infinity;
    for (const point of route) nearest = Math.min(nearest, (point.x - x) ** 2 + (point.z - z) ** 2);
    if (nearest > CORRIDOR ** 2) continue;
    const kind = poi.kind ?? 'peak';
    const name = poi.name.length > 30 ? poi.name.slice(0, 29).trimEnd() + '…' : poi.name;
    landmarks.push({
      id: String(poi.id),
      title: `${KIND_ICON[kind]} ${name}`,
      kind,
      x,
      y: Math.max(ground(x, z), poi.ele) + 10,
      z,
      priority: labelPriority(kind, poi.ele, Math.sqrt(nearest), poi.relief ?? poi.prominence, poi.links)
        + (kind === 'castle' || kind === 'tower' || kind === 'building' ? 440 : 0),
    });
  }
  return { landmarks, incomplete: loaded.some((tile) => tile.status === 'rejected') };
}

export function landmarksOutsidePrivateZones(landmarks: readonly FlightLandmark[], line: DrapedLine): FlightLandmark[] {
  const ends = [linePoint(line, 0), linePoint(line, line.length)];
  return landmarks.filter(({ x, z }) => ends.every((end) => Math.hypot(end.x - x, end.z - z) > PRIVATE_RADIUS));
}

/** Project a point on the curved terrain, hiding it when a hill is in the way. */
export function projectFlightLabel(point: WorldPoint, camera: PerspectiveCamera, ground: Ground, width: number, height: number): ScreenPoint | null {
  const eye = camera.position;
  const dx = point.x - eye.x;
  const dz = point.z - eye.z;
  const drop = (dx * dx + dz * dz) * CURVATURE;
  const top = point.y - drop;
  const projected = new Vector3(point.x, top, point.z).project(camera);
  if (projected.z < -1 || projected.z > 1 || Math.abs(projected.x) > 1.05 || Math.abs(projected.y) > 1.05) return null;
  for (let k = 2; k < 30; k += 1) {
    const t = k / 30;
    const height = ground(eye.x + dx * t, eye.z + dz * t) - drop * t * t;
    if (height > eye.y + (top - eye.y) * t + 2) return null;
  }
  return { x: (projected.x + 1) * width / 2, y: (1 - projected.y) * height / 2 };
}

export function placeFlightLandmarks(
  landmarks: readonly FlightLandmark[], camera: PerspectiveCamera, ground: Ground,
  width: number, height: number, blocked: readonly ScreenPoint[], bottom: number,
): PlacedLabel[] {
  const candidates: LabelCandidate[] = [];
  for (const landmark of landmarks) {
    const distance = Math.hypot(landmark.x - camera.position.x, landmark.z - camera.position.z);
    if (distance > 18_000) continue;
    const point = projectFlightLabel(landmark, camera, ground, width, height);
    if (!point || point.y > bottom || blocked.some((mark) => Math.abs(point.x - mark.x) < 120 && Math.abs(point.y - mark.y) < 44)) continue;
    const { id, title, kind, priority } = landmark;
    candidates.push({ ...point, id, title, subtitle: '', kind, priority: priority - distance / 20 });
  }
  return layoutLabels(candidates, {
    width, height, maxLabels: MAX_LABELS, maxRows: 1,
    topMargin: height * 0.21, rowHeight: 24, gap: 9, charWidth: 6.7, padding: 18,
  });
}
