/**
 * Light or dark style: „Automatisch“ follows the device, „Hell“ and „Dunkel“ are fixed.
 * public/theme-boot.js applies the stored choice before the first paint and follows the
 * device while „Automatisch“ is chosen; this module only stores a new choice and applies it.
 */
export type ThemeChoice = 'auto' | 'light' | 'dark';

export const THEME_KEY = 'bergfuchs.theme.v1';

export function parseThemeChoice(value: string | null | undefined): ThemeChoice {
  return value === 'light' || value === 'dark' ? value : 'auto';
}

export function isDarkTheme(choice: ThemeChoice, deviceDark: boolean): boolean {
  return choice === 'dark' || (choice === 'auto' && deviceDark);
}

type ThemeStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function storage(): ThemeStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readThemeChoice(store: ThemeStorage | null = storage()): ThemeChoice {
  try {
    return parseThemeChoice(store?.getItem(THEME_KEY));
  } catch {
    return 'auto';
  }
}

function deviceDark(): boolean {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

export function applyTheme(choice: ThemeChoice): void {
  document.documentElement.classList.toggle('dark', isDarkTheme(choice, deviceDark()));
}

/** Stores the choice (nothing stored for „Automatisch“) and applies it at once. */
export function setThemeChoice(choice: ThemeChoice, store: ThemeStorage | null = storage()): void {
  try {
    if (choice === 'auto') store?.removeItem(THEME_KEY);
    else store?.setItem(THEME_KEY, choice);
  } catch {
    /* storage blocked: the choice holds until the page is closed */
  }
  applyTheme(choice);
}

/** Wires the „Darstellung“ buttons ([data-theme-choice]) in the info window. */
export function initThemeSwitch(root: ParentNode = document): void {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-theme-choice]')];
  const mark = (choice: ThemeChoice): void => {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.themeChoice === choice));
  };
  mark(readThemeChoice());
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const choice = parseThemeChoice(button.dataset.themeChoice);
      setThemeChoice(choice);
      mark(choice);
    });
  }
}
