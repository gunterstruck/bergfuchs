/**
 * Bike mode: the phone sits on the handlebar. The relief map stays whatever the tilt, the camera is
 * off, the screen stays on, and a large panel shows what is left of the tour and the speed. While
 * riding, the map turns with the direction of travel from GPS instead of the compass.
 */
import './bike.css';
import { formatNumber } from '../ui/describe';
import { COURSE_ARROW } from './courseArrow';

export const BIKE_PANEL_MARKUP = `
    <section class="bike-panel" id="bike-panel" aria-label="Fahrradmodus" hidden>
      <div class="bike-head">
        <span class="bike-arrow" id="bike-arrow" aria-hidden="true" hidden>${COURSE_ARROW}</span>
        <div><p class="bike-main" id="bike-main"></p><p class="bike-sub" id="bike-sub"></p></div>
      </div>
      <div class="bike-row">
        <span class="bike-speed" id="bike-speed">– km/h</span>
        <span class="bike-direction" id="bike-direction"></span>
        <button type="button" class="bike-voice" id="bike-voice" aria-pressed="true" aria-label="Ansagen aus">🔊</button>
        <button type="button" class="bike-exit" id="bike-exit">Beenden</button>
      </div>
      <div class="ride-recorder" id="ride-recorder">
        <div class="ride-reading">
          <strong id="ride-record-status" role="status"></strong>
          <span id="ride-record-distance"></span>
        </div>
        <div class="ride-actions">
          <button type="button" class="ride-primary" id="ride-record-toggle">Fahrt aufzeichnen</button>
          <button type="button" id="ride-record-save" hidden>Fahrt speichern</button>
          <button type="button" id="ride-record-discard" hidden>Verwerfen</button>
        </div>
      </div>
    </section>`;

export const BIKE_START_MARKUP = `
      <div class="tour-bike">
        <button type="button" class="tour-bike-button" id="bike-start">🚲 Fahrradmodus</button>
        <p class="tour-bike-note">Für den Lenker: Die Karte bleibt, auch wenn das Handy kippt. Kamera aus, Bildschirm an, große Schrift. Beim Fahren dreht sich die Karte mit der Fahrtrichtung aus dem GPS.</p>
      </div>`;

/**
 * Shown in the bike panel: the tour bar text in two lines: what is left, then the climbs; or the bend
 * ahead (or the wrong direction), then what is left.
 */
export function bikeLines(tourText: string | null): { main: string; sub: string } {
  if (!tourText) return { main: 'Fahrradmodus', sub: 'Ohne aktive Tour: Karte mit Gipfeln und Orten' };
  if (/^(noch |In |Jetzt |Falsche Richtung)/.test(tourText)) {
    const [main, ...rest] = tourText.split(' · ');
    return { main, sub: rest.join(' · ') };
  }
  return { main: tourText, sub: '' };
}

/** The voice button of the bike panel. */
export function voiceButton(on: boolean): { text: string; label: string } {
  return on ? { text: '🔊', label: 'Ansagen aus' } : { text: '🔇', label: 'Ansagen an' };
}

/** „18 km/h“ from metres per second; „– km/h“ while unknown. */
export function speedText(metresPerSecond: number | null): string {
  if (metresPerSecond === null || !Number.isFinite(metresPerSecond)) return '– km/h';
  return `${formatNumber(Math.round(metresPerSecond * 3.6))} km/h`;
}

/** Where the direction of the map comes from. */
export function directionText(fromGps: boolean, hasCompass: boolean): string {
  if (fromGps) return 'Richtung: Fahrt (GPS)';
  return hasCompass ? 'Richtung: Kompass' : 'Richtung: Nord';
}
