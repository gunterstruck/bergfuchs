/**
 * What the voice says while you follow a tour: recorded beforehand with Thorsten's voice, played from
 * BergFuchs' own server (public/audio/kurs), no speech service.
 * Pure data without imports: scripts/build_speech.mjs reads this file directly with Node. A changed
 * sentence needs a new recording (`node scripts/build_speech.mjs`); src/tour/course.test.ts reports
 * sentences without one.
 */
export const COURSE_LINES = {
  joined: 'Du bist auf der Tour.',
  off: 'Achtung, du bist neben der Tour.',
  back: 'Wieder auf der Tour.',
  'wrong-way': 'Achtung, falsche Richtung. Die Tour geht andersherum.',
  arrived: 'Du bist am Ziel. Tour geschafft!',
  'slight-left': 'Gleich halb links.',
  left: 'Gleich links.',
  'sharp-left': 'Gleich scharf links.',
  'slight-right': 'Gleich halb rechts.',
  right: 'Gleich rechts.',
  'sharp-right': 'Gleich scharf rechts.',
  'u-turn': 'Gleich umkehren, die Tour führt zurück.',
} as const;

export type CourseLineId = keyof typeof COURSE_LINES;
