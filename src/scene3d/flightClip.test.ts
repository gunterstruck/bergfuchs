import { describe, expect, it } from 'vitest';
import { clipCredits, filmFactLines, highlightCaption, timeWeatherBadgeDate } from './flightClip';

const facts = { length: 11_480, ascent: 1_034.4, highest: 1_512.2 };

describe('the memory film in pictures', () => {
  it('puts the numbers of the tour on the card at the end', () => {
    expect(filmFactLines(facts)).toEqual(['11,5 km · ↑ 1.034 m', 'höchster Punkt 1.512 m']);
    // Flat: no climb to name.
    expect(filmFactLines({ length: 4_000, ascent: 0.3, highest: 41 })).toEqual(['4,0 km', 'höchster Punkt 41 m']);
  });

  it('names the high point by its kind', () => {
    expect(highlightCaption('summit', 1_498, 6_000, facts, true)).toBe('Höchster Punkt · 1.512 m');
    // The highest point lies in a hidden privacy zone: the film's summit is not the tour's highest.
    expect(highlightCaption('summit', 1_204.6, 6_000, facts, false)).toBe('Hoch oben · 1.205 m');
    expect(highlightCaption('turn', 700, 5_740, facts, false)).toBe('Umkehrpunkt · nach 5,7 km');
    expect(highlightCaption('middle', 700, 2_000, facts, false)).toBe('Halbzeit · 2,0 km');
  });

  it('picks the exact day for real moments in the time/weather badge and hides it when disabled', () => {
    const dayTwo = Date.UTC(2024, 5, 16, 10);
    expect(timeWeatherBadgeDate('15.–16. Juni 2024', dayTwo, true)).toBe('16. Juni 2024');
    // Synthetic sun preview keeps the tour date found from photos rather than the preview day.
    expect(timeWeatherBadgeDate('18. Dezember 2022', dayTwo, false)).toBe('18. Dezember 2022');
    expect(timeWeatherBadgeDate(undefined, dayTwo, true)).toBe('');
  });

  it('says in the sources which kind of video it is', () => {
    expect(clipCredits(null, undefined, null, 'Erinnerungsfilm').at(-1)).toBe('Erinnerungsfilm mit BergFuchs · alle Quellen: bergfuchs.vercel.app/lizenz.html');
    expect(clipCredits(null, undefined).at(-1)).toMatch(/^Tourflug mit BergFuchs/);
  });
});
