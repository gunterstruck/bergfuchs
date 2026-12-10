/**
 * Tours in the app: the bar with what is left, the sheet with height profile and the list of saved
 * tours, loading GPX files (file picker, and on Android "Teilen → BergFuchs"), and the line on the start page.
 */
import './tour.css';
import { initialBearing } from '../geo/bearing';
import { signedAngleDifference } from '../geo/angles';
import { haversineDistance } from '../geo/distance';
import { countCached, offlineStorageActive, saveForOffline, keepStorage, OFFLINE_VIEW, type OfflinePlan } from '../app/offline';
import type { MapTour } from '../render/tourLayer';
import { compassName, compassPoint, formatDistance, formatNumber } from '../ui/describe';
import { parseGpx } from './gpx';
import { BIKE_START_MARKUP } from './bike';
import { Course, TURN_WORDS, type CourseState, type CourseView } from './course';
import { COURSE_ARROW } from './courseArrow';
import { canVibrate, COURSE_CONTROLS_MARKUP, CourseVoice } from './courseVoice';
import { drawTourProfile } from './profile';
import { TourGeometry, type Tour, type TourPosition } from './tour';
import { TourStore } from './tourStore';
import type { SharedTour } from '../share/shareLink';

export const SCAN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"/><path d="M8 8h3v3H8zM13 13h3v3h-3zM13 8h3M8 13v3"/></svg>';
export const TOUR_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="18.5" r="2.2"/><circle cx="18.5" cy="5.5" r="2.2"/><path d="M7.6 17.6c3.4-.8 3.8-3.1 2.3-4.6s-1.1-3.9 2.3-4.6 4.3-1 4.3-1"/></svg>';

/** The largest GPX file read (a week of 1-second recording is some 10 MB). */
export const MAX_GPX_BYTES = 25_000_000;
/** On the tour: within this distance of the line (m). */
export const ON_TOUR = 75;
/** Beyond this distance the bar points to the start instead. */
export const NEAR_TOUR = 2_000;
/** Where the service worker puts files shared to BergFuchs on Android. */
export const SHARE_CACHE = 'bergfuchs-geteilt-v1';

export const TOUR_BAR_MARKUP = `
    <div class="tour-bar" id="tour-bar" hidden>
      <button type="button" class="tour-chip" id="tour-chip" aria-label="Tour öffnen"><span class="tour-dot" aria-hidden="true"></span><span class="tour-arrow" id="tour-arrow" aria-hidden="true">${COURSE_ARROW}</span><span id="tour-text"></span></button>
    </div>`;

export const TOUR_SHEET_MARKUP = `
    <section class="sheet tour-sheet" id="tour-sheet" role="dialog" aria-labelledby="tour-title" hidden>
      <header class="sheet-head">
        <div><p class="eyebrow" id="tour-kind">Touren</p><h2 id="tour-title">Keine Tour aktiv</h2></div>
        <button type="button" class="sheet-close" id="tour-close" aria-label="Schließen">×</button>
      </header>
      <div id="tour-active" hidden>
        <dl class="facts" id="tour-facts"></dl>
        <figure class="tour-profile" id="tour-profile-figure">
          <svg id="tour-profile" viewBox="0 0 320 110" preserveAspectRatio="none" role="img" aria-label="Höhenprofil der Tour"></svg>
          <figcaption><span>Start</span><span id="tour-profile-caption">Höhenprofil</span><span>Ziel</span></figcaption>
        </figure>
        <p class="tour-where" id="tour-where"></p>${COURSE_CONTROLS_MARKUP}
        <div class="tour-offline">
          <button type="button" class="tour-offline-button" id="tour-offline">Tour offline speichern</button>
          <p class="tour-offline-status" id="tour-offline-status" role="status">Höhen, Ziele und Ortsnamen entlang der ganzen Tour, für unterwegs ohne Netz.</p>
        </div>
        <div class="sheet-actions"><button type="button" id="tour-share">Weitergeben · QR-Code</button><button type="button" id="tour-hide">Tour ausblenden</button></div>
      </div>${BIKE_START_MARKUP}
      <h3 class="tour-list-title" id="tour-list-title">Gespeicherte Touren</h3>
      <ol class="tour-list" id="tour-list"></ol>
      <div class="tour-load-row"><button type="button" class="tour-load" id="tour-load">＋ GPX-Datei laden</button><button type="button" class="tour-load tour-scan" id="tour-scan">QR-Code scannen</button></div>
      <p class="info-source">Touren bleiben auf diesem Gerät, im Speicher des Browsers, und werden nirgends hochgeladen. Aus Komoot: Tour öffnen, „⋯“ → „GPX-Datei herunterladen“, dann hier laden<span id="tour-share-hint"></span>. Von einem anderen Gerät: dort „Weitergeben“ antippen und den QR-Code hier scannen.</p>
    </section>`;

export const LANDING_TOUR_MARKUP = `
      <div class="landing-tour">
        <section class="landing-gpx" aria-labelledby="landing-gpx-title">
          <svg class="landing-gpx-map" viewBox="0 0 56 56" aria-hidden="true">
            <path d="m4 15 14-6 15 5 15-6v31l-15 6-15-5-14 6Z" fill="#d2eee3" stroke="#286761" stroke-width="1.6" stroke-linejoin="round"/>
            <path d="M18 9v31m15-26v31" fill="none" stroke="#75a79d" stroke-width="1.3"/>
            <path d="m10 36 9-12 11 4 9-12" fill="none" stroke="#bc5578" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
            <circle cx="10" cy="36" r="2.6" fill="#fff" stroke="#bc5578" stroke-width="1.5"/>
            <path d="M46 9c0 3-6 10-6 10s-6-7-6-10a6 6 0 0 1 12 0Z" fill="#dc8ba2" stroke="#78384d" stroke-width="1.4"/>
            <circle cx="40" cy="9" r="2" fill="#fff5f7"/>
            <circle cx="44" cy="43" r="10" fill="#0c776c" stroke="#fff" stroke-width="2.5"/>
            <path d="M40 43h8m-4-4v8" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>
          </svg>
          <div class="landing-gpx-copy">
            <h2 id="landing-gpx-title">Eigene GPX-Tour laden</h2>
            <p>Deine Route in 3D erleben, mit Höhenprofil und eigenen Fotos.</p>
            <button type="button" class="tour-landing-load" id="landing-tour-load">${TOUR_ICON}<span>GPX-Datei laden</span></button>
            <p class="landing-drop-hint">Am Rechner kannst du die Datei hierher ziehen.</p>
          </div>
        </section>
        <p class="landing-tour-note" id="landing-tour-note" role="status" hidden></p>
        <div class="landing-tour-row" id="landing-tour-actions" hidden>
          <button type="button" class="tour-landing-offline tour-landing-flight" id="landing-tour-flight">▶ Eigene Tour in 3D fliegen</button>
          <button type="button" class="tour-landing-offline" id="ride-guided">Mit Führung fahren</button>
          <button type="button" class="tour-landing-offline tour-landing-view" id="landing-tour-view">Karte, Profil, Panorama</button>
          <button type="button" class="tour-landing-offline" id="landing-tour-offline">Für unterwegs offline speichern</button>
          <button type="button" class="tour-landing-offline" id="landing-tour-share">Aufs Handy · QR-Code</button>
        </div>
      </div>`;

/** The file input shared by the start page and the sheet. */
export const TOUR_FILE_INPUT = '<input id="tour-file" type="file" hidden />';

export interface TourUiHost {
  showToast(text: string, duration?: number): void;
  showSheet(sheet: HTMLElement): void;
  closeSheets(): void;
  /** The tour bar changed its height or appeared (the map keeps labels below it). */
  onLayout(): void;
  /** Which files the tour needs without network; a message instead if it cannot be saved. */
  planOffline(tour: TourGeometry): Promise<OfflinePlan | string>;
  /** Switches the live view to bike mode. */
  startBike(): void;
  /** Shows the tour as QR code, link and file. */
  shareTour(tour: Tour): void;
  /** Opens the scanner for a code from another device. */
  scanCode(): void;
  /** Opens the tour with map, profile and panorama (the view on the computer). */
  viewTour(tour: Tour): void;
  /** Opens the tour flight in 3D. */
  flyTour(tour: Tour): void;
  /** The saved tours changed; after loading a file, with the tour loaded (or null) and the message. */
  toursChanged(loaded: Tour | null, message: string): void;
  /** The announcements were switched on or off (the bike panel has a button for it). */
  voiceChanged?(on: boolean): void;
}

/** „310 Dateien, 14,2 MB“ */
function filesText(files: number, bytes: number): string {
  return `${formatNumber(files)} Dateien, ${formatNumber(bytes / 1e6, 1)} MB`;
}

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** „12,4 km · ↑ 820 m · ↓ 820 m“ */
export function tourSummary(tour: TourGeometry): string {
  const parts = [formatDistance(tour.length)];
  if (tour.hasHeights) parts.push(`↑ ${formatNumber(tour.ascent)} m`, `↓ ${formatNumber(tour.descent)} m`);
  return parts.join(' · ');
}

/**
 * Text of the bar: the bend ahead and what is left on the tour, how far off it you are, or where its
 * start lies. With `course`, the state of following the tour decides (see course.ts).
 */
export function tourBarText(tour: TourGeometry, position: TourPosition | null, here: { lat: number; lon: number } | null, course: CourseView | null = null): string {
  if (!position || !here) return tourSummary(tour);
  if (position.offset <= ON_TOUR && position.sectionEnd && position.sectionEnd.along - position.along < 5) return 'Ende des Abschnitts · Aufnahmepause';
  if (course && course.state !== 'approach') {
    if (course.state === 'arrived') return 'Am Ziel · Tour geschafft';
    if (course.state === 'off') return `${formatDistance(position.offset)} neben der Tour`;
    const left = `noch ${formatDistance(tour.rest(position.along).distance)}`;
    if (course.state === 'wrong-way') return `Falsche Richtung · ${left}`;
    if (course.turn) {
      const { turn, distance } = course.turn;
      const word = TURN_WORDS[turn.kind];
      return `${distance < 15 ? `Jetzt ${word}` : `In ${formatDistance(distance)} ${word}`} · ${left}`;
    }
  }
  if (position.offset <= ON_TOUR) {
    const rest = tour.rest(position.along);
    if (!position.sectionEnd && rest.distance < 40) return 'Am Ziel · Tour geschafft';
    const parts = [`noch ${formatDistance(rest.distance)}`];
    if (rest.ascent !== null && rest.descent !== null) parts.push(`↑ ${formatNumber(rest.ascent)} m`, `↓ ${formatNumber(rest.descent)} m`);
    return parts.join(' · ');
  }
  if (position.offset <= NEAR_TOUR) return `${formatDistance(position.offset)} neben der Tour`;
  const start = tour.points[0];
  return `Tourstart ${formatDistance(haversineDistance(here, start))} · ${compassPoint(initialBearing(here, start))}`;
}

/** A sentence for the sheet: where you are relative to the tour. */
export function tourWhereText(tour: TourGeometry, position: TourPosition | null, here: { lat: number; lon: number } | null): string {
  if (!position || !here) return 'Draußen zeigt BergFuchs hier, wo du auf der Tour bist und was noch vor dir liegt.';
  if (position.offset <= ON_TOUR) {
    const rest = tour.rest(position.along);
    if (position.sectionEnd && position.sectionEnd.along - position.along < 5) return 'Hier endet der aufgezeichnete Abschnitt.';
    if (!position.sectionEnd && rest.distance < 40) return 'Du bist am Ziel der Tour.';
    let text = `Du bist bei Kilometer ${formatNumber(position.along / 1_000, 1)}. Noch ${formatDistance(rest.distance)}`;
    if (rest.ascent !== null && rest.descent !== null) text += `, ${formatNumber(rest.ascent)} m bergauf und ${formatNumber(rest.descent)} m bergab`;
    return `${text}.`;
  }
  if (position.offset <= NEAR_TOUR) {
    const bearing = initialBearing(here, position);
    return `Die Tour verläuft ${formatDistance(position.offset)} von dir entfernt im ${compassName(bearing)}.`;
  }
  const start = tour.points[0];
  return `Der Start liegt ${formatDistance(haversineDistance(here, start))} entfernt im ${compassName(initialBearing(here, start))}.`;
}

export class TourUi {
  readonly store = new TourStore();
  private geometry: TourGeometry | null = null;
  private tourId: string | null = null;
  /** Last `along` while on the tour: decides between passages and marks what is behind you. */
  private hint: number | null = null;
  private position: TourPosition | null = null;
  /** Following the active tour: arrow, hints, announcements. */
  private course: Course | null = null;
  /** Voice and vibration of the announcements. */
  readonly voice = new CourseVoice();
  /** The arrow's angle to where the view looks (degrees, + right), null without one. */
  private arrowAngle: number | null = null;
  private arrowKey = '';
  private here: { lat: number; lon: number } | null = null;
  private barText = '';
  private readonly bar = byId('tour-bar');
  private readonly sheet = byId('tour-sheet');
  private readonly fileInput = byId<HTMLInputElement>('tour-file');
  /** A save for use without network is running (one at a time). */
  private saving = false;
  /** The last word on saving offline, per tour id: shown in the sheet until something new is known. */
  private offlineText = new Map<string, string>();

  constructor(private readonly host: TourUiHost, private readonly screen: HTMLElement, isAndroid: boolean) {
    byId('tour-chip').addEventListener('click', () => this.openSheet());
    byId('tour-close').addEventListener('click', () => host.closeSheets());
    byId('tour-hide').addEventListener('click', () => this.activate(null));
    byId('tour-load').addEventListener('click', () => this.fileInput.click());
    byId('landing-tour-load').addEventListener('click', () => this.fileInput.click());
    byId('tour-offline').addEventListener('click', () => void this.saveOffline('sheet'));
    byId('bike-start').addEventListener('click', () => host.startBike());
    byId('landing-tour-offline').addEventListener('click', () => void this.saveOffline('landing'));
    const share = () => {
      const tour = this.active;
      if (tour) host.shareTour(tour);
    };
    byId('tour-share').addEventListener('click', share);
    byId('landing-tour-share').addEventListener('click', share);
    byId('tour-scan').addEventListener('click', () => host.scanCode());
    byId('landing-tour-view').addEventListener('click', () => {
      const tour = this.active;
      if (tour) host.viewTour(tour);
    });
    byId('landing-tour-flight').addEventListener('click', () => {
      const tour = this.active;
      if (tour) host.flyTour(tour);
    });
    byId('landing-tour-scan').addEventListener('click', () => host.scanCode());
    this.fileInput.addEventListener('change', () => {
      const file = this.fileInput.files?.[0];
      this.fileInput.value = '';
      // The message goes where the user is: start page or live view.
      if (file) void this.importFiles([file], this.running() ? 'sheet' : 'landing');
    });
    byId('tour-list').addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-tour]');
      if (!button) return;
      const id = button.dataset.tour!;
      if (button.dataset.action === 'delete') this.remove(id);
      else this.activate(this.tourId === id ? null : id);
    });
    const voice = byId<HTMLInputElement>('course-voice');
    const vibrate = byId<HTMLInputElement>('course-vibrate');
    voice.checked = this.voice.settings.voice;
    vibrate.checked = this.voice.settings.vibrate && canVibrate();
    vibrate.disabled = !canVibrate();
    if (!canVibrate()) byId('course-vibrate-note').textContent = ' (kann dieser Browser nicht, etwa Safari auf dem iPhone)';
    voice.addEventListener('change', () => this.setVoice(voice.checked));
    vibrate.addEventListener('change', () => this.voice.setVibrate(vibrate.checked));
    if (isAndroid) byId('tour-share-hint').textContent = ' oder, wenn BergFuchs auf dem Startbildschirm liegt, in der Dateien-App „Teilen“ → BergFuchs wählen';
    this.load();
    this.renderLanding();
  }

  private load(): void {
    const tour = this.store.active();
    this.setTour(tour);
  }

  private setTour(tour: Tour | null): void {
    this.tourId = tour?.id ?? null;
    this.geometry = tour ? new TourGeometry(tour.points) : null;
    this.course = this.geometry ? new Course(this.geometry) : null;
    this.hint = null;
    this.position = null;
    this.barText = '';
    this.update(this.here, true);
  }

  get active(): Tour | null {
    return this.tourId ? this.store.get(this.tourId) : null;
  }

  /** Makes a saved tour the active one (null: none). */
  select(id: string | null): void {
    this.activate(id);
  }

  private activate(id: string | null): void {
    this.store.setActive(id);
    this.setTour(this.store.active());
    this.renderSheet();
    this.renderLanding();
    this.host.toursChanged(null, '');
  }

  private async remove(id: string): Promise<void> {
    const tour = this.store.get(id);
    if (!tour || !window.confirm(`Tour „${tour.name}“ löschen?`)) return;
    await this.store.edit(() => this.store.remove(id));
    if (this.tourId === id) this.setTour(null);
    this.renderSheet();
    this.renderLanding();
    this.host.toursChanged(null, '');
  }

  /** Reads GPX files (from the picker, dragged in, or shared on Android) and makes the last one active. */
  async importFiles(files: File[], from: 'landing' | 'sheet'): Promise<{ tour: Tour | null; message: string }> {
    const messages: string[] = [];
    let loaded: Tour | null = null;
    for (const file of files) {
      if (file.size > MAX_GPX_BYTES) {
        messages.push(`„${file.name}“ ist zu groß für eine Tour.`);
        continue;
      }
      try {
        const parsed = parseGpx(await file.text());
        const result = await this.store.edit(() => this.store.add(parsed, file.name));
        loaded = result.tour;
        const geometry = new TourGeometry(result.tour.points);
        let message = `Tour „${result.tour.name}“ geladen: ${tourSummary(geometry)}.`;
        if (!geometry.hasHeights) message += ' Die Datei enthält keine Höhen, darum fehlt das Profil.';
        if (result.dropped) message += ` Für sie ${result.dropped === 1 ? 'musste die älteste Tour' : `mussten die ${result.dropped} ältesten Touren`} weichen.`;
        if (!result.stored) message += ' Achtung: Der Browser speichert gerade nichts (privater Modus oder Speicher voll), die Tour gilt nur bis zum Schließen.';
        messages.push(message);
      } catch (error) {
        messages.push(`„${file.name}“: ${error instanceof Error ? error.message : 'Die Datei ließ sich nicht lesen.'}`);
      }
    }
    if (loaded) this.setTour(this.store.active());
    this.renderSheet();
    const text = messages.join(' ');
    if (from === 'landing') this.renderLanding(text);
    else this.host.showToast(text, 7_000);
    this.host.toursChanged(loaded, text);
    return { tour: loaded, message: text };
  }

  /** A tour received by link or QR code: stored, made active, and a message saying so. */
  async addShared(shared: SharedTour): Promise<string> {
    const result = await this.store.edit(() => this.store.add({ name: shared.name, points: shared.points }, ''));
    this.setTour(this.store.active());
    this.renderSheet();
    this.renderLanding();
    this.host.toursChanged(null, '');
    let message = `Tour „${result.tour.name}“ übernommen: ${tourSummary(new TourGeometry(result.tour.points))}.`;
    if (result.dropped) message += ` Für sie ${result.dropped === 1 ? 'musste die älteste Tour' : `mussten die ${result.dropped} ältesten Touren`} weichen.`;
    if (!result.stored) message += ' Achtung: Der Browser speichert gerade nichts (privater Modus oder Speicher voll), die Tour gilt nur bis zum Schließen.';
    return message;
  }

  /** A message on the start page, in the line of the tour. */
  note(text: string): void {
    this.renderLanding(text);
  }

  /** Files shared to BergFuchs on Android: the service worker parked them in the cache. */
  async importShared(failed = false): Promise<void> {
    if (typeof caches === 'undefined') return;
    try {
      const cache = await caches.open(SHARE_CACHE);
      const requests = await cache.keys();
      const files: File[] = [];
      for (const request of requests) {
        const response = await cache.match(request);
        await cache.delete(request);
        if (!response) continue;
        const name = decodeURIComponent(response.headers.get('X-File-Name') ?? 'geteilt.gpx');
        files.push(new File([await response.blob()], name));
      }
      if (files.length) await this.importFiles(files, 'landing');
      else this.renderLanding(failed
        ? 'Die geteilte Datei ließ sich nicht annehmen. Lade sie hier mit „Eigene GPX-Tour laden“.'
        : 'Es kam keine Datei an. Teile eine GPX-Datei, zum Beispiel aus der Dateien-App.');
    } catch {
      this.renderLanding('Die geteilte Datei ließ sich nicht lesen.');
    }
  }

  /**
   * New position (on every frame): where it lies on the tour, the course with its announcements, and
   * the bar. `quiet`: nothing is said or vibrated (demo).
   */
  update(here: { lat: number; lon: number; accuracy?: number } | null, force = false, quiet = false): void {
    const moved = force || !this.here || !here || this.here.lat !== here.lat || this.here.lon !== here.lon;
    this.here = here ? { lat: here.lat, lon: here.lon } : null;
    const tour = this.geometry;
    const fresh = Boolean(tour && here && moved);
    if (tour && here && moved) {
      this.position = tour.locate(here.lat, here.lon, this.hint);
      if (this.position && this.position.offset <= ON_TOUR) this.hint = this.position.along;
    } else if (!tour || !here) this.position = null;
    const show = Boolean(tour && this.running() && !this.filming());
    const events = this.course?.step(this.here, this.position, here?.accuracy ?? 0, Date.now(), fresh) ?? [];
    if (events.length && show && !quiet) this.voice.announce(events);
    const course = this.course?.view ?? null;
    const text = tour ? tourBarText(tour, this.position, this.here, course) : '';
    if (text !== this.barText) {
      this.barText = text;
      byId('tour-text').textContent = text;
      byId('tour-chip').classList.toggle('warn', course?.state === 'off' || course?.state === 'wrong-way');
      if (!this.sheet.hidden) this.renderSheet();
    }
    if (this.bar.hidden === show) {
      this.bar.hidden = !show;
      this.screen.classList.toggle('has-tour', show);
      this.host.onLayout();
    }
  }

  private running(): boolean {
    return !this.screen.hidden;
  }

  /** The film shows the desk demo as it ships: without the user's own tour. */
  private filming(): boolean {
    return document.body.classList.contains('film-running');
  }

  /** What the bar says (empty without a tour); the bike panel shows it large. */
  get text(): string {
    return this.geometry && !this.filming() ? this.barText : '';
  }

  /** How following the tour stands (null without a tour). */
  get courseState(): CourseState | null {
    return this.geometry && !this.filming() ? this.course?.view.state ?? null : null;
  }

  /** The way on (degrees from north): along the tour, back to it, or to its start; null without. */
  private wayBearing(): number | null {
    const tour = this.geometry;
    const here = this.here;
    const position = this.position;
    if (!tour || !here || !position || !this.course || this.filming()) return null;
    if (this.course.view.state === 'approach' && position.offset > NEAR_TOUR) return initialBearing(here, tour.points[0]);
    return this.course.view.bearing;
  }

  /**
   * Turns the arrow in the tour bar towards the way on, relative to where the view looks (camera:
   * the direction of the phone; map: the top of the map). Returns the angle (degrees, + right).
   */
  pointArrow(heading: number | null): number | null {
    const bearing = this.wayBearing();
    const angle = bearing === null || heading === null || !Number.isFinite(heading) ? null : signedAngleDifference(bearing, heading);
    this.arrowAngle = angle;
    const key = angle === null ? '' : String(Math.round(angle / 2) * 2);
    if (key !== this.arrowKey) {
      this.arrowKey = key;
      byId('tour-chip').classList.toggle('has-arrow', angle !== null);
      if (angle !== null) byId('tour-arrow').style.transform = `rotate(${key}deg)`;
    }
    return angle;
  }

  /** The last angle of the arrow (the bike panel shows it large). */
  get angle(): number | null {
    return this.arrowAngle;
  }

  /** Voice on or off, from the sheet or the bike panel; on, in the tap, it may speak from now on. */
  setVoice(on: boolean): void {
    this.voice.setVoice(on);
    byId<HTMLInputElement>('course-voice').checked = on;
    this.host.voiceChanged?.(on);
  }

  /** The active tour for the camera image: its shape, an id that changes with it, and what is behind you. */
  cameraTour(): { id: string; geometry: TourGeometry; done: number | null } | null {
    const tour = this.geometry;
    if (!tour || !this.tourId || this.filming()) return null;
    return { id: this.tourId, geometry: tour, done: this.hint };
  }

  /** The tour for the relief map, or null. */
  mapTour(): MapTour | null {
    const tour = this.geometry;
    if (!tour || this.filming()) return null;
    const here = this.here;
    const position = this.position;
    let nearest: MapTour['nearest'] = null;
    if (here && position) {
      const start = tour.points[0];
      nearest = position.offset > NEAR_TOUR
        ? { lat: start.lat, lon: start.lon, distance: haversineDistance(here, start) }
        : { lat: position.lat, lon: position.lon, distance: position.offset };
    }
    return { points: tour.points, along: tour.along, done: this.hint, nearest };
  }

  openSheet(): void {
    this.renderSheet();
    this.host.showSheet(this.sheet);
    void this.checkOffline();
  }

  /** Saves terrain, labels and place names along the active tour, so it works without network. */
  async saveOffline(from: 'landing' | 'sheet'): Promise<void> {
    const tour = this.geometry;
    const id = this.tourId;
    if (!tour || !id || this.saving) return;
    const report = (text: string) => {
      this.offlineText.set(id, text);
      if (from === 'landing') this.renderLanding(text);
      if (this.tourId === id) byId('tour-offline-status').textContent = text;
    };
    this.setSaving(true);
    try {
      report('Plane die Dateien entlang der Tour …');
      const plan = await this.host.planOffline(tour);
      if (typeof plan === 'string') {
        report(plan);
        return;
      }
      void keepStorage();
      const result = await saveForOffline(plan.urls, (done, total) => {
        if (done % 20 === 0 || done === total) report(`Offline speichern … ${formatNumber(done)} von ${formatNumber(total)} Dateien`);
      });
      if (result.failed) report(`${formatNumber(result.failed)} von ${formatNumber(result.files)} Dateien fehlen. Bitte mit Netz noch einmal tippen, dann kommen nur die fehlenden.`);
      else {
        const short = plan.view < OFFLINE_VIEW ? ` Wegen der Länge der Tour reicht die Fernsicht ${formatNumber(plan.view / 1_000)} km weit statt ${formatNumber(OFFLINE_VIEW / 1_000)} km.` : '';
        report(`✓ Tour offline gespeichert: Höhen, Ziele und Ortsnamen entlang der Tour (${filesText(result.files, result.bytes)}).${short}`);
      }
    } catch (error) {
      report(error instanceof Error ? error.message : 'Die Offline-Dateien konnten nicht gespeichert werden.');
    } finally {
      this.setSaving(false);
    }
  }

  private setSaving(saving: boolean): void {
    this.saving = saving;
    for (const button of [byId<HTMLButtonElement>('tour-offline'), byId<HTMLButtonElement>('landing-tour-offline')]) button.disabled = saving;
  }

  /** Whether the files of the active tour are already kept (shown when the sheet opens). */
  private async checkOffline(): Promise<void> {
    const tour = this.geometry;
    const id = this.tourId;
    if (!tour || !id || this.saving) return;
    try {
      const plan = await this.host.planOffline(tour);
      if (typeof plan === 'string' || this.tourId !== id || this.saving) return;
      const kept = offlineStorageActive() ? await countCached(plan.urls) : 0;
      if (this.tourId !== id || this.saving) return;
      const total = plan.urls.length;
      const text = kept >= total ? '✓ Diese Tour ist offline gespeichert: Höhen, Ziele und Ortsnamen entlang der ganzen Tour.'
        : kept > total * 0.2 ? `Offline liegen ${formatNumber(kept)} von ${formatNumber(total)} Dateien für diese Tour. Tippen holt den Rest.`
          : 'Höhen, Ziele und Ortsnamen entlang der ganzen Tour, für unterwegs ohne Netz.';
      this.offlineText.set(id, text);
      byId('tour-offline-status').textContent = text;
    } catch {
      // No word on the state; the button still works.
    }
  }

  private renderSheet(): void {
    const tour = this.geometry;
    const active = this.active;
    byId('tour-active').hidden = !tour;
    byId('tour-kind').textContent = tour ? 'Aktive Tour' : 'Touren';
    byId('tour-title').textContent = active?.name ?? 'Keine Tour aktiv';
    if (tour) {
      const facts: [string, string][] = [['Länge', formatDistance(tour.length)]];
      if (tour.hasHeights) {
        facts.push(['Bergauf', `${formatNumber(tour.ascent)} m`], ['Bergab', `${formatNumber(tour.descent)} m`], ['Höchster Punkt', `${formatNumber(tour.maxEle!)} m`]);
      }
      byId('tour-facts').innerHTML = facts.map(([term, value]) => `<div><dt>${term}</dt><dd>${value}</dd></div>`).join('');
      const onTour = this.position && this.position.offset <= ON_TOUR;
      byId('tour-profile-figure').hidden = !tour.hasHeights;
      byId('tour-profile').innerHTML = drawTourProfile(tour, this.hint);
      byId('tour-profile-caption').textContent = onTour ? '● Du bist hier' : 'Höhenprofil';
      byId('tour-where').textContent = tourWhereText(tour, this.position, this.here);
      byId('tour-offline-status').textContent = this.offlineText.get(this.tourId!) ?? 'Höhen, Ziele und Ortsnamen entlang der ganzen Tour, für unterwegs ohne Netz.';
    }
    const list = this.store.list();
    byId('tour-list-title').hidden = list.length === 0;
    byId('tour-list').innerHTML = list.map(({ id }) => {
      const stored = this.store.get(id);
      const summary = stored ? tourSummary(new TourGeometry(stored.points)) : '';
      const current = id === this.tourId;
      return `<li class="${current ? 'current' : ''}"><button type="button" class="tour-pick" data-tour="${id}" aria-pressed="${current}"><strong></strong><span>${summary}</span></button><button type="button" class="tour-delete" data-tour="${id}" data-action="delete" aria-label="Tour löschen">Löschen</button></li>`;
    }).join('');
    // Names as text: they come from files.
    byId('tour-list').querySelectorAll('li').forEach((item, i) => {
      item.querySelector('strong')!.textContent = list[i].name;
      item.querySelector('.tour-delete')!.setAttribute('aria-label', `Tour „${list[i].name}“ löschen`);
    });
  }

  /** The line on the start page: the active tour, or a message after loading. */
  private renderLanding(message?: string): void {
    const note = byId('landing-tour-note');
    const active = this.active;
    const text = message ?? (active ? `Aktive Tour: „${active.name}“ · ${tourSummary(this.geometry!)}. Unterwegs zeigen Kamerabild und Karte sie dir.` : '');
    note.textContent = text;
    note.hidden = !text;
    byId('landing-tour-actions').hidden = !active;
  }
}
