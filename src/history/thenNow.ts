/**
 * „Damals und heute“: two aerial images of the same place, the older one left of a divider and
 * the newer one right of it, with the tour in pink over both. Moving the image works as usual
 * (swipe, scroll); the divider moves with its grip or the slider below. The images come from
 * BergFuchs' own server: nothing goes to the Land's service while one looks.
 */
import './thenNow.css';
import { parseGpx } from '../tour/gpx';
import {
  dividerX, fillScale, HISTORY_URL, OPEN_LICENCES, trackCentre, trackPath, usableImage,
  type HistoryImage, type HistoryIndex, type HistoryPlace,
} from './historyPlaces';

const ZOOMS = [1, 1.75, 3];

const MARKUP = `
<div class="then-now-box">
  <header class="then-now-head">
    <div>
      <p class="then-now-eyebrow">Damals und heute</p>
      <h2 id="then-now-title">Luftbilder</h2>
      <p class="then-now-hint" id="then-now-hint"></p>
    </div>
    <button type="button" class="then-now-close" aria-label="Damals und heute schließen">×</button>
  </header>
  <div class="then-now-view">
    <div class="then-now-scroll" tabindex="0" aria-label="Luftbilder, zum Verschieben wischen">
      <div class="then-now-canvas">
        <img class="then-now-old" alt="" decoding="async" draggable="false" />
        <img class="then-now-new" alt="" decoding="async" draggable="false" />
        <svg class="then-now-track" aria-hidden="true" preserveAspectRatio="none"><path class="then-now-casing" /><path class="then-now-line" /></svg>
      </div>
    </div>
    <div class="then-now-divider" aria-hidden="true"><span class="then-now-grip"><svg viewBox="0 0 24 24"><path d="m9 7-5 5 5 5M15 7l5 5-5 5" /></svg></span></div>
    <span class="then-now-year then-now-year-old" id="then-now-old-year"></span>
    <span class="then-now-year then-now-year-new" id="then-now-new-year"></span>
    <div class="then-now-zoom">
      <button type="button" class="then-now-zoom-in" aria-label="Näher heran">+</button>
      <button type="button" class="then-now-zoom-out" aria-label="Weiter weg">−</button>
    </div>
    <p class="then-now-status" role="status">Luftbilder laden …</p>
  </div>
  <label class="then-now-slider">
    <span id="then-now-slider-old"></span>
    <input type="range" min="0" max="100" value="50" id="then-now-share" />
    <span id="then-now-slider-new"></span>
  </label>
  <p class="then-now-credit" id="then-now-credit"></p>
</div>`;

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]);

let dialog: HTMLDialogElement | null = null;
let index: Promise<HistoryIndex> | null = null;
let view: Viewer | null = null;

function loadIndex(): Promise<HistoryIndex> {
  index ??= fetch(HISTORY_URL).then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json() as Promise<HistoryIndex>;
  }).catch((error: unknown) => {
    index = null;
    throw error;
  });
  return index;
}

function link(href: string, text: string): string {
  return `<a href="${escape(href)}" target="_blank" rel="noreferrer">${escape(text)}</a>`;
}

/** The source note with links: provider, licence, data set and the note on changes where asked. */
function creditHtml(image: HistoryImage): string {
  const rules = OPEN_LICENCES[image.licence.id];
  const parts = [`Luftbild ${image.year}: ${escape(image.attribution)}`, link(image.licence.url, image.licence.id)];
  if (rules?.attribution) parts.push(link(image.dataset, 'Datensatz'));
  if (rules?.markChanges) parts.push(`Daten geändert (${escape(image.changes)})`);
  return parts.join(' · ');
}

class Viewer {
  private readonly scroll: HTMLElement;
  private readonly canvas: HTMLElement;
  private readonly divider: HTMLElement;
  private readonly newer: HTMLImageElement;
  private readonly slider: HTMLInputElement;
  private readonly resize: ResizeObserver;
  private share = 0.5;
  private zoom = 0;
  private scale = 1;
  private readonly abort = new AbortController();

  constructor(private readonly root: HTMLElement, private readonly place: HistoryPlace, centre: { x: number; y: number }) {
    const $ = <T extends Element>(selector: string) => root.querySelector(selector) as T;
    this.scroll = $('.then-now-scroll');
    this.canvas = $('.then-now-canvas');
    this.divider = $('.then-now-divider');
    this.newer = $('.then-now-new');
    this.slider = $('#then-now-share');
    this.slider.value = '50';
    const signal = this.abort.signal;
    this.slider.addEventListener('input', () => this.setShare(Number(this.slider.value) / 100), { signal });
    this.scroll.addEventListener('scroll', () => this.update(), { passive: true, signal });
    $('.then-now-zoom-in').addEventListener('click', () => this.setZoom(this.zoom + 1), { signal });
    $('.then-now-zoom-out').addEventListener('click', () => this.setZoom(this.zoom - 1), { signal });
    this.dragDivider(signal);
    this.resize = new ResizeObserver(() => this.layout());
    this.resize.observe(this.scroll);
    this.layout();
    // Start with the tour in the middle.
    this.scroll.scrollLeft = centre.x * this.scale - this.scroll.clientWidth / 2;
    this.scroll.scrollTop = centre.y * this.scale - this.scroll.clientHeight / 2;
    this.update();
  }

  /** Size the image to fill the view at the current zoom, keeping the middle where it was. */
  private layout(): void {
    const { clientWidth: width, clientHeight: height } = this.scroll;
    if (!width || !height) return;
    const middle = { x: (this.scroll.scrollLeft + width / 2) / this.scale, y: (this.scroll.scrollTop + height / 2) / this.scale };
    this.scale = fillScale(width, height, this.place.size, ZOOMS[this.zoom]);
    this.canvas.style.width = `${Math.round(this.place.size[0] * this.scale)}px`;
    this.canvas.style.height = `${Math.round(this.place.size[1] * this.scale)}px`;
    this.scroll.scrollLeft = middle.x * this.scale - width / 2;
    this.scroll.scrollTop = middle.y * this.scale - height / 2;
    this.root.querySelector<HTMLButtonElement>('.then-now-zoom-in')!.disabled = this.zoom >= ZOOMS.length - 1;
    this.root.querySelector<HTMLButtonElement>('.then-now-zoom-out')!.disabled = this.zoom <= 0;
    this.update();
  }

  private setZoom(zoom: number): void {
    this.zoom = Math.min(ZOOMS.length - 1, Math.max(0, zoom));
    this.layout();
  }

  private setShare(share: number): void {
    this.share = Math.min(1, Math.max(0, share));
    this.slider.value = String(Math.round(this.share * 100));
    this.update();
  }

  /** Divider and the newer image's edge follow the share of the visible width. */
  private update(): void {
    const width = this.scroll.clientWidth;
    this.divider.style.left = `${this.share * width}px`;
    const x = dividerX(this.share, this.scroll.scrollLeft, width, this.canvas.offsetWidth);
    this.newer.style.clipPath = `inset(0 0 0 ${x.toFixed(1)}px)`;
  }

  private dragDivider(signal: AbortSignal): void {
    let pointer: number | null = null;
    const move = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return;
      const rect = this.scroll.getBoundingClientRect();
      this.setShare((event.clientX - rect.left) / rect.width);
    };
    this.divider.addEventListener('pointerdown', (event) => {
      pointer = event.pointerId;
      this.divider.setPointerCapture(event.pointerId);
      move(event);
      event.preventDefault();
    }, { signal });
    this.divider.addEventListener('pointermove', move, { signal });
    const end = (event: PointerEvent) => { if (event.pointerId === pointer) pointer = null; };
    this.divider.addEventListener('pointerup', end, { signal });
    this.divider.addEventListener('pointercancel', end, { signal });
  }

  dispose(): void {
    this.abort.abort();
    this.resize.disconnect();
  }
}

function part<T extends Element = HTMLElement>(selector: string): T {
  return dialog!.querySelector(selector) as T;
}

function create(): HTMLDialogElement {
  const node = document.createElement('dialog');
  node.className = 'then-now';
  node.id = 'then-now';
  node.setAttribute('aria-labelledby', 'then-now-title');
  node.innerHTML = MARKUP;
  document.body.append(node);
  dialog = node;
  node.querySelector('.then-now-close')!.addEventListener('click', () => node.close());
  node.addEventListener('close', () => {
    view?.dispose();
    view = null;
    // Opened with its own history entry: leave it again (the back button already did).
    if ((history.state as { thenNow?: boolean } | null)?.thenNow) history.back();
  });
  window.addEventListener('popstate', () => { if (node.open) node.close(); });
  return node;
}

function setStatus(text: string): void {
  const status = part('.then-now-status');
  status.textContent = text;
  status.hidden = !text;
}

/** Opens the comparison for a place (default: the Baldeneysee). */
export async function openThenNow(placeId = 'baldeneysee'): Promise<void> {
  const node = dialog ?? create();
  view?.dispose();
  view = null;
  setStatus('Luftbilder laden …');
  part('#then-now-credit').textContent = '';
  part<SVGPathElement>('.then-now-line').setAttribute('d', '');
  part<SVGPathElement>('.then-now-casing').setAttribute('d', '');
  if (!node.open) {
    node.showModal();
    history.pushState({ ...(history.state as object | null), thenNow: true }, '');
  }
  try {
    const data = await loadIndex();
    const place = data.places.find((entry) => entry.id === placeId);
    const images = place?.images.filter(usableImage) ?? [];
    if (!place || images.length < 2) throw new Error('Für diesen Ort fehlen geprüfte Luftbilder.');
    const [older, newer] = [images[0], images[images.length - 1]];
    part('#then-now-title').textContent = `${place.name} · ${older.year} und ${newer.year}`;
    part('#then-now-hint').textContent = `Links ${older.year}, rechts ${newer.year}${place.tour ? ' · rosa: die Beispieltour' : ''}`;
    part('#then-now-old-year').textContent = String(older.year);
    part('#then-now-new-year').textContent = String(newer.year);
    part('#then-now-slider-old').textContent = String(older.year);
    part('#then-now-slider-new').textContent = String(newer.year);
    part('#then-now-share').setAttribute('aria-label', `Trennlinie zwischen ${older.year} und ${newer.year}`);
    const credits = [creditHtml(older), creditHtml(newer)];
    if (place.tourCredit) credits.push(escape(place.tourCredit));
    credits.push('<a href="/lizenz.html#damals-heute" target="_blank" rel="noreferrer">Quellen</a>');
    part('#then-now-credit').innerHTML = credits.join('<br />');
    const svg = part<SVGSVGElement>('.then-now-track');
    svg.setAttribute('viewBox', `0 0 ${place.size[0]} ${place.size[1]}`);
    let points: { lat: number; lon: number; breakBefore?: boolean }[] = [];
    if (place.tour) {
      try {
        const response = await fetch(place.tour);
        if (response.ok) points = parseGpx(await response.text()).points;
      } catch {
        // Without the tour the images still compare.
      }
    }
    const d = trackPath(points, place);
    part<SVGPathElement>('.then-now-line').setAttribute('d', d);
    part<SVGPathElement>('.then-now-casing').setAttribute('d', d);
    const old = part<HTMLImageElement>('.then-now-old');
    const fresh = part<HTMLImageElement>('.then-now-new');
    old.alt = `Luftbild ${older.year}`;
    fresh.alt = `Luftbild ${newer.year}`;
    old.src = older.file;
    fresh.src = newer.file;
    if (!node.open) return;
    view = new Viewer(node, place, trackCentre(points, place));
    await Promise.all([old.decode(), fresh.decode()]);
    setStatus('');
  } catch (error) {
    console.warn('Damals und heute', error);
    setStatus(navigator.onLine === false
      ? 'Ohne Verbindung: Die Luftbilder kommen erst, wenn du online bist (danach bleiben sie gespeichert).'
      : 'Die Luftbilder ließen sich gerade nicht laden.');
  }
}
