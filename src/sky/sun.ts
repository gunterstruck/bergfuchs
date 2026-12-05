/**
 * Sun position and sunrise/sunset from date and place, after the NOAA solar calculator
 * (low precision, about a minute in Germany). Pure functions, no data, no network.
 */
const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;

function julianCentury(date: Date): number {
  return (date.getTime() / DAY_MS + 2_440_587.5 - 2_451_545) / 36_525;
}

/** Declination (degrees) and equation of time (minutes) of the sun. */
function solarTerms(t: number): { declination: number; equationOfTime: number } {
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
  return { declination, equationOfTime };
}

/** Elevation of the sun's centre above the horizon in degrees (without refraction). */
export function sunElevation(date: Date, lat: number, lon: number): number {
  const { declination, equationOfTime } = solarTerms(julianCentury(date));
  const minutesUtc = (date.getTime() % DAY_MS + DAY_MS) % DAY_MS / 60_000;
  const trueSolarTime = (minutesUtc + equationOfTime + 4 * lon) % 1440;
  const hourAngle = trueSolarTime / 4 < 0 ? trueSolarTime / 4 + 180 : trueSolarTime / 4 - 180;
  const cosZenith = Math.sin(lat * RAD) * Math.sin(declination * RAD)
    + Math.cos(lat * RAD) * Math.cos(declination * RAD) * Math.cos(hourAngle * RAD);
  return 90 - Math.acos(Math.max(-1, Math.min(1, cosZenith))) / RAD;
}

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
