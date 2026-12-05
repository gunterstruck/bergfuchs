import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isDarkTheme, parseThemeChoice, readThemeChoice, THEME_KEY } from './theme';

describe('theme choice', () => {
  it('follows the device only for „Automatisch“', () => {
    expect(isDarkTheme('auto', true)).toBe(true);
    expect(isDarkTheme('auto', false)).toBe(false);
    expect(isDarkTheme('light', true)).toBe(false);
    expect(isDarkTheme('dark', false)).toBe(true);
  });

  it('treats anything unknown as „Automatisch“', () => {
    expect(parseThemeChoice('dark')).toBe('dark');
    expect(parseThemeChoice('light')).toBe('light');
    expect(parseThemeChoice(null)).toBe('auto');
    expect(parseThemeChoice('sepia')).toBe('auto');
  });

  it('survives a blocked storage', () => {
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => undefined, removeItem: () => undefined };
    expect(readThemeChoice(blocked)).toBe('auto');
    expect(readThemeChoice({ getItem: () => 'light', setItem: () => undefined, removeItem: () => undefined })).toBe('light');
  });

  it('uses the same key and class as the boot script that runs before the first paint', () => {
    const boot = readFileSync(new URL('../../public/theme-boot.js', import.meta.url), 'utf8');
    expect(boot).toContain(`'${THEME_KEY}'`);
    expect(boot).toContain("classList.toggle('dark'");
    for (const page of ['index.html', 'public/datenschutz.html', 'public/lizenz.html']) {
      expect(readFileSync(new URL(`../../${page}`, import.meta.url), 'utf8')).toContain('<script src="/theme-boot.js"></script>');
    }
  });
});
