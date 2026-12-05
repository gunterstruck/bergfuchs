/**
 * Voice and vibration while following a tour. The sentences are fixed recordings with Thorsten's
 * voice from BergFuchs' own server (src/tour/courseLines.ts), no speech service. Both can be switched
 * off in the tour sheet, the voice also in the bike panel; the choice stays on the device.
 */
import type { CourseEvent } from './course';
import { COURSE_LINES, type CourseLineId } from './courseLines';

export const COURSE_SPEECH_ROOT = '/audio/kurs';
export const COURSE_KEY = 'bergfuchs.kurs.v1';

export interface CourseSettings {
  voice: boolean;
  vibrate: boolean;
}

/** Most important first, when several things happen at once only the first is said. */
const PRIORITY: CourseEvent['kind'][] = ['arrived', 'off', 'wrong-way', 'back', 'joined', 'turn'];

/** Vibration patterns (ms on, off, on …): short for a bend, long for a warning, a little tune at the finish. */
export const VIBRATION: Record<CourseEvent['kind'], number[]> = {
  joined: [60],
  back: [60],
  turn: [70, 70, 70],
  off: [300, 120, 300],
  'wrong-way': [300, 120, 300],
  arrived: [120, 80, 120, 80, 400],
};

/** Stale announcements are dropped: a bend said ten seconds late is wrong. */
const STALE_MS = 6_000;
/** A clip that never reports its end frees the voice after this long. */
const WATCHDOG_MS = 8_000;

export const COURSE_CONTROLS_MARKUP = `
        <div class="tour-course">
          <h3>Auf Kurs bleiben</h3>
          <label class="tour-check"><input id="course-voice" type="checkbox" /> 🔊 Ansagen (Stimme: Thorsten)</label>
          <label class="tour-check"><input id="course-vibrate" type="checkbox" /> 📳 Vibration<span id="course-vibrate-note"></span></label>
          <p class="tour-course-note">Der Pfeil in der Tourleiste zeigt den Weiterweg. Hinweise kommen, wo die Linie der Tour deutlich abknickt, und wenn du mehr als 40 m neben ihr bist. Eine GPX-Datei kennt keine Kreuzungen: Wo die Tour an einer Abzweigung geradeaus geht, sagt BergFuchs nichts. Alles nur, solange BergFuchs offen und der Bildschirm an ist. Auf dem Rad gehört das Handy in eine Halterung.</p>
        </div>`;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function storage(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Voice and vibration are on unless switched off. */
export function readCourseSettings(store: Store | null = storage()): CourseSettings {
  try {
    const raw = store?.getItem(COURSE_KEY);
    const parsed = raw ? JSON.parse(raw) as Partial<CourseSettings> : {};
    return { voice: parsed.voice !== false, vibrate: parsed.vibrate !== false };
  } catch {
    return { voice: true, vibrate: true };
  }
}

export function writeCourseSettings(settings: CourseSettings, store: Store | null = storage()): void {
  try {
    store?.setItem(COURSE_KEY, JSON.stringify(settings));
  } catch {
    // Private mode: the switch works for this visit.
  }
}

/** The sentence for what happened. */
export function eventLine(event: CourseEvent): CourseLineId {
  return event.kind === 'turn' ? event.turn.kind : event.kind;
}

export function mostImportant(events: readonly CourseEvent[]): CourseEvent | null {
  let best: CourseEvent | null = null;
  for (const event of events) if (!best || PRIORITY.indexOf(event.kind) < PRIORITY.indexOf(best.kind)) best = event;
  return best;
}

export function canVibrate(nav: Navigator | undefined = globalThis.navigator): boolean {
  return typeof nav?.vibrate === 'function';
}

/**
 * Safari (iOS 16.4 and later): the announcements are short sounds that let music from another app
 * go on, only quieter, instead of stopping it.
 */
function setAudioSession(type: 'transient' | 'auto'): void {
  try {
    const session = (globalThis.navigator as Navigator & { audioSession?: { type: string } } | undefined)?.audioSession;
    if (session && session.type !== type) session.type = type;
  } catch {
    // Not offered: the browser decides.
  }
}

export interface CourseVoiceOptions {
  createAudio?: () => HTMLAudioElement;
  loadClips?: () => Promise<Record<string, string>>;
  vibrate?: (pattern: number[]) => void;
  clock?: () => number;
  store?: Store | null;
}

export class CourseVoice {
  settings: CourseSettings;
  /** The last sentence started (for tests and the debug view). */
  lastSaid = '';
  private audio: HTMLAudioElement | null = null;
  private clips: Record<string, string> | null = null;
  private loading: Promise<void> | null = null;
  private unlocked = false;
  private playing = false;
  private waiting: { text: string; at: number } | null = null;
  private watchdog: ReturnType<typeof setTimeout> | undefined;
  private readonly createAudio: () => HTMLAudioElement;
  private readonly loadClips: () => Promise<Record<string, string>>;
  private readonly buzz: (pattern: number[]) => void;
  private readonly clock: () => number;
  private readonly store: Store | null;

  constructor(options: CourseVoiceOptions = {}) {
    this.createAudio = options.createAudio ?? (() => new Audio());
    this.loadClips = options.loadClips ?? (async () => {
      const response = await fetch(`${COURSE_SPEECH_ROOT}/index.json`);
      if (!response.ok) throw new Error('Ansagen fehlen');
      return response.json() as Promise<Record<string, string>>;
    });
    this.buzz = options.vibrate ?? ((pattern) => {
      try {
        globalThis.navigator?.vibrate?.(pattern);
      } catch {
        // No vibration motor or not allowed.
      }
    });
    this.clock = options.clock ?? (() => Date.now());
    this.store = options.store === undefined ? storage() : options.store;
    this.settings = readCourseSettings(this.store);
  }

  /**
   * In a tap (start of the live view, bike mode, switching the voice on): plays a silent clip so that
   * iOS lets the same player speak later without a tap, and loads the list of recordings.
   */
  unlock(): void {
    if (!this.settings.voice) return;
    void this.load();
    if (this.unlocked || this.playing) return;
    const audio = this.element();
    setAudioSession('transient');
    audio.src = `${COURSE_SPEECH_ROOT}/ready.mp3`;
    try {
      Promise.resolve(audio.play()).then(() => { this.unlocked = true; }).catch(() => undefined);
    } catch {
      // Tried again at the next tap.
    }
  }

  private element(): HTMLAudioElement {
    if (!this.audio) {
      const audio = this.createAudio();
      audio.preload = 'auto';
      audio.addEventListener('ended', () => this.finish());
      audio.addEventListener('error', () => this.finish());
      this.audio = audio;
    }
    return this.audio;
  }

  private load(): Promise<void> {
    if (this.clips) return Promise.resolve();
    this.loading ??= this.loadClips().then((clips) => {
      this.clips = clips;
    }).catch(() => undefined).finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  /** Says and vibrates what happened (the most important of several things). */
  announce(events: readonly CourseEvent[]): CourseEvent | null {
    const event = mostImportant(events);
    if (!event) return null;
    if (this.settings.vibrate) this.buzz(VIBRATION[event.kind]);
    if (this.settings.voice) this.say(COURSE_LINES[eventLine(event)]);
    return event;
  }

  private say(text: string): void {
    if (!this.clips) {
      void this.load();
      return;
    }
    if (this.playing) {
      this.waiting = { text, at: this.clock() };
      return;
    }
    this.play(text);
  }

  private play(text: string): void {
    const clip = this.clips?.[text];
    if (!clip) return;
    const audio = this.element();
    this.playing = true;
    this.lastSaid = text;
    setAudioSession('transient');
    audio.src = `${COURSE_SPEECH_ROOT}/${clip}`;
    clearTimeout(this.watchdog);
    this.watchdog = setTimeout(() => this.finish(), WATCHDOG_MS);
    try {
      Promise.resolve(audio.play()).then(() => { this.unlocked = true; }).catch(() => this.finish());
    } catch {
      this.finish();
    }
  }

  private finish(): void {
    clearTimeout(this.watchdog);
    if (!this.playing) return;
    this.playing = false;
    const next = this.waiting;
    this.waiting = null;
    if (next && this.clock() - next.at <= STALE_MS) this.play(next.text);
    else setAudioSession('auto');
  }

  setVoice(on: boolean): void {
    this.settings = { ...this.settings, voice: on };
    writeCourseSettings(this.settings, this.store);
    if (on) this.unlock();
    else this.stop();
  }

  setVibrate(on: boolean): void {
    this.settings = { ...this.settings, vibrate: on };
    writeCourseSettings(this.settings, this.store);
  }

  /** Silent at once (voice switched off, live view left, tab hidden). */
  stop(): void {
    this.waiting = null;
    if (this.audio && this.playing) this.audio.pause();
    this.finish();
    setAudioSession('auto');
  }
}
