/**
 * Colour worlds („Farbwelten“): „Sand“ (the standard), „Mint“ (the former light style) and „Nacht“ (dark).
 * The layout stays the same; only CSS variables change (src/app/farbwelten.css, via `data-theme` on <html>).
 * public/theme-boot.js applies the stored world before the first paint; this module switches it, stores
 * it and keeps `<meta name="theme-color">` in step.
 */
export type Farbwelt = 'sand' | 'mint' | 'nacht';

export const FARBWELTEN: readonly Farbwelt[] = ['sand', 'mint', 'nacht'];
export const DEFAULT_FARBWELT: Farbwelt = 'sand';
export const THEME_KEY = 'bergfuchs_theme';
/** The old choice „Automatisch/Hell/Dunkel“ (until 0.33): „Dunkel“ becomes „Nacht“, the rest the new standard. */
export const LEGACY_THEME_KEY = 'bergfuchs.theme.v1';

export const FARBWELT_NAMES: Record<Farbwelt, string> = { sand: 'Sand', mint: 'Mint', nacht: 'Nacht' };
/** Background of each world, for the status bar on Android and the installed app. */
export const THEME_COLORS: Record<Farbwelt, string> = { sand: '#F6F1E7', mint: '#F4FAF8', nacht: '#0A1F1A' };
/** A dot for each world (toast and info window), visible on light and dark ground. */
export const SWATCH_COLORS: Record<Farbwelt, string> = { sand: '#D6561E', mint: '#2BB8A6', nacht: '#10B981' };

export function parseFarbwelt(value: string | null | undefined): Farbwelt | null {
  return value === 'sand' || value === 'mint' || value === 'nacht' ? value : null;
}

/** sand → mint → nacht → sand */
export function nextFarbwelt(current: Farbwelt): Farbwelt {
  return FARBWELTEN[(FARBWELTEN.indexOf(current) + 1) % FARBWELTEN.length];
}

type ThemeStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function storage(): ThemeStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The stored world; without one, the old „Dunkel“ counts as „Nacht“, anything else as the standard. */
export function readFarbwelt(store: ThemeStorage | null = storage()): Farbwelt {
  try {
    const stored = parseFarbwelt(store?.getItem(THEME_KEY));
    if (stored) return stored;
    return store?.getItem(LEGACY_THEME_KEY) === 'dark' ? 'nacht' : DEFAULT_FARBWELT;
  } catch {
    return DEFAULT_FARBWELT;
  }
}

/** Puts the world on <html> (data-theme, the class `dark` for „Nacht“) and the colour of the status bar. */
export function applyFarbwelt(world: Farbwelt, doc: Document = document): void {
  const root = doc.documentElement;
  root.dataset.theme = world;
  root.classList.toggle('dark', world === 'nacht');
  doc.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[world]);
}

/** How long the colours blend into the new world (CSS: .theme-fading). */
const FADE_MS = 300;
let fadeTimer: ReturnType<typeof setTimeout> | undefined;

/** Stores the world and shows it at once, with a short blend of the colours. */
export function setFarbwelt(world: Farbwelt, store: ThemeStorage | null = storage()): void {
  try {
    store?.setItem(THEME_KEY, world);
    store?.removeItem(LEGACY_THEME_KEY);
  } catch {
    /* storage blocked: the world holds until the page is closed */
  }
  const root = document.documentElement;
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (!still) {
    root.classList.add('theme-fading');
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(() => root.classList.remove('theme-fading'), FADE_MS);
  }
  applyFarbwelt(world);
  document.dispatchEvent(new CustomEvent<Farbwelt>('bergfuchs:farbwelt', { detail: world }));
}

/** The world shown now (as set on <html>, else as stored). */
export function currentFarbwelt(): Farbwelt {
  return parseFarbwelt(document.documentElement.dataset.theme) ?? readFarbwelt();
}

/**
 * Applies the stored world (the boot script did so already; this also covers a blocked script) and moves
 * an old „Dunkel“ to the new key once.
 */
export function initFarbwelt(store: ThemeStorage | null = storage()): Farbwelt {
  const world = readFarbwelt(store);
  try {
    if (store && !parseFarbwelt(store.getItem(THEME_KEY)) && store.getItem(LEGACY_THEME_KEY) !== null) {
      store.setItem(THEME_KEY, world);
      store.removeItem(LEGACY_THEME_KEY);
    }
  } catch {
    /* storage blocked */
  }
  applyFarbwelt(world);
  return world;
}

/** Wires the „Farbwelt“ buttons ([data-theme-choice]) in the info window. */
export function initThemeSwitch(root: ParentNode = document): void {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-theme-choice]')];
  const mark = (world: Farbwelt): void => {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.themeChoice === world));
  };
  mark(currentFarbwelt());
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const world = parseFarbwelt(button.dataset.themeChoice);
      if (world) setFarbwelt(world);
    });
  }
  // The fox in the header switches too: keep the buttons in step.
  document.addEventListener('bergfuchs:farbwelt', (event) => mark((event as CustomEvent<Farbwelt>).detail));
}
