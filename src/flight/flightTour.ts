import type { GeoPoint } from './localFrame';
import type { TimeProfile } from '../tour/timeProfile';

export interface FlightTour {
  name: string;
  /** With the heights of the file (GPX), if it had some, for the numbers of the memory film. */
  points: readonly (GeoPoint & { ele?: number | null; breakBefore?: true })[];
  /** Source of the tour itself for the credits (HTML), e.g. for the example tour. */
  credit?: string;
  /** The same as plain text, for pictures and videos. */
  creditText?: string;
  /** When the tour passed where (a recorded tour), to place photos by their time. */
  times?: TimeProfile | null;
}

export type PhotoTransition = 'fly' | 'fade';
