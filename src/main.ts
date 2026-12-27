import { BALDENEY_DEMO_ID } from './flight/baldeneyDemo';
import { initMemories } from './memories/gallery';
import { getMemory } from './memories/store';
import type { SavedFilmDraft } from './memories/drafts';
import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { APP_MARKUP } from './app/markup';
import { demoSpot, type DemoSpot } from './app/demoSpots';
import { EXAMPLE_FILMS } from './app/exampleFilms';
import { createLandingTourPreview } from './app/landingTourPreview';
import { shareOrDownload } from './app/shareFile';
import { playBuffered } from './app/videoPlayback';
import { initFilmChooser } from './film/chooser';
import { Film } from './film/film';
import { initAbout } from './app/about';
import { initFoxTheme } from './app/foxTheme';
import { initLanguage } from './app/i18n';
import { initFarbwelt } from './app/theme';
import { initHeroPreviews, initHeroScene, setHeroPlace } from './app/heroScene';
import { exportMeasurement } from './app/measurement';
import { isAndroid, isIos, isStandalone, unsupportedBrowser } from './app/platform';
import { startRearCamera, stopCamera } from './camera/camera';
import { CameraPower, type CameraPauseReason } from './camera/cameraPower';
import { ScreenWake } from './app/screenWake';
import { normalizeDegrees, signedAngleDifference } from './geo/angles';
import { haversineDistance } from './geo/distance';
import { nearbyPlaces } from './places/filterPlaces';
import { loadReferencePlaces } from './places/loadPlaces';
import { initialBearing } from './geo/bearing';
import { OffsetFilter, type Offset } from './registration/offsetFilter';
import type { AlignResult } from './registration/aligner';
import { solveOffsetFromAnchors, type TimedAnchor } from './render/anchors';
import { labelBoxes, labelPriority, LabelLayer, layoutLabels, type LabelCandidate, type PlacedLabel } from './render/labels';
import { coverRadius, drawMap, hitAt, mapOrigin, PLACE_MAX_MPP, type MapFrame, type MapHit, type MapPoi, type ReliefLayer } from './render/mapView';
import { MapStyleControl } from './render/mapStyle';
import { coverIntrinsics, focalFromLongSideFov, project, unproject, viewFov, type Intrinsics, type Pose } from './render/projection';
import { DEFAULT_OVERLAY_STYLE, drawDemoLandscape, drawRidgeOverlay, type LineMode } from './render/ridgeOverlay';
import { watchLocation, type LocationReading } from './sensors/location';
import { requestOrientationPermission, watchOrientation } from './sensors/orientation';
import { OneEuroFilter, PoseSmoother } from './sensors/fusion';
import { declinationAt } from './sensors/wmm';
import { HorizonClient, type HorizonResult, type Inspection, type Located } from './terrain/horizonClient';
import { fromLocal } from './terrain/reliefMap';
import { apparentElevation } from './terrain/geodesy';
import { skylineAt } from './terrain/horizonProfile';
import { loadRegions, regionFor, type RegionInfo } from './terrain/regions';
import { poiTilesAround } from './peaks/loadPeaks';
import { saveForOffline, keepStorage, offlinePlan, spotsAlong, TOUR_SPOT_SPACING, type OfflinePlan } from './app/offline';
import { TourGeometry } from './tour/tour';
import { cleanName, newOwnTargetId, OwnTargetStore, ownTargetToPeak, parseOwnTargets, type OwnTarget } from './peaks/ownTargets';
import { hasShared, type SharedTarget } from './share/shareLink';
import { TransferUi } from './share/transferUi';
import { DESK_HASH, DeskView } from './desk/deskView';
import type { Tour } from './tour/tour';
import { nameFromQuery, searchPois } from './search/fuzzy';
import type { OrientationReading, Peak, Place, ReferencePlace } from './types';
import { compassPoint, describeSight, formatDistance, formatNumber, KIND_NAME, turnHint } from './ui/describe';
import { renderInfo, renderResults, setResultVisibility, type InfoView, type ResultView, type Sight } from './ui/sheets';
import { openNavi } from './ui/naviDialog';
import { AlignmentStore, applyGesture, applyOffset, attachGestures, defaultAlignment, screenKey, type Alignment } from './ui/manualAlign';
import type { AlignmentRequest, AlignmentResponse } from './vision/alignment.worker';
import { TourUi } from './tour/tourUi';
import { sightSamples, type SightSamples } from './tour/tourSight';
import { drawTourInCamera } from './render/tourCamera';
import type { PathSight } from './terrain/pathSight';
import { bikeLines, directionText, speedText, voiceButton } from './tour/bike';
import { RideUi } from './tour/rideUi';
import { CourseTracker } from './sensors/course';
import { SkyBar } from './sky/skyBar';
import { ridgeSummits, SkyModel, type SkySnapshot } from './sky/skyModel';
import type { RidgeSummit } from './sky/skyEvents';
import { drawSkyInCamera } from './render/skyLayer';
import { loadCatalog, starStyle, type SkyCatalog, type StarStyle } from './sky/stars';
import { NightSkyModel, planetSentence, skyObject, type NightSky } from './sky/nightSky';
import { applyNightLight, NightControls } from './sky/nightSettings';
import { sunElevation } from './sky/sun';
import { drawStarsInCamera, hitSkyTarget, type ScreenBox, type SkyTarget } from './render/starLayer';
import { AREA_WITH_BORDER, IN_AREA } from './terrain/coverageArea';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('App root missing.');
app.innerHTML = APP_MARKUP;
initFarbwelt();
initFoxTheme();
initLanguage();
initHeroScene();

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
const freezeCanvas = byId<HTMLCanvasElement>('camera-freeze');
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
const tourSheet = byId<HTMLElement>('tour-sheet');
const tourBar = byId<HTMLElement>('tour-bar');
const mapCanvas = byId<HTMLCanvasElement>('map-canvas');
const mapToggle = byId<HTMLButtonElement>('map-toggle');
const cameraHeader = cameraScreen.querySelector<HTMLElement>('.camera-header')!;
const cameraFooter = cameraScreen.querySelector<HTMLElement>('.camera-footer')!;

const labelLayer = new LabelLayer(overlay);
const alignmentStore = new AlignmentStore();
const autoFilter = new OffsetFilter();
const poseSmoother = new PoseSmoother();
const ownStore = new OwnTargetStore();
// Tours from GPX files: bar, sheet and the line on the map (src/tour).
const tours = new TourUi({
  showToast, showSheet, closeSheets, onLayout: () => undefined, planOffline: planTourOffline, startBike: () => setBike(true),
  shareTour: (tour) => transfer.sendTour(tour),
  scanCode: () => transfer.scan(),
  viewTour: (tour) => openDesk(tour),
  flyTour: (tour) => void openFlight(true, tour.id),
  exploreTour: (tour) => void openFlight(true, tour.id, { startInOverview: true }),
  designMug: (tour) => void landingTourPreview.openMug(tour),
  voiceChanged: (on) => showVoiceButton(on),
  toursChanged: (loaded, message) => {
    void landingTourPreview.refresh();
    desk.refreshTours();
    if (!desk.open) return;
    if (loaded) desk.show(loaded);
    else if (message) desk.note(message);
  },
}, cameraScreen, isAndroid());
// The tour on the computer: large map, height profile, panorama from any point (src/desk).
const desk = new DeskView({
  regions: async () => {
    await loadStaticData();
    return state.regions;
  },
  ownPeaks: () => ownStore.list().map(ownTargetToPeak),
  tours: () => tours.store.list(),
  tour: (id) => tours.store.get(id),
  select: (id) => tours.select(id),
  loadFile: () => byId<HTMLInputElement>('tour-file').click(),
  share: (tour) => transfer.sendTour(tour),
  fly: (tour) => void openFlight(true, tour.id),
  leave: leaveDesk,
});
// Passing tours and own targets on by QR code, link or file, and the scanner (src/share).
const transfer = new TransferUi({
  holdCamera,
  takeTour: (tour) => tours.addShared(tour),
  takeTargets: takeSharedTargets,
  importFile: (file) => void importReceivedFile(file),
  report,
});
/** The QR scanner has the camera; the live view waits. */
let scanHold = false;
const bikePanel = byId<HTMLElement>('bike-panel');
const bikeMapStyle = new MapStyleControl(byId('bike-map-style'), () => undefined);
let bikeOnly = false;
let viewSession = 0;
let cameraSession: AbortController | null = null;
// Bike mode: speed and direction of travel from GPS.
const courseTracker = new CourseTracker();
// Sun and moon (switch under ⚙): the bar with the time slider, and the positions for camera and map.
const skyBar = new SkyBar();
const skyModel = new SkyModel();
let skyShown: SkySnapshot | null = null;
let skySummits: { pois: HorizonResult['pois']; summits: RidgeSummit[] } | null = null;
// Stars (switch „✨ Sterne“ under ⚙, „Ab Dämmerung“ unless chosen otherwise) and the red night light.
const nightControls = new NightControls(byId<HTMLSelectElement>('star-mode'), byId<HTMLInputElement>('night-light'));
applyNightLight(nightControls.nightLight);
const nightModel = new NightSkyModel();
let starCatalog: SkyCatalog | null = null;
let starCatalogLoading = false;
let nightShown: { sky: NightSky; style: StarStyle; sunNow: number } | null = null;
/** What can be tapped in the sky (moon, planets, bright stars), as drawn in the last frame. */
let skyTargets: SkyTarget[] = [];
let nightHintShown = false;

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
  /** What the screen shows: the camera with labels, or the relief map (phone lying flat). */
  view: ViewMode;
  /** Chosen with the button; cleared when the phone is tilted across the threshold. */
  viewChoice: ViewMode | null;
  /** Half the shorter screen side on the map, in metres. */
  mapRadius: number;
  /** Smoothed direction of the screen top (sensor, before corrections); null until known. */
  mapHeading: number | null;
  /** Bike mode: map fixed, camera off, large panel. */
  bike: boolean;
  /** Bike mode: the shown direction of travel from GPS, eased; null while it does not count. */
  bikeHeading: number | null;
}

type ViewMode = 'camera' | 'map';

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
  view: 'camera',
  viewChoice: null,
  mapRadius: 4_000,
  mapHeading: null,
  bike: false,
  bikeHeading: null,
};

let horizonClient: HorizonClient | null = null;
let alignmentWorker: Worker | null = null;
let alignmentRequestId = 0;
let cameraStream: MediaStream | null = null;
// Battery and heat: the camera sleeps in the map, in the background and after a long rest.
const cameraPower = new CameraPower();
let cameraReady = false;
let cameraPaused: CameraPauseReason | null = null;
let cameraStarting = false;
let cameraRetryAt = 0;
let cameraFailShown = false;
let lastVideoSize: { width: number; height: number } | null = null;
// The hint only in live use: in the desk demo and the film it would cover the speech bubbles.
const screenWake = new ScreenWake((problem) => state.demo ? undefined : showToast(problem === 'unsupported'
  ? 'Dieser Browser kann den Bildschirm nicht wach halten. Er geht nach der eingestellten Zeit aus.'
  : 'Der Bildschirm kann ausgehen: Das Handy erlaubt gerade kein Wachhalten, etwa im Energiesparmodus.', 6_000));
let stopLocation: () => void = () => undefined;
/** The card shows a location error that a later fix clears (not a denied permission). */
let locationLapse = false;
let stopOrientation: () => void = () => undefined;
let detachGestures: () => void = () => undefined;
let frameHandle = 0;
let toastTimer = 0;
/** When the live view was started, for hints that only make sense after a while. */
let startedAt = 0;
const captureCanvas = document.createElement('canvas');
/** The active tour seen from where you are (camera image), and what was asked for last. */
let tourSight: { id: string; samples: SightSamples; sight: PathSight | null; ms: number } | null = null;
let tourSightAsked: { id: string; horizon: HorizonResult; at: { lat: number; lon: number }; time: number } | null = null;
let tourSightPending = false;
const mapHeadingFilter = new OneEuroFilter(0.8, 0.15, 1, 360);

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
  // While the camera sleeps the geometry of its last image stays, so labels do not jump.
  if (!state.demo && video.videoWidth > 0) lastVideoSize = { width: video.videoWidth, height: video.videoHeight };
  if (!state.demo && lastVideoSize) return lastVideoSize;
  return viewSize();
}

// ---------- camera power ----------

/** Switches the camera off in the map, in the background and after a long rest, and on again. */
function syncCamera(now: number): void {
  if (state.demo || !cameraReady || !state.running) return;
  const power = cameraPower.pauseReason(now, state.view, document.hidden, state.bike);
  const reason = scanHold ? 'scan' : power;
  if (reason) {
    if (cameraStream) pauseCamera(reason);
    else if (cameraPaused) cameraPaused = reason;
    return;
  }
  if (!cameraStream && !cameraStarting && now >= cameraRetryAt) void resumeCamera();
}

/** The QR scanner needs the back camera: the live view lets go of it at once, and takes it back after. */
function holdCamera(hold: boolean): void {
  scanHold = hold;
  if (hold && cameraStream) pauseCamera('scan');
}

/** A message where the user is: a hint in the live view, the tour line on the start page. */
function report(text: string): void {
  if (state.running) showToast(text, 7_000);
  else tours.note(text);
}

function pauseCamera(reason: CameraPauseReason): void {
  // In the map the image is hidden anyway; otherwise the last image stays until the camera is back.
  if (reason !== 'map' && video.readyState >= 2 && video.videoWidth > 0) {
    freezeCanvas.width = video.videoWidth;
    freezeCanvas.height = video.videoHeight;
    freezeCanvas.getContext('2d')?.drawImage(video, 0, 0);
    freezeCanvas.hidden = false;
  }
  stopCamera(cameraStream);
  cameraStream = null;
  cameraPaused = reason;
  state.alignBusy = false;
  pendingAlign = null;
  if (reason === 'still') showToast('Kamera pausiert, um Akku zu sparen. Bewege das Handy oder tippe, dann geht es weiter.', 6_000);
}

async function resumeCamera(): Promise<void> {
  const session = cameraSession;
  if (!session) return;
  cameraStarting = true;
  try {
    const stream = await startRearCamera(video, session.signal);
    if (session.signal.aborted || !state.running || !cameraReady || scanHold) {
      stopCamera(stream);
      return;
    }
    cameraStream = stream;
    cameraPaused = null;
    cameraFailShown = false;
    const showLive = (): void => { freezeCanvas.hidden = true; };
    if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(showLive);
    else window.setTimeout(showLive, 200);
  } catch {
    if (session.signal.aborted) return;
    cameraRetryAt = performance.now() + 5_000;
    if (!cameraFailShown) showToast('Die Kamera startet gerade nicht. BergFuchs versucht es in ein paar Sekunden noch einmal.', 5_000);
    cameraFailShown = true;
  } finally {
    if (cameraSession === session) cameraStarting = false;
  }
}

function cameraLabel(): string {
  if (state.demo) return 'Demo';
  if (cameraStream) return 'an';
  if (cameraStarting) return 'startet';
  return cameraPaused ? `aus (${{ map: 'Karte', background: 'Hintergrund', still: 'Ruhe', scan: 'Scanner' }[cameraPaused]})` : '–';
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
  const now = performance.now();
  if (reading.mapHeading != null) state.mapHeading = mapHeadingFilter.filter(reading.mapHeading, now);
  if (reading.heading === null || reading.pitch === null || reading.roll === null) return;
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
  // The night sky ships with the app (public/data/sky.json); details on lizenz.html.
  items.push(
    { text: 'Sterne: HYG-Datenbank v4.4, David Nash (CC BY-SA 4.0), Auszug', url: 'https://codeberg.org/astronexus/hyg' },
    { text: 'Sternbilder: d3-celestial, © 2015 Olaf Frohn (BSD-3-Clause)', url: 'https://github.com/ofrohn/d3-celestial' },
    { text: 'Planeten: Bahnelemente von E. M. Standish, JPL', url: 'https://ssd.jpl.nasa.gov/planets/approx_pos.html' },
  );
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
 * Fetches every terrain, label and place-name tile the current location needs, so the service worker
 * keeps them for use without network, e.g. before a hike (src/app/offline.ts).
 */
async function saveOffline(): Promise<void> {
  const region = state.region;
  const location = state.horizonAt ?? state.location;
  const plan = region && location ? offlinePlan(region, [location]) : null;
  if (!plan) {
    showToast('Erst den Standort bestimmen, dann speichern.');
    return;
  }
  void keepStorage();
  showToast(`Offline speichern … 0/${plan.urls.length}`);
  try {
    const result = await saveForOffline(plan.urls, (done, total) => { if (done % 25 === 0) showToast(`Offline speichern … ${done}/${total}`); });
    showToast(result.failed ? `${result.failed} von ${result.files} Dateien fehlen, bitte mit Netz wiederholen.` : `Umgebung offline gespeichert · ${result.files} Dateien, ${(result.bytes / 1e6).toFixed(1)} MB`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Die Offline-Dateien konnten nicht gespeichert werden.');
  }
}

/** The files a tour needs without network: spots every kilometre, each with the full far view if it fits. */
async function planTourOffline(tour: TourGeometry): Promise<OfflinePlan | string> {
  try {
    await loadStaticData();
  } catch {
    return 'Die Übersicht der Daten ließ sich nicht laden. Bitte mit Netz noch einmal versuchen.';
  }
  const spots = spotsAlong(tour.length, (along) => tour.at(along));
  if (tour.sections.length > 1) {
    for (const { first, last } of tour.sections) spots.push(tour.points[first], tour.points[last]);
  }
  const region = spots.map((spot) => regionFor(state.regions, spot)).find((found) => found !== null);
  if (!region) return 'Die Tour liegt außerhalb des Gebiets, für das BergFuchs Höhendaten hat.';
  return offlinePlan(region, spots, TOUR_SPOT_SPACING)
    ?? `Die Tour ist zu lang, um sie auf einmal offline zu speichern (${formatDistance(tour.length)}). Lade sie in Etappen als eigene Touren.`;
}

/**
 * Asks the worker how the active tour lies in the terrain: for each new horizon or tour, and when
 * you have walked on (the near part of the line must start at your feet).
 */
function refreshTourSight(now: number): void {
  const active = tours.cameraTour();
  if (!active) tourSight = null;
  const horizon = state.horizon;
  const here = state.location ?? state.horizonAt;
  if (!active || !here || !horizon || !horizonClient || tourSightPending) return;
  const last = tourSightAsked;
  if (last && last.id === active.id && last.horizon === horizon && (haversineDistance(last.at, here) < 15 || now - last.time < 1_500)) return;
  const at = { lat: here.lat, lon: here.lon };
  tourSightAsked = { id: active.id, horizon, at, time: now };
  const samples = sightSamples(active.geometry, at);
  if (!samples.count) {
    tourSight = { id: active.id, samples, sight: null, ms: 0 };
    return;
  }
  tourSightPending = true;
  horizonClient.pathSight(at, samples.lat, samples.lon)
    .then((result) => {
      if (state.running) tourSight = { id: active.id, samples, sight: result.sight, ms: result.ms };
    })
    .catch(() => { tourSightAsked = null; })
    .finally(() => { tourSightPending = false; });
}

function drawCameraTour(ctx: CanvasRenderingContext2D, pose: Pose, intrinsics: Intrinsics, width: number, height: number): void {
  const active = tours.cameraTour();
  const sight = tourSight;
  if (!active || !sight?.sight || sight.id !== active.id) return;
  drawTourInCamera(ctx, { along: sight.samples.along, start: sight.samples.start, ...sight.sight, done: active.done }, pose, intrinsics, width, height);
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
  if (!state.demo && !cameraStream) return;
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

function updateLabels(pose: Pose, intrinsics: Intrinsics, width: number, height: number): PlacedLabel[] {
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
  return placed;
}

/** Sun and moon for the place and the chosen time; null while switched off or without a place. */
function currentSky(): SkySnapshot | null {
  // Films hide sun and moon, except the film about them.
  const body = document.body.classList;
  if (!skyBar.enabled || (body.contains('film-running') && !body.contains('film-sky'))) return null;
  const here = state.location ?? state.horizonAt;
  if (!here) return null;
  const pois = state.horizon?.pois ?? [];
  if (skySummits?.pois !== pois) skySummits = { pois, summits: ridgeSummits(pois) };
  const height = state.horizon?.horizon.observerHeight ?? state.location?.altitude ?? 0;
  return skyModel.snapshot({ observer: { lat: here.lat, lon: here.lon, height }, profile: state.horizon?.horizon ?? null, summits: skySummits.summits }, skyBar.time());
}

/** Where a direction in the sky lies in the camera picture (viewport pixels), for the films; null outside of it. */
function filmSkyPoint(azimuth: number, elevation: number): { x: number; y: number } | null {
  const sensor = currentSensorPose();
  if (!sensor || state.view === 'map') return null;
  const { width, height } = viewSize();
  const p = project(effectivePose(sensor), viewIntrinsics(), azimuth, elevation);
  if (!p.inFront || p.x < 0 || p.x > width || p.y < 0 || p.y > height) return null;
  const rect = cameraScreen.getBoundingClientRect();
  return { x: rect.left + p.x, y: rect.top + p.y };
}

/** Where a point of the sky would be once the desk demo looks towards `azimuth` (its pitch follows the ridge there). */
function filmSkyPointFacing(azimuth: number, elevation: number): { x: number; y: number } | null {
  if (!state.demo || state.view === 'map') return null;
  const skyline = state.horizon ? skylineAt(state.horizon.horizon, azimuth) : 0;
  const pose = effectivePose({ heading: azimuth, pitch: Number.isFinite(skyline) ? skyline - 3 : 0, roll: 0 });
  const { width, height } = viewSize();
  const p = project(pose, viewIntrinsics(), azimuth, elevation);
  if (!p.inFront || p.x < 0 || p.x > width || p.y < 0 || p.y > height) return null;
  const rect = cameraScreen.getBoundingClientRect();
  return { x: rect.left + p.x, y: rect.top + p.y };
}

/** The stars for the place and the chosen time; null while switched off, by day („Ab Dämmerung“) or still loading. */
function currentNight(): { sky: NightSky; style: StarStyle; sunNow: number } | null {
  const body = document.body.classList;
  if (nightControls.mode === 'off' || (body.contains('film-running') && !body.contains('film-stars'))) return null;
  const here = state.location ?? state.horizonAt;
  if (!here) return null;
  if (!starCatalog) {
    if (!starCatalogLoading) {
      starCatalogLoading = true;
      loadCatalog().then((catalog) => { starCatalog = catalog; }).catch(() => undefined).finally(() => { starCatalogLoading = false; });
    }
    return null;
  }
  const height = state.horizon?.horizon.observerHeight ?? state.location?.altitude ?? 0;
  const sky = nightModel.snapshot(starCatalog, { observer: { lat: here.lat, lon: here.lon, height }, profile: state.horizon?.horizon ?? null }, skyBar.time());
  // The camera shows the real sky: with the slider at another hour its light decides the drawing.
  // The desk demo paints its sky for the slider's time (with sun and moon on), so the stars follow that.
  const sunNow = skyBar.live || (state.demo && skyBar.enabled) ? sky.sun.elevation : sunElevation(new Date(), here.lat, here.lon);
  const style = starStyle(nightControls.mode, sky.sun.elevation, sunNow);
  return style.show ? { sky, style, sunNow } : null;
}

/** The planets line of the sky bar while stars are shown. */
function starLine(night: { sky: NightSky; style: StarStyle; sunNow: number } | null): { text: string; hint: string } | null {
  if (!night) return null;
  const text = planetSentence(night.sky, night.style.magnitude) ?? 'Kein heller Planet über dem Grat';
  const hint = !skyBar.live
    ? 'Sterne und Planeten zur gewählten Uhrzeit'
    : night.sunNow < -6
      ? 'Ausrichten: Mond, Planet oder hellen Stern antippen, dann seine echte Stelle im Bild'
      : 'Bei Tag nur die hellen Sterne, mit dunklem Rand';
  return { text, hint };
}

/** Fills the sky bar and keeps room for it (map labels, toast). */
function renderSkyBar(sky: SkySnapshot | null): void {
  const visible = Boolean(sky) && !state.bike && !state.placing;
  skyBar.render(visible, sky, starLine(nightShown));
  cameraScreen.classList.toggle('sky-on', visible);
  const height = `${Math.round(skyBar.height)}px`;
  if (cameraScreen.style.getPropertyValue('--sky-height') !== height) cameraScreen.style.setProperty('--sky-height', height);
}

function screenFont(): string {
  return (mapFont ||= getComputedStyle(cameraScreen).fontFamily);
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

  updateView();
  // In the demo the position is made up: the tour bar follows it, but nothing is said.
  tours.update(state.location, false, Boolean(state.demo));
  refreshTourSight(now);
  cameraPower.notePose(now, currentSensorPose());
  syncCamera(now);
  skyShown = currentSky();
  nightShown = currentNight();
  renderSkyBar(skyShown);
  if (state.view === 'map') {
    drawMapView();
    updateBikePanel();
    updateBanner();
    if (!debugPanel.hidden && Math.floor(now / 250) !== Math.floor((now - dt) / 250)) renderDebug(now);
    return;
  }

  const { width, height } = viewSize();
  const intrinsics = viewIntrinsics();
  const sensor = currentSensorPose();

  if (state.demo) {
    const ctx = resizeCanvas(demoCanvas, width, height);
    const truth = demoTruthPose();
    // With sun and moon on, the painted sky follows the slider: dark when it stands at night.
    if (state.horizon && truth) drawDemoLandscape(ctx, state.horizon.horizon, truth, intrinsics, width, height, skyShown?.sun.elevation ?? null);
  }

  const ctx = resizeCanvas(ridgeCanvas, width, height);
  let visible = 0;
  skyTargets = [];
  if (sensor) {
    const pose = effectivePose(sensor);
    // The summit names are laid out first: names in the sky keep clear of them.
    const placed = updateLabels(pose, intrinsics, width, height);
    visible = placed.filter((label) => !label.id.startsWith('place-')).length;
    // Stars, then sun and moon: the ridge line and the tour lie over them, the summit names over all.
    if (nightShown) {
      const obstacles: ScreenBox[] = labelBoxes(placed);
      skyTargets = drawStarsInCamera(ctx, nightShown.sky, nightShown.style, pose, intrinsics, width, height, screenFont(), { obstacles, drawMoon: !skyShown });
      offerNightAnchor();
    }
    if (skyShown) drawSkyInCamera(ctx, skyShown, pose, intrinsics, width, height, screenFont());
    if (state.horizon) {
      drawRidgeOverlay(ctx, state.horizon.horizon, pose, intrinsics, width, height, lineMode(now), { ...DEFAULT_OVERLAY_STYLE, alpha: Number(alphaInput.value), ridgeAlpha: Number(alphaInput.value) * 0.62 });
      drawCameraTour(ctx, pose, intrinsics, width, height);
      drawDetectedSkyline(ctx, intrinsics, pose);
    }
    updateTarget(pose, intrinsics, width, height);
    tours.pointArrow(pose.heading);
    byId('heading-chip').textContent = `${Math.round(pose.heading)}°`;
  } else {
    labelLayer.clear();
    targetArrow.hidden = true;
    tours.pointArrow(null);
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
    if (state.location && !regionFor(state.regions, state.location)) message = `Hier gibt es noch keine Höhendaten. BergFuchs kennt bisher ${AREA_WITH_BORDER}.`;
    else if (state.horizonError) message = `Höhendaten: ${state.horizonError}`;
    else if (!state.bike && reading?.source === 'relative-orientation') message = 'Dieser Browser liefert keinen absoluten Kompass. Probiere Chrome (Android) oder Safari (iOS).';
    else if (state.bikeHeading === null && reading?.needsCalibration) message = 'Kompass ungenau: Bewege das Handy ein paarmal in Form einer Acht.';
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
  byId('perf-value').textContent = `${t ? `${(t.load + t.horizon + t.pois).toFixed(0)} ms` : state.horizonPending ? 'rechnet …' : '–'} · ${state.fps.toFixed(0)} fps${tourSight?.sight ? ` · Tour ${tourSight.samples.count} P. ${tourSight.ms.toFixed(0)} ms` : ''}`;
  byId('camera-value').textContent = `${cameraLabel()}${screenWake.active ? ' · Bildschirm bleibt an' : ''}`;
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

// ---------- map (phone lying flat) ----------

/** Tilt (camera pitch, degrees) below which the map appears, and above which the camera returns. */
const MAP_BELOW = -50;
const CAMERA_ABOVE = -40;
const MAP_RADIUS_RANGE: [number, number] = [300, 40_000];
let bikeMapRadius = 1_000;
const MAP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4Z"/><path d="M9 4v13.5M15 6.5V20"/></svg>';
const CAMERA_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 8h3.5l2-3h6l2 3h3.5v11.5h-17Z"/><circle cx="12" cy="13.5" r="3.6"/></svg>';

/** View chosen by the tilt alone (with hysteresis around 45°). */
let tiltView: ViewMode = 'camera';
let relief: (ReliefLayer & { lightAzimuth: number }) | null = null;
let reliefPending = false;
/** Place names of the tiles around the map view, and which tiles they are. */
let mapPlaces: Place[] = [];
let mapPlacesKey = '';
let mapPlacesPending = false;
let mapHits: MapHit[] = [];
let mapHintShown = false;
let mapFont = '';

function updateView(): void {
  const pitch = state.demo ? null : state.orientation?.pitch ?? null;
  if (pitch !== null) {
    const tilt: ViewMode = tiltView === 'camera' ? (pitch < MAP_BELOW ? 'map' : 'camera') : (pitch > CAMERA_ABOVE ? 'camera' : 'map');
    if (tilt !== tiltView) {
      tiltView = tilt;
      state.viewChoice = null;
    }
  }
  // On the handlebar the tilt changes all the time: the map stays.
  setView(state.bike ? 'map' : state.viewChoice ?? tiltView);
}

/** Bike mode on or off: the map stays whatever the tilt, the camera goes off at once, a large panel. */
function setBike(on: boolean): void {
  if (state.bike === on) return;
  state.bike = on;
  state.bikeHeading = null;
  cameraScreen.classList.toggle('bike-mode', on);
  bikePanel.hidden = !on;
  bikeMapStyle.element.hidden = !on;
  if (on) {
    bikeMapStyle.open();
    // The tap on „Fahrradmodus“ lets the announcements speak later on iOS.
    tours.voice.unlock();
    showVoiceButton(tours.voice.settings.voice);
    byId('ride-recorder').hidden = Boolean(state.demo);
    if (!state.demo) ride.updateLocation(state.location);
    closeSheets();
    stopPlacing();
    mapHintShown = true;
  } else {
    bikeMapStyle.stop();
    ride.pause();
    ride.updateLocation(null);
    state.viewChoice = null;
  }
  updateView();
  bikeShown = '';
  updateBikePanel();
}

let bikeShown = '';
let bikeArrowShown = '';

function showVoiceButton(on: boolean): void {
  const button = byId('bike-voice');
  const { text, label } = voiceButton(on);
  button.textContent = text;
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-pressed', String(on));
}

function updateBikePanel(): void {
  if (!state.bike) return;
  // The arrow to the way on, large, relative to the top of the map (the direction of travel while riding).
  const angle = tours.angle;
  const arrowKey = angle === null ? '' : String(Math.round(angle / 2) * 2);
  if (arrowKey !== bikeArrowShown) {
    bikeArrowShown = arrowKey;
    const arrow = byId('bike-arrow');
    arrow.hidden = angle === null;
    if (angle !== null) arrow.style.transform = `rotate(${arrowKey}deg)`;
  }
  const course = tours.courseState;
  bikePanel.classList.toggle('warn', course === 'off' || course === 'wrong-way');
  const { main, sub } = bikeLines(tours.text || null);
  const speed = speedText(state.demo ? null : courseTracker.speed(Date.now()));
  const compass = state.mapHeading !== null || (!bikeOnly && currentSensorPose() !== null);
  const direction = directionText(state.bikeHeading !== null, compass);
  const key = `${main}|${sub}|${speed}|${direction}`;
  if (key === bikeShown) return;
  bikeShown = key;
  byId('bike-main').textContent = main;
  byId('bike-sub').textContent = sub;
  byId('bike-speed').textContent = speed;
  byId('bike-direction').textContent = direction;
}

/** The map is drawn larger in bike mode: names, symbols and the tour line, readable at arm's length. */
function mapScale(): number {
  return state.bike ? 1.3 : 1;
}

function setView(view: ViewMode): void {
  if (view === state.view) return;
  state.view = view;
  const map = view === 'map';
  cameraScreen.classList.toggle('map-mode', map);
  mapCanvas.hidden = !map;
  mapToggle.setAttribute('aria-pressed', String(map));
  mapToggle.setAttribute('aria-label', map ? 'Kamera zeigen' : 'Karte zeigen');
  mapToggle.innerHTML = map ? CAMERA_ICON : MAP_ICON;
  if (state.target) state.target.hint = '';
  if (state.placing) byId('place-text').textContent = placingText(state.placing.name);
  if (map) {
    labelLayer.clear();
    targetArrow.hidden = true;
    state.selectedLabel = null;
    byId('visible-count').textContent = 'Karte';
    if (!state.demo && !mapHintShown) {
      mapHintShown = true;
      showToast('Karte in Blickrichtung. Die Kamera geht dabei aus und spart Akku. Richtest du das Handy wieder auf, kommt sie zurück.', 5_500);
    }
  }
}

/** Direction at the top of the map, with the same corrections as the camera (manual and automatic). */
function currentMapHeading(): number | null {
  // Riding: the direction of travel from GPS, eased so the map turns smoothly between fixes.
  const course = state.bike && !state.demo ? courseTracker.course(Date.now()) : null;
  if (course !== null) {
    state.bikeHeading = state.bikeHeading === null ? course : normalizeDegrees(state.bikeHeading + signedAngleDifference(course, state.bikeHeading) * 0.08);
    return state.bikeHeading;
  }
  state.bikeHeading = null;
  if (bikeOnly) return state.mapHeading ?? 0;
  const sensor = currentSensorPose();
  if (state.demo || state.mapHeading === null) return sensor ? effectivePose(sensor).heading : state.bike ? 0 : null;
  return normalizeDegrees(state.mapHeading + state.alignment.heading + state.autoShown.heading);
}

function currentMapFrame(): MapFrame | null {
  const location = state.location;
  const heading = currentMapHeading();
  if (!location || heading === null) return null;
  const scale = mapScale();
  const view = viewSize();
  const width = view.width / scale;
  const height = view.height / scale;
  const origin = mapOrigin(width, height);
  const screenTop = cameraScreen.getBoundingClientRect().top;
  const below = (element: HTMLElement) => (element.hidden ? 0 : Math.max(0, element.getBoundingClientRect().bottom - screenTop));
  // The sky bar counts as the floor where it spans the screen (upright); across, it sits in a corner.
  const skyBox = skyBar.height > 0 ? skyBar.element.getBoundingClientRect() : null;
  const skyOn = skyBox !== null && skyBox.width > view.width * 0.6;
  const skyTop = skyOn ? skyBox.top : Infinity;
  const floor = Math.min((state.bike ? bikePanel : cameraFooter).getBoundingClientRect().top, skyTop) - screenTop;
  const top = (Math.max(below(cameraHeader), below(targetBar), below(tourBar), below(banner), below(bikeMapStyle.element)) + 4) / scale;
  const bottom = (floor - 4) / scale;
  return {
    width,
    height,
    originX: origin.x,
    // With the sky bar you stand higher up: room for the sun path chart around you.
    originY: state.bike || skyOn ? Math.min(origin.y, top + (bottom - top) * 0.7) : origin.y,
    heading,
    mpp: (state.bike ? bikeMapRadius : state.mapRadius) / (Math.min(width, height) / 2),
    center: { lat: location.lat, lon: location.lon },
    top,
    bottom,
  };
}

/** Points for the map: every label point near enough, own targets and the guided target first. */
function mapPois(frame: MapFrame): MapPoi[] {
  const reach = coverRadius(frame) * 1.05;
  // A cheap box test first: the pool holds every point within 100 km.
  const dLat = reach / 111_320;
  const dLon = dLat / Math.max(0.2, Math.cos((frame.center.lat * Math.PI) / 180));
  const visible = new Set((state.horizon?.pois ?? []).map((poi) => String(poi.id)));
  const pois: MapPoi[] = [];
  const add = (poi: Peak, extra: number, target: boolean) => {
    if (Math.abs(poi.lat - frame.center.lat) > dLat || Math.abs(poi.lon - frame.center.lon) > dLon) return;
    const distance = haversineDistance(frame.center, poi);
    if (distance > reach) return;
    const kind = poi.kind ?? 'peak';
    const own = poi.source === 'own';
    pois.push({
      id: String(poi.id), name: poi.name, lat: poi.lat, lon: poi.lon, kind, ele: poi.ele, own, target,
      visible: visible.has(String(poi.id)),
      priority: extra + (own ? 600 : 0) + labelPriority(kind, poi.ele, distance, poi.relief ?? poi.prominence, poi.links),
    });
  };
  for (const poi of state.nearbyPois) add(poi, state.target?.id === String(poi.id) ? 1e6 : 0, state.target?.id === String(poi.id));
  if (state.draft && !state.draft.here) add(state.draft.poi, 2e6, true);
  return pois;
}

/**
 * Loads the place names the map view needs: all cities and towns, and the tiles with villages and
 * hamlets once the scale names them (the view then reaches some 25 km). The store keeps them.
 */
function ensureMapPlaces(frame: MapFrame): void {
  const region = state.region;
  const store = region?.placeStore;
  if (!region || !store || mapPlacesPending) return;
  const reach = frame.mpp <= PLACE_MAX_MPP.village ? Math.min(coverRadius(frame) * 1.1, 40_000) : 0;
  const tiles = reach > 0 ? poiTilesAround(store.index, frame.center.lat, frame.center.lon, reach) : [];
  const key = `${region.id}:${tiles.map(({ x, y }) => `${x}/${y}`).join(',')}`;
  if (key === mapPlacesKey) return;
  mapPlacesPending = true;
  Promise.all([store.major(), reach > 0 ? store.minorAround(frame.center.lat, frame.center.lon, reach) : []])
    .then(([major, minor]) => { mapPlaces = [...major, ...minor]; })
    .catch(() => undefined)
    // Also after an error: the same tiles are tried again only when the view needs other tiles.
    .finally(() => { mapPlacesKey = key; mapPlacesPending = false; });
}

/** Place names near enough to be on the screen and named at this scale. */
function placesForMap(frame: MapFrame): Place[] {
  const reach = coverRadius(frame) * 1.05;
  const dLat = reach / 111_320;
  const dLon = dLat / Math.max(0.2, Math.cos((frame.center.lat * Math.PI) / 180));
  return mapPlaces.filter((place) => frame.mpp <= PLACE_MAX_MPP[place.kind]
    && Math.abs(place.lat - frame.center.lat) <= dLat && Math.abs(place.lon - frame.center.lon) <= dLon);
}

/** Asks the worker for a new relief image when the old one no longer covers the screen, is too coarse, or lit from the wrong side. */
function maybeRequestRelief(frame: MapFrame): void {
  if (!horizonClient || !state.horizon || reliefPending) return;
  const needed = coverRadius(frame);
  // Light from the upper left of the screen: relief lit from below looks inverted.
  const light = normalizeDegrees(frame.heading - 45);
  if (relief) {
    const covered = haversineDistance(relief.center, frame.center) + needed <= relief.halfSide;
    const sharp = relief.halfSide <= needed * 2.5;
    const lit = Math.abs(signedAngleDifference(light, relief.lightAzimuth)) < 35;
    if (covered && sharp && lit) return;
  }
  const halfSide = needed * 1.35;
  const size = Math.round(Math.min(900, Math.max(320, ((2 * halfSide) / frame.mpp) * 0.5)));
  reliefPending = true;
  horizonClient.relief({ center: { ...frame.center }, halfSide, size, lightAzimuth: light })
    .then(async ({ image }) => {
      const bitmap = await createImageBitmap(new ImageData(image.pixels as Uint8ClampedArray<ArrayBuffer>, image.size, image.size));
      if (relief?.bitmap instanceof ImageBitmap) relief.bitmap.close();
      relief = { bitmap, center: image.center, halfSide: image.halfSide, lightAzimuth: image.lightAzimuth };
    })
    .catch(() => undefined)
    .finally(() => { reliefPending = false; });
}

function drawMapView(): void {
  const { width, height } = viewSize();
  const ctx = resizeCanvas(mapCanvas, width, height);
  const scale = mapScale();
  if (scale !== 1) ctx.scale(scale, scale);
  const frame = currentMapFrame();
  tours.pointArrow(frame?.heading ?? null);
  if (!frame) {
    ctx.fillStyle = '#0e1a17';
    ctx.fillRect(0, 0, width, height);
    mapHits = [];
    return;
  }
  maybeRequestRelief(frame);
  ensureMapPlaces(frame);
  const target = state.target;
  const targetGeo = target ? geometryTo(target.poi) : null;
  mapHits = drawMap(ctx, frame, {
    relief,
    landscape: state.bike ? bikeMapStyle.background : undefined,
    pois: mapPois(frame),
    places: placesForMap(frame),
    target: target && targetGeo ? { name: target.poi.name, lat: target.poi.lat, lon: target.poi.lon, distance: targetGeo.distance } : null,
    accuracy: state.demo ? null : state.location?.accuracy ?? null,
    tour: tours.mapTour(),
    ride: state.bike && !state.demo ? ride.recentPoints : undefined,
    sky: skyShown,
    fontFamily: screenFont(),
  });
  if (target && targetGeo) {
    const diff = signedAngleDifference(targetGeo.bearing, frame.heading);
    const hint = Math.abs(diff) <= 12 ? 'geradeaus' : turnHint(diff, 12);
    const text = `${target.poi.name} · ${formatDistance(targetGeo.distance)} · ${hint}`;
    if (text !== target.hint) {
      target.hint = text;
      byId('target-text').textContent = text;
    }
  }
  byId('heading-chip').textContent = `${Math.round(frame.heading)}°`;
}

function setMapRadius(radius: number): void {
  const bounds = Math.max(MAP_RADIUS_RANGE[0], Math.min(MAP_RADIUS_RANGE[1], radius));
  if (state.bike) bikeMapRadius = bounds;
  else state.mapRadius = bounds;
}

/** A tap on the map: a point opens its info; while adding an own target, the spot becomes the target. */
async function onMapTap(x: number, y: number): Promise<void> {
  const frame = currentMapFrame();
  if (!frame) return;
  if (state.placing) {
    if (!horizonClient) return;
    const c = Math.cos(frame.heading * Math.PI / 180);
    const sn = Math.sin(frame.heading * Math.PI / 180);
    const dx = (x - frame.originX) * frame.mpp;
    const dy = (frame.originY - y) * frame.mpp;
    // Inverse of localToScreen: rotate the screen offset back to east/north.
    const east = dx * c + dy * sn;
    const north = -dx * sn + dy * c;
    const spot = fromLocal(frame.center, east, north);
    byId('place-text').textContent = 'Suche die Kuppe im Höhenmodell …';
    try {
      showDraft(await horizonClient.locatePosition(spot.lat, spot.lon, Math.max(30, Math.min(400, frame.mpp * 14))), false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Das hat nicht geklappt.');
      if (state.placing) byId('place-text').textContent = placingText(state.placing.name);
    }
    return;
  }
  const id = hitAt(mapHits, x, y);
  if (id === '__tour') tours.openSheet();
  else if (id === '__target' && state.target) openInfo(state.target.id);
  else if (id && !id.startsWith('__') && id !== state.draft?.poi.id) openInfo(id);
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
  for (const other of [infoSheet, searchSheet, ownSheet, tourSheet]) other.hidden = other !== sheet;
  if (!sheetInHistory) {
    history.pushState({ bergfuchsSheet: true }, '');
    sheetInHistory = true;
  }
}

function hideSheets(): void {
  infoSheet.hidden = true;
  searchSheet.hidden = true;
  ownSheet.hidden = true;
  tourSheet.hidden = true;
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
    canAlign: state.view === 'camera' && Boolean(state.horizon?.pois.some((visible) => String(visible.id) === id)),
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
  navi: () => {
    if (!infoState) return;
    const { poi } = infoState;
    openNavi({ target: { lat: poi.lat, lon: poi.lon, name: poi.name }, title: poi.name, mode: 'foot' });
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
  byId('own-export').hidden = ownStore.list().length === 0;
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

function placingText(name: string): string {
  const what = name ? `die Kuppe von „${name}“` : 'die Kuppe';
  return state.view === 'map' ? `Tippe auf der Karte auf ${what}.` : `Tippe im Bild auf ${what}, am besten auf ihre höchste Stelle.`;
}

function startPlacing(name: string): void {
  if (!state.horizon || !horizonClient) {
    showToast('Warte, bis die Höhendaten geladen sind.');
    return;
  }
  closeSheets();
  state.placing = { name };
  state.selectedLabel = null;
  byId('place-text').textContent = placingText(name);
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
    byId('place-text').textContent = state.view === 'map'
      ? `Dort gibt es keine Höhendaten. Tippe auf eine Stelle ${IN_AREA}.`
      : 'Dort ist kein Gelände. Tippe direkt auf die Kuppe oder knapp darunter.';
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
    notes.push(`Eingerastet auf der höchsten Stelle in der Nähe deines Tipps; ${state.view === 'map' ? 'auf der Karte' : 'im Bild'} türkis markiert.`);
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

function countTargets(n: number): string {
  return n === 1 ? '1 Ziel' : `${n} Ziele`;
}

/** All own targets as QR code, link or file. */
function shareOwnTargets(): void {
  const targets = ownStore.list();
  if (!targets.length) {
    showToast('Du hast noch keine eigenen Ziele.');
    return;
  }
  transfer.sendTargets(targets);
}

/** Puts own targets into the running session: search pool, and labels for those visible from here. */
function addOwnToSession(targets: OwnTarget[]): void {
  const location = state.location ?? state.horizonAt;
  if (!location) return;
  const pois = targets.map(ownTargetToPeak).filter((poi) => haversineDistance(location, poi) <= 100_000);
  state.nearbyPois.push(...pois);
  inspect(pois)?.then((inspection) => {
    const horizon = state.horizon;
    if (!horizon) return;
    for (const entry of inspection.visibility) {
      const poi = pois.find((candidate) => String(candidate.id) === entry.id);
      if (!poi || !entry.visible || horizon.pois.some((other) => String(other.id) === entry.id)) continue;
      const { bearing, distance } = geometryTo(poi);
      if (distance >= 150) horizon.pois.push({ ...poi, kind: poi.kind ?? 'hill', bearing, distance, elevation: entry.elevation, clearance: entry.clearance });
    }
  }).catch(() => undefined);
}

/** Takes over own targets from a file or a link; the message says what came in. */
function takeOwnTargets(incoming: OwnTarget[]): string {
  const { added, skipped, stored } = ownStore.merge(incoming);
  addOwnToSession(added);
  const known = skipped ? `${skipped === 1 ? '1 war' : `${skipped} waren`} schon da` : '';
  let message = added.length ? `${countTargets(added.length)} übernommen${known ? `, ${known}` : ''}.` : incoming.length ? `Nichts Neues: ${known}.` : 'Darin stehen keine Ziele.';
  const location = state.location ?? state.horizonAt;
  const far = location ? added.filter((target) => haversineDistance(location, target) > 100_000).length : 0;
  if (far) message += ` ${far === 1 ? 'Eins liegt' : `${far} liegen`} mehr als 100 km entfernt und ${far === 1 ? 'erscheint' : 'erscheinen'} erst in der Nähe.`;
  if (!stored) message += ' Achtung: Der Browser speichert gerade nichts (privater Modus?).';
  if (!searchSheet.hidden) renderSearch(searchInput.value);
  return message;
}

/** Targets from a link or QR code: they get an id and a date on this device. */
function takeSharedTargets(targets: SharedTarget[]): string {
  const created = new Date().toISOString();
  return takeOwnTargets(targets.map((target) => ({ ...target, id: newOwnTargetId(), created })));
}

async function importOwnTargets(file: File): Promise<void> {
  if (file.size > 2_000_000) {
    report('Die Datei ist zu groß für eine Zieldatei von BergFuchs.');
    return;
  }
  let incoming: OwnTarget[];
  try {
    incoming = parseOwnTargets(await file.text());
  } catch (error) {
    report(error instanceof Error ? error.message : 'Die Datei ließ sich nicht lesen.');
    return;
  }
  report(takeOwnTargets(incoming));
}

/** Own targets come as JSON, tours as GPX (XML). */
async function isOwnTargetsFile(file: File): Promise<boolean> {
  const head = await file.slice(0, 200).text().catch(() => '');
  return /\.json$/i.test(file.name) || /^\s*[[{]/.test(head);
}

/** A file picked in the scanner window: own targets (JSON) or a tour (GPX). */
async function importReceivedFile(file: File): Promise<void> {
  if (await isOwnTargetsFile(file)) await importOwnTargets(file);
  else await tours.importFiles([file], state.running ? 'sheet' : 'landing');
}

// ---------- the tour on the computer ----------

/** Opens the view with map, profile and panorama (from the start page; the live view stays as it is). */
function openDesk(tour: Tour): void {
  if (state.running) return;
  landingTourPreview.exitMugFullscreen();
  landing.hidden = true;
  landingTourPreview.syncMedia();
  desk.show(tour);
  if (window.location.hash !== DESK_HASH) history.pushState({ desk: true }, '', DESK_HASH);
}

/** Whether any point of the tour lies inside BergFuchs' elevation coverage. */
async function tourHasCoverage(points: readonly { lat: number; lon: number }[]): Promise<boolean> {
  await loadStaticData();
  const step = Math.max(1, Math.floor(points.length / 200));
  return points.some((point, i) => i % step === 0 && regionFor(state.regions, point));
}

/** Heights of the terrain under a tour whose file has none, as in the view on the computer (null: outside the data). */
async function tourTerrainHeights(points: readonly { lat: number; lon: number }[]): Promise<number[] | null> {
  await loadStaticData();
  const step = Math.max(1, Math.floor(points.length / 20));
  const region = points.filter((_, i) => i % step === 0).map((point) => regionFor(state.regions, point)).find((found) => found !== null) ?? null;
  if (!region) return null;
  const client = new HorizonClient();
  try {
    const { heights } = await client.heights(region.terrain, Float64Array.from(points, (point) => point.lat), Float64Array.from(points, (point) => point.lon));
    const list = Array.from(heights);
    return list.some((h) => Number.isNaN(h)) ? null : list;
  } finally {
    client.terminate();
  }
}

function closeDesk(): void {
  desk.hide();
  landing.hidden = false;
  landingTourPreview.syncMedia();
  if (window.location.hash === DESK_HASH) history.replaceState(null, '', window.location.pathname + window.location.search);
}

/** The back arrow: like the browser's back button where the view was opened on this page. */
function leaveDesk(): void {
  if ((history.state as { desk?: boolean } | null)?.desk) history.back();
  else closeDesk();
}

// ---------- the tour flight in 3D ----------

/** „#tourflug“ is the example tour, „#tourflug=<id>“ a saved tour. */
const FLIGHT_HASH = '#tourflug';
type TourFlightHandle = import('./scene3d/tourFlight').TourFlightHandle;
let flight: TourFlightHandle | null = null;
let flightOpening = false;

function flightHash(id: string | null): string {
  return id ? `${FLIGHT_HASH}=${encodeURIComponent(id)}` : FLIGHT_HASH;
}

/** The tour id of a flight address (null: the example tour), undefined if it is none. */
function flightFromHash(hash: string): string | null | undefined {
  if (hash === FLIGHT_HASH) return null;
  if (!hash.startsWith(`${FLIGHT_HASH}=`)) return undefined;
  try {
    return decodeURIComponent(hash.slice(FLIGHT_HASH.length + 1)) || null;
  } catch {
    return undefined;
  }
}

function clearFlightHash(): void {
  if (flightFromHash(window.location.hash) !== undefined) history.replaceState(null, '', window.location.pathname + window.location.search);
}

/** Opens the tour flight (a saved tour or the example tour); three.js and the view are loaded only now. */
const MEMORY_PREFIX = 'erinnerung:';

async function openFlight(
  push = true,
  id: string | null = null,
  options: { autoplayDemo?: boolean; replace?: TourFlightHandle; startInOverview?: boolean } = {},
): Promise<string | void> {
  const { replace, autoplayDemo, startInOverview } = options;
  if (flight !== (replace ?? null) || flightOpening || state.running) return;
  const hash = flightHash(id);
  let entering = false;
  const fail = (message: string) => {
    if (replace && flight === replace) return message;
    if (replace && (flight || window.location.hash !== hash)) return;
    if (entering) {
      landing.hidden = desk.open;
      landingTourPreview.syncMedia();
    }
    report(message);
    clearFlightHash();
  };
  const memoryId = id?.startsWith(MEMORY_PREFIX) ? id.slice(MEMORY_PREFIX.length) : null;
  const photoDemo = id === BALDENEY_DEMO_ID;
  const tour = id && memoryId === null && !photoDemo ? tours.store.get(id) : null;
  if (id && memoryId === null && !tour && !photoDemo) {
    return fail('Diese Tour ist auf diesem Gerät nicht mehr gespeichert.');
  }
  flightOpening = true;
  const previousHash = window.location.hash;
  if (push && window.location.hash !== hash) history.pushState({ flight: true }, '', hash);
  try {
    if (tour) {
      if (!(await tourHasCoverage(tour.points))) {
        return fail(`Diese Tour liegt außerhalb des Gebiets, für das BergFuchs Höhendaten hat: ${AREA_WITH_BORDER}.`);
      }
    }
    const memory = memoryId === null ? undefined : await getMemory(memoryId);
    if (memoryId !== null && !memory) {
      return fail('Diese Erinnerung ist auf diesem Gerät nicht mehr gespeichert.');
    }
    const { openTourFlight } = await import('./scene3d/tourFlight');
    // Gone back while loading: do not open after all.
    if (replace) {
      if (flight !== replace || window.location.hash !== previousHash) return;
      history.replaceState(history.state, '', hash);
      replace.close();
      flight = null;
    } else if (flightFromHash(window.location.hash) !== id) return;
    entering = true;
    landingTourPreview.exitMugFullscreen();
    landing.hidden = true;
    landingTourPreview.syncMedia();
    flight = openTourFlight({
      onClose: leaveFlight,
      memory,
      photoDemo,
      tour: tour ? { name: tour.name, points: tour.points, times: tour.times ?? null } : null,
      demoActions: photoDemo ? { autoplay: autoplayDemo, importGpx: importForFlight } : undefined,
      draft: tour ? {
        startInOverview,
        onVideoCreated: (film) => { void landingTourPreview.saveFilm(tour.id, film); },
      } : undefined,
    });
  } catch {
    return fail('Der Tourflug ließ sich nicht laden. Ohne Netz geht er erst, wenn er einmal geöffnet war.');
  } finally {
    flightOpening = false;
  }
}

async function importForFlight(file: File): Promise<string | void> {
  const previous = flight;
  const hash = window.location.hash;
  const { tour, message } = await tours.importFiles([file], 'landing');
  if (!previous || flight !== previous || window.location.hash !== hash) return;
  if (!tour) return message;
  return openFlight(false, tour.id, { replace: previous });
}

function closeFlight(): void {
  flight?.close();
  flight = null;
  // Opened from the view on the computer: back to it, else to the start page.
  if (!desk.open) landing.hidden = false;
  clearFlightHash();
  landingTourPreview.syncMedia();
}

/** The back arrow: like the browser's back button where the view was opened on this page. */
function leaveFlight(): void {
  if ((history.state as { flight?: boolean } | null)?.flight) history.back();
  else closeFlight();
}

/** GPX files dragged onto the page: loaded and shown with map, profile and panorama; own targets taken over. */
async function dropFiles(files: File[]): Promise<void> {
  const gpx: File[] = [];
  for (const file of files) {
    if (await isOwnTargetsFile(file)) await importOwnTargets(file);
    else gpx.push(file);
  }
  if (!gpx.length) return;
  const { tour } = await tours.importFiles(gpx, state.running ? 'sheet' : 'landing');
  if (tour && !state.running && !desk.open) openDesk(tour);
}

/** A link with a tour or own targets behind the „#“: asks before taking it over, then clears the address. */
function receiveFromAddress(): void {
  if (!hasShared(window.location.hash)) return;
  const href = window.location.href;
  history.replaceState(history.state, '', window.location.pathname + window.location.search);
  if (!transfer.offer(href, true)) report('Der Link enthält keine lesbare Tour und keine lesbaren Ziele. Vielleicht wurde er beim Kopieren abgeschnitten.');
}

// ---------- interaction ----------

/** A tap on the camera image: sets an alignment anchor after "Im Bild ausrichten". */
function onTap(x: number, y: number): void {
  if (state.view === 'map') {
    const rect = cameraScreen.getBoundingClientRect();
    void onMapTap((x - rect.left) / mapScale(), (y - rect.top) / mapScale());
    return;
  }
  if (state.placing) {
    void placeAtTap(x, y);
    return;
  }
  const rect = cameraScreen.getBoundingClientRect();
  if (!state.selectedLabel) {
    // At night: the moon, a planet or a bright star as the anchor, chosen by tapping it.
    const hit = hitSkyTarget(skyTargets, x - rect.left, y - rect.top);
    const object = hit && nightShown ? skyObject(nightShown.sky, hit.id) : null;
    if (!object) return;
    if (!skyBar.live) {
      showToast('Zum Ausrichten den Zeitregler zuerst auf „Jetzt“ stellen.', 5_000);
      return;
    }
    state.selectedLabel = `sky:${object.id}`;
    showToast(`Tippe jetzt dorthin, wo du ${object.label} im Kamerabild wirklich siehst.`, 7_000);
    return;
  }
  const sensor = currentSensorPose();
  const selected = state.selectedLabel;
  state.selectedLabel = null;
  let anchor: { name: string; azimuth: number; elevation: number } | null = null;
  if (selected.startsWith('sky:')) {
    // Where it stands right now (the sky moves on while one aims).
    const object = nightShown && skyBar.live ? skyObject(nightShown.sky, selected.slice(4)) : null;
    if (object) anchor = { name: object.label === 'den Mond' ? 'Mond' : object.label, azimuth: object.azimuth, elevation: object.elevation };
  } else {
    const poi = state.horizon?.pois.find((p) => String(p.id) === selected);
    if (poi) anchor = { name: poi.name, azimuth: poi.bearing, elevation: poi.elevation };
  }
  if (!anchor || !sensor) return;
  const base = applyOffset(sensor, state.autoShown);
  state.anchors = [...state.anchors, { azimuth: anchor.azimuth, elevation: anchor.elevation, x: x - rect.left, y: y - rect.top, base, intrinsics: viewIntrinsics() }].slice(-2);
  const solved = solveOffsetFromAnchors({ heading: state.alignment.heading, pitch: state.alignment.pitch, roll: state.alignment.roll }, state.anchors);
  state.alignment = { ...state.alignment, heading: solved.heading, pitch: solved.pitch, roll: state.anchors.length >= 2 ? solved.roll : state.alignment.roll };
  state.manualConfirmed = true;
  saveAlignment();
  showToast(state.anchors.length >= 2 ? `Anker ${anchor.name} gesetzt · Richtung, Neigung und Rollwinkel korrigiert` : `Anker ${anchor.name} gesetzt · Richtung und Neigung korrigiert`);
}

/** Once per visit, when it is dark and something bright is in view: how to align without the ridge. */
function offerNightAnchor(): void {
  if (nightHintShown || !nightShown || nightShown.sunNow > -6 || !skyBar.live || state.selectedLabel || skyTargets.length === 0 || !toast.hidden) return;
  nightHintShown = true;
  showToast('Im Dunkeln: Tippe auf Mond, Planet oder hellen Stern und danach auf seine echte Stelle im Bild. So richtet sich BergFuchs aus.', 8_000);
}

function attachInteraction(): void {
  detachGestures = attachGestures(cameraScreen, {
    focal: () => viewIntrinsics().focal,
    onChange: (delta) => {
      if (state.view === 'map') {
        // Two fingers zoom the map; dragging does nothing (the map follows you and your direction).
        setMapRadius((state.bike ? bikeMapRadius : state.mapRadius) * delta.fovScale);
        return;
      }
      state.alignment = applyGesture(state.alignment, delta);
      state.manualConfirmed = true;
    },
    onEnd: () => { if (state.view !== 'map') saveAlignment(); },
    onTap,
  });
}

// ---------- lifecycle ----------

async function loadStaticData(): Promise<void> {
  if (state.regions.length === 0) [state.regions, state.places] = await Promise.all([loadRegions(), loadReferencePlaces()]);
}

async function start(demo: DemoSpot | null, onlyBike = false): Promise<void> {
  if (state.running) return;
  const session = ++viewSession;
  const camera = cameraSession = new AbortController();
  bikeOnly = onlyBike;
  const unsupported = unsupportedBrowser();
  // iOS only asks for the motion sensors inside the tap itself, so ask before anything is awaited.
  const orientationPermission = demo || unsupported ? null : requestOrientationPermission().catch(() => false);
  startedAt = performance.now();
  // In the tap: the announcements on the tour may speak later (iOS lets only a tapped player play).
  if (!demo && tours.active) tours.voice.unlock();
  landingTourPreview.exitMugFullscreen();
  landing.hidden = true;
  landingTourPreview.syncMedia();
  cameraScreen.hidden = false;
  tours.update(state.location, true);
  permissionCard.hidden = false;
  permissionCard.classList.remove('error');
  permissionCard.querySelector('h2')!.textContent = 'BergFuchs richtet sich ein';
  permissionCard.querySelector('.spinner')!.textContent = '';
  state.demo = demo;
  demoCanvas.hidden = !demo;
  video.hidden = Boolean(demo) || onlyBike;
  document.querySelector<HTMLElement>('.demo-only')!.hidden = !demo;
  const view = viewSize();
  state.alignmentKey = screenKey(view.width, view.height);
  state.alignment = demo ? defaultAlignment() : alignmentStore.load(state.alignmentKey);
  state.manualConfirmed = false;
  state.anchors = [];
  syncAlignmentInputs();
  state.running = true;
  if (onlyBike) setBike(true);
  cameraPower.reset(performance.now());
  void screenWake.enable();
  lastFrameTime = performance.now();
  frameHandle = requestAnimationFrame(frame);
  attachInteraction();
  if (!onlyBike) startAligner();
  if (DEBUG || demo) {
    debugPanel.hidden = !DEBUG;
    debugToggle.ariaExpanded = String(DEBUG);
    showDetectedInput.checked = DEBUG;
  }

  if (unsupported) {
    showError(unsupported);
    return;
  }
  if (onlyBike) {
    // Recording can start even when an offline phone has no cached relief or landmarks.
    void loadStaticData().then(() => {
      if (session === viewSession) void maybeUpdateHorizon();
    }).catch(() => {
      if (session === viewSession) showToast('Höhen- und Ortsdaten fehlen. Die GPS-Aufnahme ist verfügbar.', 6_000);
    });
  } else {
    try {
      await loadStaticData();
    } catch (error) {
      if (session === viewSession) showError(error instanceof Error ? error.message : 'Daten konnten nicht geladen werden.');
      return;
    }
  }
  if (session !== viewSession) return;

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
    permissionMessage.textContent = onlyBike ? 'Bitte erlaube den Standort für Karte, Führung und Fahrtaufzeichnung.' : 'Bitte erlaube jetzt Kamera, Standort und Bewegungssensoren.';
    stopLocation = watchLocation(
      (reading) => {
        if (session !== viewSession) return;
        state.location = reading;
        // A fix after a lapse (tunnel, forest): the location is back, the card goes.
        if (locationLapse || onlyBike) {
          locationLapse = false;
          permissionCard.hidden = true;
        }
        courseTracker.push({ lat: reading.lat, lon: reading.lon, time: reading.timestamp, accuracy: reading.accuracy, speed: reading.speed ?? null, heading: reading.heading ?? null });
        if (state.bike) ride.updateLocation(reading);
        // A rough fix is plenty for the declination (it changes by ~1° per 100 km).
        updateDeclination(reading);
        void maybeUpdateHorizon();
      },
      (message, code) => {
        if (session !== viewSession) return;
        if (state.bike) ride.updateLocation(null);
        if (onlyBike && code === 1) message = 'Für Führung und Fahrtaufzeichnung braucht BergFuchs den Standort. Erlaube ihn in den Website-Einstellungen.';
        // Denied: nothing works. A lapse after a first fix only gets a hint; the watch keeps trying.
        if (code !== 1 && state.location) showToast(`${message} BergFuchs versucht es weiter.`, 5_000);
        else {
          locationLapse = code !== 1;
          showError(message);
        }
      },
    );
    const allowed = await orientationPermission;
    if (session !== viewSession) return;
    if (allowed) {
      stopOrientation = watchOrientation((reading) => {
        state.orientation = reading;
        updateSmoothedPose(reading);
      }, () => state.declination ?? 0);
    }
    if (onlyBike) return;
    if (!allowed) {
      throw new Error(isIos()
        ? 'Ohne „Bewegung und Ausrichtung“ kennt BergFuchs die Blickrichtung nicht. Schließe Safari ganz (vom unteren Rand nach oben wischen), öffne BergFuchs erneut und tippe bei der Frage auf „Erlauben“.'
        : 'Ohne Bewegungssensor kann BergFuchs die Blickrichtung nicht bestimmen.');
    }
    const stream = await startRearCamera(video, camera.signal);
    if (session !== viewSession) {
      stopCamera(stream);
      return;
    }
    cameraStream = stream;
    cameraReady = true;
    cameraPower.reset(performance.now());
    permissionCard.hidden = true;
    setStatus('Live · warte auf GPS');
  } catch (error) {
    if (session === viewSession) showError(error instanceof Error ? error.message : 'Die benötigten Berechtigungen fehlen.');
  }
}

function close(): void {
  viewSession += 1;
  cameraSession?.abort();
  cameraSession = null;
  // The start scene may show sunrise or sunset for this place (in memory only).
  if (!state.demo) setHeroPlace(state.location);
  state.running = false;
  cancelAnimationFrame(frameHandle);
  stopCamera(cameraStream);
  cameraStream = null;
  video.srcObject = null;
  cameraStarting = false;
  cameraReady = false;
  cameraPaused = null;
  cameraRetryAt = 0;
  cameraFailShown = false;
  lastVideoSize = null;
  freezeCanvas.hidden = true;
  screenWake.disable();
  stopLocation();
  locationLapse = false;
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
  setBike(false);
  bikeOnly = false;
  courseTracker.reset();
  tiltView = 'camera';
  state.viewChoice = null;
  setView('camera');
  state.mapHeading = null;
  mapHeadingFilter.reset();
  if (relief?.bitmap instanceof ImageBitmap) relief.bitmap.close();
  relief = null;
  mapHits = [];
  tourSight = null;
  tourSightAsked = null;
  autoFilter.reset();
  state.autoShown = { heading: 0, pitch: 0, roll: 0 };
  labelLayer.clear();
  tours.voice.stop();
  cameraScreen.hidden = true;
  landing.hidden = false;
  tours.update(null, true);
  landingTourPreview.syncMedia();
}

const ride = new RideUi({
  guide: () => tours.active?.id ?? null,
  open: (guide) => {
    if (state.running || flight || flightOpening) return;
    tours.select(guide);
    void start(null, true);
  },
  save: async (draft, name) => {
    const saved = await tours.store.edit(() => tours.store.add({ name, points: draft.points }, '', new Date(draft.started), draft.id));
    tours.select(saved.tour.id);
    return saved;
  },
  leave: close,
  fly: (id) => void openFlight(true, id),
});

byId('start').addEventListener('click', () => void start(null));
const exampleFilm = byId<HTMLDialogElement>('example-film');
const examplePlayer = exampleFilm.querySelector('video')!;
const exampleFilmStatus = byId('example-film-status');
const exampleFilmShare = byId<HTMLButtonElement>('example-film-share');
const exampleFilmOwn = byId<HTMLButtonElement>('example-film-own');
const exampleFilmCredits = byId<HTMLAnchorElement>('example-film-credits');
let exampleFilmAbort: AbortController | null = null;
let modalTourFilm: { film: SavedFilmDraft; tourName: string; url: string } | null = null;

function openBufferedFilmModal(opts: {
  title: string;
  description: string;
  src: string;
  poster?: string;
  wide: boolean;
  creditsHref?: string;
  ownFilm?: { film: SavedFilmDraft; tourName: string; url: string } | null;
}): void {
  landingTourPreview.exitMugFullscreen();
  exampleFilmAbort?.abort();
  if (modalTourFilm) {
    URL.revokeObjectURL(modalTourFilm.url);
    modalTourFilm = null;
  }
  modalTourFilm = opts.ownFilm ?? null;
  exampleFilm.toggleAttribute('data-wide', opts.wide);
  byId('example-film-title').textContent = opts.title;
  examplePlayer.setAttribute('aria-label', opts.description);
  if (opts.poster) examplePlayer.poster = opts.poster;
  else examplePlayer.removeAttribute('poster');
  examplePlayer.src = opts.src;
  exampleFilmShare.hidden = !modalTourFilm;
  exampleFilmOwn.hidden = Boolean(modalTourFilm);
  exampleFilmCredits.hidden = !opts.creditsHref;
  if (opts.creditsHref) exampleFilmCredits.href = opts.creditsHref;
  exampleFilmStatus.hidden = true;
  if (!exampleFilm.open) exampleFilm.showModal();
  landingTourPreview.syncMedia();
  exampleFilmAbort = new AbortController();
  void playBuffered(examplePlayer, {
    signal: exampleFilmAbort.signal,
    onBuffering: (buffering) => { exampleFilmStatus.hidden = !buffering; },
  });
}

for (const [id, example] of Object.entries(EXAMPLE_FILMS)) {
  byId(id).addEventListener('click', () => {
    openBufferedFilmModal({
      title: example.title,
      description: example.description,
      src: example.source,
      poster: example.poster,
      wide: example.wide,
      creditsHref: example.credits,
    });
  });
}
exampleFilmShare.addEventListener('click', () => {
  if (!modalTourFilm) return;
  const { film, tourName } = modalTourFilm;
  void shareOrDownload(new File([film.blob], film.name, { type: 'video/mp4' }), tourName);
});
byId('example-film-close').addEventListener('click', () => exampleFilm.close());
exampleFilmOwn.addEventListener('click', () => {
  exampleFilm.close();
  byId<HTMLInputElement>('tour-file').click();
});
exampleFilm.addEventListener('close', () => {
  exampleFilmAbort?.abort();
  exampleFilmAbort = null;
  exampleFilmStatus.hidden = true;
  examplePlayer.pause();
  examplePlayer.removeAttribute('src');
  examplePlayer.removeAttribute('poster');
  examplePlayer.load();
  if (modalTourFilm) {
    URL.revokeObjectURL(modalTourFilm.url);
    modalTourFilm = null;
  }
  landingTourPreview.syncMedia();
});

const landingTourPreview = createLandingTourPreview({
  activeTour: () => tours.active,
  hasCoverage: tourHasCoverage,
  terrainHeights: tourTerrainHeights,
  canRenderLanding: () => !landing.hidden && !state.running && !desk.open && !flight && !exampleFilm.open,
  onOpenFilmModal: (tourFilm, tour) => {
    const url = URL.createObjectURL(tourFilm.blob);
    openBufferedFilmModal({
      title: tour.name,
      description: `Kurzfilm zu ${tour.name}`,
      src: url,
      wide: tourFilm.wide === true,
      ownFilm: { film: tourFilm, tourName: tour.name, url },
    });
  },
  onToast: showToast,
});
/** The example tour of the films: the same file as the example of the 3D flight (scene3d/flightWorld.ts). */
const EXAMPLE_TOUR_URL = '/data/demo/partnachklamm-osm.gpx';
const film = new Film({
  sky: {
    get enabled() {
      return skyBar.enabled;
    },
    setEnabled: (on) => skyBar.setEnabled(on),
    get detailsOpen() {
      return skyBar.detailsOpen;
    },
    setOpen: (open, remember) => skyBar.setOpen(open, remember),
    followNow: () => skyBar.followNow(),
    snapshot: () => skyShown,
    sunPoint: () => skyShown ? filmSkyPoint(skyShown.sun.azimuth, skyShown.sun.elevation) : null,
  },
  night: {
    get mode() {
      return nightControls.mode;
    },
    setMode: (mode) => nightControls.setMode(mode),
    get nightLight() {
      return nightControls.nightLight;
    },
    setNightLight: (on) => nightControls.setNightLight(on),
    snapshot: () => nightShown?.sky ?? null,
    point: (azimuth, elevation) => filmSkyPoint(azimuth, elevation),
    pointFacing: (azimuth, elevation) => filmSkyPointFacing(azimuth, elevation),
  },
  tours: {
    borrow: () => tours.filmBorrow(),
    release: () => tours.filmRelease(),
    loadExample: async () => {
      const response = await fetch(EXAMPLE_TOUR_URL);
      if (!response.ok) throw new Error('Die Beispieltour fehlt.');
      const file = new File([await response.text()], 'Partnachklamm.gpx', { type: 'application/gpx+xml' });
      await tours.importFiles([file], state.running ? 'sheet' : 'landing');
    },
    geometry: () => tours.filmGeometry,
    place: (at) => {
      const spot = state.demo;
      if (!spot) return;
      const where = at ?? spot;
      state.location = { lat: where.lat, lon: where.lon, altitude: null, accuracy: 5, altitudeAccuracy: null, timestamp: Date.now() };
      void maybeUpdateHorizon();
    },
    showReceived: () => {
      const tour = tours.active;
      return tour ? transfer.showReceived(tour) : false;
    },
  },
});
initAbout(initFilmChooser(film, [byId('film-start')]));
// iOS: Safari clears the storage of websites after seven days without a visit, home screen apps keep it.
byId('ios-install').hidden = !(isIos() && !isStandalone());
document.querySelectorAll<HTMLButtonElement>('[data-demo]').forEach((button) => {
  button.addEventListener('click', () => void start(demoSpot(button.dataset.demo ?? null)));
});
byId('close').addEventListener('click', close);
// A tap or key counts as movement for the camera's rest pause.
cameraScreen.addEventListener('pointerdown', () => {
  cameraPower.noteActivity(performance.now());
  // Any tap also lets the announcements speak, should the start tap not have been enough.
  if (!state.demo && tours.active) tours.voice.unlock();
}, { capture: true, passive: true });
window.addEventListener('keydown', () => { if (state.running) cameraPower.noteActivity(performance.now()); });
document.addEventListener('visibilitychange', () => {
  if (!state.running) return;
  if (document.hidden) tours.voice.stop();
  const now = performance.now();
  if (!document.hidden) {
    cameraPower.noteActivity(now);
    void screenWake.resume();
  }
  syncCamera(now);
});
overlay.addEventListener('click', (event) => {
  const id = (event.target as HTMLElement).closest<HTMLElement>('.peak-label')?.dataset.id;
  if (!id || id.startsWith('place-')) return;
  state.selectedLabel = null;
  openInfo(id);
});
byId('search-open').addEventListener('click', openSearch);
byId('tour-open').addEventListener('click', () => tours.openSheet());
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
byId('bike-exit').addEventListener('click', () => bikeOnly ? close() : setBike(false));
byId('bike-voice').addEventListener('click', () => tours.setVoice(!tours.voice.settings.voice));
mapToggle.innerHTML = MAP_ICON;
mapToggle.addEventListener('click', () => {
  state.viewChoice = state.view === 'map' ? 'camera' : 'map';
  updateView();
});
cameraScreen.addEventListener('wheel', (event) => {
  if (state.view !== 'map') return;
  event.preventDefault();
  setMapRadius((state.bike ? bikeMapRadius : state.mapRadius) * Math.exp(event.deltaY * 0.0015));
}, { passive: false });
byId('own-export').addEventListener('click', shareOwnTargets);
byId('own-import').addEventListener('click', () => transfer.scan());
window.addEventListener('hashchange', receiveFromAddress);
window.addEventListener('popstate', () => {
  // Back and forward between the start page and the view on the computer.
  const flightTour = flightFromHash(window.location.hash);
  if (desk.open && window.location.hash !== DESK_HASH && flightTour === undefined) closeDesk();
  else if (!desk.open && !state.running && window.location.hash === DESK_HASH && tours.active) openDesk(tours.active);
  if (flight && flightTour === undefined) closeFlight();
  else if (!flight && flightTour !== undefined) void openFlight(false, flightTour);
  if (!sheetInHistory) return;
  sheetInHistory = false;
  hideSheets();
});
// Dragging files onto the page (on the computer): an overlay while dragging; the browser must not open the file itself.
const dropZone = byId('drop-zone');
let dragDepth = 0;
const carriesFiles = (event: DragEvent) => Boolean(event.dataTransfer?.types.includes('Files'));
window.addEventListener('dragenter', (event) => {
  if (!carriesFiles(event)) return;
  event.preventDefault();
  dragDepth += 1;
  dropZone.hidden = false;
});
window.addEventListener('dragover', (event) => {
  if (!carriesFiles(event)) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
});
window.addEventListener('dragleave', (event) => {
  if (!carriesFiles(event)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropZone.hidden = true;
});
window.addEventListener('drop', (event) => {
  if (!carriesFiles(event)) return;
  event.preventDefault();
  dragDepth = 0;
  dropZone.hidden = true;
  void dropFiles([...(event.dataTransfer?.files ?? [])]);
});
window.addEventListener('keydown', (event) => {
  // Keys in a dialog (info, passing on) are the dialog's.
  if (event.target instanceof Element && event.target.closest('dialog')) return;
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
  }, state.demo ? demoCanvas : cameraStream || freezeCanvas.hidden ? video : freezeCanvas, state.demo ? demoCanvas.width : size.width, state.demo ? demoCanvas.height : size.height);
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

// A GPX file shared to BergFuchs on Android: the service worker parked it (public/share-target-sw.js).
if (params.has('geteilt')) {
  const failed = params.get('geteilt') === 'fehler';
  history.replaceState(null, '', '/');
  void tours.importShared(failed);
}

// A link with a tour or own targets (#tour=…, #ziele=…), opened from a QR code or a message.
receiveFromAddress();

// Reloaded in the view on the computer: back to it with the active tour.
if (window.location.hash === DESK_HASH) {
  const active = tours.active;
  if (active) {
    openDesk(active);
  } else history.replaceState(null, '', window.location.pathname + window.location.search);
}

// Reloaded in the tour flight: open it again.
const reloadedFlight = flightFromHash(window.location.hash);
if (reloadedFlight !== undefined) void openFlight(false, reloadedFlight);
initHeroPreviews(landing, reloadedFlight === undefined);
void landingTourPreview.refresh();
byId('flight-baldeney').addEventListener('click', () => void openFlight(true, BALDENEY_DEMO_ID, { autoplayDemo: true }));
byId('flight-demo').addEventListener('click', () => void openFlight());
byId('then-now-baldeney').addEventListener('click', () => void import('./history/thenNow').then(({ openThenNow }) => openThenNow('baldeneysee')));
initMemories(byId('memories-open'), (id) => void openFlight(true, MEMORY_PREFIX + id));

// The video lab (/?labor=video): a test page for real devices, not in the menu; loaded only then.
let videoLab: { close(): void } | null = null;

async function openVideoLabPage(): Promise<void> {
  try {
    const { openVideoLab } = await import('./scene3d/videoLab');
    landingTourPreview.exitMugFullscreen();
    landing.hidden = true;
    landingTourPreview.syncMedia();
    videoLab = openVideoLab({ onClose: closeVideoLab });
  } catch {
    showToast('Das Videolabor ließ sich nicht laden. Ohne Netz geht es erst, wenn es einmal geöffnet war.', 7_000);
  }
}

function closeVideoLab(): void {
  videoLab?.close();
  videoLab = null;
  landing.hidden = false;
  landingTourPreview.syncMedia();
  const rest = new URLSearchParams(window.location.search);
  rest.delete('labor');
  history.replaceState(null, '', window.location.pathname + (rest.size ? `?${rest}` : '') + window.location.hash);
}

if (params.get('labor') === 'video') void openVideoLabPage();

const demoParam = params.get('demo');
if (demoParam) void start(demoSpot(demoParam));
registerSW({ immediate: true });
