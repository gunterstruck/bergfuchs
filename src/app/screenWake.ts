/**
 * Keeps the screen on while the camera view or the map is open (Screen Wake Lock API),
 * e.g. on the bike with the phone on a charging cable. The browser drops the lock whenever
 * the page is hidden, so it is requested again when BergFuchs comes back.
 */
type WakeNavigator = Pick<Navigator, 'wakeLock'>;

export type WakeProblem = 'unsupported' | 'refused';

export class ScreenWake {
  private sentinel: WakeLockSentinel | null = null;
  private wanted = false;
  private requesting = false;
  private reported = false;

  constructor(
    private readonly onProblem: (problem: WakeProblem) => void,
    private readonly nav: WakeNavigator = navigator,
    private readonly isHidden: () => boolean = () => document.hidden,
  ) {}

  get active(): boolean {
    return this.sentinel !== null && !this.sentinel.released;
  }

  enable(): Promise<void> {
    this.wanted = true;
    return this.acquire();
  }

  disable(): void {
    this.wanted = false;
    const sentinel = this.sentinel;
    this.sentinel = null;
    void sentinel?.release().catch(() => undefined);
  }

  /** Call when the page becomes visible again. */
  resume(): Promise<void> {
    return this.acquire();
  }

  private async acquire(): Promise<void> {
    if (!this.wanted || this.active || this.requesting || this.isHidden()) return;
    if (!this.nav.wakeLock) {
      this.report('unsupported');
      return;
    }
    this.requesting = true;
    try {
      const sentinel = await this.nav.wakeLock.request('screen');
      if (!this.wanted) {
        void sentinel.release().catch(() => undefined);
        return;
      }
      this.sentinel = sentinel;
      sentinel.addEventListener('release', () => {
        if (this.sentinel === sentinel) this.sentinel = null;
      });
    } catch {
      // Battery saver, or the page lost visibility while asking.
      if (!this.isHidden()) this.report('refused');
    } finally {
      this.requesting = false;
    }
  }

  /** Tells the user once per session; the lock is a convenience, not essential. */
  private report(problem: WakeProblem): void {
    if (this.reported) return;
    this.reported = true;
    this.onProblem(problem);
  }
}
