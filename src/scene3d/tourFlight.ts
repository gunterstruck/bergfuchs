/**
 * The 3D landscape (first stage of the tour flight): the height model as a landscape you can turn
 * and zoom, with an arrival flight and a slow round flight. Loaded only when opened (three.js
 * stays out of the main bundle); everything is computed and drawn on the device.
 */
import './tourFlight.css';
import { BufferAttribute, BufferGeometry, Mesh, PerspectiveCamera, Scene, Sphere, Vector3, WebGLRenderer, type Material } from 'three';
import { toLocal, type GeoPoint } from '../flight/localFrame';
import { blend, pan, rotate, safeCameraPosition, zoom, type OrbitState } from '../flight/orbit';
import { groundHeight, type GridLayout } from '../flight/terrainMesh';
import { HorizonClient } from '../terrain/horizonClient';
import type { HeightGrid } from '../terrain/terrainGrid';
import { skyDome, terrainMaterial } from './landscape';

/** The one terrain pack (public/data/regions.json). */
const TERRAIN_URL = '/data/terrain/de/';
const FAR = 150_000;
const ARRIVAL_MS = 4_500;
const ROUND_DEGREES_PER_SECOND = 7;

export interface FlightPlace {
  name: string;
  /** Centre of the landscape grid and the size of its fine part. */
  center: GeoPoint;
  layout: GridLayout;
  /** The view after the arrival: the point looked at, heading, tilt, distance. */
  view: { target: GeoPoint; heading: number; pitch: number; distance: number };
}

/** Garmisch-Partenkirchen with the Zugspitze, the Alpspitze and the Wank in the fine part. */
export const GARMISCH: FlightPlace = {
  name: 'Garmisch-Partenkirchen',
  center: { lat: 47.485, lon: 11.05 },
  layout: { halfEast: 6_500, halfNorth: 7_000, spacing: 30, outer: 45_000, growth: 0.025 },
  // From above the Loisach valley north of Garmisch towards the Wetterstein with the Zugspitze.
  view: { target: { lat: 47.47, lon: 11.03 }, heading: 200, pitch: 17, distance: 9_000 },
};

const MARKUP = `
  <canvas class="flight-canvas" aria-label="3D-Landschaft. Ziehen dreht, zwei Finger oder Mausrad zoomen, Pfeiltasten drehen, Plus und Minus zoomen." tabindex="0"></canvas>
  <header class="flight-head">
    <button type="button" class="flight-back" aria-label="Zurück zur Startseite">←</button>
    <div class="flight-title"><p>3D-Landschaft · Vorschau</p><h1></h1></div>
  </header>
  <p class="flight-status" role="status">Landschaft wird geladen …</p>
  <footer class="flight-foot">
    <div class="flight-bar">
      <button type="button" class="flight-round" aria-pressed="false">▶ Rundflug</button>
      <button type="button" class="flight-home">⤢ Startansicht</button>
      <button type="button" class="flight-stats-toggle" aria-pressed="false">Messwerte</button>
    </div>
    <p class="flight-note">Ziehen dreht, zwei Finger zoomen und verschieben. Nur Höhenmodell (etwa 26 m Raster), ohne Bäume, Häuser und Wege. Höhen: <a href="https://mapterhorn.com/attribution" target="_blank" rel="noreferrer">© Mapterhorn</a> u. a.</p>
  </footer>
  <pre class="flight-stats" hidden></pre>
`;

export interface TourFlightHandle {
  close(): void;
}

export function openTourFlight(options: { onClose: () => void; place?: FlightPlace }): TourFlightHandle {
  return new TourFlightView(options.place ?? GARMISCH, options.onClose);
}

class TourFlightView implements TourFlightHandle {
  private readonly root = document.createElement('section');
  private readonly canvas: HTMLCanvasElement;
  private readonly status: HTMLElement;
  private readonly statsBox: HTMLElement;
  private readonly roundButton: HTMLButtonElement;
  private readonly statsButton: HTMLButtonElement;
  private readonly client = new HorizonClient();
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(50, 1, 10, FAR);
  private readonly resize = new ResizeObserver(() => this.fit());
  private renderer: WebGLRenderer | null = null;
  private sky: Mesh | null = null;
  private grid: HeightGrid | null = null;
  private state: OrbitState | null = null;
  private home: OrbitState | null = null;
  private flight: { from: OrbitState; to: OrbitState; start: number; duration: number } | null = null;
  private round = false;
  private frame = 0;
  private last = 0;
  private closed = false;
  private readonly pointers = new Map<number, { x: number; y: number; button: number; shift: boolean }>();
  private pinch: { distance: number; x: number; y: number } | null = null;
  private readonly frameTimes: number[] = [];
  private info = { vertices: 0, triangles: 0, tiles: 0, load: 0, build: 0 };

  constructor(private readonly place: FlightPlace, private readonly onClose: () => void) {
    this.root.className = 'flight';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', `3D-Landschaft ${place.name}`);
    this.root.innerHTML = MARKUP;
    this.root.querySelector('h1')!.textContent = place.name;
    this.canvas = this.root.querySelector('.flight-canvas')!;
    this.status = this.root.querySelector('.flight-status')!;
    this.statsBox = this.root.querySelector('.flight-stats')!;
    this.roundButton = this.root.querySelector('.flight-round')!;
    this.statsButton = this.root.querySelector('.flight-stats-toggle')!;
    document.body.append(this.root);
    this.root.querySelector('.flight-back')!.addEventListener('click', () => this.onClose());
    this.root.querySelector('.flight-home')!.addEventListener('click', () => this.flyHome());
    this.roundButton.addEventListener('click', () => this.setRound(!this.round));
    this.statsButton.addEventListener('click', () => this.toggleStats());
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
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.showStatus('Die 3D-Grafik wurde vom System beendet, etwa weil der Speicher knapp war. Zurück und neu öffnen lädt sie wieder.');
    });
    this.resize.observe(this.root);
    this.fit();
    void this.load();
  }

  private async load(): Promise<void> {
    const t0 = performance.now();
    try {
      const { grid, mesh, tiles, timings } = await this.client.landscape(TERRAIN_URL, this.place.center, this.place.layout);
      if (this.closed) return;
      this.grid = grid;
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
      this.info = { vertices: mesh.positions.length / 3, triangles: mesh.indices.length / 3, tiles, load: timings.load, build: timings.build + (performance.now() - t0 - timings.load - timings.build) };
      this.home = this.orbitFor(this.place.view);
      const overview = { ...this.home, heading: this.home.heading - 40, pitch: 55, distance: 42_000 };
      this.state = overview;
      this.flight = { from: overview, to: this.home, start: performance.now(), duration: ARRIVAL_MS };
      this.status.hidden = true;
      this.requestRender();
    } catch (error) {
      if (!this.closed) this.showStatus(`Die Landschaft ließ sich nicht laden: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private orbitFor(view: FlightPlace['view']): OrbitState {
    const local = toLocal(this.place.center, view.target.lat, view.target.lon);
    const x = local.east;
    const z = -local.north;
    return { target: { x, y: this.ground(x, z), z }, heading: view.heading, pitch: view.pitch, distance: view.distance };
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
    this.requestRender();
  }

  private requestRender(): void {
    if (!this.frame && !this.closed && this.renderer) this.frame = requestAnimationFrame((now) => this.tick(now));
  }

  private tick(now: number): void {
    this.frame = 0;
    if (!this.state || !this.renderer) return;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1_000) : 0;
    this.last = now;
    let moving = false;
    if (this.flight) {
      const t = Math.min(1, (now - this.flight.start) / this.flight.duration);
      this.state = blend(this.flight.from, this.flight.to, t);
      if (t >= 1) this.flight = null;
      moving = true;
    } else if (this.round) {
      this.state = rotate(this.state, ROUND_DEGREES_PER_SECOND * dt, 0);
      moving = true;
    }
    this.draw();
    this.frameTimes.push(now);
    while (this.frameTimes.length && this.frameTimes[0] < now - 1_000) this.frameTimes.shift();
    if (!this.statsBox.hidden) this.showStats();
    if (moving) this.requestRender();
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
    renderer.render(this.scene, camera);
  }

  private showStats(): void {
    const renderer = this.renderer;
    const fps = this.frameTimes.length > 1 ? Math.round(((this.frameTimes.length - 1) * 1_000) / (this.frameTimes.at(-1)! - this.frameTimes[0])) : 0;
    const number = (value: number) => Math.round(value).toLocaleString('de-DE');
    const size = renderer ? `${this.canvas.width} × ${this.canvas.height} px` : '–';
    const gpu = renderer?.getContext().getParameter(renderer.getContext().VERSION) ?? '';
    this.statsBox.textContent = [
      `${fps ? `${fps} Bilder/s` : 'Bilder/s: erst bei Bewegung'} · ${size}`,
      `${number(this.info.vertices)} Punkte · ${number(this.info.triangles)} Dreiecke (gezeichnet ${number(renderer?.info.render.triangles ?? 0)})`,
      `Laden ${(this.info.load / 1_000).toFixed(1)} s (${this.info.tiles} Kacheln) · Netz ${(this.info.build / 1_000).toFixed(1)} s`,
      String(gpu),
    ].join('\n');
  }

  private toggleStats(): void {
    this.statsBox.hidden = !this.statsBox.hidden;
    this.statsButton.setAttribute('aria-pressed', String(!this.statsBox.hidden));
    if (!this.statsBox.hidden) this.showStats();
  }

  private setRound(on: boolean): void {
    this.round = on;
    this.roundButton.textContent = on ? '⏸ Anhalten' : '▶ Rundflug';
    this.roundButton.setAttribute('aria-pressed', String(on));
    if (on) this.requestRender();
  }

  private flyHome(): void {
    if (!this.state || !this.home) return;
    this.flight = { from: this.state, to: this.home, start: performance.now(), duration: 1_800 };
    this.requestRender();
  }

  /** Any touch, drag or key takes over from the arrival flight and the round flight. */
  private takeOver(): void {
    this.flight = null;
    if (this.round) this.setRound(false);
  }

  private change(next: OrbitState | null): void {
    if (!next) return;
    this.state = next;
    this.requestRender();
  }

  /** Metres on the ground per screen pixel at the target, for moving with two fingers. */
  private metresPerPixel(): number {
    const state = this.state!;
    return (2 * state.distance * Math.tan((this.camera.fov * Math.PI) / 360)) / Math.max(1, this.canvas.clientHeight);
  }

  private listen(): void {
    const canvas = this.canvas;
    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, button: event.button, shift: event.shiftKey });
      this.pinch = null;
      this.takeOver();
    });
    canvas.addEventListener('pointermove', (event) => {
      const before = this.pointers.get(event.pointerId);
      if (!before || !this.state) return;
      const now = { ...before, x: event.clientX, y: event.clientY };
      this.pointers.set(event.pointerId, now);
      if (this.pointers.size === 1) {
        const dx = now.x - before.x;
        const dy = now.y - before.y;
        if (before.button === 2 || before.shift) {
          const mpp = this.metresPerPixel();
          this.change(pan(this.state, -dx * mpp, dy * mpp, this.ground, this.place.layout.outer * 0.6));
        } else this.change(rotate(this.state, dx * 0.3, dy * 0.2));
        return;
      }
      const [a, b] = [...this.pointers.values()];
      const pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (this.pinch) {
        const mpp = this.metresPerPixel();
        let next = zoom(this.state, this.pinch.distance / Math.max(1, pinch.distance));
        next = pan(next, -(pinch.x - this.pinch.x) * mpp, (pinch.y - this.pinch.y) * mpp, this.ground, this.place.layout.outer * 0.6);
        this.change(next);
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
      if (!this.state) return;
      this.takeOver();
      this.change(zoom(this.state, Math.exp(event.deltaY * 0.0015)));
    }, { passive: false });
    canvas.addEventListener('keydown', (event) => {
      if (!this.state) return;
      const step: Record<string, () => OrbitState> = {
        ArrowLeft: () => rotate(this.state!, -5, 0),
        ArrowRight: () => rotate(this.state!, 5, 0),
        ArrowUp: () => rotate(this.state!, 0, -3),
        ArrowDown: () => rotate(this.state!, 0, 3),
        '+': () => zoom(this.state!, 0.8),
        '-': () => zoom(this.state!, 1.25),
      };
      const action = step[event.key];
      if (!action) return;
      event.preventDefault();
      this.takeOver();
      this.change(action());
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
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
    this.scene.clear();
    this.sky = null;
    this.grid = null;
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.renderer = null;
    this.root.remove();
  }
}
