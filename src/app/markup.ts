import { DEMO_SPOTS } from './demoSpots';
import { FILM_CHOICE_MARKUP } from '../film/chooser';
import { FILM_CREDITS_HTML } from '../film/film';
import { ABOUT_MARKUP, APP_VERSION, INFO_ICON } from './about';
import { HERO_SCENE_MARKUP } from './heroScene';
import { EXAMPLE_FILMS } from './exampleFilms';
import { LANDING_TOUR_MARKUP, SCAN_ICON, TOUR_BAR_MARKUP, TOUR_FILE_INPUT, TOUR_ICON, TOUR_SHEET_MARKUP } from '../tour/tourUi';
import { BIKE_PANEL_MARKUP } from '../tour/bike';
import { mapStyleMarkup, osmAttribution } from '../render/mapStyle';
import { TRANSFER_MARKUP } from '../share/transferUi';
import { DESK_MARKUP, DROP_MARKUP } from '../desk/deskView';
import { AREA_NAMES } from '../terrain/coverageArea';
import { SKY_BAR_MARKUP, SKY_TOGGLE_MARKUP } from '../sky/skyBar';
import { NIGHT_CONTROLS_MARKUP } from '../sky/nightSettings';
import { WEATHER_LINK, WEATHER_URL } from '../ui/describe';
import './landingCards.css';
import './farbwelten.css';

const BALDENEY_FILM = EXAMPLE_FILMS['example-film-open'];
const RIDE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m8 11 8-3-3 8-2-3-3-2Z" fill="currentColor" stroke="none"/></svg>';
const LOCK_ICON = '<svg class="privacy-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2.2"/><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7"/><path d="M12 14.6v2"/></svg>';
const MEMORIES_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 20H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5l2 3h8a2 2 0 0 1 2 2v3M2 9h19"/><rect x="11" y="13" width="11" height="8" rx="2"/><circle cx="16.5" cy="17" r="1.7"/></svg>';
const SHARE_APP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>';

export const APP_MARKUP = `
  <main class="landing" id="landing">
    <header class="brand"><button type="button" class="brand-fox" id="brand-fox" aria-label="Farbwelt wechseln"><img src="/icons/bergfuchs.svg" alt="" /></button><span>BergFuchs</span><span class="version">${APP_VERSION}</span><button type="button" class="film-button" id="film-start" aria-label="Filme ansehen" aria-haspopup="dialog"><span aria-hidden="true">🎬</span>Filme</button><button type="button" class="info-button share-app-button" id="app-share" aria-label="BergFuchs-Link teilen" title="App-Link teilen">${SHARE_APP_ICON}</button><button type="button" class="info-button" id="info-open" aria-label="Info, Datenschutz und Impressum" title="Info und Impressum">${INFO_ICON}</button></header>
    <section class="hero">
      <h1>Berge erkennen.<br /> Touren erleben.</h1>
      <div class="hero-entries" id="hero-entries">
        <div class="hero-entry">
          ${HERO_SCENE_MARKUP}
          <button class="hero-entry-action" id="start" type="button"><strong>Berge erkennen</strong><small>Live mit der Kamera<span class="hero-entry-arrow" aria-hidden="true"></span></small></button>
        </div>
        <div class="hero-entry hero-entry-tour">
          <div class="hero-tour-preview" aria-hidden="true">
            <img class="hero-tour-landscape" src="/images/einstieg-baldeneysee.webp" alt="" decoding="async" fetchpriority="high" />
            <video class="hero-tour-video" data-src="/video/einstieg-baldeneysee-abendflug.mp4" muted playsinline preload="none"></video>
            <span class="hero-tour-place">Baldeneysee</span>
            <img class="hero-tour-photo" src="/images/einstieg-kampmannbruecke.webp" alt="" decoding="async" />
          </div>
          <button class="hero-entry-action" id="flight-baldeney" type="button"><strong>Tour in 3D erleben</strong><small>Baldeneysee mit KI-Bildern<span class="hero-entry-arrow" aria-hidden="true"></span></small></button>
          <button class="hero-preview-toggle" type="button" aria-controls="hero-entries" aria-label="Vorschau pausieren" hidden>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path class="pause" d="M7 5h4v14H7zM14 5h4v14h-4z"/><path class="play" d="M7 4v16l13-8z"/></svg>
          </button>
        </div>
      </div>
      <div class="landing-cards">
        ${LANDING_TOUR_MARKUP}
        <button class="landing-film-card" id="example-film-open" type="button">
          <span class="landing-film-preview" aria-hidden="true">
            <img src="${BALDENEY_FILM.poster}" alt="" loading="lazy" decoding="async" />
            <span class="landing-film-play"></span>
            <span class="landing-film-duration">0:30</span>
          </span>
          <span class="landing-card-copy">
            <strong>30-Sekunden-Beispielfilm</strong>
            <small>Baldeneysee-Tour mit KI-Bildern</small>
          </span>
        </button>
        <div class="landing-utilities">
          <button type="button" class="landing-utility landing-utility-wide" id="ride-recover" hidden>${RIDE_ICON}<strong>Aufnahme fortsetzen</strong></button>
          <button type="button" class="landing-utility" id="landing-tour-scan">${SCAN_ICON}<span class="landing-card-copy"><strong>QR-Code</strong><small>Tour sofort öffnen</small></span></button>
          <button type="button" class="landing-utility" id="ride-free">${RIDE_ICON}<span class="landing-card-copy"><strong>Freie Fahrt</strong><small>Ohne Route loslegen</small></span></button>
          <button type="button" class="landing-utility landing-utility-wide" id="memories-open">${MEMORIES_ICON}<span class="landing-card-copy"><strong>Meine Erinnerungen</strong><small>Gespeicherte Touren und 3D-Flüge</small></span></button>
        </div>
      </div>
      <details class="demo-picker">
        <summary class="demo-more">Weitere Beispiele ohne Standort</summary>
        <div class="demo-spots">
          <button type="button" class="demo-now demo-wide" id="demo-now" data-demo="wank">Panorama vom Wank<small>Blick zur Zugspitze, ohne Kamera</small></button>
          ${DEMO_SPOTS.filter((spot) => spot.id !== 'wank').map((spot) => `<button type="button" data-demo="${spot.id}">${spot.label}</button>`).join('')}
          <button type="button" class="demo-3d" id="flight-demo">Partnachklamm in 3D<small>Tourflug ohne Standort</small></button>
          <button type="button" class="demo-3d" id="example-film-partnach">Partnachklamm als Film<small>30 Sekunden mit Fotos</small></button>
          <button type="button" class="demo-3d" id="then-now-baldeney">Baldeneysee damals und heute<small>Luftbilder 1952 und 2024</small></button>
        </div>
      </details>
      <p class="regions">Höhendaten für <strong>${AREA_NAMES}</strong> samt 20 km Grenzgebiet.</p>
      <p class="install-hint" id="ios-install" hidden><strong>Tipp fürs iPhone:</strong> In Safari auf <span aria-label="Teilen">„Teilen“</span> und dann auf „Zum Home-Bildschirm“ tippen. Dann startet BergFuchs wie eine App, und offline gespeicherte Gegenden bleiben erhalten.</p>
      <div class="privacy">${LOCK_ICON}<p><strong>Bleibt auf deinem Gerät.</strong><br />Kamera, Standort und Sensordaten verarbeitet BergFuchs lokal. Deine Strecke speichert es, wenn du die Fahrtaufzeichnung startest.</p></div>
      <p class="dedication">Für meinen lieben Freund<strong><span aria-hidden="true">♣</span> Olav Göb</strong></p>
    </section>
    <footer><span class="landing-legal"><button type="button" class="link-button" data-about="about-imprint-section">Impressum</button> · <a href="/datenschutz.html" target="_blank">Datenschutz</a> · <a href="/lizenz.html" target="_blank">Lizenz</a></span><br />Gipfel: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap-Mitwirkende, ODbL</a> · Wikidata (CC0) · Höhen: <a href="https://mapterhorn.com/attribution" target="_blank" rel="noreferrer">© Mapterhorn</a> u. a.<br /><span class="landing-credits">Film: ${FILM_CREDITS_HTML}</span></footer>
    <div class="theme-toast" id="theme-toast" role="status" hidden><span class="theme-toast-dot" id="theme-toast-dot" aria-hidden="true"></span><span id="theme-toast-text"></span></div>
    <div class="theme-toast" id="landing-toast" role="status" hidden></div>
    ${ABOUT_MARKUP}
  </main>
${FILM_CHOICE_MARKUP}
  <dialog class="about example-film-player" id="example-film" aria-labelledby="example-film-title">
    <header class="about-head">
      <h2 id="example-film-title">${BALDENEY_FILM.title}</h2>
      <button type="button" class="about-close" id="example-film-close">Schließen</button>
    </header>
    <div class="about-body">
      <video controls playsinline preload="none" aria-label="${BALDENEY_FILM.description}"></video>
      <p class="example-film-status" id="example-film-status" role="status" hidden>Film wird gepuffert …</p>
      <div class="ride-actions">
        <button type="button" class="ride-primary" id="example-film-share" hidden>Teilen</button>
        <button type="button" class="ride-primary" id="example-film-own">Mit eigener Tour ausprobieren</button>
        <a id="example-film-credits" href="${BALDENEY_FILM.credits}">Foto- und Musikquellen</a>
      </div>
    </div>
  </dialog>
  ${DESK_MARKUP.trim()}
  <main class="camera-screen" id="camera-screen" hidden>
    <video id="camera" autoplay muted playsinline></video>
    <canvas id="camera-freeze" class="camera-freeze" hidden aria-hidden="true"></canvas>
    <canvas id="demo-canvas" class="layer" hidden aria-hidden="true"></canvas>
    <div class="shade"></div>
    <canvas id="ridge-canvas" class="layer" aria-hidden="true"></canvas>
    <canvas id="map-canvas" class="layer" role="img" aria-label="Karte in Blickrichtung mit deinem Standort, der aktiven Tour und den Zielen der Umgebung" hidden></canvas>
    <div class="peak-overlay" id="peak-overlay" aria-live="polite"></div>
    <header class="camera-header">
      <button class="icon-button" id="close" aria-label="Kamera schließen">←</button>
      <div class="live-status"><span></span><strong id="status">Starte …</strong></div>
      <div class="header-actions">
        <button class="icon-button" id="sky-open" type="button" aria-label="Sonne &amp; Mond" title="Sonne &amp; Mond" aria-pressed="false" aria-controls="sky-bar">☀</button>
        <button class="icon-button" id="tour-open" aria-label="Touren">${TOUR_ICON}</button>
        <button class="icon-button" id="search-open" aria-label="Berg suchen"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg></button>
        <button class="icon-button" id="debug-toggle" aria-expanded="false" aria-controls="debug-panel" aria-label="Messwerte anzeigen">⚙</button>
      </div>
    </header>
    ${mapStyleMarkup('bike-map-style', 'map-canvas', true)}
    <div class="target-bar" id="target-bar" hidden>
      <button type="button" class="target-chip" id="target-chip"><span class="target-dot" aria-hidden="true"></span><span id="target-text"></span></button>
      <button type="button" class="target-clear" id="target-clear" aria-label="Zielführung beenden">×</button>
    </div>
    ${TOUR_BAR_MARKUP.trim()}
    <div class="place-bar" id="place-bar" hidden>
      <p id="place-text">Tippe im Bild auf die Kuppe.</p>
      <div class="place-actions"><button type="button" id="place-here">Mein Standort</button><button type="button" id="place-cancel">Abbrechen</button></div>
    </div>
    ${SKY_BAR_MARKUP.trim()}
    <div class="target-arrow" id="target-arrow" hidden aria-hidden="true"><span class="target-arrow-head">➜</span><span id="target-arrow-text"></span></div>
    <div class="banner" id="banner" hidden></div>
    <div class="toast" id="toast" hidden></div>
    <aside class="debug-panel" id="debug-panel" hidden>
      <div class="panel-heading"><div><p class="eyebrow">DEBUG-MODUS</p><h2>Messwerte</h2></div><span id="sensor-quality" class="quality">wartet</span></div>
      <dl>
        <div><dt>GPS</dt><dd id="gps-value">–</dd></div>
        <div><dt>Genauigkeit</dt><dd id="accuracy-value">–</dd></div>
        <div><dt>Region</dt><dd id="region-value">–</dd></div>
        <div><dt>Standorthöhe (DEM)</dt><dd id="ground-value">–</dd></div>
        <div><dt>Heading Sensor</dt><dd id="heading-value">–</dd></div>
        <div><dt>Quelle · Kompass ±</dt><dd id="source-value">–</dd></div>
        <div><dt>Pitch / Roll</dt><dd id="tilt-value">–</dd></div>
        <div><dt>Rohwerte α β γ</dt><dd id="raw-value">–</dd></div>
        <div><dt>Korrektur manuell</dt><dd id="manual-value">–</dd></div>
        <div><dt>Korrektur Einrasten</dt><dd id="auto-value">–</dd></div>
        <div><dt>Einrasten</dt><dd id="align-value">–</dd></div>
        <div><dt>Horizont · FPS</dt><dd id="perf-value">–</dd></div>
        <div><dt>Kamera</dt><dd id="camera-value">–</dd></div>
      </dl>
      <label>Heading-Korrektur <output id="offset-output">0°</output><input id="offset" type="range" min="-30" max="30" step="0.1" value="0" /></label>
      <label>Pitch-Korrektur <output id="pitch-output">0°</output><input id="pitch-offset" type="range" min="-10" max="10" step="0.1" value="0" /></label>
      <label>Kamera-Sichtfeld (lange Seite) <output id="fov-output">64°</output><input id="fov" type="range" min="35" max="95" step="0.5" value="64" /></label>
      <label>Deckkraft der Linie <output id="alpha-output">25 %</output><input id="line-alpha" type="range" min="0.1" max="0.7" step="0.05" value="0.25" /></label>
      <label class="check"><input id="auto-align" type="checkbox" checked /> Automatisch einrasten</label>
      <label class="check"><input id="show-detected" type="checkbox" /> Erkannte Bild-Skyline zeigen</label>
      <label class="check"><input id="show-places" type="checkbox" /> Städte als Orientierung zeigen</label>
      ${SKY_TOGGLE_MARKUP}
      ${NIGHT_CONTROLS_MARKUP.trim()}
      <div class="demo-only" hidden>
        <label>Blickrichtung (Demo) <output id="demo-heading-output">–</output><input id="demo-heading" type="range" min="0" max="360" step="0.5" value="200" /></label>
        <label class="check"><input id="simulate-error" type="checkbox" /> Kompassfehler simulieren (+6° / +1°)</label>
      </div>
      <div class="debug-actions">
        <button type="button" id="reset-alignment">Ausrichtung zurücksetzen</button>
        <button type="button" id="save-measurement">Messpunkt speichern</button>
        <button type="button" id="save-offline">Umgebung offline speichern</button>
      </div>
      <p class="debug-note">Ziehen verschiebt die Linie, zwei Finger ändern Sichtfeld und Neigung. Anker: Label antippen, „Im Bild ausrichten“ wählen und danach die echte Spitze antippen. Nachts: Mond, Planet oder hellen Stern antippen und danach seine echte Stelle im Bild.</p>
    </aside>
    <section class="sheet info-sheet" id="info-sheet" role="dialog" aria-labelledby="info-title" hidden>
      <header class="sheet-head">
        <div><p class="eyebrow" id="info-kind">Gipfel</p><h2 id="info-title">–</h2></div>
        <button type="button" class="sheet-close" id="info-close" aria-label="Schließen">×</button>
      </header>
      <dl class="facts" id="info-facts"></dl>
      <p class="sight" id="info-sight"></p>
      <p class="info-weather" id="info-weather">Dunst, Nebel und Wolken kennt das Höhenmodell nicht. <a href="${WEATHER_URL}" target="_blank" rel="noreferrer">${WEATHER_LINK} ↗</a></p>
      <figure class="section-figure">
        <svg id="info-section" viewBox="0 0 320 120" preserveAspectRatio="none" role="img" aria-label="Geländeschnitt von dir zum Ziel, Erdkrümmung eingerechnet"></svg>
        <figcaption><span id="info-section-left">Du</span><span id="info-section-caption">Geländeschnitt</span><span id="info-section-right"></span></figcaption>
      </figure>
      <p class="info-note" id="info-note"></p>
      <div class="sheet-actions" id="info-actions"></div>
      <p class="info-source" id="info-source"></p>
    </section>
    <section class="sheet search-sheet" id="search-sheet" role="dialog" aria-label="Berg suchen" hidden>
      <form class="search-form" id="search-form" role="search">
        <input id="search-input" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Berg, Turm oder Burg …" aria-label="Name" />
        <button type="button" class="search-close" id="search-close">Fertig</button>
      </form>
      <p class="search-hint" id="search-hint"></p>
      <ol class="search-results" id="search-results"></ol>
      <button type="button" class="own-add" id="own-add">＋ Eigenes Ziel anlegen</button>
      <div class="own-transfer"><span>Eigene Ziele</span><button type="button" id="own-export">Weitergeben</button><button type="button" id="own-import">Empfangen</button></div>
    </section>
    <section class="sheet own-sheet" id="own-sheet" role="dialog" aria-labelledby="own-title" hidden>
      <header class="sheet-head">
        <div><p class="eyebrow" id="own-kind">Neues Ziel</p><h2 id="own-title">–</h2></div>
        <button type="button" class="sheet-close" id="own-close" aria-label="Abbrechen">×</button>
      </header>
      <p class="sight" id="own-sight"></p>
      <form class="own-form" id="own-form">
        <label for="own-name">Name</label>
        <input id="own-name" type="text" enterkeyhint="done" autocomplete="off" maxlength="60" placeholder="z. B. Auf dem Pollen" />
        <div class="sheet-actions"><button type="submit" class="primary-action" id="own-save">Speichern</button><button type="button" id="own-retry">Neu antippen</button></div>
      </form>
      <p class="info-source">Eigene Ziele bleiben auf diesem Gerät, im Speicher des Browsers. Sie werden nirgends hochgeladen.</p>
    </section>
    ${TOUR_SHEET_MARKUP.trim()}
    <div class="permission-card" id="permission-card">
      <div class="spinner"></div><h2>BergFuchs richtet sich ein</h2><p id="permission-message">Kamera, Standort und Bewegungssensor werden angefragt.</p>
    </div>
    <div class="camera-footer">
      <span id="visible-count">0 Gipfel im Blick</span>
      <span id="mode-chip" class="mode-chip">ungefähr</span>
      <span id="heading-chip">–°</span>
      <button type="button" class="icon-button map-toggle" id="map-toggle" aria-pressed="false" aria-label="Karte zeigen"></button>
    </div>
    ${BIKE_PANEL_MARKUP.trim()}
    <details class="attribution" id="attribution">
      <summary>© OpenStreetMap-Mitwirkende · Wikidata · Höhen: Mapterhorn u. a.</summary>
      <p>${osmAttribution} · Wege und Landschaft: <a href="https://versatiles.org/terms/" target="_blank" rel="noreferrer">VersaTiles</a></p>
      <div id="attribution-list"></div>
    </details>
  </main>
  ${TOUR_FILE_INPUT}
  ${TRANSFER_MARKUP.trim()}
  ${DROP_MARKUP}
`;
