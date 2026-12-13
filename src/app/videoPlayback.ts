/**
 * Ruckelfreies Starten von MP4-Videos: puffert kurz vor (mindestens ~2,5 Sekunden voraus oder
 * „canplaythrough“), bevor `play()` startet, und wartet einen Animations-Frame nach dem Öffnen.
 */

export interface BufferedRangeLike {
  readonly length: number;
  start(index: number): number;
  end(index: number): number;
}

export interface VideoBufferLike {
  readonly currentTime: number;
  readonly duration: number;
  readonly readyState: number;
  readonly buffered: BufferedRangeLike;
}

/** Wie viele Sekunden ab `currentTime` bereits im Puffer liegen. */
export function bufferedAheadSeconds(video: VideoBufferLike): number {
  const { currentTime, buffered } = video;
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= currentTime + 0.2 && buffered.end(i) >= currentTime) {
      return Math.max(0, buffered.end(i) - currentTime);
    }
  }
  return 0;
}

/** Genug Puffer für einen sauberen Start ohne anfängliches Stocken. */
export function hasEnoughBuffer(video: VideoBufferLike, minSeconds = 2.5): boolean {
  if (video.readyState >= 4) return true; // HAVE_ENOUGH_DATA
  if (video.readyState < 2) return false; // noch kein aktuelles Bild
  const remaining = Number.isFinite(video.duration) && video.duration > 0
    ? Math.max(0, video.duration - video.currentTime)
    : minSeconds;
  const target = Math.min(minSeconds, Math.max(0.4, remaining - 0.1));
  return bufferedAheadSeconds(video) >= target;
}

export interface PlayBufferedOptions {
  minBufferSeconds?: number;
  maxWaitMs?: number;
  onBuffering?: (buffering: boolean) => void;
  signal?: AbortSignal;
}

/**
 * Lädt das Video vor, wartet kurz auf einen ruhigen Puffer (höchstens `maxWaitMs`) und startet
 * dann die Wiedergabe. Bricht sauber ab, wenn `signal` ausgelöst oder die Quelle gewechselt wird.
 */
export async function playBuffered(video: HTMLVideoElement, options: PlayBufferedOptions = {}): Promise<void> {
  const { minBufferSeconds = 2.5, maxWaitMs = 2_500, onBuffering, signal } = options;
  if (signal?.aborted) return;
  video.preload = 'auto';
  if (video.readyState === 0) video.load();

  if (!hasEnoughBuffer(video, minBufferSeconds)) {
    onBuffering?.(true);
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = (): void => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        for (const event of ['canplaythrough', 'canplay', 'progress', 'loadeddata', 'error']) {
          video.removeEventListener(event, check);
        }
        signal?.removeEventListener('abort', finish);
        resolve();
      };
      const check = (): void => {
        if (video.error || hasEnoughBuffer(video, minBufferSeconds)) finish();
      };
      const timer = window.setTimeout(finish, maxWaitMs);
      for (const event of ['canplaythrough', 'canplay', 'progress', 'loadeddata', 'error']) {
        video.addEventListener(event, check);
      }
      signal?.addEventListener('abort', finish, { once: true });
      check();
    });
    onBuffering?.(false);
  }
  if (signal?.aborted || video.error) return;
  // Einen Frame nach dem Öffnen des Dialogs/Pausieren von 3D abwarten, damit der Dekoder ruhig anläuft.
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  if (signal?.aborted) return;
  await video.play().catch(() => undefined);
}
