import type { PoiKind } from '../types';

const number = (digits: number) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const N0 = number(0);
const N1 = number(1);

export function formatNumber(value: number, digits = 0): string {
  return (digits ? N1 : N0).format(Number(value.toFixed(digits)));
}

/** 850 m, 4,7 km, 25 km. */
export function formatDistance(meters: number): string {
  if (meters < 1_000) return `${N0.format(Math.round(meters / 10) * 10)} m`;
  if (meters < 20_000) return `${N1.format(meters / 1_000)} km`;
  return `${N0.format(meters / 1_000)} km`;
}

const DIRECTIONS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
const DIRECTION_NAMES = ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'];

export function compassPoint(bearing: number): string {
  return DIRECTIONS[Math.round((((bearing % 360) + 360) % 360) / 45) % 8];
}

export function compassName(bearing: number): string {
  return DIRECTION_NAMES[Math.round((((bearing % 360) + 360) % 360) / 45) % 8];
}

export const KIND_NAME: Record<PoiKind, string> = { peak: 'Gipfel', hill: 'Hügel', tower: 'Turm', building: 'Hochhaus', castle: 'Burg' };

export type SightLevel = 'clear' | 'marginal' | 'hidden';

/** Plain-language visibility from the clearance (target elevation minus terrain in front, degrees). */
export function describeSight(visible: boolean, clearance: number): { level: SightLevel; text: string } {
  if (!visible) {
    return { level: 'hidden', text: `Verdeckt: Das Gelände davor ragt ${formatNumber(Math.max(0.1, -clearance), 1)}° darüber.` };
  }
  if (clearance >= 45) return { level: 'clear', text: 'Frei sichtbar, nichts liegt dazwischen.' };
  if (clearance < 0.5) return { level: 'marginal', text: `Knapp sichtbar: nur ${formatNumber(Math.max(0, clearance), 1)}° über dem Gelände davor.` };
  return { level: 'clear', text: `Frei sichtbar, ${formatNumber(clearance, 1)}° über dem Gelände davor.` };
}

/** "12° nach rechts", "hinter dir", "im Bild". diff: target bearing minus view heading (signed). */
export function turnHint(diff: number, halfFov: number): string {
  const amount = Math.abs(Math.round(diff));
  if (Math.abs(diff) <= halfFov) return 'im Bild';
  if (amount >= 160) return 'hinter dir';
  return `${amount}° nach ${diff > 0 ? 'rechts' : 'links'}`;
}

export function heightDifference(targetEle: number, groundHeight: number): string {
  const diff = Math.round(targetEle - groundHeight);
  if (Math.abs(diff) < 5) return 'etwa auf deiner Höhe';
  return `${N0.format(Math.abs(diff))} m ${diff > 0 ? 'höher' : 'tiefer'} als du`;
}

/** Link to the German Wikipedia article. */
export function wikipediaUrl(title: string): string {
  return `https://de.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
}

/**
 * Weather the terrain model cannot know (haze, fog, clouds): the German weather service's page with
 * forecast, satellite image and weather cameras. Only a link, opened by a tap, without location.
 */
export const WEATHER_URL = 'https://www.dwd.de/DE/wetter/wetter_node.html';
export const WEATHER_LINK = 'Sicht und Wolken beim DWD';

export function mapUrl(lat: number, lon: number): string {
  return `https://www.openstreetmap.org/?mlat=${lat.toFixed(5)}&mlon=${lon.toFixed(5)}#map=14/${lat.toFixed(5)}/${lon.toFixed(5)}`;
}
