import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FILM_STORIES, storyById } from './stories';
import { sliderMinutes, sunMoments } from './sunStory';

const sources: Record<string, string> = {
  tour: readFileSync(new URL('./tourStory.ts', import.meta.url), 'utf8'),
  sonne: readFileSync(new URL('./sunStory.ts', import.meta.url), 'utf8'),
};

describe('film list', () => {
  it('has unique ids and something to show in the list', () => {
    const ids = FILM_STORIES.map((story) => story.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const story of FILM_STORIES) {
      expect(story.title.length).toBeGreaterThan(3);
      expect(story.summary.length).toBeLessThanOrEqual(90);
      expect(story.length).toMatch(/^\d+ (s|min)$/);
      expect(storyById(story.id)).toBe(story);
    }
    expect(storyById('gibt-es-nicht')).toBeUndefined();
  });

  it('speaks every sentence of a film, and only its own', () => {
    for (const story of FILM_STORIES) {
      const source = sources[story.id];
      expect(source, `Quelltext für ${story.id} fehlt im Test`).toBeTruthy();
      const spoken = [...source.matchAll(/film\.say\('(\w+)'/g)].map((match) => match[1]);
      expect(new Set(spoken).size, `${story.id}: ein Satz kommt zweimal`).toBe(spoken.length);
      expect([...spoken].sort()).toEqual(Object.keys(story.lines).sort());
    }
  });
});

describe('sun film', () => {
  it('keeps slider values on the 5-minute steps of the slider', () => {
    expect(sliderMinutes(14 * 60 + 51)).toBe(14 * 60 + 50);
    expect(sliderMinutes(14 * 60 + 53)).toBe(14 * 60 + 55);
    expect(sliderMinutes(-40)).toBe(0);
    expect(sliderMinutes(24 * 60 + 30)).toBe(1435);
  });

  it('starts 90 minutes early, stops just before the sun is gone and comes back for the times', () => {
    expect(sunMoments(14 * 60 + 51)).toEqual({ from: 13 * 60 + 20, before: 14 * 60 + 45, after: 15 * 60, times: 14 * 60 + 20 });
    const moments = sunMoments(20 * 60);
    expect(moments.from).toBeLessThan(moments.times);
    expect(moments.times).toBeLessThan(moments.before);
    expect(moments.before).toBeLessThan(moments.after);
  });
});
