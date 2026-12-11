/** All BergFuchs films, in the order of the film list: the big round first, then one feature each. */
import { COURSE_STORY } from './courseStory';
import { FLIGHT_STORY } from './flightStory';
import { GPX_STORY } from './gpxStory';
import { PEAK_STORY } from './peakStory';
import { SHARE_STORY } from './shareStory';
import { STAR_STORY } from './starStory';
import type { FilmStory } from './story';
import { SUN_STORY } from './sunStory';
import { THEN_NOW_STORY } from './thenNowStory';
import { TOUR_STORY } from './tourStory';

export const FILM_STORIES: readonly FilmStory[] = [TOUR_STORY, PEAK_STORY, GPX_STORY, COURSE_STORY, FLIGHT_STORY, SHARE_STORY, SUN_STORY, STAR_STORY, THEN_NOW_STORY];

export function storyById(id: string): FilmStory | undefined {
  return FILM_STORIES.find((story) => story.id === id);
}
