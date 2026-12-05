/**
 * The tour flight: a tour as a pink line on the 3D landscape, a drone flight along it, and free
 * viewing. Loaded only when opened (three.js stays out of the main bundle); everything is computed
 * and drawn on the device. Without a tour of its own it shows the example tour through the
 * Partnachklamm at Garmisch.
 */
import './tourFlight.css';
import { BufferAttribute, BufferGeometry, Mesh, PerspectiveCamera, Scene, Sphere, Vector3, WebGLRenderer, type Material } from 'three';
import { FilmMusic, MUSIC_CREDIT_HTML } from '../film/audio';
import { drapeTour, linePoint, type DrapedLine } from '../flight/drape';
import { cameraAt, flightAlong, flightTime, planFlight, portraitScale, type FlightPlan } from '../flight/flightPath';
import { CURVATURE, type GeoPoint } from '../flight/localFrame';
import { blend, normalizeHeading, ORBIT_LIMITS, pan, rotate, safeCameraPosition, zoom, type OrbitState } from '../flight/orbit';
import { groundHeight } from '../flight/terrainMesh';
import { mountainHeading, overviewState, tourFrame, type TourFrame } from '../flight/tourFrame';
import { HorizonClient } from '../terrain/horizonClient';
import type { HeightGrid } from '../terrain/terrainGrid';
import { parseGpx } from '../tour/gpx';
import { prepareTrack } from '../tour/tour';
import { skyDome, terrainMaterial } from './landscape';
import { markers, tourLine, type Markers, type TourLine } from './tourLine';

/** The one terrain pack (public/data/regions.json). */
const TERRAIN_URL = '/data/terrain/de/';
/** The example tour (a planned hike, cleaned of times and metadata; public/data/README.md). */
export const DEMO_TOUR_URL = '/data/demo/partnachklamm-graseck.gpx';
const FAR = 150_000;
const ARRIVAL_MS = 3_500;
/** Start and finish closer than this: a round tour, one marker. */
const SAME_PLACE = 80;
/** The music plays louder than in the film: no voice over it. */
const MUSIC_VOLUME = 0.35;
/** At the finish the music fades out over this long, while the credits show. */
const MUSIC_OUT_MS = 6_000;
const CREDITS_MS = 9_000;
const HEIGHTS_CREDIT_HTML = 'Höhen: <a href="https://mapterhorn.com/attribution" target="_blank" rel="noreferrer">© Mapterhorn</a> u. a.';
const DEMO_CREDIT_HTML = 'Weg: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap-Mitwirkende</a> (ODbL)';

export interface FlightTour {
  name: string;
  points: readonly GeoPoint[];
  /** Source of the tour itself for the credits (HTML), e.g. for the example tour. */
  credit?: string;
}

const MARKUP = `
  <canvas class="flight-canvas" aria-label="Tourflug in 3D. Ziehen dreht, zwei Finger oder Mausrad zoomen, Pfeiltasten drehen, Plus und Minus zoomen, Leertaste hält an." tabindex="0"></canvas>
  <div class="flight-labels" aria-hidden="true"></div>
  <header class="flight-head">
    <button type="button" class="flight-back" aria-label="Zurück">←</button>
    <div class="flight-title"><p>Tourflug · Vorschau</p><h1>Tour wird geladen</h1></div>
    <button type="button" class="flight-music" aria-pressed="true" aria-label="Musik ausschalten" title="Musik ausschalten">♫</button>
    <button type="button" class="flight-stats-toggle" aria-pressed="false">Messwerte</button>
  </header>
  <p class="flight-status" role="status">Tour und Landschaft werden geladen …</p>
  <pre class="flight-stats" hidden></pre>
  <footer class="flight-foot">
    <div class="flight-credits" hidden></div>
    <div class="flight-progress-row" hidden>
      <input type="range" class="flight-progress" min="0" max="1000" step="1" value="0" aria-label="Stelle der Tour" />
      <span class="flight-km"></span>
    </div>
    <div class="flight-bar">
      <button type="button" class="flight-play" aria-pressed="false" disabled>▶ Tourflug</button>
      <button type="button" class="flight-restart" disabled>↺ Neustart</button>
      <button type="button" class="flight-overview" disabled>⤢ Übersicht</button>
    </div>
    <p class="flight-note">Ziehen dreht, zwei Finger zoomen. Nur Höhenmodell (Gitter <span class="flight-grid">30</span> m), ohne Bäume, Häuser und Wege. Höhen: <a href="https://mapterhorn.com/attribution" target="_blank" rel="noreferrer">© Mapterhorn</a> u. a.</p>
  </footer>
`;

export interface TourFlightHandle {
  close(): void;
}

/** Opens the tour flight for a tour, or for the example tour without one. */
export function openTourFlight(options: { onClose: () => void; tour?: FlightTour | null }): TourFlightHandle {
  return new TourFlightView(options.tour ?? null, options.onClose);
}

/** The example tour, read like any GPX file. */
async function loadDemoTour(): Promise<FlightTour> {
  const response = await fetch(DEMO_TOUR_URL);
  if (!response.ok) throw new Error('Die Beispieltour fehlt.');
  const parsed = parseGpx(await response.text());
  return { name: parsed.name ?? 'Beispieltour', points: prepareTrack(parsed.points), credit: DEMO_CREDIT_HTML };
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
  private creditsTimer = 0;
  private readonly onVisibility = () => {
    if (document.hidden) this.music.mute();
    else if (this.playing || this.transition) this.music.setPaused(false);
  };
  private readonly client = new HorizonClient();
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(50, 1, 10, FAR);
  private readonly resize = new ResizeObserver(() => this.fit());
  private renderer: WebGLRenderer | null = null;
  private sky: Mesh | null = null;
  private grid: HeightGrid | null = null;
  private frame: TourFrame | null = null;
  private line: DrapedLine | null = null;
  private plan: FlightPlan | null = null;
  private lineObjects: TourLine | null = null;
  private ends: Markers | null = null;
  private here: Markers | null = null;
  private labels: { element: HTMLElement; x: number; y: number; z: number }[] = [];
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
  private pinch: { distance: number; x: number; y: number } | null = null;
  private readonly frameTimes: number[] = [];
  private info = { vertices: 0, triangles: 0, tiles: 0, load: 0, build: 0, linePoints: 0 };

  constructor(private readonly tour: FlightTour | null, private readonly onClose: () => void) {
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
    document.body.append(this.root);
    $('.flight-back').addEventListener('click', () => this.onClose());
    this.statsButton.addEventListener('click', () => this.toggleStats());
    this.playButton.addEventListener('click', () => this.togglePlay());
    this.restartButton.addEventListener('click', () => this.restart());
    this.overviewButton.addEventListener('click', () => this.showOverview());
    this.progress.addEventListener('input', () => this.scrub(Number(this.progress.value) / 1_000));
    // Off, or blocked by the browser: a tap (a user gesture) switches it on.
    this.musicButton.addEventListener('click', () => this.music.setEnabled(!this.music.audible));
    document.addEventListener('visibilitychange', this.onVisibility);
    this.listen();
    try {
      this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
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
      const tour = this.tour ?? (await loadDemoTour());
      if (this.closed) return;
      if (tour.points.length < 2) throw new Error('Die Tour hat zu wenige Punkte.');
      this.root.querySelector('h1')!.textContent = tour.name;
      this.shown = { name: tour.name, credit: tour.credit };
      this.root.setAttribute('aria-label', `Tourflug in 3D: ${tour.name}`);
      const frame = tourFrame(tour.points);
      this.frame = frame;
      // Long tours get a coarser grid: the note says which.
      this.root.querySelector('.flight-grid')!.textContent = String(frame.layout.spacing);
      const { grid, mesh, tiles, timings } = await this.client.landscape(TERRAIN_URL, frame.center, frame.layout);
      if (this.closed) return;
      this.grid = grid;
      const t1 = performance.now();
      const material = terrainMaterial();
      const position = new BufferAttribute(mesh.positions, 3);
      const normal = new BufferAttribute(mesh.normals, 3);
      for (const chunk of mesh.chunks) {
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', position);
        geometry.setAttribute('normal', normal);
        geometry.setIndex(new BufferAttribute(mesh.indices.subarray(chunk.start, chunk.start + chunk.count), 1));
        // The shader lowers far ground for the earth's curvature: room for that in the bounds.
        geometry.boundingSphere = new Sphere(new Vector3(...chunk.center), chunk.radius + 400);
        this.scene.add(new Mesh(geometry, material));
      }
      this.sky = skyDome(FAR * 0.8);
      this.scene.add(this.sky);
      // The tour on the drawn ground, the flight along it, the markers.
      const line = drapeTour(tour.points, frame.center, frame.layout.spacing / 4, (x, n) => groundHeight(grid.east, grid.north, grid.heights, x, n));
      this.line = line;
      this.plannedAspect = this.aspect();
      this.plan = planFlight(line, this.ground, this.plannedAspect);
      this.lineObjects = tourLine(line);
      for (const object of this.lineObjects.meshes) this.scene.add(object);
      this.addEnds(line);
      this.here = markers(['#ff4d8d'], 17, true);
      this.here.points.visible = false;
      this.scene.add(this.here.points);
      this.fit();
      this.info = {
        vertices: mesh.positions.length / 3,
        triangles: mesh.indices.length / 3,
        tiles,
        load: timings.load,
        build: timings.build + (performance.now() - t1),
        linePoints: line.along.length,
      };
      this.overviewHeading = mountainHeading(this.ground);
      this.overview = overviewState(frame, this.ground, this.overviewHeading, this.plannedAspect);
      this.state = { ...this.overview, heading: this.overview.heading - 35, pitch: 60, distance: Math.min(ORBIT_LIMITS.maxDistance, this.overview.distance * 4) };
      this.status.hidden = true;
      this.progressRow.hidden = false;
      for (const button of [this.playButton, this.restartButton, this.overviewButton]) button.disabled = false;
      this.updateControls();
      // The music comes with the arrival (where the browser allows it without a tap, else ♫ starts it).
      this.music.start();
      // Arrival over the whole tour, a breath, then down into the flight.
      this.startTransition(this.overview, ARRIVAL_MS, () => this.later(() => {
        if (!this.transition && !this.playing && !this.started) this.restart();
      }, 700));
    } catch (error) {
      if (!this.closed) this.showStatus(`Der Tourflug ließ sich nicht laden: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private addEnds(line: DrapedLine): void {
    const p = line.positions;
    const n = line.along.length - 1;
    const start = { x: p[0], y: p[1], z: p[2] };
    const finish = { x: p[n * 3], y: p[n * 3 + 1], z: p[n * 3 + 2] };
    const round = Math.hypot(start.x - finish.x, start.z - finish.z) < SAME_PLACE;
    const ends = round ? [start] : [start, finish];
    const endMarkers = markers(round ? ['#16a34a'] : ['#16a34a', '#b91c1c'], 13, false);
    ends.forEach((point, i) => endMarkers.set(i, point.x, point.y, point.z));
    this.ends = endMarkers;
    this.scene.add(endMarkers.points);
    const names = round ? ['Start und Ziel'] : ['Start', 'Ziel'];
    this.labels = ends.map((point, i) => {
      const element = document.createElement('span');
      element.className = `flight-label${i === 1 ? ' flight-label-finish' : ''}`;
      element.textContent = names[i];
      element.hidden = true;
      this.labelBox.append(element);
      return { element, ...point };
    });
  }

  private readonly ground = (x: number, z: number): number => (this.grid ? groundHeight(this.grid.east, this.grid.north, this.grid.heights, x, -z) : 0);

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
    this.ends?.resize(this.renderer.getPixelRatio());
    this.here?.resize(this.renderer.getPixelRatio());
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
    this.overview = overviewState(this.frame, this.ground, this.overviewHeading, aspect);
    if (this.playing) this.state = this.flightState();
  }

  private requestRender(): void {
    if (!this.frameRequest && !this.closed && this.renderer) this.frameRequest = requestAnimationFrame((now) => this.tick(now));
  }

  /** The flight's camera at the current point, with what the user turned and zoomed on top. */
  private flightState(): OrbitState {
    const state = cameraAt(this.plan!, this.along);
    return {
      ...state,
      heading: normalizeHeading(state.heading + this.offsets.heading),
      pitch: Math.max(ORBIT_LIMITS.minPitch, Math.min(ORBIT_LIMITS.maxPitch, state.pitch + this.offsets.pitch)),
      distance: Math.max(ORBIT_LIMITS.minDistance, Math.min(ORBIT_LIMITS.maxDistance, state.distance * this.offsets.zoom)),
    };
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
    if (!this.state || !this.renderer || !this.plan) return;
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
      this.clock = Math.min(this.plan.duration, this.clock + dt);
      this.along = flightAlong(this.plan, this.clock);
      this.state = this.flightState();
      if (this.clock >= this.plan.duration) {
        this.playing = false;
        this.updateControls();
        // The finish: the music fades out, the credits show.
        this.music.stop(MUSIC_OUT_MS);
        this.showCredits();
        // At the finish: up and back to the whole tour.
        this.later(() => {
          if (!this.playing && !this.transition && this.overview && this.plan && this.along >= this.plan.length - 1) this.startTransition(this.overview, 3_500);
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
    const state = this.state!;
    const position = safeCameraPosition(state, this.ground);
    const camera = this.camera;
    camera.position.set(position.x, position.y, position.z);
    camera.lookAt(state.target.x, state.target.y, state.target.z);
    // Near plane by the height above the ground: sharp depth far out, no clipping close by.
    const above = Math.max(1, position.y - this.ground(position.x, position.z));
    camera.near = Math.max(3, Math.min(300, above * 0.3));
    camera.updateProjectionMatrix();
    this.sky?.position.copy(camera.position);
    this.lineObjects?.update(this.canvas.width, this.canvas.height, renderer.getPixelRatio(), state.distance);
    if (this.here && this.line && this.started) {
      const point = linePoint(this.line, this.along);
      this.here.set(0, point.x, point.y, point.z);
      this.here.points.visible = true;
    }
    renderer.render(this.scene, camera);
    this.placeLabels();
  }

  /** Start and finish labels above their markers, hidden behind hills and outside the picture. */
  private placeLabels(): void {
    if (!this.labels.length) return;
    const camera = this.camera.position;
    const width = this.root.clientWidth;
    const height = this.root.clientHeight;
    for (const label of this.labels) {
      const dx = label.x - camera.x;
      const dz = label.z - camera.z;
      const drop = (dx * dx + dz * dz) * CURVATURE;
      const top = label.y + 2 - drop;
      const point = new Vector3(label.x, top, label.z).project(this.camera);
      let visible = point.z < 1 && Math.abs(point.x) < 1.05 && Math.abs(point.y) < 1.05;
      // Line of sight over the (curved) ground.
      for (let k = 2; k < 30 && visible; k += 1) {
        const t = k / 30;
        const ground = this.ground(camera.x + dx * t, camera.z + dz * t) - ((dx * t) ** 2 + (dz * t) ** 2) * CURVATURE;
        if (ground > camera.y + (top - camera.y) * t + 2) visible = false;
      }
      label.element.hidden = !visible;
      if (!visible) continue;
      // Kept inside the picture at the edges (the marker itself may sit right at the border).
      const half = label.element.offsetWidth / 2 + 6;
      const x = Math.max(half, Math.min(width - half, ((point.x + 1) / 2) * width));
      label.element.style.transform = `translate(${x}px, ${((1 - point.y) / 2) * height}px)`;
    }
  }

  private updateProgress(): void {
    if (!this.plan) return;
    if (document.activeElement !== this.progress) this.progress.value = String(Math.round((this.along / this.plan.length) * 1_000));
    this.kmText.textContent = `${km(this.along)} / ${km(this.plan.length)} km`;
  }

  private updateControls(): void {
    const atEnd = this.plan ? this.along >= this.plan.length - 1 : false;
    const flying = this.playing || Boolean(this.transition?.intoFlight);
    this.playButton.textContent = flying ? '⏸ Pause' : this.started && !atEnd ? '▶ Weiter' : '▶ Tourflug';
    this.playButton.setAttribute('aria-pressed', String(flying));
  }

  private togglePlay(): void {
    if (!this.plan) return;
    if (this.playing || this.transition?.intoFlight) this.pause();
    else if (!this.started || this.along >= this.plan.length - 1) this.restart();
    else this.resume();
  }

  /** From the start: the user's turns and zoom forgotten, down to the first point, then off. */
  private restart(): void {
    if (!this.plan) return;
    this.offsets = { heading: 0, pitch: 0, zoom: 1 };
    this.clock = 0;
    this.along = 0;
    this.started = true;
    this.playing = false;
    this.hideCredits();
    // From the start of the piece (a tap on Neustart also unblocks it where the browser blocked it).
    this.music.start();
    this.startTransition(this.flightState(), 2_400, () => this.play(), true);
    this.updateControls();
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
    const lines = [
      `${MUSIC_CREDIT_HTML}, leiser und ein- und ausgeblendet`,
      [HEIGHTS_CREDIT_HTML, this.shown.credit].filter(Boolean).join(' · '),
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

  private showOverview(): void {
    if (!this.overview) return;
    this.pause();
    this.offsets = { heading: 0, pitch: 0, zoom: 1 };
    this.startTransition(this.overview, 1_800);
  }

  /** The slider: jumps to a point of the tour and holds there. */
  private scrub(share: number): void {
    if (!this.plan) return;
    this.pause();
    this.hideCredits();
    this.started = true;
    this.along = share * this.plan.length;
    this.clock = flightTime(this.plan, this.along);
    this.state = this.flightState();
    this.updateControls();
    this.requestRender();
  }

  private showStats(): void {
    const renderer = this.renderer;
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
      String(gpu),
    ].filter(Boolean).join('\n');
  }

  private toggleStats(): void {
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
      this.pinch = null;
      // A touch during a camera move (arrival, way back) stops it where it is.
      if (!this.playing) this.stopTransition();
    });
    canvas.addEventListener('pointermove', (event) => {
      const before = this.pointers.get(event.pointerId);
      if (!before || !this.state) return;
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
    this.playing = false;
    this.transition = null;
    this.music.dispose();
    window.clearTimeout(this.creditsTimer);
    document.removeEventListener('visibilitychange', this.onVisibility);
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
    cancelAnimationFrame(this.frameRequest);
    this.frameRequest = 0;
    this.resize.disconnect();
    this.client.terminate();
    const materials = new Set<Material>();
    this.scene.traverse((object) => {
      if (object instanceof Mesh) {
        object.geometry.dispose();
        materials.add(object.material as Material);
      }
    });
    for (const material of materials) material.dispose();
    this.lineObjects?.dispose();
    this.ends?.dispose();
    this.here?.dispose();
    this.scene.clear();
    this.sky = null;
    this.grid = null;
    this.line = null;
    this.plan = null;
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.renderer = null;
    this.root.remove();
  }
}
