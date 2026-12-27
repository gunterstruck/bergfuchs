/**
 * Optional English UI for BergFuchs (international Alps visitors: AT/CH/IT/SI/DE).
 * Keeps the verified German markup intact and overlays clean English copy when
 * ?lang=en is set, the user picks EN in the Info dialog, or an English browser visits.
 */

export type AppLang = 'de' | 'en';
const STORAGE_KEY = 'bergfuchs_lang_v1';

export function detectLang(): AppLang {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'en' || q === 'de') return q;
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'de') return saved;
  } catch {
    /* ignore */
  }
  const nav = (typeof navigator !== 'undefined' ? navigator.language : 'de').toLowerCase();
  return nav.startsWith('en') ? 'en' : 'de';
}

function setText(selector: string, text: string): void {
  const el = document.querySelector<HTMLElement>(selector);
  if (el) el.textContent = text;
}

function setHtml(selector: string, html: string): void {
  const el = document.querySelector<HTMLElement>(selector);
  if (el) el.innerHTML = html;
}

function applyEnglish(): void {
  document.documentElement.lang = 'en';
  document.title = 'BergFuchs – Identify Peaks & Experience Tours';
  setHtml('.hero > h1', 'Identify peaks.<br /> Experience tours.');
  setHtml('#start', '<strong>Identify peaks</strong><small>Live with camera<span class="hero-entry-arrow" aria-hidden="true"></span></small>');
  setHtml('#flight-baldeney', '<strong>Experience tour in 3D</strong><small>Baldeneysee with AI images<span class="hero-entry-arrow" aria-hidden="true"></span></small>');
  setText('#film-start', '🎬 Films');
  setHtml('#example-film-open .landing-card-copy', '<strong>30-second sample film</strong><small>Baldeneysee tour with AI images</small>');
  setHtml('#landing-tour-scan .landing-card-copy', '<strong>QR Code</strong><small>Open tour immediately</small>');
  setHtml('#ride-free .landing-card-copy', '<strong>Free ride</strong><small>Start without a route</small>');
  setHtml('#memories-open .landing-card-copy', '<strong>My memories</strong><small>Saved tours and 3D flights</small>');
  setText('.demo-more', 'More examples without location');
  setHtml('#demo-now', 'Panorama from Wank<small>View towards Zugspitze, no camera</small>');
  setHtml('#flight-demo', 'Partnach Gorge in 3D<small>3D tour flight without location</small>');
  setHtml('#example-film-partnach', 'Partnach Gorge as film<small>30 seconds with photos</small>');
  setHtml('#then-now-baldeney', 'Baldeneysee then and now<small>Aerial photos 1952 and 2024</small>');
  setHtml('.regions', 'Elevation data for <strong>Germany, Austria, Switzerland, Slovenia &amp; Northern Italy</strong> plus 20 km border zone.');
  setHtml('.privacy p', '<strong>Stays on your device.</strong><br />Camera, location and sensor data are processed locally. No account, no cloud upload.');
  setText('#about-close', 'Close');
  setText('#about-film', '🎬 Watch explainer films');
}

function injectLangToggle(current: AppLang): void {
  const aboutSetting = document.querySelector('#about .about-setting');
  if (!aboutSetting || document.getElementById('about-lang-setting')) return;
  const wrap = document.createElement('div');
  wrap.className = 'about-setting';
  wrap.id = 'about-lang-setting';
  wrap.setAttribute('role', 'group');
  wrap.innerHTML = `
    <p><b>🌍 Sprache / Language</b><br /><span>${current === 'en' ? 'Switch between German and English.' : 'Zwischen Deutsch und Englisch wechseln.'}</span></p>
    <div class="segmented">
      <button type="button" data-lang-choice="de" aria-pressed="${current === 'de'}">Deutsch</button>
      <button type="button" data-lang-choice="en" aria-pressed="${current === 'en'}">English</button>
    </div>
  `;
  aboutSetting.insertAdjacentElement('afterend', wrap);
  wrap.querySelectorAll<HTMLButtonElement>('[data-lang-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.langChoice === 'en' ? 'en' : 'de';
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        /* ignore */
      }
      const url = new URL(location.href);
      url.searchParams.set('lang', next);
      location.href = url.toString();
    });
  });
}

export function initLanguage(): void {
  const lang = detectLang();
  injectLangToggle(lang);
  if (lang === 'en') applyEnglish();
}
