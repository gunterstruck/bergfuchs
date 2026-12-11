// Records the BergFuchs promo films (about 30 s each) as MP4, 16:9 and 9:16: a hidden film
// („werbung“, src/film/promoStory.ts, „werbung-tasse“, src/film/mugPromoStory.ts,
// „werbung-tourflug“, src/film/flightPromoStory.ts, or „werbung-tasse-landschaft“,
// src/film/mugLandscapePromoStory.ts) runs in the real app without voice, record_film.mjs takes the picture, and this script cuts its four scenes
// into a stage of its own: an opening card, the app in a rounded frame with the step's title beside
// or above it and a progress bar, and a closing card with address and sources. Music underneath
// (or none). Nothing is uploaded.
//
//   npx vite build
//   node scripts/record_promo.mjs                       (the BergFuchs film, 16:9 and 9:16)
//   node scripts/record_promo.mjs --film=werbung-tasse  (the Tassen-Studio)
//   node scripts/record_promo.mjs --film=werbung-tourflug  (the tour flight over the Baldeneysee)
//   node scripts/record_promo.mjs --film=werbung-tasse-landschaft  (the landscape on the mug)
//   node scripts/record_promo.mjs --film=alle           (all four)
//   node scripts/record_promo.mjs --format=hochkant --ohne-musik --out=/pfad/zum/ordner
//   node scripts/record_promo.mjs --format=quer --zeitlupe=1   (quick look at the layout, 3D jerky)
//
// The stage is HTML drawn frame by frame in the same headless browser (deterministic: every
// picture is drawn for its own moment, nothing depends on how fast the machine is). The whole
// recording runs in slow motion (8× by default, 16× for the tour flight with the 3D mesh of
// Geobasis NRW; see record_film.mjs) because of the 3D views. The tour flight's recording is the
// only one that reaches past the app's own server: to www.gis.nrw.de and www.wmts.nrw.de, as the
// app does for its users.
//
// Result (default folder film-ausgabe/, not in git): bergfuchs-<film>-quer.mp4 (1920 × 1080) and
// bergfuchs-<film>-hochkant.mp4 (1080 × 1920), H.264/AAC, 30 fps.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { frameAt, partAt, promoTimeline, sceneWindows } from './film_cut.mjs';
import { FORMATS, FPS, MUSIC, ffmpeg, preview, record, run } from './record_film.mjs';

const require = createRequire(import.meta.url);
const ROOT = resolve(import.meta.dirname, '..');
const INTRO = 2.6;
const OUTRO = 4.6;
/** Where the music starts: past its intro, where the beat has come in (second 68 of 131). */
const MUSIC_FROM = 68;
const MUSIC_LEVEL = 0.5;

const BERGFUCHS_SCENES = [
  {
    name: 'berge',
    seconds: 5.6,
    step: 'Berge erkennen',
    title: 'Welcher Berg ist das?',
    lead: 'Namen, Höhe und Entfernung stehen im Bild. Ein Tipp zeigt mehr.',
    note: 'Am Schreibtisch: Bild aus dem Höhenmodell, draußen das Kamerabild.',
  },
  {
    name: 'sterne',
    seconds: 5.0,
    step: 'Sonne, Mond, Sterne',
    title: 'Was leuchtet da über dem Grat?',
    lead: 'Zeitregler in den Abend: Sternbilder und Planeten gehen auf.',
    note: 'Himmel des Aufnahmetags, gerechnet für den Wank.',
  },
  {
    name: 'damals',
    seconds: 4.8,
    step: 'Damals und heute',
    title: 'Wie sah es hier 1952 aus?',
    lead: 'Luftbilder von damals und heute, verglichen mit einem Regler.',
    note: 'Baldeneysee · Luftbilder: Geobasis NRW, Landesarchiv NRW',
  },
  {
    name: 'flug',
    seconds: 6.2,
    step: 'Tourflug in 3D',
    title: 'Die Tour von oben.',
    lead: 'GPX laden und als Flug ansehen, mit Fotos und als Video.',
    note: 'Beispieltour Partnachklamm · Vorschau',
  },
];

const BERGFUCHS_CREDITS = [
  'Echte App, im Browser am Schreibtisch aufgenommen: Berge und Himmel aus dem Höhenmodell, kein Kamerabild. Tourflug mit Software-Grafik, ohne Grafikkarte.',
  'Gipfel, Wege und Häuser © OpenStreetMap-Mitwirkende (ODbL) · Wikidata (CC0) · Höhen © Mapterhorn u. a. · Landbedeckung © ESA WorldCover 2021 (CC BY 4.0) · Sterne: HYG-Datenbank (CC BY-SA 4.0) · Sternbilder: d3-celestial (BSD-3-Clause)',
  'Luftbild 1952: Geobasis NRW, Hansa Luftbild AG, Landesarchiv NRW, Bestand RW 0230 (dl-de/by-2-0), Ausschnitt verkleinert · Luftbild 2024: Geobasis NRW (dl-de/zero-2-0) · Touren © OpenStreetMap-Mitwirkende (ODbL)',
];

const MUG_SCENES = [
  {
    name: 'auftritt',
    seconds: 5.4,
    step: 'Tour als Tasse',
    title: 'Deine Tour auf der Tasse.',
    lead: 'Ein Tipp auf der Tourkarte: Die Tasse erscheint in 3D, mit Linie, Profil und Zahlen.',
    note: 'Beispieltour Partnachklamm · Höhenlinien ausgedacht',
  },
  {
    name: 'gestalten',
    seconds: 7.0,
    step: 'Selbst gestalten',
    title: 'Dein Titel, deine Farben.',
    lead: 'Titel, Farben, eigenes Foto: Jede Änderung landet sofort auf der Tasse.',
    note: 'Das Bild entsteht auf dem Gerät, hochgeladen wird nichts.',
  },
  {
    name: 'emaille',
    seconds: 4.4,
    step: 'Zwei Formate',
    title: 'Panorama oder Emaille.',
    lead: 'Rundum auf der Keramiktasse oder eine Seite auf dem Emaille-Becher.',
    note: 'Panorama 21 × 8,5 cm · Emaille 9,6 × 8,5 cm · 300 DPI',
  },
  {
    name: 'druck',
    seconds: 5.8,
    step: 'Druckvorlage',
    title: 'Speichern, drucken lassen.',
    lead: 'Als PNG mit 300 DPI speichern und im Tassen-Editor bei CEWE hochladen.',
    note: 'BergFuchs verkauft nichts und bekommt nichts dafür.',
  },
];

const MUG_CREDITS = [
  'Echte App, im Browser am Schreibtisch aufgenommen; die 3D-Tasse mit Software-Grafik, ohne Grafikkarte. Beispieltour Partnachklamm, Höhenlinien auf der Tasse ausgedacht.',
  'Tour © OpenStreetMap-Mitwirkende (ODbL) · Höhen © Mapterhorn u. a.',
  'CEWE ist ein eigener Anbieter: BergFuchs ist kein Partner und bekommt für Bestellungen nichts. Die Maße der Druckvorlage sind eine Standardvorlage; wie das Bild sitzt, zeigt der Editor des Shops.',
];

const LANDSCAPE_SCENES = [
  {
    name: 'landschaft',
    seconds: 6.2,
    step: 'Karte unter der Route',
    title: 'Die echte Landschaft.',
    lead: 'Statt Höhenlinien: Wald, Wiesen, Wasser und Wege der Tour von oben, wie im Tourflug.',
    note: 'Beispieltour Partnachklamm · nur für Touren in Deutschland',
  },
  {
    name: 'abendlicht',
    seconds: 5.4,
    step: 'Goldene Stunde',
    title: 'Im warmen Abendlicht.',
    lead: 'Flaches Licht aus Nordwesten: Grate und Täler treten hervor.',
    note: 'Dasselbe Gelände, anderes Licht.',
  },
  {
    name: 'mondlicht',
    seconds: 5.6,
    step: 'Mondlicht',
    title: 'Oder im Mondschein.',
    lead: 'Nachtblau und Silber, dazu die Farben der Alpin-Nacht.',
    note: 'Wald, Wiese und Wasser bleiben zu erkennen.',
  },
  {
    name: 'druckbogen',
    seconds: 5.4,
    step: 'Druckvorlage',
    title: 'Fertig für den Druck.',
    lead: 'Als PNG mit 300 DPI speichern, die Quellen stehen klein im Bild.',
    note: 'Das Bild entsteht auf dem Gerät, hochgeladen wird nichts.',
  },
];

const LANDSCAPE_CREDITS = [
  'Echte App, im Browser am Schreibtisch aufgenommen; 3D-Tasse und Landschaft mit Software-Grafik, ohne Grafikkarte. Beispieltour Partnachklamm.',
  'Tour, Wege und Häuser © OpenStreetMap-Mitwirkende (ODbL) · Höhen © Mapterhorn u. a. · Landbedeckung © ESA WorldCover 2021 (CC BY 4.0)',
  'Wie die Landschaften gedruckt aussehen, zeigt erst ein Probedruck. Die Maße der Druckvorlage sind eine Standardvorlage.',
];

const FLIGHT_SCENES = [
  {
    name: 'abflug',
    seconds: 5.6,
    step: 'Tourflug in 3D',
    title: 'Ein Tipp, und du fliegst.',
    lead: 'Die Tour als Drohnenflug, die Linie liegt auf dem Gelände.',
    note: 'Beispielrunde Baldeneysee · 3D aus Luftbildern: Geobasis NRW',
  },
  {
    name: 'fotos',
    seconds: 5.2,
    step: 'Deine Fotos',
    title: 'Fotos am Ort der Aufnahme.',
    lead: 'Wo ein Foto entstand, bremst der Flug und zeigt es.',
    note: 'Foto der Kampmannbrücke: Sleske, CC BY-SA 4.0',
  },
  {
    name: 'abend',
    seconds: 5.2,
    step: 'Licht der Tour',
    title: 'Abendsonne am Südufer.',
    lead: 'Sonnenstand und Licht passen zur Tourzeit.',
    note: 'Beispielrunde am Abend des 12. Juli 2026',
  },
  {
    name: 'film',
    seconds: 6.6,
    step: 'Erinnerungsfilm',
    title: 'Als Film teilen.',
    lead: '30 Sekunden mit Musik, auf dem Gerät erzeugt. Start und Ziel auf Wunsch verborgen.',
    note: 'Wo der Browser Videos erzeugen kann.',
  },
];

const FLIGHT_CREDITS = [
  'Echte App, im Browser am Schreibtisch aufgenommen: Tourflug mit Software-Grafik, ohne Grafikkarte. Beispielrunde Baldeneysee mit drei Beispielfotos.',
  'Tour, Wege und Sehenswürdigkeiten © OpenStreetMap-Mitwirkende (ODbL) · Wikidata (CC0) · Höhen © Mapterhorn u. a. · Landbedeckung © ESA WorldCover 2021 (CC BY 4.0) · Luftbilder, 3D-Mesh und Gebäude © Geobasis NRW (dl-de/zero-2-0) · Archivwetter: Open-Meteo (CC BY 4.0)',
  'Fotos (Wikimedia Commons, verkleinert): Schloss Baldeney von Sir Gawain (CC BY-SA 2.0 DE) · Kampmannbrücke von Sleske (CC BY-SA 4.0) · Zeche Pörtingsiepen von Wiki05 (gemeinfrei)',
];

/**
 * The promo films: the film in the app, its scenes (cut by their marks), the texts of the opening
 * and closing cards and the sources. `film` goes to record_film.mjs (title, page to warm up, hosts
 * the recording may reach) and says how slow the recording runs.
 */
const PROMOS = {
  werbung: {
    film: { title: 'BergFuchs in 30 Sekunden', warm: '/?demo=wank', history: true },
    scenes: BERGFUCHS_SCENES,
    intro: {
      kicker: 'BERGFUCHS · KOSTENLOS IM BROWSER',
      title: 'Handy hoch,<br />Berg erkannt.',
      points: ['Gipfelnamen im Kamerabild.', 'Sonne, Mond und Sterne über dem Grat.', 'Die Tour als Flug in 3D.'],
    },
    outro: { title: 'Berge erkennen.<br />Sterne finden.<br />Touren fliegen.', claims: 'Kostenlos · ohne Konto · im Browser' },
    credits: BERGFUCHS_CREDITS,
  },
  'werbung-tasse': {
    film: { title: 'Die Tour als Tasse', warm: null, history: false },
    scenes: MUG_SCENES,
    intro: {
      kicker: 'BERGFUCHS · TASSEN-STUDIO',
      title: 'Deine Tour.<br />Deine Tasse.',
      points: ['Aus der GPX-Tour ein Druckbild.', 'Die Tasse in 3D, zum Drehen.', 'Speichern und drucken lassen.'],
    },
    outro: { title: 'Tour laden.<br />Tasse gestalten.<br />Drucken lassen.', claims: 'Kostenlos · ohne Konto · alles auf dem Gerät' },
    credits: MUG_CREDITS,
  },
  'werbung-tasse-landschaft': {
    film: { title: 'Die Landschaft auf der Tasse', warm: null, history: false },
    scenes: LANDSCAPE_SCENES,
    intro: {
      kicker: 'BERGFUCHS · TASSEN-STUDIO',
      title: 'Deine Tour.<br />Deine Landschaft.',
      points: ['Das Gelände der Tour unter der Route.', 'Am Tag, zur goldenen Stunde, im Mondlicht.', 'Als Druckvorlage mit 300 DPI.'],
    },
    outro: { title: 'Tour laden.<br />Licht wählen.<br />Tasse drucken lassen.', claims: 'Kostenlos · ohne Konto · alles auf dem Gerät' },
    credits: LANDSCAPE_CREDITS,
  },
  'werbung-tourflug': {
    film: { title: 'Deine Tour von oben', warm: null, history: false, hosts: ['www.gis.nrw.de', 'www.wmts.nrw.de'], slow: 16 },
    scenes: FLIGHT_SCENES,
    intro: {
      kicker: 'BERGFUCHS · TOURFLUG IN 3D',
      title: 'Deine Tour.<br />Von oben.',
      points: ['Die GPX-Tour als Drohnenflug.', 'Deine Fotos an ihrem Ort.', 'Als Erinnerungsfilm teilen.'],
    },
    outro: { title: 'GPX laden.<br />Abheben.<br />Als Film teilen.', claims: 'Kostenlos · ohne Konto · im Browser' },
    credits: FLIGHT_CREDITS,
  },
};

const MUSIC_CREDIT = 'Musik: Tropical Island House 2024 von Sascha Ende – ende.app (CC BY 4.0), gekürzt, leiser, ein- und ausgeblendet';

function args() {
  const out = { film: 'werbung', format: 'beide', music: true, out: join(ROOT, 'film-ausgabe'), url: '', slow: null };
  for (const arg of process.argv.slice(2)) {
    const [key, value = ''] = arg.replace(/^--/, '').split('=');
    if (key === 'film') out.film = value;
    else if (key === 'format') out.format = value;
    else if (key === 'ohne-musik') out.music = false;
    else if (key === 'out') out.out = resolve(value);
    else if (key === 'url') out.url = value;
    else if (key === 'zeitlupe') out.slow = Number(value);
    else throw new Error(`Unbekannte Angabe: ${arg}`);
  }
  if (out.film !== 'alle' && !PROMOS[out.film]) throw new Error(`--film=${Object.keys(PROMOS).join(', ')} oder alle`);
  if (out.format !== 'beide' && !FORMATS[out.format]) throw new Error('--format=quer, hochkant oder beide');
  if (out.slow !== null && !(out.slow >= 1 && out.slow <= 16)) throw new Error('--zeitlupe=1 bis 16');
  return out;
}

const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** The stage: one page for all frames; `window.draw(state)` sets it to one moment. */
function stageHtml(promo, formatName, music) {
  const icon = pathToFileURL(join(ROOT, 'public/icons/bergfuchs.svg')).href;
  const { scenes, intro, outro } = promo;
  const credits = [...promo.credits, ...(music ? [MUSIC_CREDIT] : []), 'Alle Quellen: bergfuchs.vercel.app/lizenz.html'];
  return `<!doctype html><html lang="de"><head><meta charset="utf-8" /><style>
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; }
  body { font-family: Inter, system-ui, sans-serif; color: #162033; background: #eef6f4; font-synthesis: none; }
  .layer { position: absolute; inset: 0; }
  #scene { background: radial-gradient(circle at 85% 0%, #d8faf3 0, transparent 38%), linear-gradient(160deg, #f8fafc 50%, #e6f6f2); }
  header { position: absolute; display: flex; align-items: center; gap: 14px; }
  header img { width: 52px; height: 52px; border-radius: 14px; }
  header b { font-size: 34px; font-weight: 900; letter-spacing: .08em; color: #08756d; }
  header span { margin-left: auto; font-size: 24px; font-weight: 700; color: #607084; }
  .text { position: absolute; }
  .step { display: flex; align-items: center; gap: 14px; font-size: 26px; font-weight: 900; letter-spacing: .1em; text-transform: uppercase; color: #08756d; }
  .step i { display: inline-grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; background: #f97316; color: #fff; font-style: normal; letter-spacing: 0; font-size: 24px; }
  .title { margin: 14px 0 0; font-weight: 900; letter-spacing: -.03em; line-height: 1.04; }
  .lead { margin: 22px 0 0; color: #44566a; line-height: 1.4; }
  .frame { position: absolute; overflow: hidden; border-radius: 26px; background: #071714; box-shadow: 0 0 0 5px #8fdcd1, 0 26px 60px #0b27233d; }
  .frame img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .bars { position: absolute; display: flex; gap: 12px; }
  .bars i { flex: 1; height: 10px; border-radius: 5px; background: #d5e4e1; overflow: hidden; }
  .bars b { display: block; height: 100%; width: 0; background: #f97316; }
  .note { position: absolute; color: #607084; font-size: 22px; font-weight: 600; }
  .card { display: flex; flex-direction: column; justify-content: center; color: #fff; }
  #intro { background: radial-gradient(circle at 80% 10%, #14b8a6 0, transparent 45%), linear-gradient(155deg, #0d9488, #08756d 55%, #064e48); }
  #outro { background: radial-gradient(circle at 20% 0%, #134e4a 0, transparent 45%), #0e1a27; }
  .card img { width: 120px; height: 120px; border-radius: 30px; box-shadow: 0 16px 40px #0005; }
  .kicker { margin: 34px 0 0; font-size: 26px; font-weight: 900; letter-spacing: .16em; color: #ccfbf1; }
  .card h1 { margin: 18px 0 0; font-weight: 900; letter-spacing: -.035em; line-height: 1.02; }
  .card ul { margin: 30px 0 0; padding: 0; list-style: none; font-size: 36px; font-weight: 700; line-height: 1.5; color: #e6fffa; }
  .accent { width: 150px; height: 12px; margin: 34px 0 0; border-radius: 6px; background: #fdba74; }
  .url { margin: 30px 0 0; font-size: 48px; font-weight: 900; }
  .claims { margin: 22px 0 0; font-size: 30px; font-weight: 700; color: #ccfbf1; }
  .credits { margin: 34px 0 0; font-size: 15px; line-height: 1.45; color: #9fb4b0; }
  .credits p { margin: 0 0 6px; }

  /* 16:9: text left, the app right. */
  .quer header { left: 90px; right: 90px; top: 56px; }
  .quer .text { left: 90px; width: 450px; top: 250px; }
  .quer .title { font-size: 58px; }
  .quer .lead { font-size: 29px; }
  .quer .frame { left: 600px; top: 176px; width: 1250px; height: 703px; }
  .quer .bars { left: 90px; width: 450px; top: 869px; }
  .quer .note { left: 600px; width: 1250px; top: 908px; }
  .quer .card { padding: 0 160px; }
  .quer .card h1 { font-size: 100px; max-width: 1400px; }
  .quer #outro h1 { font-size: 86px; }
  .quer .credits { max-width: 1600px; font-size: 17px; }

  /* 9:16: title above, the app below. */
  .hochkant header { left: 108px; right: 108px; top: 50px; }
  .hochkant header span { font-size: 22px; }
  .hochkant .text { left: 108px; right: 108px; top: 128px; }
  .hochkant .title { font-size: 54px; white-space: nowrap; }
  .hochkant .lead { display: none; }
  .hochkant .frame { left: 108px; top: 262px; width: 864px; height: 1536px; }
  .hochkant .bars { left: 108px; right: 108px; top: 1828px; }
  .hochkant .note { left: 108px; right: 108px; top: 1858px; font-size: 21px; }
  .hochkant .card { padding: 0 90px; }
  .hochkant .card h1 { font-size: 92px; }
  .hochkant #outro h1 { font-size: 80px; }
  .hochkant .card ul { font-size: 38px; }
  .hochkant .credits { font-size: 19px; }
</style></head><body class="${formatName}">
  <div id="scene" class="layer">
    <header><img src="${icon}" alt="" /><b>BERGFUCHS</b><span>Echte App</span></header>
    <div class="text"><div class="step"><i></i><span></span></div><h2 class="title"></h2><p class="lead"></p></div>
    <div class="frame"><img class="before" alt="" /><img class="now" alt="" /></div>
    <div class="bars">${scenes.map(() => '<i><b></b></i>').join('')}</div>
    <div class="note"></div>
  </div>
  <div id="intro" class="layer card">
    <img src="${icon}" alt="" />
    <div class="kicker">${escape(intro.kicker)}</div>
    <h1>${intro.title}</h1>
    <ul>${intro.points.map((point) => `<li>${escape(point)}</li>`).join('')}</ul>
    <div class="accent"></div>
    <div class="url">bergfuchs.vercel.app</div>
  </div>
  <div id="outro" class="layer card">
    <img src="${icon}" alt="" />
    <h1>${outro.title}</h1>
    <div class="accent"></div>
    <div class="claims">${escape(outro.claims)}</div>
    <div class="url">bergfuchs.vercel.app</div>
    <div class="credits">${credits.map((line) => `<p>${escape(line)}</p>`).join('')}</div>
  </div>
<script>
  const SCENES = ${JSON.stringify(scenes)};
  const $ = (selector) => document.querySelector(selector);
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const ease = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };
  /** Fades and slides an element in from below, starting at \`from\` seconds, over \`span\`. */
  const rise = (el, t, from, span = 0.45, dy = 26) => {
    const k = ease((t - from) / span);
    el.style.opacity = k;
    el.style.transform = 'translateY(' + ((1 - k) * dy).toFixed(1) + 'px)';
  };
  async function show(img, src) {
    if (!src) { img.hidden = true; return; }
    img.hidden = false;
    if (img.dataset.src !== src) {
      img.dataset.src = src;
      img.src = src;
      await img.decode();
    }
  }
  /** One moment: part (intro, scene, outro), its own time, the app pictures and the progress. */
  window.draw = async (state) => {
    const intro = $('#intro');
    const outro = $('#outro');
    const sceneIndex = Math.max(0, Math.min(SCENES.length - 1, state.index));
    const scene = SCENES[sceneIndex];
    $('.step i').textContent = String(sceneIndex + 1);
    $('.step span').textContent = scene.step;
    $('.title').textContent = scene.title;
    $('.lead').textContent = scene.lead;
    $('.note').textContent = scene.note;
    await show($('.frame .now'), state.app);
    await show($('.frame .before'), state.before);
    // The new scene's picture comes in over the last picture of the one before.
    $('.frame .now').style.opacity = state.before ? ease(state.local / 0.35) : 1;
    const local = state.kind === 'scene' ? state.local : state.kind === 'intro' ? 0 : 99;
    rise($('.text'), local, 0, 0.4, 22);
    rise($('.note'), local, 0.15, 0.4, 10);
    document.querySelectorAll('.bars b').forEach((bar, i) => {
      bar.style.width = (100 * (i < state.index ? 1 : i > state.index ? 0 : clamp(state.local / SCENES[i].seconds))) + '%';
    });

    // Opening card: its lines come in one after another, then it slides up and away.
    intro.hidden = state.kind !== 'intro';
    if (state.kind === 'intro') {
      const t = state.local;
      [...intro.children].forEach((el, i) => rise(el, t, 0.05 + i * 0.12, 0.45));
      const away = ease((t - (state.length - 0.4)) / 0.4);
      intro.style.transform = 'translateY(' + (-100 * away).toFixed(2) + '%)';
    }
    // Closing card: fades in over the last scene, then its lines.
    outro.hidden = state.kind !== 'outro';
    if (state.kind === 'outro') {
      const t = state.local;
      outro.style.opacity = ease(t / 0.4);
      [...outro.children].forEach((el, i) => rise(el, t, 0.15 + i * 0.1, 0.45));
    }
  };
</script></body></html>`;
}

/** Draws every frame of the film on the stage and writes them as JPEG files. */
async function compose(browser, take, promo, formatName, workdir, music) {
  const [width, height] = FORMATS[formatName].size;
  const SCENES = promo.scenes;
  const windows = sceneWindows(take.marks, SCENES.map((scene) => scene.name));
  for (const scene of SCENES) {
    const span = (windows[scene.name].end - windows[scene.name].start) / 1000;
    if (span < scene.seconds) console.warn(`Szene ${scene.name} ist nur ${span.toFixed(1)} s lang, gebraucht ${scene.seconds} s: das letzte Bild bleibt stehen.`);
  }
  const timeline = promoTimeline(INTRO, SCENES, OUTRO);
  const frames = take.frames;
  const appAt = (index, seconds) => {
    const window = windows[SCENES[index].name];
    const at = Math.min(window.start + seconds * 1000, window.end);
    return pathToFileURL(frames[frameAt(frames, at)].file).href;
  };
  const stageFile = join(workdir, `${formatName}-stage.html`);
  writeFileSync(stageFile, stageHtml(promo, formatName, music));
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  // Only files: the stage and the frames.
  await context.route(/^https?:\/\//, (route) => route.abort());
  const page = await context.newPage();
  await page.goto(pathToFileURL(stageFile).href);
  await page.evaluate(() => document.fonts.ready);
  const outDir = join(workdir, `${formatName}-promo`);
  mkdirSync(outDir, { recursive: true });
  const count = Math.round(timeline.total * FPS);
  for (let n = 0; n < count; n++) {
    const t = n / FPS;
    const part = partAt(timeline, t);
    const local = t - part.start;
    const state = { kind: part.kind, index: part.index, local, length: part.end - part.start, app: null, before: null };
    if (part.kind === 'intro') state.app = appAt(0, 0);
    else if (part.kind === 'scene') {
      state.app = appAt(part.index, local);
      if (part.index > 0 && local < 0.35) state.before = appAt(part.index - 1, SCENES[part.index - 1].seconds);
    } else state.app = appAt(SCENES.length - 1, SCENES.at(-1).seconds);
    await page.evaluate((s) => window.draw(s), state);
    await page.screenshot({ path: join(outDir, `${String(n).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 });
  }
  await context.close();
  return { dir: outDir, seconds: timeline.total, count };
}

async function encode({ dir, seconds }, music, target) {
  const input = ['-y', '-v', 'error', '-framerate', String(FPS), '-i', join(dir, '%05d.jpg')];
  const filters = ['[0:v]format=yuv420p[v]'];
  if (music) {
    input.push('-ss', String(MUSIC_FROM), '-i', MUSIC);
    filters.push(`[1:a]atrim=0:${seconds.toFixed(3)},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,volume=${MUSIC_LEVEL},afade=t=in:st=0:d=0.4,afade=t=out:st=${(seconds - 2).toFixed(3)}:d=2[a]`);
  } else {
    input.push('-f', 'lavfi', '-t', seconds.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo');
    filters.push('[1:a]anull[a]');
  }
  await run(ffmpeg, [
    ...input,
    '-filter_complex', filters.join(';'),
    '-map', '[v]', '-map', '[a]',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-r', String(FPS),
    '-c:a', 'aac', '-b:a', '160k',
    '-t', seconds.toFixed(3), '-movflags', '+faststart',
    target,
  ]);
}

export { PROMOS, compose, encode };

// As a script (the parts above can be imported to cut a recording again).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();

async function main() {
  const options = args();
  const { chromium } = require('playwright');
  mkdirSync(options.out, { recursive: true });
  const work = mkdtempSync(join(tmpdir(), 'bergfuchs-werbung-'));
  const server = options.url ? { url: options.url, stop: () => undefined } : await preview();
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  try {
    for (const filmId of options.film === 'alle' ? Object.keys(PROMOS) : [options.film]) {
      const promo = PROMOS[filmId];
      for (const formatName of options.format === 'beide' ? Object.keys(FORMATS) : [options.format]) {
        const target = join(options.out, `bergfuchs-${filmId}-${formatName}.mp4`);
        const slow = options.slow ?? promo.film.slow ?? 8;
        console.log(`Aufnahme ${filmId} (${formatName}), Zeitlupe ${slow}× …`);
        const take = await record(browser, server.url, filmId, formatName, work, slow, { film: promo.film, cards: false });
        console.log(`Schnitt (${formatName}) …`);
        const stage = await compose(browser, take, promo, formatName, work, options.music);
        await encode(stage, options.music, target);
        console.log(`${target}: ${stage.seconds.toFixed(1)} s, ${stage.count} Bilder`);
      }
    }
  } finally {
    await browser.close();
    server.stop();
    rmSync(work, { recursive: true, force: true });
  }
}
