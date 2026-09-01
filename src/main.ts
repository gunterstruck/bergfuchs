import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { startRearCamera, stopCamera } from './camera/camera';
import { normalizeDegrees } from './geo/angles';
import { nearbyPeaks, visiblePeaks } from './peaks/filterPeaks';
import { loadTestPeaks } from './peaks/loadPeaks';
import { nearbyPlaces, visiblePlaces } from './places/filterPlaces';
import { loadReferencePlaces } from './places/loadPlaces';
import { watchLocation, type LocationReading } from './sensors/location';
import { requestOrientationPermission, watchOrientation } from './sensors/orientation';
import type { OrientationReading, Peak, ReferencePlace } from './types';

const DEMO_LOCATION: LocationReading = {
  lat: 47.4917,
  lon: 11.0955,
  altitude: 708,
  accuracy: 5,
  altitudeAccuracy: null,
  timestamp: Date.now(),
};

const ESSEN_DEMO_LOCATION: LocationReading = {
  lat: 51.442,
  lon: 7.041,
  altitude: 85,
  accuracy: 5,
  altitudeAccuracy: null,
  timestamp: Date.now(),
};

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('App root missing.');

app.innerHTML = `
  <main class="landing" id="landing">
    <header class="brand"><img src="/icons/bergfuchs.svg" alt="" /><span>BergFuchs</span><span class="version">Prototyp 0.1</span></header>
    <section class="hero">
      <div class="hero-mark" aria-hidden="true">⌁</div>
      <p class="eyebrow">LOCAL-FIRST · OHNE KONTO</p>
      <h1>Welcher Berg ist das?</h1>
      <p class="lead">Richte dein Smartphone auf die Landschaft. BergFuchs berechnet passende Gipfel aus Standort und Blickrichtung.</p>
      <button class="primary" id="start" type="button">⛰ Berge ansehen</button>
      <button class="secondary" id="demo" type="button">Am Schreibtisch testen</button>
      <div class="privacy"><span aria-hidden="true">🔒</span><p><strong>Bleibt auf deinem Gerät.</strong><br />Kamerabild, Standort und Sensordaten werden weder hochgeladen noch gespeichert.</p></div>
    </section>
    <footer>Gipfeldaten: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap-Mitwirkende, ODbL</a></footer>
  </main>
  <main class="camera-screen" id="camera-screen" hidden>
    <video id="camera" autoplay muted playsinline></video>
    <div class="demo-landscape" id="demo-landscape" hidden aria-hidden="true"><div class="sun"></div><div class="mountain back"></div><div class="mountain front"></div></div>
    <div class="shade"></div>
    <div class="peak-overlay" id="peak-overlay" aria-live="polite"></div>
    <div class="horizon" aria-hidden="true"><span></span></div>
    <header class="camera-header">
      <button class="icon-button" id="close" aria-label="Kamera schließen">←</button>
      <div class="live-status"><span></span><strong id="status">Starte …</strong></div>
      <button class="icon-button" id="debug-toggle" aria-expanded="false" aria-controls="debug-panel" aria-label="Messwerte anzeigen">⚙</button>
    </header>
    <aside class="debug-panel" id="debug-panel" hidden>
      <div class="panel-heading"><div><p class="eyebrow">DEBUG-MODUS</p><h2>Messwerte</h2></div><span id="sensor-quality" class="quality">wartet</span></div>
      <dl>
        <div><dt>GPS</dt><dd id="gps-value">–</dd></div>
        <div><dt>Genauigkeit</dt><dd id="accuracy-value">–</dd></div>
        <div><dt>Heading</dt><dd id="heading-value">–</dd></div>
        <div><dt>Sensor</dt><dd id="source-value">–</dd></div>
        <div><dt>Pitch / Roll</dt><dd id="tilt-value">–</dd></div>
        <div><dt>Gipfel</dt><dd id="peaks-value">–</dd></div>
      </dl>
      <label>Kompasskorrektur <output id="offset-output">0°</output><input id="offset" type="range" min="-30" max="30" step="1" value="0" /></label>
      <label>Kamera-Sichtfeld <output id="fov-output">60°</output><input id="fov" type="range" min="35" max="90" step="1" value="60" /></label>
      <p class="debug-note">Die Position der Namen ist im ersten Prototyp bewusst nur eine horizontale Näherung.</p>
    </aside>
    <div class="permission-card" id="permission-card">
      <div class="spinner"></div><h2>BergFuchs richtet sich ein</h2><p id="permission-message">Kamera, Standort und Bewegungssensor werden angefragt.</p>
    </div>
    <div class="orientation-offer" id="orientation-offer" hidden>
      <div><strong>Hier sind keine Testgipfel geladen.</strong><span>Blende Städte ein, um Kompass und Ausrichtung trotzdem zu prüfen.</span></div>
      <button id="show-places" type="button">Städte zeigen</button>
    </div>
    <div class="camera-footer"><span id="visible-count">0 Gipfel im Blick</span><span id="heading-chip">–°</span></div>
  </main>
`;

const byId = <T extends HTMLElement>(id: string) => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element as T;
};

const landing = byId<HTMLElement>('landing');
const cameraScreen = byId<HTMLElement>('camera-screen');
const video = byId<HTMLVideoElement>('camera');
const demoLandscape = byId<HTMLElement>('demo-landscape');
const overlay = byId<HTMLElement>('peak-overlay');
const permissionCard = byId<HTMLElement>('permission-card');
const permissionMessage = byId<HTMLElement>('permission-message');
const debugPanel = byId<HTMLElement>('debug-panel');
const debugToggle = byId<HTMLButtonElement>('debug-toggle');
const offsetInput = byId<HTMLInputElement>('offset');
const fovInput = byId<HTMLInputElement>('fov');
const orientationOffer = byId<HTMLElement>('orientation-offer');

let peaks: Peak[] = [];
let places: ReferencePlace[] = [];
let location: LocationReading | null = null;
let orientation: OrientationReading = { heading: null, pitch: null, roll: null, accuracy: null, source: 'unavailable' };
let cameraStream: MediaStream | null = null;
let stopLocation: () => void = () => undefined;
let stopOrientation: () => void = () => undefined;
let demoTimer = 0;
let showPlaces = false;

function formatNumber(value: number | null, digits = 0): string {
  return value === null ? '–' : value.toFixed(digits);
}

function render(): void {
  const correctedHeading = orientation.heading === null ? null : normalizeDegrees(orientation.heading + Number(offsetInput.value));
  const visible = location && correctedHeading !== null
    ? visiblePeaks(peaks, location, correctedHeading, Number(fovInput.value))
    : [];

  const localPeaks = location ? nearbyPeaks(peaks, location) : [];
  const localPlaces = location ? nearbyPlaces(places, location) : [];
  const visibleOrientationPlaces = location && correctedHeading !== null && showPlaces
    ? visiblePlaces(places, location, correctedHeading, Number(fovInput.value))
    : [];

  const peakLabels = visible.map((peak, index) => {
    const label = document.createElement('div');
    label.className = 'peak-label';
    label.style.left = `${peak.xPercent}%`;
    label.style.top = `${24 + (index % 3) * 12}%`;
    label.innerHTML = `<strong>${peak.name}</strong><span>${peak.ele} m · ${(peak.distanceMeters / 1000).toFixed(1)} km</span><i></i>`;
    return label;
  });
  const placeLabels = visibleOrientationPlaces.map((place, index) => {
    const label = document.createElement('div');
    label.className = 'peak-label place-label';
    label.style.left = `${place.xPercent}%`;
    label.style.top = `${58 + (index % 2) * 11}%`;
    label.innerHTML = `<strong>◎ ${place.name}</strong><span>Orientierung · ${(place.distanceMeters / 1000).toFixed(1)} km</span><i></i>`;
    return label;
  });
  overlay.replaceChildren(...peakLabels, ...placeLabels);

  const canOfferPlaces = localPeaks.length === 0 && localPlaces.length > 0 && !showPlaces;
  orientationOffer.hidden = !canOfferPlaces;

  byId('gps-value').textContent = location ? `${location.lat.toFixed(5)}, ${location.lon.toFixed(5)}` : 'wartet …';
  byId('accuracy-value').textContent = location ? `± ${Math.round(location.accuracy)} m` : '–';
  byId('heading-value').textContent = correctedHeading === null ? 'wartet …' : `${correctedHeading.toFixed(1)}°`;
  byId('source-value').textContent = orientation.source.replaceAll('-', ' ');
  byId('tilt-value').textContent = `${formatNumber(orientation.pitch, 1)}° / ${formatNumber(orientation.roll, 1)}°`;
  byId('peaks-value').textContent = showPlaces
    ? `${visible.length} Gipfel · ${visibleOrientationPlaces.length} Orte sichtbar`
    : `${visible.length} sichtbar · ${localPeaks.length} in der Region`;
  byId('visible-count').textContent = showPlaces
    ? `${visibleOrientationPlaces.length} ${visibleOrientationPlaces.length === 1 ? 'Ort' : 'Orte'} im Blick`
    : `${visible.length} ${visible.length === 1 ? 'Gipfel' : 'Gipfel'} im Blick`;
  byId('heading-chip').textContent = correctedHeading === null ? '–°' : `${Math.round(correctedHeading)}°`;
  byId('offset-output').textContent = `${Number(offsetInput.value) > 0 ? '+' : ''}${offsetInput.value}°`;
  byId('fov-output').textContent = `${fovInput.value}°`;

  const quality = byId('sensor-quality');
  quality.textContent = orientation.source === 'relative-orientation' ? 'nur relativ' : correctedHeading === null ? 'wartet' : 'aktiv';
  quality.classList.toggle('warning', orientation.source === 'relative-orientation');
}

function setStatus(text: string): void {
  byId('status').textContent = text;
}

function showError(message: string): void {
  permissionCard.hidden = false;
  permissionCard.classList.add('error');
  permissionCard.querySelector('h2')!.textContent = 'Noch nicht startklar';
  permissionMessage.textContent = message;
  permissionCard.querySelector('.spinner')!.textContent = '!';
}

async function start(demo: boolean): Promise<void> {
  landing.hidden = true;
  cameraScreen.hidden = false;
  permissionCard.hidden = false;
  permissionCard.classList.remove('error');
  demoLandscape.hidden = !demo;
  video.hidden = demo;
  [peaks, places] = await Promise.all([loadTestPeaks(), loadReferencePlaces()]);

  if (demo) {
    const isEssenDemo = new URLSearchParams(window.location.search).get('demo') === 'essen';
    location = isEssenDemo ? ESSEN_DEMO_LOCATION : DEMO_LOCATION;
    orientation = { heading: isEssenDemo ? 315 : 190, pitch: 0, roll: 0, accuracy: 0, source: 'absolute-orientation' };
    permissionCard.hidden = true;
    setStatus(isEssenDemo ? 'Demo · Essen' : 'Demo · Garmisch');
    debugPanel.hidden = false;
    debugToggle.ariaExpanded = 'true';
    demoTimer = window.setInterval(() => {
      orientation.heading = normalizeDegrees((orientation.heading ?? (isEssenDemo ? 315 : 190)) + 0.02);
      render();
    }, 40);
    render();
    return;
  }

  try {
    permissionMessage.textContent = 'Bitte erlaube jetzt Kamera, Standort und Bewegungssensoren.';
    const orientationPermission = requestOrientationPermission();
    stopLocation = watchLocation(
      (reading) => { location = reading; render(); },
      (message) => showError(message),
    );
    const cameraPromise = startRearCamera(video);
    const allowed = await orientationPermission;
    if (!allowed) throw new Error('Ohne Bewegungssensor kann BergFuchs die Blickrichtung nicht bestimmen.');
    stopOrientation = watchOrientation((reading) => { orientation = reading; render(); });
    cameraStream = await cameraPromise;
    permissionCard.hidden = true;
    setStatus('Live · lokal');
    render();
  } catch (error) {
    showError(error instanceof Error ? error.message : 'Die benötigten Berechtigungen fehlen.');
  }
}

function close(): void {
  stopCamera(cameraStream);
  cameraStream = null;
  stopLocation();
  stopOrientation();
  window.clearInterval(demoTimer);
  location = null;
  orientation = { heading: null, pitch: null, roll: null, accuracy: null, source: 'unavailable' };
  overlay.replaceChildren();
  orientationOffer.hidden = true;
  showPlaces = false;
  cameraScreen.hidden = true;
  landing.hidden = false;
}

byId('start').addEventListener('click', () => void start(false));
byId('demo').addEventListener('click', () => void start(true));
byId('close').addEventListener('click', close);
byId('show-places').addEventListener('click', () => {
  showPlaces = true;
  orientationOffer.hidden = true;
  setStatus('Orientierungstest · Städte');
  render();
});
debugToggle.addEventListener('click', () => {
  debugPanel.hidden = !debugPanel.hidden;
  debugToggle.ariaExpanded = String(!debugPanel.hidden);
});
[offsetInput, fovInput].forEach((input) => input.addEventListener('input', render));
registerSW({ immediate: true });
