/**
 * The animated start scene: a hiker with a fox walks in, raises the phone towards the peak,
 * the ridge line is drawn and the peak gets its label. Sky by the sun's position (dawn, day,
 * dusk, night with the moon in its real phase), clothes by season. A few lines of info:
 * greeting, moon phase and, if the location is already allowed, sunrise or sunset.
 * Everything is computed on the device; the start page never asks for the location.
 */
import './heroScene.css';
import { moonLitPath, moonPhase } from '../sky/moon';
import { sunElevation, sunTimes } from '../sky/sun';

export type ScenePhase = 'dawn' | 'day' | 'dusk' | 'night';
export type SceneSeason = 'winter' | 'summer' | 'mild';

/** Roughly the middle of Germany, for the sky colours while the location is unknown. */
const GERMANY_CENTRE = { lat: 51.16, lon: 10.45 };
const INTRO_MS = 4_600;

const STARS: Array<[number, number, number]> = [
  [18, 22, 1.1], [44, 58, 0.8], [70, 14, 1.3], [158, 18, 0.9], [184, 74, 1], [236, 16, 0.8], [262, 66, 1.2],
  [292, 30, 0.9], [318, 82, 0.8], [338, 20, 1.3], [372, 52, 1], [392, 14, 0.8], [12, 92, 0.9], [226, 96, 0.8], [384, 98, 1.1],
];

const RIDGE = 'M28 135Q40 125 52 119L78 93Q84 89 88 83L108 55Q114 47 120 41Q126 47 131 55L146 71Q152 75 158 81L186 109Q196 117 206 125L240 153';

export const HERO_SCENE_MARKUP = `
  <div class="hero-scene" id="hero-scene" data-phase="day" data-season="mild">
    <svg class="hs-svg" viewBox="0 0 400 220" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="hs-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" class="hs-sky-a" /><stop offset=".62" class="hs-sky-b" /><stop offset="1" class="hs-sky-c" />
        </linearGradient>
        <linearGradient id="hs-beam-grad" x1="271" y1="103" x2="130" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#fff6c9" stop-opacity=".9" /><stop offset="1" stop-color="#fff6c9" stop-opacity="0" />
        </linearGradient>
        <radialGradient id="hs-glow"><stop offset="0" class="hs-glow-a" /><stop offset="1" class="hs-glow-b" /></radialGradient>
      </defs>
      <rect width="400" height="220" fill="url(#hs-sky)" />
      <g class="hs-stars">${STARS.map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r}" style="animation-delay:${(i * 0.37) % 3}s" />`).join('')}</g>
      <g class="hs-sun"><circle r="30" fill="url(#hs-glow)" /><circle r="15" class="hs-sun-disc" /></g>
      <g class="hs-moon"><circle r="11" class="hs-moon-dark" /><path class="hs-moon-lit" d="" /></g>
      <g transform="translate(0 20)"><g class="hs-cloud hs-cloud-1"><circle cx="0" cy="10" r="10" /><circle cx="13" cy="5" r="12" /><circle cx="27" cy="10" r="9" /><rect x="-2" y="10" width="32" height="9" rx="4.5" /></g></g>
      <g transform="translate(0 62)"><g class="hs-cloud hs-cloud-2"><circle cx="0" cy="8" r="7" /><circle cx="10" cy="4" r="9" /><circle cx="21" cy="8" r="7" /><rect x="-2" y="8" width="25" height="7" rx="3.5" /></g></g>
      <path class="hs-far" d="M0 160Q40 140 80 150T160 146T250 150T330 140T400 150V200H0Z" />
      <path class="hs-mid" d="M150 190L205 120Q215 108 222 100Q230 106 238 116L300 170L330 190Z" />
      <path class="hs-snow" d="M222 100Q230 106 234 112L229 111L224 116L219 110L214 112Q218 105 222 100Z" />
      <path class="hs-main" d="M-20 190L28 138Q40 128 52 122L78 96Q84 92 88 86L108 58Q114 50 120 44Q126 50 131 58L146 74Q152 78 158 84L186 112Q196 120 206 128L240 156L280 190Z" />
      <path class="hs-shade" d="M120 44Q126 50 131 58L146 74Q152 78 158 84L186 112Q196 120 206 128L240 156L280 190H150L132 120L124 80Z" />
      <path class="hs-snow" d="M120 44Q126 50 131 58L137 64L131 63L126 70L121 62L115 69L110 63L104 66L108 58Q114 50 120 44Z" />
      <polygon class="hs-beam" points="271,103 140,30 128,80" fill="url(#hs-beam-grad)" />
      <path class="hs-ridge" d="${RIDGE}" pathLength="1" />
      <g class="hs-label">
        <circle class="hs-pulse" cx="120" cy="41" r="4" />
        <circle class="hs-peak-dot" cx="120" cy="41" r="2.3" />
        <line x1="120" y1="38" x2="120" y2="27" class="hs-stem" />
        <rect x="68" y="2" width="104" height="25" rx="8" class="hs-pill" />
        <text x="120" y="13.5" class="hs-name">▲ Zugspitze</text>
        <text x="120" y="23" class="hs-height">2962 m</text>
      </g>
      <path class="hs-ground" d="M0 182C80 172 160 176 230 178S340 172 400 176V220H0Z" />
      <path class="hs-ground-b" d="M0 200C90 192 190 198 260 196S360 190 400 194V220H0Z" />
      <g class="hs-tufts"><path d="M60 184l3-7 2 7 3-5 1 5z" /><path d="M196 186l2-6 2 6 3-4 1 4z" /><path d="M372 186l2-6 2 6 3-5 1 5z" /></g>
      <g class="hs-fox">
        <path class="hs-tail" d="M361 166Q373 160 372 148Q378 156 374 166Q370 172 361 170Z" />
        <path class="hs-tail-tip" d="M372 148Q376 152 376.5 157Q372 154 370.5 151.5Z" />
        <rect class="hs-paw hs-paw-a" x="341" y="172" width="2.6" height="7" rx="1.2" />
        <rect class="hs-paw hs-paw-b" x="345" y="172" width="2.6" height="7" rx="1.2" />
        <rect class="hs-paw hs-paw-b" x="352" y="172" width="2.6" height="7" rx="1.2" />
        <rect class="hs-paw hs-paw-a" x="356" y="172" width="2.6" height="7" rx="1.2" />
        <ellipse class="hs-fur" cx="350" cy="167.5" rx="12" ry="7.5" />
        <ellipse class="hs-white" cx="341" cy="168" rx="4" ry="5" />
        <path class="hs-ear" d="M332.5 156L333.5 148L338 154Z" /><path class="hs-ear" d="M338 154L341.5 148L342.5 156Z" />
        <circle class="hs-fur" cx="337" cy="160" r="6.2" />
        <path class="hs-fur" d="M332 158L324 162.5L332 166Z" />
        <path class="hs-white" d="M331.5 161.5L325 163L333 166.5Z" />
        <circle class="hs-dark" cx="324.6" cy="162.4" r="1.2" /><circle class="hs-dark" cx="334.6" cy="159" r="1" />
      </g>
      <g class="hs-walker">
        <g class="hs-bob">
          <g class="hs-leg hs-leg-back"><rect x="299" y="148" width="7" height="28" rx="3.5" class="hs-pants" /><ellipse cx="300.5" cy="176.5" rx="5.2" ry="2.7" class="hs-shoe" /></g>
          <g class="hs-leg hs-leg-front"><rect x="292.5" y="148" width="7" height="28" rx="3.5" class="hs-pants" /><ellipse cx="294" cy="176.5" rx="5.2" ry="2.7" class="hs-shoe" /></g>
          <rect x="305" y="118" width="13" height="28" rx="5" class="hs-pack" />
          <path class="hs-hair" d="M300 94Q312 96 312 108Q312 118 318 124Q308 124 304 116Q300 110 300 104Z" />
          <path class="hs-jacket" d="M288 151Q286 128 292 118Q298 112 304 114Q312 118 312 132V151Q300 155 288 151Z" />
          <path class="hs-strap" d="M304.5 117Q302 130 303 146" />
          <path class="hs-scarf-tail" d="M304 113Q312 117 316.5 127L311.5 128.5Q308.5 121 301 117Z" />
          <ellipse class="hs-scarf" cx="299" cy="113.5" rx="8.4" ry="3.8" />
          <circle class="hs-skin" cx="298" cy="103" r="10" />
          <circle class="hs-skin" cx="288.6" cy="104" r="2.1" />
          <circle class="hs-cheek" cx="294" cy="106.5" r="2.1" />
          <circle class="hs-dark" cx="292.2" cy="101" r="1.2" />
          <path class="hs-fringe" d="M289 99Q291 92 300 93V98Q294 97 289 101Z" />
          <g class="hs-beanie"><path d="M287.5 98Q287 86 298 85Q309 86 309.5 98Z" class="hs-hat" /><rect x="287" y="95" width="23" height="4" rx="2" class="hs-hat-band" /><circle cx="298" cy="84" r="3.2" class="hs-pompom" /></g>
          <g class="hs-cap"><path d="M288 97Q289 88 299 88Q308 89 309 97Z" class="hs-hat" /><path d="M288.5 96L279 98.5Q283.5 94 290 94Z" class="hs-hat-band" /></g>
          <g class="hs-lamp"><circle cx="289.5" cy="94" r="5" class="hs-lamp-glow" /><circle cx="289.5" cy="94" r="1.8" class="hs-lamp-dot" /></g>
          <g class="hs-arm">
            <rect x="291" y="119" width="6.4" height="26" rx="3.2" class="hs-sleeve" />
            <circle cx="294.2" cy="146" r="3.2" class="hs-skin" />
            <rect x="290.6" y="144.5" width="7.4" height="11.5" rx="1.6" class="hs-phone" />
            <rect x="291.8" y="145.8" width="5" height="8.8" rx=".8" class="hs-screen" />
          </g>
        </g>
      </g>
    </svg>
    <p class="hero-info" id="hero-info"><strong id="hero-greeting">Hallo</strong><span id="hero-sun" hidden></span><span id="hero-moon"></span></p>
  </div>
`;

/** Sky by the sun's height: night below −6° (civil twilight), dawn or dusk up to +6°. */
export function scenePhase(now: Date, lat: number, lon: number): ScenePhase {
  const elevation = sunElevation(now, lat, lon);
  if (elevation < -6) return 'night';
  if (elevation > 6) return 'day';
  const later = sunElevation(new Date(now.getTime() + 10 * 60_000), lat, lon);
  return later > elevation ? 'dawn' : 'dusk';
}

export function sceneSeason(now: Date): SceneSeason {
  const month = now.getMonth();
  if (month === 11 || month <= 1) return 'winter';
  if (month >= 5 && month <= 7) return 'summer';
  return 'mild';
}

export function greeting(now: Date): string {
  const hour = now.getHours();
  if (hour >= 5 && hour < 10) return 'Guten Morgen';
  if (hour >= 10 && hour < 17) return 'Guten Tag';
  if (hour >= 17 && hour < 22) return 'Guten Abend';
  return 'Hallo, Nachteule';
}

const clock = (date: Date): string => date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

/** The next sun event at the place: „Sonnenuntergang 16:21“, „Sonnenaufgang morgen 08:20“. */
export function sunInfo(now: Date, lat: number, lon: number): string {
  const today = sunTimes(now, lat, lon);
  if (today.sunrise && now < today.sunrise) return `Sonnenaufgang ${clock(today.sunrise)}`;
  if (today.sunset && now < today.sunset) return `Sonnenuntergang ${clock(today.sunset)}`;
  const tomorrow = sunTimes(new Date(now.getTime() + 86_400_000), lat, lon);
  return tomorrow.sunrise ? `Sonnenaufgang morgen ${clock(tomorrow.sunrise)}` : '';
}

export function moonInfo(now: Date): string {
  const moon = moonPhase(now);
  return `${moon.emoji} ${moon.name} · ${Math.round(moon.illumination * 100)} %`;
}

let knownPlace: { lat: number; lon: number } | null = null;

function render(scene: HTMLElement, now = new Date()): void {
  const place = knownPlace ?? GERMANY_CENTRE;
  scene.dataset.phase = scenePhase(now, place.lat, place.lon);
  scene.dataset.season = sceneSeason(now);
  scene.querySelector('.hs-moon-lit')?.setAttribute('d', moonLitPath(moonPhase(now), 0, 0, 11));
  const sun = scene.querySelector<HTMLElement>('#hero-sun');
  if (sun) {
    sun.textContent = knownPlace ? sunInfo(now, knownPlace.lat, knownPlace.lon) : '';
    sun.hidden = !sun.textContent;
  }
  const hello = scene.querySelector('#hero-greeting');
  if (hello) hello.textContent = greeting(now);
  const moon = scene.querySelector('#hero-moon');
  if (moon) moon.textContent = moonInfo(now);
}

type PlaceNavigator = Pick<Navigator, 'geolocation'> & { permissions?: Pick<Permissions, 'query'> };

/**
 * Uses the location only if the browser already allows it; never asks on the start page.
 * The place stays in memory and is only used here, for the sun times.
 */
export async function lookUpPlaceIfAllowed(
  onPlace: (place: { lat: number; lon: number }) => void,
  nav: PlaceNavigator = navigator,
): Promise<void> {
  try {
    const status = await nav.permissions?.query({ name: 'geolocation' as PermissionName });
    if (status?.state !== 'granted') return;
    nav.geolocation.getCurrentPosition(
      (position) => onPlace({ lat: position.coords.latitude, lon: position.coords.longitude }),
      () => undefined,
      { enableHighAccuracy: false, maximumAge: 3_600_000, timeout: 8_000 },
    );
  } catch {
    /* Permissions API missing: keep the scene without sun times */
  }
}

/** Remembers the place from the camera view for the scene (in memory only, never stored). */
export function setHeroPlace(place: { lat: number; lon: number } | null): void {
  if (!place) return;
  knownPlace = { lat: place.lat, lon: place.lon };
  const scene = document.querySelector<HTMLElement>('#hero-scene');
  if (scene) render(scene);
}

export function initHeroScene(): void {
  const scene = document.querySelector<HTMLElement>('#hero-scene');
  if (!scene) return;
  render(scene);
  // The intro plays once per visit; afterwards only the quiet loops run.
  scene.classList.add('is-playing');
  window.setTimeout(() => scene.classList.remove('is-playing'), INTRO_MS);
  window.setInterval(() => { if (!document.hidden) render(scene); }, 5 * 60_000);
  void lookUpPlaceIfAllowed((place) => {
    knownPlace = place;
    render(scene);
  });
}
