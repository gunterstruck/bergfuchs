/**
 * Tour overview with a map to move and zoom, an elevation profile and a panorama from any point.
 * The terrain worker ends when the view closes.
 */
import './desk.css';
import { haversineDistance } from '../geo/distance';
import { labelPriority } from '../render/labels';
import { drawMap, hitAt, mapPoint, PLACE_MAX_MPP, type MapFrame, type MapHit, type MapPoi, type ReliefLayer } from '../render/mapView';
import { MapStyleControl, mapStyleMarkup, osmAttribution } from '../render/mapStyle';
import { TOUR_COLOUR } from '../render/tourLayer';
import { HorizonClient, type HorizonResult } from '../terrain/horizonClient';
import { fromLocal, toLocal } from '../terrain/reliefMap';
import { regionFor, type RegionInfo } from '../terrain/regions';
import { TourGeometry, type Tour } from '../tour/tour';
import { sightSamples } from '../tour/tourSight';
import type { TourSummary } from '../tour/tourStore';
import { tourSummary } from '../tour/tourUi';
import type { Peak, Place } from '../types';
import { compassName, formatDistance, formatNumber } from '../ui/describe';
import { alongAtX, highestIndex, profileLayout, profileSvg, profileX, profileY, type ProfileLayout } from './deskProfile';
import { bestHeading, drawOverview, drawPanorama, fitHorizonY, normalize, panoramaHitAt, type PanoramaHit, type PanoramaPoi, type PanoramaTour } from './panorama';
import { AREA_WITH_BORDER } from '../terrain/coverageArea';

export const DESK_HASH = '#ansicht';

/** Touch screen without a mouse: the hints speak of tapping. */
const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export const DESK_MARKUP = `
  <main class="desk" id="desk" hidden>
    <header class="desk-head">
      <button type="button" class="desk-back" id="desk-close" aria-label="Zurück zur Startseite">←</button>
      <img src="/icons/bergfuchs.svg" alt="" class="desk-logo" />
      <div class="desk-title">
        <p class="eyebrow">TOUR ANSEHEN</p>
        <h1 id="desk-name">–</h1>
        <p class="desk-summary" id="desk-summary"></p>
      </div>
      <div class="desk-actions">
        <label class="desk-pick"><span>Gespeicherte Touren</span><select id="desk-tours"></select></label>
        <button type="button" class="desk-button" id="desk-load">＋ GPX-Datei</button>
        <button type="button" class="desk-button" id="desk-flight">🏔 Tourflug in 3D</button>
        <button type="button" class="desk-button desk-primary" id="desk-share">Aufs Handy · QR-Code</button>
      </div>
    </header>
    <section class="desk-map" aria-label="Karte">
      <canvas id="desk-map" role="img" aria-label="Karte mit der Tour. Ein Klick wählt den Punkt für das Panorama."></canvas>
      ${mapStyleMarkup('desk-map-style', 'desk-map')}
      <div class="desk-map-tools">
        <button type="button" id="desk-zoom-in" aria-label="Karte vergrößern" title="Vergrößern">+</button>
        <button type="button" id="desk-zoom-out" aria-label="Karte verkleinern" title="Verkleinern">−</button>
        <button type="button" id="desk-fit" aria-label="Ganze Tour zeigen" title="Ganze Tour zeigen">⤢</button>
      </div>
      <p class="desk-map-hint" id="desk-map-hint">Ziehen verschiebt, Mausrad zoomt. Ein Klick auf die Tour, einen Gipfel oder irgendeinen Punkt zeigt das Panorama von dort.</p>
      <p class="map-osm-source" id="desk-map-source">${osmAttribution}</p>
    </section>
    <aside class="desk-side">
      <section class="desk-card">
        <h2>Höhenprofil</h2>
        <div class="desk-profile" id="desk-profile-box" tabindex="0" aria-label="Höhenprofil: Klick wählt den Punkt, Pfeiltasten wandern die Tour entlang">
          <svg id="desk-profile" aria-hidden="true"></svg>
          <div class="desk-profile-cursor" id="desk-profile-cursor" hidden><span id="desk-profile-tip"></span></div>
        </div>
        <p class="desk-note" id="desk-profile-note"></p>
      </section>
      <section class="desk-card">
        <h2 id="desk-point-title">Gewählter Punkt</h2>
        <dl class="desk-facts" id="desk-point"></dl>
      </section>
    </aside>
    <section class="desk-pano" aria-labelledby="desk-pano-title">
      <header class="desk-pano-head">
        <div><p class="eyebrow" id="desk-pano-kind">PANORAMA</p><h2 id="desk-pano-title">–</h2></div>
        <div class="desk-pano-tools">
          <button type="button" id="desk-turn-left" aria-label="Nach links drehen" title="Nach links drehen">◀</button>
          <span id="desk-pano-heading" aria-live="polite">–</span>
          <button type="button" id="desk-turn-right" aria-label="Nach rechts drehen" title="Nach rechts drehen">▶</button>
          <button type="button" id="desk-pano-out" aria-label="Weiter herauszoomen" title="Mehr Rundblick">−</button>
          <button type="button" id="desk-pano-in" aria-label="Hineinzoomen" title="Näher heran">+</button>
        </div>
      </header>
      <div class="desk-pano-box">
        <canvas id="desk-pano" tabindex="0" role="img" aria-label="Panorama aus dem Höhenmodell. Ziehen oder Pfeiltasten drehen den Blick."></canvas>
        <p class="desk-pano-status" id="desk-pano-status" role="status"></p>
      </div>
      <canvas id="desk-overview" class="desk-overview" aria-label="Rundblick: Ein Klick wählt die Richtung."></canvas>
      <p class="desk-note">Gezeichnet aus dem Geländemodell, mit Erdkrümmung und Lichtbrechung, bis 150 km weit. Ohne Bäume und Häuser; die Tour ist rosa, gestrichelt wo Gelände sie verdeckt. <span id="desk-pano-click">Ein Klick</span> auf einen Namen zeigt den Gipfel auf der Karte.</p>
    </section>
    <p class="desk-toast" id="desk-toast" role="status" hidden></p>
  </main>`;

/** The overlay while a file is dragged over the page. */
export const DROP_MARKUP = '<div class="drop-zone" id="drop-zone" hidden><p><strong>GPX-Datei hier ablegen</strong><span>BergFuchs zeigt sie mit Karte, Höhenprofil und Panorama. Die Datei bleibt auf diesem Gerät.</span></p></div>';

export interface DeskHost {
  /** Regions with terrain and labels (loaded once). */
  regions(): Promise<RegionInfo[]>;
  /** The user's own targets as label points. */
  ownPeaks(): Peak[];
  tours(): TourSummary[];
  tour(id: string): Tour | null;
  /** Makes a saved tour the active one. */
  select(id: string): void;
  /** Opens the file picker for a GPX file. */
  loadFile(): void;
  share(tour: Tour): void;
  /** Opens the tour flight in 3D. */
  fly(tour: Tour): void;
  /** Back to the start page. */
  leave(): void;
}

interface Selection {
  lat: number;
  lon: number;
  /** Metres along the tour, for a point on it. */
  along: number | null;
  kind: 'tour' | 'poi' | 'spot';
  name: string | null;
  ele: number | null;
}

interface Panorama {
  at: Selection;
  result: HorizonResult;
  pois: PanoramaPoi[];
  visible: Set<string>;
  tour: PanoramaTour | null;
}

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const RAD = Math.PI / 180;
const MPP_RANGE: [number, number] = [1.5, 800];
const SCALE_RANGE: [number, number] = [3, 40];
const MAX_RELIEF = 1_800;
/** Clicks this close to the tour line (px) pick the tour. */
const TOUR_PICK = 12;

function sizeCanvas(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(width * dpr));
  const h = Math.max(1, Math.round(height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

const coord = (value: number) => value.toFixed(4).replace('.', ',');

export class DeskView {
  private readonly root = byId('desk');
  private readonly mapCanvas = byId<HTMLCanvasElement>('desk-map');
  private readonly mapStyle = new MapStyleControl(byId('desk-map-style'), () => this.invalidate(true, false));
  private readonly mapSource = byId('desk-map-source');
  private readonly panoCanvas = byId<HTMLCanvasElement>('desk-pano');
  private readonly overviewCanvas = byId<HTMLCanvasElement>('desk-overview');
  private readonly profileBox = byId('desk-profile-box');
  private readonly profileSvgElement = byId('desk-profile') as unknown as SVGSVGElement;
  private readonly cursor = byId('desk-profile-cursor');
  private client: HorizonClient | null = null;
  private tour: Tour | null = null;
  private geometry: TourGeometry | null = null;
  private heightsFromTerrain = false;
  private region: RegionInfo | null = null;
  /** Changes with every tour shown: answers for an older one are dropped. */
  private token = 0;

  private center = { lat: 51, lon: 10 };
  private mpp = 20;
  private viewChanged = 0;
  private relief: (ReliefLayer & { mpp: number }) | null = null;
  private reliefPending = false;
  private mapPois: Peak[] = [];
  private poisKey = '';
  private poisPending = false;
  private places: Place[] = [];
  private placesKey = '';
  private placesPending = false;
  private mapHits: MapHit[] = [];
  private pointers = new Map<number, { x: number; y: number }>();
  private drag: { x: number; y: number; moved: boolean; pinch: number | null } | null = null;

  private layout: ProfileLayout | null = null;
  private hover: number | null = null;
  private selection: Selection | null = null;
  private panorama: Panorama | null = null;
  private computing = false;
  private again = false;
  private heading = 180;
  private headingChosen = false;
  private scale = 10;
  private scaleChosen = false;
  private horizonY = Number.NaN;
  private highlight: string | null = null;
  private panoHits: PanoramaHit[] = [];
  private panoDrag: { x: number; heading: number; moved: boolean } | null = null;
  private overviewDrag = false;

  private frame = 0;
  private noteTimer = 0;
  private mapDirty = false;
  private panoDirty = false;
  private font = '';
  private readonly resize = new ResizeObserver(() => {
    this.renderProfile();
    this.invalidate(true, true);
  });

  constructor(private readonly host: DeskHost) {
    byId('desk-close').addEventListener('click', () => host.leave());
    byId('desk-load').addEventListener('click', () => host.loadFile());
    if (TOUCH) byId('desk-pano-click').textContent = 'Tippen';
    byId('desk-share').addEventListener('click', () => { if (this.tour) host.share(this.tour); });
    byId('desk-flight').addEventListener('click', () => { if (this.tour) host.fly(this.tour); });
    byId<HTMLSelectElement>('desk-tours').addEventListener('change', (event) => {
      const id = (event.target as HTMLSelectElement).value;
      const tour = host.tour(id);
      if (!tour) return;
      host.select(id);
      this.show(tour);
    });
    byId('desk-zoom-in').addEventListener('click', () => this.zoomMap(0.5));
    byId('desk-zoom-out').addEventListener('click', () => this.zoomMap(2));
    byId('desk-fit').addEventListener('click', () => this.fitTour());
    byId('desk-turn-left').addEventListener('click', () => this.turn(-30));
    byId('desk-turn-right').addEventListener('click', () => this.turn(30));
    byId('desk-pano-in').addEventListener('click', () => this.zoomPanorama(1.4));
    byId('desk-pano-out').addEventListener('click', () => this.zoomPanorama(1 / 1.4));
    this.attachMap();
    this.attachProfile();
    this.attachPanorama();
  }

  get open(): boolean {
    return !this.root.hidden;
  }

  /** Shows the view with a tour. */
  show(tour: Tour): void {
    this.root.hidden = false;
    this.mapStyle.open();
    window.scrollTo(0, 0);
    this.client ??= new HorizonClient();
    for (const element of [this.mapCanvas.parentElement!, this.panoCanvas.parentElement!, this.profileBox, this.overviewCanvas]) this.resize.observe(element);
    this.token += 1;
    this.tour = tour;
    this.geometry = new TourGeometry(tour.points);
    this.heightsFromTerrain = false;
    this.region = null;
    this.selection = null;
    this.panorama = null;
    this.highlight = null;
    this.hover = null;
    this.headingChosen = false;
    this.renderHeader();
    this.renderTourList();
    this.renderPoint();
    this.setStatus('');
    this.fitTour();
    this.renderProfile();
    void this.prepare(this.token);
  }

  /** Hides the view and ends its worker (the terrain in memory goes with it). */
  hide(): void {
    this.root.hidden = true;
    this.mapStyle.stop();
    this.resize.disconnect();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.token += 1;
    this.client?.terminate();
    this.client = null;
    if (this.relief?.bitmap instanceof ImageBitmap) this.relief.bitmap.close();
    this.relief = null;
    this.reliefPending = false;
    this.computing = false;
    this.again = false;
    this.panorama = null;
    this.selection = null;
  }

  /** The list of saved tours changed (a file was loaded, a tour deleted). */
  refreshTours(): void {
    if (this.open) this.renderTourList();
  }

  /** A short message at the bottom of the view (e.g. a file that could not be read). */
  note(text: string): void {
    const toast = byId('desk-toast');
    toast.textContent = text;
    toast.hidden = !text;
    window.clearTimeout(this.noteTimer);
    if (text) this.noteTimer = window.setTimeout(() => { toast.hidden = true; }, 7_000);
  }

  // ---------- tour ----------

  private renderHeader(): void {
    const tour = this.tour;
    const geometry = this.geometry;
    byId('desk-name').textContent = tour?.name ?? '–';
    byId('desk-summary').textContent = geometry ? tourSummary(geometry) + (this.heightsFromTerrain ? ' (Höhen aus dem Geländemodell)' : '') : '';
  }

  private renderTourList(): void {
    const select = byId<HTMLSelectElement>('desk-tours');
    const list = this.host.tours();
    select.replaceChildren(...list.map((summary) => {
      const option = document.createElement('option');
      option.value = summary.id;
      option.textContent = summary.name;
      option.selected = summary.id === this.tour?.id;
      return option;
    }));
    select.parentElement!.hidden = list.length < 2;
  }

  /** Region, heights from the terrain if the file has none, then the panorama from the highest point. */
  private async prepare(token: number): Promise<void> {
    const geometry = this.geometry;
    const client = this.client;
    if (!geometry || !client) return;
    let regions: RegionInfo[];
    try {
      regions = await this.host.regions();
    } catch {
      if (token === this.token) this.setStatus('Die Übersicht der Höhendaten ließ sich nicht laden. Bitte mit Netz noch einmal öffnen.');
      return;
    }
    if (token !== this.token) return;
    const step = Math.max(1, Math.floor(geometry.points.length / 20));
    const region = geometry.points.filter((_, i) => i % step === 0).map((point) => regionFor(regions, point)).find((found) => found !== null) ?? null;
    this.region = region;
    this.invalidate(true, false);
    if (!region) {
      this.setStatus(`Diese Tour liegt außerhalb des Gebiets, für das BergFuchs Höhendaten hat: ${AREA_WITH_BORDER}.`);
      return;
    }
    if (!geometry.hasHeights) {
      try {
        const lat = Float64Array.from(geometry.points, (point) => point.lat);
        const lon = Float64Array.from(geometry.points, (point) => point.lon);
        const { heights } = await client.heights(region.terrain, lat, lon);
        if (token !== this.token) return;
        if (heights.every((h) => !Number.isNaN(h))) {
          this.geometry = new TourGeometry(geometry.points.map((point, i) => ({ ...point, ele: Math.round(heights[i] * 10) / 10 })));
          this.heightsFromTerrain = true;
          this.renderHeader();
          this.renderProfile();
        }
      } catch {
        // Without heights the view still works; the profile says why it is missing.
      }
    }
    const current = this.geometry!;
    const along = current.hasHeights ? current.along[highestIndex(current)] : 0;
    this.selectAlong(along);
  }

  // ---------- map ----------

  private mapFrame(): MapFrame {
    const box = this.mapCanvas.parentElement!;
    const width = box.clientWidth || 600;
    const height = box.clientHeight || 400;
    return { width, height, originX: width / 2, originY: height / 2, heading: 0, mpp: this.mpp, center: this.center, top: this.mapStyle.element.offsetHeight + 14, bottom: height };
  }

  private toGeo(frame: MapFrame, x: number, y: number): { lat: number; lon: number } {
    return fromLocal(frame.center, (x - frame.originX) * frame.mpp, (frame.originY - y) * frame.mpp);
  }

  private setView(center: { lat: number; lon: number }, mpp: number): void {
    this.center = center;
    this.mpp = Math.max(MPP_RANGE[0], Math.min(MPP_RANGE[1], mpp));
    this.viewChanged = performance.now();
    this.invalidate(true, false);
  }

  /** The whole tour on the map, with a margin. */
  fitTour(): void {
    const points = this.geometry?.points;
    if (!points?.length) return;
    const frame = this.mapFrame();
    const origin = points[0];
    let minE = 0;
    let maxE = 0;
    let minN = 0;
    let maxN = 0;
    for (const point of points) {
      const { east, north } = toLocal(origin, point.lat, point.lon);
      minE = Math.min(minE, east);
      maxE = Math.max(maxE, east);
      minN = Math.min(minN, north);
      maxN = Math.max(maxN, north);
    }
    const mpp = Math.max((maxE - minE) / Math.max(100, frame.width - 100), (maxN - minN) / Math.max(100, frame.height - 100), 4);
    this.setView(fromLocal(origin, (minE + maxE) / 2, (minN + maxN) / 2), mpp);
  }

  private zoomMap(factor: number, at?: { x: number; y: number }): void {
    const frame = this.mapFrame();
    const point = at ?? { x: frame.originX, y: frame.originY };
    const geo = this.toGeo(frame, point.x, point.y);
    const mpp = Math.max(MPP_RANGE[0], Math.min(MPP_RANGE[1], this.mpp * factor));
    // Keep the point under the mouse where it is.
    const center = fromLocal(geo, -(point.x - frame.originX) * mpp, (point.y - frame.originY) * mpp);
    this.setView(center, mpp);
  }

  private attachMap(): void {
    const canvas = this.mapCanvas;
    const local = (event: PointerEvent | WheelEvent | MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    // The hint has done its job once the map is used.
    const hint = byId('desk-map-hint');
    if (TOUCH) hint.textContent = 'Wischen verschiebt, zwei Finger zoomen. Tippen auf die Tour, einen Gipfel oder irgendeinen Punkt zeigt das Panorama von dort.';
    const used = () => hint.classList.add('used');
    canvas.addEventListener('pointerdown', (event) => {
      used();
      canvas.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, local(event));
      const points = [...this.pointers.values()];
      this.drag = points.length >= 2
        ? { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2, moved: true, pinch: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) }
        : { ...local(event), moved: false, pinch: null };
    });
    canvas.addEventListener('pointermove', (event) => {
      const p = local(event);
      if (!this.pointers.has(event.pointerId)) {
        this.hoverMap(p);
        return;
      }
      this.pointers.set(event.pointerId, p);
      const drag = this.drag;
      if (!drag) return;
      const points = [...this.pointers.values()];
      if (points.length >= 2 && drag.pinch) {
        const mid = { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 };
        const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
        this.pan(mid.x - drag.x, mid.y - drag.y);
        if (distance > 10) this.zoomMap(drag.pinch / distance, mid);
        this.drag = { ...mid, moved: true, pinch: distance };
        return;
      }
      if (!drag.moved && Math.hypot(p.x - drag.x, p.y - drag.y) < 4) return;
      this.pan(p.x - drag.x, p.y - drag.y);
      this.drag = { ...p, moved: true, pinch: null };
    });
    const end = (event: PointerEvent) => {
      const drag = this.drag;
      this.pointers.delete(event.pointerId);
      if (this.pointers.size > 0) {
        const [rest] = [...this.pointers.values()];
        this.drag = { ...rest, moved: true, pinch: null };
        return;
      }
      this.drag = null;
      if (event.type === 'pointerup' && drag && !drag.moved) this.pickOnMap(local(event));
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('pointerleave', () => {
      if (this.pointers.size || this.hover === null) return;
      this.setHover(null);
    });
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      used();
      const delta = event.deltaMode === 1 ? event.deltaY * 30 : event.deltaY;
      this.zoomMap(Math.exp(delta * 0.0015), local(event));
    }, { passive: false });
    canvas.addEventListener('dblclick', (event) => this.zoomMap(0.5, local(event)));
  }

  private pan(dx: number, dy: number): void {
    this.setView(fromLocal(this.center, -dx * this.mpp, dy * this.mpp), this.mpp);
  }

  /** The tour under the mouse shows its point on the profile, and the other way round. */
  private hoverMap(p: { x: number; y: number }): void {
    const geometry = this.geometry;
    if (!geometry) return;
    const frame = this.mapFrame();
    const geo = this.toGeo(frame, p.x, p.y);
    const position = geometry.locate(geo.lat, geo.lon);
    const near = position && position.offset / frame.mpp <= TOUR_PICK;
    this.mapCanvas.style.cursor = near || hitAt(this.mapHits, p.x, p.y) ? 'pointer' : 'grab';
    this.setHover(near ? position.along : null);
  }

  private pickOnMap(p: { x: number; y: number }): void {
    const frame = this.mapFrame();
    const id = hitAt(this.mapHits, p.x, p.y);
    if (id && !id.startsWith('__')) {
      const poi = this.allPois().find((candidate) => String(candidate.id) === id);
      if (poi) {
        this.select({ lat: poi.lat, lon: poi.lon, along: null, kind: 'poi', name: poi.name, ele: poi.ele });
        return;
      }
    }
    const geo = this.toGeo(frame, p.x, p.y);
    const position = this.geometry?.locate(geo.lat, geo.lon);
    if (position && (position.offset / frame.mpp <= TOUR_PICK || id === '__tour')) {
      this.selectAlong(position.along);
      return;
    }
    this.select({ ...geo, along: null, kind: 'spot', name: null, ele: null });
  }

  private allPois(): Peak[] {
    return [...this.mapPois, ...this.host.ownPeaks()];
  }

  private mapPoisFor(frame: MapFrame): MapPoi[] {
    const reach = Math.hypot(frame.width, frame.height) / 2 * frame.mpp * 1.05;
    const dLat = reach / 111_320;
    const dLon = dLat / Math.max(0.2, Math.cos(frame.center.lat * RAD));
    const visible = this.panorama?.visible ?? null;
    const out: MapPoi[] = [];
    for (const poi of this.allPois()) {
      if (Math.abs(poi.lat - frame.center.lat) > dLat || Math.abs(poi.lon - frame.center.lon) > dLon) continue;
      const kind = poi.kind ?? 'peak';
      const own = poi.source === 'own';
      const id = String(poi.id);
      const target = id === this.highlight;
      out.push({
        id, name: poi.name, lat: poi.lat, lon: poi.lon, kind, ele: poi.ele, own, target,
        visible: visible ? visible.has(id) : true,
        priority: (target ? 1e6 : 0) + (own ? 600 : 0) + labelPriority(kind, poi.ele, 3_000, poi.relief ?? poi.prominence, poi.links),
      });
    }
    return out;
  }

  private ensureMapData(frame: MapFrame): void {
    const region = this.region;
    if (!region) return;
    const reach = Math.min(Math.hypot(frame.width, frame.height) / 2 * frame.mpp * 1.2, 80_000);
    const key = `${region.id}:${Math.round(frame.center.lat * 20)}:${Math.round(frame.center.lon * 14)}:${Math.round(Math.log2(reach) * 2)}`;
    if (key !== this.poisKey && !this.poisPending) {
      this.poisPending = true;
      region.poiStore.around(frame.center.lat, frame.center.lon, reach)
        .then((pois) => { this.mapPois = pois; this.poisKey = key; this.invalidate(true, false); })
        .catch(() => { this.poisKey = key; })
        .finally(() => { this.poisPending = false; });
    }
    const store = region.placeStore;
    if (!store) return;
    const near = frame.mpp <= PLACE_MAX_MPP.village ? Math.min(reach, 40_000) : 0;
    const placesKey = `${region.id}:${near ? key : 'major'}`;
    if (placesKey !== this.placesKey && !this.placesPending) {
      this.placesPending = true;
      Promise.all([store.major(), near ? store.minorAround(frame.center.lat, frame.center.lon, near) : []])
        .then(([major, minor]) => { this.places = [...major, ...minor]; this.invalidate(true, false); })
        .catch(() => undefined)
        .finally(() => { this.placesKey = placesKey; this.placesPending = false; });
    }
  }

  private placesFor(frame: MapFrame): Place[] {
    const reach = Math.hypot(frame.width, frame.height) / 2 * frame.mpp * 1.05;
    const dLat = reach / 111_320;
    const dLon = dLat / Math.max(0.2, Math.cos(frame.center.lat * RAD));
    return this.places.filter((place) => frame.mpp <= PLACE_MAX_MPP[place.kind]
      && Math.abs(place.lat - frame.center.lat) <= dLat && Math.abs(place.lon - frame.center.lon) <= dLon);
  }

  /** A new relief image once the view rests and the old one no longer covers it or is too coarse. */
  private maybeRelief(frame: MapFrame): void {
    const client = this.client;
    const region = this.region;
    if (!client || !region || this.reliefPending) return;
    const halfSide = (Math.max(frame.width, frame.height) / 2) * frame.mpp * 1.3;
    const finest = Math.max(frame.mpp, (2 * halfSide) / MAX_RELIEF);
    const relief = this.relief;
    if (relief) {
      const off = toLocal(relief.center, frame.center.lat, frame.center.lon);
      const covered = Math.abs(off.east) + (frame.width / 2) * frame.mpp <= relief.halfSide
        && Math.abs(off.north) + (frame.height / 2) * frame.mpp <= relief.halfSide;
      if (covered && relief.mpp <= finest * 1.5) return;
    }
    const wait = this.viewChanged + 160 - performance.now();
    if (wait > 0) {
      window.setTimeout(() => this.invalidate(true, false), wait);
      return;
    }
    const size = Math.round(Math.min(MAX_RELIEF, Math.max(256, (2 * halfSide) / frame.mpp)));
    const token = this.token;
    this.reliefPending = true;
    client.area(region.terrain, { center: { ...frame.center }, halfSide, size, lightAzimuth: 315 })
      .then(async ({ image }) => {
        const bitmap = await createImageBitmap(new ImageData(image.pixels as Uint8ClampedArray<ArrayBuffer>, image.size, image.size));
        if (token !== this.token || !this.client) {
          bitmap.close();
          return;
        }
        if (this.relief?.bitmap instanceof ImageBitmap) this.relief.bitmap.close();
        this.relief = { bitmap, center: image.center, halfSide: image.halfSide, mpp: (2 * image.halfSide) / image.size };
      })
      .catch(() => undefined)
      .finally(() => {
        this.reliefPending = false;
        this.invalidate(true, false);
      });
  }

  private drawMapNow(): void {
    const frame = this.mapFrame();
    const ctx = sizeCanvas(this.mapCanvas, frame.width, frame.height);
    this.maybeRelief(frame);
    this.ensureMapData(frame);
    const geometry = this.geometry;
    const landscape = this.mapStyle.background;
    this.mapSource.hidden = !landscape;
    this.font ||= getComputedStyle(this.root).fontFamily;
    this.mapHits = drawMap(ctx, frame, {
      relief: this.relief,
      landscape,
      pois: this.mapPoisFor(frame),
      places: this.placesFor(frame),
      target: null,
      accuracy: null,
      tour: geometry ? { points: geometry.points, along: geometry.along, done: null, nearest: null } : null,
      fontFamily: this.font,
      self: false,
    });
    this.drawMarks(ctx, frame);
  }

  /** On top of the map: the line to a summit chosen in the panorama, the view of the panorama, the point under the mouse. */
  private drawMarks(ctx: CanvasRenderingContext2D, frame: MapFrame): void {
    const selection = this.selection;
    const panorama = this.panorama;
    ctx.save();
    if (selection && panorama && this.highlight) {
      const poi = panorama.pois.find((candidate) => candidate.id === this.highlight);
      if (poi) {
        const from = mapPoint(frame, selection.lat, selection.lon);
        const target = this.allPois().find((candidate) => String(candidate.id) === poi.id);
        if (target) {
          const to = mapPoint(frame, target.lat, target.lon);
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(7,23,20,0.6)';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(from.x, from.y);
          ctx.lineTo(to.x, to.y);
          ctx.stroke();
          ctx.strokeStyle = '#5eead4';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([9, 7]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }
    if (selection) {
      const p = mapPoint(frame, selection.lat, selection.lon);
      if (panorama && panorama.at === selection) {
        const span = this.panoSpan();
        const radius = 110;
        const cone = ctx.createRadialGradient(p.x, p.y, 6, p.x, p.y, radius);
        cone.addColorStop(0, 'rgba(94,234,212,0.6)');
        cone.addColorStop(1, 'rgba(94,234,212,0)');
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.arc(p.x, p.y, radius, (this.heading - span / 2 - 90) * RAD, (this.heading + span / 2 - 90) * RAD);
        ctx.closePath();
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#0d9488';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }
    if (this.hover !== null && this.geometry) {
      const point = this.geometry.at(this.hover);
      const p = mapPoint(frame, point.lat, point.lon);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = TOUR_COLOUR;
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- profile ----------

  private renderProfile(): void {
    const geometry = this.geometry;
    const width = this.profileBox.clientWidth;
    const height = this.profileBox.clientHeight;
    const layout = geometry && width && height ? profileLayout(geometry, width, height) : null;
    this.layout = layout;
    const svg = this.profileSvgElement;
    svg.setAttribute('viewBox', `0 0 ${Math.max(1, width)} ${Math.max(1, height)}`);
    svg.innerHTML = layout && geometry ? profileSvg(geometry, layout, this.selection?.kind === 'tour' ? this.selection.along : null) : '';
    this.profileBox.classList.toggle('empty', !layout);
    byId('desk-profile-note').textContent = !geometry ? ''
      : !geometry.hasHeights ? 'Die Datei enthält keine Höhen. Sobald die Höhendaten geladen sind, zeigt BergFuchs das Profil aus dem Geländemodell.'
        : this.heightsFromTerrain ? 'Die Datei enthält keine Höhen: Das Profil zeigt die Höhen des Geländemodells unter der Tour.'
          : TOUCH ? 'Tippen wählt den Punkt für das Panorama; mit dem Finger am Profil entlangfahren zeigt ihn auf der Karte.'
            : 'Mit der Maus zeigen, mit einem Klick den Punkt für das Panorama wählen.';
    this.placeCursor();
  }

  private setHover(along: number | null): void {
    if (along === this.hover) return;
    this.hover = along;
    this.placeCursor();
    this.invalidate(true, false);
  }

  private placeCursor(): void {
    const layout = this.layout;
    const geometry = this.geometry;
    if (this.hover === null || !layout || !geometry) {
      this.cursor.hidden = true;
      return;
    }
    const point = geometry.at(this.hover);
    const x = profileX(layout, this.hover);
    this.cursor.hidden = false;
    this.cursor.style.left = `${x}px`;
    this.cursor.style.setProperty('--dot', `${profileY(layout, point.ele ?? layout.low)}px`);
    this.cursor.classList.toggle('flip', x > layout.width * 0.7);
    byId('desk-profile-tip').textContent = `km ${formatNumber(this.hover / 1_000, 1)} · ${formatNumber(point.ele ?? 0)} m`;
  }

  private attachProfile(): void {
    const box = this.profileBox;
    const alongAt = (event: MouseEvent) => {
      const layout = this.layout;
      if (!layout) return null;
      return alongAtX(layout, event.clientX - box.getBoundingClientRect().left);
    };
    box.addEventListener('pointermove', (event) => this.setHover(alongAt(event)));
    box.addEventListener('pointerleave', () => this.setHover(null));
    box.addEventListener('click', (event) => {
      const along = alongAt(event);
      if (along !== null) this.selectAlong(along);
    });
    box.addEventListener('keydown', (event) => {
      const geometry = this.geometry;
      if (!geometry || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
      event.preventDefault();
      const step = (event.shiftKey ? 0.1 : 0.02) * geometry.length * (event.key === 'ArrowLeft' ? -1 : 1);
      const from = this.selection?.kind === 'tour' && this.selection.along !== null ? this.selection.along : 0;
      this.selectAlong(Math.max(0, Math.min(geometry.length, from + step)));
    });
  }

  // ---------- the chosen point ----------

  private selectAlong(along: number): void {
    const geometry = this.geometry;
    if (!geometry) return;
    const point = geometry.at(along);
    this.select({ lat: point.lat, lon: point.lon, along, kind: 'tour', name: null, ele: point.ele });
  }

  private select(selection: Selection): void {
    this.selection = selection;
    this.highlight = null;
    this.renderPoint();
    this.renderProfile();
    this.invalidate(true, false);
    void this.computePanorama();
  }

  private renderPoint(): void {
    const selection = this.selection;
    const geometry = this.geometry;
    const facts: [string, string][] = [];
    const panorama = this.panorama?.at === selection ? this.panorama : null;
    if (selection && geometry) {
      if (selection.kind === 'tour' && selection.along !== null) {
        facts.push(['Auf der Tour', `km ${formatNumber(selection.along / 1_000, 1)} von ${formatNumber(geometry.length / 1_000, 1)}`]);
        if (selection.ele !== null) facts.push(['Höhe', `${formatNumber(selection.ele)} m`]);
        const rest = geometry.rest(selection.along);
        if (rest.ascent !== null && rest.descent !== null) facts.push(['Bis hier', `↑ ${formatNumber(geometry.ascent - rest.ascent)} m · ↓ ${formatNumber(geometry.descent - rest.descent)} m`]);
        facts.push(['Noch bis zum Ziel', `${formatDistance(rest.distance)}${rest.ascent !== null ? ` · ↑ ${formatNumber(rest.ascent)} m` : ''}`]);
      } else {
        if (selection.name) facts.push(['Name', selection.name]);
        const ele = selection.ele ?? panorama?.result.horizon.groundHeight ?? null;
        if (ele !== null) facts.push(['Höhe', `${formatNumber(ele)} m`]);
        const position = geometry.locate(selection.lat, selection.lon);
        if (position) facts.push(['Zur Tour', formatDistance(position.offset)]);
      }
      facts.push(['Lage', `${coord(selection.lat)}° N · ${coord(selection.lon)}° O`]);
      if (panorama) {
        let far = 0;
        for (const distance of panorama.result.horizon.distance) if (distance > far) far = distance;
        facts.push(['Beschriftet', `${formatNumber(panorama.pois.length)} ${panorama.pois.length === 1 ? 'Ziel' : 'Ziele'} in Sicht`], ['Fernsicht', `bis ${formatDistance(far)}`]);
      }
    }
    byId('desk-point-title').textContent = selection?.kind === 'poi' ? 'Gewählter Gipfel' : 'Gewählter Punkt';
    const list = byId('desk-point');
    list.replaceChildren(...facts.map(([term, value]) => {
      const item = document.createElement('div');
      const dt = document.createElement('dt');
      dt.textContent = term;
      const dd = document.createElement('dd');
      // Breaks only between the parts („↑ 1.272 m · ↓ 213 m“), not inside a number and its unit.
      dd.textContent = value.split(' · ').map((part) => part.replace(/ /g, '\u00a0')).join(' · ');
      item.append(dt, dd);
      return item;
    }));
    if (!facts.length) {
      const hint = document.createElement('p');
      hint.className = 'desk-note';
      hint.textContent = 'Wähle einen Punkt auf der Karte oder im Profil.';
      list.append(hint);
    }
    // The panorama's heading line.
    const kind = byId('desk-pano-kind');
    const title = byId('desk-pano-title');
    if (!selection) {
      kind.textContent = 'PANORAMA';
      title.textContent = '–';
    } else if (selection.kind === 'tour' && selection.along !== null) {
      kind.textContent = 'PANORAMA VON DER TOUR';
      title.textContent = `km ${formatNumber(selection.along / 1_000, 1)}${selection.ele !== null ? ` · ${formatNumber(selection.ele)} m` : ''}`;
    } else if (selection.kind === 'poi') {
      kind.textContent = 'PANORAMA VOM GIPFEL';
      title.textContent = `${selection.name ?? ''}${selection.ele !== null ? ` · ${formatNumber(selection.ele)} m` : ''}`;
    } else {
      kind.textContent = 'PANORAMA VON DIESEM PUNKT';
      const ground = panorama?.result.horizon.groundHeight;
      title.textContent = `${coord(selection.lat)}° N · ${coord(selection.lon)}° O${ground !== undefined && !Number.isNaN(ground) ? ` · ${formatNumber(ground)} m` : ''}`;
    }
  }

  private setStatus(text: string, busy = false): void {
    const status = byId('desk-pano-status');
    status.textContent = text;
    status.hidden = !text;
    status.classList.toggle('busy', busy);
  }

  /** The panorama from the chosen point: horizon and summits in the worker, then the tour as seen from there. */
  private async computePanorama(): Promise<void> {
    if (this.computing) {
      this.again = true;
      return;
    }
    const selection = this.selection;
    const client = this.client;
    if (!selection || !client) return;
    this.computing = true;
    const token = this.token;
    this.setStatus('Berechne den Blick … Höhendaten bis 150 km weit', true);
    try {
      const regions = await this.host.regions();
      const region = regionFor(regions, selection);
      if (!region) {
        if (selection === this.selection) {
          this.panorama = null;
          this.setStatus(`Für diesen Punkt hat BergFuchs keine Höhendaten. Sie reichen über ${AREA_WITH_BORDER}.`);
          this.invalidate(true, true);
        }
        return;
      }
      const own = this.host.ownPeaks().filter((poi) => haversineDistance(selection, poi) <= 100_000);
      const pois = [...await region.poiStore.around(selection.lat, selection.lon, 100_000), ...own];
      const result = await client.compute(region.terrain, { lat: selection.lat, lon: selection.lon }, pois);
      let tour: PanoramaTour | null = null;
      const geometry = this.geometry;
      if (geometry) {
        const samples = sightSamples(geometry, selection);
        if (samples.count) {
          const path = await client.pathSight({ lat: selection.lat, lon: selection.lon }, samples.lat, samples.lon);
          tour = { bearing: path.sight.bearing, elevation: path.sight.elevation, visible: path.sight.visible, start: samples.start };
        }
      }
      if (token !== this.token || selection !== this.selection) return;
      const panoPois: PanoramaPoi[] = result.pois.map((poi) => ({
        id: String(poi.id), name: poi.name, kind: poi.kind, ele: poi.ele, bearing: poi.bearing, elevation: poi.elevation,
        distance: poi.distance, relief: poi.relief ?? poi.prominence, links: poi.links, own: poi.source === 'own',
      }));
      this.panorama = { at: selection, result, pois: panoPois, visible: new Set(panoPois.map((poi) => poi.id)), tour };
      if (!this.headingChosen) {
        this.heading = bestHeading(panoPois, this.panoSpan(), this.travelHeading(selection));
        this.headingChosen = true;
      }
      this.horizonY = Number.NaN;
      this.setStatus('');
      this.renderPoint();
      this.invalidate(true, true);
    } catch (error) {
      if (token === this.token && selection === this.selection) this.setStatus(error instanceof Error ? `Das Panorama ließ sich nicht berechnen: ${error.message}` : 'Das Panorama ließ sich nicht berechnen.');
    } finally {
      this.computing = false;
      // A point chosen meanwhile (also in another tour) is computed now.
      if (this.again) {
        this.again = false;
        void this.computePanorama();
      }
    }
  }

  /** Direction of travel at a point of the tour (a sensible first view without summits). */
  private travelHeading(selection: Selection): number {
    const geometry = this.geometry;
    if (!geometry || selection.along === null) return 180;
    const a = geometry.at(Math.max(0, selection.along - 50));
    const b = geometry.at(Math.min(geometry.length, selection.along + 50));
    const { east, north } = toLocal(a, b.lat, b.lon);
    return east === 0 && north === 0 ? 180 : normalize(Math.atan2(east, north) / RAD);
  }

  // ---------- panorama ----------

  private panoSize(): { width: number; height: number } {
    const box = this.panoCanvas.parentElement!;
    return { width: box.clientWidth || 800, height: box.clientHeight || 300 };
  }

  /** Degrees across the panorama. */
  private panoSpan(): number {
    return this.panoSize().width / this.currentScale();
  }

  private currentScale(): number {
    if (!this.scaleChosen) this.scale = Math.max(5, Math.min(16, this.panoSize().width / 110));
    return this.scale;
  }

  private turn(degrees: number): void {
    this.heading = normalize(this.heading + degrees);
    this.headingChosen = true;
    this.invalidate(true, true);
  }

  private zoomPanorama(factor: number): void {
    this.scale = Math.max(SCALE_RANGE[0], Math.min(SCALE_RANGE[1], this.currentScale() * factor));
    this.scaleChosen = true;
    this.invalidate(true, true);
  }

  private attachPanorama(): void {
    const canvas = this.panoCanvas;
    const local = (event: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      this.panoDrag = { x: local(event).x, heading: this.heading, moved: false };
    });
    canvas.addEventListener('pointermove', (event) => {
      const p = local(event);
      const drag = this.panoDrag;
      if (!drag) {
        canvas.style.cursor = panoramaHitAt(this.panoHits, p.x, p.y) ? 'pointer' : 'grab';
        return;
      }
      if (!drag.moved && Math.abs(p.x - drag.x) < 4) return;
      drag.moved = true;
      this.heading = normalize(drag.heading - (p.x - drag.x) / this.currentScale());
      this.headingChosen = true;
      this.invalidate(true, true);
    });
    const end = (event: PointerEvent) => {
      const drag = this.panoDrag;
      this.panoDrag = null;
      if (event.type !== 'pointerup' || !drag || drag.moved) return;
      const p = local(event);
      const id = panoramaHitAt(this.panoHits, p.x, p.y);
      this.highlight = id && id !== this.highlight ? id : null;
      this.invalidate(true, true);
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('wheel', (event) => {
      // On a narrow screen the page scrolls; the buttons zoom there.
      if (!window.matchMedia('(min-width: 900px)').matches) return;
      event.preventDefault();
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) this.turn(event.deltaX / this.currentScale());
      else this.zoomPanorama(Math.exp(-event.deltaY * 0.0015));
    }, { passive: false });
    canvas.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        this.turn((event.shiftKey ? 30 : 5) * (event.key === 'ArrowLeft' ? -1 : 1));
      } else if (event.key === '+' || event.key === '-') {
        event.preventDefault();
        this.zoomPanorama(event.key === '+' ? 1.25 : 0.8);
      }
    });
    const overview = this.overviewCanvas;
    const pickDirection = (event: PointerEvent) => {
      const rect = overview.getBoundingClientRect();
      this.heading = normalize(((event.clientX - rect.left) / Math.max(1, rect.width)) * 360);
      this.headingChosen = true;
      this.invalidate(true, true);
    };
    overview.addEventListener('pointerdown', (event) => {
      overview.setPointerCapture(event.pointerId);
      this.overviewDrag = true;
      pickDirection(event);
    });
    overview.addEventListener('pointermove', (event) => { if (this.overviewDrag) pickDirection(event); });
    overview.addEventListener('pointerup', () => { this.overviewDrag = false; });
    overview.addEventListener('pointercancel', () => { this.overviewDrag = false; });
  }

  private drawPanoramaNow(): void {
    const { width, height } = this.panoSize();
    const ctx = sizeCanvas(this.panoCanvas, width, height);
    const overviewWidth = this.overviewCanvas.clientWidth || width;
    const overviewHeight = this.overviewCanvas.clientHeight || 46;
    const octx = sizeCanvas(this.overviewCanvas, overviewWidth, overviewHeight);
    const panorama = this.panorama;
    this.font ||= getComputedStyle(this.root).fontFamily;
    if (!panorama) {
      const sky = ctx.createLinearGradient(0, 0, 0, height);
      sky.addColorStop(0, '#9fc2e2');
      sky.addColorStop(1, '#e4edf3');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);
      octx.fillStyle = '#dbe8f1';
      octx.fillRect(0, 0, overviewWidth, overviewHeight);
      this.panoHits = [];
      byId('desk-pano-heading').textContent = '–';
      return;
    }
    const scale = this.currentScale();
    const horizon = panorama.result.horizon;
    const target = fitHorizonY(horizon, width, this.heading, scale);
    // Glide to the new height while turning, so the landscape does not jump.
    if (Number.isNaN(this.horizonY) || (this.panoDrag === null && Math.abs(target - this.horizonY) > height)) this.horizonY = target;
    else this.horizonY += (target - this.horizonY) * 0.25;
    if (Math.abs(target - this.horizonY) > 0.5) this.invalidate(false, true);
    this.panoHits = drawPanorama(ctx, { width, height, heading: this.heading, scale, horizonY: this.horizonY }, {
      horizon, pois: panorama.pois, tour: panorama.tour, fontFamily: this.font, highlight: this.highlight,
    });
    drawOverview(octx, horizon, overviewWidth, overviewHeight, this.heading, width / scale, this.font);
    byId('desk-pano-heading').textContent = `Blick nach ${compassName(this.heading)} · ${Math.round(this.heading)}°`;
  }

  // ---------- drawing ----------

  private invalidate(map: boolean, pano: boolean): void {
    this.mapDirty ||= map;
    this.panoDirty ||= pano;
    if (this.frame || this.root.hidden) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.root.hidden) return;
      const map = this.mapDirty;
      const pano = this.panoDirty;
      this.mapDirty = false;
      this.panoDirty = false;
      if (map) this.drawMapNow();
      if (pano) this.drawPanoramaNow();
    });
  }
}
