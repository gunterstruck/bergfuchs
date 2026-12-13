import { describe, expect, it } from 'vitest';
import { APP_MARKUP } from './markup';
import { foxHintDue, foxLabel, FOX_HINT_DELAY, FOX_HINT_KEY, TOAST_MS } from './foxTheme';

describe('fox in the header', () => {
  it('is a button around the logo on the start page, with a toast but no extra buttons', () => {
    const header = APP_MARKUP.slice(APP_MARKUP.indexOf('<header class="brand">'), APP_MARKUP.indexOf('</header>'));
    expect(header).toContain('<button type="button" class="brand-fox" id="brand-fox"');
    expect(header).toContain('<img src="/icons/bergfuchs.svg" alt="" />');
    // Fox, Film, Share and Info: nothing else to tap in the header.
    expect(header.match(/<button/g)).toHaveLength(4);
    expect(APP_MARKUP).toContain('id="theme-toast"');
  });

  it('names the world for screen readers', () => {
    expect(foxLabel('nacht')).toBe('Farbwelt wechseln, jetzt Nacht');
  });

  it('tilts only until the hint was seen, at 1.5 s, and shows the toast for 1.5 s', () => {
    expect(FOX_HINT_DELAY).toBe(1_500);
    expect(TOAST_MS).toBe(1_500);
    const values: Record<string, string> = {};
    const store = { getItem: (key: string) => values[key] ?? null, setItem: (key: string, value: string) => { values[key] = value; } };
    expect(foxHintDue(store)).toBe(true);
    values[FOX_HINT_KEY] = '1';
    expect(foxHintDue(store)).toBe(false);
  });

  it('uses a drawn lock, not the emoji, in the privacy box', () => {
    const privacy = APP_MARKUP.slice(APP_MARKUP.indexOf('<div class="privacy">'), APP_MARKUP.indexOf('</div>', APP_MARKUP.indexOf('<div class="privacy">')));
    expect(privacy).toContain('<svg class="privacy-icon"');
    expect(privacy).not.toContain('🔒');
  });
});
