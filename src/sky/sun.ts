/**
 * Sun position and sunrise/sunset from date and place, after the NOAA solar calculator
 * (low precision, about a minute in Germany). Pure functions, no data, no network.
 */
const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;

function julianCentury(date: Date): number {
  return (date.getTime() / DAY_MS + 2_440_587.5 - 2_451_545) / 36_525;
}

/** Declination (degrees), equation of time (minutes) and apparent ecliptic longitude (degrees) of the sun. */
function solarTerms(t: number): { declination: number; equationOfTime: number; longitude: number } {
  const meanLongitude = (280.46646 + t * (36_000.76983 + t * 0.0003032)) % 360;
  const meanAnomaly = 357.52911 + t * (35_999.05029 - 0.0001537 * t);
  const eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const center = Math.sin(meanAnomaly * RAD) * (1.914602 - t * (0.004817 + 0.000014 * t))
    + Math.sin(2 * meanAnomaly * RAD) * (0.019993 - 0.000101 * t)
    + Math.sin(3 * meanAnomaly * RAD) * 0.000289;
  const trueLongitude = meanLongitude + center;
  const omega = 125.04 - 1_934.136 * t;
  const apparentLongitude = trueLongitude - 0.00569 - 0.00478 * Math.sin(omega * RAD);
  const obliquity = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60 + 0.00256 * Math.cos(omega * RAD);
  const declination = Math.asin(Math.sin(obliquity * RAD) * Math.sin(apparentLongitude * RAD)) / RAD;
  const y = Math.tan((obliquity / 2) * RAD) ** 2;
  const equationOfTime = 4 / RAD * (
    y * Math.sin(2 * meanLongitude * RAD)
    - 2 * eccentricity * Math.sin(meanAnomaly * RAD)
    + 4 * eccentricity * y * Math.sin(meanAnomaly * RAD) * Math.cos(2 * meanLongitude * RAD)
    - 0.5 * y * y * Math.sin(4 * meanLongitude * RAD)
    - 1.25 * eccentricity * eccentricity * Math.sin(2 * meanAnomaly * RAD)
  );
  return { declination, equationOfTime, longitude: ((apparentLongitude % 360) + 360) % 360 };
}

/** Elevation of the sun's centre above the horizon in degrees (without refraction). */
export function sunElevation(date: Date, lat: number, lon: number): number {
  return sunPosition(date, lat, lon).elevation;
}

/** Apparent ecliptic longitude of the sun in degrees (for the moon's phase). */
export function sunLongitude(date: Date): number {
  return solarTerms(julianCentury(date)).longitude;
}

/** Direction in the sky: azimuth clockwise from north, elevation above the horizon, both in degrees. */
export interface SkyPosition {
  azimuth: number;
  elevation: number;
}

/** Azimuth and elevation from hour angle and declination (degrees) at a latitude. */
export function horizontalFromEquatorial(hourAngle: number, declination: number, lat: number): SkyPosition {
  const h = hourAngle * RAD;
  const d = declination * RAD;
  const phi = lat * RAD;
  const sinElevation = Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(h);
  const elevation = Math.asin(Math.max(-1, Math.min(1, sinElevation))) / RAD;
  // From the south, westward; turned to clockwise from north.
  const azimuth = Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(phi) - Math.tan(d) * Math.cos(phi)) / RAD + 180;
  return { azimuth: ((azimuth % 360) + 360) % 360, elevation };
}

/** Position of the sun's centre (geometric, without refraction; the parallax of 9″ is left out). */
export function sunPosition(date: Date, lat: number, lon: number): SkyPosition {
  const { declination, equationOfTime } = solarTerms(julianCentury(date));
  const minutesUtc = (date.getTime() % DAY_MS + DAY_MS) % DAY_MS / 60_000;
  const trueSolarTime = (minutesUtc + equationOfTime + 4 * lon) % 1440;
  const hourAngle = trueSolarTime / 4 < 0 ? trueSolarTime / 4 + 180 : trueSolarTime / 4 - 180;
  return horizontalFromEquatorial(hourAngle, declination, lat);
}

/**
 * Atmospheric refraction in degrees for a true elevation (Saemundsson, standard air): about 0.57° at the
 * horizon, 0.16° at 5°. Below −1.9° (seen from a mountain, above a lower horizon) it is kept at that value.
 */
export function refraction(elevation: number): number {
  const h = Math.max(elevation, -1.9);
  if (h > 89) return 0;
  return 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * RAD) / 60;
}

/** The sun as seen: true position lifted by refraction. */
export function apparentSunPosition(date: Date, lat: number, lon: number): SkyPosition {
  const position = sunPosition(date, lat, lon);
  return { azimuth: position.azimuth, elevation: position.elevation + refraction(position.elevation) };
}

/** Half the sun's apparent diameter in degrees. */
export const SUN_RADIUS = 0.267;

export interface SunTimes {
  sunrise: Date | null;
  sunset: Date | null;
}

/**
 * Sunrise and sunset (upper limb on a flat horizon, standard refraction) on the UTC day of `date`.
 * null in polar day or night, which does not happen in Germany.
 */
export function sunTimes(date: Date, lat: number, lon: number): SunTimes {
  const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  // Two passes: the second uses the terms at the event itself.
  const event = (sign: 1 | -1): Date | null => {
    let minutes = 720 - 4 * lon;
    for (let pass = 0; pass < 2; pass++) {
      const { declination, equationOfTime } = solarTerms(julianCentury(new Date(midnight + minutes * 60_000)));
      const cosH = (Math.cos(90.833 * RAD) - Math.sin(lat * RAD) * Math.sin(declination * RAD))
        / (Math.cos(lat * RAD) * Math.cos(declination * RAD));
      if (cosH < -1 || cosH > 1) return null;
      const hourAngle = Math.acos(cosH) / RAD;
      minutes = 720 - 4 * (lon + sign * hourAngle) - equationOfTime;
    }
    return new Date(midnight + minutes * 60_000);
  };
  return { sunrise: event(1), sunset: event(-1) };
}
