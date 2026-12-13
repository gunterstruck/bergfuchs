/**
 * The mug in 3D: a glazed ceramic or enamel mug with the print wrapped round it. On opening it rises
 * from the table turning, a bar of light sweeps across and lays the print on, a ring runs over the
 * table when it is done, and the coffee steams. Afterwards it turns slowly; dragging turns it by hand.
 * In full screen (setZoomable) it can come closer: two fingers, the wheel, + and −, a double tap; when
 * close, dragging up and down moves the view along the mug.
 *
 * The choreography (angles, timing) is in src/mug/mugMotion.ts; here only three.js. Lighting comes
 * from three's RoomEnvironment, generated on the device: no files are loaded.
 */
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, CircleGeometry,
  CylinderGeometry, DirectionalLight, DoubleSide, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  NeutralToneMapping, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Points, PointsMaterial, RingGeometry, Scene, Sprite, SpriteMaterial, SRGBColorSpace,
  TorusGeometry, TubeGeometry, Vector2, Vector3, WebGLRenderer, type Texture,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { MugFormatSpec } from '../mug/mugFormats';
import {
  bandAngles, clampPan, clampZoom, ENTRANCE, entranceAt, heroTurn, idleTurn, pinchZoom, zoomFocus, type EntranceFrame,
} from '../mug/mugMotion';

export interface MugSceneOptions {
  canvas: HTMLCanvasElement;
  /** The print (drawn by drawMugArt); drawn again in place when the design changes. */
  art: HTMLCanvasElement;
  spec: MugFormatSpec;
  reducedMotion: boolean;
  /** Starts resting on the table with the print already on (no entrance animation). */
  skipEntrance?: boolean;
  /** Starting turn around the mug (radians); defaults to heroTurn(spec). */
  initialTurn?: number;
  /** Told whenever the zoom changes (full screen: buttons, fingers, wheel, keys). */
  onZoom?: (zoom: number) => void;
  /** Told when the user turns the mug by hand (drag or arrow keys). */
  onInteract?: () => void;
}

/** A canvas with a soft round spot: steam, sparks and the shadow on the table. */
function spotTexture(inner: string, outer: string, size = 128): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(1, outer);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** The printing light: bright in the middle, fading to both sides and at the ends. */
function beamTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const across = ctx.createLinearGradient(0, 0, 64, 0);
  across.addColorStop(0, 'rgba(255, 196, 120, 0)');
  across.addColorStop(0.42, 'rgba(255, 214, 160, 0.55)');
  across.addColorStop(0.5, 'rgba(255, 252, 240, 1)');
  across.addColorStop(0.58, 'rgba(255, 214, 160, 0.55)');
  across.addColorStop(1, 'rgba(255, 196, 120, 0)');
  ctx.fillStyle = across;
  ctx.fillRect(0, 0, 64, 256);
  ctx.globalCompositeOperation = 'destination-in';
  const along = ctx.createLinearGradient(0, 0, 0, 256);
  along.addColorStop(0, 'rgba(0, 0, 0, 0)');
  along.addColorStop(0.15, 'rgba(0, 0, 0, 1)');
  along.addColorStop(0.85, 'rgba(0, 0, 0, 1)');
  along.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = along;
  ctx.fillRect(0, 0, 64, 256);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

interface Shape {
  radius: number;
  height: number;
  wall: number;
  enamel: boolean;
  /** Print band: height and centre (cm). */
  bandHeight: number;
  bandCentre: number;
  /** Surface of the coffee (cm above the table). */
  coffee: number;
}

function shapeOf(spec: MugFormatSpec): Shape {
  const radius = spec.mug.diameter / 20;
  const height = spec.mug.height / 10;
  const enamel = spec.mug.kind === 'emaille';
  const bandHeight = Math.min(spec.printMm.height / 10, height - (enamel ? 0.5 : 0.9));
  return {
    radius, height, enamel, bandHeight,
    wall: enamel ? 0.1 : 0.32,
    bandCentre: enamel ? height / 2 : height / 2 + 0.06,
    coffee: height - (enamel ? 1.4 : 1.3),
  };
}

/** Outline of the body, turned round the axis: inside floor, inner wall, round lip, outer wall, foot. */
function bodyProfile(s: Shape): Vector2[] {
  const { radius: r, height: h, wall: t } = s;
  const inner = r - t;
  const floor = s.enamel ? 0.16 : 0.55;
  const lip = t / 2;
  const points = [new Vector2(0, floor), new Vector2(inner - 0.4, floor), new Vector2(inner - 0.08, floor + 0.1), new Vector2(inner, floor + 0.45)];
  points.push(new Vector2(inner, h - lip));
  for (let i = 1; i < 8; i++) {
    const a = Math.PI - (i / 8) * Math.PI;
    points.push(new Vector2(r - lip + lip * Math.cos(a), h - lip + lip * Math.sin(a)));
  }
  points.push(new Vector2(r, h - lip), new Vector2(r, s.enamel ? 0.12 : 0.42));
  if (s.enamel) points.push(new Vector2(r - 0.05, 0.02), new Vector2(r - 0.2, 0));
  else points.push(new Vector2(r - 0.05, 0.18), new Vector2(r - 0.2, 0.03), new Vector2(r - 0.42, 0), new Vector2(r - 0.58, 0.07));
  points.push(new Vector2(0, s.enamel ? 0.02 : 0.07));
  return points;
}

function handleCurve(s: Shape): CatmullRomCurve3 {
  const { radius: r, height: h } = s;
  const points = s.enamel
    ? [[r - 0.1, 0.8], [r + 1.25, 0.8], [r + 2.05, 0.66], [r + 2.1, 0.47], [r + 1.4, 0.31], [r - 0.1, 0.3]]
    : [[r - 0.2, 0.79], [r + 1.35, 0.83], [r + 2.5, 0.66], [r + 2.55, 0.42], [r + 1.5, 0.22], [r - 0.2, 0.25]];
  return new CatmullRomCurve3(points.map(([x, y]) => new Vector3(x, y * h, 0)));
}

export class MugScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(26, 1, 1, 400);
  private readonly mug = new Group();
  private readonly pmrem: PMREMGenerator;
  private readonly environment: Texture;
  private readonly disposables: { dispose(): void }[] = [];
  private shapeParts: { dispose(): void }[] = [];
  private texture: CanvasTexture;
  private readonly uniforms = { uReveal: { value: 100 }, uFlash: { value: 0 }, uGlow: { value: new Vector3(1.0, 0.78, 0.45) } };
  private readonly beam: Mesh;
  private readonly ring: Mesh;
  private readonly shadow: Mesh;
  private readonly steam: Sprite[] = [];
  private readonly sparks: Points;
  private readonly sparkState: { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number }[] = [];
  private shape: Shape;
  private spec: MugFormatSpec;
  private hero: number;
  private heroShown: number;
  private userTurn = 0;
  private velocity = 0;
  private dragging = false;
  private lastX = 0;
  private lastMove = 0;
  private lastInteraction = -Infinity;
  private idleSeconds = 0;
  private zoomable = false;
  private zoom = 1;
  private zoomShown = 1;
  private pan = 0;
  private panShown = 0;
  private lastY = 0;
  /** Fingers (or the mouse) on the canvas, for two-finger zoom. */
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinch: { distance: number; zoom: number } | null = null;
  private entranceStart = 0;
  private entranceSkipped = false;
  private lastFrame = 0;
  private frame = 0;
  /** A fixed moment of the entrance (seconds), for still pictures in checks; null: the real clock. */
  private frozen: number | null = null;
  private active = true;
  private disposed = false;
  private readonly resizeObserver: ResizeObserver;
  private readonly listeners: [EventTarget, string, EventListener][] = [];

  constructor(private readonly options: MugSceneOptions) {
    const { canvas } = options;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.pmrem = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environment = this.pmrem.fromScene(room, 0.035).texture;
    room.dispose();
    this.scene.environment = this.environment;
    const key = new DirectionalLight(0xffffff, 1.4);
    key.position.set(-14, 22, 18);
    this.scene.add(key);
    const rim = new DirectionalLight(0xfff1dc, 0.7);
    rim.position.set(18, 10, -12);
    this.scene.add(rim);

    this.spec = options.spec;
    this.shape = shapeOf(this.spec);
    this.hero = this.heroShown = options.initialTurn ?? heroTurn(this.spec);
    this.texture = this.makeTexture(options.art);

    // The table: a soft shadow and the ring that runs out when the print is done.
    const shadowTexture = spotTexture('rgba(18, 32, 28, 0.55)', 'rgba(18, 32, 28, 0)');
    const shadowMaterial = new MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false });
    this.shadow = new Mesh(new PlaneGeometry(1, 1), shadowMaterial);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.set(0.5, 0.005, 0);
    this.scene.add(this.shadow);
    const ringMaterial = new MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
    this.ring = new Mesh(new RingGeometry(0.94, 1, 96), ringMaterial);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.01;
    this.scene.add(this.ring);

    // The printing light in front of the mug, and its sparks.
    const beamMap = beamTexture();
    const beamMaterial = new MeshBasicMaterial({ map: beamMap, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0 });
    this.beam = new Mesh(new PlaneGeometry(1, 1), beamMaterial);
    this.scene.add(this.beam);
    const sparkTexture = spotTexture('rgba(255, 244, 220, 1)', 'rgba(255, 200, 120, 0)', 64);
    const sparkGeometry = new BufferGeometry();
    sparkGeometry.setAttribute('position', new BufferAttribute(new Float32Array(90 * 3), 3));
    const sparkMaterial = new PointsMaterial({ map: sparkTexture, size: 0.22, transparent: true, depthWrite: false, blending: AdditiveBlending, color: 0xffe2b0 });
    this.sparks = new Points(sparkGeometry, sparkMaterial);
    this.sparks.frustumCulled = false;
    this.scene.add(this.sparks);
    for (let i = 0; i < 90; i++) this.sparkState.push({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, life: 0 });

    // Steam over the coffee.
    const steamTexture = spotTexture('rgba(255, 255, 255, 0.85)', 'rgba(255, 255, 255, 0)');
    for (let i = 0; i < 5; i++) {
      const sprite = new Sprite(new SpriteMaterial({ map: steamTexture, transparent: true, depthWrite: false, opacity: 0 }));
      this.steam.push(sprite);
      this.scene.add(sprite);
      this.disposables.push(sprite.material);
    }
    this.disposables.push(shadowTexture, shadowMaterial, this.shadow.geometry, ringMaterial, this.ring.geometry, beamMap, beamMaterial, this.beam.geometry,
      sparkTexture, sparkGeometry, sparkMaterial, steamTexture);

    this.scene.add(this.mug);
    this.buildMug();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.listen(canvas, 'pointerdown', (event) => this.pointerDown(event as PointerEvent));
    this.listen(canvas, 'pointermove', (event) => this.pointerMove(event as PointerEvent));
    this.listen(canvas, 'pointerup', (event) => this.pointerUp(event as PointerEvent));
    this.listen(canvas, 'pointercancel', (event) => this.pointerUp(event as PointerEvent));
    this.listen(canvas, 'keydown', (event) => this.key(event as KeyboardEvent));
    this.listen(canvas, 'wheel', (event) => this.wheel(event as WheelEvent), { passive: false });
    this.listen(canvas, 'dblclick', () => {
      if (this.zoomable) this.setZoom(this.zoom > 1.2 ? 1 : 2.2);
    });
    this.listen(canvas, 'webglcontextlost', (event) => {
      event.preventDefault();
      this.setActive(false);
    });
    this.resize();
    // Shaders compiled now, so that the first frame does not stall in the middle of the entrance.
    this.renderer.compile(this.scene, this.camera);
    if (options.skipEntrance) {
      this.entranceSkipped = true;
      // Draw the first resting frame right away so fading the canvas in never flashes blank.
      this.apply(entranceAt(ENTRANCE.settle + 2, false), 0, performance.now() / 1000);
      this.renderer.render(this.scene, this.camera);
      this.kick();
    } else {
      this.replay();
    }
  }

  private listen(target: EventTarget, type: string, listener: EventListener, options?: AddEventListenerOptions): void {
    target.addEventListener(type, listener, options);
    this.listeners.push([target, type, listener]);
  }

  /** Full screen: the mug may come closer. Off again: back to the whole mug. */
  setZoomable(on: boolean): void {
    this.zoomable = on;
    this.pointers.clear();
    this.pinch = null;
    if (!on) this.setZoom(1);
    this.kick();
  }

  /** How close the mug is (1: all of it). */
  get zoomLevel(): number {
    return this.zoom;
  }

  /** Comes closer or goes back (clamped to ZOOM_RANGE); only in full screen, otherwise back to 1. */
  setZoom(zoom: number): void {
    const next = this.zoomable ? clampZoom(zoom) : 1;
    if (next !== this.zoom) {
      this.absorbIdle();
      this.zoom = next;
      this.pan = clampPan(this.pan, next, this.shape.height);
      this.lastInteraction = performance.now();
      this.options.onZoom?.(next);
    }
    this.kick();
  }

  private textureSize: [number, number] = [0, 0];

  private makeTexture(art: HTMLCanvasElement): CanvasTexture {
    this.textureSize = [art.width, art.height];
    const texture = new CanvasTexture(art);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    return texture;
  }

  private buildMug(): void {
    for (const part of this.shapeParts) part.dispose();
    this.shapeParts = [];
    this.mug.clear();
    const s = this.shape;
    const glaze = new MeshPhysicalMaterial({
      color: s.enamel ? 0xfbfbf8 : 0xf8f7f3, roughness: s.enamel ? 0.26 : 0.2, clearcoat: 1, clearcoatRoughness: s.enamel ? 0.12 : 0.06,
      side: DoubleSide,
    });
    const body = new Mesh(new LatheGeometry(bodyProfile(s), 120), glaze);
    this.mug.add(body);

    const handle = new Mesh(new TubeGeometry(handleCurve(s), 72, s.enamel ? 0.2 : 0.42, 18, false), glaze);
    handle.scale.z = s.enamel ? 2.3 : 0.74;
    this.mug.add(handle);

    // The print: a thin band just outside the glaze, laid on from left to right by uReveal.
    const band = bandAngles(this.spec);
    const bandMaterial = new MeshPhysicalMaterial({ map: this.texture, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 });
    bandMaterial.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMugWorld;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvMugWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMugWorld;\nuniform float uReveal;\nuniform float uFlash;\nuniform vec3 uGlow;')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vMugWorld.x > uReveal) discard;')
        .replace('#include <opaque_fragment>', '#include <opaque_fragment>\nfloat mugEdge = 1.0 - smoothstep(0.0, 0.9, uReveal - vMugWorld.x);\ngl_FragColor.rgb += uGlow * mugEdge * 0.8 + vec3(uFlash * 0.12);');
    };
    const bandMesh = new Mesh(new CylinderGeometry(s.radius + 0.012, s.radius + 0.012, s.bandHeight, 160, 1, true, band.start, band.length), bandMaterial);
    bandMesh.position.y = s.bandCentre;
    this.mug.add(bandMesh);

    // Coffee: dark, with only a faint sheen (a bright room reflected at this low angle looks grey).
    const coffee = new MeshPhysicalMaterial({ color: 0x1f1007, roughness: 0.32, specularIntensity: 0.25, envMapIntensity: 0.12 });
    const surface = new Mesh(new CircleGeometry(s.radius - s.wall - 0.01, 64), coffee);
    surface.rotation.x = -Math.PI / 2;
    surface.position.y = s.coffee;
    this.mug.add(surface);
    this.shapeParts.push(glaze, body.geometry, handle.geometry, bandMaterial, bandMesh.geometry, coffee, surface.geometry);

    if (s.enamel) {
      // The dark rolled rims of an enamel mug.
      const rimGlaze = new MeshPhysicalMaterial({ color: 0x1f2b35, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 });
      const top = new Mesh(new TorusGeometry(s.radius - 0.04, 0.12, 14, 120), rimGlaze);
      top.rotation.x = Math.PI / 2;
      top.position.y = s.height - 0.05;
      const bottom = new Mesh(new TorusGeometry(s.radius - 0.05, 0.08, 12, 120), rimGlaze);
      bottom.rotation.x = Math.PI / 2;
      bottom.position.y = 0.08;
      this.mug.add(top, bottom);
      this.shapeParts.push(rimGlaze, top.geometry, bottom.geometry);
    }
    this.fitCamera();
  }

  /** The print was drawn again: on the mug at the next frame (a new texture if its size changed). */
  setArt(art: HTMLCanvasElement): void {
    if (this.texture.image !== art || art.width !== this.textureSize[0] || art.height !== this.textureSize[1]) {
      this.texture.dispose();
      this.texture = this.makeTexture(art);
      this.buildMug();
    } else this.texture.needsUpdate = true;
    this.kick();
  }

  /** Another mug: built anew, and the print is laid on once more. */
  setFormat(spec: MugFormatSpec, art: HTMLCanvasElement): void {
    this.spec = spec;
    this.shape = shapeOf(spec);
    this.texture.dispose();
    this.texture = this.makeTexture(art);
    this.buildMug();
    this.hero = this.heroShown = heroTurn(spec);
    this.userTurn = 0;
    this.replay();
  }

  /**
   * Turns a side to the viewer, the short way from where the mug is now: by default the photo or stamp
   * side (a new photo), or the turn given (routeTurn for a new map under the route).
   */
  present(turn: number = heroTurn(this.spec)): void {
    const now = this.heroShown + this.userTurn + idleTurn(this.idleSeconds, this.allRound());
    const target = turn;
    const delta = Math.atan2(Math.sin(target - now), Math.cos(target - now));
    this.heroShown = now;
    this.hero = now + delta;
    this.userTurn = 0;
    this.velocity = 0;
    this.idleSeconds = 0;
    this.lastInteraction = performance.now();
    this.kick();
  }

  /** Holds the entrance at `seconds` (null: runs again). Only for still pictures when checking the look. */
  freezeAt(seconds: number | null): void {
    this.frozen = seconds;
    for (const spark of this.sparkState) spark.life = 0;
    this.kick();
  }

  /** The entrance again from the start. */
  replay(): void {
    // The clock starts with the first frame drawn (see loop).
    this.entranceSkipped = false;
    this.entranceStart = -1;
    this.setZoom(1);
    this.pan = 0;
    this.idleSeconds = 0;
    this.userTurn = 0;
    this.velocity = 0;
    this.lastInteraction = -Infinity;
    for (const spark of this.sparkState) spark.life = 0;
    this.kick();
  }

  /** Off while the mug is not shown (the sheet view, a closed studio): no frames are drawn. */
  setActive(on: boolean): void {
    this.active = on;
    if (on) this.kick();
    else if (this.frame) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
  }

  private kick(): void {
    if (!this.active || this.disposed || this.frame) return;
    this.lastFrame = performance.now();
    this.frame = requestAnimationFrame((now) => this.loop(now));
  }

  private allRound(): boolean {
    return bandAngles(this.spec).length > Math.PI;
  }

  private loop(now: number): void {
    this.frame = 0;
    if (!this.active || this.disposed) return;
    const dt = Math.min(0.05, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    if (this.entranceStart < 0) this.entranceStart = now;
    const t = this.frozen ?? (now - this.entranceStart) / 1000;
    const entrance = this.entranceSkipped ? entranceAt(ENTRANCE.settle + 2, false) : entranceAt(t, this.options.reducedMotion);
    this.heroShown += (this.hero - this.heroShown) * Math.min(1, dt * 4);

    if (!this.dragging && Math.abs(this.velocity) > 0.001) {
      this.userTurn += this.velocity * dt;
      this.velocity *= Math.exp(-dt * 3.2);
    }
    // Close up, the mug holds still: it is being looked at.
    const resting = entrance.done && !this.dragging && !this.pinch && this.zoom < 1.05 && Math.abs(this.velocity) < 0.02 && now - this.lastInteraction > 3500;
    if (resting && !this.options.reducedMotion) this.idleSeconds += dt;
    this.apply(entrance, dt, now / 1000);
    this.renderer.render(this.scene, this.camera);
    this.frame = requestAnimationFrame((next) => this.loop(next));
  }

  private apply(e: EntranceFrame, dt: number, clock: number): void {
    const s = this.shape;
    this.mug.position.y = e.lift;
    this.mug.scale.setScalar(e.scale);
    this.mug.rotation.y = this.heroShown + e.spin + this.userTurn + idleTurn(this.idleSeconds, this.allRound());

    const reach = (s.radius + 0.6) * e.scale;
    const x = -reach + 2 * reach * e.wipe;
    this.uniforms.uReveal.value = e.done || e.wipe >= 1 ? 100 : e.wipe <= 0 ? -100 : x;
    this.uniforms.uFlash.value = e.flash;

    const beamMaterial = this.beam.material as MeshBasicMaterial;
    beamMaterial.opacity = e.beam;
    this.beam.visible = e.beam > 0.01;
    this.beam.position.set(x, s.bandCentre * e.scale + e.lift, (s.radius + 0.5) * e.scale);
    this.beam.scale.set(1.1, s.bandHeight * 1.28 * e.scale, 1);

    // Sparks fly off where the light touches the mug.
    const position = this.sparks.geometry.getAttribute('position') as BufferAttribute;
    const r = s.radius * e.scale;
    for (const [i, spark] of this.sparkState.entries()) {
      if (spark.life <= 0 && e.beam > 0.5 && Math.abs(x) < r && Math.random() < dt * 22) {
        const z = Math.sqrt(Math.max(0, r * r - x * x));
        spark.x = x;
        spark.z = z;
        spark.y = e.lift + (s.bandCentre + (Math.random() - 0.5) * s.bandHeight) * e.scale;
        spark.vx = (Math.random() - 0.3) * 2.2;
        spark.vy = (Math.random() - 0.2) * 2.4;
        spark.vz = 1.5 + Math.random() * 2.5;
        spark.life = 0.45 + Math.random() * 0.4;
      }
      if (spark.life > 0) {
        spark.life -= dt;
        spark.x += spark.vx * dt;
        spark.y += spark.vy * dt;
        spark.z += spark.vz * dt;
        spark.vy -= 3 * dt;
      }
      position.setXYZ(i, spark.x, spark.life > 0 ? spark.y : -99, spark.z);
    }
    position.needsUpdate = true;

    const ringMaterial = this.ring.material as MeshBasicMaterial;
    ringMaterial.opacity = e.ringAlpha;
    this.ring.visible = e.ringAlpha > 0.005;
    this.ring.scale.setScalar(s.radius * (1.05 + e.ring * 1.9));

    const shadowMaterial = this.shadow.material as MeshBasicMaterial;
    shadowMaterial.opacity = e.shadow * Math.max(0, 1 + e.lift / 3.2);
    this.shadow.scale.setScalar(s.radius * 3.3 * e.scale);

    // Steam: five puffs rising and fading in turn, swaying a little.
    this.steam.forEach((sprite, i) => {
      const phase = (clock * 0.32 + i / this.steam.length) % 1;
      const material = sprite.material as SpriteMaterial;
      const fade = Math.sin(Math.PI * phase);
      material.opacity = e.steam * fade * 0.2;
      sprite.visible = material.opacity > 0.005;
      sprite.position.set(Math.sin(clock * 0.9 + i * 1.7) * 0.5 * phase, e.lift + (s.height + 0.2 + phase * 4.2) * e.scale, 0.2 * Math.cos(i));
      sprite.scale.setScalar((1.4 + phase * 2.6) * e.scale);
    });
    // Closer and moved along the mug, eased; the camera keeps its angle and distance and narrows its view.
    const ease = Math.min(1, dt * 10);
    this.zoomShown += (this.zoom - this.zoomShown) * ease;
    this.panShown += (this.pan - this.panShown) * ease;
    if (Math.abs(this.zoom - this.zoomShown) < 0.001) this.zoomShown = this.zoom;
    const focus = zoomFocus(this.zoomShown, this.frameTarget, s.bandCentre, this.panShown);
    this.cameraTarget.set(focus.x, focus.y, this.frameTarget.z);
    this.camera.position.copy(this.cameraBase).sub(this.frameTarget).multiplyScalar(e.dolly).add(this.cameraTarget);
    this.camera.lookAt(this.cameraTarget);
    if (this.camera.zoom !== this.zoomShown) {
      this.camera.zoom = this.zoomShown;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Where the camera looks with the whole mug in view (fitCamera), and where it looks now. */
  private readonly frameTarget = new Vector3();
  private readonly cameraTarget = new Vector3();
  private readonly cameraBase = new Vector3();

  /** Distance so that mug, handle and steam fit the canvas in either orientation. */
  private fitCamera(): void {
    const s = this.shape;
    const canvas = this.options.canvas;
    const aspect = Math.max(0.3, (canvas.clientWidth || 1) / (canvas.clientHeight || 1));
    this.camera.aspect = aspect;
    const half = Math.tan((this.camera.fov * Math.PI) / 360);
    // A little more room below the mug than above: the hint and „Nochmal“ lie over the bottom of the canvas.
    const halfHeight = s.height * 0.78;
    const halfWidth = (s.radius + 2.6) * 1.08;
    const distance = Math.max(halfHeight / half, halfWidth / (half * aspect)) * 1.12;
    this.frameTarget.set(0.55, s.height * 0.4, 0);
    const elevation = 0.34;
    this.cameraBase.set(this.frameTarget.x, this.frameTarget.y + Math.sin(elevation) * distance, Math.cos(elevation) * distance);
    this.cameraTarget.copy(this.frameTarget);
    this.camera.updateProjectionMatrix();
  }

  private resize(): void {
    const canvas = this.options.canvas;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.fitCamera();
    this.kick();
  }

  private pointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    try {
      this.options.canvas.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the browser no longer knows: dragging works without capture too.
    }
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.absorbIdle();
    this.lastInteraction = performance.now();
    if (this.zoomable && this.pointers.size === 2) {
      // Two fingers: they zoom, the turning stops.
      this.pinch = { distance: this.fingerDistance(), zoom: this.zoom };
      this.dragging = false;
      this.velocity = 0;
      return;
    }
    if (this.pointers.size > 1) return;
    this.dragging = true;
    this.velocity = 0;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.lastMove = performance.now();
  }

  private fingerDistance(): number {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private pointerMove(event: PointerEvent): void {
    const pointer = this.pointers.get(event.pointerId);
    if (pointer) {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    }
    const now = performance.now();
    if (this.pinch) {
      this.setZoom(pinchZoom(this.pinch.zoom, this.pinch.distance, this.fingerDistance()));
      this.lastInteraction = now;
      return;
    }
    if (!this.dragging) return;
    // Closer, the turn per pixel is smaller: the print moves under the finger at about its speed.
    const turn = ((event.clientX - this.lastX) * 0.011) / this.zoom;
    this.userTurn += turn;
    if (Math.abs(turn) > 0.002) this.options.onInteract?.();
    const dt = Math.max(0.008, (now - this.lastMove) / 1000);
    this.velocity = this.velocity * 0.4 + (turn / dt) * 0.6;
    if (this.zoomable && this.zoom > 1.01) this.movePan(event.clientY - this.lastY);
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.lastMove = now;
    this.lastInteraction = now;
  }

  /** Moves the view along the mug by `pixels` of a drag (down: the upper part comes into view). */
  private movePan(pixels: number): void {
    const height = this.options.canvas.clientHeight || 1;
    const distance = this.cameraBase.distanceTo(this.frameTarget);
    const visible = (2 * distance * Math.tan((this.camera.fov * Math.PI) / 360)) / this.zoom;
    this.pan = clampPan(this.pan + (pixels * visible) / height, this.zoom, this.shape.height);
  }

  private pointerUp(event: PointerEvent): void {
    this.pointers.delete(event.pointerId);
    if (this.pinch) {
      // The last finger of a pinch does not start turning the mug.
      if (this.pointers.size < 2) this.pinch = null;
      this.lastInteraction = performance.now();
      return;
    }
    if (!this.dragging) return;
    this.dragging = false;
    if (performance.now() - this.lastMove > 80) this.velocity = 0;
    this.lastInteraction = performance.now();
  }

  private wheel(event: WheelEvent): void {
    if (!this.zoomable) return;
    event.preventDefault();
    // A notch of a mouse wheel (about 100) comes about a sixth closer; touchpads send smaller steps.
    const delta = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY;
    this.setZoom(this.zoom * Math.exp(-delta * 0.0018));
  }

  private key(event: KeyboardEvent): void {
    if (this.zoomable && (event.key === '+' || event.key === '=' || event.key === '-')) {
      event.preventDefault();
      this.setZoom(this.zoom * (event.key === '-' ? 1 / 1.25 : 1.25));
      return;
    }
    if (this.zoomable && this.zoom > 1.01 && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      this.movePan(event.key === 'ArrowUp' ? 40 : -40);
      this.lastInteraction = performance.now();
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    this.absorbIdle();
    this.velocity = (event.key === 'ArrowLeft' ? -1 : 1) * 2.2;
    this.lastInteraction = performance.now();
    this.options.onInteract?.();
  }

  /** The slow turn so far becomes part of the hand turn, so that taking hold does not jump. */
  private absorbIdle(): void {
    this.userTurn += idleTurn(this.idleSeconds, this.allRound());
    this.idleSeconds = 0;
  }

  dispose(): void {
    this.disposed = true;
    this.setActive(false);
    this.resizeObserver.disconnect();
    for (const [target, type, listener] of this.listeners) target.removeEventListener(type, listener);
    for (const part of [...this.shapeParts, ...this.disposables]) part.dispose();
    this.texture.dispose();
    this.environment.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/** Seconds until the print is on the mug (for a status line). */
export const MUG_ENTRANCE_SECONDS = ENTRANCE.wipeTo;
