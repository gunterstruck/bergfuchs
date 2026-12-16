import type { VideoChoices } from '../memories/store';
/**
 * "Als Video": the tour flight as an MP4 file made on the device, picture by picture (path A of the
 * video lab). The user chooses a memory film or the whole flight, music, the tour name
 * in the picture and a privacy zone around start and finish, watches the video, and only then can
 * save or share it. No GPS, date or device metadata is written into the file.
 */
import './flightVideo.css';
import { canShareFiles, downloadFile } from '../app/shareFile';
import { ScreenWake } from '../app/screenWake';
import { FILM_MUSIC_URL } from '../film/audio';
import { findTourDate, WEATHER_CREDIT, type TourAtmosphere, type TourDateInfo } from '../flight/atmosphere';
import { FILM, filmFacts, type MemoryFilmDuration } from '../flight/director';
import { flightDuration, type FlightView } from '../flight/flightPath';
import { afterTourSeconds } from '../flight/photoEpilogue';
import { MAX_PHOTOS, PHOTO_MOMENT } from '../flight/photoTimeline';
import { PRIVATE_RADIUS, privateRange, type LineRange } from '../flight/privateZone';
import { AVC_CODECS } from '../video/capabilities';
import { Cancelled, chooseVideoConfig, makeMp4, renderMusic, VIDEO_SETTINGS, WIDE_VIDEO_SETTINGS } from '../video/encode';
import { clipCredits, FlightClip, FLIGHT_END_CARD_SECONDS, loadFilmLogo, MUSIC_CREDIT_VIDEO, photosInRange, type ClipFilm, type ClipPhotos } from './flightClip';
import { LANDMARK_CREDIT } from './flightLandmarks';
import { FLIGHT_LIGHT_LABELS, type FlightLightMode } from './landscape';
import type { FlightTour, FlightWorld } from './flightWorld';
import { photoCaptureLocation } from './photos';

/** The same name for every video of a kind: no place, no date, no tour name. */
export const VIDEO_FILE_NAME = 'bergfuchs-tourflug.mp4';
export const FILM_FILE_NAME = 'bergfuchs-film.mp4';

/** The two kinds of video: the memory film or the whole flight. */
export type VideoKind = 'Erinnerungsfilm' | 'Tourflug';

export interface VideoAerial {
  completeCoverage: boolean;
  orthophoto: boolean;
  mesh: boolean;
  buildings: boolean;
  ready?: Promise<void>;
  prepare(along: number): Promise<void>;
}

interface VideoAtmosphere {
  lightMode: FlightLightMode;
  current(): TourAtmosphere | undefined;
  pending(): Promise<void> | null;
  open(): void;
}

/** Whether this device can make the video: WebCodecs with an H.264 encoder at the video's size. */
export async function canMakeVideo(): Promise<boolean> {
  try {
    return Boolean(await chooseVideoConfig(VIDEO_SETTINGS, AVC_CODECS.map((c) => c.codec)));
  } catch {
    return false;
  }
}

const kmText = (metres: number) => (metres / 1_000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const secondsText = (value: number) => `${Math.round(value)} s`;

/** The title at the start of the video (and on the card at the end of a film): with the tour's name, or without it. */
export function videoTitle(name: string, metres: number, withName: boolean, kind: VideoKind = 'Tourflug', date?: string | null): { title: string; subtitle: string } {
  const km = `${kmText(metres)} km`;
  const detail = [date, km].filter(Boolean).join(' · ');
  return withName ? { title: name, subtitle: `${kind} · ${detail}` } : { title: kind, subtitle: `BergFuchs · ${detail}` };
}

const MARKUP = `
  <div class="fv-card">
    <h2 tabindex="-1" autofocus>Tourflug als Video</h2>
    <div class="fv-setup">
      <div class="fv-settings">
        <p>Ein Video mit Titel am Anfang und den Quellen am Ende. Es entsteht nur auf diesem Gerät; BergFuchs lädt nichts hoch.</p>
        <fieldset class="fv-kind">
          <legend>Welches Video?</legend>
          <label class="fv-check"><input type="radio" name="fv-kind" value="Erinnerungsfilm" data-seconds="30" /> <span>Erinnerungsfilm, 30 s<small>Kompakter Schnitt mit Höhepunkt und Schlusskarte.</small></span></label>
          <label class="fv-check"><input type="radio" name="fv-kind" value="Erinnerungsfilm" data-seconds="${FILM.seconds}" checked /> <span>Erinnerungsfilm, ${FILM.seconds} s<small>Mehr Zeit für die Kamerafahrt und die Fotos.</small></span></label>
          <label class="fv-check"><input type="radio" name="fv-kind" value="Tourflug" /> <span>Ganzer Tourflug, etwa <b class="fv-seconds"></b><small>Die ganze Tour mit allen Fotos und Schlusskarte.</small></span></label>
        </fieldset>
        <fieldset class="fv-kind fv-view">
          <legend>Blick</legend>
          <label class="fv-check"><input type="radio" name="fv-view" value="above" checked /> <span>Von schräg oben<small>Die Kamera schaut von oben auf die Tour und die Landschaft darum.</small></span></label>
          <label class="fv-check"><input type="radio" name="fv-view" value="drone" /> <span>Wie eine Drohne<small>Tief hinter der Strecke, der Horizont etwa in der Bildmitte – fast, als führe man mit.</small></span></label>
        </fieldset>
        <fieldset class="fv-kind fv-format">
          <legend>Format</legend>
          <label class="fv-check"><input type="radio" name="fv-format" value="portrait" checked /> <span>Hochformat, 720 × 1280<small>Für das Handy, Status und Stories.</small></span></label>
          <label class="fv-check"><input type="radio" name="fv-format" value="landscape" /> <span>Querformat, 1280 × 720<small>Für Fernseher, Rechner und Videoportale.</small></span></label>
        </fieldset>
        <label class="fv-check"><input type="checkbox" class="fv-music" checked /> <span>Mit Musik<small>„Tropical Island House 2024“ von Sascha Ende, CC BY 4.0</small></span></label>
        <label class="fv-check"><input type="checkbox" class="fv-name" checked /> <span>Tourname im Bild<small class="fv-name-text"></small></span></label>
        <label class="fv-check fv-photos-row" hidden><input type="checkbox" class="fv-photos" checked /> <span>Mit deinen Fotos<small class="fv-photos-text"></small></span></label>
        <label class="fv-check fv-date-row" hidden><input type="checkbox" class="fv-date" checked /> <span>Datum im Film<small class="fv-date-text"></small></span></label>
        <label class="fv-check fv-time-row" hidden><input type="checkbox" class="fv-time" checked /> <span>Uhrzeit im Film<small>Die Uhrzeit folgt der Tour, auch bei den Fotos.</small></span></label>
        <label class="fv-check fv-weather-row" hidden><input type="checkbox" class="fv-weather" checked /> <span>Wetter im Film<small>Ein kleines Wettersymbol und die Temperatur erscheinen im Bild.</small></span></label>
        <button type="button" class="fv-load-weather" hidden>Wetter &amp; Tourzeit</button>
        <label class="fv-check fv-landmark-row"><input type="checkbox" class="fv-landmarks" checked />
          <span>Sehenswürdigkeiten im Film<small role="status"></small></span>
        </label>
        <button type="button" class="fv-retry-landmarks" hidden>Sehenswürdigkeiten erneut laden</button>
        <label class="fv-check"><input type="checkbox" class="fv-private" /> <span>Start und Ziel verbergen<small class="fv-private-text">Die Linie beginnt und endet erst ${PRIVATE_RADIUS} m davon entfernt, ohne Markierung. Start und Ziel sind oft die eigene Haustür.</small></span></label>
        <p class="fv-light-text fv-small" hidden></p>
        <p class="fv-aerial fv-small" hidden></p>
        <p class="fv-small">Das Erzeugen dauert etwa so lange wie das Video, auf manchen Geräten länger. Bitte BergFuchs so lange geöffnet und den Bildschirm an lassen.</p>
      </div>
      <p class="fv-error" role="alert" hidden></p>
      <p class="fv-photo-summary" role="status" hidden></p>
      <div class="fv-actions">
        <button type="button" class="fv-make fv-primary">Video erzeugen</button>
        <button type="button" class="fv-close">Schließen</button>
      </div>
    </div>
    <div class="fv-progress" hidden>
      <progress max="1" value="0"></progress>
      <p class="fv-progress-text" role="status"></p>
      <div class="fv-actions"><button type="button" class="fv-cancel">Abbrechen</button></div>
    </div>
    <div class="fv-result" hidden>
      <video controls playsinline preload="auto" tabindex="0" aria-label="Vorschau des Videos"></video>
      <p class="fv-check-first"></p>
      <p class="fv-memory-status" role="status" hidden></p>
      <div class="fv-actions">
        <button type="button" class="fv-save fv-primary" disabled>Speichern</button>
        <button type="button" class="fv-share" disabled>Teilen</button>
        <button type="button" class="fv-memory-save" hidden disabled>Zu Erinnerungen</button>
        <button type="button" class="fv-again">Neu einstellen</button>
        <button type="button" class="fv-close">Schließen</button>
      </div>
      <details class="fv-result-details">
        <summary>Filmdetails</summary>
        <p class="fv-small fv-result-text"></p>
      </details>
    </div>
  </div>
`;

export class FlightVideo {
  private readonly root = document.createElement('dialog');
  private readonly $ = <T extends HTMLElement>(selector: string) => this.root.querySelector(selector) as T;
  private readonly range: LineRange | null;
  private readonly wake = new ScreenWake(() => undefined);
  private readonly onVisibility = () => {
    if (!document.hidden) void this.wake.resume();
  };
  private busy = false;
  private job: AbortController | null = null;
  private closed = false;
  private url = '';
  private file: File | null = null;
  private previewStarted: AbortController | null = null;

  /** `example`: the example tour (start and finish shown by default). */
  constructor(
    parent: HTMLElement,
    private readonly world: FlightWorld,
    private readonly tour: FlightTour,
    example: boolean,
    private readonly photos: ClipPhotos,
    private readonly onClose: () => void,
    choices?: VideoChoices,
    private readonly onChoices?: (choices: VideoChoices) => void,
    private readonly onSaveMemory?: (file: File) => Promise<void>,
    private readonly aerial?: VideoAerial,
    private readonly atmosphere?: VideoAtmosphere,
    private readonly horizon?: { along: number; heading?: number },
    private readonly onVideoCreated?: (film: { file: File; durationSeconds: number; poster: Blob | null; wide: boolean }) => void,
  ) {
    this.root.className = 'flight-video';
    this.root.setAttribute('aria-label', 'Tourflug als Video');
    this.root.innerHTML = MARKUP;
    parent.append(this.root);
    this.range = privateRange(world.line);
    this.$('.fv-name-text').textContent = `„${tour.name}“`;
    const mood = atmosphere?.lightMode ?? 'tour';
    const lightText = this.$('.fv-light-text');
    lightText.hidden = mood === 'tour';
    if (mood !== 'tour') lightText.textContent = `Lichtstimmung · ${FLIGHT_LIGHT_LABELS[mood]}`;
    const privacy = this.$<HTMLInputElement>('.fv-private');
    if (this.range) privacy.checked = !example;
    else {
      privacy.checked = false;
      privacy.disabled = true;
      this.$('.fv-private-text').textContent = `Geht bei dieser Tour nicht: Es bliebe kaum etwas außerhalb von ${PRIVATE_RADIUS} m um Start und Ziel. Start und Ziel sind im Video zu sehen.`;
    }
    const count = photos.photos.length;
    this.$<HTMLElement>('.fv-photos-row').hidden = count === 0;
    const current = atmosphere?.current();
    this.updateAtmosphere();
    if (atmosphere) this.$('.fv-load-weather').addEventListener('click', () => atmosphere.open());
    if (current?.hasTime && !current.recorded) {
      this.$('.fv-time-row small').textContent = current.moments.length
        ? 'Zeigt die Ortszeiten der Vorschau an Start, Mitte und Ziel.'
        : 'Zeigt die gewählte Uhrzeit der Sonnenvorschau.';
    }
    this.$<HTMLInputElement>('.fv-photos').addEventListener('change', () => this.updateLength());
    privacy.addEventListener('change', () => this.updateLength());
    for (const radio of this.root.querySelectorAll<HTMLInputElement>('input[name="fv-kind"]')) radio.addEventListener('change', () => this.updateLength());
    if (choices) {
      const kind = [...this.root.querySelectorAll<HTMLInputElement>('input[name="fv-kind"]')].find((input) =>
        input.value === choices.kind && (!input.dataset.seconds || Number(input.dataset.seconds) === (choices.seconds ?? FILM.seconds)));
      if (kind) kind.checked = true;
      this.$<HTMLInputElement>('.fv-music').checked = choices.music;
      this.$<HTMLInputElement>('.fv-name').checked = choices.name;
      this.$<HTMLInputElement>('.fv-photos').checked = choices.photos;
      this.$<HTMLInputElement>('.fv-weather').checked = choices.weather ?? true;
      this.$<HTMLInputElement>('.fv-time').checked = choices.time ?? true;
      this.$<HTMLInputElement>('.fv-date').checked = choices.date ?? true;
      this.$<HTMLInputElement>('.fv-landmarks').checked = choices.landmarks ?? true;
      this.$<HTMLInputElement>(`input[name="fv-view"][value="${choices.view === 'drone' ? 'drone' : 'above'}"]`).checked = true;
      this.$<HTMLInputElement>(`input[name="fv-format"][value="${choices.format === 'landscape' ? 'landscape' : 'portrait'}"]`).checked = true;
      if (!privacy.disabled) privacy.checked = choices.privacy;
    }
    this.updateLandmarks();
    this.$('.fv-retry-landmarks').addEventListener('click', () => {
      this.$('.fv-landmarks').focus({ preventScroll: true });
      this.world.landmarks.load();
    });
    this.root.addEventListener('change', () => this.onChoices?.(this.choices()));
    const memorySave = this.$<HTMLButtonElement>('.fv-memory-save');
    memorySave.hidden = !this.onSaveMemory;
    memorySave.addEventListener('click', () => void this.saveToMemories());
    this.updateLength();
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('.fv-close')) button.addEventListener('click', () => this.onClose());
    this.$('.fv-make').addEventListener('click', () => void this.make());
    this.$('.fv-cancel').addEventListener('click', () => {
      this.job?.abort();
    });
    this.$('.fv-again').addEventListener('click', () => this.showSetup());
    this.$('.fv-save').addEventListener('click', () => {
      if (this.file) downloadFile(this.file);
    });
    this.$('.fv-share').addEventListener('click', () => void this.share());
    document.addEventListener('visibilitychange', this.onVisibility);
    // Escape: stops a video in the making, else closes the card.
    this.root.addEventListener('cancel', (event) => {
      event.preventDefault();
      if (this.busy) this.job?.abort();
      else this.onClose();
    });
    this.root.showModal();
    this.$('h2').focus({ preventScroll: true });
  }

  private choices(): VideoChoices {
    return {
      kind: this.kind,
      seconds: this.kind === 'Erinnerungsfilm' ? this.memorySeconds : undefined,
      music: this.$<HTMLInputElement>('.fv-music').checked,
      name: this.$<HTMLInputElement>('.fv-name').checked,
      photos: this.$<HTMLInputElement>('.fv-photos').checked,
      privacy: this.shownRange !== null,
      weather: this.$<HTMLInputElement>('.fv-weather').checked,
      time: this.$<HTMLInputElement>('.fv-time').checked,
      date: this.$<HTMLInputElement>('.fv-date').checked,
      landmarks: this.$<HTMLInputElement>('.fv-landmarks').checked,
      view: this.view,
      format: this.wide ? 'landscape' : 'portrait',
    };
  }

  private get view(): FlightView {
    return this.root.querySelector<HTMLInputElement>('input[name="fv-view"]:checked')?.value === 'drone' ? 'drone' : 'above';
  }

  /** Landscape (1280 × 720) instead of portrait. */
  private get wide(): boolean {
    return this.root.querySelector<HTMLInputElement>('input[name="fv-format"]:checked')?.value === 'landscape';
  }

  private async saveToMemories(): Promise<void> {
    if (!this.file || !this.onSaveMemory) return;
    const button = this.$<HTMLButtonElement>('.fv-memory-save');
    const status = this.$('.fv-memory-status');
    status.hidden = false;
    button.disabled = true;
    status.textContent = 'Film wird gespeichert …';
    try {
      await this.onSaveMemory(this.file);
      status.textContent = 'Film unter „Meine Erinnerungen“ gespeichert.';
    } catch {
      status.textContent = 'Der Film konnte nicht lokal gespeichert werden. Du kannst ihn als Datei speichern.';
      button.disabled = false;
    }
  }

  private get kind(): VideoKind {
    return this.root.querySelector<HTMLInputElement>('input[name="fv-kind"]:checked')?.value === 'Tourflug' ? 'Tourflug' : 'Erinnerungsfilm';
  }

  private get memorySeconds(): MemoryFilmDuration {
    return this.root.querySelector<HTMLInputElement>('input[name="fv-kind"]:checked')?.dataset.seconds === '30' ? 30 : FILM.seconds;
  }

  private foundDate(atmosphere = this.atmosphere?.current()): TourDateInfo | null {
    const includedPhotos = this.chosenPhotos
      ? photosInRange(this.chosenPhotos.photos, this.shownRange, this.world)
      : [];
    return findTourDate(
      this.tour.times,
      includedPhotos.map((photo) => photo.takenAt),
      atmosphere,
    );
  }

  private updateDate(): void {
    const info = this.foundDate();
    const row = this.$<HTMLElement>('.fv-date-row');
    row.hidden = !info;
    if (!info) return;
    const origin = info.source === 'gpx'
      ? 'aus der GPX-Datei (im Titel, bei der Uhrzeit und auf der Schlusskarte)'
      : info.source === 'photos'
        ? 'aus den Fotos (im Titel und auf der Schlusskarte)'
        : 'Datum der Beispieltour';
    this.$('.fv-date-text').textContent = `${info.label} · ${origin}.`;
  }

  updateAtmosphere(): void {
    const current = this.atmosphere?.current();
    this.$<HTMLElement>('.fv-time-row').hidden = !current?.hasTime;
    this.$<HTMLElement>('.fv-weather-row').hidden = !current?.hasWeather && !this.atmosphere?.pending();
    this.$<HTMLElement>('.fv-load-weather').hidden = !this.atmosphere;
    this.updateDate();
  }

  updateLandmarks(): void {
    const { items, pending, incomplete } = this.world.landmarks;
    const input = this.$<HTMLInputElement>('.fv-landmarks');
    const status = this.$('.fv-landmark-row small');
    const empty = !pending && !incomplete && !items.length;
    input.disabled = empty;
    if (empty) input.checked = false;
    this.$('.fv-retry-landmarks').hidden = !!pending || !incomplete;
    if (pending) status.textContent = 'Sehenswürdigkeiten entlang der Tour werden geladen …';
    else if (incomplete) status.textContent = items.length
      ? 'Einige Daten fehlen. Du kannst die gefundenen Ziele verwenden oder erneut laden.'
      : 'Laden fehlgeschlagen. Versuche es erneut oder entferne das Häkchen für einen Film ohne Sehenswürdigkeiten.';
    else if (empty) status.textContent = 'Entlang dieser Tour wurden keine Sehenswürdigkeiten gefunden.';
    else status.textContent = 'Beschriftet ausgewählte Gipfel, Burgen und Türme entlang der Tour.';
  }

  private get shownRange(): LineRange | null {
    return this.$<HTMLInputElement>('.fv-private').checked ? this.range : null;
  }

  /** The photos the video would show with the current choice (none inside the privacy zone). */
  private get chosenPhotos(): ClipPhotos | null {
    if (!this.photos.photos.length || !this.$<HTMLInputElement>('.fv-photos').checked) return null;
    return this.photos;
  }

  private updateLength(): void {
    const aerialNote = this.$('.fv-aerial');
    aerialNote.hidden = !this.aerial;
    aerialNote.textContent = this.aerial?.completeCoverage
      ? 'Das Video übernimmt die fotorealistische Detailansicht entlang der Tour.'
      : 'Das Video zeigt die fotorealistische Detailansicht in Abschnitten mit 3D-Kacheln. Dazwischen zeigt es die reguläre Landschaft.';
    const range = this.shownRange;
    const total = this.photos.photos.length;
    const eligible = photosInRange(this.photos.photos, range, this.world);
    const inside = eligible.length;
    const later = eligible.filter((photo) => photo.afterTour).length;
    const photoSeconds = this.chosenPhotos ? (inside - later) * (PHOTO_MOMENT.brake + PHOTO_MOMENT.hold) + afterTourSeconds(later) : 0;
    const way = this.photos.transition === 'fly' ? 'Ins Bild fliegen' : 'Überblenden';
    const filmCap = this.kind === 'Erinnerungsfilm' ? Math.max(0, inside - later - MAX_PHOTOS) : 0;
    const film = filmCap ? ` Der Erinnerungsfilm zeigt bis zu ${MAX_PHOTOS} Fotos von unterwegs und die Schlussfotos.` : '';
    const chapter = later ? ' Spätere Fotos erscheinen nach dem Tourende.' : '';
    const omitted = total - inside;
    const privacy = omitted ? ` „Start und Ziel verbergen“ blendet ${omitted === 1 ? 'ein Foto' : `${omitted} Fotos`} aus. Schalte es aus, um ${omitted === 1 ? 'das Foto' : 'die Fotos'} zu zeigen.` : '';
    this.$('.fv-photos-text').textContent = `${total === 1 ? '1 Foto' : `${total} Fotos`}, Übergang „${way}“.${chapter}${privacy}${film} Fotos können Gesichter, Hausnummern oder Kennzeichen zeigen.`;
    const summary = this.$('.fv-photo-summary');
    summary.hidden = !total;
    const included = this.chosenPhotos ? inside - filmCap : 0;
    const omittedEnding = this.photos.photos.find((photo) => photo.afterTour && !eligible.includes(photo));
    const reason = !this.chosenPhotos ? ' Fotos sind abgewählt.'
      : omittedEnding && omitted === 1 && photoCaptureLocation(omittedEnding) ? ' Das Schlussfoto liegt in der Privatzone.'
      : omittedEnding && omitted === 1 ? ' Die Privatzone blendet das Schlussfoto ohne GPS-Ort aus.'
      : omitted ? ` Die Privatzone blendet ${omitted === 1 ? 'ein Foto' : `${omitted} Fotos`} aus.` : '';
    summary.textContent = `${included} von ${total} Fotos im Film.${reason}`;
    this.$('.fv-seconds').textContent = secondsText(flightDuration(range ? range.to - range.from : this.world.line.length) + photoSeconds + FLIGHT_END_CARD_SECONDS);
    this.updateDate();
  }

  private show(part: 'setup' | 'progress' | 'result'): void {
    this.root.classList.toggle('is-result', part === 'result');
    this.$<HTMLElement>('.fv-setup').hidden = part !== 'setup';
    this.$<HTMLElement>('.fv-progress').hidden = part !== 'progress';
    this.$<HTMLElement>('.fv-result').hidden = part !== 'result';
  }

  private showSetup(error = ''): void {
    this.dropVideo();
    const box = this.$<HTMLElement>('.fv-error');
    box.textContent = error;
    box.hidden = !error;
    this.show('setup');
    this.$('.fv-settings').scrollTop = 0;
    this.$('h2').focus({ preventScroll: true });
  }

  private setProgress(share: number, text: string): void {
    this.$<HTMLProgressElement>('progress').value = Math.max(0, Math.min(1, share));
    this.$('.fv-progress-text').textContent = text;
  }

  private async make(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.job = new AbortController();
    const { signal } = this.job;
    this.onChoices?.(this.choices());
    const withMusic = this.$<HTMLInputElement>('.fv-music').checked;
    const withName = this.$<HTMLInputElement>('.fv-name').checked;
    const range = this.shownRange;
    const photos = this.chosenPhotos;
    const kind = this.kind;
    const view = this.view;
    const wide = this.wide;
    const aerial = this.aerial;
    const useWeather = this.$<HTMLInputElement>('.fv-weather').checked;
    const useLandmarks = this.$<HTMLInputElement>('.fv-landmarks').checked;
    this.show('progress');
    this.setProgress(0, 'Video wird vorbereitet …');
    void this.wake.enable();
    let clip: FlightClip | null = null;
    try {
      const prepared = aerial ? aerial.ready : this.world.landscape?.visible ? this.world.landscape.prepareWays(this.world.line) : undefined;
      const weather = useWeather ? this.atmosphere?.pending() : null;
      const loading = useLandmarks ? this.world.landmarks.pending : null;
      if (prepared || weather || loading) {
        this.setProgress(0, loading ? 'Sehenswürdigkeiten werden geladen …'
          : prepared ? (aerial ? '3D-Kacheln für den Film werden vorbereitet …' : 'Wege und Gebäude für den Film werden vorbereitet …')
          : 'Archivwetter wird geladen …');
        await Promise.race([
          Promise.all([prepared, weather, loading]),
          new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(new Cancelled()), { once: true })),
        ]);
      }
      if (this.closed || signal.aborted) throw new Cancelled();
      const landmarks = useLandmarks ? this.world.landmarks.items : [];
      // If the load failed during preparation, let the user choose whether to continue.
      if (useLandmarks && this.world.landmarks.incomplete && (loading || !landmarks.length)) {
        this.showSetup();
        this.$('.fv-retry-landmarks').focus();
        this.$('.fv-landmark-row').scrollIntoView({ block: 'center' });
        return;
      }
      const settings = wide ? WIDE_VIDEO_SETTINGS : VIDEO_SETTINGS;
      const atmosphere = this.atmosphere?.current();
      const date = this.$<HTMLInputElement>('.fv-date').checked ? this.foundDate(atmosphere)?.label : undefined;
      const film: ClipFilm = {
        facts: filmFacts(this.tour.points, this.world.line),
        logo: await loadFilmLogo(),
        seconds: kind === 'Erinnerungsfilm' ? this.memorySeconds : undefined,
        date,
      };
      if (signal.aborted || this.closed) throw new Cancelled();
      const credits = clipCredits(withMusic ? MUSIC_CREDIT_VIDEO : null, this.tour.creditText, this.world.landscape, kind, aerial);
      const withWeather = Boolean(atmosphere?.hasWeather && useWeather);
      const withTime = Boolean(atmosphere?.hasTime && this.$<HTMLInputElement>('.fv-time').checked);
      if (withWeather) credits.push(WEATHER_CREDIT);
      const lightMode = this.atmosphere?.lightMode ?? 'tour';
      if (lightMode !== 'tour') credits.push(`Lichtstimmung · ${FLIGHT_LIGHT_LABELS[lightMode]}`);
      else if (atmosphere?.sunny) credits.push('Lichtstimmung: sonnig');
      if (landmarks.length) credits.push(LANDMARK_CREDIT);
      clip = new FlightClip(
        this.world,
        settings.width,
        settings.height,
        { ...videoTitle(this.tour.name, this.world.line.length, withName, kind, date), credits },
        range,
        photos,
        film,
        Boolean(aerial),
        { atmosphere, lightMode, time: withTime, weather: withWeather, date, landmarks, horizon: this.horizon },
        view,
      );
      const photoCount = clip.photoCount;
      const length = clip.flightSeconds;
      let music: AudioBuffer | null = null;
      if (withMusic) {
        this.setProgress(0, 'Musik wird vorbereitet …');
        music = await renderMusic(FILM_MUSIC_URL, length);
      }
      if (signal.aborted || this.closed) throw new Cancelled();
      const frames = Math.round(length * settings.fps);
      const drawClip = clip;
      const result = await makeMp4({
        settings,
        frames,
        draw: (i) => {
          const seconds = i / settings.fps;
          const along = aerial ? drawClip.positionAt(seconds) : null;
          if (!aerial || along === null) return drawClip.draw(seconds, length);
          return aerial.prepare(along).then(() => {
            if (signal.aborted || this.closed) throw new Cancelled();
            return drawClip.draw(seconds, length);
          });
        },
        music,
        onPicture: (done) => this.setProgress((done / frames) * 0.97, `Bild ${done} von ${frames}`),
        onSound: () => this.setProgress(0.98, 'Ton wird kodiert …'),
        cancelled: () => signal.aborted || this.closed,
      });
      if (this.closed) return;
      const file = new File([result.blob], kind === 'Erinnerungsfilm' ? FILM_FILE_NAME : VIDEO_FILE_NAME, { type: 'video/mp4' });
      const posterSec = Math.min(length * 0.38, Math.max(3.8, length * 0.28));
      const posterAlong = aerial ? drawClip.positionAt(posterSec) : null;
      if (aerial && posterAlong !== null) await aerial.prepare(posterAlong).catch(() => undefined);
      const posterCanvas = drawClip.draw(posterSec, length);
      const posterScale = Math.min(1, 960 / Math.max(posterCanvas.width, posterCanvas.height, 1));
      const smallPoster = document.createElement('canvas');
      smallPoster.width = Math.max(1, Math.round(posterCanvas.width * posterScale));
      smallPoster.height = Math.max(1, Math.round(posterCanvas.height * posterScale));
      smallPoster.getContext('2d')!.drawImage(posterCanvas, 0, 0, smallPoster.width, smallPoster.height);
      const poster = await new Promise<Blob | null>((resolve) => smallPoster.toBlob(resolve, 'image/jpeg', 0.85));
      if (this.closed) return;
      this.onVideoCreated?.({ file, durationSeconds: length, poster, wide });
      const sound = result.audio ? 'mit Musik' : withMusic ? 'ohne Ton: Dieses Gerät kann keinen Ton kodieren' : 'ohne Musik';
      const what = kind === 'Erinnerungsfilm' ? 'Erinnerungsfilm' : 'Tourflug';
      const endCard = withName
        ? (date ? 'Name, Datum und Zahlen der Tour (Länge, Anstieg, höchster Punkt)' : 'Name und Zahlen der Tour (Länge, Anstieg, höchster Punkt)')
        : (date ? 'Datum und Zahlen der Tour (Länge, Anstieg, höchster Punkt)' : 'die Zahlen der Tour (Länge, Anstieg, höchster Punkt)');
      this.showVideo(
        file,
        `${what}, ${secondsText(length)}, ${wide ? 'Querformat' : 'Hochformat'}${view === 'drone' ? ', Drohnenblick' : ''}, ${(result.blob.size / 1_048_576).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB${aerial ? ', fotorealistische 3D-Ansicht' : ''}, ${sound}${photoCount ? `, ${photoCount === 1 ? '1 Foto' : `${photoCount} Fotos`}` : ''}${range ? ', Start und Ziel verborgen' : ''}.`,
        range !== null,
        photoCount > 0,
        endCard,
      );
    } catch (error) {
      if (this.closed) return;
      if (error instanceof Cancelled) this.showSetup();
      else this.showSetup(`Das Video ließ sich nicht erzeugen: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      clip?.dispose();
      this.wake.disable();
      this.job = null;
      this.busy = false;
    }
  }

  private showVideo(file: File, facts: string, hidden: boolean, withPhotos: boolean, endCard: string | null): void {
    this.dropVideo();
    const end = endCard ? `${endCard} und die Quellen` : 'die Quellen';
    const shows = `Die Tourlinie ist ${hidden ? 'ohne' : 'mit'} Start und Ziel zu sehen. Am Ende erscheinen ${end}.${withPhotos ? ' Fotos können Gesichter, Hausnummern oder Kennzeichen zeigen.' : ''}`;
    const hint = this.$('.fv-check-first');
    const shareable = canShareFiles(file);
    hint.hidden = false;
    hint.textContent = shareable ? 'Starte die Vorschau, um den Film zu speichern oder zu teilen.' : 'Starte die Vorschau, um den Film zu speichern.';
    this.file = file;
    this.url = URL.createObjectURL(file);
    const video = this.$<HTMLVideoElement>('video');
    video.src = this.url;
    this.$('.fv-result-text').textContent = `${facts} ${shows}`;
    this.$<HTMLDetailsElement>('.fv-result-details').open = false;
    const save = this.$<HTMLButtonElement>('.fv-save');
    const share = this.$<HTMLButtonElement>('.fv-share');
    const memorySave = this.$<HTMLButtonElement>('.fv-memory-save');
    memorySave.disabled = true;
    this.$('.fv-memory-status').textContent = '';
    this.$('.fv-memory-status').hidden = true;
    save.disabled = true;
    share.disabled = true;
    share.hidden = !shareable;
    // The preview comes first: saving and sharing open once the video has been started.
    this.previewStarted = new AbortController();
    video.addEventListener(
      'play',
      () => {
        save.disabled = false;
        memorySave.disabled = false;
        share.disabled = false;
        hint.hidden = true;
      },
      { once: true, signal: this.previewStarted.signal },
    );
    this.show('result');
    video.focus({ preventScroll: true });
  }

  private async share(): Promise<void> {
    if (!this.file) return;
    try {
      await navigator.share({ files: [this.file], title: this.file.name === FILM_FILE_NAME ? 'Erinnerungsfilm' : 'Tourflug' });
    } catch (error) {
      // Cancelled in the share sheet: nothing to do. Anything else: offer the file as a download.
      if (!(error instanceof DOMException && error.name === 'AbortError')) downloadFile(this.file);
    }
  }

  private dropVideo(): void {
    this.previewStarted?.abort();
    this.previewStarted = null;
    const video = this.$<HTMLVideoElement>('video');
    video.pause();
    video.removeAttribute('src');
    video.load();
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = '';
    this.file = null;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.job?.abort();
    this.wake.disable();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.dropVideo();
    this.root.close();
    this.root.remove();
  }
}
