/**
 * The little secret of the start page: a tap on the fox in the header switches the colour world
 * (sand → mint → nacht → sand) and a small toast names it. On the very first visit the fox tilts its
 * head once, 1.5 s after loading, as a hint that it can be tapped.
 */
import { currentFarbwelt, FARBWELT_NAMES, nextFarbwelt, setFarbwelt, SWATCH_COLORS, type Farbwelt } from './theme';

export const FOX_HINT_KEY = 'bergfuchs_fox_hint_seen';
export const FOX_HINT_DELAY = 1_500;
export const TOAST_MS = 1_500;

type HintStorage = Pick<Storage, 'getItem' | 'setItem'>;

function storage(): HintStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Whether the fox still has to show its tilt (storage blocked: it may, every time). */
export function foxHintDue(store: HintStorage | null = storage()): boolean {
  try {
    return store?.getItem(FOX_HINT_KEY) !== '1';
  } catch {
    return true;
  }
}

function markHintSeen(store: HintStorage | null = storage()): void {
  try {
    store?.setItem(FOX_HINT_KEY, '1');
  } catch {
    /* storage blocked */
  }
}

export function foxLabel(world: Farbwelt): string {
  return `Farbwelt wechseln, jetzt ${FARBWELT_NAMES[world]}`;
}

export function initFoxTheme(doc: Document = document): void {
  const fox = doc.getElementById('brand-fox');
  const toast = doc.getElementById('theme-toast');
  const toastText = doc.getElementById('theme-toast-text');
  const toastDot = doc.getElementById('theme-toast-dot');
  if (!fox || !toast || !toastText || !toastDot) return;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  let goneTimer: ReturnType<typeof setTimeout> | undefined;

  const label = (world: Farbwelt) => fox.setAttribute('aria-label', foxLabel(world));
  label(currentFarbwelt());
  doc.addEventListener('bergfuchs:farbwelt', (event) => label((event as CustomEvent<Farbwelt>).detail));

  const showToast = (world: Farbwelt) => {
    toastText.textContent = `Farbwelt: ${FARBWELT_NAMES[world]}`;
    toastDot.style.background = SWATCH_COLORS[world];
    clearTimeout(hideTimer);
    clearTimeout(goneTimer);
    toast.hidden = false;
    toast.classList.remove('leaving');
    hideTimer = setTimeout(() => {
      toast.classList.add('leaving');
      goneTimer = setTimeout(() => { toast.hidden = true; }, 220);
    }, TOAST_MS);
  };

  fox.addEventListener('click', () => {
    const world = nextFarbwelt(currentFarbwelt());
    setFarbwelt(world);
    showToast(world);
    // Whoever found the switch needs no hint any more.
    markHintSeen();
  });

  if (!foxHintDue()) return;
  const hint = () => {
    const landing = doc.getElementById('landing');
    // Only where it can be seen: the start page in front, the tab visible.
    if (!landing || landing.hidden || doc.visibilityState === 'hidden' || !foxHintDue()) return;
    markHintSeen();
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    fox.classList.add('fox-hint');
    fox.addEventListener('animationend', () => fox.classList.remove('fox-hint'), { once: true });
  };
  const schedule = () => setTimeout(hint, FOX_HINT_DELAY);
  if (doc.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule, { once: true });
}
