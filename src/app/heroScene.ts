/**
 * The hiker and fox line up the camera, then the panorama shows how BergFuchs traces a ridge.
 * The illustration's sky follows the sun's position (dawn, day,
 * dusk, night with the moon in its real phase), clothes by season.
 * Everything is computed on the device; the start page never asks for the location.
 */
import './heroScene.css';
import { moonLitPath, moonPhase } from '../sky/moon';
import { sunElevation } from '../sky/sun';

export type ScenePhase = 'dawn' | 'day' | 'dusk' | 'night';
export type SceneSeason = 'winter' | 'summer' | 'mild';
/** The figure that walks in with the fox: a man in a teal jacket or a woman in a blue-violet coat. */
export type SceneFigure = 'm' | 'w';

const FIGURE_KEY = 'bergfuchs.figur.v1';

/** Roughly the middle of Germany, for the sky colours while the location is unknown. */
const GERMANY_CENTRE = { lat: 51.16, lon: 10.45 };

const STARS: Array<[number, number, number]> = [
  [18, 22, 1.1], [44, 58, 0.8], [70, 14, 1.3], [158, 18, 0.9], [184, 74, 1], [236, 16, 0.8], [262, 66, 1.2],
  [292, 30, 0.9], [318, 82, 0.8], [338, 20, 1.3], [372, 52, 1], [392, 14, 0.8], [12, 92, 0.9], [226, 96, 0.8], [384, 98, 1.1],
];

/** Middle of the phone screen in the final pose: the beam towards the peak starts here. */
const PHONE = { x: 277, y: 92.9 };

const RIDGE = 'M28 135Q40 125 52 119L78 93Q84 89 88 83L108 55Q114 47 120 41Q126 47 131 55L146 71Q152 75 158 81L186 109Q196 117 206 125L240 153';

export const HERO_SCENE_MARKUP = `
  <div class="hero-scene" id="hero-scene" data-phase="day" data-season="mild" data-figure="m">
    <svg class="hs-svg" viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="hs-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" class="hs-sky-a" /><stop offset=".62" class="hs-sky-b" /><stop offset="1" class="hs-sky-c" />
        </linearGradient>
        <linearGradient id="hs-beam-grad" x1="${PHONE.x}" y1="${PHONE.y}" x2="130" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#fff6c9" stop-opacity=".9" /><stop offset="1" stop-color="#fff6c9" stop-opacity="0" />
        </linearGradient>
        <radialGradient id="hs-glow"><stop offset="0" class="hs-glow-a" /><stop offset="1" class="hs-glow-b" /></radialGradient>
        <linearGradient id="hs-jacket-grad" x1="288" y1="0" x2="312" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#2ea396" /><stop offset=".5" stop-color="#1d847b" /><stop offset="1" stop-color="#135d57" />
        </linearGradient>
        <linearGradient id="hs-pants-grad" x1="290" y1="0" x2="309" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#3d4c69" /><stop offset="1" stop-color="#212a3c" />
        </linearGradient>
        <linearGradient id="hs-coat-grad" x1="287" y1="0" x2="314" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#6c64e2" /><stop offset=".45" stop-color="#4f47cb" /><stop offset="1" stop-color="#2c2590" />
        </linearGradient>
        <pattern id="hs-trouser-stripes" width="1.5" height="1.5" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
          <rect width="1.5" height="1.5" fill="#d9d3e8" /><rect width=".55" height="1.5" fill="#a59dc0" />
        </pattern>
        <radialGradient id="hs-lamp-grad"><stop offset="0" stop-color="#fff3b0" stop-opacity=".9" /><stop offset="1" stop-color="#fff3b0" stop-opacity="0" /></radialGradient>
        <radialGradient id="hs-screen-grad"><stop offset="0" stop-color="#e9fffb" stop-opacity=".75" /><stop offset="1" stop-color="#bff6ee" stop-opacity="0" /></radialGradient>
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
      <polygon class="hs-beam" points="${PHONE.x},${PHONE.y} 140,30 128,80" fill="url(#hs-beam-grad)" />
      <path class="hs-ridge" d="${RIDGE}" />
      <g class="hs-label">
        <circle class="hs-peak-dot" cx="120" cy="41" r="2.3" />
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
        <ellipse class="hs-shadow" cx="299.5" cy="178.4" rx="14" ry="1.7" />
        <g class="hs-bob">
          <g class="hs-arm">
            <path class="hs-sleeve" d="M290.3 114L275.8 110.4" />
            <path class="hs-sleeve-light" d="M289.6 112.2L276.4 108.9" />
            <g class="hs-forearm">
              <path class="hs-sleeve" d="M275.8 110.4L276.9 99.6" />
              <path class="hs-cuff" d="M276.7 101.6L276.9 99.8" />
              <circle class="hs-screen-glow" cx="${PHONE.x}" cy="${PHONE.y}" r="9" />
              <rect class="hs-phone" x="274.65" y="88.6" width="4.7" height="8.6" rx=".9" />
              <rect class="hs-screen" x="275.15" y="89.2" width="3.7" height="7.4" rx=".5" />
              <ellipse class="hs-skin" cx="277" cy="98.2" rx="1.9" ry="2.2" />
              <ellipse class="hs-skin" cx="279.1" cy="95.6" rx=".8" ry="1.3" />
            </g>
          </g>
          <g class="hs-leg hs-leg-front">
            <g class="hs-w">
              <path class="hs-trousers" d="M290.3 139H300C300.3 151 300 163.5 299.7 175.3H289.2C289.4 163.5 289.8 151 290.3 139Z" />
              <path class="hs-trouser-fold" d="M294.6 158Q294.2 167 294.4 175" />
              <path class="hs-flat" d="M290.6 175C290.1 176.1 288.9 176.7 287.9 177.1C287.1 177.5 287.3 178.5 288.2 178.5H298C298.6 178.5 298.8 177.8 298.5 176.8L298.1 175Z" />
            </g>
            <g class="hs-m">
            <path class="hs-pants" d="M290.8 139H299.7C299.9 146 299.5 152 298.9 158C298.5 164 298.5 169 298.3 174.6H293.3C292.9 169 292.4 164 292.1 158.4C291.6 151.5 290.6 145 290.8 139Z" />
            <path class="hs-stripe" d="M291.5 141C291.4 146.5 292.3 152 292.7 158.4C293 164 293.4 169 293.8 173" />
            <path class="hs-crease" d="M293 157.5Q295.5 158.8 297.8 157.8M293.6 166.5Q295.6 167.4 297.6 166.6" />
            <path class="hs-pants-cuff" d="M293.3 172.8H298.3V174.8H293.4Z" />
            <path class="hs-shoe" d="M292.9 174.2C292.6 175.3 291.3 176 289.7 176.6C288.5 177 288.6 178.5 289.8 178.5H298.7C299.3 178.5 299.5 177.6 299.2 176.4C299 175.4 298.7 174.6 298.4 174.2Z" />
            <path class="hs-sole" d="M289.1 177.7H299.3V178.6H289.6Z" />
            </g>
          </g>
          <g class="hs-leg hs-leg-back">
            <g class="hs-w">
              <path class="hs-trousers hs-pants-far" d="M299.7 139H309.5C309.8 151 310.3 163.5 310.7 175.3H300.3C300.2 163.5 299.9 151 299.7 139Z" />
              <path class="hs-trouser-fold" d="M305.4 158Q305.8 167 305.9 175" />
              <path class="hs-flat" d="M300.9 175C300.4 176.1 299.2 176.7 298.2 177.1C297.4 177.5 297.6 178.5 298.5 178.5H308.3C308.9 178.5 309.1 177.8 308.8 176.8L308.4 175Z" />
            </g>
            <g class="hs-m">
            <path class="hs-pants hs-pants-far" d="M300 139H309C309.1 145 308.4 151.5 307.8 158.4C307.3 164 307.1 169 306.7 174.6H301.6C301.5 169 301.2 164 300.8 158C300.3 152 300 146 300 139Z" />
            <path class="hs-stripe" d="M308.3 141C308.2 146.5 307.4 152 307.1 158.4C306.8 164 306.4 169 306.1 173" />
            <path class="hs-crease" d="M301.8 157.8Q304.2 158.9 306.6 157.6" />
            <path class="hs-pants-cuff" d="M301.6 172.8H306.6L306.5 174.8H301.7Z" />
            <path class="hs-shoe" d="M301.6 174.2C301.3 175.3 300 176 298.4 176.6C297.2 177 297.3 178.5 298.5 178.5H307.4C308 178.5 308.2 177.6 307.9 176.4C307.7 175.4 307.4 174.6 307.1 174.2Z" />
            <path class="hs-sole" d="M297.8 177.7H308V178.6H298.3Z" />
            </g>
          </g>
          <g class="hs-m">
          <path class="hs-neck" d="M296.8 102.5H302.4L302.8 109.2H296.4Z" />
          <path class="hs-jacket" d="M296.5 108.2C293.5 109.2 290.5 110.4 289.3 113.2C287.9 116.6 288.2 122 288.9 127.5C289.4 131.8 290 136 290 140.4Q290 142.4 290.1 142.8Q299.6 144.5 309.6 142.6Q309.7 141.6 309.7 140.2C309.8 136 310.6 131.5 311.3 126.5C312 121 311.8 115.8 310.1 112.8C308.9 110.3 305.6 109 302.4 108.2Z" />
          <path class="hs-jacket-hem" d="M290 140.6Q299.6 142.3 309.7 140.4L309.6 142.6Q299.6 144.5 290.1 142.8Z" />
          <path class="hs-seam" d="M289.6 119Q300 122 311.2 118.6M292 133.5Q295 135.4 298 134.8M303.5 135.6Q306.5 136.2 309.4 134.4" />
          <path class="hs-rim" d="M289.6 113C288.1 116.6 288.3 122 289 127.5C289.5 131.8 290.1 136 290.1 140.4" />
          <path class="hs-hood" d="M293.9 108.2C293.4 112.6 296.1 117.4 299.8 118.3C303.5 117.4 306.1 112.6 305.6 108.2C302 106.6 297.5 106.6 293.9 108.2Z" />
          <path class="hs-hood-inner" d="M295.4 108.5Q299.8 111.8 304.1 108.5Q299.8 107.2 295.4 108.5Z" />
          <path class="hs-seam" d="M299.8 112.4V117.8" />
          <path class="hs-arm-far" d="M309.2 115Q311.2 126.5 311.9 138.4" />
          <ellipse class="hs-skin hs-hand-far" cx="311.9" cy="140.4" rx="1.6" ry="2" />
          <ellipse class="hs-skin" cx="299.2" cy="98.8" rx="5.4" ry="6.1" />
          <path class="hs-hair" d="M295.2 96C295 101 296.4 104.2 299.4 104.9C302.4 104.6 304.5 102.6 304.6 98.8C304.7 95.2 302.6 92.8 299.3 92.7C296.6 92.8 295.3 94 295.2 96Z" />
          <ellipse class="hs-person-ear" cx="295.4" cy="99.9" rx="1.1" ry="1.9" />
          </g>
          <g class="hs-w">
            <path class="hs-coat" d="M296.2 107.9C293.6 108.6 291.2 109.6 289.8 111.6C288.4 113.8 288.4 118 288.5 123C288.6 131 288.2 140 287.6 148.5C287.3 152 287.1 154.6 287 156.6Q293.5 158.9 300.2 159.4C304.4 160.2 309.2 161.6 313.8 163.4C313.2 158.6 312.2 152.6 311.8 146.6C311.4 139.5 311.6 131 311.8 123.4C311.9 118 311.6 114.2 310.2 111.8C308.9 109.6 306 108.5 303.2 107.9Z" />
            <path class="hs-coat-shade" d="M305.2 112.6C307.6 120 308 131 307.6 141.6C307.3 149.6 308.6 156.4 310.6 162.2C311.8 162.6 312.8 163 313.8 163.4C313.2 158.6 312.2 152.6 311.8 146.6C311.4 139.5 311.6 131 311.8 123.4C311.9 118 311.6 114.2 310.2 111.8Z" />
            <path class="hs-coat-fold" d="M299.4 126Q300 142 301.4 159.2M293.2 133Q292.6 145 292.2 157.6M309.6 146.4L311.4 162.4M289.2 118.6Q300 121.4 311.4 118.2" />
            <path class="hs-rim" d="M289.6 112C288.4 114.2 288.5 118.4 288.6 123.2C288.7 131.2 288.3 140.2 287.7 148.6C287.4 152 287.2 154.6 287.1 156.4" />
            <path class="hs-collar" d="M296 108.1L292.4 110.6L295.3 113Z M303.4 108.1L307 110.6L304.1 113Z" />
            <g class="hs-arm-far-w">
              <path class="hs-coat-sleeve" d="M309.6 114.2Q311.2 121.6 311.9 128.2" />
              <path class="hs-coat-cuff" d="M311.8 127.4L312.1 130.2" />
              <path class="hs-forearm-skin" d="M312.1 130.4Q312.4 134.6 312.6 137.8" />
              <ellipse class="hs-skin hs-hand-far" cx="312.7" cy="139.6" rx="1.5" ry="2" />
            </g>
            <ellipse class="hs-skin" cx="299.1" cy="99.7" rx="5" ry="5.9" />
            <path class="hs-hair-long" d="M295.1 96.8C295 93.9 297.2 92.5 299.8 92.5C302.9 92.5 305.1 94.8 305.1 98.4C305.1 101.2 305.9 104 306.7 107C307.5 111 307.1 116.5 306.3 121L305.1 123.4L303.3 121.9L301.5 123.6L299.7 122L297.8 123.2L296.3 121.4C295.8 117 296.1 112 296.5 108.2C296.3 105.2 295.7 102.8 295.6 100.8Z" />
            <path class="hs-hair-shine" d="M300.6 94.4Q303.6 96.6 303.9 102.4M302.4 108.4Q304.4 114 303.6 120.6" />
          </g>
          <g class="hs-scarf">
            <path class="hs-scarf-tail" d="M300.6 109.6L303.8 109.8L305.4 121.4L302.1 121.8Z" />
            <path class="hs-scarf-band" d="M294.8 106.6Q299.5 109 304.2 106.6L304.6 109.6Q299.5 112.2 294.4 109.6Z" />
          </g>
          <g class="hs-beanie">
            <path class="hs-hat" d="M293.4 98C293 92 296 89.6 299.3 89.6C302.8 89.6 305.6 92 305.2 98Z" />
            <path class="hs-hat-band" d="M293.2 96.2Q299.3 95 305.4 96.2L305.3 98.9Q299.3 97.8 293.3 98.9Z" />
            <circle class="hs-pompom" cx="299.5" cy="89.4" r="2.4" />
          </g>
          <g class="hs-cap">
            <path class="hs-hat" d="M293.6 97.3C293.2 92.5 296.2 90.6 299.4 90.6C303 90.6 305.4 92.8 305 97.4C301.5 96.4 297.2 96.3 293.6 97.3Z" />
            <path class="hs-cap-gap" d="M298.3 97Q299.7 94.8 301.1 97Z" />
            <path class="hs-cap-seam" d="M299.4 90.8Q298.7 93.5 299.1 95.6" />
            <path class="hs-hat-band" d="M294.2 96.4C291.5 96 289 96.6 287.6 97.8C290 98.4 292.6 98.2 294.6 97.6Z" />
          </g>
          <g class="hs-lamp">
            <path class="hs-lamp-strap" d="M293.4 95.4Q299.3 93.2 305.2 95.6" />
            <circle cx="293" cy="95.6" r="3.4" class="hs-lamp-glow" />
            <circle cx="293" cy="95.6" r="1.3" class="hs-lamp-dot" />
          </g>
        </g>
      </g>
    </svg>
    <svg class="hs-panorama" viewBox="594 326 430 279.5" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <image href="/images/intro-alpen.jpg" width="1024" height="680" />
      <path class="hs-photo-ridge" pathLength="1" d="M638 512 L650 506 L680 486 L708 468 L737 441 L752 431 L772 437 L796 433 L816 430 L847 438 L868 452 L896 467 L924 475 L945 490 L966 487" />
    </svg>
    <p class="hero-peak-tag" aria-hidden="true">Zugspitze</p>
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

/**
 * The figures take turns from visit to visit: the device remembers which one walked in last
 * (only that letter). Without storage, or on the first visit, chance decides.
 */
export function nextFigure(storage: Pick<Storage, 'getItem' | 'setItem'> | null, random: () => number = Math.random): SceneFigure {
  const byChance: SceneFigure = random() < 0.5 ? 'm' : 'w';
  try {
    const last = storage?.getItem(FIGURE_KEY);
    const next: SceneFigure = last === 'm' ? 'w' : last === 'w' ? 'm' : byChance;
    storage?.setItem(FIGURE_KEY, next);
    return next;
  } catch {
    return byChance;
  }
}

function localStore(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

let knownPlace: { lat: number; lon: number } | null = null;

function render(scene: HTMLElement, now = new Date()): void {
  const place = knownPlace ?? GERMANY_CENTRE;
  scene.dataset.phase = scenePhase(now, place.lat, place.lon);
  scene.dataset.season = sceneSeason(now);
  scene.querySelector('.hs-moon-lit')?.setAttribute('d', moonLitPath(moonPhase(now), 0, 0, 11));
}

type PlaceNavigator = Pick<Navigator, 'geolocation'> & { permissions?: Pick<Permissions, 'query'> };

/**
 * Uses the location only if the browser already allows it; never asks on the start page.
 * The place stays in memory and is used here to choose the sky colours.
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
    /* If the Permissions API is unavailable, the colours use the default location. */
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
  scene.dataset.figure = nextFigure(localStore());
  render(scene);
  window.setInterval(() => { if (!document.hidden) render(scene); }, 5 * 60_000);
  void lookUpPlaceIfAllowed((place) => {
    knownPlace = place;
    render(scene);
  });
}

/** Both cards share one play/pause button and settle back into a static entry. */
export function initHeroPreviews(landing: HTMLElement, autoplay: boolean): void {
  const entries = landing.querySelector<HTMLElement>('#hero-entries')!;
  const controls = landing.querySelector<HTMLElement>('.hero-preview-controls')!;
  const toggle = controls.querySelector('button')!;
  const [icon, label] = toggle.querySelectorAll('span');
  const video = entries.querySelector<HTMLVideoElement>('.hero-tour-video')!;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  let playsTour = false;
  let playbackAttempt = 0;

  function showAction(symbol: string, text: string): void {
    icon.textContent = symbol;
    label.textContent = text;
  }

  function stop(): void {
    playbackAttempt += 1;
    playsTour = false;
    entries.classList.remove('is-playing', 'is-paused', 'summit-finished', 'has-tour-video', 'has-tour-photo');
    video.pause();
    showAction('↻', 'Vorschau wiederholen');
  }

  function finishTour(): void {
    playsTour = false;
    entries.classList.remove('has-tour-video', 'has-tour-photo');
    if (entries.classList.contains('summit-finished')) stop();
  }

  function playTour(): void {
    if (!playsTour) return;
    const attempt = ++playbackAttempt;
    void video.play().catch(() => {
      if (attempt === playbackAttempt && !entries.classList.contains('is-paused')) finishTour();
    });
  }

  function start(loadVideo: boolean): void {
    entries.classList.add('is-playing');
    showAction('Ⅱ', 'Vorschau pausieren');
    if (!loadVideo) return;
    playsTour = true;
    if (!video.src) video.src = video.dataset.src!;
    else if (video.error) video.load();
    video.currentTime = 0;
    playTour();
  }

  entries.querySelector('.hero-peak-tag')!.addEventListener('animationend', () => {
    // Let a playing film finish beyond the summit animation, with the summit held still.
    entries.classList.add('summit-finished');
    if (!entries.classList.contains('has-tour-video')) stop();
  });
  video.addEventListener('playing', () => {
    if (playsTour) entries.classList.add('has-tour-video');
  });
  video.addEventListener('timeupdate', () => {
    entries.classList.toggle('has-tour-photo', playsTour && video.duration - video.currentTime < 2);
  });
  video.addEventListener('ended', () => { if (video.ended) finishTour(); });
  video.addEventListener('error', () => { if (video.error) finishTour(); });
  toggle.addEventListener('click', () => {
    if (!entries.classList.contains('is-playing')) {
      start(true);
    } else if (entries.classList.toggle('is-paused')) {
      video.pause();
      showAction('▷', 'Vorschau fortsetzen');
    } else {
      playTour();
      showAction('Ⅱ', 'Vorschau pausieren');
    }
  });
  reduced.addEventListener('change', () => {
    stop();
    controls.hidden = reduced.matches;
  });
  new MutationObserver(() => { if (landing.hidden) stop(); })
    .observe(landing, { attributeFilter: ['hidden'] });

  controls.hidden = reduced.matches;
  if (!reduced.matches && autoplay && !landing.hidden) start(!saveData);
  else stop();
}
