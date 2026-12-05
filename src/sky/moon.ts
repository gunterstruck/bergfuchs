/**
 * The moon: position in the sky (topocentric, with refraction) after the shortened lunar theory in
 * Meeus, Astronomical Algorithms, ch. 47 (the largest terms; about 0.01° and 20 km), and its phase from
 * the true angle between moon and sun. Pure functions, no data, no network.
 */
import { horizontalFromEquatorial, refraction, sunLongitude, type SkyPosition } from './sun';

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
/** Terrestrial minus universal time, about 69 s in the 2020s; enough for 0.01°. */
const DELTA_T_MS = 69_000;
const EARTH_RADIUS_KM = 6_378.14;

/** Arguments D, M, M', F and the coefficient for longitude (10⁻⁶ °) and distance (m), Meeus table 47.A. */
const LONGITUDE_DISTANCE: number[][] = [
  [0, 0, 1, 0, 6_288_774, -20_905_355], [2, 0, -1, 0, 1_274_027, -3_699_111], [2, 0, 0, 0, 658_314, -2_955_968],
  [0, 0, 2, 0, 213_618, -569_925], [0, 1, 0, 0, -185_116, 48_888], [0, 0, 0, 2, -114_332, -3_149],
  [2, 0, -2, 0, 58_793, 246_158], [2, -1, -1, 0, 57_066, -152_138], [2, 0, 1, 0, 53_322, -170_733],
  [2, -1, 0, 0, 45_758, -204_586], [0, 1, -1, 0, -40_923, -129_620], [1, 0, 0, 0, -34_720, 108_743],
  [0, 1, 1, 0, -30_383, 104_755], [2, 0, 0, -2, 15_327, 10_321], [0, 0, 1, 2, -12_528, 0],
  [0, 0, 1, -2, 10_980, 79_661], [4, 0, -1, 0, 10_675, -34_782], [0, 0, 3, 0, 10_034, -23_210],
  [4, 0, -2, 0, 8_548, -21_636], [2, 1, -1, 0, -7_888, 24_208], [2, 1, 0, 0, -6_766, 30_824],
  [1, 0, -1, 0, -5_163, -8_379], [1, 1, 0, 0, 4_987, -16_675], [2, -1, 1, 0, 4_036, -12_831],
  [2, 0, 2, 0, 3_994, -10_445], [4, 0, 0, 0, 3_861, -11_650], [2, 0, -3, 0, 3_665, 14_403],
  [0, 1, -2, 0, -2_689, -7_003], [2, 0, -1, 2, -2_602, 0], [2, -1, -2, 0, 2_390, 10_056],
  [1, 0, 1, 0, -2_348, 6_322], [2, -2, 0, 0, 2_236, -9_884], [0, 1, 2, 0, -2_120, 5_751],
  [0, 2, 0, 0, -2_069, 0], [2, -2, -1, 0, 2_048, -4_950], [2, 0, 1, -2, -1_773, 4_130],
];

/** Arguments D, M, M', F and the coefficient for latitude (10⁻⁶ °), Meeus table 47.B. */
const LATITUDE: number[][] = [
  [0, 0, 0, 1, 5_128_122], [0, 0, 1, 1, 280_602], [0, 0, 1, -1, 277_693], [2, 0, 0, -1, 173_237],
  [2, 0, -1, 1, 55_413], [2, 0, -1, -1, 46_271], [2, 0, 0, 1, 32_573], [0, 0, 2, 1, 17_198],
  [2, 0, 1, -1, 9_266], [0, 0, 2, -1, 8_822], [2, -1, 0, -1, 8_216], [2, 0, -2, -1, 4_324],
  [2, 0, 1, 1, 4_200], [2, 1, 0, -1, -3_359], [2, -1, -1, 1, 2_463], [2, -1, 0, 1, 2_211],
  [2, -1, -1, -1, 2_065], [0, 1, -1, -1, -1_870], [4, 0, -1, -1, 1_828], [0, 1, 0, 1, -1_794],
  [0, 0, 0, 3, -1_749], [0, 1, -1, 1, -1_565], [1, 0, 0, 1, -1_491], [0, 1, 1, 1, -1_475],
  [0, 1, 1, -1, -1_410], [0, 1, 0, -1, -1_344], [1, 0, 0, -1, -1_335],
];

export interface MoonEcliptic {
  /** Geocentric ecliptic longitude and latitude (degrees), distance from the earth's centre (km). */
  longitude: number;
  latitude: number;
  distance: number;
}

/** Geocentric ecliptic position of the moon. */
export function moonEcliptic(date: Date): MoonEcliptic {
  const t = ((date.getTime() + DELTA_T_MS) / DAY_MS + 2_440_587.5 - 2_451_545) / 36_525;
  const t2 = t * t;
  const t3 = t2 * t;
  const t4 = t3 * t;
  const lp = 218.3164477 + 481_267.88123421 * t - 0.0015786 * t2 + t3 / 538_841 - t4 / 65_194_000;
  const d = 297.8501921 + 445_267.1114034 * t - 0.0018819 * t2 + t3 / 545_868 - t4 / 113_065_000;
  const m = 357.5291092 + 35_999.0502909 * t - 0.0001536 * t2 + t3 / 24_490_000;
  const mp = 134.9633964 + 477_198.8675055 * t + 0.0087414 * t2 + t3 / 69_699 - t4 / 14_712_000;
  const f = 93.272095 + 483_202.0175233 * t - 0.0036539 * t2 - t3 / 3_526_000 + t4 / 863_310_000;
  const a1 = 119.75 + 131.849 * t;
  const a2 = 53.09 + 479_264.29 * t;
  const a3 = 313.45 + 481_266.484 * t;
  const e = 1 - 0.002516 * t - 0.0000074 * t2;
  const factor = (mCount: number) => (mCount === 0 ? 1 : Math.abs(mCount) === 1 ? e : e * e);
  let sumL = 0;
  let sumR = 0;
  for (const [cd, cm, cmp, cf, l, r] of LONGITUDE_DISTANCE) {
    const arg = (cd * d + cm * m + cmp * mp + cf * f) * RAD;
    const k = factor(cm);
    sumL += l * k * Math.sin(arg);
    sumR += r * k * Math.cos(arg);
  }
  let sumB = 0;
  for (const [cd, cm, cmp, cf, b] of LATITUDE) sumB += b * factor(cm) * Math.sin((cd * d + cm * m + cmp * mp + cf * f) * RAD);
  sumL += 3_958 * Math.sin(a1 * RAD) + 1_962 * Math.sin((lp - f) * RAD) + 318 * Math.sin(a2 * RAD);
  sumB += -2_235 * Math.sin(lp * RAD) + 382 * Math.sin(a3 * RAD) + 175 * Math.sin((a1 - f) * RAD) + 175 * Math.sin((a1 + f) * RAD)
    + 127 * Math.sin((lp - mp) * RAD) - 115 * Math.sin((lp + mp) * RAD);
  return {
    longitude: (((lp + sumL / 1e6) % 360) + 360) % 360,
    latitude: sumB / 1e6,
    distance: 385_000.56 + sumR / 1_000,
  };
}

/** Right ascension and declination (degrees) of an ecliptic position. */
export function equatorialFromEcliptic(longitude: number, latitude: number, date: Date): { rightAscension: number; declination: number } {
  const t = (date.getTime() / DAY_MS + 2_440_587.5 - 2_451_545) / 36_525;
  const eps = (23.4392911 - 0.0130042 * t) * RAD;
  const l = longitude * RAD;
  const b = latitude * RAD;
  const rightAscension = Math.atan2(Math.sin(l) * Math.cos(eps) - Math.tan(b) * Math.sin(eps), Math.cos(l)) / RAD;
  const declination = Math.asin(Math.sin(b) * Math.cos(eps) + Math.cos(b) * Math.sin(eps) * Math.sin(l)) / RAD;
  return { rightAscension: ((rightAscension % 360) + 360) % 360, declination };
}

/** Greenwich mean sidereal time in degrees. */
export function siderealTime(date: Date): number {
  const days = date.getTime() / DAY_MS + 2_440_587.5 - 2_451_545;
  const t = days / 36_525;
  const theta = 280.46061837 + 360.98564736629 * days + 0.000387933 * t * t - (t * t * t) / 38_710_000;
  return ((theta % 360) + 360) % 360;
}

export interface MoonPosition extends SkyPosition {
  /** Distance from the observer in km. */
  distance: number;
}

/**
 * Where the moon stands for an observer (latitude, longitude in degrees, height in m): topocentric, so
 * corrected for the parallax of up to 1° that the earth's radius causes, but without refraction.
 */
export function moonPosition(date: Date, lat: number, lon: number, height = 0): MoonPosition {
  const ecliptic = moonEcliptic(date);
  const { rightAscension, declination } = equatorialFromEcliptic(ecliptic.longitude, ecliptic.latitude, date);
  const hourAngle = siderealTime(date) + lon - rightAscension;
  // Meeus ch. 40: the observer's place in the earth's flattened shape.
  const u = Math.atan(0.99664719 * Math.tan(lat * RAD));
  const rhoSin = 0.99664719 * Math.sin(u) + (height / 6_378_140) * Math.sin(lat * RAD);
  const rhoCos = Math.cos(u) + (height / 6_378_140) * Math.cos(lat * RAD);
  const sinParallax = EARTH_RADIUS_KM / ecliptic.distance;
  const h = hourAngle * RAD;
  const d = declination * RAD;
  const deltaRa = Math.atan2(-rhoCos * sinParallax * Math.sin(h), Math.cos(d) - rhoCos * sinParallax * Math.cos(h));
  const topoDeclination = Math.atan2((Math.sin(d) - rhoSin * sinParallax) * Math.cos(deltaRa), Math.cos(d) - rhoCos * sinParallax * Math.cos(h));
  const position = horizontalFromEquatorial(hourAngle - deltaRa / RAD, topoDeclination / RAD, lat);
  return { ...position, distance: ecliptic.distance - EARTH_RADIUS_KM * Math.sin(position.elevation * RAD) };
}

/** The moon as seen: topocentric position lifted by refraction. */
export function apparentMoonPosition(date: Date, lat: number, lon: number, height = 0): MoonPosition {
  const position = moonPosition(date, lat, lon, height);
  return { ...position, elevation: position.elevation + refraction(position.elevation) };
}

/** Half the moon's apparent diameter in degrees at a distance in km (about 0.26°). */
export function moonRadius(distance: number): number {
  return Math.asin(1_737.4 / distance) / RAD;
}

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

/** Phase from the true angle between moon and sun along the ecliptic (good to a few minutes). */
export function moonPhase(date: Date): MoonPhase {
  const elongation = moonEcliptic(date).longitude - sunLongitude(date);
  const phase = (((elongation / 360) % 1) + 1) % 1;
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
