/**
 * The night switches under ⚙: „✨ Sterne“ (Aus, Ab Dämmerung, Immer) and „🔴 Rotes Nachtlicht“, which
 * tints the whole screen red and dims it so that the eyes stay used to the dark. Both choices are
 * kept on the device.
 */
import type { StarMode } from './stars';

export const STAR_KEY = 'bergfuchs.sterne.v1';
export const NIGHT_LIGHT_KEY = 'bergfuchs.nachtlicht.v1';

export const NIGHT_CONTROLS_MARKUP = `
<label class="select-row">✨ Sterne
  <select id="star-mode" aria-label="Sterne zeigen">
    <option value="off">Aus</option>
    <option value="dusk">Ab Dämmerung</option>
    <option value="always">Immer</option>
  </select>
</label>
<label class="check"><input id="night-light" type="checkbox" /> 🔴 Rotes Nachtlicht</label>`;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function storage(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function read(key: string, store: Store | null): string | null {
  try {
    return store?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(key: string, value: string, store: Store | null): void {
  try {
    store?.setItem(key, value);
  } catch {
    // Private mode: the switch works for this visit.
  }
}

/** The stars' switch; „Ab Dämmerung“ unless chosen otherwise. */
export function readStarMode(store: Store | null = storage()): StarMode {
  const value = read(STAR_KEY, store);
  return value === 'off' || value === 'always' ? value : 'dusk';
}

export function writeStarMode(mode: StarMode, store: Store | null = storage()): void {
  write(STAR_KEY, mode, store);
}

export function readNightLight(store: Store | null = storage()): boolean {
  return read(NIGHT_LIGHT_KEY, store) === '1';
}

export function writeNightLight(on: boolean, store: Store | null = storage()): void {
  write(NIGHT_LIGHT_KEY, on ? '1' : '0', store);
}

/** Turns the red night light on or off: a red filter over the whole page (see styles). */
export function applyNightLight(on: boolean, root: HTMLElement = document.documentElement): void {
  root.classList.toggle('night-light', on);
  let veil = document.getElementById('night-veil');
  if (on && !veil) {
    veil = document.createElement('div');
    veil.id = 'night-veil';
    veil.className = 'night-veil';
    veil.setAttribute('aria-hidden', 'true');
    document.body.append(veil);
  }
  if (veil) veil.hidden = !on;
}

/** Binds the two switches under ⚙ (once the camera screen exists). */
export class NightControls {
  mode: StarMode;
  nightLight: boolean;

  constructor(private readonly select: HTMLSelectElement, private readonly light: HTMLInputElement) {
    this.mode = readStarMode();
    this.nightLight = readNightLight();
    select.value = this.mode;
    light.checked = this.nightLight;
    select.addEventListener('change', () => this.setMode(select.value as StarMode));
    light.addEventListener('change', () => this.setNightLight(light.checked));
  }

  setMode(mode: StarMode): void {
    this.mode = mode;
    this.select.value = mode;
    writeStarMode(mode);
  }

  setNightLight(on: boolean): void {
    this.nightLight = on;
    this.light.checked = on;
    writeNightLight(on);
    applyNightLight(on);
  }
}
