import { describe, expect, it } from 'vitest';
import { ScreenWake, type WakeProblem } from './screenWake';

class FakeSentinel extends EventTarget {
  released = false;
  readonly type = 'screen' as const;
  onrelease = null;
  async release(): Promise<void> {
    if (this.released) return;
    this.released = true;
    this.dispatchEvent(new Event('release'));
  }
}

function fakeNavigator(refuse = false) {
  const issued: FakeSentinel[] = [];
  const nav = {
    wakeLock: {
      request: async () => {
        if (refuse) throw new DOMException('battery saver', 'NotAllowedError');
        const sentinel = new FakeSentinel();
        issued.push(sentinel);
        return sentinel as unknown as WakeLockSentinel;
      },
    },
  } as unknown as Pick<Navigator, 'wakeLock'>;
  return { nav, issued };
}

describe('ScreenWake', () => {
  it('holds the lock while enabled and releases it on disable', async () => {
    const { nav, issued } = fakeNavigator();
    const wake = new ScreenWake(() => undefined, nav, () => false);
    await wake.enable();
    expect(wake.active).toBe(true);
    wake.disable();
    expect(issued[0].released).toBe(true);
    expect(wake.active).toBe(false);
  });

  it('asks again after the browser dropped the lock (page hidden and back)', async () => {
    const { nav, issued } = fakeNavigator();
    let hidden = false;
    const wake = new ScreenWake(() => undefined, nav, () => hidden);
    await wake.enable();
    hidden = true;
    await issued[0].release();
    await wake.resume();
    expect(issued).toHaveLength(1);
    hidden = false;
    await wake.resume();
    expect(issued).toHaveLength(2);
    expect(wake.active).toBe(true);
  });

  it('does not ask again after disable', async () => {
    const { nav, issued } = fakeNavigator();
    const wake = new ScreenWake(() => undefined, nav, () => false);
    await wake.enable();
    wake.disable();
    await wake.resume();
    expect(issued).toHaveLength(1);
  });

  it('reports a refusal or a missing API once', async () => {
    const problems: WakeProblem[] = [];
    const refusing = new ScreenWake((p) => problems.push(p), fakeNavigator(true).nav, () => false);
    await refusing.enable();
    await refusing.resume();
    expect(problems).toEqual(['refused']);
    const old = new ScreenWake((p) => problems.push(p), {} as Pick<Navigator, 'wakeLock'>, () => false);
    await old.enable();
    await old.enable();
    expect(problems).toEqual(['refused', 'unsupported']);
  });
});
