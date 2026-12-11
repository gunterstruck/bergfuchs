import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FARBWELTEN, LEGACY_THEME_KEY, nextFarbwelt, parseFarbwelt, readFarbwelt, THEME_COLORS, THEME_KEY } from './theme';

function store(values: Record<string, string>) {
  return {
    getItem: (key: string) => values[key] ?? null,
    setItem: (key: string, value: string) => { values[key] = value; },
    removeItem: (key: string) => { delete values[key]; },
  };
}

describe('Farbwelten', () => {
  it('cycles sand → mint → nacht → sand', () => {
    expect(nextFarbwelt('sand')).toBe('mint');
    expect(nextFarbwelt('mint')).toBe('nacht');
    expect(nextFarbwelt('nacht')).toBe('sand');
  });

  it('knows only the three worlds', () => {
    expect(FARBWELTEN).toEqual(['sand', 'mint', 'nacht']);
    expect(parseFarbwelt('nacht')).toBe('nacht');
    expect(parseFarbwelt('dark')).toBeNull();
    expect(parseFarbwelt(null)).toBeNull();
  });

  it('starts in sand, and keeps an old „Dunkel“ as „Nacht“', () => {
    expect(readFarbwelt(store({}))).toBe('sand');
    expect(readFarbwelt(store({ [LEGACY_THEME_KEY]: 'light' }))).toBe('sand');
    expect(readFarbwelt(store({ [LEGACY_THEME_KEY]: 'dark' }))).toBe('nacht');
    expect(readFarbwelt(store({ [THEME_KEY]: 'mint', [LEGACY_THEME_KEY]: 'dark' }))).toBe('mint');
    expect(readFarbwelt(store({ [THEME_KEY]: 'sepia' }))).toBe('sand');
  });

  it('survives a blocked storage', () => {
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => undefined, removeItem: () => undefined };
    expect(readFarbwelt(blocked)).toBe('sand');
    expect(readFarbwelt(null)).toBe('sand');
  });

  it('uses the same keys, worlds and colours as the boot script that runs before the first paint', () => {
    const boot = readFileSync(new URL('../../public/theme-boot.js', import.meta.url), 'utf8');
    expect(boot).toContain(`'${THEME_KEY}'`);
    expect(boot).toContain(`'${LEGACY_THEME_KEY}'`);
    expect(boot).toContain("setAttribute('data-theme'");
    expect(boot).toContain("classList.toggle('dark', world === 'nacht')");
    for (const world of FARBWELTEN) expect(boot).toContain(`${world}: '${THEME_COLORS[world]}'`);
    for (const page of ['index.html', 'public/datenschutz.html', 'public/lizenz.html']) {
      expect(readFileSync(new URL(`../../${page}`, import.meta.url), 'utf8')).toContain('<script src="/theme-boot.js"></script>');
    }
    // Before the boot script runs, the status bar already has the colour of the standard world.
    expect(readFileSync(new URL('../../index.html', import.meta.url), 'utf8')).toContain(`<meta name="theme-color" content="${THEME_COLORS.sand}" />`);
  });

  it('defines every world in the style sheet', () => {
    const css = readFileSync(new URL('./farbwelten.css', import.meta.url), 'utf8');
    for (const world of FARBWELTEN) expect(css).toContain(`[data-theme="${world}"]`);
  });
});
