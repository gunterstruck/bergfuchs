import type { FilmPlayback } from './playback';

/** Music of the film, served by BergFuchs itself. Attribution: docs/licenses/tropical-island-house-2024. */
export const FILM_MUSIC_URL = '/audio/tropical-island-house-2024.mp3';
export const FILM_SPEECH_ROOT = '/audio/thorsten';
export const MUSIC_VOLUME = 0.18;
/** Quieter while the voice speaks. */
export const MUSIC_DUCKED = 0.35;
const FADE_MS = 400;
export const MUSIC_END_FADE_MS = 2000;
/** Attribution of the music as its licence (CC BY 4.0) asks for: title, author, source, licence. */
export const MUSIC_CREDIT_HTML = 'Musik: <a href="https://ende.app/en/song/12259-tropical-island-house" target="_blank" rel="noreferrer">Tropical Island House 2024</a> von Sascha Ende – ende.app · Lizenz: <a href="https://creativecommons.org/licenses/by/4.0/deed.de" target="_blank" rel="noreferrer">CC BY 4.0</a> (<a href="https://ende.app/de/standard-license" target="_blank" rel="noreferrer">ende.app/standard-license</a>)';

/** iPhone and iPad (also iPadOS, which reports itself as a Mac): Safari ignores audio.volume there. */
export function isAppleMobile(nav: Navigator | undefined = globalThis.navigator): boolean {
  if (!nav) return false;
  return /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}

function volumeIsWritable(audio: HTMLAudioElement): boolean {
  try {
    const before = audio.volume;
    audio.volume = 0.5;
    const ok = Math.abs(audio.volume - 0.5) < 0.01;
    audio.volume = before;
    return ok;
  } catch {
    return false;
  }
}

type AudioContextClass = typeof AudioContext;

/**
 * Background music: starts in the tap that starts the film, fades in and out, ducks under the voice.
 * Where audio.volume has no effect (iOS), a Web Audio gain node sets the volume.
 */
export class FilmMusic {
  enabled = true;
  error = '';
  private audio: HTMLAudioElement | null = null;
  private gain: GainNode | null = null;
  private context: AudioContext | null = null;
  private level = 0;
  private fadeTimer = 0;
  private ducked = false;
  /** Audio is actually playing (play() has resolved). */
  private playing = false;
  private requested = false;
  /** Not started yet or ended with the film: nothing brings the music back but start(). */
  private stopped = true;
  /** The film is paused. */
  private paused = false;
  /** The browser refused to play; only a tap (start, music button) tries again. */
  private blocked = false;

  constructor(
    private readonly onChange: () => void = () => undefined,
    private readonly createAudio = () => new Audio(),
    /** Full volume of the music (the film plays it quietly under the voice). */
    private readonly volume = MUSIC_VOLUME,
  ) {}

  /** In the user's tap: create and start the player. */
  start(): void {
    this.stopped = false;
    this.paused = false;
    this.blocked = false;
    if (!this.audio) {
      const audio = this.createAudio();
      audio.loop = true;
      audio.preload = 'auto';
      audio.src = FILM_MUSIC_URL;
      audio.addEventListener('error', () => {
        this.error = 'Die Musik ist gerade nicht verfügbar.';
        this.blocked = true;
        this.onChange();
      });
      this.audio = audio;
      const Context = (globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: AudioContextClass }).webkitAudioContext) as AudioContextClass | undefined;
      if (Context && (isAppleMobile() || !volumeIsWritable(audio))) {
        try {
          this.context = new Context();
          const source = this.context.createMediaElementSource(audio);
          this.gain = this.context.createGain();
          this.gain.gain.value = 0;
          source.connect(this.gain).connect(this.context.destination);
        } catch {
          this.context = null;
          this.gain = null;
        }
      }
    }
    this.play();
  }

  private play(): void {
    const audio = this.audio;
    if (!audio || !this.enabled || this.stopped || this.paused || this.blocked || this.playing || this.requested) return;
    this.requested = true;
    void this.context?.resume().catch(() => undefined);
    this.apply(this.level);
    Promise.resolve(audio.play()).then(() => {
      this.requested = false;
      if (!this.enabled || this.stopped || this.paused) {
        audio.pause();
        return;
      }
      this.playing = true;
      this.error = '';
      this.fade(this.target(), FADE_MS * 2);
      this.onChange();
    }).catch(() => {
      this.requested = false;
      this.blocked = true;
      this.error = 'Der Browser hat die Musik blockiert. Tippe auf ♫, um sie einzuschalten.';
      this.onChange();
    });
  }

  private target(): number {
    return this.volume * (this.ducked ? MUSIC_DUCKED : 1);
  }

  private apply(level: number): void {
    this.level = level;
    if (this.gain) this.gain.gain.value = level;
    else if (this.audio) this.audio.volume = Math.max(0, Math.min(1, level));
  }

  private fade(to: number, ms: number, then?: () => void): void {
    window.clearInterval(this.fadeTimer);
    const from = this.level;
    const started = performance.now();
    if (ms <= 0) {
      this.apply(to);
      then?.();
      return;
    }
    this.fadeTimer = window.setInterval(() => {
      const t = Math.min(1, (performance.now() - started) / ms);
      // Slow start, slow arrival.
      const eased = t * t * (3 - 2 * t);
      this.apply(from + (to - from) * eased);
      if (t >= 1) {
        window.clearInterval(this.fadeTimer);
        then?.();
      }
    }, 40);
  }

  private silence(ms: number, then?: () => void): void {
    this.playing = false;
    this.fade(0, ms, () => {
      if (!this.playing) this.audio?.pause();
      then?.();
    });
  }

  setDucked(ducked: boolean): void {
    if (this.ducked === ducked) return;
    this.ducked = ducked;
    if (this.playing) this.fade(this.target(), FADE_MS);
  }

  /** Pauses and resumes with the film; also brings the music back after the tab was hidden. */
  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      if (this.playing) this.silence(FADE_MS / 2);
    } else {
      this.play();
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.blocked = false;
    this.error = '';
    if (!enabled) this.silence(FADE_MS);
    else this.play();
    this.onChange();
  }

  /** End of the film: fade out, then stop. The next film starts the music from the beginning. */
  stop(fadeMs = MUSIC_END_FADE_MS): void {
    this.stopped = true;
    if (!this.audio) return;
    this.silence(fadeMs, () => {
      if (this.stopped && this.audio) this.audio.currentTime = 0;
    });
  }

  /** Tab hidden: silent at once. */
  mute(): void {
    window.clearInterval(this.fadeTimer);
    this.apply(0);
    this.audio?.pause();
    this.playing = false;
  }

  /** Whether the music is switched on and the browser lets it play. */
  get audible(): boolean {
    return this.enabled && !this.error;
  }

  /** The view closes: silent at once, the file and the audio graph let go. */
  dispose(): void {
    this.stopped = true;
    this.mute();
    if (this.audio) {
      this.audio.removeAttribute('src');
      this.audio.load();
      this.audio = null;
    }
    void this.context?.close().catch(() => undefined);
    this.context = null;
    this.gain = null;
  }
}

/** The voice: fixed recordings from BergFuchs' own server, no speech service. */
export class FilmSpeech {
  enabled = true;
  speaking = false;
  error = '';
  private clips: Record<string, string> | null = null;
  private loading: Promise<void> | null = null;
  private audio: HTMLAudioElement | null = null;

  constructor(
    private readonly onChange: () => void = () => undefined,
    private readonly createAudio = () => new Audio(),
    private readonly loadClips: () => Promise<Record<string, string>> = async () => {
      const response = await fetch(`${FILM_SPEECH_ROOT}/index.json`);
      if (!response.ok) throw new Error('Sprachaufnahmen fehlen');
      return response.json() as Promise<Record<string, string>>;
    },
  ) {}

  /** In the user's tap: unlock the element with a silent clip (iOS) and load the list of recordings. */
  start(): void {
    if (!this.enabled) return;
    this.audio ??= this.createAudio();
    this.audio.src = `${FILM_SPEECH_ROOT}/ready.mp3`;
    try {
      Promise.resolve(this.audio.play()).catch(() => undefined);
    } catch {
      // The first sentence falls back to the bubble.
    }
    this.load();
  }

  /** Resolves once the list is there (or failed); the film waits for it at most briefly. */
  ready(): Promise<void> {
    return this.load();
  }

  private load(): Promise<void> {
    if (this.clips) return Promise.resolve();
    this.loading ??= this.loadClips().then((clips) => {
      this.clips = clips;
    }).catch(() => {
      this.error = 'Die Stimme ist gerade nicht verfügbar, die Sprechblasen erklären alles.';
      this.onChange();
    }).finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  hasClip(text: string): boolean {
    return Boolean(this.clips?.[text]);
  }

  /** Speaks a sentence to its end; false if switched off or not available. */
  async speak(text: string, playback: FilmPlayback): Promise<boolean> {
    const clip = this.clips?.[text];
    if (!this.enabled || !clip) return false;
    this.audio ??= this.createAudio();
    this.audio.pause();
    this.audio.src = `${FILM_SPEECH_ROOT}/${clip}`;
    const ok = await playback.playClip(this.audio, {
      onSpeaking: (speaking) => {
        if (this.speaking === speaking) return;
        this.speaking = speaking;
        this.onChange();
      },
      // Switched off mid-sentence: the bubble takes over.
      cancelled: () => !this.enabled,
    });
    if (!ok && this.enabled) {
      this.error = 'Die Stimme ist gerade nicht verfügbar, die Sprechblasen erklären alles.';
      this.onChange();
    }
    return ok;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.error = '';
    if (!enabled) this.stop();
    else this.start();
    this.onChange();
  }

  stop(): void {
    this.audio?.pause();
    if (this.speaking) {
      this.speaking = false;
      this.onChange();
    }
  }
}
