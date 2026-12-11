/**
 * Colours of the painted desk-demo landscape for a sun elevation: blue by day, warm at sunset,
 * deep blue in the blue hour and dark at night, so that stars and the moon look right when the
 * time slider goes to the evening. Without a sun elevation the day colours stay.
 */

export interface DemoPalette {
  /** Sky from the top of the picture to the horizon. */
  sky: [string, string, string];
  /** Ground from the skyline down. */
  ground: [string, string, string];
  /** The inner ridges drawn on the ground. */
  ridge: string;
}

type Rgb = [number, number, number];
interface Stop { elevation: number; sky: [Rgb, Rgb, Rgb]; ground: [Rgb, Rgb, Rgb]; ridge: Rgb }

function rgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

function stop(elevation: number, sky: [string, string, string], ground: [string, string, string], ridge: string): Stop {
  return { elevation, sky: sky.map(rgb) as [Rgb, Rgb, Rgb], ground: ground.map(rgb) as [Rgb, Rgb, Rgb], ridge: rgb(ridge) };
}

/** From night to day; between two stops the colours blend. */
const STOPS: Stop[] = [
  stop(-14, ['#050b18', '#0b1730', '#16243d'], ['#1a2026', '#111813', '#090d0a'], '#2c3a46'),
  stop(-7, ['#0d1f45', '#1f3768', '#3c4f7c'], ['#262f38', '#19231b', '#0f1510'], '#33424f'),
  stop(-1, ['#2f4a7d', '#b07a74', '#eda679'], ['#4a5059', '#334033', '#1d281d'], '#2b362e'),
  stop(6, ['#5b8fc7', '#a9c9e6', '#dfe9f1'], ['#6d7b86', '#4f6152', '#2c3b2c'], '#26332a'),
];

const DAY: DemoPalette = palette(STOPS[STOPS.length - 1], STOPS[STOPS.length - 1], 0);

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function palette(a: Stop, b: Stop, t: number): DemoPalette {
  return {
    sky: a.sky.map((colour, i) => hex(mix(colour, b.sky[i], t))) as [string, string, string],
    ground: a.ground.map((colour, i) => hex(mix(colour, b.ground[i], t))) as [string, string, string],
    ridge: hex(mix(a.ridge, b.ridge, t)),
  };
}

/** The palette for the sun at `elevation` degrees; day colours for null. */
export function demoPalette(elevation: number | null): DemoPalette {
  if (elevation === null || !Number.isFinite(elevation)) return DAY;
  if (elevation <= STOPS[0].elevation) return palette(STOPS[0], STOPS[0], 0);
  for (let i = 1; i < STOPS.length; i++) {
    const [a, b] = [STOPS[i - 1], STOPS[i]];
    if (elevation <= b.elevation) return palette(a, b, (elevation - a.elevation) / (b.elevation - a.elevation));
  }
  return DAY;
}
