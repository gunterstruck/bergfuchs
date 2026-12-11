/**
 * Everything the films say, as speech bubble and as recorded narration.
 * Pure data without imports: scripts/build_speech.mjs reads this file directly with Node.
 * A changed sentence needs a new recording (`node scripts/build_speech.mjs`), the test
 * src/film/lines.test.ts reports sentences without one.
 */

/** „BergFuchs in zwei Minuten“: the big round through the desk demo. */
export const LINES = {
  hello: 'Hallo! In knapp zwei Minuten zeige ich dir, was BergFuchs kann.',
  start: 'Draußen tippst du auf „Berge ansehen“ und hältst dein Handy in die Landschaft.',
  desk: 'Für diesen Film bleiben wir am Schreibtisch und reisen nach Garmisch-Partenkirchen.',
  labels: 'BergFuchs zeichnet die Gratlinie aus dem Höhenmodell und beschriftet die Gipfel, die du von hier wirklich sehen kannst.',
  turn: 'Drehst du dich, wandern die Namen mit.',
  tap: 'Tippst du auf einen Namen, erfährst du Höhe und Entfernung.',
  section: 'Der Geländeschnitt zeigt, ob der Gipfel frei zu sehen ist oder was davor liegt.',
  search: 'Mit der Lupe suchst du einen Berg, auch wenn er gerade nicht im Bild ist.',
  dictate: 'Du kannst den Namen tippen oder einsprechen. Auch ungefähre Namen findet BergFuchs.',
  own: 'Fehlt dir ein Ziel, etwa die Hütte von Freunden, legst du es hier selbst an.',
  arrow: 'Der Pfeil zeigt dir, wohin du dich drehen musst.',
  found: 'Da ist der Wank, direkt im Bild markiert.',
  map: 'Legst du das Handy flach hin, wird daraus eine Reliefkarte mit Ortsnamen und deinem Ziel.',
  zoom: 'Mit zwei Fingern zoomst du hinein und heraus.',
  privacy: 'Kamerabild und Standort bleiben dabei auf deinem Gerät. Nichts wird hochgeladen.',
  bye: 'Jetzt bist du dran. Viel Spaß in den Bergen!',
} as const;

/** „Sonne und Mond“: when the sun goes behind the ridge (desk demo Garmisch). */
export const SUN_LINES = {
  hello: 'Wann verschwindet die Sonne hinter dem Berg? Schauen wir von Garmisch aus.',
  on: 'Ein Tipp auf die Sonne oben rechts blendet Sonne und Mond ein.',
  slider: 'Mit dem Regler wählst du die Uhrzeit. Die Sonne wandert auf ihrer Bahn mit.',
  ridge: 'Hier verschwindet sie hinter dem Grat. Im Tal oft viel früher als im Flachland.',
  times: 'Der kleine Pfeil zeigt die Zeiten dazu: hinter welchem Gipfel, und wann im Flachland.',
  moon: 'Darunter steht der Mond, mit seiner Phase.',
  now: '„Jetzt“ bringt dich zurück zur aktuellen Uhrzeit.',
  bye: 'So weißt du vorher, wo und wie lange du Sonne hast. Viel Spaß draußen!',
} as const;

export type LineId = keyof typeof LINES;

/** Every film's sentences, by film. */
export const FILM_LINE_SETS = { tour: LINES, sonne: SUN_LINES } as const;

/** All sentences of all films, each once (the recordings are shared). */
export function allFilmLines(): string[] {
  return [...new Set(Object.values(FILM_LINE_SETS).flatMap((lines) => Object.values(lines) as string[]))];
}

/** What the voice reads: the bubble text, with spellings a speech synthesizer gets wrong. */
export function spokenText(text: string): string {
  return text.replaceAll('BergFuchs', 'Bergfuchs').replace(/[„“]/g, '').trim();
}
