/**
 * Moon phase from the date alone (mean synodic month; good to about half a day,
 * plenty for name, emoji and the drawn shape). No place needed: the phase is the same everywhere.
 */
const SYNODIC_DAYS = 29.530588853;
/** A new moon: 6 January 2000, 18:14 UTC. */
const NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14);

export interface MoonPhase {
  /** 0 = new, 0.5 = full, towards 1 = new again. */
  phase: number;
  /** Lit fraction of the disc, 0–1. */
  illumination: number;
  waxing: boolean;
  name: string;
  emoji: string;
}

const NAMES: Array<[number, string, string]> = [
  [0.0339, 'Neumond', '🌑'],
  [0.2161, 'Zunehmende Sichel', '🌒'],
  [0.2839, 'Erstes Viertel', '🌓'],
  [0.4661, 'Zunehmender Mond', '🌔'],
  [0.5339, 'Vollmond', '🌕'],
  [0.7161, 'Abnehmender Mond', '🌖'],
  [0.7839, 'Letztes Viertel', '🌗'],
  [0.9661, 'Abnehmende Sichel', '🌘'],
  [1.0001, 'Neumond', '🌑'],
];

export function moonPhase(date: Date): MoonPhase {
  const days = (date.getTime() - NEW_MOON_MS) / 86_400_000;
  const phase = ((days / SYNODIC_DAYS) % 1 + 1) % 1;
  const illumination = (1 - Math.cos(2 * Math.PI * phase)) / 2;
  const [, name, emoji] = NAMES.find(([limit]) => phase < limit) ?? NAMES[0];
  return { phase, illumination, waxing: phase < 0.5, name, emoji };
}

/**
 * SVG path of the lit part of the moon disc as seen from the northern hemisphere
 * (waxing: lit on the right). The terminator is a half ellipse.
 */
export function moonLitPath(moon: Pick<MoonPhase, 'phase'>, cx: number, cy: number, r: number): string {
  const angle = 2 * Math.PI * moon.phase;
  const rx = Math.abs(Math.cos(angle)) * r;
  const waxing = moon.phase < 0.5;
  const gibbous = Math.cos(angle) < 0;
  const f = (n: number) => Number(n.toFixed(2));
  // Limb: top → bottom over the lit side. Terminator: bottom → top, bulging towards the lit side for a crescent.
  const limbSweep = waxing ? 1 : 0;
  const terminatorSweep = waxing ? (gibbous ? 1 : 0) : (gibbous ? 0 : 1);
  return `M${f(cx)} ${f(cy - r)}A${f(r)} ${f(r)} 0 0 ${limbSweep} ${f(cx)} ${f(cy + r)}A${f(rx)} ${f(r)} 0 0 ${terminatorSweep} ${f(cx)} ${f(cy - r)}Z`;
}
