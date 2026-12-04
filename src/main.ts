import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { APP_MARKUP } from './app/markup';
import { demoSpot, type DemoSpot } from './app/demoSpots';
import { exportMeasurement } from './app/measurement';
import { isIos, isStandalone, unsupportedBrowser } from './app/platform';
import { startRearCamera, stopCamera } from './camera/camera';
import { normalizeDegrees, signedAngleDifference } from './geo/angles';
import { haversineDistance } from './geo/distance';
import { nearbyPlaces } from './places/filterPlaces';
import { loadReferencePlaces } from './places/loadPlaces';
import { initialBearing } from './geo/bearing';
import { OffsetFilter, type Offset } from './registration/offsetFilter';
import type { AlignResult } from './registration/aligner';
import { solveOffsetFromAnchors, type TimedAnchor } from './render/anchors';
import { labelPriority, LabelLayer, layoutLabels, type LabelCandidate } from './render/labels';
import { coverIntrinsics, focalFromLongSideFov, project, unproject, viewFov, type Intrinsics, type Pose } from './render/projection';
import { DEFAULT_OVERLAY_STYLE, drawDemoLandscape, drawRidgeOverlay, type LineMode } from './render/ridgeOverlay';
import { watchLocation, type LocationReading } from './sensors/location';
import { requestOrientationPermission, watchOrientation } from './sensors/orientation';
import { PoseSmoother } from './sensors/fusion';
import { declinationAt } from './sensors/wmm';
import { HorizonClient, type HorizonResult, type Inspection, type Located } from './terrain/horizonClient';
import { apparentElevation } from './terrain/geodesy';
import { skylineAt } from './terrain/horizonProfile';
import { loadRegions, regionFor, type RegionInfo } from './terrain/regions';
import { packTilesAround } from './terrain/tileSource';
import { poiTilesAround } from './peaks/loadPeaks';
import { cleanName, OwnTargetStore, ownTargetToPeak } from './peaks/ownTargets';
import { nameFromQuery, searchPois } from './search/fuzzy';
import type { OrientationReading, Peak, ReferencePlace } from './types';
import { compassPoint, describeSight, formatDistance, formatNumber, KIND_NAME, turnHint } from './ui/describe';
import { renderInfo, renderResults, setResultVisibility, type InfoView, type ResultView, type Sight } from './ui/sheets';
import { AlignmentStore, applyGesture, applyOffset, attachGestures, defaultAlignment, screenKey, type Alignment } from './ui/manualAlign';
import type { AlignmentRequest, AlignmentResponse } from './vision/alignment.worker';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('App root missing.');
app.innerHTML = APP_MARKUP;

const byId = <T extends HTMLElement>(id: string) => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element as T;
};

const params = new URLSearchParams(window.location.search);
const DEBUG = params.get('debug') === '1';

const landing = byId<HTMLElement>('landing');
const cameraScreen = byId<HTMLElement>('camera-screen');
const video = byId<HTMLVideoElement>('camera');
const demoCanvas = byId<HTMLCanvasElement>('demo-canvas');
const ridgeCanvas = byId<HTMLCanvasElement>('ridge-canvas');
const overlay = byId<HTMLElement>('peak-overlay');
const permissionCard = byId<HTMLElement>('permission-card');
const permissionMessage = byId<HTMLElement>('permission-message');
const debugPanel = byId<HTMLElement>('debug-panel');
const debugToggle = byId<HTMLButtonElement>('debug-toggle');
const banner = byId<HTMLElement>('banner');
const toast = byId<HTMLElement>('toast');
const offsetInput = byId<HTMLInputElement>('offset');
const pitchInput = byId<HTMLInputElement>('pitch-offset');
const fovInput = byId<HTMLInputElement>('fov');
const alphaInput = byId<HTMLInputElement>('line-alpha');
const autoAlignInput = byId<HTMLInputElement>('auto-align');
const showDetectedInput = byId<HTMLInputElement>('show-detected');
const showPlacesInput = byId<HTMLInputElement>('show-places');
const demoHeadingInput = byId<HTMLInputElement>('demo-heading');
const simulateErrorInput = byId<HTMLInputElement>('simulate-error');
const infoSheet = byId<HTMLElement>('info-sheet');
const searchSheet = byId<HTMLElement>('search-sheet');
const searchInput = byId<HTMLInputElement>('search-input');
const searchResults = byId<HTMLOListElement>('search-results');
const targetBar = byId<HTMLElement>('target-bar');
const targetArrow = byId<HTMLElement>('target-arrow');
const ownSheet = byId<HTMLElement>('own-sheet');
const ownNameInput = byId<HTMLInputElement>('own-name');
const ownAddButton = byId<HTMLButtonElement>('own-add');
const placeBar = byId<HTMLElement>('place-bar');

const labelLayer = new LabelLayer(overlay);
const alignmentStore = new AlignmentStore();
const autoFilter = new OffsetFilter();
const poseSmoother = new PoseSmoother();
const ownStore = new OwnTargetStore();

interface State {
  running: boolean;
  demo: DemoSpot | null;
  regions: RegionInfo[];
  region: RegionInfo | null;
  /** Magnetic declination at the current location (WMM2025), degrees east. */
  declination: number | null;
  places: ReferencePlace[];
  location: LocationReading | null;
  orientation: OrientationReading | null;
  smoothedPose: Pose | null;
  poseHistory: { time: number; pose: Pose }[];
  horizon: HorizonResult | null;
  horizonAt: { lat: number; lon: number } | null;
  horizonPending: boolean;
  horizonError: string | null;
  alignment: Alignment;
  alignmentKey: 'portrait' | 'landscape';
  /** Displayed auto offset, eased towards autoFilter.offset. */
  autoShown: Offset;
  manualConfirmed: boolean;
  anchors: TimedAnchor[];
  selectedLabel: string | null;
  lastAlign: AlignResult | null;
  lastAlignMs: number;
  alignBusy: boolean;
  lastAlignRequest: number;
  detected: { y: Float32Array; confidence: Float32Array; width: number; height: number; pose: Pose; intrinsics: Intrinsics } | null;
  fps: number;
  /** All label points within 100 km (also the hidden ones): the search scope. */
  nearbyPois: Peak[];
  /** Point the user is being guided to. */
  target: TargetState | null;
  /** Adding an own target: waiting for a tap in the image (with the suggested name). */
  placing: { name: string } | null;
  /** A located but not yet saved own target, shown in the image while its sheet is open. */
  draft: Draft | null;
}

interface Draft {
  poi: Peak;
  sight: Sight | null;
  /** Located at the user's position (no label from here). */
  here: boolean;
  snapped: boolean;
}

interface TargetState {
  id: string;
  poi: Peak;
  /** Visibility from here; null until checked. */
  sight: Sight | null;
  inView: boolean;
  hint: string;
}

const state: State = {
  running: false,
  demo: null,
  regions: [],
  region: null,
  declination: null,
  places: [],
  location: null,
  orientation: null,
  smoothedPose: null,
  poseHistory: [],
  horizon: null,
  horizonAt: null,
  horizonPending: false,
  horizonError: null,
  alignment: defaultAlignment(),
  alignmentKey: 'portrait',
  autoShown: { heading: 0, pitch: 0, roll: 0 },
  manualConfirmed: false,
  anchors: [],
  selectedLabel: null,
  lastAlign: null,
  lastAlignMs: 0,
  alignBusy: false,
  lastAlignRequest: 0,
  detected: null,
  fps: 0,
  nearbyPois: [],
  target: null,
  placing: null,
  draft: null,
};

let horizonClient: HorizonClient | null = null;
let alignmentWorker: Worker | null = null;
let alignmentRequestId = 0;
let cameraStream: MediaStream | null = null;
let stopLocation: () => void = () => undefined;
let stopOrientation: () => void = () => undefined;
let detachGestures: () => void = () => undefined;
let frameHandle = 0;
let toastTimer = 0;
/** When the live view was started, for hints that only make sense after a while. */
let startedAt = 0;
const captureCanvas = document.createElement('canvas');

// ---------- helpers ----------

function setStatus(text: string): void {
  byId('status').textContent = text;
}

function showToast(text: string, duration = 3_500): void {
  toast.textContent = text;
  toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toast.hidden = true; }, duration);
}

function showError(message: string): void {
  permissionCard.hidden = false;
  permissionCard.classList.add('error');
  permissionCard.querySelector('h2')!.textContent = 'Noch nicht startklar';
  permissionMessage.textContent = message;
  permissionCard.querySelector('.spinner')!.textContent = '!';
}

function viewSize(): { width: number; height: number } {
  return { width: cameraScreen.clientWidth || window.innerWidth, height: cameraScreen.clientHeight || window.innerHeight };
}

function sourceSize(): { width: number; height: number } {
  if (!state.demo && video.videoWidth > 0) return { width: video.videoWidth, height: video.videoHeight };
  return viewSize();
}

function viewIntrinsics(): Intrinsics {
  const view = viewSize();
  const source = sourceSize();
  return coverIntrinsics(view.width, view.height, source.width, source.height, state.alignment.fov);
}

function fmt(value: number | null | undefined, digits = 1, unit = '°'): string {
  return value === null || value === undefined || Number.isNaN(value) ? '–' : `${value.toFixed(digits)}${unit}`;
}

function signed(value: number, digits = 1): string {
  return `${value > 0 ? '+' : ''}${value.toFixed(digits)}°`;
}

function syncAlignmentInputs(): void {
  offsetInput.value = String(Math.max(-30, Math.min(30, state.alignment.heading)));
  pitchInput.value = String(Math.max(-10, Math.min(10, state.alignment.pitch)));
  fovInput.value = String(state.alignment.fov);
}

/** Persists the alignment for this device; the desk demo never touches the stored values. */
function persistAlignment(): void {
  if (!state.demo) alignmentStore.save(state.alignmentKey, state.alignment);
}

function saveAlignment(): void {
  persistAlignment();
  syncAlignmentInputs();
}

// ---------- pose ----------

/** True pose of the desk demo, from which its landscape is drawn. */
function demoTruthPose(): Pose | null {
  if (!state.demo) return null;
  const heading = Number(demoHeadingInput.value);
  const skyline = state.horizon ? skylineAt(state.horizon.horizon, heading) : 0;
  return { heading, pitch: Number.isFinite(skyline) ? skyline - 3 : 0, roll: 0 };
}

/** Sensor pose (what the device thinks), before manual and automatic corrections. */
function currentSensorPose(): Pose | null {
  if (state.demo) {
    const truth = demoTruthPose();
    if (!truth) return null;
    return simulateErrorInput.checked ? { heading: normalizeDegrees(truth.heading - 6), pitch: truth.pitch - 1, roll: truth.roll } : truth;
  }
  return state.smoothedPose;
}

function correctedBase(sensor: Pose): Pose {
  return applyOffset(sensor, state.alignment);
}

function effectivePose(sensor: Pose): Pose {
  return applyOffset(correctedBase(sensor), state.autoShown);
}

function updateSmoothedPose(reading: OrientationReading): void {
  if (reading.heading === null || reading.pitch === null || reading.roll === null) return;
  const now = performance.now();
  state.smoothedPose = poseSmoother.smooth({ heading: reading.heading, pitch: reading.pitch, roll: reading.roll }, reading.fused === true, now);
  state.poseHistory.push({ time: now, pose: state.smoothedPose });
  while (state.poseHistory.length && now - state.poseHistory[0].time > 700) state.poseHistory.shift();
}

function deviceIsSteady(): boolean {
  if (state.demo) return true;
  if (state.poseHistory.length < 5) return false;
  const first = state.poseHistory[0].pose;
  return state.poseHistory.every(({ pose }) =>
    Math.abs(signedAngleDifference(pose.heading, first.heading)) < 0.6 && Math.abs(pose.pitch - first.pitch) < 0.6);
}

function lineMode(now: number): LineMode {
  return autoFilter.isLocked(now) || state.manualConfirmed ? 'locked' : 'approximate';
}

// ---------- terrain / horizon ----------

/** Own targets within the largest label distance. */
function ownPoisAround(location: { lat: number; lon: number }): Peak[] {
  return ownStore.list().map(ownTargetToPeak).filter((poi) => haversineDistance(location, poi) <= 100_000);
}

/** Label points within the largest label distance (100 km), loaded tile by tile, plus own targets. */
async function poisAround(region: RegionInfo, location: { lat: number; lon: number }): Promise<Peak[]> {
  return [...await region.poiStore.around(location.lat, location.lon, 100_000), ...ownPoisAround(location)];
}

function updateDeclination(location: { lat: number; lon: number; altitude?: number | null }): void {
  state.declination = declinationAt(location.lat, location.lon, location.altitude ?? 0);
}

function renderAttribution(): void {
  const list = byId('attribution-list');
  const items: { text: string; url?: string }[] = [];
  for (const text of state.region?.poiStore.index.attribution ?? ['Wikidata (CC0)']) {
    items.push({ text, url: text.includes('OpenStreetMap') ? 'https://www.openstreetmap.org/copyright' : undefined });
  }
  for (const entry of state.horizon?.attribution ?? []) items.push(entry);
  list.replaceChildren(...items.map((item) => {
    const p = document.createElement('p');
    if (item.url) {
      const a = document.createElement('a');
      a.href = item.url;
      a.target = '_blank';
      a.rel = 'noreferrer';
      a.textContent = item.text;
      p.append(a);
    } else p.textContent = item.text;
    return p;
  }));
}

async function maybeUpdateHorizon(): Promise<void> {
  const location = state.location;
  if (!location || state.horizonPending || location.accuracy > 250) return;
  const region = regionFor(state.regions, location);
  if (!region) {
    state.region = null;
    state.horizon = null;
    state.nearbyPois = [];
    return;
  }
  const moved = state.horizonAt ? haversineDistance(state.horizonAt, location) : Infinity;
  if (state.region?.id === region.id && moved < 75 && state.horizon) return;
  state.region = region;
  state.horizonPending = true;
  setStatus(`Berechne Horizont · ${region.name}`);
  try {
    const pois = await poisAround(region, location);
    state.nearbyPois = pois;
    horizonClient ??= new HorizonClient();
    const result = await horizonClient.compute(region.terrain, { lat: location.lat, lon: location.lon }, pois);
    state.horizon = result;
    state.horizonAt = { lat: location.lat, lon: location.lon };
    state.horizonError = null;
    autoFilter.reset();
    state.autoShown = { heading: 0, pitch: 0, roll: 0 };
    sendHorizonToAligner();
    renderAttribution();
    refreshTargetSight();
    setStatus(state.demo ? `Demo · ${state.demo.label}` : `Live · ${region.name}`);
  } catch (error) {
    state.horizonError = error instanceof Error ? error.message : String(error);
    setStatus('Höhendaten fehlen');
  } finally {
    state.horizonPending = false;
  }
}

/**
 * Fetches every terrain and label tile the current location needs, so the service worker keeps
 * them (CacheFirst) for use without network, e.g. before a hike.
 */
async function saveOffline(): Promise<void> {
  const region = state.region;
  const location = state.horizonAt ?? state.location;
  if (!region || !location) {
    showToast('Erst den Standort bestimmen, dann speichern.');
    return;
  }
  const urls = [
    `${region.terrain}manifest.json`,
    `${region.pois}index.json`,
    ...packTilesAround(region.manifest, location.lat, location.lon, 150_000).map((tile) => `${region.terrain}${tile.z}/${tile.x}/${tile.y}.dem`),
    ...poiTilesAround(region.poiStore.index, location.lat, location.lon, 100_000).map(({ x, y }) => region.poiStore.tileUrl(x, y)),
  ];
  let done = 0;
  let bytes = 0;
  let failed = 0;
  const queue = [...urls];
  const worker = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      try {
        const response = await fetch(url);
        if (response.ok) bytes += (await response.arrayBuffer()).byteLength;
        else failed += 1;
      } catch {
        failed += 1;
      }
      done += 1;
      if (done % 25 === 0) showToast(`Offline speichern … ${done}/${urls.length}`);
    }
  };
  showToast(`Offline speichern … 0/${urls.length}`);
  await Promise.all(Array.from({ length: 6 }, worker));
  showToast(failed ? `${failed} von ${urls.length} Dateien fehlen, bitte mit Netz wiederholen.` : `Umgebung offline gespeichert · ${urls.length} Dateien, ${(bytes / 1e6).toFixed(1)} MB`);
}

// ---------- automatic alignment ----------

function sendHorizonToAligner(): void {
  if (!alignmentWorker || !state.horizon) return;
  const { horizon } = state.horizon;
  const message: AlignmentRequest = {
    type: 'horizon',
    horizon: {
      azimuthStart: horizon.azimuthStart,
      azimuthStep: horizon.azimuthStep,
      count: horizon.count,
      fullCircle: horizon.fullCircle,
      elevation: horizon.elevation,
      distance: horizon.distance,
    },
  };
  alignmentWorker.postMessage(message);
}

function startAligner(): void {
  if (alignmentWorker) return;
  alignmentWorker = new Worker(new URL('./vision/alignment.worker.ts', import.meta.url), { type: 'module' });
  alignmentWorker.onmessage = (event: MessageEvent<AlignmentResponse>) => onAligned(event.data);
  sendHorizonToAligner();
}

let pendingAlign: { id: number; base: Pose } | null = null;

function requestAlignment(now: number): void {
  if (!alignmentWorker || !state.horizon || state.alignBusy || !autoAlignInput.checked) return;
  if (now - state.lastAlignRequest < 500 || !deviceIsSteady() || document.hidden) return;
  const sensor = currentSensorPose();
  if (!sensor) return;
  const source: CanvasImageSource = state.demo ? demoCanvas : video;
  const size = sourceSize();
  if (!state.demo && (video.readyState < 2 || video.videoWidth === 0)) return;
  const width = 320;
  const height = Math.round((width * size.height) / size.width);
  captureCanvas.width = width;
  captureCanvas.height = height;
  const ctx = captureCanvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height);
  const intrinsics = { focal: focalFromLongSideFov(Math.max(width, height), state.alignment.fov), cx: width / 2, cy: height / 2 };
  const base = correctedBase(sensor);
  const prior = applyOffset(base, autoFilter.offset);
  const id = ++alignmentRequestId;
  pendingAlign = { id, base };
  state.alignBusy = true;
  state.lastAlignRequest = now;
  const message: AlignmentRequest = { type: 'frame', id, rgba: pixels.data.buffer, width, height, intrinsics, prior };
  alignmentWorker.postMessage(message, [pixels.data.buffer]);
}

function onAligned(response: AlignmentResponse): void {
  state.alignBusy = false;
  if (!pendingAlign || response.id !== pendingAlign.id) return;
  const base = pendingAlign.base;
  pendingAlign = null;
  state.lastAlign = response.result;
  state.lastAlignMs = response.milliseconds;
  const scale = response.width;
  state.detected = {
    y: response.skylineY,
    confidence: response.confidence,
    width: scale,
    height: response.height,
    pose: applyOffset(base, autoFilter.offset),
    intrinsics: { focal: focalFromLongSideFov(Math.max(response.width, response.height), state.alignment.fov), cx: response.width / 2, cy: response.height / 2 },
  };
  if (!response.result.ok) return;
  const solved = response.result.pose;
  const wasLocked = autoFilter.isLocked(performance.now());
  autoFilter.push({
    heading: signedAngleDifference(solved.heading, base.heading),
    pitch: solved.pitch - base.pitch,
    roll: solved.roll - base.roll,
  }, performance.now());
  if (!wasLocked && autoFilter.isLocked(performance.now())) {
    showToast('Linie eingerastet');
    navigator.vibrate?.(20);
  }
}

// ---------- drawing ----------

function resizeCanvas(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const w = Math.round(width * dpr);
  const h = Math.round(height * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return ctx;
}

function drawDetectedSkyline(ctx: CanvasRenderingContext2D, intrinsics: Intrinsics, pose: Pose): void {
  const detected = state.detected;
  if (!detected || !showDetectedInput.checked) return;
  // Map frame pixels to screen pixels through the shared camera model (same centre, scaled focal).
  const scale = intrinsics.focal / detected.intrinsics.focal;
  const offsetPose = { heading: signedAngleDifference(pose.heading, detected.pose.heading), pitch: pose.pitch - detected.pose.pitch };
  ctx.save();
  ctx.strokeStyle = '#ff5a36';
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.8;
  ctx.beginPath();
  let drawing = false;
  for (let x = 0; x < detected.width; x += 1) {
    if (detected.confidence[x] < 0.35) {
      drawing = false;
      continue;
    }
    const sx = intrinsics.cx + (x - detected.intrinsics.cx) * scale - (offsetPose.heading * Math.PI / 180) * intrinsics.focal;
    const sy = intrinsics.cy + (detected.y[x] - detected.intrinsics.cy) * scale + (offsetPose.pitch * Math.PI / 180) * intrinsics.focal;
    if (drawing) ctx.lineTo(sx, sy);
    else ctx.moveTo(sx, sy);
    drawing = true;
  }
  ctx.stroke();
  ctx.restore();
}

function labelSubtitle(ele: number, distance: number, kind: Peak['kind']): string {
  return `${formatNumber(ele)} m · ${formatDistance(distance)}${kind && kind !== 'peak' ? ` · ${KIND_NAME[kind]}` : ''}`;
}

function updateLabels(pose: Pose, intrinsics: Intrinsics, width: number, height: number): number {
  const candidates: LabelCandidate[] = [];
  const target = state.target;
  let targetListed = false;
  for (const poi of state.horizon?.pois ?? []) {
    const p = project(pose, intrinsics, poi.bearing, poi.elevation);
    if (!p.inFront) continue;
    const id = String(poi.id);
    if (id === target?.id) targetListed = true;
    const own = poi.source === 'own';
    candidates.push({
      id,
      x: p.x,
      y: p.y,
      // The guided target always gets its label; own targets count like a well-known summit.
      priority: id === target?.id ? 1e6 : labelPriority(poi.kind, poi.ele, poi.distance, poi.relief ?? poi.prominence, poi.links) + (own ? 600 : 0),
      title: poi.name,
      subtitle: labelSubtitle(poi.ele, poi.distance, poi.kind),
      kind: poi.kind,
      own,
    });
  }
  // The own target being added, where it was found.
  const draft = state.draft;
  if (draft && !draft.here && state.location) {
    const { bearing, distance } = geometryTo(draft.poi);
    const observerHeight = state.horizon?.horizon.observerHeight ?? draft.poi.ele;
    const p = project(pose, intrinsics, bearing, draft.sight?.elevation ?? apparentElevation(draft.poi.ele, distance, observerHeight));
    if (p.inFront) candidates.push({ id: draft.poi.id as string, x: p.x, y: p.y, priority: 2e6, title: draft.poi.name, subtitle: labelSubtitle(draft.poi.ele, distance, draft.poi.kind), kind: draft.poi.kind ?? 'hill', own: true });
  }
  // A target without a regular label (hidden, or too far for one) is labelled where it is.
  if (target && !targetListed && state.location) {
    const { bearing, distance, elevation } = targetGeometry(target);
    const p = project(pose, intrinsics, bearing, elevation);
    if (p.inFront) {
      const hidden = target.sight !== null && !target.sight.visible;
      candidates.push({ id: target.id, x: p.x, y: p.y, priority: 1e6, title: target.poi.name, subtitle: `${hidden ? 'verdeckt · ' : ''}${labelSubtitle(target.poi.ele, distance, target.poi.kind)}`, kind: target.poi.kind ?? 'peak' });
    }
  }
  if (showPlacesInput.checked && state.location) {
    for (const place of nearbyPlaces(state.places, state.location)) {
      const bearing = initialBearing(state.location, place);
      const distance = haversineDistance(state.location, place);
      const p = project(pose, intrinsics, bearing, -0.2);
      if (!p.inFront) continue;
      candidates.push({ id: `place-${place.id}`, x: p.x, y: p.y, priority: 100 - distance / 1000, title: `◎ ${place.name}`, subtitle: `Orientierung · ${formatDistance(distance)}`, kind: 'building' });
    }
  }
  const placed = layoutLabels(candidates, { width, height, previous: labelLayer.rows });
  labelLayer.update(placed, state.selectedLabel, draft && !draft.here ? String(draft.poi.id) : target?.id ?? null);
  return placed.filter((label) => !label.id.startsWith('place-')).length;
}

let lastFrameTime = performance.now();

function frame(now: number): void {
  if (!state.running) return;
  frameHandle = requestAnimationFrame(frame);
  const dt = now - lastFrameTime;
  lastFrameTime = now;
  state.fps = state.fps * 0.9 + (1000 / Math.max(1, dt)) * 0.1;

  // Ease the displayed auto offset towards the filter (visible "snap").
  const target = autoFilter.offset;
  const k = 1 - Math.exp(-dt / 180);
  state.autoShown = {
    heading: state.autoShown.heading + signedAngleDifference(target.heading, state.autoShown.heading) * k,
    pitch: state.autoShown.pitch + (target.pitch - state.autoShown.pitch) * k,
    roll: state.autoShown.roll + (target.roll - state.autoShown.roll) * k,
  };

  const { width, height } = viewSize();
  const intrinsics = viewIntrinsics();
  const sensor = currentSensorPose();

  if (state.demo) {
    const ctx = resizeCanvas(demoCanvas, width, height);
    const truth = demoTruthPose();
    if (state.horizon && truth) drawDemoLandscape(ctx, state.horizon.horizon, truth, intrinsics, width, height);
  }

  const ctx = resizeCanvas(ridgeCanvas, width, height);
  let visible = 0;
  if (sensor) {
    const pose = effectivePose(sensor);
    if (state.horizon) {
      drawRidgeOverlay(ctx, state.horizon.horizon, pose, intrinsics, width, height, lineMode(now), { ...DEFAULT_OVERLAY_STYLE, alpha: Number(alphaInput.value), ridgeAlpha: Number(alphaInput.value) * 0.62 });
      drawDetectedSkyline(ctx, intrinsics, pose);
    }
    visible = updateLabels(pose, intrinsics, width, height);
    updateTarget(pose, intrinsics, width, height);
    byId('heading-chip').textContent = `${Math.round(pose.heading)}°`;
  } else {
    labelLayer.clear();
    targetArrow.hidden = true;
  }
  const mode = state.horizon ? lineMode(now) : null;
  const chip = byId('mode-chip');
  chip.textContent = mode === 'locked' ? (autoFilter.isLocked(now) ? 'eingerastet' : 'ausgerichtet') : mode === 'approximate' ? 'ungefähr' : 'ohne Höhendaten';
  chip.classList.toggle('locked', mode === 'locked');
  byId('visible-count').textContent = `${visible} ${visible === 1 ? 'Ziel' : 'Ziele'} im Blick`;

  requestAlignment(now);
  updateBanner();
  if (!debugPanel.hidden && Math.floor(now / 250) !== Math.floor((now - dt) / 250)) renderDebug(now);
}

function updateBanner(): void {
  let message = '';
  const reading = state.orientation;
  if (!state.demo) {
    if (state.location && !regionFor(state.regions, state.location)) message = 'Hier gibt es noch keine Höhendaten. BergFuchs kennt bisher Deutschland samt 20 km Grenzgebiet.';
    else if (state.horizonError) message = `Höhendaten: ${state.horizonError}`;
    else if (reading?.source === 'relative-orientation') message = 'Dieser Browser liefert keinen absoluten Kompass. Probiere Chrome (Android) oder Safari (iOS).';
    else if (reading?.needsCalibration) message = 'Kompass ungenau: Bewege das Handy ein paarmal in Form einer Acht.';
    else if (state.location && state.location.accuracy > 1_000 && performance.now() - startedAt > 12_000) {
      // Typical of a switched-off "precise location": accuracy stays at several kilometres.
      message = `Standort nur ungefähr (± ${formatDistance(state.location.accuracy)}). ${isIos()
        ? 'Auf dem iPhone: Einstellungen → Datenschutz & Sicherheit → Ortungsdienste → Safari-Websites → „Genauer Standort“ einschalten.'
        : 'Bitte in den Website-Einstellungen des Browsers den genauen Standort erlauben.'}`;
    } else if (state.location && state.location.accuracy > 250) message = `GPS noch ungenau (± ${Math.round(state.location.accuracy)} m) …`;
  }
  banner.hidden = !message;
  if (banner.textContent !== message) banner.textContent = message;
}

function renderDebug(now: number): void {
  const location = state.location;
  const reading = state.orientation;
  const sensor = currentSensorPose();
  byId('gps-value').textContent = location ? `${location.lat.toFixed(5)}, ${location.lon.toFixed(5)}` : 'wartet …';
  byId('accuracy-value').textContent = location ? `± ${Math.round(location.accuracy)} m` : '–';
  byId('region-value').textContent = `${state.region?.name ?? 'keine'}${state.declination !== null ? ` · Missw. ${signed(state.declination)}` : ''}`;
  byId('ground-value').textContent = state.horizon ? `${state.horizon.horizon.groundHeight.toFixed(0)} m` : '–';
  byId('heading-value').textContent = fmt(sensor?.heading);
  byId('source-value').textContent = state.demo ? 'Demo' : `${(reading?.source ?? 'unavailable').replaceAll('-', ' ')}${reading?.fused ? ' + Gyro' : ''} · ${reading?.accuracy != null ? `±${reading.accuracy.toFixed(0)}°` : '–'}`;
  byId('tilt-value').textContent = `${fmt(sensor?.pitch)} / ${fmt(sensor?.roll)}`;
  const raw = reading?.raw;
  byId('raw-value').textContent = raw ? `${fmt(raw.alpha, 0)} ${fmt(raw.beta, 0)} ${fmt(raw.gamma, 0)}${raw.compassHeading !== null ? ` · K ${raw.compassHeading.toFixed(0)}°` : ''}` : '–';
  byId('manual-value').textContent = `${signed(state.alignment.heading)} / ${signed(state.alignment.pitch)} / ${signed(state.alignment.roll)}`;
  byId('auto-value').textContent = `${signed(autoFilter.offset.heading, 2)} / ${signed(autoFilter.offset.pitch, 2)}`;
  const align = state.lastAlign;
  byId('align-value').textContent = align
    ? `${autoFilter.isLocked(now) ? '🔒 ' : ''}${align.reason} · ${(align.coverage * 100).toFixed(0)} % · ${align.cost.toFixed(1)} px · ${state.lastAlignMs.toFixed(0)} ms`
    : autoAlignInput.checked ? (deviceIsSteady() ? 'wartet' : 'Gerät ruhig halten') : 'aus';
  const t = state.horizon?.timings;
  byId('perf-value').textContent = `${t ? `${(t.load + t.horizon + t.pois).toFixed(0)} ms` : state.horizonPending ? 'rechnet …' : '–'} · ${state.fps.toFixed(0)} fps`;
  byId('offset-output').textContent = signed(state.alignment.heading);
  byId('pitch-output').textContent = signed(state.alignment.pitch);
  byId('fov-output').textContent = `${state.alignment.fov.toFixed(1)}°`;
  byId('alpha-output').textContent = `${Math.round(Number(alphaInput.value) * 100)} %`;
  byId('demo-heading-output').textContent = `${Number(demoHeadingInput.value).toFixed(1)}°`;
  const quality = byId('sensor-quality');
  const relative = reading?.source === 'relative-orientation';
  quality.textContent = state.demo ? 'Demo' : relative ? 'nur relativ' : reading?.needsCalibration ? 'kalibrieren' : sensor ? 'aktiv' : 'wartet';
  quality.classList.toggle('warning', relative || Boolean(reading?.needsCalibration));
}

// ---------- points: info, search, guidance ----------

function poiById(id: string): Peak | null {
  return state.nearbyPois.find((poi) => String(poi.id) === id)
    ?? (state.horizon?.pois.find((poi) => String(poi.id) === id) as Peak | undefined)
    ?? null;
}

function inspectTarget(poi: Peak): { id: string; lat: number; lon: number; ele: number } {
  return { id: String(poi.id), lat: poi.lat, lon: poi.lon, ele: poi.ele };
}

/** Visibility (and optionally the terrain section) from the location of the last horizon. */
function inspect(pois: Peak[], section = false): Promise<Inspection> | null {
  if (!horizonClient || !state.horizon || !pois.length) return null;
  return horizonClient.inspect(pois.map(inspectTarget), section);
}

function geometryTo(poi: Peak): { bearing: number; distance: number } {
  const from = state.location ?? state.horizonAt;
  if (!from) return { bearing: 0, distance: 0 };
  return { bearing: initialBearing(from, poi), distance: haversineDistance(from, poi) };
}

function targetGeometry(target: TargetState): { bearing: number; distance: number; elevation: number } {
  const { bearing, distance } = geometryTo(target.poi);
  const observerHeight = state.horizon?.horizon.observerHeight;
  const elevation = target.sight?.elevation ?? (observerHeight !== undefined ? apparentElevation(target.poi.ele, distance, observerHeight) : 0);
  return { bearing, distance, elevation };
}

// Sheets share one history entry, so the back button (Android) closes them instead of the app.
let sheetInHistory = false;

function showSheet(sheet: HTMLElement): void {
  for (const other of [infoSheet, searchSheet, ownSheet]) other.hidden = other !== sheet;
  if (!sheetInHistory) {
    history.pushState({ bergfuchsSheet: true }, '');
    sheetInHistory = true;
  }
}

function hideSheets(): void {
  infoSheet.hidden = true;
  searchSheet.hidden = true;
  ownSheet.hidden = true;
  searchInput.blur();
  ownNameInput.blur();
  infoId = null;
  state.draft = null;
  ownEditId = null;
}

function closeSheets(): void {
  hideSheets();
  if (sheetInHistory) {
    sheetInHistory = false;
    history.back();
  }
}

let infoId: string | null = null;
let infoToken = 0;
let infoState: InfoView | null = null;

function infoBase(poi: Peak): InfoView {
  const id = String(poi.id);
  return {
    poi,
    ...geometryTo(poi),
    groundHeight: state.horizon?.horizon.groundHeight ?? null,
    sight: state.horizon ? undefined : null,
    section: state.horizon ? undefined : null,
    isTarget: state.target?.id === id,
    canAlign: Boolean(state.horizon?.pois.some((visible) => String(visible.id) === id)),
  };
}

const infoHandlers = {
  guide: () => {
    if (!infoState) return;
    startGuidance(infoState.poi);
    closeSheets();
  },
  stopGuide: () => {
    clearTarget();
    if (infoState) showInfo({ ...infoState, isTarget: false });
  },
  align: () => {
    if (!infoState) return;
    state.selectedLabel = String(infoState.poi.id);
    closeSheets();
    showToast(`Tippe jetzt auf die echte Spitze von ${infoState.poi.name}.`, 6_000);
  },
  rename: () => {
    if (infoState) openRename(infoState.poi);
  },
  remove: () => {
    if (infoState) removeOwnTarget(infoState.poi);
  },
};

function showInfo(view: InfoView): void {
  infoState = view;
  renderInfo(view, infoHandlers);
}

function openInfo(id: string): void {
  const poi = poiById(id);
  if (!poi) return;
  infoId = id;
  const token = ++infoToken;
  showInfo(infoBase(poi));
  infoSheet.scrollTop = 0;
  showSheet(infoSheet);
  inspect([poi], true)?.then((inspection) => {
    if (token !== infoToken || infoId !== id || !infoState) return;
    const sight = inspection.visibility[0] ?? null;
    if (state.target?.id === id && sight) state.target.sight = sight;
    showInfo({ ...infoState, sight, section: inspection.section });
  }).catch(() => {
    if (token === infoToken && infoState) showInfo({ ...infoState, sight: null, section: null });
  });
}

function refreshTargetSight(): void {
  const target = state.target;
  if (!target) return;
  inspect([target.poi])?.then((inspection) => {
    if (state.target === target) target.sight = inspection.visibility[0] ?? null;
  }).catch(() => undefined);
}

function startGuidance(poi: Peak): void {
  state.target = { id: String(poi.id), poi, sight: null, inView: false, hint: '' };
  state.selectedLabel = null;
  targetBar.hidden = false;
  cameraScreen.classList.add('has-target');
  byId('target-text').textContent = poi.name;
  refreshTargetSight();
  showToast(`Zielführung zu ${poi.name}: Folge dem Pfeil.`);
}

function clearTarget(): void {
  state.target = null;
  targetBar.hidden = true;
  targetArrow.hidden = true;
  cameraScreen.classList.remove('has-target');
}

/** Chip text and edge arrow for the guided target; a short vibration when it comes into view. */
function updateTarget(pose: Pose, intrinsics: Intrinsics, width: number, height: number): void {
  const target = state.target;
  if (!target || !state.location) {
    targetArrow.hidden = true;
    return;
  }
  const { bearing, distance, elevation } = targetGeometry(target);
  const p = project(pose, intrinsics, bearing, elevation);
  const margin = 24;
  const inView = p.inFront && p.x > margin && p.x < width - margin && p.y > margin && p.y < height - margin;
  const diff = signedAngleDifference(bearing, pose.heading);
  const halfFov = viewFov(intrinsics, width, height).horizontal / 2;
  const sideways = !p.inFront ? Math.abs(diff) > halfFov : p.x <= margin || p.x >= width - margin;
  const hint = inView
    ? (target.sight && !target.sight.visible ? 'im Bild, aber verdeckt' : 'im Bild')
    : sideways ? turnHint(diff, Math.min(halfFov, Math.abs(diff) - 0.5)) : elevation > pose.pitch ? 'weiter oben' : 'weiter unten';
  if (inView && !target.inView) navigator.vibrate?.(15);
  target.inView = inView;
  const text = `${target.poi.name} · ${formatDistance(distance)} · ${hint}`;
  if (text !== target.hint) {
    target.hint = text;
    byId('target-text').textContent = text;
    byId('target-arrow-text').textContent = hint;
  }
  targetArrow.hidden = inView;
  if (inView) return;
  // Direction from the screen centre: to the projected point, or sideways/up/down if it is behind.
  let dx: number;
  let dy: number;
  if (p.inFront) {
    dx = p.x - width / 2;
    dy = p.y - height / 2;
  } else if (sideways) {
    dx = Math.sign(diff) || 1;
    dy = 0;
  } else {
    dx = 0;
    dy = elevation > pose.pitch ? -1 : 1;
  }
  const halfWidth = width / 2 - 64;
  const up = height / 2 - 150;
  const down = height / 2 - 120;
  const scale = Math.min(dx ? halfWidth / Math.abs(dx) : Infinity, dy ? (dy < 0 ? up : down) / Math.abs(dy) : Infinity);
  targetArrow.style.transform = `translate(${(width / 2 + dx * scale).toFixed(1)}px, ${(height / 2 + dy * scale).toFixed(1)}px)`;
  (targetArrow.firstElementChild as HTMLElement).style.transform = `rotate(${Math.atan2(dy, dx).toFixed(3)}rad)`;
}

let searchTimer = 0;
let searchToken = 0;
let searchShown: ResultView[] = [];

function openSearch(): void {
  showSheet(searchSheet);
  renderSearch(searchInput.value);
  searchInput.focus();
  searchInput.select();
}

function renderSearch(query: string): void {
  const hint = byId('search-hint');
  const suggested = nameFromQuery(query);
  ownAddButton.textContent = suggested ? `＋ „${suggested}“ selbst anlegen` : '＋ Eigenes Ziel anlegen';
  ownAddButton.hidden = !state.horizon;
  const observer = state.location;
  const token = ++searchToken;
  searchShown = [];
  if (!observer) {
    hint.textContent = 'Warte auf deinen Standort …';
    searchResults.replaceChildren();
    return;
  }
  if (!state.nearbyPois.length) {
    hint.textContent = state.horizonPending || !state.horizon ? 'Lade die Ziele der Umgebung …' : 'Für diesen Ort gibt es keine Ziele.';
    searchResults.replaceChildren();
    return;
  }
  const labelled = new Set((state.horizon?.pois ?? []).map((poi) => String(poi.id)));
  let pois: Peak[];
  if (query.trim()) {
    pois = searchPois(state.nearbyPois, query, observer, 20).map((hit) => hit.poi);
    hint.textContent = pois.length ? '' : 'Nichts gefunden im Umkreis von 100 km. Prüfe die Schreibweise oder probiere einen Teil des Namens. Fehlt der Berg? Dann leg ihn unten selbst an.';
  } else {
    // No query yet: own targets, then what stands out from here.
    const own = state.nearbyPois.filter((poi) => poi.source === 'own')
      .sort((a, b) => haversineDistance(observer, a) - haversineDistance(observer, b));
    const prominent = [...(state.horizon?.pois ?? [])]
      .filter((poi) => poi.source !== 'own')
      .sort((a, b) => labelPriority(b.kind, b.ele, b.distance, b.relief ?? b.prominence, b.links) - labelPriority(a.kind, a.ele, a.distance, a.relief ?? a.prominence, a.links))
      .slice(0, 12)
      .map((poi) => poiById(String(poi.id)) ?? (poi as Peak));
    pois = [...own, ...prominent];
    hint.textContent = 'Tipp: Tippe auf das Mikrofon deiner Tastatur und sag den Namen. Ganze Sätze und ungefähre Aussprache sind kein Problem.'
      + (own.length ? ' Deine Ziele und was von hier gut zu sehen ist:' : prominent.length ? ' Von hier gut zu sehen:' : '');
  }
  searchShown = pois.map((poi) => ({ poi, ...geometryTo(poi), visible: labelled.has(String(poi.id)) ? true : undefined }));
  renderResults(searchResults, searchShown, pickResult);
  // Check the visibility of the first results that have no label.
  const unchecked = searchShown.slice(0, 10).filter((result) => result.visible === undefined);
  inspect(unchecked.map((result) => result.poi))?.then((inspection) => {
    if (token !== searchToken) return;
    for (const entry of inspection.visibility) {
      const index = searchShown.findIndex((result) => String(result.poi.id) === entry.id);
      if (index < 0) continue;
      searchShown[index].visible = entry.visible;
      setResultVisibility(searchResults, index, entry.visible);
    }
  }).catch(() => undefined);
}

function pickResult(poi: Peak): void {
  closeSheets();
  startGuidance(poi);
}

// ---------- own targets ----------

/** What the own-target sheet is editing: a new target (state.draft) or the target with this id. */
let ownEditId: string | null = null;

function startPlacing(name: string): void {
  if (!state.horizon || !horizonClient) {
    showToast('Warte, bis die Höhendaten geladen sind.');
    return;
  }
  closeSheets();
  state.placing = { name };
  state.selectedLabel = null;
  byId('place-text').textContent = name
    ? `Tippe im Bild auf die Kuppe von „${name}“, am besten auf ihre höchste Stelle.`
    : 'Tippe im Bild auf die Kuppe, am besten auf ihre höchste Stelle.';
  placeBar.hidden = false;
  cameraScreen.classList.add('placing');
}

function stopPlacing(): void {
  state.placing = null;
  placeBar.hidden = true;
  cameraScreen.classList.remove('placing');
}

async function placeAtTap(x: number, y: number): Promise<void> {
  const sensor = currentSensorPose();
  if (!sensor || !horizonClient) return;
  const rect = cameraScreen.getBoundingClientRect();
  const direction = unproject(effectivePose(sensor), viewIntrinsics(), x - rect.left, y - rect.top);
  byId('place-text').textContent = 'Suche die Kuppe im Höhenmodell …';
  try {
    showDraft(await horizonClient.locateTap(direction.azimuth, direction.elevation), false);
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Das hat nicht geklappt.');
  }
}

async function placeHere(): Promise<void> {
  const location = state.location;
  if (!location || !horizonClient) return;
  try {
    showDraft(await horizonClient.locatePosition(location.lat, location.lon), true);
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Das hat nicht geklappt.');
  }
}

/** Shows a located point in the image and opens the sheet to name and save it. */
function showDraft(result: Located, here: boolean): void {
  const placing = state.placing;
  if (!placing) return;
  const point = result.point;
  if (!point) {
    byId('place-text').textContent = 'Dort ist kein Gelände. Tippe direkt auf die Kuppe oder knapp darunter.';
    return;
  }
  stopPlacing();
  const poi: Peak = {
    ...ownTargetToPeak({ id: 'own:draft', name: placing.name || 'Neues Ziel', lat: point.lat, lon: point.lon, ele: point.ele, relief: point.relief, created: '' }),
  };
  const sight = result.visibility ? { visible: result.visibility.visible, clearance: result.visibility.clearance, elevation: result.visibility.elevation } : null;
  ownEditId = null;
  showSheet(ownSheet);
  state.draft = { poi, sight, here, snapped: point.snapped };
  const kind = KIND_NAME[poi.kind ?? 'hill'];
  byId('own-kind').textContent = 'Neues Ziel';
  byId('own-title').textContent = here
    ? `${kind} · ${formatNumber(poi.ele)} m · dein Standort`
    : `${kind} · ${formatNumber(poi.ele)} m · ${formatDistance(point.distance)} ${compassPoint(point.bearing)}`;
  const notes: string[] = [];
  if (here) notes.push('Gespeichert wird dein Standort, mit der Höhe aus dem Geländemodell. Von hier aus selbst bekommt er kein Label, von anderen Orten schon.');
  else {
    notes.push('Eingerastet auf der höchsten Stelle in der Nähe deines Tipps; im Bild türkis markiert.');
    if (sight) notes.push(describeSight(sight.visible, sight.clearance).text);
  }
  const duplicate = state.nearbyPois
    .map((other) => ({ other, gap: haversineDistance(other, poi) }))
    .filter(({ gap }) => gap < Math.max(150, point.distance * 0.02))
    .sort((a, b) => a.gap - b.gap)[0];
  if (duplicate) notes.push(`Ganz in der Nähe gibt es schon „${duplicate.other.name}“ (${formatDistance(duplicate.gap)} entfernt).`);
  const sightElement = byId('own-sight');
  sightElement.className = `sight ${!here && sight && !sight.visible ? 'blocked' : ''}`;
  sightElement.textContent = notes.join(' ');
  byId('own-retry').hidden = false;
  byId('own-save').textContent = 'Speichern';
  ownNameInput.value = placing.name;
  if (!placing.name) ownNameInput.focus();
}

function openRename(poi: Peak): void {
  ownEditId = String(poi.id);
  showSheet(ownSheet);
  byId('own-kind').textContent = 'Eigenes Ziel umbenennen';
  byId('own-title').textContent = poi.name;
  const sightElement = byId('own-sight');
  sightElement.className = 'sight';
  sightElement.textContent = `${KIND_NAME[poi.kind ?? 'hill']} · ${formatNumber(poi.ele)} m`;
  byId('own-retry').hidden = true;
  byId('own-save').textContent = 'Umbenennen';
  ownNameInput.value = poi.name;
  ownNameInput.focus();
  ownNameInput.select();
}

/** Every copy of a point in the current session (search pool, labels, guidance). */
function forEachCopy(id: string, change: (poi: { name: string }) => void): void {
  for (const poi of state.nearbyPois) if (String(poi.id) === id) change(poi);
  for (const poi of state.horizon?.pois ?? []) if (String(poi.id) === id) change(poi);
  if (state.target?.id === id) change(state.target.poi);
}

function saveOwnTarget(): void {
  const name = cleanName(ownNameInput.value);
  if (!name) {
    ownNameInput.focus();
    showToast('Bitte gib dem Ziel einen Namen.');
    return;
  }
  if (ownEditId) {
    const id = ownEditId;
    if (!ownStore.rename(id, name)) return;
    forEachCopy(id, (poi) => { poi.name = name; });
    closeSheets();
    showToast(`Umbenannt in „${name}“`);
    return;
  }
  const draft = state.draft;
  if (!draft) return;
  const { target, stored } = ownStore.add({ name, lat: draft.poi.lat, lon: draft.poi.lon, ele: draft.poi.ele, relief: draft.poi.relief ?? 0 });
  const poi = ownTargetToPeak(target);
  state.nearbyPois.push(poi);
  const { bearing, distance } = geometryTo(poi);
  if (state.horizon && draft.sight?.visible && distance >= 150) {
    state.horizon.pois.push({ ...poi, kind: poi.kind ?? 'hill', bearing, distance, elevation: draft.sight.elevation, clearance: draft.sight.clearance });
  }
  closeSheets();
  showToast(stored
    ? `„${name}“ gespeichert, nur auf diesem Gerät.`
    : `„${name}“ gilt nur bis zum Schließen: Der Browser speichert gerade nichts (privater Modus?).`, 5_000);
}

function removeOwnTarget(poi: Peak): void {
  const id = String(poi.id);
  if (!window.confirm(`Dein Ziel „${poi.name}“ löschen?`)) return;
  ownStore.remove(id);
  state.nearbyPois = state.nearbyPois.filter((other) => String(other.id) !== id);
  if (state.horizon) state.horizon.pois = state.horizon.pois.filter((other) => String(other.id) !== id);
  if (state.target?.id === id) clearTarget();
  closeSheets();
  showToast(`„${poi.name}“ gelöscht`);
}

// ---------- interaction ----------

/** A tap on the camera image: sets an alignment anchor after "Im Bild ausrichten". */
function onTap(x: number, y: number): void {
  if (state.placing) {
    void placeAtTap(x, y);
    return;
  }
  if (!state.selectedLabel) return;
  const poi = state.horizon?.pois.find((p) => String(p.id) === state.selectedLabel);
  const sensor = currentSensorPose();
  state.selectedLabel = null;
  if (!poi || !sensor) return;
  const rect = cameraScreen.getBoundingClientRect();
  const base = applyOffset(sensor, state.autoShown);
  state.anchors = [...state.anchors, { azimuth: poi.bearing, elevation: poi.elevation, x: x - rect.left, y: y - rect.top, base, intrinsics: viewIntrinsics() }].slice(-2);
  const solved = solveOffsetFromAnchors({ heading: state.alignment.heading, pitch: state.alignment.pitch, roll: state.alignment.roll }, state.anchors);
  state.alignment = { ...state.alignment, heading: solved.heading, pitch: solved.pitch, roll: state.anchors.length >= 2 ? solved.roll : state.alignment.roll };
  state.manualConfirmed = true;
  saveAlignment();
  showToast(state.anchors.length >= 2 ? `Anker ${poi.name} gesetzt · Richtung, Neigung und Rollwinkel korrigiert` : `Anker ${poi.name} gesetzt · Richtung und Neigung korrigiert`);
}

function attachInteraction(): void {
  detachGestures = attachGestures(cameraScreen, {
    focal: () => viewIntrinsics().focal,
    onChange: (delta) => {
      state.alignment = applyGesture(state.alignment, delta);
      state.manualConfirmed = true;
    },
    onEnd: () => saveAlignment(),
    onTap,
  });
}

// ---------- lifecycle ----------

async function loadStaticData(): Promise<void> {
  if (state.regions.length === 0) [state.regions, state.places] = await Promise.all([loadRegions(), loadReferencePlaces()]);
}

async function start(demo: DemoSpot | null): Promise<void> {
  const unsupported = unsupportedBrowser();
  // iOS only asks for the motion sensors inside the tap itself, so ask before anything is awaited.
  const orientationPermission = demo || unsupported ? null : requestOrientationPermission().catch(() => false);
  startedAt = performance.now();
  landing.hidden = true;
  cameraScreen.hidden = false;
  permissionCard.hidden = false;
  permissionCard.classList.remove('error');
  permissionCard.querySelector('h2')!.textContent = 'BergFuchs richtet sich ein';
  permissionCard.querySelector('.spinner')!.textContent = '';
  state.demo = demo;
  demoCanvas.hidden = !demo;
  video.hidden = Boolean(demo);
  document.querySelector<HTMLElement>('.demo-only')!.hidden = !demo;
  const view = viewSize();
  state.alignmentKey = screenKey(view.width, view.height);
  state.alignment = demo ? defaultAlignment() : alignmentStore.load(state.alignmentKey);
  state.manualConfirmed = false;
  state.anchors = [];
  syncAlignmentInputs();
  state.running = true;
  lastFrameTime = performance.now();
  frameHandle = requestAnimationFrame(frame);
  attachInteraction();
  startAligner();
  if (DEBUG || demo) {
    debugPanel.hidden = !DEBUG;
    debugToggle.ariaExpanded = String(DEBUG);
    showDetectedInput.checked = DEBUG;
  }

  if (unsupported) {
    showError(unsupported);
    return;
  }
  try {
    await loadStaticData();
  } catch (error) {
    showError(error instanceof Error ? error.message : 'Daten konnten nicht geladen werden.');
    return;
  }

  if (demo) {
    demoHeadingInput.value = String(demo.heading);
    state.location = { lat: demo.lat, lon: demo.lon, altitude: null, accuracy: 5, altitudeAccuracy: null, timestamp: Date.now() };
    updateDeclination(state.location);
    permissionCard.hidden = true;
    setStatus(`Demo · ${demo.label}`);
    await maybeUpdateHorizon();
    return;
  }

  try {
    permissionMessage.textContent = 'Bitte erlaube jetzt Kamera, Standort und Bewegungssensoren.';
    stopLocation = watchLocation(
      (reading) => {
        state.location = reading;
        // A rough fix is plenty for the declination (it changes by ~1° per 100 km).
        updateDeclination(reading);
        void maybeUpdateHorizon();
      },
      (message) => showError(message),
    );
    const cameraPromise = startRearCamera(video);
    const allowed = await orientationPermission;
    if (!allowed) {
      throw new Error(isIos()
        ? 'Ohne „Bewegung und Ausrichtung“ kennt BergFuchs die Blickrichtung nicht. Schließe Safari ganz (vom unteren Rand nach oben wischen), öffne BergFuchs erneut und tippe bei der Frage auf „Erlauben“.'
        : 'Ohne Bewegungssensor kann BergFuchs die Blickrichtung nicht bestimmen.');
    }
    stopOrientation = watchOrientation((reading) => {
      state.orientation = reading;
      updateSmoothedPose(reading);
    }, () => state.declination ?? 0);
    cameraStream = await cameraPromise;
    permissionCard.hidden = true;
    setStatus('Live · warte auf GPS');
  } catch (error) {
    showError(error instanceof Error ? error.message : 'Die benötigten Berechtigungen fehlen.');
  }
}

function close(): void {
  state.running = false;
  cancelAnimationFrame(frameHandle);
  stopCamera(cameraStream);
  cameraStream = null;
  stopLocation();
  stopOrientation();
  detachGestures();
  alignmentWorker?.terminate();
  alignmentWorker = null;
  state.alignBusy = false;
  pendingAlign = null;
  state.location = null;
  state.orientation = null;
  state.smoothedPose = null;
  poseSmoother.reset();
  state.poseHistory = [];
  state.horizon = null;
  state.horizonAt = null;
  state.region = null;
  state.declination = null;
  state.lastAlign = null;
  state.detected = null;
  state.selectedLabel = null;
  state.nearbyPois = [];
  clearTarget();
  stopPlacing();
  closeSheets();
  autoFilter.reset();
  state.autoShown = { heading: 0, pitch: 0, roll: 0 };
  labelLayer.clear();
  cameraScreen.hidden = true;
  landing.hidden = false;
}

byId('start').addEventListener('click', () => void start(null));
// iOS: Safari clears the storage of websites after seven days without a visit, home screen apps keep it.
byId('ios-install').hidden = !(isIos() && !isStandalone());
document.querySelectorAll<HTMLButtonElement>('[data-demo]').forEach((button) => {
  button.addEventListener('click', () => void start(demoSpot(button.dataset.demo ?? null)));
});
byId('close').addEventListener('click', close);
overlay.addEventListener('click', (event) => {
  const id = (event.target as HTMLElement).closest<HTMLElement>('.peak-label')?.dataset.id;
  if (!id || id.startsWith('place-')) return;
  state.selectedLabel = null;
  openInfo(id);
});
byId('search-open').addEventListener('click', openSearch);
byId('search-close').addEventListener('click', closeSheets);
byId('info-close').addEventListener('click', closeSheets);
byId('search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  window.clearTimeout(searchTimer);
  renderSearch(searchInput.value);
  if (searchInput.value.trim() && searchShown[0]) pickResult(searchShown[0].poi);
  else searchInput.blur();
});
searchInput.addEventListener('input', () => {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => renderSearch(searchInput.value), 120);
});
byId('target-chip').addEventListener('click', () => { if (state.target) openInfo(state.target.id); });
ownAddButton.addEventListener('click', () => startPlacing(nameFromQuery(searchInput.value)));
byId('place-here').addEventListener('click', () => void placeHere());
byId('place-cancel').addEventListener('click', stopPlacing);
byId('own-close').addEventListener('click', closeSheets);
byId('own-form').addEventListener('submit', (event) => {
  event.preventDefault();
  saveOwnTarget();
});
byId('own-retry').addEventListener('click', () => {
  const name = cleanName(ownNameInput.value);
  closeSheets();
  startPlacing(name);
});
byId('target-clear').addEventListener('click', clearTarget);
window.addEventListener('popstate', () => {
  if (!sheetInHistory) return;
  sheetInHistory = false;
  hideSheets();
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && (!infoSheet.hidden || !searchSheet.hidden || !ownSheet.hidden)) closeSheets();
  else if (event.key === 'Escape' && state.placing) stopPlacing();
});
debugToggle.addEventListener('click', () => {
  debugPanel.hidden = !debugPanel.hidden;
  debugToggle.ariaExpanded = String(!debugPanel.hidden);
});
offsetInput.addEventListener('input', () => { state.alignment = { ...state.alignment, heading: Number(offsetInput.value) }; state.manualConfirmed = true; persistAlignment(); });
pitchInput.addEventListener('input', () => { state.alignment = { ...state.alignment, pitch: Number(pitchInput.value) }; state.manualConfirmed = true; persistAlignment(); });
fovInput.addEventListener('input', () => { state.alignment = { ...state.alignment, fov: Number(fovInput.value) }; persistAlignment(); });
autoAlignInput.addEventListener('change', () => { if (!autoAlignInput.checked) { autoFilter.reset(); state.lastAlign = null; } });
simulateErrorInput.addEventListener('change', () => { autoFilter.reset(); state.lastAlign = null; });
byId('reset-alignment').addEventListener('click', () => {
  state.alignment = { ...defaultAlignment(), fov: state.alignment.fov };
  state.anchors = [];
  state.manualConfirmed = false;
  autoFilter.reset();
  saveAlignment();
  showToast('Ausrichtung zurückgesetzt');
});
byId('save-offline').addEventListener('click', () => void saveOffline());
byId('save-measurement').addEventListener('click', async () => {
  const sensor = currentSensorPose();
  const size = sourceSize();
  const result = await exportMeasurement({
    demo: state.demo?.id ?? null,
    region: state.region?.id ?? null,
    location: state.location,
    orientation: state.orientation,
    sensorPose: sensor,
    effectivePose: sensor ? effectivePose(sensor) : null,
    manualAlignment: state.alignment,
    autoOffset: autoFilter.offset,
    autoLocked: autoFilter.isLocked(performance.now()),
    lastAlignment: state.lastAlign,
    anchors: state.anchors.map(({ azimuth, elevation, x, y, base }) => ({ azimuth, elevation, x, y, base })),
    view: viewSize(),
    video: size,
    screenAngle: screen.orientation?.angle ?? null,
    groundHeight: state.horizon?.horizon.groundHeight ?? null,
  }, state.demo ? demoCanvas : video, state.demo ? demoCanvas.width : size.width, state.demo ? demoCanvas.height : size.height);
  showToast(result === 'shared' ? 'Messpunkt geteilt' : 'Messpunkt heruntergeladen');
});
window.addEventListener('resize', () => {
  if (!state.running) return;
  const view = viewSize();
  const key = screenKey(view.width, view.height);
  if (key !== state.alignmentKey && !state.demo) {
    state.alignmentKey = key;
    state.alignment = alignmentStore.load(key);
    syncAlignmentInputs();
  }
});

const demoParam = params.get('demo');
if (demoParam) void start(demoSpot(demoParam));
registerSW({ immediate: true });
