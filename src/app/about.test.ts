import { describe, expect, it } from 'vitest';
import { ABOUT_MARKUP, APP_VERSION, CONTACT_EMAIL } from './about';
import { APP_MARKUP } from './markup';
import { WEATHER_LINK, WEATHER_URL } from '../ui/describe';

describe('info window', () => {
  it('carries imprint, contact and links to the legal pages', () => {
    expect(ABOUT_MARKUP).toContain('§ 5 DDG und § 18 MStV');
    expect(ABOUT_MARKUP).toContain('Günter Struck');
    expect(ABOUT_MARKUP).toContain(`mailto:${CONTACT_EMAIL}`);
    expect(ABOUT_MARKUP).toContain('href="/datenschutz.html"');
    expect(ABOUT_MARKUP).toContain('href="/lizenz.html"');
    expect(ABOUT_MARKUP).toContain('CC BY 4.0');
  });

  it('is reachable from the landing header and footer', () => {
    expect(APP_MARKUP).toContain('id="info-open"');
    expect(APP_MARKUP).toContain('data-about="about-imprint-section"');
    expect(ABOUT_MARKUP).toContain('id="about-imprint-section"');
    expect(APP_MARKUP).toContain(APP_VERSION);
  });

  it('opens external links in a new tab without referrer', () => {
    for (const [tag] of ABOUT_MARKUP.matchAll(/<a href="https?:[^>]*>/g)) {
      expect(tag).toContain('target="_blank"');
      expect(tag).toContain('rel="noreferrer"');
    }
  });

  it('answers whether the Alps are in sight today, pointing to the weather link', () => {
    expect(ABOUT_MARKUP).toContain('Sieht man heute die Alpen?');
    expect(ABOUT_MARKUP).toContain(`„${WEATHER_LINK}“`);
    expect(ABOUT_MARKUP).toContain('nimmt weder deinen Standort noch das Ziel mit');
  });
});

describe('weather link (step 7: only a link)', () => {
  const tags = [...APP_MARKUP.matchAll(/<a [^>]*href="https:\/\/www\.dwd\.de[^>]*>[^<]*<\/a>/g)].map(([tag]) => tag);

  it('sits once in the info sheet, below the line of sight', () => {
    expect(tags).toHaveLength(1);
    const sheet = APP_MARKUP.slice(APP_MARKUP.indexOf('id="info-sheet"'), APP_MARKUP.indexOf('id="search-sheet"'));
    expect(sheet.indexOf('id="info-weather"')).toBeGreaterThan(sheet.indexOf('id="info-sight"'));
    expect(sheet.indexOf('id="info-weather"')).toBeLessThan(sheet.indexOf('id="info-section"'));
    expect(sheet).toContain(tags[0]);
    expect(tags[0]).toContain(`${WEATHER_LINK} ↗`);
  });

  it('opens only on a tap, in a new tab, without referrer', () => {
    expect(tags[0]).toContain('target="_blank"');
    expect(tags[0]).toContain('rel="noreferrer"');
    expect(APP_MARKUP).not.toMatch(/<(?:img|iframe|script|link)[^>]*dwd\.de/);
  });

  it('is always the same page: no location, no target, no query', () => {
    expect(WEATHER_URL).toBe('https://www.dwd.de/DE/wetter/wetter_node.html');
    const url = new URL(WEATHER_URL);
    expect(url.protocol).toBe('https:');
    expect(url.search).toBe('');
    expect(url.hash).toBe('');
    expect(tags[0]).toContain(`href="${WEATHER_URL}"`);
  });
});
