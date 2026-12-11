/**
 * BergFuchs films: a ghost cursor works the real, running app (desk demo in Garmisch),
 * speech bubbles explain each step, Thorsten reads them aloud, music plays quietly underneath.
 * They are no video files: everything on screen is the app itself. Each film is a story
 * (src/film/stories.ts) that this class plays.
 *
 * Real taps hit a shield during the film and pause it; the ghost clicks are programmatic.
 * Escape or „Beenden“ ends the film and returns to the start page.
 */
import './film.css';
import type { NightSky } from '../sky/nightSky';
import type { SkySnapshot } from '../sky/skyModel';
import type { StarMode } from '../sky/stars';
import type { TourGeometry } from '../tour/tour';
import { FilmMusic, FilmSpeech, MUSIC_CREDIT_HTML, MUSIC_END_FADE_MS } from './audio';
import { FilmAbort, FilmPlayback } from './playback';
import type { FilmStory } from './story';

/** Seconds after a tap on the picture until the film continues by itself. */
export const TOUCH_RESUME_SECONDS = 8;

/** Event on window for Film.mark: `detail` is the scene's name, empty at its end. */
export const FILM_MARK_EVENT = 'bergfuchs-film-mark';

export const FILM_CREDITS_HTML = MUSIC_CREDIT_HTML + ', im Film leiser, wiederholt und ein- und ausgeblendet · Stimme: <a href="https://github.com/thorstenMueller/Thorsten-Voice" target="_blank" rel="noreferrer">Thorsten-Voice</a> (CC0), mit Piper künstlich erzeugt';

/** What a film may ask of the app around it beyond clicks: sun and moon. */
export interface FilmSkyHost {
  readonly enabled: boolean;
  setEnabled(on: boolean): void;
  readonly detailsOpen: boolean;
  setOpen(open: boolean, remember?: boolean): void;
  /** Back to the current time (the slider follows the clock again). */
  followNow(): void;
  /** Sun and moon as last drawn; null while hidden. */
  snapshot(): SkySnapshot | null;
  /** Where the sun stands in the camera picture (viewport pixels), null outside of it. */
  sunPoint(): { x: number; y: number } | null;
}

/** The switches for the night under ⚙ and the stars as last drawn. */
export interface FilmNightHost {
  readonly mode: StarMode;
  setMode(mode: StarMode): void;
  readonly nightLight: boolean;
  setNightLight(on: boolean): void;
  /** Stars, planets and moon as last drawn; null while none are shown. */
  snapshot(): NightSky | null;
  /** Where a direction in the sky lies in the camera picture (viewport pixels), null outside of it. */
  point(azimuth: number, elevation: number): { x: number; y: number } | null;
  /** Where it would lie once the desk demo looks towards `azimuth`; null outside the picture or outside the demo. */
  pointFacing(azimuth: number, elevation: number): { x: number; y: number } | null;
}

/** Tours in a film: its own example, never the tours on the device. */
export interface FilmTourHost {
  /** An empty store in memory instead of the device's tours (the engine calls it before the story). */
  borrow(): void;
  /** The device's tours back as they were (the engine calls it when the film ends, in whatever way). */
  release(): void;
  /** Loads the example tour Partnachklamm into the borrowed store, as the active tour. */
  loadExample(): Promise<void>;
  /** The active tour's line, while borrowed. */
  geometry(): TourGeometry | null;
  /** Moves the standpoint of the desk demo, as if walking; null: back to the demo's own spot. */
  place(at: { lat: number; lon: number } | null): void;
  /** Shows the active tour as another device receives its link: the question before taking it over. */
  showReceived(): boolean;
}

export interface FilmHost {
  sky?: FilmSkyHost;
  night?: FilmNightHost;
  tours?: FilmTourHost;
}

const CURSOR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2 L4 19 L8.6 14.6 L11.8 21.6 L14.6 20.4 L11.5 13.6 L18 13.6 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.4" stroke-linejoin="round"/></svg>';

export type Anchor = string | (() => Element | null) | null;

/** A step of a film did not work out; the message is shown on the card. */
export class FilmFailure extends Error {}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, html = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.innerHTML = html;
  return node;
}

/** Where the film's layer belongs: the topmost open modal dialog, else the page. */
function layerHost(): HTMLElement {
  const modal = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].filter((dialog) => {
    try {
      return dialog.matches(':modal');
    } catch {
      return false;
    }
  });
  return modal.at(-1) ?? document.body;
}

export function visible(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement) || el.closest('[hidden]')) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export function resolveAnchor(anchor: Anchor): HTMLElement | null {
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
export function labelsByCenter(): HTMLElement[] {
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

export function labelNamed(...names: string[]): HTMLElement | null {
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
  private spot: HTMLElement | null = null;
  private story: FilmStory | null = null;
  private lineIds: string[] = [];
  /** Moves the film's layer into a full-screen window (modal dialog) while one is open. */
  private layerWatch: MutationObserver | null = null;
  /** Run once when the film ends, in whatever way: a story puts back what it changed. */
  private cleanups: ((mode: 'self' | 'home') => void)[] = [];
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

  constructor(readonly host: FilmHost = {}) {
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

  /** The film running or last run. */
  get current(): FilmStory | null {
    return this.story;
  }

  /** Called in the tap that chooses the film: audio has to start inside that tap (iOS, autoplay rules). */
  start(story: FilmStory): void {
    if (this.running) return;
    this.running = true;
    this.story = story;
    this.lineIds = Object.keys(story.lines);
    this.music.start();
    this.speech.start();
    void this.play(story);
  }

  /**
   * Marks where a scene starts (its name) or ends (empty) for the recording tool, which cuts the
   * promo film at these marks (scripts/record_promo.mjs). Nothing changes on screen.
   */
  mark(name: string): void {
    window.dispatchEvent(new CustomEvent(FILM_MARK_EVENT, { detail: name }));
  }

  /** `cleanup` runs once when the film ends (also when it is ended early). */
  atEnd(cleanup: (mode: 'self' | 'home') => void): void {
    this.cleanups.push(cleanup);
  }

  private async play(story: FilmStory): Promise<void> {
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
      await story.run(this);
      this.showEndCard(story);
    } catch (error) {
      if (error instanceof FilmAbort) return;
      this.showFailure(error instanceof FilmFailure ? error.message : 'Ein Schritt hat nicht geklappt.');
    }
  }

  // ---------- actions ----------

  pause(ms: number): Promise<void> {
    return this.playback.wait(ms);
  }

  async until(test: () => boolean, timeout: number, failure: string): Promise<void> {
    let waited = 0;
    while (!test()) {
      if (waited >= timeout) throw new FilmFailure(failure);
      await this.playback.wait(150, { exact: true });
      waited += 150;
    }
  }

  /**
   * A smooth movement of `ms`: `step` gets the eased share done (0 to 1) about every 40 ms. By the
   * clock, not by a count of steps: where drawing takes long (3D or the panorama without a
   * graphics chip) the movement still takes `ms`, with fewer, larger steps. A pause of the film
   * counts as one step, so the movement goes on where it stopped.
   */
  private async glide(ms: number, step: (eased: number) => void): Promise<void> {
    if (!(ms > 0)) {
      step(1);
      return;
    }
    let done = 0;
    let last = performance.now();
    while (done < ms) {
      this.playback.guard();
      await this.playback.wait(40, { exact: true });
      const now = performance.now();
      done = Math.min(ms, done + Math.min(now - last, 250));
      last = now;
      const t = done / ms;
      step(t * t * (3 - 2 * t));
    }
  }

  moveCursor(x: number, y: number): void {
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

  /** Moves the cursor onto an element and rests there, without a click (a link that would leave the app). */
  async point(anchor: Anchor): Promise<void> {
    await this.moveTo(await this.find(anchor));
  }

  async click(anchor: Anchor): Promise<void> {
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

  /**
   * Clicks a point inside an element (fx, fy as fractions of its box), for pictures whose clicks
   * depend on where they land, such as the height profile. The cursor glides there from `fromFx`,
   * hovering as a mouse would.
   */
  async clickAt(selector: string, fx: number, fy: number, { fromFx = fx, ms = 0 }: { fromFx?: number; ms?: number } = {}): Promise<void> {
    const target = await this.find(selector);
    await this.moveTo(target);
    const pointAt = (f: number) => {
      const rect = target.getBoundingClientRect();
      return { x: rect.left + rect.width * f, y: rect.top + rect.height * fy };
    };
    const hover = (f: number) => {
      const { x, y } = pointAt(f);
      this.moveCursor(x, y);
      target.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y }));
    };
    const steps = Math.max(1, Math.round(ms / 40));
    for (let i = 0; i <= steps; i++) {
      this.playback.guard();
      const t = i / steps;
      hover(fromFx + (fx - fromFx) * t * t * (3 - 2 * t));
      if (ms > 0) await this.playback.wait(ms / steps, { exact: true });
    }
    this.cursor?.classList.add('film-click');
    await this.pause(160);
    this.playback.guard();
    const { x, y } = pointAt(fx);
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    await this.pause(380);
    this.cursor?.classList.remove('film-click');
  }

  async type(selector: string, text: string): Promise<void> {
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
  async turn(to: number, ms: number): Promise<void> {
    const input = document.querySelector<HTMLInputElement>('#demo-heading');
    if (!input) return;
    const from = Number(input.value);
    // The short way round, across north if need be.
    const turn = ((((to - from) % 360) + 540) % 360) - 180;
    await this.glide(ms, (eased) => {
      input.value = ((((from + turn * eased) % 360) + 360) % 360).toFixed(1);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  async wheel(deltaY: number, times: number, selector = '#camera-screen'): Promise<void> {
    const screen = document.querySelector(selector);
    for (let i = 0; i < times; i++) {
      screen?.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true, clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 }));
      await this.pause(160);
    }
  }

  /**
   * Drags across an element as a mouse with the button held would, by (dx, dy) from the point
   * (fx, fy) of its box: pointer down, moves, pointer up. For views that turn by dragging (the 3D flight).
   */
  async drag(selector: string, dx: number, dy: number, ms: number, { fx = 0.5, fy = 0.5 }: { fx?: number; fy?: number } = {}): Promise<void> {
    const target = await this.find(selector);
    const rect = target.getBoundingClientRect();
    const start = { x: rect.left + rect.width * fx, y: rect.top + rect.height * fy };
    this.moveCursor(start.x, start.y);
    await this.pause(350);
    const pointer = (type: string, x: number, y: number, buttons: number) => target.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons,
    }));
    this.cursor?.classList.add('film-drag');
    pointer('pointerdown', start.x, start.y, 1);
    let at = start;
    try {
      await this.glide(ms, (eased) => {
        at = { x: start.x + dx * eased, y: start.y + dy * eased };
        this.moveCursor(at.x, at.y);
        pointer('pointermove', at.x, at.y, 1);
      });
    } finally {
      // Let go also when the film is ended in the middle of the drag.
      pointer('pointerup', at.x, at.y, 0);
      this.cursor?.classList.remove('film-drag');
    }
  }

  /** Moves a range input smoothly to `to`, as a finger would drag it. */
  async slide(selector: string, to: number, ms: number): Promise<void> {
    const input = await this.find(selector) as HTMLInputElement;
    this.focus = input;
    this.cursor?.classList.add('film-drag');
    const from = Number(input.value);
    const step = Number(input.step) || 1;
    await this.glide(ms, (eased) => {
      const value = Math.round((from + (to - from) * eased) / step) * step;
      if (String(value) !== input.value) {
        input.value = String(value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      // The cursor holds the thumb.
      const rect = input.getBoundingClientRect();
      const min = Number(input.min) || 0;
      const max = Number(input.max) || 100;
      this.moveCursor(rect.left + 10 + (rect.width - 20) * ((value - min) / (max - min || 1)), rect.top + rect.height / 2);
    });
    this.cursor?.classList.remove('film-drag');
  }

  /** Moves a scrolling area by (dx, dy) as a finger would: the cursor drags the other way. */
  async pan(selector: string, dx: number, dy: number, ms: number): Promise<void> {
    const area = await this.find(selector);
    const rect = area.getBoundingClientRect();
    const start = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    this.moveCursor(start.x, start.y);
    await this.pause(350);
    this.cursor?.classList.add('film-drag');
    let done = { x: 0, y: 0 };
    await this.glide(ms, (eased) => {
      const next = { x: dx * eased, y: dy * eased };
      area.scrollBy(next.x - done.x, next.y - done.y);
      done = next;
      this.moveCursor(start.x - next.x, start.y - next.y);
    });
    this.cursor?.classList.remove('film-drag');
  }

  /**
   * A point on the picture as anchor (the sun drawn on the canvas has no element of its own):
   * a small invisible box at (x, y). Null when there is no point.
   */
  spotAt(point: { x: number; y: number } | null): HTMLElement | null {
    if (!point) return null;
    this.spot ??= element('div', 'film-spot');
    if (this.spot.parentElement !== layerHost()) layerHost().append(this.spot);
    this.spot.style.left = `${point.x - 14}px`;
    this.spot.style.top = `${point.y - 14}px`;
    return this.spot;
  }

  /** Shows a sentence, points at what it explains, reads it aloud, optionally while something happens. */
  async say(
    id: string,
    anchor: Anchor,
    { during, prefer = 'below', bubbleAt }: { during?: () => Promise<void>; prefer?: 'below' | 'above'; bubbleAt?: Anchor } = {},
  ): Promise<void> {
    const text = this.story?.lines[id];
    if (!text) throw new FilmFailure(`Satz „${id}“ fehlt im Drehbuch.`);
    this.step = this.lineIds.indexOf(id) + 1;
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
      <span class="film-title"><span aria-hidden="true">🎬</span><b class="film-txt"></b><span class="film-progress"></span></span>
      <button type="button" class="film-voice" aria-pressed="true"><span aria-hidden="true">🗣</span><span class="film-txt">Thorsten</span></button>
      <button type="button" class="film-music" aria-pressed="true"><span aria-hidden="true">♫</span><span class="film-txt">Musik</span></button>
      <button type="button" class="film-pause" aria-pressed="false"><span aria-hidden="true" class="film-pause-icon">❚❚</span><span class="film-txt film-pause-text">Pause</span></button>
      <button type="button" class="film-end"><span aria-hidden="true">✕</span><span class="film-txt">Beenden</span></button>`);
    this.bar.querySelector('.film-title b')!.textContent = this.story?.title ?? 'Film';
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
    // Before anything is drawn for the film: its tours instead of the device's.
    if (this.story?.tours) this.host.tours?.borrow();
    document.body.classList.add('film-running');
    document.body.classList.toggle('film-sky', Boolean(this.story?.sky));
    document.body.classList.toggle('film-stars', Boolean(this.story?.stars));
    // A modal dialog lies above everything else and makes the rest inert: the film goes along into it.
    this.layerWatch = new MutationObserver(() => this.syncLayer());
    this.layerWatch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
    this.syncLayer();
    this.moveCursor(window.innerWidth / 2, window.innerHeight / 2);
    this.placeBar();
    this.syncControls();
  }

  /**
   * Puts cursor, bubble, bar and card into the topmost open modal dialog, or back into the page.
   * Also when the dialog was closed and removed at once (the video sheet of the tour flight): the
   * film's parts went out with it and come back here. Parts the film is done with are null.
   */
  private syncLayer(): void {
    const host = layerHost();
    for (const el of [this.shield, this.bubble, this.cursor, this.bar, this.note, this.spot, this.card]) {
      if (el && el.parentElement !== host) host.append(el);
    }
  }

  private syncControls(): void {
    const bar = this.bar;
    if (!bar) return;
    bar.querySelector('.film-progress')!.textContent = this.step ? `${this.step}/${this.lineIds.length}` : '';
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
    layerHost().append(card);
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

  private showEndCard(story: FilmStory): void {
    this.hideBubble();
    if (this.cursor) this.cursor.hidden = true;
    this.music.stop(4000);
    const card = this.showCard(`<b>Das war „<span class="film-end-title"></span>“</b>
      <p>${story.endText ?? 'Jetzt du: hier am Schreibtisch oder draußen mit „Berge erkennen“.'}</p>
      <button type="button" class="film-primary film-self">✋ Selbst ausprobieren</button>
      <button type="button" class="film-again">↺ Noch einmal</button>
      <button type="button" class="film-home">Zur Startseite</button>
      <small class="film-credits">${FILM_CREDITS_HTML}</small>`);
    card.querySelector('.film-end-title')!.textContent = story.title;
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
      const story = this.story;
      this.end('home');
      // Still inside the tap: music and voice may start again.
      if (story) this.start(story);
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
    this.layerWatch?.disconnect();
    this.layerWatch = null;
    for (const el of [this.shield, this.cursor, this.bubble, this.bar, this.note, this.spot]) el?.remove();
    this.shield = this.cursor = this.bubble = this.bar = this.note = this.spot = null;
    this.focus = null;
    this.pausedByTouch = this.pausedByHiding = false;
    document.body.classList.remove('film-running', 'film-sky', 'film-stars');
    for (const cleanup of this.cleanups.splice(0)) {
      try {
        cleanup(mode);
      } catch {
        // Putting back is best effort; the film is over either way.
      }
    }
    // Always, also after „Selbst ausprobieren“: a tour loaded from now on belongs on the device.
    this.host.tours?.release();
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
