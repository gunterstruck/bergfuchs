/**
 * Everything the films say, as speech bubble and as recorded narration.
 * Pure data without imports: scripts/build_speech.mjs reads this file directly with Node.
 * A changed sentence needs a new recording (`node scripts/build_speech.mjs`), the test
 * src/film/lines.test.ts reports sentences without one.
 */

/** „BergFuchs in zwei Minuten“: the big round through the desk demo. */
export const LINES = {
  hello: 'Hallo! In knapp zwei Minuten zeige ich dir, was BergFuchs kann.',
  start: 'Draußen tippst du auf „Berge erkennen“ und hältst dein Handy in die Landschaft.',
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
/** „Berge erkennen“: the picture with names, from the Wank towards the Zugspitze. */
export const PEAK_LINES = {
  hello: 'Welcher Berg ist das? Draußen tippst du auf „Berge erkennen“ und hältst das Handy in die Landschaft.',
  desk: 'Am Schreibtisch geht es auch ohne Kamera. Wir schauen vom Wank aus zur Zugspitze.',
  ridge: 'Die Linie ist der Grat aus dem Höhenmodell. Namen bekommen nur Gipfel, die du von hier wirklich siehst.',
  turn: LINES.turn,
  tap: LINES.tap,
  section: LINES.section,
  snap: 'Draußen vergleicht BergFuchs die Linie mit dem Kamerabild und rastet ein. Liegt sie daneben, ziehst du sie zurecht.',
  bye: 'Gerechnet wird auf deinem Handy, ohne Bilderkennung im Internet. Viel Spaß beim Gipfelraten!',
} as const;

/** „Sterne in der Nacht“: the evening sky over Garmisch with the time slider. */
export const STAR_LINES = {
  hello: 'Welcher Stern ist das? Schauen wir uns den Abendhimmel über Garmisch an.',
  on: 'Ein Tipp auf die Sonne oben rechts bringt den Zeitregler.',
  evening: 'Wir schieben ihn in den Abend. Es dämmert, dann gehen die Sterne auf.',
  names: 'Die hellen Sterne tragen Namen, und Linien verbinden die Sternbilder.',
  planets: 'Die Leiste nennt die Planeten, die gerade über dem Grat stehen.',
  light: 'Das rote Nachtlicht unter dem Zahnrad schont dabei deine Augen.',
  align: 'Draußen richtest du nachts am Mond oder an einem hellen Planeten aus: erst antippen, dann seine echte Stelle im Bild.',
  bye: '„Jetzt“ holt den Himmel von heute zurück. Schau heute Abend mal nach oben!',
} as const;

/** „Damals und heute“: aerial images of 1952 and 2024 at the Baldeneysee. */
export const THEN_NOW_LINES = {
  hello: 'Wie sah es hier früher aus? Am Baldeneysee in Essen liegen Luftbilder von 1952 und 2024 übereinander.',
  slider: 'Mit dem Regler schiebst du die Grenze zwischen damals und heute hin und her.',
  tour: 'Rosa liegt die Beispieltour darüber. So siehst du, was sich am Weg verändert hat.',
  zoom: 'Mit Plus gehst du näher heran. Mit dem Finger verschiebst du das Bild.',
  source: 'Die Luftbilder stammen von Geobasis NRW und kommen vom Server von BergFuchs.',
  bye: 'Bisher gibt es das am Baldeneysee, auch im Tourflug unter „Mehr“. Viel Spaß beim Vergleichen!',
} as const;

/** „Tour laden und ansehen“: a GPX file on the start page, map and profile, the line in the picture. */
export const GPX_LINES = {
  hello: 'Eine Tour aus Komoot, Strava oder von deiner Uhr? Hier lädst du die GPX-Datei. Sie bleibt auf deinem Handy.',
  example: 'Für den Film nehmen wir die Beispieltour durch die Partnachklamm bei Garmisch.',
  card: 'Die Kachel zeigt die Länge der Tour. Darunter geht es weiter, etwa zu Karte und Profil.',
  desk: 'Hier siehst du die ganze Runde mit Höhenprofil. Fehlen Höhen in der Datei, nimmt BergFuchs das Geländemodell.',
  pano: 'Ein Klick ins Profil zeigt das Panorama von genau dieser Stelle der Tour.',
  camera: 'Draußen liegt die Tour als rosa Linie im Kamerabild. Was ein Hang verdeckt, ist gestrichelt.',
  sheet: 'Ein Tipp auf die Leiste oben öffnet das Tourblatt.',
  offline: 'Vor dem Losgehen speicherst du hier Höhen und Namen entlang der Tour, für unterwegs ohne Netz.',
  bye: 'Wie BergFuchs dich unterwegs führt, zeigt der Film „Auf Kurs bleiben“. Viel Spaß auf Tour!',
} as const;

/** „Auf Kurs bleiben“: walking the example tour in the desk demo, the arrow, hints and the navigation app. */
export const COURSE_LINES = {
  hello: 'Unterwegs hält dich BergFuchs auf deiner Tour. Wir stellen uns an den Start der Beispieltour bei Garmisch.',
  map: 'Liegt das Handy flach, zeigt die Karte die Tour und dich als Punkt.',
  walk: 'Der Pfeil in der Leiste zeigt den Weiterweg. Daneben steht, wie weit es noch ist.',
  turn: 'Vor einer deutlichen Kurve kommt rechtzeitig ein Hinweis.',
  off: 'Gehst du mehr als vierzig Meter neben der Tour, warnt BergFuchs, und der Pfeil führt zurück.',
  voice: 'Auf Wunsch sagt Thorsten die Hinweise an, und das Handy vibriert. Das stellst du im Tourblatt ein.',
  navi: 'Zum Start bringt dich deine Navi-App. BergFuchs gibt ihr nur den Startpunkt.',
  bye: 'Dein Standort bleibt dabei auf deinem Handy. Gute Tour!',
} as const;

/** „Teilen per QR-Code“: the example tour as QR code, link and file, and how it arrives on the other phone. */
export const SHARE_LINES = {
  hello: 'Eine Tour vom Rechner aufs Handy bringen, oder einer Freundin schicken? Das geht mit einem QR-Code.',
  qr: 'Das andere Handy scannt diesen Code mit der Kamera. Die Tour steckt im Code selbst.',
  link: 'Für eine Nachricht gibt es den Link, und die ganze Tour geht als GPX-Datei.',
  privacy: 'Im Link steht die Tour hinter dem Rautezeichen. Diesen Teil schickt der Browser an keinen Server, auch nicht an BergFuchs.',
  scan: 'Liegt BergFuchs auf dem Home-Bildschirm, scannst du besser in BergFuchs selbst, hier unter QR-Code.',
  confirm: 'Dann zeigt BergFuchs die Tour zuerst. Gespeichert wird sie erst mit Übernehmen.',
  targets: 'Eigene Ziele gibst du genauso weiter, in der Suche unter Eigene Ziele.',
  bye: 'BergFuchs selbst bekommt davon nichts mit. Viel Spaß beim Teilen!',
} as const;

export const FLIGHT_LINES = {
  hello: 'Wie sah deine Tour von oben aus? „Eigene Tour in 3D fliegen“ macht daraus einen Flug über die Landschaft.',
  example: 'Wir fliegen die Beispieltour durch die Partnachklamm. Die Kamera folgt der rosa Linie wie eine Drohne.',
  land: 'Die Berge kommen aus dem Höhenmodell, Wald, Wiesen und Häuser aus offenen Karten.',
  turn: 'Ziehen dreht den Blick, auch mitten im Flug. Mit zwei Fingern oder dem Mausrad zoomst du.',
  photos: 'Unter Fotos legst du deine Bilder von unterwegs dazu. BergFuchs zeigt sie dort, wo sie entstanden sind.',
  video: 'Unter Film wird daraus ein Video: ein Erinnerungsfilm von 30 oder 60 Sekunden oder der ganze Flug.',
  private: 'Auf Wunsch verbirgt das Video Start und Ziel. Die sind oft die eigene Haustür.',
  memory: 'Unter Mehr speicherst du alles als Erinnerung. Du findest sie auf der Startseite wieder.',
  bye: 'Das Video entsteht nur auf deinem Gerät, und deine Erinnerungen bleiben dort. Guten Flug!',
} as const;

export const FILM_LINE_SETS = { tour: LINES, berge: PEAK_LINES, sonne: SUN_LINES, sterne: STAR_LINES, damals: THEN_NOW_LINES, gpx: GPX_LINES, kurs: COURSE_LINES, teilen: SHARE_LINES, tourflug: FLIGHT_LINES } as const;

/** All sentences of all films, each once (the recordings are shared). */
export function allFilmLines(): string[] {
  return [...new Set(Object.values(FILM_LINE_SETS).flatMap((lines) => Object.values(lines) as string[]))];
}

/** What the voice reads: the bubble text, with spellings a speech synthesizer gets wrong. */
const UNITS = ['', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun'];
const TEENS = ['zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
const TENS = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];

function belowHundred(n: number): string {
  if (n < 10) return n === 1 ? 'eins' : UNITS[n];
  if (n < 20) return TEENS[n - 10];
  const unit = n % 10;
  return unit ? `${UNITS[unit]}und${TENS[Math.floor(n / 10)]}` : TENS[Math.floor(n / 10)];
}

/** A year before 2000 as it is spoken: 1952 → „neunzehnhundertzweiundfünfzig“ (the voice would say „eintausend …“). */
export function yearWords(year: number): string {
  const rest = year % 100;
  return `${belowHundred(Math.floor(year / 100))}hundert${rest ? belowHundred(rest) : ''}`;
}

export function spokenText(text: string): string {
  return text
    .replaceAll('BergFuchs', 'Bergfuchs')
    // Spelled out, else the voice reads them as one word.
    .replace(/\bGPX\b/g, 'Ge-Pe-Ix')
    .replace(/\bQR\b/g, 'Ku-Er')
    .replace(/\b3D\b/g, 'drei-De')
    .replace(/[„“]/g, '')
    .replace(/\b1[1-9]\d\d\b/g, (year) => yearWords(Number(year)))
    .trim();
}
