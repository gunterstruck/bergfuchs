/** All BergFuchs films, in the order of the film list: the big round first, then one feature each. */
import { PEAK_STORY } from './peakStory';
import { STAR_STORY } from './starStory';
import type { FilmStory } from './story';
import { SUN_STORY } from './sunStory';
import { THEN_NOW_STORY } from './thenNowStory';
import { TOUR_STORY } from './tourStory';

export const FILM_STORIES: readonly FilmStory[] = [TOUR_STORY, PEAK_STORY, SUN_STORY, STAR_STORY, THEN_NOW_STORY];

export function storyById(id: string): FilmStory | undefined {
  return FILM_STORIES.find((story) => story.id === id);
}
