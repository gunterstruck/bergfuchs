import { downloadFile } from '../app/shareFile';
import type { LocationReading } from '../sensors/location';
import { formatNumber } from '../ui/describe';
import { gpxFileName, writeGpx } from './gpx';
import { MAX_START_FIX_AGE, RIDE_DRAFT_KEY, RideRecorder, usableRideFix, type RideDraft, type RidePoint } from './rideRecorder';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const GPS_STATUS_MAX_AGE = 12_000;

interface RideHost {
  guide(): string | null;
  open(guide: string | null): void;
  save(draft: RideDraft, name: string): Promise<{ stored: boolean; dropped: number }>;
  leave(): void;
  fly(id: string): void;
}

export class RideUi {
  private readonly recorder: RideRecorder;
  private readonly status = byId('ride-record-status');
  private readonly distance = byId('ride-record-distance');
  private readonly toggle = byId<HTMLButtonElement>('ride-record-toggle');
  private readonly save = byId<HTMLButtonElement>('ride-record-save');
  private readonly discard = byId<HTMLButtonElement>('ride-record-discard');
  private readonly recover = byId<HTMLButtonElement>('ride-recover');
  private readonly result = document.createElement('dialog');
  private latestFix: LocationReading | null = null;
  private gpsTimer = 0;
  private saving = false;
  private finished: { draft: RideDraft; name: string } | null = null;
  private trace: RidePoint[] = [];

  get recentPoints(): readonly RidePoint[] { return this.trace; }

  constructor(private readonly host: RideHost) {
    let storage: Storage | null = null;
    try { storage = localStorage; } catch { /* The ride can still be exported. */ }
    this.recorder = new RideRecorder(storage);
    byId('ride-free').addEventListener('click', () => host.open(null));
    byId('ride-guided').addEventListener('click', () => host.open(host.guide()));
    this.recover.addEventListener('click', () => host.open(this.recorder.draft?.guide ?? null));
    this.toggle.addEventListener('click', () => {
      if (this.recorder.recording) this.pause();
      else {
        const now = Date.now();
        this.recorder.resume(host.guide(), now);
        const fix = this.latestFix;
        if (usableRideFix(fix) && fix.timestamp >= now - MAX_START_FIX_AGE && fix.timestamp <= now) this.recorder.push(fix);
        this.render();
      }
    });
    this.save.addEventListener('click', () => void this.finish());
    this.discard.addEventListener('click', () => {
      if (this.recorder.draft?.points.length && !window.confirm('Diese Aufnahme verwerfen?')) return;
      this.recorder.clear();
      this.isReady();
    });
    // Browsers stop delivering reliable GPS updates when the page is hidden.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause();
    });
    window.addEventListener('pagehide', () => this.pause());
    window.addEventListener('storage', (event) => {
      if (event.key !== RIDE_DRAFT_KEY) return;
      this.recorder.restore();
      this.render();
    });
    this.result.className = 'about ride-result';
    this.result.setAttribute('aria-labelledby', 'ride-result-title');
    this.result.innerHTML = `
      <header class="about-head">
        <h2 id="ride-result-title">Deine Fahrt</h2>
        <button type="button" class="about-close">Schließen</button>
      </header>
      <div class="about-body">
        <p id="ride-result-message"></p>
        <div class="ride-actions">
          <button type="button" class="ride-primary" id="ride-result-flight">Tourflug ansehen</button>
          <button type="button" id="ride-result-gpx">GPX speichern</button>
        </div>
      </div>`;
    this.result.querySelector('.about-close')!.addEventListener('click', () => this.result.close());
    document.body.append(this.result);
    byId('ride-result-flight').addEventListener('click', () => {
      if (!this.finished) return;
      this.result.close();
      host.fly(this.finished.draft.id);
    });
    byId('ride-result-gpx').addEventListener('click', () => {
      if (!this.finished) return;
      const { name, draft } = this.finished;
      downloadFile(new File([writeGpx(name, draft.points, { timestamps: true })], gpxFileName(name), { type: 'application/gpx+xml' }));
    });
    this.render();
  }

  updateLocation(reading: LocationReading | null): void {
    this.latestFix = reading;
    if (reading) this.recorder.push(reading);
    this.render();
  }

  pause(): void {
    this.recorder.pause();
    this.render();
  }

  private isReady(): void {
    this.render();
    this.toggle.focus();
  }

  private render(): void {
    const { recording, draft, full, storageFailed, canSave, distance } = this.recorder;
    window.clearTimeout(this.gpsTimer);
    const remaining = this.latestFix && usableRideFix(this.latestFix) ? this.latestFix.timestamp + GPS_STATUS_MAX_AGE - Date.now() : 0;
    if (recording && remaining > 0) this.gpsTimer = window.setTimeout(() => this.render(), remaining);
    if (this.trace.at(-1) !== draft?.points.at(-1)) this.trace = draft?.points.slice(-450) ?? [];
    const recordingLabel = remaining <= 0 ? 'Warte auf genaues GPS'
      : distance > 0 ? '● Aufnahme läuft' : 'GPS bereit · Losfahren';
    const label = full ? 'Aufnahme voll · Fahrt speichern'
      : recording ? recordingLabel
      : draft ? 'Aufnahme pausiert' : 'GPS-Aufnahme';
    const note = storageFailed ? `${label} · Entwurf nur in dieser Sitzung` : label;
    if (this.status.textContent !== note) this.status.textContent = note;
    if (draft) this.distance.textContent = distance < 1_000 ? `${Math.round(distance)} m` : `${formatNumber(distance / 1_000, 1)} km`;
    this.distance.hidden = !draft;
    this.toggle.textContent = recording ? 'Pause' : draft ? 'Fortsetzen' : 'Fahrt aufzeichnen';
    this.toggle.disabled = full || this.saving;
    this.save.hidden = !draft;
    this.save.disabled = !canSave || this.saving;
    this.discard.disabled = this.saving;
    this.discard.hidden = !draft || recording;
    this.recover.hidden = !draft;
  }

  private async finish(): Promise<void> {
    const { draft, canSave, distance } = this.recorder;
    if (!draft || !canSave || this.saving) return;
    this.saving = true;
    this.pause();
    const name = `Fahrt am ${new Date(draft.started).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}`;
    const { stored, dropped } = await this.host.save(draft, name).catch(() => ({ stored: false, dropped: 0 }));
    this.saving = false;
    this.finished = { draft, name };
    if (stored && this.recorder.draft === draft) this.recorder.clear();
    this.host.leave();
    this.render();
    byId('ride-result-title').textContent = stored ? 'Fahrt gespeichert' : 'Fahrt bereit zum Export';
    const hasGap = draft.points.some((point) => point.segment !== draft.points[0].segment);
    byId('ride-result-message').textContent = [
      `${name} · ${formatNumber(distance / 1_000, 2)} km`,
      hasGap ? 'Die GPX-Datei enthält getrennte Abschnitte an den Unterbrechungen.' : '',
      dropped ? `${dropped === 1 ? 'Die älteste Tour wurde' : `Die ${dropped} ältesten Touren wurden`} aus der Liste entfernt.` : '',
      stored ? '' : 'Der Gerätespeicher hat die Fahrt nicht übernommen. Sichere sie als GPX-Datei.',
    ].filter(Boolean).join(' ');
    this.result.showModal();
  }
}
