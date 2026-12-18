/**
 * The photo panel of the tour flight: choose photos; each finds its place on the tour
 * from its time and place where it can (photoPlace), says how sure that is, and can be set by hand
 * (slider, then "Hierher"). Remove them, pick the transition to compare. The panel leaves the slider
 * and the landscape free, so a place can be found while it is open.
 */
import './photoPanel.css';
import type { PhotoClues, PhotoPlace } from '../flight/photoPlace';
import { MAX_PHOTOS } from '../flight/photoTimeline';
import { choosePhotos, type PhotoCandidate } from './photoChoice';
import { assignFlightPhoto, drawThumb, photoCaptureLocation, PhotoError, readPhoto, type FlightPhoto, type PhotoTransition, type ReadPhoto } from './photos';

export interface PhotoPanelHost {
  photos(): readonly FlightPhoto[];
  setPhotos(photos: FlightPhoto[]): void;
  transition(): PhotoTransition;
  setTransition(transition: PhotoTransition): void;
  /** Metres into the tour where the flight is now; null before it started. */
  position(): number | null;
  /** Length of the tour (m). */
  length(): number;
  /** Where a photo belongs on the tour, from its time and place (`along` in the metres of `length`). */
  place(clues: PhotoClues): PhotoPlace;
  /** When the tour passed `along` metres (ms, UTC); null for a tour without times. */
  timeAt(along: number): number | null;
  /** True for a recorded tour with times. */
  hasTimes(): boolean;
  /** Close the panel and watch the flight with the photos from the start. */
  watch(): void;
  close(): void;
}

const km = (metres: number) => (metres / 1_000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const clock = (time: number) => new Date(time).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const dayAndClock = (time: number) => new Date(time).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
const coordinate = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 4 });

/** The words before the reason, per certainty. */
const CERTAINTY_LABEL = { sicher: 'sicher', unsicher: 'bitte prüfen', keine: 'nicht zugeordnet', hand: 'von Hand gesetzt' } as const;

/** One sentence on what the automatic placing did with the photos just added. */
export function placingSummary(places: readonly Pick<PhotoPlace, 'certainty'>[]): string {
  const count = (certainty: PhotoPlace['certainty']) => places.filter((place) => place.certainty === certainty).length;
  const sure = count('sicher');
  const unsure = count('unsicher');
  const none = count('keine');
  if (!places.length) return '';
  if (none === places.length) {
    return 'Bitte mit „Hierher“ an die passende Stelle setzen.';
  }
  const parts = [sure ? `${sure} sicher` : '', unsure ? `${unsure} bitte prüfen` : '', none ? `${none} nicht zugeordnet` : ''].filter(Boolean);
  return `Automatische Zuordnung: ${parts.join(', ')}.`;
}

const MARKUP = `
  <div class="fp-top">
    <h2>Fotos im Tourflug <span class="fp-count" hidden></span></h2>
    <button type="button" class="fp-x" aria-label="Fotos schließen" title="Schließen">✕</button>
  </div>
  <div class="fp-content">
    <p class="fp-error" role="alert" hidden></p>
    <p class="fp-small fp-busy" role="status" hidden></p>
    <p class="fp-result" role="status" hidden></p>
    <p class="fp-file-help" hidden><strong>Aufnahmezeit oder GPS-Ort fehlt.</strong> Manche Foto-Apps geben eine Kopie ohne diese Daten weiter. Packe die Original-JPGs in eine ZIP-Datei und öffne sie über „Dateien / ZIP“. So kommen die Daten mit, die in den Originalen gespeichert sind.</p>
    <ol class="fp-list"></ol>
    <p class="fp-small fp-auto"></p>
    <p class="fp-small fp-how" hidden>„Hierher“ setzt den Zeitpunkt im Flug am Schieber. Ein Schlussfoto mit GPS wird nach dem Ziel am Aufnahmeort gezeigt. <span class="fp-now"></span></p>
    <fieldset class="fp-transition" hidden>
      <legend>Fotoübergang</legend>
      <label><input type="radio" name="fp-transition" value="fly" /> Ins Bild fliegen</label>
      <label><input type="radio" name="fp-transition" value="fade" /> Überblenden</label>
    </fieldset>
  </div>
  <div class="fp-actions">
    <label class="fp-pick">JPG<input type="file" class="fp-input" accept=".jpg,.jpeg,image/jpeg" aria-label="JPG-Fotos auswählen" multiple /></label>
    <label class="fp-pick">Dateien / ZIP<input type="file" class="fp-file-input" multiple aria-label="JPG oder ZIP aus Dateien auswählen" /></label>
    <button type="button" class="fp-watch fp-primary" hidden>▶ Mit Fotos ansehen</button>
  </div>
  <dialog class="fp-preview" aria-labelledby="fp-preview-title">
    <header class="fp-top">
      <h2 id="fp-preview-title"></h2>
      <button type="button" class="fp-x" aria-label="Großes Foto schließen">✕</button>
    </header>
    <canvas role="img"></canvas>
  </dialog>
`;

export class PhotoPanel {
  private readonly root = document.createElement('section');
  private readonly $ = <T extends HTMLElement>(selector: string) => this.root.querySelector(selector) as T;
  private readonly inputs: NodeListOf<HTMLInputElement>;
  private readonly preview: HTMLDialogElement;
  private readonly lifetime = new AbortController();
  private importing = false;
  private shownAt = '';
  private closed = false;

  constructor(parent: HTMLElement, private readonly host: PhotoPanelHost) {
    this.root.className = 'flight-photos';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'false');
    this.root.setAttribute('aria-label', 'Fotos im Tourflug');
    this.root.innerHTML = MARKUP;
    this.$('.fp-auto').textContent = `Bis zu ${MAX_PHOTOS} Fotos. ${host.hasTimes()
      ? 'BergFuchs ordnet sie nach Aufnahmezeit und GPS-Ort ein.'
      : 'Diese Tour hat keine Zeitdaten. Für die automatische Zuordnung brauchen Fotos einen GPS-Ort.'}`;
    parent.append(this.root);
    this.$('.fp-x').addEventListener('click', () => host.close());
    this.preview = this.$('.fp-preview');
    this.$('.fp-preview button').addEventListener('click', () => this.preview.close());
    this.preview.addEventListener('close', () => { this.$<HTMLCanvasElement>('.fp-preview canvas').width = 0; });
    this.$('.fp-watch').addEventListener('click', () => host.watch());
    // The second input offers the document picker for both JPEG and ZIP files.
    // The same JPEG signature check applies to photos from either picker or an archive.
    this.inputs = this.root.querySelectorAll('.fp-pick input');
    for (const input of this.inputs) {
      input.addEventListener('change', () => {
        const files = [...(input.files ?? [])];
        input.value = '';
        void this.add(files);
      });
    }
    for (const radio of this.root.querySelectorAll<HTMLInputElement>('input[name="fp-transition"]')) {
      radio.checked = radio.value === host.transition();
      radio.addEventListener('change', () => {
        if (radio.checked) host.setTransition(radio.value as PhotoTransition);
      });
    }
    this.root.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || this.preview.open) return;
      event.preventDefault();
      host.close();
    });
    this.render();
    this.$<HTMLInputElement>('.fp-input').focus();
  }

  private showError(text: string): void {
    const box = this.$<HTMLElement>('.fp-error');
    box.textContent = text;
    box.hidden = !text;
  }

  /** Reads the chosen files one after another (large photos need a lot of memory while decoding). */
  private async add(files: File[]): Promise<void> {
    if (this.importing || !files.length) return;
    const room = MAX_PHOTOS - this.host.photos().length;
    if (room <= 0) {
      this.showError(`Es sind schon ${MAX_PHOTOS} Fotos dabei. Erst eines entfernen.`);
      return;
    }
    const errors: string[] = [];
    const busy = this.$<HTMLElement>('.fp-busy');
    const result = this.$<HTMLElement>('.fp-result');
    this.importing = true;
    this.inputs.forEach((input) => { input.disabled = true; });
    this.showError('');
    result.hidden = true;
    const candidates: PhotoCandidate[] = [];
    for (const [i, file] of files.entries()) {
      busy.textContent = `Datei ${i + 1} von ${files.length} wird geprüft …`;
      busy.hidden = false;
      if (!/\.zip$/i.test(file.name)) candidates.push({ name: file.name, read: () => file });
      else {
        try {
          const { openPhotoArchive } = await import('./photoArchive');
          const archive = await openPhotoArchive(file);
          if (archive.oversized) errors.push('JPG-Dateien im ZIP dürfen höchstens 24 MB pro Foto groß sein.');
          candidates.push(...archive.entries.map((entry) => ({ name: entry.name, read: () => archive.read(entry) })));
        } catch (error) {
          errors.push(error instanceof PhotoError ? error.message : `„${file.name}“ ließ sich nicht als ZIP-Datei öffnen.`);
        }
      }
      if (this.closed) return;
    }
    let chosen = candidates;
    if (candidates.length > room) {
      busy.hidden = true;
      chosen = await choosePhotos(candidates, room, this.host.length(), (clues) => this.host.place(clues), this.lifetime.signal);
      if (this.closed) return;
    }
    const read: ReadPhoto[] = [];
    for (const [i, entry] of chosen.entries()) {
      busy.textContent = `Foto ${i + 1} von ${chosen.length} wird gelesen …`;
      busy.hidden = false;
      try {
        read.push(await readPhoto(entry.read()));
      } catch (error) {
        errors.push(error instanceof PhotoError ? error.message : `„${entry.name}“ ließ sich nicht lesen.`);
      }
      if (this.closed) return;
    }
    this.importing = false;
    this.inputs.forEach((input) => { input.disabled = false; });
    busy.hidden = true;
    this.showError(errors.join(' '));
    if (!read.length) return;
    // Each photo where its time and place put it; the others spread over the tour, for "Hierher".
    const length = this.host.length();
    const places = read.map(({ clues }) => this.host.place(clues));
    const loose = places.filter((place) => place.along === null).length;
    let spread = 0;
    const added: FlightPhoto[] = read.map(({ canvas, clues }, j) => ({
      canvas,
      along: places[j].along ?? (length * (spread += 1)) / (loose + 1),
      takenAt: clues.time?.time,
      captureLocation: clues.position ?? undefined,
      afterTour: places[j].afterTour,
      clues,
      place: { certainty: places[j].certainty, reason: places[j].reason },
    }));
    // In the order of the tour, so "Foto 1" comes first in the flight.
    this.host.setPhotos([...this.host.photos(), ...added]);
    result.textContent = placingSummary(places);
    result.hidden = false;
    this.render();
    this.$<HTMLButtonElement>('.fp-thumb-open')?.focus({ preventScroll: true });
    this.$('.fp-content').scrollTop = 0;
  }

  private openPreview(photo: FlightPhoto, title: string): void {
    const canvas = this.$<HTMLCanvasElement>('.fp-preview canvas');
    canvas.width = photo.canvas.width;
    canvas.height = photo.canvas.height;
    canvas.getContext('2d')?.drawImage(photo.canvas, 0, 0);
    canvas.setAttribute('aria-label', title);
    this.$('#fp-preview-title').textContent = title;
    this.preview.showModal();
  }

  /** Builds the list again (after adding, removing, or setting a photo to its place). */
  render(): void {
    const list = this.$<HTMLOListElement>('.fp-list');
    const photos = this.host.photos();
    const count = this.$('.fp-count');
    count.textContent = `${photos.length} / ${MAX_PHOTOS}`;
    count.hidden = !photos.length;
    list.replaceChildren(
      ...photos.map((photo, i) => {
        const item = document.createElement('li');
        const thumb = document.createElement('canvas');
        thumb.className = 'fp-thumb';
        thumb.setAttribute('aria-hidden', 'true');
        drawThumb(thumb, photo.canvas, 72, Boolean(photo.title));
        const preview = document.createElement('button');
        preview.type = 'button';
        preview.className = 'fp-thumb-open';
        const title = photo.title ?? `Foto ${i + 1}`;
        preview.setAttribute('aria-label', `${title} groß ansehen`);
        preview.append(thumb);
        const where = document.createElement('span');
        where.className = 'fp-where';
        const place = document.createElement('small');
        const location = photoCaptureLocation(photo);
        place.textContent = photo.afterTour ? (location ? 'Nach der Tour · Schlussfoto am GPS-Ort' : 'Nach der Tour · Schlussfoto am Ziel')
          : photo.along <= 1e-6 ? 'Am Start' : this.host.length() - photo.along <= 1e-6 ? 'Am Ziel' : `Unterwegs · ${km(photo.along)} km`;
        where.append(title, place);
        preview.addEventListener('click', () => this.openPreview(photo, `${title} · ${place.textContent}`));
        const certainty = photo.place?.certainty;
        const how = document.createElement('small');
        how.className = 'fp-certainty';
        if (certainty) {
          how.dataset.certainty = certainty;
          how.textContent = certainty === 'hand' ? CERTAINTY_LABEL.hand : `${CERTAINTY_LABEL[certainty]}: ${photo.place!.reason}`;
          item.classList.toggle('fp-check', certainty === 'unsicher' || certainty === 'keine');
        }
        const here = document.createElement('button');
        here.type = 'button';
        here.className = 'fp-here';
        here.textContent = 'Hierher';
        const assign = (position: number, closing = false) => {
          const photos = this.host.photos();
          this.host.setPhotos(photos.map((p, k) => k === i ? assignFlightPhoto(p, position, this.host.length(), closing) : p));
          this.$('.fp-result').hidden = true;
          this.render();
          const index = this.host.photos().findIndex((p) => p.canvas === photo.canvas);
          this.root.querySelectorAll<HTMLButtonElement>('.fp-thumb-open')[index]?.focus();
        };
        here.addEventListener('click', () => {
          const position = this.host.position();
          if (position === null) return;
          assign(position);
        });
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'fp-remove';
        remove.textContent = '✕';
        remove.setAttribute('aria-label', `Foto ${i + 1} entfernen`);
        remove.title = 'Entfernen';
        remove.addEventListener('click', () => {
          this.host.setPhotos(this.host.photos().filter((_, k) => k !== i));
          this.$('.fp-result').hidden = true;
          this.render();
          const buttons = this.root.querySelectorAll<HTMLButtonElement>('.fp-thumb-open');
          (buttons[Math.min(i, buttons.length - 1)] ?? this.inputs[0]).focus();
        });
        const actions = document.createElement('div');
        actions.className = 'fp-photo-actions';
        actions.append(here);
        item.append(preview, where, remove);
        if (photo.clues || photo.takenAt !== undefined || (location && !photo.title)) {
          const metadata = document.createElement('small');
          metadata.className = 'fp-metadata';
          const date = document.createElement('span');
          const timeSource = photo.clues?.time?.source;
          date.textContent = photo.takenAt !== undefined
            ? `${timeSource === 'filename' ? 'Geschätzte Zeit aus Dateiname' : 'Aufnahmezeit'}: ${dayAndClock(photo.takenAt)} Uhr${timeSource === 'zone' ? ' (Zeitzone geschätzt)' : ''}`
            : 'Aufnahmezeit fehlt';
          const gps = document.createElement('span');
          gps.textContent = location ? `GPS-Ort: ${coordinate.format(location.lat)}° / ${coordinate.format(location.lon)}°` : 'GPS-Ort fehlt';
          metadata.append(date, gps);
          item.append(metadata);
        }
        if (certainty) item.append(how);
        if (!photo.afterTour && location) {
          const end = document.createElement('button');
          end.type = 'button';
          end.className = 'fp-after';
          end.textContent = 'Als Schlussfoto';
          end.setAttribute('aria-label', `Foto ${i + 1} als Schlussfoto`);
          end.addEventListener('click', () => assign(this.host.length(), true));
          actions.append(end);
        }
        item.append(actions);
        return item;
      }),
    );
    this.$<HTMLElement>('.fp-how').hidden = !photos.length;
    this.$<HTMLElement>('.fp-transition').hidden = !photos.length;
    this.$<HTMLElement>('.fp-file-help').hidden = !photos.some(({ clues }) => clues && (!clues.position || !clues.time || clues.time.source === 'filename'));
    this.$<HTMLButtonElement>('.fp-watch').hidden = !photos.length;
    this.$<HTMLButtonElement>('.fp-watch').disabled = !photos.length;
    for (const picker of this.root.querySelectorAll('.fp-pick')) {
      picker.classList.toggle('fp-full', photos.length >= MAX_PHOTOS);
    }
    this.shownAt = '';
    this.update();
  }

  /** The place of the flight now, for "Hierher" (called as the flight moves). */
  update(): void {
    const position = this.host.position();
    const passed = position === null ? null : this.host.timeAt(position);
    const text = position === null ? 'Der Flug hat noch nicht begonnen.' : `Stelle jetzt: ${km(position)} km${passed === null ? '' : ` · ${clock(passed)} Uhr`}.`;
    if (text === this.shownAt) return;
    this.shownAt = text;
    this.$('.fp-now').textContent = text;
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('.fp-here')) {
      button.disabled = position === null;
      button.title = position === null ? '' : `An die Stelle ${km(position)} km setzen`;
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.lifetime.abort();
    if (this.preview.open) this.preview.close();
    this.root.remove();
  }
}
