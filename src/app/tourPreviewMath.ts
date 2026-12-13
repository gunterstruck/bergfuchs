/**
 * Reine Projektions- und Formatierlogik für die Touren-Vorschau auf der Startseite: projiziert
 * GPX-Punkte maßstabstreu in das Karten-SVG (inkl. Rückprojektion für die Landschaft dahinter) und
 * formatiert Filmlängen.
 */

export interface PreviewRoutePoint {
  lat: number;
  lon: number;
  breakBefore?: true;
}

export interface PreviewRouteProjection {
  path: string;
  /** Rechnet einen Punkt im SVG-Koordinatensystem zurück nach lat/lon (für die Landschaft darunter). */
  unproject(x: number, y: number): { lat: number; lon: number };
}

/**
 * Projiziert eine Tour (lat/lon) maßstabstreu mit cos(Breite) in das Rechteck der Startseiten-Karte
 * und liefert zusätzlich `unproject(x, y)`, damit die echte Landschaft deckungsgleich dahinter liegt.
 */
export function tourSvgProjection(
  points: readonly PreviewRoutePoint[],
  width = 300,
  height = 160,
  pad = 16,
): PreviewRouteProjection {
  if (!points.length) {
    return { path: '', unproject: () => ({ lat: 0, lon: 0 }) };
  }
  const maxSamples = 200;
  const step = Math.max(1, Math.floor(points.length / maxSamples));
  const sampled: PreviewRoutePoint[] = [];
  for (let i = 0; i < points.length; i++) {
    if (i === 0 || i === points.length - 1 || points[i].breakBefore || i % step === 0) sampled.push(points[i]);
  }
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  for (const p of sampled) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lon < minLon) minLon = p.lon;
    if (p.lon > maxLon) maxLon = p.lon;
  }
  const midLat = (minLat + maxLat) / 2;
  const cosLat = Math.max(0.1, Math.cos((midLat * Math.PI) / 180));
  const projected = sampled.map((p) => ({ x: p.lon * cosLat, y: -p.lat, breakBefore: p.breakBefore }));

  const minX = minLon * cosLat;
  const maxX = maxLon * cosLat;
  const minY = -maxLat;
  const maxY = -minLat;
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const innerW = Math.max(1, width - 2 * pad);
  const innerH = Math.max(1, height - 2 * pad);

  if (spanX < 1e-9 && spanY < 1e-9) {
    const cx = (width / 2).toFixed(1);
    const cy = (height / 2).toFixed(1);
    const degPerPx = 0.01 / Math.max(1, Math.min(innerW, innerH));
    return {
      path: `M${cx} ${cy} L${cx} ${cy}`,
      unproject: (x, y) => ({
        lat: midLat - (y - height / 2) * degPerPx,
        lon: minLon + ((x - width / 2) * degPerPx) / cosLat,
      }),
    };
  }
  const scale = Math.min(spanX > 0 ? innerW / spanX : Infinity, spanY > 0 ? innerH / spanY : Infinity);
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanY * scale) / 2;

  const path = projected
    .map((p, i) => {
      const cmd = i === 0 || p.breakBefore ? 'M' : 'L';
      const x = (offsetX + (p.x - minX) * scale).toFixed(1);
      const y = (offsetY + (p.y - minY) * scale).toFixed(1);
      return `${cmd}${x} ${y}`;
    })
    .join(' ');

  return {
    path,
    unproject: (x, y) => ({
      lat: -(minY + (y - offsetY) / scale),
      lon: (minX + (x - offsetX) / scale) / cosLat,
    }),
  };
}

/** Projiziert eine Tour (lat/lon) maßstabstreu mit cos(Breite) als SVG-Pfad. */
export function tourSvgPath(points: readonly PreviewRoutePoint[], width = 300, height = 160, pad = 16): string {
  return tourSvgProjection(points, width, height, pad).path;
}

/** Formatiert eine Filmdauer in Sekunden als „0:30“ oder „1:05“. */
export function formatFilmDuration(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const min = Math.floor(whole / 60);
  const sec = whole % 60;
  return `${min}:${String(sec).padStart(2, '0')}`;
}
