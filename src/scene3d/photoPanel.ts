/**
 * The photo panel of the tour flight: choose up to three photos, set each to its place on the tour
 * (slider, then "Hierher"), remove them, pick the transition to compare. The panel leaves the slider
 * and the landscape free, so a place can be found while it is open.
 */
import './photoPanel.css';
import { drawThumb, MAX_PHOTOS, PhotoError, readPhoto, type FlightPhoto, type PhotoTransition } from './photos';

export interface PhotoPanelHost {
  photos(): readonly FlightPhoto[];
  setPhotos(photos: FlightPhoto[]): void;
  transition(): PhotoTransition;
  setTransition(transition: PhotoTransition): void;
  /** Metres into the tour where the flight is now; null before it started. */
  position(): number | null;
  /** Length of the tour (m). */
  length(): number;
  /** Close the panel and watch the flight with the photos from the start. */
  watch(): void;
  close(): void;
}

const km = (metres: number) => (metres / 1_000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const MARKUP = `
  <div class="fp-top">
    <h2>Fotos im Tourflug</h2>
    <button type="button" class="fp-x" aria-label="Fotos schließen" title="Schließen">✕</button>
  </div>
  <p class="fp-small">Bis zu ${MAX_PHOTOS} Fotos. Sie bleiben auf diesem Gerät und nur, solange der Tourflug offen ist; die Originale bleiben unverändert.</p>
  <ol class="fp-list"></ol>
  <p class="fp-small fp-how" hidden>An die Stelle setzen: Schieber unten dorthin ziehen, an der das Foto entstand, dann beim Foto „Hierher“. <span class="fp-now"></span></p>
  <p class="fp-error" role="alert" hidden></p>
  <p class="fp-small fp-busy" role="status" hidden></p>
  <div class="fp-actions">
    <label class="fp-pick">📷 Fotos auswählen<input type="file" class="fp-input" accept="image/*" multiple /></label>
    <button type="button" class="fp-watch fp-primary" disabled>▶ Mit Fotos ansehen</button>
  </div>
  <fieldset class="fp-transition">
    <legend>Übergang zum Foto (zum Vergleichen)</legend>
    <label><input type="radio" name="fp-transition" value="fly" /> Ins Bild fliegen</label>
    <label><input type="radio" name="fp-transition" value="fade" /> Überblenden</label>
  </fieldset>
`;

export class PhotoPanel {
  private readonly root = document.createElement('section');
  private readonly $ = <T extends HTMLElement>(selector: string) => this.root.querySelector(selector) as T;
  private shownAt = '';
  private closed = false;

  constructor(parent: HTMLElement, private readonly host: PhotoPanelHost) {
    this.root.className = 'flight-photos';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'false');
    this.root.setAttribute('aria-label', 'Fotos im Tourflug');
    this.root.innerHTML = MARKUP;
    parent.append(this.root);
    this.$('.fp-x').addEventListener('click', () => host.close());
    this.$('.fp-watch').addEventListener('click', () => host.watch());
    const input = this.$<HTMLInputElement>('.fp-input');
    input.addEventListener('change', () => {
      const files = [...(input.files ?? [])];
      input.value = '';
      void this.add(files);
    });
    for (const radio of this.root.querySelectorAll<HTMLInputElement>('input[name="fp-transition"]')) {
      radio.checked = radio.value === host.transition();
      radio.addEventListener('change', () => {
        if (radio.checked) host.setTransition(radio.value as PhotoTransition);
      });
    }
    this.root.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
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
    const room = MAX_PHOTOS - this.host.photos().length;
    const errors: string[] = [];
    if (files.length > room) errors.push(room > 0 ? `Höchstens ${MAX_PHOTOS} Fotos: ${files.length - room} wurden nicht übernommen.` : `Es sind schon ${MAX_PHOTOS} Fotos dabei. Erst eines entfernen.`);
    const chosen = files.slice(0, Math.max(0, room));
    const busy = this.$<HTMLElement>('.fp-busy');
    const read: HTMLCanvasElement[] = [];
    for (const [i, file] of chosen.entries()) {
      busy.textContent = `Foto ${i + 1} von ${chosen.length} wird gelesen …`;
      busy.hidden = false;
      try {
        read.push(await readPhoto(file));
      } catch (error) {
        errors.push(error instanceof PhotoError ? error.message : `„${file.name}“ ließ sich nicht lesen.`);
      }
      if (this.closed) return;
    }
    busy.hidden = true;
    this.showError(errors.join(' '));
    if (!read.length) return;
    // New photos are spread over the tour; "Hierher" then sets each to its place.
    const length = this.host.length();
    const added = read.map((canvas, j) => ({ canvas, along: (length * (j + 1)) / (read.length + 1) }));
    this.host.setPhotos([...this.host.photos(), ...added]);
    this.render();
  }

  /** Builds the list again (after adding, removing, or setting a photo to its place). */
  render(): void {
    const list = this.$<HTMLOListElement>('.fp-list');
    const photos = this.host.photos();
    list.replaceChildren(
      ...photos.map((photo, i) => {
        const item = document.createElement('li');
        const thumb = document.createElement('canvas');
        thumb.className = 'fp-thumb';
        thumb.setAttribute('aria-hidden', 'true');
        drawThumb(thumb, photo.canvas, 48);
        const where = document.createElement('span');
        where.className = 'fp-where';
        const place = document.createElement('small');
        place.textContent = `bei ${km(photo.along)} km`;
        where.append(`Foto ${i + 1}`, place);
        const here = document.createElement('button');
        here.type = 'button';
        here.className = 'fp-here';
        here.textContent = 'Hierher';
        here.addEventListener('click', () => {
          const position = this.host.position();
          if (position === null) return;
          this.host.setPhotos(this.host.photos().map((p, k) => (k === i ? { ...p, along: position } : p)));
          this.render();
        });
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'fp-remove';
        remove.textContent = '✕';
        remove.setAttribute('aria-label', `Foto ${i + 1} entfernen`);
        remove.title = 'Entfernen';
        remove.addEventListener('click', () => {
          this.host.setPhotos(this.host.photos().filter((_, k) => k !== i));
          this.render();
        });
        item.append(thumb, where, here, remove);
        return item;
      }),
    );
    this.$<HTMLElement>('.fp-how').hidden = !photos.length;
    this.$<HTMLButtonElement>('.fp-watch').disabled = !photos.length;
    this.$<HTMLElement>('.fp-pick').classList.toggle('fp-full', photos.length >= MAX_PHOTOS);
    this.shownAt = '';
    this.update();
  }

  /** The place of the flight now, for "Hierher" (called as the flight moves). */
  update(): void {
    const position = this.host.position();
    const text = position === null ? 'Der Flug hat noch nicht begonnen.' : `Stelle jetzt: ${km(position)} km.`;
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
    this.root.remove();
  }
}
