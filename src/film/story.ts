import type { Film } from './film';

/** One film: its sentences and what the ghost cursor does while they are spoken. */
export interface FilmStory {
  /** Stable id (`?film=` and the recordings tool use it). */
  id: string;
  title: string;
  /** One sentence for the film list. */
  summary: string;
  /** Rough length for the film list, „2 min“, „45 s“. */
  length: string;
  /** Speech bubbles, by id; each one has a recording (src/film/lines.ts). */
  lines: Readonly<Record<string, string>>;
  /** Sun and moon stay drawn while it runs (other films hide them). */
  sky?: boolean;
  /** Stars, planets and constellations stay drawn while it runs (other films hide them). */
  stars?: boolean;
  /** Shows the example tour: tours live in memory while it runs, the device's tours stay hidden and untouched. */
  tours?: boolean;
  /** Text of the end card. */
  endText?: string;
  run(film: Film): Promise<void>;
}
