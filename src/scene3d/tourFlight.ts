/**
 * The tour flight: a tour as a pink line on the 3D landscape, a drone flight along it, and free
 * viewing. Loaded only when opened (three.js stays out of the main bundle); everything is computed
 * and drawn on the device. Without a tour of its own it shows the example tour through the
 * Partnachklamm at Garmisch.
 */
import './tourFlight.css';
import { Group, PerspectiveCamera, WebGLRenderer } from 'three';
import { FilmMusic, MUSIC_CREDIT_HTML } from '../film/audio';
import type { DrapedLine } from '../flight/drape';
import { cameraAt, flightAlong, flightTime, planFlight, portraitScale, type FlightPlan } from '../flight/flightPath';
import { nearNrw } from '../flight/nrwScenes';
import type { NrwMesh } from './nrwMesh';
import { blend, cameraPosition, normalizeHeading, ORBIT_LIMITS, pan, rotate, zoom, type OrbitState } from '../flight/orbit';
import { BALDENEY_DEMO } from '../flight/baldeneyDemo';
import { horizonView } from '../flight/filmHorizon';
import { photoPose } from '../flight/photoPose';
import { photoTimeline, type PhotoMoment, type PhotoTimeline } from '../flight/photoTimeline';
import { afterTourSeconds, photoLocationInScene, planAfterTour } from '../flight/photoEpilogue';
import { positionInPrivateZone } from '../flight/privateZone';
import { mountainHeading, overviewState, type TourFrame } from '../flight/tourFrame';
import { HorizonClient } from '../terrain/horizonClient';
import { buildFlightWorld, FAR, HEIGHTS_CREDIT_HTML, loadDemoTour, type FlightTour, type FlightWorld } from './flightWorld';
import { landscapeCredit, type LandscapeLayer } from './landscapeLayer';
import { FLIGHT_LIGHT_LABELS, type FlightLightMode } from './landscape';
import { canMakeVideo, FlightVideo } from './flightVideo';
import { drawPhotoFade } from './photoFade';
import { PhotoPanel } from './photoPanel';
import { placePhoto, type PhotoClues, type PhotoPlace } from '../flight/photoPlace';
import { TourGeometry } from '../tour/tour';
import { timeAtAlong } from '../tour/timeProfile';
import { orderFlightPhotos, photoCaptureLocation, readPhoto, restorePhoto, savePhoto, type FlightPhoto, type PhotoTransition } from './photos';
import { keepStorage } from '../app/offline';
import { saveMemory, type Memory, type VideoChoices } from '../memories/store';
import { MOMENT_NAMES, shortSunLabel, tourAtmosphere, tourClock, weatherLabel, type AtmosphereChoice, type TourAtmosphere } from '../flight/atmosphere';
import { archiveWeatherEnabled, FlightAtmospherePanel } from './flightAtmospherePanel';
import { MAX_FLIGHT_LANDMARKS, placeFlightLandmarks, projectFlightLabel } from './flightLandmarks';

export type { FlightTour } from './flightWorld';

const ARRIVAL_MS = 1_800;
/** The music plays louder than in the film: no voice over it. */
const MUSIC_VOLUME = 0.35;
/** At the finish the music fades out over this long, while the credits show. */
const MUSIC_OUT_MS = 6_000;
const CREDITS_MS = 9_000;

const MARKUP = `
  <canvas class="flight-canvas" aria-label="Tourflug in 3D. Ziehen dreht, zwei Finger oder Mausrad zoomen, Pfeiltasten drehen, Plus und Minus zoomen, Leertaste hält an." tabindex="0"></canvas>
  <div class="flight-labels" aria-hidden="true"></div>
  <canvas class="flight-photo-layer" aria-hidden="true" hidden></canvas>
  <header class="flight-head">
    <button type="button" class="flight-back" aria-label="Zurück">←</button>
    <div class="flight-title"><p>Tourflug · Vorschau</p><h1>Tour wird geladen</h1></div>
    <div class="flight-head-actions">
      <button type="button" class="flight-light-open" aria-label="Licht für den Tourflug wählen" aria-controls="flight-light-preview" aria-expanded="false" hidden>☀ Licht</button>
      <button type="button" class="flight-free-controls" aria-label="Steuerung einblenden" aria-keyshortcuts="Escape" hidden>Steuerung</button>
      <button type="button" class="flight-fullscreen" aria-label="Vollbild" title="Vollbild" hidden>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path class="flight-fullscreen-enter" d="M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5" />
          <path class="flight-fullscreen-exit" d="M3 8h5V3m8 0v5h5M8 21v-5H3m18 0h-5v5" />
        </svg>
      </button>
    </div>
  </header>
  <p class="flight-land-status" id="flight-land-status" role="status" hidden></p>
  <p class="flight-status" role="status">Tour und Landschaft werden geladen …</p>
  <p class="flight-fullscreen-status" role="status" hidden>Vollbild ist hier gerade nicht verfügbar.</p>
  <pre class="flight-stats" hidden></pre>
  <footer class="flight-foot">
    <div class="flight-credits" hidden></div>
    <fieldset class="flight-light-preview" id="flight-light-preview" hidden>
      <legend>Lichtstimmung für Flug und Film</legend>
      <div class="flight-light-options">
        <label><input type="radio" name="flight-light" value="tour" checked /> <span class="flight-light-original">Touransicht</span></label>
        <label><input type="radio" name="flight-light" value="golden" /> ${FLIGHT_LIGHT_LABELS.golden}</label>
        <label><input type="radio" name="flight-light" value="moon" /> ${FLIGHT_LIGHT_LABELS.moon}</label>
      </div>
      <p class="flight-light-weather" hidden></p>
    </fieldset>
    <div class="flight-moments" id="flight-moments" hidden>
      <div class="flight-moment-buttons" role="group" aria-label="Wetter und Licht entlang der Tour">
        ${MOMENT_NAMES.map((name) => `<button type="button" aria-pressed="false" aria-describedby="flight-moment-reading"><strong>${name}</strong><span></span></button>`).join('')}
      </div>
      <p class="flight-moment-reading" id="flight-moment-reading" aria-live="polite"></p>
    </div>
    <div class="flight-progress-row" hidden>
      <input type="range" class="flight-progress" min="0" max="1000" step="1" value="0" aria-label="Stelle der Tour" />
      <span class="flight-km"></span>
    </div>
    <p class="flight-memory-status" role="status" hidden></p>
    <p class="flight-gpx-status" role="status" hidden></p>
    <div class="flight-bar">
      <button type="button" class="flight-play" aria-pressed="false" disabled>▶ Tourflug</button>
      <button type="button" class="flight-photos-open" aria-label="Fotos zur Tour" aria-expanded="false" hidden>Fotos</button>
      <button type="button" class="flight-video-open" aria-label="Film erstellen" hidden>Film</button>
      <button type="button" class="flight-moments-toggle" aria-controls="flight-moments" aria-expanded="false" hidden>Etappen</button>
      <details class="flight-more" hidden>
        <summary>Mehr</summary>
        <div class="flight-options">
          <button type="button" class="flight-overview" disabled>Karte frei erkunden</button>
          <button type="button" class="flight-restart" disabled>Neu starten</button>
          <button type="button" class="flight-memory" hidden>Erinnerung speichern</button>
          <button type="button" class="flight-then-now" hidden>Damals und heute · 1952</button>
          <button type="button" class="flight-atmosphere-toggle" aria-label="Wetter &amp; Tourzeit" aria-expanded="false" hidden>☀ Wetter &amp; Tourzeit</button>
          <button type="button" class="flight-music" aria-pressed="true">Musik</button>
          <button type="button" class="flight-stats-toggle" aria-pressed="false">Messwerte</button>
          <div class="flight-land" role="group" aria-label="Ansicht der Landschaft" hidden>
            <button type="button" class="flight-land-off" aria-pressed="false">Nur Relief</button>
            <button type="button" class="flight-land-on" aria-pressed="true">Mit Landschaft</button>
            <button type="button" class="flight-land-photo" aria-label="Detaillierte Landschaft" aria-pressed="false" aria-describedby="flight-land-status" hidden>Detailliert</button>
          </div>
          <details class="flight-sources">
            <summary>Quellen &amp; Bedienung</summary>
            <p class="flight-note">Ziehen dreht, zwei Finger zoomen. <span class="flight-what">Nur Höhenmodell (Gitter 30 m), ohne Bäume, Häuser und Wege.</span> Höhen: <a href="https://mapterhorn.com/attribution" target="_blank" rel="noreferrer">© Mapterhorn</a> u. a.<span class="flight-land-credit"></span><span class="flight-tour-credit"></span><span class="flight-landmark-credit" hidden> · Sehenswürdigkeiten: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap-Mitwirkende</a> (ODbL) · <a href="https://www.wikidata.org/" target="_blank" rel="noreferrer">Wikidata</a> (CC0)</span><span class="flight-weather-credit" hidden> · Archivwetter: <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>)</span></p>
            <a class="flight-source-link" href="/lizenz.html" target="_blank" rel="noreferrer">Alle Quellen</a>
          </details>
        </div>
      </details>
      <a class="flight-source-link" href="/lizenz.html" target="_blank" rel="noreferrer">Quellen</a>
      <button type="button" class="flight-gpx" hidden>Eigene GPX laden</button>
      <input class="flight-gpx-file" type="file" hidden />
    </div>
  </footer>
`;

export interface TourFlightHandle {
  close(): void;
}

interface DemoActions {
  autoplay?: boolean;
  importGpx(file: File): Promise<string | void>;
}

export interface TourFlightDraftHooks {
  /** Bleibt nach dem Anflug in der freien 3D-Landschaftsübersicht (ohne Auto-Flug und Musik). */
  startInOverview?: boolean;
  /** Wird aufgerufen, sobald ein Erinnerungsfilm oder Tourflug-Video erzeugt wurde. */
  onVideoCreated?(film: { file: File; durationSeconds: number; poster: Blob | null; wide: boolean }): void;
}

/** Opens the tour flight for a tour, or for the example tour without one. */
export function openTourFlight(options: { onClose: () => void; tour?: FlightTour | null; memory?: Memory; photoDemo?: boolean; demoActions?: DemoActions; draft?: TourFlightDraftHooks }): TourFlightHandle {
  return new TourFlightView(options.memory?.tour ?? options.tour ?? null, options.onClose, options.memory, options.photoDemo, options.demoActions, options.draft);
}

const LANDSCAPE_KEY = 'bergfuchs.flight.landscape';
const FLIGHT_LIGHT_KEY = 'bergfuchs.flight.light';

function readLightMode(): FlightLightMode {
  try {
    const stored = localStorage.getItem(FLIGHT_LIGHT_KEY);
    if (stored === 'golden' || stored === 'moon') return stored;
  } catch {
    // The flight also works without local storage.
  }
  return 'tour';
}

function readLandscapeChoice(): boolean {
  try {
    return localStorage.getItem(LANDSCAPE_KEY) !== 'relief';
  } catch {
    return true;
  }
}

function storeLandscapeChoice(on: boolean): void {
  try {
    localStorage.setItem(LANDSCAPE_KEY, on ? 'landschaft' : 'relief');
  } catch {
    // Private mode without storage: the choice holds until the flight is closed.
  }
}

function landscapeStats(layer: LandscapeLayer | null, number: (value: number) => string): string {
  if (!layer) return '';
  const i = layer.info;
  const near = i.near ? ` · nah ${i.near.toFixed(1)} m/px` : '';
  const what = i.full ? 'volle Details' : 'Grunddaten';
  return `Landschaft ${layer.visible ? 'an' : 'aus'}: ${i.cells} Zellen, ${i.tiles} Kacheln, ${what}, ${number(i.buildings)} Häuser, ${i.bridges} Brücken, ${number(i.triangles)} Dreiecke · Laden ${(i.load / 1_000).toFixed(1)} s, Bau ${(i.build / 1_000).toFixed(1)} s · weit ${i.far.toFixed(0)} m/px${near}`;
}

const km = (metres: number) => (metres / 1_000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

interface Transition {
  from: OrbitState;
  to: OrbitState;
  start: number;
  duration: number;
  then?: () => void;
  /** Down into the flight, which then runs: the button already offers to pause. */
  intoFlight?: boolean;
}

interface PhotoMeshSession {
  request: AbortController;
  group: Group;
  groundCoverage: boolean | null;
  data?: NrwMesh;
  ready?: Promise<void>;
}

class TourFlightView implements TourFlightHandle {
  private readonly root = document.createElement('section');
  private readonly canvas: HTMLCanvasElement;
  private readonly status: HTMLElement;
  private readonly statsBox: HTMLElement;
  private readonly statsButton: HTMLButtonElement;
  private readonly playButton: HTMLButtonElement;
  private readonly restartButton: HTMLButtonElement;
  private readonly overviewButton: HTMLButtonElement;
  private readonly progress: HTMLInputElement;
  private readonly progressRow: HTMLElement;
  private readonly kmText: HTMLElement;
  private readonly labelBox: HTMLElement;
  private readonly creditsBox: HTMLElement;
  private readonly musicButton: HTMLButtonElement;
  private readonly music = new FilmMusic(() => this.updateMusic(), undefined, MUSIC_VOLUME);
  /** Name, length and source of the tour for the credits at the finish. */
  private shown: { name: string; credit?: string } | null = null;
  /** The tour as loaded (for the video). */
  private loaded: FlightTour | null = null;
  private readonly videoButton: HTMLButtonElement;
  private videoSheet: FlightVideo | null = null;
  private savingMemory = false;
  private videoChoices?: VideoChoices;
  private readonly photoButton: HTMLButtonElement;
  private readonly photoCanvas: HTMLCanvasElement;
  private readonly meshButton: HTMLButtonElement;
  private readonly more: HTMLDetailsElement;
  private readonly moreButton: HTMLElement;
  private readonly lightButton: HTMLButtonElement;
  private readonly lightPanel: HTMLFieldSetElement;
  private readonly lightWeather: HTMLElement;
  private readonly moments: HTMLElement;
  private readonly momentsToggle: HTMLButtonElement;
  private readonly momentButtons: readonly HTMLButtonElement[];
  private readonly momentReading: HTMLElement;
  private lightMode = readLightMode();
  private lightView: OrbitState | null = null;
  private readonly freeControls: HTMLButtonElement;
  private photoMesh: PhotoMeshSession | null = null;
  private photoSupported = false;
  private readonly landStatus: HTMLElement;
  private photoPanel: PhotoPanel | null = null;
  private atmospherePanel: FlightAtmospherePanel | null = null;
  private atmosphere: TourAtmosphere | null = null;
  private atmosphereChoice: AtmosphereChoice;
  private sunsetAlong: number | null = null;
  private readonly demoAssets = new AbortController();
  private geometry: TourGeometry | null = null;
  private photoTransition: PhotoTransition = 'fly';
  /** Stops along the route, followed by any transfers to the closing photos. */
  private timeline: PhotoTimeline = photoTimeline(0, []);
  private routePhotoIndices: number[] = [];
  private afterChapter: { indices: number[]; duration: number; plan: ReturnType<typeof planAfterTour> } | null = null;
  private time = 0;
  /** A photo is showing (labels hidden meanwhile). */
  private photoShowing = false;
  private creditsTimer = 0;
  private readonly onVisibility = () => {
    if (document.hidden) this.music.mute();
    else if (this.playing || this.transition) this.music.setPaused(false);
  };
  private readonly client = new HorizonClient();
  private readonly camera = new PerspectiveCamera(50, 1, 10, FAR);
  private readonly resize = new ResizeObserver(() => this.fit());
  private renderer: WebGLRenderer | null = null;
  private world: FlightWorld | null = null;
  private frame: TourFrame | null = null;
  private line: DrapedLine | null = null;
  private plan: FlightPlan | null = null;
  private labels: { element: HTMLElement; x: number; y: number; z: number }[] = [];
  private landmarkLabels: HTMLElement[] = [];
  private state: OrbitState | null = null;
  private overview: OrbitState | null = null;
  private overviewHeading = 0;
  /** Width / height of the picture the flight and the overview were planned for. */
  private plannedAspect = 0;
  private transition: Transition | null = null;
  private playing = false;
  /** Seconds into the flight and metres into the tour. */
  private clock = 0;
  private along = 0;
  private started = false;
  /** What the user turned and zoomed during the flight, on top of the flight's own camera. */
  private offsets = { heading: 0, pitch: 0, zoom: 1 };
  private frameRequest = 0;
  private last = 0;
  private closed = false;
  private readonly timers = new Set<number>();
  private readonly pointers = new Map<number, { x: number; y: number; button: number; shift: boolean }>();
  private tap: { id: number; x: number; y: number } | null = null;
  private pinch: { distance: number; x: number; y: number } | null = null;
  private readonly frameTimes: number[] = [];
  private info = { vertices: 0, triangles: 0, tiles: 0, load: 0, build: 0, linePoints: 0 };

  constructor(private readonly tour: FlightTour | null, private readonly onClose: () => void, private memory?: Memory, private readonly photoDemo = false, private readonly demoActions?: DemoActions, private readonly draft?: TourFlightDraftHooks) {
    this.videoChoices = memory?.choices;
    this.atmosphereChoice = { sunlight: true, ...memory?.atmosphere, archiveWeather: archiveWeatherEnabled() };
    if (photoDemo) {
      this.lightMode = 'tour';
      this.atmosphereChoice.previewTimeline = BALDENEY_DEMO.previewTimeline;
      this.atmosphereChoice.weather = BALDENEY_DEMO.weather;
    }
    this.root.className = 'flight';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Tourflug in 3D');
    this.root.innerHTML = MARKUP;
    const $ = <T extends HTMLElement>(selector: string) => this.root.querySelector(selector) as T;
    this.canvas = $('.flight-canvas');
    this.status = $('.flight-status');
    this.statsBox = $('.flight-stats');
    this.statsButton = $('.flight-stats-toggle');
    this.playButton = $('.flight-play');
    this.restartButton = $('.flight-restart');
    this.overviewButton = $('.flight-overview');
    this.progress = $('.flight-progress');
    this.progressRow = $('.flight-progress-row');
    this.kmText = $('.flight-km');
    this.labelBox = $('.flight-labels');
    this.creditsBox = $('.flight-credits');
    this.musicButton = $('.flight-music');
    this.videoButton = $('.flight-video-open');
    this.photoButton = $('.flight-photos-open');
    this.photoCanvas = $('.flight-photo-layer');
    this.meshButton = $('.flight-land-photo');
    this.more = $('.flight-more');
    this.moreButton = $('.flight-more summary');
    this.lightButton = $('.flight-light-open');
    this.lightPanel = $('.flight-light-preview');
    this.lightWeather = $('.flight-light-weather');
    this.moments = $('.flight-moments');
    this.momentsToggle = $('.flight-moments-toggle');
    this.momentReading = $('.flight-moment-reading');
    this.momentButtons = [...this.moments.querySelectorAll('button')];
    this.momentButtons.forEach((button, index) => button.addEventListener('click', () => {
      this.more.open = false;
      this.closePhotos();
      this.atmospherePanel?.hide();
      this.scrub(index / (MOMENT_NAMES.length - 1));
    }));
    this.freeControls = $('.flight-free-controls');
    this.landStatus = $('.flight-land-status');
    document.body.append(this.root);
    if (demoActions) this.bindGpxImport(demoActions);
    $('.flight-back').addEventListener('click', () => this.onClose());
    this.statsButton.addEventListener('click', () => this.toggleStats());
    this.playButton.addEventListener('click', () => this.togglePlay());
    this.restartButton.addEventListener('click', () => {
      this.more.open = false;
      this.restart();
      this.playButton.focus();
    });
    this.overviewButton.addEventListener('click', () => this.showOverview());
    $('.flight-memory').addEventListener('click', () => void this.saveAsMemory().catch(() => undefined));
    // The Baldeneysee from above in 1952 and today (own images, see src/history).
    $('.flight-then-now').addEventListener('click', () => {
      this.more.open = false;
      this.pause();
      void import('../history/thenNow').then(({ openThenNow }) => openThenNow('baldeneysee'));
    });
    this.videoButton.addEventListener('click', () => this.openVideo());
    this.photoButton.addEventListener('click', () => (this.photoPanel ? this.closePhotos() : this.openPhotos()));
    $('.flight-land-off').addEventListener('click', () => this.setLandscape(false));
    $('.flight-land-on').addEventListener('click', () => this.setLandscape(true));
    this.meshButton.addEventListener('click', () => void this.togglePhotoMesh());
    this.momentsToggle.addEventListener('click', () => this.showMoments(this.momentsToggle.getAttribute('aria-expanded') !== 'true'));
    this.more.addEventListener('toggle', () => { if (this.more.open) this.showMoments(false); });
    this.more.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !this.more.open) return;
      event.preventDefault();
      this.more.open = false;
      this.moreButton.focus();
    });
    this.lightButton.addEventListener('click', () => this.showLightPreview(Boolean(this.lightPanel.hidden)));
    for (const input of this.lightPanel.querySelectorAll<HTMLInputElement>('input[name="flight-light"]')) {
      const mode = input.value as FlightLightMode;
      input.checked = mode === this.lightMode;
      input.addEventListener('change', () => {
        this.lightMode = mode;
        try {
          localStorage.setItem(FLIGHT_LIGHT_KEY, mode);
        } catch {
          // Keep the new setting for this flight.
        }
        this.updateLightButton();
        this.requestRender();
      });
    }
    this.updateLightButton();
    this.lightPanel.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      this.showLightPreview(false);
      this.lightButton.focus();
    });
    this.freeControls.addEventListener('click', () => this.setFreeView(false));
    this.root.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || this.freeControls.hidden || document.fullscreenElement === this.root) return;
      event.preventDefault();
      event.stopPropagation();
      this.setFreeView(false);
    });
    this.progress.addEventListener('input', () => this.scrub(Number(this.progress.value) / 1_000));
    // Off, or blocked by the browser: a tap (a user gesture) switches it on.
    this.musicButton.addEventListener('click', () => this.music.setEnabled(!this.music.audible));
    document.addEventListener('visibilitychange', this.onVisibility);
    this.listen();
    try {
      this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
    } catch {
      this.showStatus('Dieses Gerät oder dieser Browser kann keine 3D-Grafik (WebGL 2) anzeigen.');
      return;
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      cancelAnimationFrame(this.frameRequest);
      this.frameRequest = 0;
      this.playing = false;
      this.showStatus('Die 3D-Grafik wurde vom System beendet, etwa weil der Speicher knapp war. Zurück und neu öffnen lädt sie wieder.');
    });
    this.resize.observe(this.root);
    this.fit();
    void this.load();
  }

  private later(action: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      if (!this.closed) action();
    }, ms);
    this.timers.add(id);
  }

  private async load(): Promise<void> {
    try {
      const tour = this.tour ?? (await loadDemoTour(this.photoDemo, this.demoAssets.signal));
      if (this.closed) return;
      if (tour.points.length < 2) throw new Error('Die Tour hat zu wenige Punkte.');
      this.root.querySelector('h1')!.textContent = tour.name;
      this.shown = { name: tour.name, credit: tour.credit };
      this.loaded = tour;
      // The example tour names its source under the picture too, not only in the credits at the finish.
      this.root.querySelector('.flight-tour-credit')!.innerHTML = tour.credit ? ` · ${tour.credit}` : '';
      this.root.setAttribute('aria-label', `Tourflug in 3D: ${tour.name}${this.photoDemo ? ' mit KI-generierten Beispielbildern' : ''}`);
      const world = await buildFlightWorld(tour, this.client, () => this.closed);
      if (!world || this.closed) {
        world?.dispose();
        return;
      }
      this.world = world;
      const frame = world.frame;
      this.frame = frame;
      // Landscape layers where there are data: the choice of the last time, else on.
      if (world.landscape) {
        this.root.querySelector<HTMLElement>('.flight-land')!.hidden = false;
        world.landscape.setVisible(this.memory?.landscape ?? readLandscapeChoice());
      }
      // Long tours get a coarser grid: the note says which.
      this.showLandscape();
      // The flight along the tour and the labels of start and finish.
      this.line = world.line;
      if (world.landscape?.visible) this.prepareWays();
      this.plannedAspect = this.aspect();
      this.plan = planFlight(world.line, this.ground, this.plannedAspect);
      this.atmospherePanel = new FlightAtmospherePanel(
        this.root, this.root.querySelector<HTMLButtonElement>('.flight-atmosphere-toggle')!, tour.times,
        frame.center, this.atmosphereChoice, (choice) => this.setAtmosphere(choice),
        () => { this.showLightPreview(false); this.showMoments(false); this.more.open = false; this.closePhotos(); this.pause(); this.hideCredits(); },
      );
      this.setAtmosphere(this.atmosphereChoice);
      if (this.memory) {
        this.photoTransition = this.memory.transition;
        const photos = await Promise.allSettled(this.memory.photos.map(restorePhoto));
        if (this.closed) return;
        this.setPhotos(photos.flatMap((photo) => photo.status === 'fulfilled' ? [photo.value] : []));
        if (photos.some((photo) => photo.status === 'rejected')) this.memoryStatus('Ein gespeichertes Foto ließ sich nicht öffnen.');
      }
      if (this.photoDemo) {
        const { lat, lon } = BALDENEY_DEMO.sunset.position;
        const sunsetAt = this.tourGeometry()?.locate(lat, lon)?.along;
        this.sunsetAlong = sunsetAt === undefined ? world.line.length / 2 : sunsetAt * this.tourScale();
        await this.loadDemoPhotos(world.line.length);
        if (this.closed) return;
      }
      this.rebuildTimeline();
      this.addLabels(world);
      this.fit();
      this.info = world.info;
      this.overviewHeading = mountainHeading(this.ground);
      this.overview = overviewState(frame, this.ground, this.overviewHeading, this.plannedAspect);
      this.state = { ...this.overview, heading: this.overview.heading - 16, distance: Math.min(ORBIT_LIMITS.maxDistance, this.overview.distance * 1.12) };
      this.status.hidden = true;
      this.progressRow.hidden = false;
      this.bindFullscreen();
      this.photoSupported = tour.points.some(nearNrw);
      this.meshButton.hidden = !world.landscape && !this.photoSupported;
      if (!this.meshButton.hidden) this.root.querySelector<HTMLElement>('.flight-land')!.hidden = false;
      for (const button of [this.playButton, this.restartButton, this.overviewButton]) button.disabled = false;
      this.photoButton.hidden = false;
      this.more.hidden = false;
      this.lightButton.hidden = false;
      this.root.querySelector('.flight-light-original')!.textContent = tour.times ? 'Tourzeit' : this.photoDemo ? 'Abend am See' : 'Touransicht';
      const memoryButton = this.root.querySelector<HTMLButtonElement>('.flight-memory')!;
      memoryButton.hidden = this.tour === null || this.photoDemo;
      this.root.querySelector<HTMLButtonElement>('.flight-then-now')!.hidden = !this.photoDemo;
      if (this.memory) memoryButton.textContent = 'Erinnerung aktualisieren';
      this.updateControls();
      // "Video" only where the device has an H.264 encoder for WebCodecs.
      void canMakeVideo().then((ok) => {
        if (ok && !this.closed) this.videoButton.hidden = false;
      });
      // The music comes with the arrival (where the browser allows it without a tap, else ♫ starts it).
      if (!this.draft?.startInOverview) this.startMusic();
      // Arrival over the whole tour, a breath, then down into the flight.
      if (this.photoDemo || (this.memory?.detailedLandscape && this.photoSupported)) void this.openPhotoMesh();
      this.startTransition(this.overview, ARRIVAL_MS, () => {
        if (this.draft?.startInOverview) return;
        this.later(() => {
          if ((!this.photoDemo || this.demoActions?.autoplay) && !this.transition && !this.playing && !this.started && !this.videoSheet && !this.photoPanel
            && !this.lightView && !this.more.open && !this.atmospherePanel?.isOpen
            && (this.freeControls.hidden || document.fullscreenElement === this.root)) this.restart();
        }, 350);
      });
    } catch (error) {
      if (!this.closed) this.showStatus(`Der Tourflug ließ sich nicht laden: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private bindGpxImport(actions: DemoActions): void {
    const button = this.root.querySelector<HTMLButtonElement>('.flight-gpx')!;
    const input = this.root.querySelector<HTMLInputElement>('.flight-gpx-file')!;
    const status = this.root.querySelector<HTMLElement>('.flight-gpx-status')!;
    const show = (text: string) => {
      status.textContent = text;
      status.hidden = !text;
    };
    button.hidden = false;
    button.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.value = '';
      if (!file || button.disabled) return;
      button.disabled = true;
      this.pause();
      show('GPX-Datei wird geladen …');
      try {
        const message = await actions.importGpx(file);
        if (!this.closed) show(message ?? '');
      } catch {
        if (!this.closed) show('Die GPX-Datei konnte nicht geladen werden.');
      } finally {
        button.disabled = false;
        if (!this.closed && this.freeControls.hidden) button.focus({ preventScroll: true });
      }
    });
  }

  private bindFullscreen(): void {
    if (!document.fullscreenEnabled || typeof this.root.requestFullscreen !== 'function') return;
    const button = this.root.querySelector<HTMLButtonElement>('.flight-fullscreen')!;
    const status = this.root.querySelector<HTMLElement>('.flight-fullscreen-status')!;
    let previousFreeView: boolean | undefined;
    button.hidden = false;
    this.root.addEventListener('fullscreenchange', () => {
      const active = document.fullscreenElement === this.root;
      const title = active ? 'Vollbild verlassen' : 'Vollbild';
      button.setAttribute('aria-label', title);
      button.title = title;
      if (active && previousFreeView === undefined) {
        previousFreeView = this.root.classList.contains('free-view');
        if (!previousFreeView) this.setFreeView(true);
      } else if (!document.fullscreenElement && previousFreeView !== undefined) {
        if (previousFreeView !== this.root.classList.contains('free-view')) this.setFreeView(previousFreeView);
        previousFreeView = undefined;
      }
    });
    button.addEventListener('click', async () => {
      button.disabled = true;
      status.hidden = true;
      try {
        if (document.fullscreenElement === this.root) await document.exitFullscreen();
        else await this.root.requestFullscreen({ navigationUI: 'hide' });
      } catch {
        if (!this.closed) {
          status.hidden = false;
          this.later(() => { status.hidden = true; }, 5_000);
        }
      } finally {
        button.disabled = false;
        if (!this.closed) button.focus({ preventScroll: true });
      }
    });
  }

  private async loadDemoPhotos(length: number): Promise<void> {
    const photos = await Promise.allSettled(BALDENEY_DEMO.photos.map(async ({ url, title, position, closing }): Promise<FlightPhoto> => {
      const response = await fetch(url, { signal: this.demoAssets.signal });
      if (!response.ok) throw new Error(title);
      const { canvas } = await readPhoto(new File([await response.blob()], `${title}.jpg`, { type: 'image/jpeg' }));
      const along = closing ? length : this.placePhoto({ time: null, position }).along;
      return {
        canvas, title: title + ' · KI-generiert', along: along ?? length / 2,
        ...(closing ? { afterTour: { position } } : {}),
      };
    }));
    if (!this.closed) this.setPhotos(photos.flatMap((photo) => photo.status === 'fulfilled' ? [photo.value] : []));
  }

  private addLabels(world: FlightWorld): void {
    const names = world.round ? ['Start und Ziel'] : ['Start', 'Ziel'];
    this.labels = world.endPoints.map((point, i) => {
      const element = document.createElement('span');
      element.className = `flight-label${i === 1 ? ' flight-label-finish' : ''}`;
      element.textContent = names[i];
      element.hidden = true;
      this.labelBox.append(element);
      return { element, ...point, y: point.y + 2 };
    });
    const update = () => {
      if (this.closed) return;
      this.videoSheet?.updateLandmarks();
      if (!world.landmarks.items.length) return;
      this.requestRender();
      if (this.landmarkLabels.length) return;
      this.landmarkLabels = Array.from({ length: MAX_FLIGHT_LANDMARKS }, () => {
        const element = document.createElement('span');
        element.className = 'flight-landmark';
        element.hidden = true;
        this.labelBox.append(element);
        return element;
      });
      this.root.querySelector<HTMLElement>('.flight-landmark-credit')!.hidden = false;
    };
    world.landmarks.onChange = update;
    update();
  }

  private readonly ground = (x: number, z: number): number => (this.world ? this.world.ground(x, z) : 0);

  private showStatus(text: string): void {
    this.status.textContent = text;
    this.status.hidden = false;
  }

  private fit(): void {
    if (!this.renderer) return;
    const width = this.root.clientWidth || window.innerWidth;
    const height = this.root.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.world?.ends.resize(this.renderer.getPixelRatio());
    this.world?.here.resize(this.renderer.getPixelRatio());
    this.world?.photos.resize(this.renderer.getPixelRatio());
    this.replan();
    this.requestRender();
  }

  private aspect(): number {
    const width = this.root.clientWidth || window.innerWidth;
    const height = this.root.clientHeight || window.innerHeight;
    return width / Math.max(1, height);
  }

  /** Turned from portrait to landscape or back: the flight and the overview fitted to the new picture. */
  private replan(): void {
    if (!this.line || !this.frame || !this.plannedAspect) return;
    const aspect = this.aspect();
    if (Math.abs(portraitScale(aspect) - portraitScale(this.plannedAspect)) < 0.05 && (aspect < 1) === (this.plannedAspect < 1)) return;
    this.plannedAspect = aspect;
    this.plan = planFlight(this.line, this.ground, aspect);
    this.rebuildTimeline();
    this.overview = overviewState(this.frame, this.ground, this.overviewHeading, aspect);
    if (this.playing) this.state = this.flightState();
  }

  private requestRender(): void {
    if (!this.frameRequest && !this.closed && this.renderer) this.frameRequest = requestAnimationFrame((now) => this.tick(now));
  }

  /** The flight's camera at the current point, with what the user turned and zoomed on top. */
  private flightState(): OrbitState {
    const after = this.afterFrame();
    let state = after?.state ?? cameraAt(this.plan!, this.along);
    if (!after && this.sunsetAlong !== null) {
      const u = Math.max(0, 1 - Math.abs(this.along - this.sunsetAlong) / 850);
      state = horizonView(state, this.ground, u * u * (3 - 2 * u), this.sunsetHeading());
    }
    return {
      ...state,
      heading: normalizeHeading(state.heading + this.offsets.heading),
      pitch: Math.max(ORBIT_LIMITS.minPitch, Math.min(ORBIT_LIMITS.maxPitch, state.pitch + this.offsets.pitch)),
      distance: Math.max(ORBIT_LIMITS.minDistance, Math.min(ORBIT_LIMITS.maxDistance, state.distance * this.offsets.zoom)),
    };
  }

  private sunsetHeading(): number | undefined {
    if (this.lightMode === 'golden') return 237;
    if (this.lightMode !== 'tour' || this.sunsetAlong === null) return undefined;
    return this.atmosphere?.sample(this.sunsetAlong)?.sun?.azimuth;
  }

  private get playbackDuration(): number {
    return this.timeline.duration + (this.afterChapter?.duration ?? 0);
  }

  private afterFrame() {
    if (!this.afterChapter || this.time < this.timeline.duration) return null;
    return this.afterChapter.plan.frameAt(this.time - this.timeline.duration);
  }

  private startTransition(to: OrbitState, duration: number, then?: () => void, intoFlight = false): void {
    if (!this.state) return;
    this.transition = { from: this.state, to, start: performance.now(), duration, then, intoFlight };
    this.requestRender();
  }

  /** Stops a camera move where it is (a touch, a turn, a zoom). */
  private stopTransition(): void {
    if (!this.transition) return;
    this.transition = null;
    this.updateControls();
  }

  private tick(now: number): void {
    this.frameRequest = 0;
    if (!this.state || !this.renderer || !this.plan || this.videoSheet) return;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1_000) : 0;
    this.last = now;
    if (this.transition) {
      const t = Math.min(1, (now - this.transition.start) / this.transition.duration);
      this.state = blend(this.transition.from, this.transition.to, t);
      if (t >= 1) {
        const then = this.transition.then;
        this.transition = null;
        then?.();
      }
    } else if (this.playing) {
      this.time = Math.min(this.playbackDuration, this.time + dt);
      this.clock = this.timeline.clockAt(this.time);
      this.along = flightAlong(this.plan, this.clock);
      this.state = this.flightState();
      if (this.time >= this.playbackDuration) {
        this.playing = false;
        this.updateControls();
        // The finish: the music fades out, the credits show.
        this.music.stop(MUSIC_OUT_MS);
        this.showCredits();
        // At the finish: up and back to the whole tour.
        this.later(() => {
          if (!this.playing && !this.transition && this.overview && this.time >= this.playbackDuration) this.startTransition(this.overview, 3_500);
        }, 900);
      }
    }
    this.draw();
    this.updateProgress();
    this.frameTimes.push(now);
    while (this.frameTimes.length && this.frameTimes[0] < now - 1_000) this.frameTimes.shift();
    if (!this.statsBox.hidden) this.showStats();
    if (this.transition || this.playing) this.requestRender();
    else this.last = 0;
  }

  private draw(): void {
    const renderer = this.renderer!;
    const world = this.world;
    void this.photoMesh?.data?.prepare(this.along);
    let state = this.state!;
    // A photo moment: while flying, or held there (paused in it, or just set to this place).
    const photoView = world && this.started && !this.transition && !this.lightView && (this.playing || this.freeControls.hidden === true);
    const after = photoView ? this.afterFrame() : null;
    const moment = photoView ? (after ? after.moment : this.timeline.momentAt(this.time)) : null;
    const indices = after ? this.afterChapter!.indices : this.routePhotoIndices;
    const photoIndex = moment ? indices[moment.index] : -1;
    const photo = world?.photos.photos[photoIndex];
    const fly = moment && photo && this.photoTransition === 'fly' ? moment : null;
    if (fly && photo) {
      const pose = photoPose(state, fly.weight, fly.progress, this.camera.aspect, this.camera.fov, photo.canvas.width / photo.canvas.height);
      state = pose.state;
      world!.photos.showCard(photoIndex, pose.card);
    } else world?.photos.hideCard();
    const atmosphere = this.atmosphere?.sample(this.along);
    world?.render(renderer, this.camera, state, this.started && !after ? this.along : null, renderer.getPixelRatio(), atmosphere, this.lightMode);
    if (this.lightView) {
      const time = atmosphere?.time != null ? tourClock(atmosphere.time) : '';
      const archived = atmosphere?.weather ? weatherLabel(atmosphere.weather) : '';
      this.lightWeather.textContent = [time, archived && `Archivwetter ${archived}`].filter(Boolean).join(' · ');
      this.lightWeather.hidden = !this.lightWeather.textContent;
    }
    const capturedAt = after ? world?.photos.photos[indices[after.photo]]?.takenAt : undefined;
    this.atmospherePanel?.update(capturedAt === undefined ? atmosphere ?? null : { time: capturedAt, sun: null, weather: null });
    this.drawFade(moment && photo && this.photoTransition === 'fade' ? { moment, photo } : null);
    this.photoShowing = Boolean(moment && photo && moment.weight > 0.2);
    this.placeLabels();
  }

  private setAtmosphere(choice: AtmosphereChoice): void {
    if (!this.world) return;
    this.atmosphereChoice = choice;
    this.atmosphere = tourAtmosphere(choice, this.loaded?.times, this.tourScale(), this.world.frame.center, this.world.line);
    for (const [index, { sample }] of this.atmosphere.moments.entries()) {
      this.momentButtons[index].querySelector('span')!.textContent = sample?.time != null ? tourClock(sample.time) : 'Zeit unbekannt';
    }
    this.root.querySelector<HTMLElement>('.flight-weather-credit')!.hidden = !this.atmosphere.hasWeather;
    this.videoSheet?.updateAtmosphere();
    this.requestRender();
  }

  /** "Überblenden": the photo over the landscape, drawn right after the landscape (same frame). */
  private drawFade(fade: { moment: PhotoMoment; photo: FlightPhoto } | null): void {
    const layer = this.photoCanvas;
    if (!fade) {
      layer.hidden = true;
      return;
    }
    const { width, height } = this.canvas;
    if (layer.width !== width || layer.height !== height) {
      layer.width = width;
      layer.height = height;
    }
    const ctx = layer.getContext('2d')!;
    ctx.clearRect(0, 0, width, height);
    drawPhotoFade(ctx, this.canvas, fade.photo.canvas, fade.moment.weight, fade.moment.progress, width, height);
    layer.hidden = false;
  }

  /** The stops at the photos, again after a change of the photos or of the flight. */
  private rebuildTimeline(): void {
    const plan = this.plan;
    const world = this.world;
    if (!plan || !world) return;
    const elapsedAfter = this.afterChapter ? Math.max(0, this.time - this.timeline.duration) : 0;
    const indexed = world.photos.photos.map((photo, index) => ({ photo, index }));
    const route = indexed.filter(({ photo }) => !photo.afterTour);
    const later = indexed.filter(({ photo }) => photo.afterTour);
    this.routePhotoIndices = route.map(({ index }) => index);
    this.timeline = photoTimeline(plan.duration, route.map(({ photo }) => flightTime(plan, photo.along)));
    this.afterChapter = null;
    if (later.length) {
      const duration = afterTourSeconds(later.length);
      const spots = later.map(({ photo }) => {
        const location = photoCaptureLocation(photo);
        return location ? photoLocationInScene(location, world.frame) : null;
      });
      this.afterChapter = {
        duration,
        indices: later.map(({ index }) => index),
        plan: planAfterTour(cameraAt(plan, plan.length), spots, world.ground, duration),
      };
    }
    this.time = elapsedAfter > 0 && this.afterChapter
      ? this.timeline.duration + Math.min(elapsedAfter, this.afterChapter.duration)
      : this.timeline.timeAt(this.clock);
  }

  private setPhotos(photos: FlightPhoto[]): void {
    const world = this.world;
    if (!world) return;
    const placed = photos.map((photo) => {
      const location = photoCaptureLocation(photo);
      return location && positionInPrivateZone(location, world.frame.center, world.line) ? { ...photo, privateCapture: true } : photo;
    });
    world.photos.setPhotos(orderFlightPhotos(placed, Boolean(this.loaded?.times)));
    this.photoButton.textContent = placed.length ? `Fotos · ${placed.length}` : 'Fotos';
    this.photoButton.setAttribute('aria-label', placed.length ? `Fotos zur Tour, ${placed.length}` : 'Fotos zur Tour');
    this.rebuildTimeline();
    if (this.state && this.started && !this.transition && !this.root.classList.contains('free-view')) this.state = this.flightState();
    this.updateControls();
    this.requestRender();
  }

  private openPhotos(): void {
    if (!this.world || this.photoPanel) return;
    this.showLightPreview(false);
    this.showMoments(false);
    this.more.open = false;
    this.pause();
    this.atmospherePanel?.hide();
    this.hideCredits();
    this.photoPanel = new PhotoPanel(this.root, {
      photos: () => this.world?.photos.photos ?? [],
      setPhotos: (photos) => this.setPhotos(photos),
      transition: () => this.photoTransition,
      setTransition: (transition) => {
        this.photoTransition = transition;
        this.requestRender();
      },
      position: () => (this.started && this.plan ? this.along : null),
      length: () => this.plan?.length ?? 0,
      place: (clues) => this.placePhoto(clues),
      timeAt: (along) => {
        const times = this.loaded?.times;
        return times ? timeAtAlong(times, along / this.tourScale()) : null;
      },
      hasTimes: () => !!this.loaded?.times,
      watch: () => {
        this.closePhotos();
        this.restart();
      },
      close: () => this.closePhotos(),
    });
    this.photoButton.setAttribute('aria-expanded', 'true');
  }

  /** The tour as numbers (length, nearest points), for placing photos; built when first needed. */
  private tourGeometry(): TourGeometry | null {
    if (!this.loaded) return null;
    this.geometry ??= new TourGeometry(this.loaded.points.map((point) => ({ ...point, ele: null })));
    return this.geometry;
  }

  /** Metres of the flight line per metre of the tour (both are flat lengths; they differ a hair). */
  private tourScale(): number {
    const length = this.tourGeometry()?.length ?? 0;
    return length > 0 && this.plan ? this.plan.length / length : 1;
  }

  private placePhoto(clues: PhotoClues): PhotoPlace {
    const geometry = this.tourGeometry();
    if (!geometry) return { along: null, certainty: 'keine', reason: 'Die Tour ist noch nicht geladen' };
    const place = placePhoto(clues, geometry, this.loaded?.times ?? null);
    if (place.along === null) return place;
    return { ...place, along: Math.max(0, Math.min(this.plan?.length ?? place.along, place.along * this.tourScale())) };
  }

  private closePhotos(): void {
    if (!this.photoPanel) return;
    this.photoPanel.close();
    this.photoPanel = null;
    this.photoButton.setAttribute('aria-expanded', 'false');
    this.photoButton.focus();
  }

  /** Start, finish and local sights, hidden behind hills and while showing a photo. */
  private placeLabels(): void {
    if (this.photoShowing) {
      for (const label of this.labels) label.element.hidden = true;
      for (const label of this.landmarkLabels) label.hidden = true;
      return;
    }
    const width = this.root.clientWidth;
    const height = this.root.clientHeight;
    const anchors: { x: number; y: number }[] = [];
    for (const label of this.labels) {
      const point = projectFlightLabel(label, this.camera, this.ground, width, height);
      label.element.hidden = !point;
      if (!point) continue;
      const half = label.element.offsetWidth / 2 + 6;
      const x = Math.max(half, Math.min(width - half, point.x));
      label.element.style.transform = `translate(${x}px, ${point.y}px)`;
      anchors.push({ x, y: point.y });
    }
    if (!this.world || !this.landmarkLabels.length || !width || !height) return;
    const placed = placeFlightLandmarks(this.world.landmarks.items, this.camera, this.ground, width, height, anchors, height * 0.73);
    this.landmarkLabels.forEach((element, index) => {
      const label = placed[index];
      element.hidden = !label;
      if (!label) return;
      if (element.textContent !== label.title) element.textContent = label.title;
      element.style.transform = `translate(${label.boxCenter}px, ${label.boxBottom}px)`;
      element.style.setProperty('--flight-landmark-anchor', `${label.x - label.boxCenter}px`);
    });
  }

  private updateProgress(): void {
    if (!this.plan) return;
    if (this.playing || document.activeElement !== this.progress) this.progress.value = String(Math.round((this.along / this.plan.length) * 1_000));
    this.kmText.textContent = this.time > this.timeline.duration && this.time < this.playbackDuration
      ? 'Nach der Tour' : `${km(this.along)} / ${km(this.plan.length)} km`;
    this.photoPanel?.update();
    this.updateMomentReading();
  }

  private updateMomentReading(): void {
    const atmosphere = this.atmosphere;
    this.moments.hidden = !atmosphere?.moments.length;
    this.momentsToggle.hidden = this.moments.hidden;
    if (!atmosphere?.moments.length || this.playing) return;
    const tolerance = (this.plan?.length ?? 0) / 2_000 + 1e-6;
    const active = atmosphere.moments.findIndex(({ along }) => Math.abs(along - this.along) <= tolerance);
    this.momentButtons.forEach((button, index) => {
      const selected = String(index === active);
      if (button.getAttribute('aria-pressed') !== selected) button.setAttribute('aria-pressed', selected);
    });
    const sample = active >= 0 ? atmosphere.moments[active].sample : atmosphere.sample(this.along);
    const timing = atmosphere.recorded ? (sample?.time == null ? 'Zeit unbekannt' : 'GPX-Zeit') : 'Zeitvorschau';
    const weather = sample?.weather ? `Archivwetter (Modell) · ${weatherLabel(sample.weather)}`
      : this.atmosphereChoice.archiveWeather === false ? 'Archivwetter aus' : 'Wetter unbekannt';
    const text = [timing, weather, sample?.sun && shortSunLabel(sample.sun)].filter(Boolean).join(' · ');
    if (this.momentReading.textContent !== text) this.momentReading.textContent = text;
  }

  private showMoments(open: boolean): void {
    if (open) {
      this.showLightPreview(false);
      this.more.open = false;
      this.closePhotos();
      this.atmospherePanel?.hide();
      this.hideCredits();
      this.pause();
    }
    this.momentsToggle.setAttribute('aria-expanded', String(open));
  }

  private updateControls(): void {
    const atEnd = this.time >= this.playbackDuration;
    const flying = this.playing || Boolean(this.transition?.intoFlight);
    this.playButton.textContent = flying ? '⏸ Pause' : this.started && !atEnd ? '▶ Weiter' : '▶ Tourflug';
    this.playButton.setAttribute('aria-pressed', String(flying));
    this.root.classList.toggle('is-flying', flying);
  }

  private toggleControls(): void {
    if (this.plan) this.setFreeView(!this.root.classList.contains('free-view'));
  }

  private setFreeView(show: boolean): void {
    if (show) {
      this.showLightPreview(false);
      this.showMoments(false);
      this.more.open = false;
      this.closePhotos();
      this.atmospherePanel?.hide();
      this.hideCredits();
    }
    this.freeControls.hidden = !show;
    this.root.classList.toggle('free-view', show);
    (show ? this.canvas : this.moreButton).focus({ preventScroll: true });
    this.requestRender();
  }

  private togglePlay(): void {
    if (!this.plan) return;
    this.showLightPreview(false);
    this.showMoments(false);
    this.more.open = false;
    if (this.playing || this.transition?.intoFlight) this.pause();
    else if (!this.started || this.time >= this.playbackDuration) this.restart();
    else this.resume();
  }

  /** From the start: the user's turns and zoom forgotten, down to the first point, then off. */
  private restart(): void {
    if (!this.plan) return;
    this.showLightPreview(false);
    this.offsets = { heading: 0, pitch: 0, zoom: 1 };
    this.clock = 0;
    this.time = 0;
    this.along = 0;
    this.started = true;
    this.playing = false;
    this.hideCredits();
    // From the start of the piece (a tap on Neustart also unblocks it where the browser blocked it).
    this.startMusic();
    this.startTransition(this.flightState(), 2_400, () => this.play(), true);
    this.updateControls();
  }

  /** In an explainer film the film's own music and voice play: the flight stays quiet. */
  private startMusic(): void {
    if (!document.body.classList.contains('film-running')) this.music.start();
  }

  private resume(): void {
    this.hideCredits();
    this.music.setPaused(false);
    this.startTransition(this.flightState(), 1_200, () => this.play(), true);
    this.updateControls();
  }

  private play(): void {
    this.playing = true;
    this.music.setPaused(false);
    this.last = 0;
    this.updateControls();
    this.requestRender();
  }

  private pause(): void {
    this.playing = false;
    this.transition = null;
    this.music.setPaused(true);
    this.updateControls();
  }

  private updateMusic(): void {
    const on = this.music.audible;
    const label = this.music.error ? `Musik einschalten (${this.music.error.replace(/ Tippe auf ♫.*$/, '')})` : on ? 'Musik ausschalten' : 'Musik einschalten';
    this.musicButton.setAttribute('aria-pressed', String(on));
    this.musicButton.setAttribute('aria-label', label);
    this.musicButton.title = label;
  }

  /** Quietly, at the finish: what the flight showed, and whose music, heights and path it used. */
  private showCredits(): void {
    if (!this.shown || !this.plan) return;
    const title = document.createElement('p');
    title.className = 'flight-credits-title';
    title.textContent = `${this.shown.name} · ${km(this.plan.length)} km`;
    const layer = this.world?.landscape;
    const shown = layer?.visible ? landscapeCredit(layer, 'html', this.shown.credit) : { credit: undefined, tour: this.shown.credit };
    const lines = [
      `${MUSIC_CREDIT_HTML}, leiser und ein- und ausgeblendet`,
      [HEIGHTS_CREDIT_HTML, shown.credit, shown.tour].filter(Boolean).join(' · '),
      'Tourflug mit BergFuchs · <a href="/lizenz.html" target="_blank">alle Quellen</a>',
    ];
    this.creditsBox.replaceChildren(title);
    for (const html of lines) {
      const line = document.createElement('p');
      line.innerHTML = html;
      this.creditsBox.append(line);
    }
    this.creditsBox.hidden = false;
    this.creditsBox.classList.remove('flight-credits-out');
    window.clearTimeout(this.creditsTimer);
    this.creditsTimer = window.setTimeout(() => {
      this.creditsBox.classList.add('flight-credits-out');
      this.creditsTimer = window.setTimeout(() => this.hideCredits(), 1_500);
    }, CREDITS_MS);
  }

  private hideCredits(): void {
    window.clearTimeout(this.creditsTimer);
    this.creditsBox.hidden = true;
    this.creditsBox.classList.remove('flight-credits-out');
  }

  /** The video of this tour: the flight holds still while the card is open. */
  private openVideo(): void {
    if (!this.world || !this.loaded || this.videoSheet) return;
    const mesh = this.photoMesh;
    if (mesh && !mesh.data) return;
    this.showLightPreview(false);
    this.showMoments(false);
    this.more.open = false;
    this.pause();
    this.hideCredits();
    this.closePhotos();
    this.atmospherePanel?.hide();
    const aerial = mesh?.data ? {
      completeCoverage: mesh.groundCoverage === true && mesh.data.coversRoute,
      orthophoto: mesh.groundCoverage !== null,
      mesh: mesh.data.hasMesh,
      buildings: mesh.data.hasBuildings,
      ready: mesh.ready,
      prepare: mesh.data.prepare,
    } : undefined;
    const sheet = this.videoSheet = new FlightVideo(
      this.root, this.world, this.loaded, this.tour === null,
      { photos: this.world.photos.photos, transition: this.photoTransition },
      () => this.closeVideo(), this.videoChoices,
      (choices) => { this.videoChoices = choices; },
      (this.tour || this.photoDemo) ? (file) => this.saveAsMemory(file) : undefined,
      aerial,
      {
        lightMode: this.lightMode,
        current: () => this.atmosphere ?? undefined,
        pending: () => this.atmospherePanel?.pending ?? null,
        open: () => {
          this.closeVideo();
          this.atmospherePanel?.open();
        },
      },
      this.sunsetAlong === null ? undefined : { along: this.sunsetAlong, heading: this.sunsetHeading() },
      this.draft?.onVideoCreated,
    );
    void this.atmospherePanel?.pending?.then(() => {
      if (this.videoSheet === sheet) sheet.updateAtmosphere();
    });
  }

  private memoryStatus(text: string): void {
    const status = this.root.querySelector<HTMLElement>('.flight-memory-status')!;
    status.hidden = !text;
    status.textContent = text;
    if (text) this.later(() => {
      if (status.textContent === text) status.hidden = true;
    }, 5_000);
  }

  private async saveAsMemory(file?: File): Promise<void> {
    if (!this.world || !this.loaded || this.savingMemory) throw new Error('Bitte warte, bis die Tour gespeichert ist.');
    this.savingMemory = true;
    const button = this.root.querySelector<HTMLButtonElement>('.flight-memory')!;
    button.disabled = true;
    this.memoryStatus('Erinnerung wird gespeichert …');
    const memory = {
      id: this.memory?.id ?? crypto.randomUUID(),
      updated: Date.now(),
      tour: this.loaded,
      transition: this.photoTransition,
      landscape: this.world.landscape?.visible ?? false,
      detailedLandscape: Boolean(this.photoMesh?.data?.hasMesh),
      atmosphere: this.atmosphereChoice,
      choices: this.videoChoices,
      film: file ? { blob: file, name: file.name } : this.memory?.film,
    };
    try {
      const photos = await Promise.all(this.world.photos.photos.map(savePhoto));
      const saved = { ...memory, photos };
      await saveMemory(saved);
      this.memory = saved;
      void keepStorage();
      button.textContent = 'Erinnerung aktualisieren';
      if (!this.closed) this.memoryStatus('Unter „Meine Erinnerungen“ gespeichert.');
    } catch (error) {
      if (!this.closed) this.memoryStatus('Speichern fehlgeschlagen. Prüfe, ob auf deinem Gerät genug Speicher frei ist.');
      throw error;
    } finally {
      this.savingMemory = false;
      button.disabled = false;
    }
  }

  private closeVideo(): void {
    this.videoSheet?.close();
    this.videoSheet = null;
    // The video sized the markers for its own picture.
    this.fit();
    this.videoButton.focus();
  }

  private showOverview(): void {
    if (!this.overview) return;
    this.pause();
    this.setFreeView(true);
    this.offsets = { heading: 0, pitch: 0, zoom: 1 };
    this.startTransition(this.overview, 1_800);
  }

  private updateLightButton(): void {
    const mode = this.lightMode;
    this.lightButton.textContent = mode === 'tour' ? '☀ Licht' : FLIGHT_LIGHT_LABELS[mode];
    this.lightButton.setAttribute('aria-label', mode === 'tour' ? 'Licht für den Tourflug wählen' : `Lichtstimmung · ${FLIGHT_LIGHT_LABELS[mode]}`);
  }

  /** Compare the same stretch of horizon, then restore the camera with the chosen lighting. */
  private showLightPreview(open: boolean): void {
    if (open === !this.lightPanel.hidden || !this.state) return;
    if (open) {
      this.pause();
      this.showMoments(false);
      this.closePhotos();
      this.atmospherePanel?.hide();
      this.more.open = false;
      this.hideCredits();
      this.lightView = this.state;
      const state = { ...this.state, heading: (this.photoDemo ? this.sunsetHeading() : undefined) ?? 244, pitch: 6, distance: 2_500 };
      const eye = cameraPosition(state);
      const raise = Math.max(0, this.ground(eye.x, eye.z) + ORBIT_LIMITS.clearance - eye.y);
      this.state = { ...state, target: { ...state.target, y: state.target.y + raise } };
    } else {
      this.state = this.lightView ?? this.state;
      this.lightView = null;
    }
    this.lightPanel.hidden = !open;
    this.lightButton.setAttribute('aria-expanded', String(open));
    if (open) this.lightPanel.querySelector<HTMLInputElement>(':checked')?.focus({ preventScroll: true });
    this.requestRender();
  }

  /** The slider: jumps to a point of the tour and holds there. */
  private scrub(share: number): void {
    if (!this.plan) return;
    this.showLightPreview(false);
    this.pause();
    this.hideCredits();
    this.started = true;
    this.progress.value = String(Math.round(share * 1_000));
    this.along = share * this.plan.length;
    this.clock = flightTime(this.plan, this.along);
    this.time = this.timeline.timeAt(this.clock);
    this.state = this.flightState();
    this.updateControls();
    this.requestRender();
  }

  private showStats(): void {
    const renderer = this.renderer;
    const ways = this.world?.landscape?.wayDetails;
    const fps = this.frameTimes.length > 1 ? Math.round(((this.frameTimes.length - 1) * 1_000) / (this.frameTimes.at(-1)! - this.frameTimes[0])) : 0;
    const number = (value: number) => Math.round(value).toLocaleString('de-DE');
    const size = renderer ? `${this.canvas.width} × ${this.canvas.height} px` : '–';
    const gpu = renderer?.getContext().getParameter(renderer.getContext().VERSION) ?? '';
    const flight = this.plan ? `Tour ${km(this.plan.length)} km · Flug ${Math.round(this.plan.duration)} s · Gitter ${this.frame?.layout.spacing ?? '–'} m · Linie ${number(this.info.linePoints)} Punkte` : '';
    this.statsBox.textContent = [
      `${fps ? `${fps} Bilder/s` : 'Bilder/s: erst bei Bewegung'} · ${size}`,
      `${number(this.info.vertices)} Punkte · ${number(this.info.triangles)} Dreiecke (gezeichnet ${number(renderer?.info.render.triangles ?? 0)})`,
      `Laden ${(this.info.load / 1_000).toFixed(1)} s (${this.info.tiles} Kacheln) · Netz und Flug ${(this.info.build / 1_000).toFixed(1)} s`,
      flight,
      landscapeStats(this.world?.landscape ?? null, number),
      this.photoMesh?.data ? `Detailliert · ${number(this.photoMesh.data.buildings)} amtliche 3D-Gebäudemodelle · ${this.photoMesh.data.loaded}/${this.photoMesh.data.expected} 3D-Kacheln` : '',
      ways ? `OSM-Details · ${number(ways.roads)} Wege und Ortsstraßen · ${number(ways.buildings)} Häuser als Blöcke${ways.partial ? ' · teilweise verfügbar' : ''}` : '',
      String(gpu),
    ].filter(Boolean).join('\n');
  }

  /** The selected view and its sources. */
  private showLandscape(): void {
    const layer = this.world?.landscape ?? null;
    const on = Boolean(layer?.visible);
    const photo = Boolean(this.photoMesh && (this.photoMesh.groundCoverage !== null || this.photoMesh.group.children.length));
    const houses = Boolean(this.photoMesh?.data?.hasBuildings);
    this.root.querySelector('.flight-land-off')!.setAttribute('aria-pressed', String(!on && !this.photoMesh));
    this.root.querySelector('.flight-land-on')!.setAttribute('aria-pressed', String(on && !this.photoMesh));
    const grid = this.frame?.layout.spacing ?? 30;
    const description = photo
      ? houses ? 'Fotorealistisches 3D-Mesh mit Vegetation und amtlichen Gebäudemodellen.' : 'Fotorealistisches 3D-Mesh entlang der Tour.'
      : !on
      ? `Nur Höhenmodell (Gitter ${grid} m), ohne Bäume, Häuser und Wege.`
      : layer!.info.full || layer!.wayDetails?.roads || layer!.wayDetails?.buildings
        ? `Höhenmodell (Gitter ${grid} m) mit Wald, Wiesen, Gewässern, Wegen und Häusern (als Blöcke).`
        : layer!.detailed
          ? `Höhenmodell (Gitter ${grid} m) mit Wald, Wiesen, Gewässern, Hauptstraßen, Bahn, Brücken und markanten Gebäuden (als Blöcke).`
          : `Höhenmodell (Gitter ${grid} m) mit Wald, Wiesen, Fels und Wasser aus Satellitendaten.`;
    this.root.querySelector('.flight-what')!.textContent =
      description + (on && !photo && layer?.wayDetails?.partial ? ' OSM-Details sind stellenweise verfügbar.' : '');
    const tourCredit = this.shown?.credit;
    const shown = layer && (on || photo) ? landscapeCredit(layer, 'html', tourCredit) : { credit: undefined, tour: tourCredit };
    this.root.querySelector('.flight-land-credit')!.innerHTML = photo
      ? (this.photoMesh?.groundCoverage !== null ? ' · <a href="https://www.wmts.nrw.de/geobasis/wmts_nw_dop/1.0.0/WMTSCapabilities.xml" target="_blank" rel="noreferrer">Luftbilder © Geobasis NRW</a>' : '') +
        (this.photoMesh?.data?.hasMesh || this.photoMesh?.group.children.length ? ' · <a href="https://www.geoportal.de/info/34a63086-86cd-4645-866d-de9184f728b5" target="_blank" rel="noreferrer">3D-Mesh © Geobasis NRW</a>' : '') +
        (houses ? ' · <a href="https://www.bezreg-koeln.nrw.de/geobasis-nrw/produkte-und-dienste/3d-gebaeudemodelle" target="_blank" rel="noreferrer">Gebäude © Geobasis NRW</a>' : '') +
        ' (dl-de/zero-2-0)' + (shown.credit ? ` · ${shown.credit}` : '')
      : shown.credit ? ` · ${shown.credit}` : '';
    this.root.querySelector('.flight-tour-credit')!.innerHTML = shown.tour ? ` · ${shown.tour}` : '';
  }

  private setLandscape(on: boolean): void {
    this.stopPhotoMesh();
    this.showLandStatus('');
    const layer = this.world?.landscape;
    if (!layer) return;
    layer.setVisible(on);
    storeLandscapeChoice(on);
    this.showLandscape();
    this.requestRender();
    if (on) this.prepareWays();
  }

  private prepareWays(): void {
    const world = this.world;
    if (!world?.landscape) return;
    void world.landscape.prepareWays(world.line).then(() => {
      if (this.closed) return;
      this.showLandscape();
      this.requestRender();
    });
  }

  private stopPhotoMesh(): void {
    const mesh = this.photoMesh;
    if (!mesh) return;
    this.photoMesh = null;
    mesh.request.abort();
    mesh.group.removeFromParent();
    mesh.data?.dispose();
    this.world?.setPhotoSurface(false);
    this.videoButton.disabled = false;
    this.meshButton.setAttribute('aria-pressed', 'false');
    this.showLandStatus('');
    this.showLandscape();
    this.requestRender();
  }

  private async togglePhotoMesh(): Promise<void> {
    if (this.photoMesh) {
      this.stopPhotoMesh();
      return;
    }
    if (!this.photoSupported) {
      this.showLandStatus('Fotorealistische 3D-Kacheln sind derzeit für Touren in Nordrhein-Westfalen verfügbar.');
      return;
    }
    if (!this.started) this.scrub(0);
    await this.openPhotoMesh();
  }

  private async openPhotoMesh(): Promise<void> {
    const world = this.world;
    if (!world || !this.photoSupported) return;
    if (this.playing || this.transition?.intoFlight) this.pause();
    const mesh: PhotoMeshSession = { request: new AbortController(), group: new Group(), groundCoverage: null };
    this.photoMesh = mesh;
    mesh.group.renderOrder = -1;
    world.scene.add(mesh.group);
    this.meshButton.setAttribute('aria-pressed', 'true');
    this.videoButton.disabled = true;
    this.showLandStatus('Fotorealistische 3D-Kacheln werden geladen …');
    const current = () => this.photoMesh === mesh && !this.closed;
    try {
      const { fetchNrwMesh } = await import('./nrwMesh');
      if (!current()) return;
      const { signal } = mesh.request;
      const ground = world.loadPhotoGround(signal).catch(() => null).then((coverage) => {
        if (!current() || coverage === null) return;
        mesh.groundCoverage = coverage;
        world.setPhotoSurface(true);
        this.showLandscape();
        this.requestRender();
      });
      const detail = fetchNrwMesh(world.frame.center, world.line, this.along, signal, (tile) => {
        if (!mesh.group.children.length) {
          world.setPhotoSurface(true);
        }
        mesh.group.add(tile);
        this.showLandscape();
        this.requestRender();
      }, () => this.requestRender(), world.light);
      const [, result] = await Promise.all([ground, detail]);
      if (!current()) {
        result.dispose();
        return;
      }
      mesh.data = result;
      if (!result.hasMesh) throw new Error('Für diese Tour konnten keine fotorealistischen 3D-Kacheln geladen werden.');
      this.showLandscape();
      const missing = [
        !result.coversRoute ? 'Die fotorealistische Ansicht deckt Teile der Tour ab.' : '',
        mesh.groundCoverage !== true ? 'Wo Luftbilder fehlen, zeigt BergFuchs die reguläre Landschaft.' : '',
        result.aerialFailure && mesh.groundCoverage !== null ? 'Manche 3D-Kacheln fehlen. Dort bleibt das Luftbild sichtbar.' : '',
        result.buildingFailure ? 'Ein Teil der 3D-Gebäudedaten ist derzeit nicht verfügbar.' : '',
      ].filter(Boolean);
      this.showLandStatus(missing.join(' '));
      this.requestRender();
      mesh.ready = result.preload(({ done, total, failed }) => {
        if (!current()) return;
        const status = done < total
          ? `3D-Kacheln für die Tour · ${done} / ${total} Dateien`
          : failed > 0 ? 'Einige Detailkacheln werden bei Bedarf erneut geladen.' : '';
        this.showLandStatus([...missing, status].filter(Boolean).join(' '));
      });
      this.videoButton.disabled = false;
      await mesh.ready;
    } catch (error) {
      if (current()) {
        this.stopPhotoMesh();
        this.showLandStatus(error instanceof Error ? error.message : 'Das Luftbild-Mesh konnte nicht geladen werden.');
      }
    }
  }

  private showLandStatus(text: string): void {
    this.landStatus.textContent = text;
    this.landStatus.hidden = !text;
  }

  private toggleStats(): void {
    this.more.open = false;
    this.moreButton.focus();
    this.statsBox.hidden = !this.statsBox.hidden;
    this.statsButton.setAttribute('aria-pressed', String(!this.statsBox.hidden));
    if (!this.statsBox.hidden) this.showStats();
  }

  /** Turning and zooming: during the flight on top of its camera, otherwise the view itself. */
  private turn(dHeading: number, dPitch: number): void {
    if (!this.state) return;
    if (this.playing) {
      this.offsets.heading += dHeading;
      this.offsets.pitch = Math.max(-40, Math.min(50, this.offsets.pitch + dPitch));
      return;
    }
    this.stopTransition();
    this.change(rotate(this.state, dHeading, dPitch));
  }

  private zoomBy(factor: number): void {
    if (!this.state) return;
    if (this.playing) {
      this.offsets.zoom = Math.max(0.25, Math.min(5, this.offsets.zoom * factor));
      return;
    }
    this.stopTransition();
    this.change(zoom(this.state, factor));
  }

  private change(next: OrbitState | null): void {
    if (!next) return;
    this.state = next;
    this.requestRender();
  }

  /** Metres on the ground per screen pixel at the target, for moving with two fingers. */
  private metresPerPixel(): number {
    return (2 * this.state!.distance * Math.tan((this.camera.fov * Math.PI) / 360)) / Math.max(1, this.canvas.clientHeight);
  }

  private panBy(dx: number, dy: number): void {
    if (!this.state || !this.frame) return;
    // Moving the view away from the tour ends the flight's hold on the camera.
    if (this.playing) this.pause();
    this.stopTransition();
    const mpp = this.metresPerPixel();
    this.change(pan(this.state, -dx * mpp, dy * mpp, this.ground, this.frame.layout.outer * 0.6));
  }

  private listen(): void {
    const canvas = this.canvas;
    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, button: event.button, shift: event.shiftKey });
      this.tap = this.pointers.size === 1 && event.button === 0 ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
      this.pinch = null;
      // The tap that reveals controls also works during the descent into the flight.
      if (!this.playing && !this.transition?.intoFlight) this.stopTransition();
    });
    canvas.addEventListener('pointermove', (event) => {
      const before = this.pointers.get(event.pointerId);
      if (!before || !this.state) return;
      if (this.tap && Math.hypot(event.clientX - this.tap.x, event.clientY - this.tap.y) > 8) this.tap = null;
      if (this.tap && this.transition?.intoFlight) return;
      const now = { ...before, x: event.clientX, y: event.clientY };
      this.pointers.set(event.pointerId, now);
      if (this.pointers.size === 1) {
        const dx = now.x - before.x;
        const dy = now.y - before.y;
        if (before.button === 2 || before.shift) this.panBy(dx, dy);
        else this.turn(dx * 0.3, dy * 0.2);
        return;
      }
      const [a, b] = [...this.pointers.values()];
      const pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (this.pinch) {
        this.zoomBy(this.pinch.distance / Math.max(1, pinch.distance));
        // Moving with two fingers only outside the flight (during it, two fingers only zoom).
        if (!this.playing) this.panBy(pinch.x - this.pinch.x, pinch.y - this.pinch.y);
      }
      this.pinch = pinch;
    });
    const release = (event: PointerEvent) => {
      this.pointers.delete(event.pointerId);
      this.pinch = null;
      if (this.tap?.id === event.pointerId) {
        if (event.type === 'pointerup') this.toggleControls();
        this.tap = null;
      }
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.zoomBy(Math.exp(event.deltaY * 0.0015));
    }, { passive: false });
    canvas.addEventListener('keydown', (event) => {
      const keys: Record<string, () => void> = {
        ArrowLeft: () => this.turn(-5, 0),
        ArrowRight: () => this.turn(5, 0),
        ArrowUp: () => this.turn(0, -3),
        ArrowDown: () => this.turn(0, 3),
        '+': () => this.zoomBy(0.8),
        '-': () => this.zoomBy(1.25),
        ' ': () => this.togglePlay(),
      };
      const action = keys[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.demoAssets.abort();
    this.playing = false;
    this.transition = null;
    this.music.dispose();
    this.videoSheet?.close();
    this.videoSheet = null;
    this.photoPanel?.close();
    this.photoPanel = null;
    this.atmospherePanel?.close();
    this.atmospherePanel = null;
    window.clearTimeout(this.creditsTimer);
    document.removeEventListener('visibilitychange', this.onVisibility);
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
    cancelAnimationFrame(this.frameRequest);
    this.frameRequest = 0;
    this.resize.disconnect();
    this.client.terminate();
    this.stopPhotoMesh();
    this.world?.dispose();
    this.world = null;
    this.line = null;
    this.plan = null;
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.renderer = null;
    this.root.remove();
  }
}
