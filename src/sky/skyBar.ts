/**
 * The sky bar over the camera footer: what sun and moon do next, today's sun over the ridge and in
 * open land, the moon's phase, the planets in sight (while stars are shown), and a time slider to
 * see where everything stands at another hour of the day. Switched on under ⚙ („☀️ Sonne & Mond“);
 * the choice is kept on the device.
 */
import './sky.css';
import type { SkySnapshot } from './skyModel';
import { clock } from './skyText';

export const SKY_KEY = 'bergfuchs.himmel.v1';

export const SKY_TOGGLE_MARKUP = '<label class="check"><input id="show-sky" type="checkbox" /> ☀️ Sonne &amp; Mond</label>';

export const SKY_BAR_MARKUP = `
<section class="sky-bar" id="sky-bar" aria-label="Sonne und Mond" hidden>
  <p class="sky-line"><span class="sky-icon" aria-hidden="true">☀️</span><span class="sky-text"><strong id="sky-sun">–</strong><small id="sky-sun-day"></small></span></p>
  <p class="sky-line"><span class="sky-icon" id="sky-moon-icon" aria-hidden="true">🌙</span><span class="sky-text"><strong id="sky-moon">–</strong><small id="sky-moon-phase"></small></span></p>
  <p class="sky-line sky-stars" id="sky-star-line" hidden><span class="sky-icon" aria-hidden="true">✨</span><span class="sky-text"><strong id="sky-stars">–</strong><small id="sky-stars-hint"></small></span></p>
  <div class="sky-time">
    <input id="sky-time" type="range" min="0" max="1435" step="5" value="720" aria-label="Uhrzeit für Sonne und Mond" />
    <output id="sky-time-output" for="sky-time">jetzt</output>
    <button type="button" id="sky-now" hidden>Jetzt</button>
    <button type="button" class="sky-close" id="sky-close" aria-label="Sonne und Mond ausblenden">×</button>
  </div>
</section>`;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function storage(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readSkyChoice(store: Store | null = storage()): boolean {
  try {
    return store?.getItem(SKY_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeSkyChoice(on: boolean, store: Store | null = storage()): void {
  try {
    store?.setItem(SKY_KEY, on ? '1' : '0');
  } catch {
    // Private mode: the switch works for this visit.
  }
}

/** Minutes since local midnight of a moment. */
export function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

/** The chosen time on the day of `now` (local), or `now` itself while nothing is chosen. */
export function chosenTime(now: Date, minutes: number | null): Date {
  if (minutes === null) return now;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, minutes);
}

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** The stars' line in the bar: the planets in sight and a hint. */
export interface StarLine {
  text: string;
  hint: string;
}

export class SkyBar {
  enabled: boolean;
  /** Minutes since midnight chosen with the slider; null: now. */
  private minutes: number | null = null;
  private shown = '';
  private readonly bar = byId<HTMLElement>('sky-bar');
  private readonly toggle = byId<HTMLInputElement>('show-sky');
  private readonly shortcut = byId<HTMLButtonElement>('sky-open');
  private readonly slider = byId<HTMLInputElement>('sky-time');
  private readonly output = byId<HTMLOutputElement>('sky-time-output');
  private readonly now = byId<HTMLButtonElement>('sky-now');

  /** The frame loop reads the bar each frame: changes need no callback. */
  constructor() {
    this.enabled = readSkyChoice();
    this.toggle.checked = this.enabled;
    this.shortcut.setAttribute('aria-pressed', String(this.enabled));
    this.shortcut.addEventListener('click', () => this.setEnabled(!this.enabled));
    this.toggle.addEventListener('change', () => this.setEnabled(this.toggle.checked));
    byId('sky-close').addEventListener('click', () => {
      this.setEnabled(false);
      this.shortcut.focus();
    });
    this.slider.addEventListener('input', () => {
      this.minutes = Number(this.slider.value);
    });
    this.now.addEventListener('click', () => {
      this.minutes = null;
    });
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.toggle.checked = on;
    this.shortcut.setAttribute('aria-pressed', String(on));
    writeSkyChoice(on);
    if (!on) this.minutes = null;
  }

  /** The moment to show: the chosen hour today, or now. */
  time(now = new Date()): Date {
    return chosenTime(now, this.minutes);
  }

  get live(): boolean {
    return this.minutes === null;
  }

  /** Show or hide the bar and fill it; cheap when nothing changed. `stars`: the planets line, while stars are shown. */
  render(visible: boolean, sky: SkySnapshot | null, stars: StarLine | null = null): void {
    this.bar.hidden = !visible || !sky;
    if (this.bar.hidden || !sky) return;
    const time = this.live ? 'jetzt' : clock(sky.time);
    const key = [sky.sunText, sky.sunDayText, sky.moonText, sky.phaseText, sky.phase.emoji, time, this.live, stars?.text, stars?.hint].join('|');
    if (key === this.shown) return;
    this.shown = key;
    byId('sky-star-line').hidden = !stars;
    if (stars) {
      byId('sky-stars').textContent = stars.text;
      byId('sky-stars-hint').textContent = stars.hint;
    }
    byId('sky-sun').textContent = sky.sunText;
    byId('sky-sun-day').textContent = sky.sunDayText;
    byId('sky-moon').textContent = sky.moonText;
    byId('sky-moon-phase').textContent = sky.phaseText;
    byId('sky-moon-icon').textContent = sky.phase.emoji;
    this.output.textContent = time;
    this.now.hidden = this.live;
    this.bar.classList.toggle('chosen', !this.live);
    // While live the slider follows the clock.
    if (this.live) this.slider.value = String(Math.round(minutesOfDay(sky.time) / 5) * 5);
  }

  /** Height of the bar in CSS pixels while shown (for the map and the toast above it). */
  get height(): number {
    return this.bar.hidden ? 0 : this.bar.getBoundingClientRect().height;
  }

  get element(): HTMLElement {
    return this.bar;
  }
}
