// Records a BergFuchs film as MP4: the film runs in the real app in a browser without a window, a
// screencast takes the picture, ffmpeg adds Thorsten's sentences at the moments the app played them,
// the music underneath (quieter while he speaks) and subtitles. With a title card before and a card
// with address and sources after. Nothing is uploaded; the files stay in the output folder.
//
//   npx vite build
//   node scripts/record_film.mjs --film=sonne                 (16:9 and 9:16)
//   node scripts/record_film.mjs --film=sonne --format=quer   (only 16:9)
//   node scripts/record_film.mjs --film=tour --ohne-musik --out=/pfad/zum/ordner
//   node scripts/record_film.mjs --film=tourflug --zeitlupe=8   (slow motion, see below)
//
// Slow motion (`--zeitlupe=N`, default per film, 8 for the tour flight): without a graphics chip,
// Chromium draws the 3D flight with a few pictures a second. In slow motion the page runs N times
// slower (performance.now, Date.now, requestAnimationFrame, setTimeout/setInterval, sound and video,
// CSS animations), the recording takes N times as long, and the cut puts it back to normal speed:
// N times as many pictures per second of film. The app itself is unchanged.
//
// Result (default folder film-ausgabe/, not in git):
//   bergfuchs-<film>-quer.mp4       1920 × 1080, H.264/AAC, 30 fps, subtitles as a text track
//   bergfuchs-<film>-hochkant.mp4   1080 × 1920, the phone layout
//   bergfuchs-<film>-<format>.srt   the subtitles on their own (for YouTube)
//
// Needs Playwright with Chromium (`npm i -D playwright && npx playwright install chromium`, not in
// package.json on purpose) and ffmpeg with libx264 (FFMPEG_PATH, otherwise `ffmpeg` from PATH).
// The browser only reaches the local server: all other requests are blocked. The films show the
// sky of the recording day in Europe/Berlin time.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { concatList, duckExpression, speechCues, subtitles } from './film_cut.mjs';

const require = createRequire(import.meta.url);
const ROOT = resolve(import.meta.dirname, '..');
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const ffprobe = process.env.FFPROBE_PATH || 'ffprobe';
const FPS = 30;
const MUSIC = join(ROOT, 'public/audio/tropical-island-house-2024.mp3');
const SPEECH = join(ROOT, 'public/audio/thorsten');
/** As in the app (src/film/audio.ts): music at 18 %, under the voice 35 % of that. */
const MUSIC_LEVEL = 0.18;
const MUSIC_DUCKED = 0.35;
const INTRO_MS = 2600;
const OUTRO_MS = 5000;

const FORMATS = {
  quer: { viewport: { width: 1280, height: 720 }, scale: 1.5, mobile: false, size: [1920, 1080] },
  hochkant: { viewport: { width: 405, height: 720 }, scale: 1080 / 405, mobile: true, size: [1080, 1920] },
};

const DESK = 'Am Schreibtisch aufgenommen: Bild aus dem Höhenmodell, kein Kamerabild.';
const TERRAIN = 'Gipfel © OpenStreetMap-Mitwirkende (ODbL) · Wikidata (CC0) · Höhen © Mapterhorn u. a.';
const EXAMPLE_TOUR = 'Beispieltour Partnachklamm © OpenStreetMap-Mitwirkende (ODbL)';
/** Per film: title card, which page to load once before (its data is then cached), credit lines of the outro. */
const FILMS = {
  tour: { title: 'BergFuchs in zwei Minuten', kicker: 'Die große Runde', warm: '/?demo=garmisch', credits: [DESK, TERRAIN] },
  berge: { title: 'Berge erkennen', kicker: 'Welcher Berg ist das?', warm: '/?demo=wank', credits: [DESK, TERRAIN] },
  sonne: { title: 'Sonne und Mond', kicker: 'Wann verschwindet die Sonne hinter dem Grat?', warm: '/?demo=garmisch', credits: [`${DESK} Sonne und Mond am Aufnahmetag.`, TERRAIN] },
  sterne: {
    title: 'Sterne in der Nacht',
    kicker: 'Welcher Stern ist das?',
    warm: '/?demo=garmisch',
    credits: [`${DESK} Himmel am Aufnahmetag.`, `${TERRAIN} · Sterne: HYG-Datenbank (CC BY-SA 4.0) · Sternbilder: d3-celestial (BSD-3-Clause)`],
  },
  gpx: { title: 'Tour laden und ansehen', kicker: 'Wie sieht meine Tour aus?', warm: '/?demo=garmisch', credits: [DESK, `${TERRAIN} · ${EXAMPLE_TOUR}`] },
  kurs: { title: 'Auf Kurs bleiben', kicker: 'Wo geht es weiter?', warm: '/?demo=garmisch', credits: [`${DESK} Der Weg entlang der Tour ist nachgestellt.`, `${TERRAIN} · ${EXAMPLE_TOUR}`] },
  teilen: { title: 'Teilen per QR-Code', kicker: 'Eine Tour aufs andere Handy', warm: null, credits: [EXAMPLE_TOUR] },
  tourflug: {
    title: 'Tourflug und Erinnerungsfilm',
    kicker: 'Wie sah meine Tour von oben aus?',
    warm: null,
    slow: 8,
    credits: ['Tourflug aufgenommen in Chromium mit Software-Grafik, ohne Grafikkarte.', `Höhen © Mapterhorn u. a. · Landbedeckung © ESA WorldCover 2021 (CC BY 4.0) · Wege, Häuser und Namen © OpenStreetMap-Mitwirkende (ODbL), Wikidata (CC0) · ${EXAMPLE_TOUR}`],
  },
  damals: {
    title: 'Damals und heute',
    kicker: 'Der Baldeneysee 1952 und 2024',
    warm: null,
    credits: ['Luftbild 1952: Geobasis NRW, Hansa Luftbild AG, Landesarchiv NRW, Bestand RW 0230 (dl-de/by-2-0), Ausschnitt verkleinert · Luftbild 2024: Geobasis NRW (dl-de/zero-2-0) · Tour © OpenStreetMap-Mitwirkende (ODbL)'],
  },
};

function args() {
  const out = { film: 'sonne', format: 'beide', music: true, out: join(ROOT, 'film-ausgabe'), url: '', slow: 0 };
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
  if (!FILMS[out.film]) throw new Error(`Film „${out.film}“ gibt es nicht (${Object.keys(FILMS).join(', ')})`);
  if (out.format !== 'beide' && !FORMATS[out.format]) throw new Error('--format=quer, hochkant oder beide');
  out.slow ||= FILMS[out.film].slow ?? 1;
  if (!(out.slow >= 1 && out.slow <= 16)) throw new Error('--zeitlupe=1 bis 16');
  return out;
}

function run(bin, list) {
  return new Promise((done, fail) => {
    const child = spawn(bin, list, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { err = (err + chunk).slice(-4000); });
    child.on('error', fail);
    child.on('close', (code) => (code === 0 ? done(out) : fail(new Error(`${bin}: ${err}`))));
  });
}

function freePort() {
  return new Promise((done, fail) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
    server.on('error', fail);
  });
}

/** `vite preview` on the built app; resolves with its address and a stop function. */
async function preview() {
  if (!existsSync(join(ROOT, 'dist/index.html'))) throw new Error('dist/ fehlt: erst `npx vite build`');
  const port = await freePort();
  const child = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(url)).ok) return { url, stop: () => child.kill() };
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  child.kill();
  throw new Error('vite preview startet nicht');
}

/** Sentences of the films with their recordings: file name → { file, text, seconds }. */
async function speechClips() {
  const index = JSON.parse(readFileSync(join(SPEECH, 'index.json'), 'utf8'));
  const clips = new Map();
  for (const [text, name] of Object.entries(index)) {
    const file = join(SPEECH, name);
    const seconds = Number((await run(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])).trim());
    clips.set(name, { file, text, seconds });
  }
  return clips;
}

// Slow motion: runs in the page before the app (and before LISTEN). The page's clocks run `slow` times
// slower; window.__realNow keeps the real time for the recorder.
function warpScript(slow) {
  return `(() => {
    const N = ${slow};
    const realPerf = performance.now.bind(performance);
    const realDate = Date.now;
    const p0 = realPerf();
    const d0 = realDate();
    window.__realNow = () => performance.timeOrigin + realPerf();
    performance.now = () => p0 + (realPerf() - p0) / N;
    Date.now = () => Math.floor(d0 + (realDate() - d0) / N);
    // Not the browser's frame time: Animation.setPlaybackRate (CSS, below) slows that already, from
    // another starting point. The page's own slow clock keeps transitions and frames in step.
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => raf(() => callback(performance.now()));
    const timeout = window.setTimeout.bind(window);
    const interval = window.setInterval.bind(window);
    window.setTimeout = (fn, ms = 0, ...rest) => timeout(fn, (Number(ms) || 0) * N, ...rest);
    window.setInterval = (fn, ms = 0, ...rest) => interval(fn, (Number(ms) || 0) * N, ...rest);
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      this.defaultPlaybackRate = 1 / N;
      this.playbackRate = 1 / N;
      return play.call(this);
    };
  })();`;
}

// Runs in the page before the app: notes when a clip really starts playing.
const LISTEN = `
  window.__filmTon = [];
  window.__filmMarken = [];
  window.addEventListener('bergfuchs-film-mark', (event) => window.__filmMarken.push({ name: event.detail, at: window.__realNow ? window.__realNow() : performance.timeOrigin + performance.now() }));
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    const el = this;
    el.addEventListener('playing', () => window.__filmTon.push({ src: el.currentSrc || el.src, at: window.__realNow ? window.__realNow() : performance.timeOrigin + performance.now() }), { once: true });
    return play.call(this);
  };
  try {
    localStorage.setItem('bergfuchs_fox_hint_seen', '1');
    localStorage.setItem('bergfuchs.himmel.v1', '0');
    localStorage.setItem('bergfuchs.himmel.texte.v1', '0');
  } catch {}
`;

// In the video: no control bar, no shield shadow, no app end card (the outro replaces it).
const VIDEO_CSS = `
  .film-bar, .film-note { display: none !important; }
  .film-shield { background: none !important; }
  body.film-video .film-card { display: none !important; }
  .film-video-card {
    position: fixed; inset: 0; z-index: 2147483647; display: grid; place-content: center; justify-items: center;
    gap: 14px; padding: 6vmin; text-align: center; color: #fff;
    background: radial-gradient(circle at 50% 38%, #1f6f66, #0b2723 70%);
    font-family: Inter, system-ui, sans-serif; animation: film-video-in .5s ease-out both;
  }
  .film-video-card img { width: 22vmin; height: 22vmin; border-radius: 22%; box-shadow: 0 1.5vmin 5vmin #0006; }
  .film-video-card small { font-size: max(14px, 2.2vmin); font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #8ff0de; }
  .film-video-card h1 { margin: 0; font-size: max(30px, 7vmin); line-height: 1.05; }
  .film-video-card p { margin: 0; max-width: 34ch; font-size: max(17px, 3vmin); line-height: 1.35; color: #d8f3ee; }
  .film-video-card .url { font-size: max(22px, 4.4vmin); font-weight: 800; color: #fff; }
  .film-video-card .credits { max-width: 70ch; font-size: max(11px, 1.55vmin); color: #a9cfc8; }
  @keyframes film-video-in { from { opacity: 0; } to { opacity: 1; } }
`;

function card(html) {
  return `(() => { const el = document.createElement('div'); el.className = 'film-video-card'; el.innerHTML = ${JSON.stringify(html)}; document.body.append(el); })()`;
}

/**
 * Records one film in one format: its frames (JPEG files with their times), the sentences played
 * and the scene marks (Film.mark), all in epoch ms of film time. `film` defaults to the entry in
 * FILMS; without `cards` there are no title and address cards (the promo film draws its own).
 */
async function record(browser, url, filmId, formatName, workdir, slow = 1, { film = FILMS[filmId], cards = true } = {}) {
  const format = FORMATS[formatName];
  const context = await browser.newContext({
    viewport: format.viewport,
    deviceScaleFactor: format.scale,
    isMobile: format.mobile,
    hasTouch: format.mobile,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    colorScheme: 'light',
    serviceWorkers: 'block',
  });
  // Only the app's own server, and the hosts a film names (the promo of the tour flight: the 3D
  // mesh and aerial images of Geobasis NRW, as the app loads them for its users too).
  const allowed = new Set([new URL(url).host, ...(film.hosts ?? [])]);
  await context.route(/^https?:\/\//, (route) => (allowed.has(new URL(route.request().url()).host) ? route.continue() : route.abort()));
  if (slow > 1) await context.addInitScript(warpScript(slow));
  await context.addInitScript(LISTEN);
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  // Load the film's place once before: its data is then in the browser cache and the film does not
  // show an empty picture while it loads.
  if (film.warm) {
    await page.goto(`${url}${film.warm}`);
    await page.waitForFunction(() => document.querySelectorAll('.peak-label').length > 0, null, { timeout: 60_000 }).catch(() => undefined);
  }
  await page.goto(url);
  if (!film.warm || film.history) {
    // Aerial images: fetched once so that they are cached.
    await page.evaluate(async () => {
      const index = await (await fetch('/data/history/places.json')).json();
      const base = new URL('/data/history/places.json', location.href);
      await Promise.all(index.places.flatMap((place) => place.images.map((image) => fetch(new URL(image.file ?? image.url ?? '', base)).catch(() => undefined))));
    }).catch(() => undefined);
  }
  await page.addStyleTag({ content: VIDEO_CSS });
  await page.evaluate(() => document.body.classList.add('film-video'));
  await page.waitForTimeout(800);

  const frames = [];
  const cdp = await context.newCDPSession(page);
  if (slow > 1) {
    // CSS transitions and animations (fades, the cursor's click ring) run slower too.
    await cdp.send('Animation.enable');
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 / slow });
  }
  const frameDir = join(workdir, `${formatName}-frames`);
  mkdirSync(frameDir, { recursive: true });
  // In slow motion at most FPS pictures per second of film are kept. A picture that came too soon
  // waits: if nothing follows for a while (a still picture), it is kept after all.
  const gap = slow > 1 ? (1000 / FPS) * slow * 0.9 : 0;
  let keptAt = -Infinity;
  let waiting = null;
  const keep = (shot) => {
    const file = join(frameDir, `${String(frames.length).padStart(6, '0')}.jpg`);
    writeFileSync(file, Buffer.from(shot.data, 'base64'));
    frames.push({ file, at: shot.at });
    keptAt = shot.at;
  };
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
    const shot = { data, at: metadata.timestamp * 1000 };
    if (waiting && shot.at - waiting.at >= gap) keep(waiting);
    waiting = null;
    if (shot.at - keptAt >= gap) keep(shot);
    else waiting = shot;
  });
  const realNow = () => page.evaluate(() => (window.__realNow ? window.__realNow() : performance.timeOrigin + performance.now()));
  const [width, height] = format.size;
  if (cards) await page.evaluate(card(`<img src="/icons/bergfuchs.svg" alt="" /><small>BergFuchs · Film</small><h1>${film.title}</h1><p>${film.kicker}</p>`));
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: width, maxHeight: height, everyNthFrame: 1 });
  const startMs = await realNow();
  if (cards) {
    await page.waitForTimeout(INTRO_MS * slow);
    await page.evaluate(() => document.querySelector('.film-video-card')?.remove());
  }

  // The real way in: 🎬, then the film in the list (a real tap: music and voice may play). A film
  // outside the list (the promo film) has a hidden button: a click without a tap.
  await page.click('#film-start');
  await page.waitForSelector('#film-choice[open]');
  await page.waitForTimeout(500 * slow);
  const button = `[data-film="${filmId}"]`;
  if (await page.isVisible(button)) await page.click(button);
  else await page.dispatchEvent(button, 'click');
  const end = await page.waitForSelector('.film-card', { state: 'attached', timeout: 6 * 60_000 * slow });
  if ((await end.getAttribute('aria-label')) === 'Film hängen geblieben') {
    throw new Error(`Film hängen geblieben: ${await end.textContent()}`);
  }
  await page.waitForTimeout(600 * slow);
  if (cards) {
    const credits = await page.evaluate(() => document.querySelector('.film-credits')?.textContent?.trim() ?? '');
    await page.evaluate(card(`<img src="/icons/bergfuchs.svg" alt="" /><h1>BergFuchs</h1><p class="url">bergfuchs.vercel.app</p>
      <p>Kostenlos · ohne Konto · im Browser</p>
      <p class="credits">${film.credits.join('<br />')}<br />
      ${credits.replace(/</g, '&lt;')}<br />
      Alle Quellen: bergfuchs.vercel.app/lizenz.html</p>`));
    await page.waitForTimeout(OUTRO_MS * slow);
  }
  const stopMs = await realNow();
  await cdp.send('Page.stopScreencast');
  if (waiting) keep(waiting);
  const plays = await page.evaluate(() => window.__filmTon);
  const marks = await page.evaluate(() => window.__filmMarken);
  await context.close();
  if (problems.length) console.warn(`Hinweise aus der Seite: ${problems.join(' | ')}`);
  // Back to the film's own time: a real second of slow motion is 1/slow seconds of film.
  const filmTime = (at) => startMs + (at - startMs) / slow;
  return {
    frames: frames.map((frame) => ({ ...frame, at: filmTime(frame.at) })),
    plays: plays.map((play) => ({ ...play, at: filmTime(play.at) })),
    marks: marks.map((mark) => ({ ...mark, at: filmTime(mark.at) })),
    startMs,
    stopMs: filmTime(stopMs),
  };
}

async function cut({ frames, plays, startMs, stopMs }, clips, music, formatName, target) {
  const [width, height] = FORMATS[formatName].size;
  const duration = (stopMs - startMs) / 1000;
  const shots = frames.map((frame) => ({ file: frame.file, time: Math.max(0, (frame.at - startMs) / 1000) }));
  if (shots.length === 0) throw new Error('Keine Bilder aufgenommen');
  shots[0].time = 0;
  const list = join(target.work, `${formatName}-frames.txt`);
  writeFileSync(list, concatList(shots, duration));
  const cues = speechCues(plays, clips, startMs);
  writeFileSync(target.srt, subtitles(cues));

  const input = ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list];
  const filters = [`[0:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0x0b2723,fps=${FPS},format=yuv420p[v]`];
  const voices = [];
  let next = 1;
  if (music) {
    input.push('-stream_loop', '-1', '-i', MUSIC);
    filters.push(`[${next}:a]atrim=0:${duration.toFixed(3)},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,volume=volume=${duckExpression(cues, MUSIC_LEVEL, MUSIC_DUCKED)}:eval=frame,afade=t=in:st=0:d=1,afade=t=out:st=${Math.max(0, duration - 3).toFixed(3)}:d=3[m]`);
    voices.push('[m]');
    next += 1;
  }
  for (const cue of cues) {
    input.push('-i', cue.file);
    const ms = Math.round(cue.start * 1000);
    filters.push(`[${next}:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay=${ms}|${ms}[s${next}]`);
    voices.push(`[s${next}]`);
    next += 1;
  }
  if (voices.length === 0) {
    input.push('-f', 'lavfi', '-t', duration.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo');
    voices.push(`[${next}:a]`);
    next += 1;
  }
  filters.push(`${voices.join('')}amix=inputs=${voices.length}:normalize=0:duration=longest,atrim=0:${duration.toFixed(3)},alimiter=limit=0.95[a]`);
  input.push('-i', target.srt);
  await run(ffmpeg, [
    ...input,
    '-filter_complex', filters.join(';'),
    '-map', '[v]', '-map', '[a]', '-map', `${next}:s`,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-r', String(FPS),
    '-c:a', 'aac', '-b:a', '160k',
    '-c:s', 'mov_text', '-metadata:s:s:0', 'language=ger',
    '-t', duration.toFixed(3), '-movflags', '+faststart',
    target.mp4,
  ]);
  const gaps = shots.slice(1).map((shot, i) => shot.time - shots[i].time);
  return { duration, frames: shots.length, cues: cues.length, longestStill: Math.max(0, ...gaps) };
}

export { DESK, EXAMPLE_TOUR, FORMATS, FPS, MUSIC, TERRAIN, ffmpeg, ffprobe, preview, record, run };

// As a script (not when record_promo.mjs imports the parts above).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();

async function main() {
  const options = args();
  const { chromium } = require('playwright');
  mkdirSync(options.out, { recursive: true });
  const work = mkdtempSync(join(tmpdir(), 'bergfuchs-film-'));
  const server = options.url ? { url: options.url, stop: () => undefined } : await preview();
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  try {
    const clips = await speechClips();
    for (const formatName of options.format === 'beide' ? Object.keys(FORMATS) : [options.format]) {
      const base = join(options.out, `bergfuchs-${options.film}-${formatName}`);
      console.log(`Aufnahme ${options.film} (${formatName})${options.slow > 1 ? `, Zeitlupe ${options.slow}×` : ''} …`);
      const take = await record(browser, server.url, options.film, formatName, work, options.slow);
      const result = await cut(take, clips, options.music, formatName, { work, mp4: `${base}.mp4`, srt: `${base}.srt` });
      console.log(`${base}.mp4: ${result.duration.toFixed(1)} s, ${result.frames} Bilder aufgenommen, ${result.cues} Sätze, längstes Standbild ${result.longestStill.toFixed(2)} s`);
    }
  } finally {
    await browser.close();
    server.stop();
    rmSync(work, { recursive: true, force: true });
  }
}
