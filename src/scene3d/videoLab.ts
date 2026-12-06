/**
 * The video lab (/?labor=video): a test page for real devices, not in the menu. It shows what the
 * device can do for videos and makes a test video of the example tour flight, by path A (WebCodecs,
 * picture by picture, an MP4 of our own) or path B (MediaRecorder, in real time). The video exists
 * only on the device; saving and sharing are up to the user. The report holds no place and no
 * personal data.
 */
import './videoLab.css';
import { APP_VERSION } from '../app/about';
import { canShareFiles, downloadFile } from '../app/shareFile';
import { FILM_MUSIC_URL, MUSIC_CREDIT_HTML } from '../film/audio';
import { HorizonClient } from '../terrain/horizonClient';
import { AVC_CODECS, containerOf, probeCapabilities, recorderType, videoFileName, type Capabilities } from '../video/capabilities';
import { describeAudioTrack, describeProbe, describeVideoTrack } from '../video/describe';
import { Cancelled, chooseAudioCodec, chooseVideoConfig, encodeAudio, encodeVideo, probeAudio, renderMusic, VIDEO_SETTINGS, type AudioNotes } from '../video/encode';
import { inspectMp4, mp4Parts, type Mp4Audio } from '../video/mp4';
import { recordCanvas } from '../video/record';
import { clipCredits, FlightClip } from './flightClip';
import { buildFlightWorld, loadDemoTour, type FlightTour, type FlightWorld } from './flightWorld';

const SHORT_SECONDS = 5;
const MUSIC_CREDIT_TEXT = `${MUSIC_CREDIT_HTML.replace(/<[^>]+>/g, '')}, gekürzt, ein- und ausgeblendet`;

const MARKUP = `
  <header class="vlab-head">
    <button type="button" class="vlab-back" aria-label="Zurück">←</button>
    <div><p>BergFuchs · Test</p><h1>Videolabor</h1></div>
  </header>
  <div class="vlab-body">
    <p class="vlab-intro">Hier prüfst du, ob dieses Gerät einen Tourflug als Videodatei speichern kann. Das Video entsteht nur auf dem Gerät, nichts wird hochgeladen. Es zeigt die Beispieltour Partnachklamm, nicht deine eigenen Touren.</p>
    <section class="vlab-card">
      <h2>Was dieses Gerät kann</h2>
      <dl class="vlab-caps"><div><dt>Prüfung</dt><dd>läuft …</dd></div></dl>
    </section>
    <section class="vlab-card">
      <h2>Testvideo erzeugen</h2>
      <fieldset class="vlab-length">
        <legend>Länge</legend>
        <label><input type="radio" name="vlab-length" value="short" checked /> 5 Sekunden</label>
        <label><input type="radio" name="vlab-length" value="full" /> ganzer Flug <span class="vlab-full-seconds">(etwa 35 s)</span></label>
      </fieldset>
      <label class="vlab-check"><input type="checkbox" class="vlab-music" checked /> mit Musik</label>
      <div class="vlab-actions">
        <button type="button" class="vlab-run" data-path="a">Weg A: Bild für Bild</button>
        <button type="button" class="vlab-run" data-path="b">Weg B: Echtzeit-Aufnahme</button>
      </div>
      <p class="vlab-hint">Weg A rechnet jedes Bild einzeln (WebCodecs) und schreibt eine MP4-Datei. Weg B nimmt in Echtzeit auf (MediaRecorder); Format und Qualität bestimmt der Browser. Bitte den Bildschirm während der Aufnahme anlassen.</p>
      <div class="vlab-progress" hidden>
        <progress max="1" value="0"></progress>
        <span class="vlab-progress-text" role="status"></span>
        <button type="button" class="vlab-cancel">Abbrechen</button>
      </div>
    </section>
    <div class="vlab-results"></div>
    <section class="vlab-card">
      <h2>Bericht</h2>
      <p class="vlab-small">Enthält Browser, Gerätetyp laut Browser und die Ergebnisse, keinen Standort und keine persönlichen Daten. Du entscheidest, ob du ihn weitergibst.</p>
      <textarea class="vlab-report" readonly rows="12" aria-label="Bericht"></textarea>
      <div class="vlab-actions"><button type="button" class="vlab-copy">Bericht kopieren</button></div>
    </section>
  </div>
`;

export interface VideoLabHandle {
  close(): void;
}

export function openVideoLab(options: { onClose: () => void }): VideoLabHandle {
  return new VideoLab(options.onClose);
}

interface Result {
  path: 'a' | 'b';
  ok: boolean;
  line: string;
}

type MemoryPerformance = Performance & { memory?: { usedJSHeapSize: number } };

/** What the file says beyond the pictures (our own MP4 writes no time; a recorder may). */
async function describeMetadata(blob: Blob, mimeType: string): Promise<string> {
  if (containerOf(mimeType) !== 'mp4') return `nicht geprüft (${containerOf(mimeType)?.toUpperCase() ?? 'unbekanntes Format'})`;
  const head = new Uint8Array(await blob.slice(0, 4 * 1_048_576).arrayBuffer());
  const seen = inspectMp4(head);
  if (!seen) return 'nicht gefunden';
  const parts = [seen.created ? `Erstellungszeit ${seen.created.toLocaleString('de-DE')}` : 'keine Zeit'];
  parts.push(seen.extra.length ? `Zusatzfelder ${seen.extra.join(', ')}` : 'keine Zusatzfelder');
  return parts.join(', ');
}

const mb = (bytes: number) => `${(bytes / 1_048_576).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`;
const seconds = (value: number) => `${value.toLocaleString('de-DE', { maximumFractionDigits: 1 })} s`;
const yesNo = (value: boolean | null) => (value === null ? 'nicht angeboten' : value ? 'ja' : 'nein');
/** Rows with long text: label above, text below. */
const LONG_ROWS = new Set(['Bildspur', 'Tonspur', 'Tonprobe']);
const errorText = (error: unknown) => (error instanceof Error ? `${error.name}: ${error.message}` : String(error));

/**
 * Decodes the sound of a path-A video on this device, as the file holds it. If that fails and the
 * encoder had given another description, that one is tried too: the report then tells both.
 */
async function checkSound(audio: Mp4Audio, notes: AudioNotes): Promise<string> {
  try {
    return describeProbe(await probeAudio(audio));
  } catch (error) {
    const first = `Fehler mit der Kennung in der Datei – ${errorText(error)}`;
    if (audio.codec !== 'aac' || !notes.given || notes.ascSource === 'encoder') return first;
    try {
      return `${first}; mit der Kennung des Encoders: ${describeProbe(await probeAudio(audio, notes.given))}`;
    } catch (again) {
      return `${first}; mit der Kennung des Encoders ebenso – ${errorText(again)}`;
    }
  }
}

class VideoLab implements VideoLabHandle {
  private readonly root = document.createElement('section');
  private readonly $ = <T extends HTMLElement>(selector: string) => this.root.querySelector(selector) as T;
  private readonly client = new HorizonClient();
  private caps: Capabilities | null = null;
  private tour: FlightTour | null = null;
  private world: FlightWorld | null = null;
  private busy = false;
  private cancelRequested = false;
  private closed = false;
  private readonly results: Result[] = [];
  private readonly urls: string[] = [];
  private flightSeconds = 0;

  constructor(private readonly onClose: () => void) {
    this.root.className = 'vlab';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Videolabor');
    this.root.innerHTML = MARKUP;
    document.body.append(this.root);
    this.$('.vlab-back').addEventListener('click', () => this.onClose());
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('.vlab-run')) {
      button.addEventListener('click', () => void this.run(button.dataset.path === 'b' ? 'b' : 'a'));
    }
    this.$('.vlab-cancel').addEventListener('click', () => {
      this.cancelRequested = true;
    });
    this.$('.vlab-copy').addEventListener('click', () => void this.copyReport());
    void this.probe();
  }

  private async probe(): Promise<void> {
    const caps = await probeCapabilities(VIDEO_SETTINGS.width, VIDEO_SETTINGS.height);
    if (this.closed) return;
    this.caps = caps;
    const rows: [string, string][] = [
      ['3D-Grafik (WebGL 2)', yesNo(caps.webgl2)],
      ...caps.video.map((v): [string, string] => [`Weg A: ${v.label}`, v.supported ? `ja${v.hardware ? ', mit Hardware' : ', nur Software'}` : 'nein']),
      ...caps.audio.map((a): [string, string] => [`Weg A: Ton ${a.label}`, yesNo(a.supported)]),
      ['Weg B: Aufnahmeformat', recorderType((type) => caps.recorder.find((r) => r.type === type)?.supported ?? false) ?? 'keins'],
      ['Video teilen', yesNo(caps.shareVideo)],
      ['Als App installiert', yesNo(caps.installed)],
    ];
    const list = this.$('.vlab-caps');
    list.replaceChildren(
      ...rows.map(([label, value]) => {
        const row = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = label;
        dd.textContent = value;
        row.append(dt, dd);
        return row;
      }),
    );
    const buttons = this.root.querySelectorAll<HTMLButtonElement>('.vlab-run');
    buttons[0].disabled = !caps.webgl2 || !caps.video.some((v) => v.supported);
    buttons[1].disabled = !caps.webgl2 || !caps.recorder.some((r) => r.supported);
    this.updateReport();
  }

  private async ensureWorld(): Promise<FlightWorld> {
    if (this.world) return this.world;
    this.tour ??= await loadDemoTour();
    const world = await buildFlightWorld(this.tour, this.client, () => this.closed);
    if (!world) throw new Cancelled();
    this.world = world;
    return world;
  }

  private setProgress(share: number, text: string): void {
    this.$<HTMLElement>('.vlab-progress').hidden = false;
    this.$<HTMLProgressElement>('progress').value = Math.max(0, Math.min(1, share));
    this.$('.vlab-progress-text').textContent = text;
  }

  private async run(path: 'a' | 'b'): Promise<void> {
    if (this.busy || !this.caps) return;
    this.busy = true;
    this.cancelRequested = false;
    for (const button of this.root.querySelectorAll<HTMLButtonElement>('.vlab-run')) button.disabled = true;
    const full = this.$<HTMLInputElement>('input[value="full"]').checked;
    const withMusic = this.$<HTMLInputElement>('.vlab-music').checked;
    // Path B plays the music into the recording: the audio context is made during the tap.
    const audioContext = path === 'b' && withMusic ? new AudioContext() : null;
    let clip: FlightClip | null = null;
    const memory = (performance as MemoryPerformance).memory;
    let peak = memory?.usedJSHeapSize ?? 0;
    const sample = () => {
      if (memory) peak = Math.max(peak, memory.usedJSHeapSize);
    };
    try {
      this.setProgress(0, 'Landschaft wird geladen …');
      const world = await this.ensureWorld();
      const tour = this.tour!;
      clip = new FlightClip(world, VIDEO_SETTINGS.width, VIDEO_SETTINGS.height, {
        title: tour.name,
        subtitle: 'Tourflug · Testvideo',
        credits: clipCredits(withMusic ? MUSIC_CREDIT_TEXT : null, tour.creditText),
      });
      this.flightSeconds = clip.flightSeconds;
      this.$('.vlab-full-seconds').textContent = `(${seconds(clip.flightSeconds)})`;
      const length = full ? clip.flightSeconds : Math.min(SHORT_SECONDS, clip.flightSeconds);
      let music: AudioBuffer | null = null;
      if (withMusic) {
        this.setProgress(0, 'Musik wird vorbereitet …');
        music = await renderMusic(FILM_MUSIC_URL, length);
      }
      if (this.cancelRequested) throw new Cancelled();
      const started = performance.now();
      if (path === 'a') await this.runA(clip, length, music, started, sample, () => peak);
      else await this.runB(clip, length, music, audioContext, started, sample, () => peak);
    } catch (error) {
      if (error instanceof Cancelled) this.addResult({ path, ok: false, line: 'abgebrochen' });
      else {
        const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
        this.addResult({ path, ok: false, line: `Fehler – ${message}` });
        this.showError(path, message);
      }
    } finally {
      clip?.dispose();
      void audioContext?.close();
      this.$<HTMLElement>('.vlab-progress').hidden = true;
      this.busy = false;
      if (!this.closed) void this.probe();
    }
  }

  private async runA(clip: FlightClip, length: number, music: AudioBuffer | null, started: number, sample: () => void, peak: () => number): Promise<void> {
    const settings = VIDEO_SETTINGS;
    const config = await chooseVideoConfig(settings, AVC_CODECS.map((c) => c.codec));
    if (!config) throw new Error('Dieses Gerät hat keinen H.264-Encoder für WebCodecs.');
    const audioCodec = music ? await chooseAudioCodec() : null;
    const frames = Math.round(length * settings.fps);
    const { video, notes: videoNotes } = await encodeVideo(
      config,
      settings,
      frames,
      (i) => {
        sample();
        return clip.draw(i / settings.fps, length);
      },
      (done) => this.setProgress(done / frames, `Bild ${done} von ${frames} · ${seconds((performance.now() - started) / 1_000)}`),
      () => this.cancelRequested || this.closed,
    );
    const videoDone = performance.now();
    let audio: Mp4Audio | null = null;
    let audioNotes: AudioNotes | null = null;
    if (music && audioCodec) {
      this.setProgress(1, 'Ton wird kodiert …');
      ({ audio, notes: audioNotes } = await encodeAudio(music, audioCodec));
    }
    const parts = mp4Parts(video, audio);
    const blob = new Blob(parts as BlobPart[], { type: 'video/mp4' });
    sample();
    const elapsed = (performance.now() - started) / 1_000;
    const format = `MP4 · H.264 ${config.codec} · ${audio ? (audio.codec === 'aac' ? 'AAC' : 'Opus') : music ? 'ohne Ton (kein AAC/Opus-Encoder)' : 'ohne Ton'}`;
    this.showVideo('a', blob, 'video/mp4', {
      format,
      length,
      frames: `${frames} (${settings.fps} pro Sekunde)`,
      time: `${seconds(elapsed)} (${(elapsed / length).toLocaleString('de-DE', { maximumFractionDigits: 1 })} × Videolänge; Bilder ${seconds((videoDone - started) / 1_000)})`,
      memory: peak() ? mb(peak()) : 'nicht messbar',
      tracks: [describeVideoTrack(video, videoNotes), ...(audio && audioNotes ? [describeAudioTrack(audio, audioNotes)] : [])],
      soundCheck: audio && audioNotes ? () => checkSound(audio, audioNotes) : undefined,
    });
  }

  private async runB(
    clip: FlightClip,
    length: number,
    music: AudioBuffer | null,
    audioContext: AudioContext | null,
    started: number,
    sample: () => void,
    peak: () => number,
  ): Promise<void> {
    const caps = this.caps!;
    const type = recorderType((t) => caps.recorder.find((r) => r.type === t)?.supported ?? false);
    if (!type) throw new Error('Dieser Browser kann den Bildschirm nicht als Video aufnehmen (MediaRecorder).');
    const recording = await recordCanvas({
      canvas: clip.canvas,
      seconds: length,
      fps: VIDEO_SETTINGS.fps,
      mimeType: type,
      bitrate: VIDEO_SETTINGS.bitrate,
      draw: (t) => {
        sample();
        clip.draw(t, length);
      },
      audio: music && audioContext ? { context: audioContext, buffer: music } : null,
      progress: (t) => this.setProgress(t / length, `Aufnahme ${seconds(t)} von ${seconds(length)}`),
      cancelled: () => this.cancelRequested || this.closed,
    });
    const elapsed = (performance.now() - started) / 1_000;
    this.showVideo('b', recording.blob, recording.mimeType, {
      format: recording.mimeType,
      length,
      frames: `${recording.drawn} gezeichnet (Ziel ${Math.round(length * VIDEO_SETTINGS.fps)})`,
      time: `${seconds(elapsed)} (Echtzeit)`,
      memory: peak() ? mb(peak()) : 'nicht messbar',
    });
  }

  private showVideo(
    path: 'a' | 'b',
    blob: Blob,
    mimeType: string,
    facts: { format: string; length: number; frames: string; time: string; memory: string; tracks?: string[]; soundCheck?: () => Promise<string> },
  ): void {
    if (this.closed) return;
    const name = videoFileName(mimeType, path);
    const file = new File([blob], name, { type: mimeType.split(';')[0] });
    const url = URL.createObjectURL(file);
    this.urls.push(url);
    const card = document.createElement('section');
    card.className = 'vlab-card vlab-result';
    const title = document.createElement('h2');
    title.textContent = path === 'a' ? 'Ergebnis Weg A: Bild für Bild' : 'Ergebnis Weg B: Echtzeit-Aufnahme';
    const video = document.createElement('video');
    video.controls = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.src = url;
    const list = document.createElement('dl');
    const bitrate = (blob.size * 8) / facts.length / 1_000_000;
    const rows: [string, string][] = [
      ['Format', facts.format],
      ['Datei', `${name} · ${mb(blob.size)}`],
      ['Bitrate', `${bitrate.toLocaleString('de-DE', { maximumFractionDigits: 1 })} Mbit/s`],
      ['Länge', seconds(facts.length)],
      ['Bilder', facts.frames],
      ['Rechenzeit', facts.time],
      ['JS-Speicher (grob, nur Chrome)', facts.memory],
      // "Bild: …" and "Ton: …" as rows of their own.
      ...(facts.tracks ?? []).map((text): [string, string] => [text.startsWith('Ton: ') ? 'Tonspur' : 'Bildspur', text.replace(/^(Bild|Ton): /, '')]),
      ...(facts.soundCheck ? [['Tonprobe', 'wird geprüft …'] as [string, string]] : []),
      ['Angaben in der Datei', 'werden geprüft …'],
      ['Abspieler', 'wird geprüft …'],
    ];
    for (const [label, value] of rows) {
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = label;
      dd.textContent = value;
      if (LONG_ROWS.has(label)) row.className = 'vlab-long';
      row.append(dt, dd);
      list.append(row);
    }
    const player = list.lastElementChild!.querySelector('dd')!;
    const metadata = list.lastElementChild!.previousElementSibling!.querySelector('dd')!;
    const result: Result = {
      path,
      ok: true,
      line: `${facts.format}, ${mb(blob.size)}, ${seconds(facts.length)}, Rechenzeit ${facts.time}, Speicher ${facts.memory}${facts.tracks ? `; Spuren: ${facts.tracks.join(' · ')}` : ''}`,
    };
    if (facts.soundCheck) {
      const row = [...list.querySelectorAll('dt')].find((dt) => dt.textContent === 'Tonprobe')!.nextElementSibling!;
      void facts.soundCheck().then((text) => {
        row.textContent = text;
        result.line = `${result.line}; Tonprobe: ${text}`;
        this.updateReport();
      });
    }
    void describeMetadata(blob, mimeType).then((text) => {
      metadata.textContent = text;
      result.line = `${result.line}; Angaben in der Datei: ${text}`;
      this.updateReport();
    });
    const playerCheck = (text: string, ok: boolean) => {
      player.textContent = text;
      result.ok = ok;
      result.line = `${result.line}; Abspieler: ${text}`;
      this.updateReport();
    };
    video.addEventListener('loadedmetadata', () => playerCheck(`spielt ab, ${video.videoWidth} × ${video.videoHeight}, ${Number.isFinite(video.duration) ? seconds(video.duration) : 'Länge unbekannt'}`, true), { once: true });
    video.addEventListener('error', () => playerCheck(`kann die Datei nicht abspielen (${video.error?.code ?? '?'})`, false), { once: true });
    const note = document.createElement('p');
    note.className = 'vlab-small';
    note.textContent = 'Bitte erst ansehen. Das Video zeigt die Beispieltour und die Quellen. Teilen geht über das System, BergFuchs lädt nichts hoch.';
    const actions = document.createElement('div');
    actions.className = 'vlab-actions';
    const save = document.createElement('button');
    save.type = 'button';
    save.textContent = 'Speichern';
    save.addEventListener('click', () => downloadFile(file));
    const share = document.createElement('button');
    share.type = 'button';
    share.textContent = 'Teilen';
    const shareable = canShareFiles(file);
    share.disabled = !shareable;
    if (!shareable) share.title = 'Dieser Browser bietet das Teilen dieser Datei nicht an. Bitte speichern.';
    share.addEventListener('click', () => void this.share(file, result));
    actions.append(save, share);
    card.append(title, video, list, note, actions);
    this.$('.vlab-results').prepend(card);
    this.addResult(result);
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  private async share(file: File, result: Result): Promise<void> {
    try {
      await navigator.share({ files: [file], title: 'BergFuchs Testvideo' });
      result.line = `${result.line}; Teilen: geöffnet`;
    } catch (error) {
      const name = error instanceof DOMException ? error.name : 'Fehler';
      result.line = `${result.line}; Teilen: ${name === 'AbortError' ? 'abgebrochen' : name}`;
    }
    this.updateReport();
  }

  private showError(path: 'a' | 'b', message: string): void {
    const card = document.createElement('section');
    card.className = 'vlab-card vlab-error';
    const title = document.createElement('h2');
    title.textContent = path === 'a' ? 'Weg A hat nicht geklappt' : 'Weg B hat nicht geklappt';
    const text = document.createElement('p');
    text.textContent = message;
    card.append(title, text);
    this.$('.vlab-results').prepend(card);
  }

  private addResult(result: Result): void {
    this.results.push(result);
    this.updateReport();
  }

  private report(): string {
    const caps = this.caps;
    const lines = [`BergFuchs Videolabor · ${APP_VERSION}`, `Browser: ${navigator.userAgent}`];
    if (caps) {
      lines.push(
        `Als App installiert: ${yesNo(caps.installed)} · WebGL 2: ${yesNo(caps.webgl2)}`,
        `WebCodecs Video: ${caps.video.map((v) => `${v.label} ${v.supported ? (v.hardware ? 'ja (Hardware)' : 'ja (Software)') : 'nein'}`).join(', ')}`,
        `WebCodecs Ton: ${caps.audio.map((a) => `${a.label} ${yesNo(a.supported)}`).join(', ')}`,
        `MediaRecorder: ${caps.recorder.filter((r) => r.supported).map((r) => r.type).join(' | ') || 'keins'}`,
        `Video teilen: ${yesNo(caps.shareVideo)}`,
      );
    }
    if (this.flightSeconds) lines.push(`Flug der Beispieltour: ${seconds(this.flightSeconds)}, Video ${VIDEO_SETTINGS.width} × ${VIDEO_SETTINGS.height}, ${VIDEO_SETTINGS.fps} Bilder/s, Ziel ${VIDEO_SETTINGS.bitrate / 1_000_000} Mbit/s`);
    for (const result of this.results) lines.push(`Weg ${result.path.toUpperCase()}: ${result.line}`);
    return lines.join('\n');
  }

  private updateReport(): void {
    if (!this.closed) this.$<HTMLTextAreaElement>('.vlab-report').value = this.report();
  }

  private async copyReport(): Promise<void> {
    const area = this.$<HTMLTextAreaElement>('.vlab-report');
    const button = this.$<HTMLButtonElement>('.vlab-copy');
    try {
      await navigator.clipboard.writeText(area.value);
      button.textContent = 'Kopiert';
    } catch {
      area.focus();
      area.select();
      button.textContent = 'Markiert – bitte kopieren';
    }
    window.setTimeout(() => {
      if (!this.closed) button.textContent = 'Bericht kopieren';
    }, 2_500);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.cancelRequested = true;
    this.client.terminate();
    this.world?.dispose();
    this.world = null;
    for (const url of this.urls) URL.revokeObjectURL(url);
    this.root.remove();
  }
}
