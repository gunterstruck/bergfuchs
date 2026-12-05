/** Thrown into a running film when it is ended; every wait of the film ends with it. */
export class FilmAbort extends Error {
  constructor() {
    super('Film beendet');
  }
}

const TICK_MS = 50;

/**
 * Clock of the film: waits that stand still while paused and end at once when the film is aborted.
 * Narration clips are played through it as well, so pause and abort also stop the voice.
 */
export class FilmPlayback {
  paused = false;
  aborted = false;
  /** Time factor for waits, < 1 with reduced motion. Reading time and voice are not shortened. */
  speed = 1;

  constructor(private readonly onChange: () => void = () => undefined, private readonly now: () => number = () => Date.now()) {}

  pause(): void {
    if (this.paused || this.aborted) return;
    this.paused = true;
    this.onChange();
  }

  resume(): void {
    if (!this.paused || this.aborted) return;
    this.paused = false;
    this.onChange();
  }

  abort(): void {
    if (this.aborted) return;
    this.aborted = true;
    this.paused = false;
    this.onChange();
  }

  guard(): void {
    if (this.aborted) throw new FilmAbort();
  }

  /** Waits `ms` of running film time. `exact` ignores the speed factor (reading time). */
  wait(ms: number, { exact = false } = {}): Promise<void> {
    let left = exact ? ms : ms * this.speed;
    let last = this.now();
    return new Promise((resolve, reject) => {
      const step = (): void => {
        if (this.aborted) {
          reject(new FilmAbort());
          return;
        }
        const time = this.now();
        if (!this.paused) left -= time - last;
        last = time;
        if (left <= 0) resolve();
        else setTimeout(step, this.paused ? TICK_MS * 2 : Math.min(left, TICK_MS));
      };
      step();
    });
  }

  /**
   * Plays a clip to its end. Pauses with the film and continues with it.
   * Resolves false if the clip cannot be played (blocked, missing, stalled), so the caller can fall back to reading time.
   */
  playClip(
    audio: HTMLAudioElement,
    { onSpeaking = () => undefined, cancelled = () => false }: { onSpeaking?: (speaking: boolean) => void; cancelled?: () => boolean } = {},
  ): Promise<boolean> {
    return new Promise((resolve, reject) => {
      let settled = false;
      let started = false;
      let requested = false;
      let waited = 0;
      let last = this.now();
      const finish = (ok: boolean): void => {
        if (settled) return;
        settled = true;
        clearInterval(timer);
        audio.removeEventListener('ended', onEnded);
        audio.removeEventListener('error', onError);
        onSpeaking(false);
        resolve(ok);
      };
      const onEnded = (): void => finish(true);
      const onError = (): void => finish(false);
      const play = (): void => {
        requested = true;
        Promise.resolve(audio.play()).then(() => {
          started = true;
          if (!this.paused && !this.aborted) onSpeaking(true);
        }).catch(() => finish(false));
      };
      audio.addEventListener('ended', onEnded);
      audio.addEventListener('error', onError);
      const timer = setInterval(() => {
        if (settled) return;
        if (this.aborted) {
          settled = true;
          clearInterval(timer);
          audio.pause();
          onSpeaking(false);
          reject(new FilmAbort());
          return;
        }
        if (cancelled()) {
          audio.pause();
          finish(false);
          return;
        }
        const time = this.now();
        const elapsed = time - last;
        last = time;
        if (this.paused) {
          if (!audio.paused) {
            audio.pause();
            onSpeaking(false);
          }
          return;
        }
        if (audio.paused && requested && started && !audio.ended) play();
        // Nothing plays after a while of running film time: give up, the bubble stays readable.
        waited += elapsed;
        const length = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration * 1000 : 0;
        if ((!started && waited > 5_000) || (length && waited > length + 6_000)) finish(false);
      }, TICK_MS * 2);
      if (this.paused) requested = true;
      else play();
      // Started while paused: begin with the first tick after resuming.
      if (this.paused) {
        started = true;
        audio.pause();
      }
    });
  }
}
