/**
 * The BergFuchs film: a ghost cursor works the real, running app (desk demo in Garmisch),
 * speech bubbles explain each step, Thorsten reads them aloud, music plays quietly underneath.
 * It is no video file: everything on screen is the app itself.
 *
 * Real taps hit a shield during the film and pause it; the ghost clicks are programmatic.
 * Escape or „Beenden“ ends the film and returns to the start page.
 */
import './film.css';
import { DEMO_SPOTS } from '../app/demoSpots';
import { FilmMusic, FilmSpeech, MUSIC_END_FADE_MS } from './audio';
import { LINES, type LineId } from './lines';
import { FilmAbort, FilmPlayback } from './playback';

export const FILM_TITLE = 'BergFuchs in zwei Minuten';
/** Seconds after a tap on the picture until the film continues by itself. */
export const TOUCH_RESUME_SECONDS = 8;
const SPOT = DEMO_SPOTS.find((spot) => spot.id === 'garmisch')!;
/** Bearing from Garmisch Ortsmitte to the Wank summit. */
const WANK_BEARING = 63;
const LINE_IDS = Object.keys(LINES) as LineId[];

export const FILM_CREDITS_HTML = 'Musik: <a href="https://ende.app/en/song/12259-tropical-island-house" target="_blank" rel="noreferrer">Tropical Island House 2024</a> von Sascha Ende – ende.app · Lizenz: <a href="https://creativecommons.org/licenses/by/4.0/deed.de" target="_blank" rel="noreferrer">CC BY 4.0</a> (<a href="https://ende.app/de/standard-license" target="_blank" rel="noreferrer">ende.app/standard-license</a>), im Film leiser, wiederholt und ein- und ausgeblendet · Stimme: <a href="https://github.com/thorstenMueller/Thorsten-Voice" target="_blank" rel="noreferrer">Thorsten-Voice</a> (CC0), mit Piper künstlich erzeugt';

const CURSOR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2 L4 19 L8.6 14.6 L11.8 21.6 L14.6 20.4 L11.5 13.6 L18 13.6 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.4" stroke-linejoin="round"/></svg>';

type Anchor = string | (() => Element | null) | null;

class FilmFailure extends Error {}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, html = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.innerHTML = html;
  return node;
}

function visible(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement) || el.closest('[hidden]')) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function resolveAnchor(anchor: Anchor): HTMLElement | null {
  if (!anchor) return null;
  const el = typeof anchor === 'string' ? document.querySelector(anchor) : anchor();
  return visible(el) ? el : null;
}

function overlap(a: DOMRect, b: DOMRect): number {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Labels on the picture, nearest to the middle first. */
function labelsByCenter(): HTMLElement[] {
  const middle = window.innerWidth / 2;
  return [...document.querySelectorAll<HTMLElement>('#peak-overlay .peak-label:not(.place-label)')]
    .filter(visible)
    .sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return Math.abs(ra.left + ra.width / 2 - middle) - Math.abs(rb.left + rb.width / 2 - middle);
    });
}

/** Name on a label, without the symbol in front („▲ Wank“). */
function labelName(label: Element): string {
  return (label.querySelector('strong')?.textContent ?? '').replace(/^[^\p{L}\p{N}]+/u, '').trim();
}

function labelNamed(...names: string[]): HTMLElement | null {
  const labels = labelsByCenter();
  for (const name of names) {
    const hit = labels.find((label) => labelName(label) === name || labelName(label).startsWith(`${name} `));
    if (hit) return hit;
  }
  return null;
}

/** Keeps the bubble inside the screen, beside its anchor. Exported for tests. */
export function bubblePosition(
  anchor: { left: number; top: number; right: number; bottom: number } | null,
  bubble: { width: number; height: number },
  screen: { width: number; height: number },
  prefer: 'below' | 'above' = 'below',
  margin = 12,
  top = 70,
): { x: number; y: number } {
  const clampX = (x: number): number => Math.max(margin, Math.min(screen.width - bubble.width - margin, x));
  if (!anchor) return { x: clampX(screen.width / 2 - bubble.width / 2), y: Math.max(top, screen.height * 0.12) };
  const x = clampX((anchor.left + anchor.right) / 2 - bubble.width / 2);
  const below = anchor.bottom + margin;
  const above = anchor.top - margin - bubble.height;
  const fitsBelow = below + bubble.height <= screen.height - margin;
  const fitsAbove = above >= top;
  if (prefer === 'above' && fitsAbove) return { x, y: above };
  if (fitsBelow) return { x, y: below };
  if (fitsAbove) return { x, y: above };
  // Large anchor (the whole map): at the top of the screen.
  return { x, y: top };
}

export class Film {
  private readonly playback: FilmPlayback;
  private readonly music: FilmMusic;
  private readonly speech: FilmSpeech;
  private running = false;
  private pausedByTouch = false;
  private pausedByHiding = false;
  private step = 0;
  private focus: HTMLElement | null = null;
  private resumeTimer = 0;
  private cursor: HTMLElement | null = null;
  private bubble: HTMLElement | null = null;
  private shield: HTMLElement | null = null;
  private bar: HTMLElement | null = null;
  private card: HTMLElement | null = null;
  private note: HTMLElement | null = null;
  private readonly reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') this.end('home');
  };
  private readonly onVisibility = (): void => {
    if (!this.running) return;
    if (document.hidden) {
      if (!this.playback.paused) {
        this.pausedByHiding = true;
        this.playback.pause();
      }
      this.music.mute();
    } else {
      if (this.pausedByHiding) {
        this.pausedByHiding = false;
        this.playback.resume();
      }
      this.syncControls();
    }
  };

  constructor() {
    this.playback = new FilmPlayback(() => this.syncControls());
    this.music = new FilmMusic(() => this.syncControls());
    this.speech = new FilmSpeech(() => {
      this.music.setDucked(this.speech.speaking);
      this.syncControls();
    });
  }

  get isRunning(): boolean {
    return this.running;
  }

  /** Called in the tap on the film button: audio has to start inside that tap (iOS, autoplay rules). */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.music.start();
    this.speech.start();
    void this.play();
  }

  private async play(): Promise<void> {
    this.playback.aborted = false;
    this.playback.paused = false;
    this.playback.speed = this.reducedMotion ? 0.35 : 1;
    this.step = 0;
    this.buildChrome();
    document.addEventListener('keydown', this.onKey);
    document.addEventListener('visibilitychange', this.onVisibility);
    try {
      // Without the list of recordings the film runs with bubbles only; do not wait long for it.
      await Promise.race([this.speech.ready(), this.playback.wait(2500, { exact: true })]);
      await this.script();
      this.showEndCard();
    } catch (error) {
      if (error instanceof FilmAbort) return;
      this.showFailure(error instanceof FilmFailure ? error.message : 'Ein Schritt hat nicht geklappt.');
    }
  }

  // ---------- the script ----------

  private async script(): Promise<void> {
    await this.say('hello', '.hero h1');
    await this.say('start', '#start');
    const picker = document.querySelector<HTMLDetailsElement>('.demo-picker');
    if (picker && !picker.open) await this.click('.demo-picker summary');
    const spotButton = `[data-demo="${SPOT.id}"]`;
    await this.say('desk', spotButton);
    await this.click(spotButton);
    await this.until(() => labelsByCenter().length > 0, 40_000, 'Die Höhendaten für Garmisch kommen gerade nicht an. Prüfe die Internetverbindung und starte den Film noch einmal.');
    await this.pause(1200);

    await this.say('labels', () => labelsByCenter()[0] ?? null);
    await this.say('turn', null, {
      during: async () => {
        await this.turn(SPOT.heading + 30, 2600);
        await this.turn(SPOT.heading, 2600);
      },
    });
    await this.pause(600);

    const peak = labelNamed('Zugspitze', 'Alpspitze', 'Kramerspitz') ?? labelsByCenter()[0];
    if (!peak) throw new FilmFailure('Im Bild ist gerade kein Gipfel beschriftet.');
    await this.click(() => peak.isConnected ? peak.querySelector('strong') ?? peak : labelsByCenter()[0] ?? null);
    await this.until(() => visible(document.querySelector('#info-sheet')), 4000, 'Das Info-Blatt ist nicht aufgegangen.');
    // Bubbles above the sheet, over the picture: the sheet itself stays readable.
    await this.say('tap', '#info-facts', { bubbleAt: '#info-sheet', prefer: 'above' });
    await this.say('section', '#info-section', { bubbleAt: '#info-sheet', prefer: 'above' });
    await this.click('#info-close');

    await this.click('#search-open');
    (document.activeElement as HTMLElement | null)?.blur?.();
    await this.say('search', '#search-input');
    await this.type('#search-input', 'Wank');
    const wank = (): HTMLElement | null => [...document.querySelectorAll<HTMLElement>('#search-results button')]
      .find((button) => button.querySelector('strong')?.textContent?.startsWith('Wank')) ?? null;
    await this.until(() => visible(wank()), 6000, 'Die Suche hat den Wank nicht gefunden.');
    await this.say('dictate', wank);
    await this.say('own', '#own-add');
    await this.click(wank);
    await this.until(() => visible(document.querySelector('#target-bar')), 4000, 'Die Zielführung ist nicht angesprungen.');
    await this.pause(500);
    await this.say('arrow', () => resolveAnchor('#target-arrow') ?? resolveAnchor('#target-chip'));
    await this.turn(WANK_BEARING, 4200);
    await this.until(() => visible(labelNamed('Wank')), 6000, 'Der Wank erscheint nicht im Bild.');
    await this.pause(500);
    await this.say('found', () => labelNamed('Wank'));

    await this.click('#map-toggle');
    await this.until(() => visible(document.querySelector('#map-canvas')), 4000, 'Die Karte ist nicht aufgegangen.');
    await this.pause(1500);
    await this.say('map', null);
    await this.say('zoom', null, {
      during: async () => {
        this.moveCursor(window.innerWidth / 2, window.innerHeight * 0.55);
        await this.wheel(140, 7);
        await this.pause(700);
        await this.wheel(-140, 4);
      },
    });
    await this.pause(800);
    await this.click('#map-toggle');
    await this.pause(600);
    await this.click('#target-clear');
    await this.say('privacy', null);
    await this.say('bye', null);
  }

  // ---------- actions ----------

  private pause(ms: number): Promise<void> {
    return this.playback.wait(ms);
  }

  private async until(test: () => boolean, timeout: number, failure: string): Promise<void> {
    let waited = 0;
    while (!test()) {
      if (waited >= timeout) throw new FilmFailure(failure);
      await this.playback.wait(150, { exact: true });
      waited += 150;
    }
  }

  private moveCursor(x: number, y: number): void {
    if (!this.cursor) return;
    this.cursor.hidden = false;
    // The tip of the arrow sits at (4, 2) in the 30 px symbol.
    this.cursor.style.transform = `translate(${(x - 4).toFixed(1)}px, ${(y - 2).toFixed(1)}px)`;
  }

  private async moveTo(target: HTMLElement): Promise<void> {
    target.scrollIntoView({ block: 'nearest', behavior: this.reducedMotion ? 'auto' : 'smooth' });
    await this.pause(260);
    const rect = target.getBoundingClientRect();
    this.focus = target;
    this.placeBar();
    this.moveCursor(rect.left + rect.width / 2, rect.top + rect.height / 2);
    await this.pause(680);
  }

  private async find(anchor: Anchor, timeout = 4000): Promise<HTMLElement> {
    let el = resolveAnchor(anchor);
    let waited = 0;
    while (!el) {
      if (waited >= timeout) throw new FilmFailure('Ein Bedienelement fehlt.');
      await this.playback.wait(120, { exact: true });
      waited += 120;
      el = resolveAnchor(anchor);
    }
    return el;
  }

  private async click(anchor: Anchor): Promise<void> {
    const target = await this.find(anchor);
    await this.moveTo(target);
    this.playback.guard();
    const fresh = resolveAnchor(anchor) ?? target;
    const rect = fresh.getBoundingClientRect();
    this.moveCursor(rect.left + rect.width / 2, rect.top + rect.height / 2);
    this.cursor?.classList.add('film-click');
    await this.pause(160);
    this.playback.guard();
    fresh.click();
    await this.pause(380);
    this.cursor?.classList.remove('film-click');
  }

  private async type(selector: string, text: string): Promise<void> {
    const input = await this.find(selector) as HTMLInputElement;
    await this.moveTo(input);
    input.value = '';
    for (const char of text) {
      this.playback.guard();
      input.value += char;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await this.pause(170);
    }
  }

  /** Turns the desk demo to a new viewing direction, smoothly. */
  private async turn(to: number, ms: number): Promise<void> {
    const input = document.querySelector<HTMLInputElement>('#demo-heading');
    if (!input) return;
    const from = Number(input.value);
    const steps = Math.max(1, Math.round(ms / 40));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const eased = t * t * (3 - 2 * t);
      input.value = (from + (to - from) * eased).toFixed(1);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await this.playback.wait(ms / steps, { exact: true });
    }
  }

  private async wheel(deltaY: number, times: number): Promise<void> {
    const screen = document.querySelector('#camera-screen');
    for (let i = 0; i < times; i++) {
      screen?.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true, clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 }));
      await this.pause(160);
    }
  }

  /** Shows a sentence, points at what it explains, reads it aloud, optionally while something happens. */
  private async say(
    id: LineId,
    anchor: Anchor,
    { during, prefer = 'below', bubbleAt }: { during?: () => Promise<void>; prefer?: 'below' | 'above'; bubbleAt?: Anchor } = {},
  ): Promise<void> {
    const text = LINES[id];
    this.step = LINE_IDS.indexOf(id) + 1;
    this.syncControls();
    const target = anchor ? await this.find(anchor, 2500).catch(() => null) : null;
    if (target) await this.moveTo(target);
    else this.focus = null;
    // The cursor points at `anchor`, the bubble may stand beside something larger (a whole sheet).
    this.showBubble(text, (bubbleAt ? resolveAnchor(bubbleAt) : null) ?? target, prefer);
    const reading = Math.max(2200, text.length * 55);
    const spoken = (async () => {
      if (!(await this.speech.speak(text, this.playback))) await this.playback.wait(reading, { exact: true });
    })();
    await Promise.all([spoken, during?.()]);
    await this.pause(350);
    this.hideBubble();
  }

  // ---------- chrome ----------

  private buildChrome(): void {
    this.shield = element('div', 'film-shield');
    this.shield.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.showPauseCard();
    });
    this.cursor = element('div', 'film-cursor', CURSOR_SVG);
    this.cursor.hidden = true;
    this.bubble = element('div', 'film-bubble');
    this.bubble.setAttribute('role', 'status');
    this.bubble.hidden = true;
    this.bar = element('div', 'film-bar', `
      <span class="film-title"><span aria-hidden="true">🎬</span><b class="film-txt">${FILM_TITLE}</b><span class="film-progress"></span></span>
      <button type="button" class="film-voice" aria-pressed="true"><span aria-hidden="true">🗣</span><span class="film-txt">Thorsten</span></button>
      <button type="button" class="film-music" aria-pressed="true"><span aria-hidden="true">♫</span><span class="film-txt">Musik</span></button>
      <button type="button" class="film-pause" aria-pressed="false"><span aria-hidden="true" class="film-pause-icon">❚❚</span><span class="film-txt film-pause-text">Pause</span></button>
      <button type="button" class="film-end"><span aria-hidden="true">✕</span><span class="film-txt">Beenden</span></button>`);
    this.bar.setAttribute('role', 'group');
    this.bar.setAttribute('aria-label', 'Film steuern');
    this.note = element('p', 'film-note');
    this.note.hidden = true;
    this.bar.querySelector('.film-voice')!.addEventListener('click', () => this.speech.setEnabled(!this.speech.enabled));
    this.bar.querySelector('.film-music')!.addEventListener('click', () => this.music.setEnabled(!this.music.enabled));
    this.bar.querySelector('.film-pause')!.addEventListener('click', () => {
      if (this.card && !this.card.classList.contains('film-pause-card')) return;
      if (this.playback.paused) this.resumeFilm();
      else this.playback.pause();
    });
    this.bar.querySelector('.film-end')!.addEventListener('click', () => this.end('home'));
    document.body.append(this.shield, this.bubble, this.cursor, this.bar, this.note);
    document.body.classList.add('film-running');
    this.moveCursor(window.innerWidth / 2, window.innerHeight / 2);
    this.placeBar();
    this.syncControls();
  }

  private syncControls(): void {
    const bar = this.bar;
    if (!bar) return;
    bar.querySelector('.film-progress')!.textContent = this.step ? `${this.step}/${LINE_IDS.length}` : '';
    const voice = bar.querySelector<HTMLButtonElement>('.film-voice')!;
    voice.ariaPressed = String(this.speech.enabled);
    voice.ariaLabel = this.speech.enabled ? 'Thorsten ausschalten' : 'Thorsten einschalten';
    voice.classList.toggle('speaking', this.speech.speaking);
    const music = bar.querySelector<HTMLButtonElement>('.film-music')!;
    music.ariaPressed = String(this.music.enabled);
    music.ariaLabel = this.music.enabled ? 'Musik ausschalten' : 'Musik einschalten';
    const pause = bar.querySelector<HTMLButtonElement>('.film-pause')!;
    pause.ariaPressed = String(this.playback.paused);
    pause.ariaLabel = this.playback.paused ? 'Film fortsetzen' : 'Film anhalten';
    bar.querySelector('.film-pause-icon')!.textContent = this.playback.paused ? '▶' : '❚❚';
    bar.querySelector('.film-pause-text')!.textContent = this.playback.paused ? 'Weiter' : 'Pause';
    // After a tap on the picture the music keeps playing while the film asks.
    if (!document.hidden) this.music.setPaused(this.playback.paused && !this.pausedByTouch);
    const problem = this.speech.error || this.music.error;
    if (this.note) {
      this.note.textContent = problem;
      this.note.hidden = !problem || !this.running;
    }
  }

  /** The bar goes where it covers least of what the film shows: top or bottom. */
  private placeBar(): void {
    const bar = this.bar;
    if (!bar) return;
    const avoid = [this.focus, this.bubble && !this.bubble.hidden ? this.bubble : null]
      .filter((el): el is HTMLElement => Boolean(el))
      .map((el) => el.getBoundingClientRect());
    const score = (): number => {
      const rect = bar.getBoundingClientRect();
      return avoid.reduce((sum, other) => sum + overlap(rect, other), 0);
    };
    bar.classList.remove('at-bottom');
    const top = score();
    if (top === 0) return;
    bar.classList.add('at-bottom');
    if (score() >= top) bar.classList.remove('at-bottom');
  }

  private showBubble(text: string, anchor: HTMLElement | null, prefer: 'below' | 'above'): void {
    const bubble = this.bubble;
    if (!bubble) return;
    bubble.innerHTML = '';
    bubble.append(element('img', 'film-avatar'), element('span', 'film-text'));
    const avatar = bubble.querySelector('img')!;
    avatar.src = '/icons/bergfuchs.svg';
    avatar.alt = '';
    bubble.querySelector('.film-text')!.textContent = text;
    bubble.hidden = false;
    bubble.classList.remove('show');
    const size = { width: bubble.offsetWidth, height: bubble.offsetHeight };
    const position = bubblePosition(anchor?.getBoundingClientRect() ?? null, size, { width: window.innerWidth, height: window.innerHeight }, prefer);
    bubble.style.left = `${position.x}px`;
    bubble.style.top = `${position.y}px`;
    void bubble.offsetWidth;
    bubble.classList.add('show');
    this.placeBar();
  }

  private hideBubble(): void {
    if (!this.bubble) return;
    this.bubble.classList.remove('show');
    this.bubble.hidden = true;
  }

  private showCard(html: string): HTMLElement {
    this.hideCard();
    const card = element('div', 'film-card', html);
    card.setAttribute('role', 'dialog');
    document.body.append(card);
    this.card = card;
    return card;
  }

  private hideCard(): void {
    window.clearInterval(this.resumeTimer);
    this.card?.remove();
    this.card = null;
  }

  /** A tap on the picture: hold and ask. Without an answer the film continues after a few seconds. */
  private showPauseCard(): void {
    if (!this.running || this.card || this.playback.aborted) return;
    const wasPaused = this.playback.paused;
    if (!wasPaused) {
      this.pausedByTouch = true;
      this.playback.pause();
    }
    const card = this.showCard(`<b>Film angehalten</b>
      <p>Möchtest du BergFuchs selbst ausprobieren?</p>
      <button type="button" class="film-primary film-self">✋ Selbst ausprobieren</button>
      <button type="button" class="film-resume" style="--film-resume:${TOUCH_RESUME_SECONDS}s">▶ Weiter ansehen</button>
      <small class="film-hint"${wasPaused ? ' hidden' : ''}>Geht in <b>${TOUCH_RESUME_SECONDS}</b> s von selbst weiter</small>`);
    card.setAttribute('aria-label', 'Film angehalten');
    card.classList.add('film-pause-card');
    card.querySelector('.film-self')!.addEventListener('click', () => this.end('self'));
    const resume = (): void => this.resumeFilm();
    card.querySelector('.film-resume')!.addEventListener('click', resume);
    // After a deliberate pause button nothing continues by itself.
    if (wasPaused) return;
    card.querySelector('.film-resume')!.classList.add('counting');
    const count = card.querySelector('.film-hint b')!;
    let left = TOUCH_RESUME_SECONDS * 1000;
    let last = Date.now();
    this.resumeTimer = window.setInterval(() => {
      const now = Date.now();
      if (!document.hidden) left -= now - last;
      last = now;
      count.textContent = String(Math.max(1, Math.ceil(left / 1000)));
      if (left <= 0) resume();
    }, 100);
  }

  private resumeFilm(): void {
    this.hideCard();
    this.pausedByTouch = false;
    this.playback.resume();
    this.syncControls();
  }

  private showEndCard(): void {
    this.hideBubble();
    if (this.cursor) this.cursor.hidden = true;
    this.music.stop(4000);
    const card = this.showCard(`<b>Das war ${FILM_TITLE}</b>
      <p>Jetzt du: hier am Schreibtisch oder draußen mit „Berge ansehen“.</p>
      <button type="button" class="film-primary film-self">✋ Selbst ausprobieren</button>
      <button type="button" class="film-again">↺ Noch einmal</button>
      <button type="button" class="film-home">Zur Startseite</button>
      <small class="film-credits">${FILM_CREDITS_HTML}</small>`);
    card.setAttribute('aria-label', 'Film zu Ende');
    this.wireEnd(card);
  }

  private showFailure(message: string): void {
    this.hideBubble();
    if (this.cursor) this.cursor.hidden = true;
    this.speech.stop();
    this.music.stop();
    const card = this.showCard(`<b>Der Film ist hängen geblieben</b>
      <p></p>
      <button type="button" class="film-primary film-again">↺ Noch einmal</button>
      <button type="button" class="film-home">Zur Startseite</button>`);
    card.querySelector('p')!.textContent = message;
    card.setAttribute('aria-label', 'Film hängen geblieben');
    this.wireEnd(card);
  }

  private wireEnd(card: HTMLElement): void {
    card.querySelector('.film-self')?.addEventListener('click', () => this.end('self'));
    card.querySelector('.film-home')?.addEventListener('click', () => this.end('home'));
    card.querySelector('.film-again')?.addEventListener('click', () => {
      this.end('home');
      // Still inside the tap: music and voice may start again.
      this.start();
    });
  }

  /**
   * Ends the film. „self“ leaves the app as it is (the desk demo stays open), „home“ returns to the start page.
   */
  end(mode: 'self' | 'home'): void {
    if (!this.running) return;
    this.running = false;
    this.playback.abort();
    this.speech.stop();
    this.music.stop(MUSIC_END_FADE_MS);
    this.hideCard();
    document.removeEventListener('keydown', this.onKey);
    document.removeEventListener('visibilitychange', this.onVisibility);
    for (const el of [this.shield, this.cursor, this.bubble, this.bar, this.note]) el?.remove();
    this.shield = this.cursor = this.bubble = this.bar = this.note = null;
    this.focus = null;
    this.pausedByTouch = this.pausedByHiding = false;
    document.body.classList.remove('film-running');
    const search = document.querySelector<HTMLInputElement>('#search-input');
    if (search && document.activeElement === search) search.blur();
    if (mode === 'home') {
      if (visible(document.querySelector('#camera-screen'))) document.querySelector<HTMLElement>('#close')?.click();
      const picker = document.querySelector<HTMLDetailsElement>('.demo-picker');
      if (picker) picker.open = false;
      window.scrollTo({ top: 0 });
    }
  }
}
