/** All BergFuchs films, in the order of the film list: the big round first, then one feature each. */
import { COURSE_STORY } from './courseStory';
import { FLIGHT_PROMO_STORY } from './flightPromoStory';
import { FLIGHT_STORY } from './flightStory';
import { GPX_STORY } from './gpxStory';
import { LANDSCAPE_PROMO_STORY } from './mugLandscapePromoStory';
import { MUG_PROMO_STORY } from './mugPromoStory';
import { PEAK_STORY } from './peakStory';
import { PROMO_STORY } from './promoStory';
import { SHARE_STORY } from './shareStory';
import { STAR_STORY } from './starStory';
import type { FilmStory } from './story';
import { SUN_STORY } from './sunStory';
import { THEN_NOW_STORY } from './thenNowStory';
import { TOUR_STORY } from './tourStory';

export const FILM_STORIES: readonly FilmStory[] = [TOUR_STORY, PEAK_STORY, GPX_STORY, COURSE_STORY, FLIGHT_STORY, SHARE_STORY, SUN_STORY, STAR_STORY, THEN_NOW_STORY];

/** Films outside the list: only the recording tool starts them (the promo films, scripts/record_promo.mjs). */
export const HIDDEN_STORIES: readonly FilmStory[] = [PROMO_STORY, MUG_PROMO_STORY, FLIGHT_PROMO_STORY, LANDSCAPE_PROMO_STORY];

export function storyById(id: string): FilmStory | undefined {
  return [...FILM_STORIES, ...HIDDEN_STORIES].find((story) => story.id === id);
}
