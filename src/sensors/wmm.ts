/**
 * World Magnetic Model 2025 (NOAA NCEI / BGS, public domain), valid 2025.0 to 2030.0.
 * Gives the magnetic declination (east positive) for a place and date, so the
 * compass heading can be turned into a true heading anywhere, not only in one region.
 *
 * Coefficients from WMM2025COF/WMM.COF (epoch 2025.0, degree 12), in the order
 * of the file: for n = 1..12, m = 0..n: g, h, gDot, hDot (nT, nT/year).
 */
const EPOCH = 2025.0;
const VALID_UNTIL = 2030.0;
const DEGREE = 12;
// prettier-ignore
const COEFFICIENTS = [-29351.8, 0, 12, 0, -1410.8, 4545.4, 9.7, -21.5, -2556.6, 0, -11.6, 0, 2951.1, -3133.6, -5.2, -27.7, 1649.3, -815.1, -8, -12.1, 1361, 0, -1.3, 0, -2404.1, -56.6, -4.2, 4, 1243.8, 237.5, 0.4, -0.3, 453.6, -549.5, -15.6, -4.1, 895, 0, -1.6, 0, 799.5, 278.6, -2.4, -1.1, 55.7, -133.9, -6, 4.1, -281.1, 212, 5.6, 1.6, 12.1, -375.6, -7, -4.4, -233.2, 0, 0.6, 0, 368.9, 45.4, 1.4, -0.5, 187.2, 220.2, 0, 2.2, -138.7, -122.9, 0.6, 0.4, -142, 43, 2.2, 1.7, 20.9, 106.1, 0.9, 1.9, 64.4, 0, -0.2, 0, 63.8, -18.4, -0.4, 0.3, 76.9, 16.8, 0.9, -1.6, -115.7, 48.8, 1.2, -0.4, -40.9, -59.8, -0.9, 0.9, 14.9, 10.9, 0.3, 0.7, -60.7, 72.7, 0.9, 0.9, 79.5, 0, -0, 0, -77, -48.9, -0.1, 0.6, -8.8, -14.4, -0.1, 0.5, 59.3, -1, 0.5, -0.8, 15.8, 23.4, -0.1, 0, 2.5, -7.4, -0.8, -1, -11.1, -25.1, -0.8, 0.6, 14.2, -2.3, 0.8, -0.2, 23.2, 0, -0.1, 0, 10.8, 7.1, 0.2, -0.2, -17.5, -12.6, 0, 0.5, 2, 11.4, 0.5, -0.4, -21.7, -9.7, -0.1, 0.4, 16.9, 12.7, 0.3, -0.5, 15, 0.7, 0.2, -0.6, -16.8, -5.2, -0, 0.3, 0.9, 3.9, 0.2, 0.2, 4.6, 0, -0, 0, 7.8, -24.8, -0.1, -0.3, 3, 12.2, 0.1, 0.3, -0.2, 8.3, 0.3, -0.3, -2.5, -3.3, -0.3, 0.3, -13.1, -5.2, 0, 0.2, 2.4, 7.2, 0.3, -0.1, 8.6, -0.6, -0.1, -0.2, -8.7, 0.8, 0.1, 0.4, -12.9, 10, -0.1, 0.1, -1.3, 0, 0.1, 0, -6.4, 3.3, 0, 0, 0.2, 0, 0.1, -0, 2, 2.4, 0.1, -0.2, -1, 5.3, -0, 0.1, -0.6, -9.1, -0.3, -0.1, -0.9, 0.4, 0, 0.1, 1.5, -4.2, -0.1, 0, 0.9, -3.8, -0.1, -0.1, -2.7, 0.9, -0, 0.2, -3.9, -9.1, -0, -0, 2.9, 0, 0, 0, -1.5, 0, -0, -0, -2.5, 2.9, 0, 0.1, 2.4, -0.6, 0, -0, -0.6, 0.2, 0, 0.1, -0.1, 0.5, -0.1, -0, -0.6, -0.3, 0, -0, -0.1, -1.2, -0, 0.1, 1.1, -1.7, -0.1, -0, -1, -2.9, -0.1, 0, -0.2, -1.8, -0.1, 0, 2.6, -2.3, -0.1, 0, -2, 0, 0, 0, -0.2, -1.3, 0, -0, 0.3, 0.7, -0, 0, 1.2, 1, -0, -0.1, -1.3, -1.4, -0, 0.1, 0.6, -0, -0, -0, 0.6, 0.6, 0.1, -0, 0.5, -0.1, -0, -0, -0.1, 0.8, 0, 0, -0.4, 0.1, 0, -0, -0.2, -1, -0.1, -0, -1.3, 0.1, -0, 0, -0.7, 0.2, -0.1, -0.1];

const A = 6378.137; // WGS84 semi-major axis (km)
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const REFERENCE_RADIUS = 6371.2; // geomagnetic reference radius (km)
const RAD = Math.PI / 180;

export interface MagneticField {
  /** Northward, eastward and downward components in nT. */
  x: number;
  y: number;
  z: number;
  /** Declination in degrees, east positive. */
  declination: number;
  /** Inclination in degrees, down positive. */
  inclination: number;
}

/** Decimal year, e.g. 2026.92 for 3 December 2026. */
export function decimalYear(date: Date): number {
  const year = date.getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 1, 0, 1);
  return year + (date.getTime() - start) / (end - start);
}

/** Index of (n, m) in the flat coefficient list. */
function coefficientIndex(n: number, m: number): number {
  return ((n * (n + 1)) / 2 - 1 + m) * 4;
}

/**
 * Magnetic field at a geodetic position.
 * heightKm: height above the WGS84 ellipsoid in km. year: decimal year, clamped to the model's validity.
 */
export function magneticField(lat: number, lon: number, heightKm = 0, year = decimalYear(new Date())): MagneticField {
  const t = Math.min(VALID_UNTIL, Math.max(EPOCH, year)) - EPOCH;
  const phi = lat * RAD;
  const lambda = lon * RAD;
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  // Geodetic to geocentric spherical coordinates.
  const rc = A / Math.sqrt(1 - E2 * sinPhi * sinPhi);
  const p = (rc + heightKm) * cosPhi;
  const zc = (rc * (1 - E2) + heightKm) * sinPhi;
  const r = Math.hypot(p, zc);
  const phiC = Math.asin(zc / r);
  const mu = Math.sin(phiC);
  const cosC = Math.cos(phiC);

  // Unnormalised associated Legendre functions P[n][m](mu) without Condon-Shortley phase.
  const P: number[][] = [];
  for (let n = 0; n <= DEGREE; n += 1) P.push(new Array<number>(n + 1).fill(0));
  P[0][0] = 1;
  for (let m = 1; m <= DEGREE; m += 1) P[m][m] = (2 * m - 1) * cosC * P[m - 1][m - 1];
  for (let m = 0; m < DEGREE; m += 1) P[m + 1][m] = (2 * m + 1) * mu * P[m][m];
  for (let m = 0; m <= DEGREE; m += 1) {
    for (let n = m + 2; n <= DEGREE; n += 1) P[n][m] = ((2 * n - 1) * mu * P[n - 1][m] - (n + m - 1) * P[n - 2][m]) / (n - m);
  }

  let xc = 0;
  let yc = 0;
  let zcField = 0;
  for (let n = 1; n <= DEGREE; n += 1) {
    const radial = (REFERENCE_RADIUS / r) ** (n + 2);
    for (let m = 0; m <= n; m += 1) {
      const i = coefficientIndex(n, m);
      const g = COEFFICIENTS[i] + t * COEFFICIENTS[i + 2];
      const h = COEFFICIENTS[i + 1] + t * COEFFICIENTS[i + 3];
      // Schmidt semi-normalisation: sqrt((2 - delta_m0) (n - m)! / (n + m)!)
      let ratio = 1;
      for (let k = n - m + 1; k <= n + m; k += 1) ratio /= k;
      const schmidt = Math.sqrt((m === 0 ? 1 : 2) * ratio);
      const pnm = schmidt * P[n][m];
      const previous = n - 1 >= m ? P[n - 1][m] : 0;
      // dP/dphi = ((n + m) P[n-1][m] - n mu P[n][m]) / cos(phi)
      const dpnm = (schmidt * ((n + m) * previous - n * mu * P[n][m])) / cosC;
      const cosM = Math.cos(m * lambda);
      const sinM = Math.sin(m * lambda);
      xc -= radial * (g * cosM + h * sinM) * dpnm;
      yc += (radial * m * (g * sinM - h * cosM) * pnm) / cosC;
      zcField -= (n + 1) * radial * (g * cosM + h * sinM) * pnm;
    }
  }
  // Rotate from geocentric to geodetic components.
  const psi = phiC - phi;
  const x = xc * Math.cos(psi) - zcField * Math.sin(psi);
  const y = yc;
  const z = xc * Math.sin(psi) + zcField * Math.cos(psi);
  return {
    x,
    y,
    z,
    declination: Math.atan2(y, x) / RAD,
    inclination: Math.atan2(z, Math.hypot(x, y)) / RAD,
  };
}

/** Magnetic declination in degrees east for a place (height in metres) and date. */
export function declinationAt(lat: number, lon: number, heightMeters = 0, date = new Date()): number {
  return magneticField(lat, lon, heightMeters / 1000, decimalYear(date)).declination;
}
