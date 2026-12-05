import { describe, expect, it } from 'vitest';
import { ABOUT_MARKUP, APP_VERSION, CONTACT_EMAIL } from './about';
import { APP_MARKUP } from './markup';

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
});
