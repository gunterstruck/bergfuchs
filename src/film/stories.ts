/** All BergFuchs films, in the order of the film list. */
import type { FilmStory } from './story';
import { SUN_STORY } from './sunStory';
import { TOUR_STORY } from './tourStory';

export const FILM_STORIES: readonly FilmStory[] = [TOUR_STORY, SUN_STORY];

export function storyById(id: string): FilmStory | undefined {
  return FILM_STORIES.find((story) => story.id === id);
}
