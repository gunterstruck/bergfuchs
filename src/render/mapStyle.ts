import './mapStyle.css';
import { MapLandscape } from './mapLandscape';

const PREF = 'bergfuchs.kartenstil.v1';
type Style = 'landscape' | 'relief';

export const osmAttribution = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap-Mitwirkende</a>';

export function mapStyleMarkup(id: string, controls: string, hidden = false): string {
  return `<div class="map-style" id="${id}"${hidden ? ' hidden' : ''}>
    <div class="map-style-buttons" role="group" aria-label="Kartendarstellung">
      <button type="button" data-style="relief" aria-controls="${controls}" aria-pressed="false">Nur Relief</button>
      <button type="button" data-style="landscape" aria-controls="${controls}" aria-pressed="true">Mit Landschaft</button>
    </div>
    <p class="map-style-status" role="status" aria-atomic="true" hidden></p>
  </div>`;
}

export class MapStyleControl {
  private style: Style = 'landscape';
  private readonly layer: MapLandscape;
  private readonly status: HTMLElement;
  private readonly buttons: NodeListOf<HTMLButtonElement>;

  constructor(readonly element: HTMLElement, private readonly redraw: () => void) {
    this.status = element.querySelector<HTMLElement>('.map-style-status')!;
    this.buttons = element.querySelectorAll('button[data-style]');
    this.layer = new MapLandscape(redraw, (text) => {
      if (text === this.status.textContent) return;
      this.status.hidden = !text;
      this.status.textContent = text;
    });
    for (const button of this.buttons) button.addEventListener('click', () => {
      if (button.dataset.style === this.style) return;
      this.style = button.dataset.style === 'relief' ? 'relief' : 'landscape';
      try { localStorage.setItem(PREF, this.style); } catch { /* Storage can be disabled. */ }
      this.update();
      this.redraw();
    });
    window.addEventListener('online', () => this.layer.reconnect());
  }

  open(): void {
    // A film shows the relief only, so that it fetches nothing from other servers by itself.
    if (document.body.classList.contains('film-running')) this.style = 'relief';
    else try { this.style = localStorage.getItem(PREF) === 'relief' ? 'relief' : 'landscape'; } catch { /* Keep the current style. */ }
    this.update();
  }

  stop(): void { this.layer.stop(); }

  get background() { return this.style === 'landscape' ? this.layer.draw : undefined; }

  private update(): void {
    if (this.style === 'relief') this.stop();
    for (const button of this.buttons) button.setAttribute('aria-pressed', String(button.dataset.style === this.style));
  }
}
