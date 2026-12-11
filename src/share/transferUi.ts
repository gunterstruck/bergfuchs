/**
 * Passing tours and own targets on: as a QR code, as a link, or as a file, and receiving them with the
 * scanner in BergFuchs itself. On the iPhone, BergFuchs from the home screen has a storage of its own;
 * a QR code read by the ordinary camera opens in Safari instead, so the app needs its own scanner.
 */
import './transfer.css';
import { fileStamp, shareOrDownload } from '../app/shareFile';
import { isIos, isStandalone } from '../app/platform';
import { serializeOwnTargets, type OwnTarget } from '../peaks/ownTargets';
import { gpxFileName, writeGpx } from '../tour/gpx';
import { drawTourProfile } from '../tour/profile';
import { TourGeometry, type Tour } from '../tour/tour';
import { tourSummary } from '../tour/tourUi';
import { formatNumber } from '../ui/describe';
import { drawQr, prepareReader, QrScanner, qrMatrix, readQrImage, startScanCamera } from './qr';
import { appBase, LINK_BYTES, linkPrefix, qrBytes, readShared, targetCode, tourCode, type SharedContent, type SharedTarget, type SharedTour } from './shareLink';

export const TRANSFER_MARKUP = `
  <dialog class="transfer" id="transfer" aria-labelledby="transfer-title">
    <header class="transfer-head">
      <div><p class="transfer-kind" id="transfer-kind">Weitergeben</p><h2 id="transfer-title">–</h2></div>
      <button type="button" class="transfer-close" id="transfer-close" aria-label="Schließen">×</button>
    </header>
    <div class="transfer-body">
      <section id="transfer-send" hidden>
        <div class="transfer-qr" id="transfer-qr-box"><canvas id="transfer-qr" role="img" aria-label="QR-Code"></canvas></div>
        <p class="transfer-lead" id="transfer-qr-note"></p>
        <p class="transfer-detail" id="transfer-detail"></p>
        <div class="transfer-actions">
          <button type="button" class="transfer-primary" id="transfer-link">Link teilen</button>
          <button type="button" id="transfer-file">Als Datei</button>
        </div>
        <input class="transfer-link-text" id="transfer-link-text" type="text" readonly aria-label="Link zum Kopieren" hidden />
        <p class="transfer-status" id="transfer-send-status" role="status"></p>
        <p class="transfer-privacy" id="transfer-privacy"></p>
      </section>
      <section id="transfer-scan" hidden>
        <div class="transfer-video" id="transfer-video-box"><video id="transfer-video" playsinline muted></video><span class="transfer-aim" aria-hidden="true"></span></div>
        <p class="transfer-status" id="transfer-scan-status" role="status"></p>
        <div class="transfer-actions">
          <button type="button" id="transfer-image">Bild mit Code wählen</button>
          <button type="button" id="transfer-pick-file">Datei wählen</button>
        </div>
        <form class="transfer-paste" id="transfer-paste">
          <label for="transfer-paste-input">Oder einen Link einfügen</label>
          <div><input id="transfer-paste-input" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://…#tour=…" /><button type="submit">Öffnen</button></div>
        </form>
        <p class="transfer-privacy">Die Kamera liest nur den Code. Das Bild wird weder gespeichert noch übertragen.</p>
        <input id="transfer-image-input" type="file" accept="image/*" hidden />
        <input id="transfer-file-input" type="file" hidden />
      </section>
      <section id="transfer-confirm" hidden>
        <p class="transfer-lead" id="transfer-summary"></p>
        <svg class="transfer-profile" id="transfer-profile" viewBox="0 0 320 110" preserveAspectRatio="none" role="img" aria-label="Höhenprofil der empfangenen Tour"></svg>
        <ul class="transfer-targets" id="transfer-targets"></ul>
        <p class="transfer-note" id="transfer-ios" hidden>Auf dem iPhone hat BergFuchs vom Home-Bildschirm einen eigenen Speicher. Soll es dort ankommen: BergFuchs vom Home-Bildschirm öffnen und den Code dort scannen (Touren → „QR-Code scannen“).</p>
        <div class="transfer-actions">
          <button type="button" class="transfer-primary" id="transfer-accept">Übernehmen</button>
          <button type="button" id="transfer-reject">Verwerfen</button>
        </div>
      </section>
    </div>
  </dialog>`;

export interface TransferHost {
  /** The live camera makes way for the scanner (true), and may come back (false). */
  holdCamera(hold: boolean): void;
  /** Takes over a received tour and says how it went. */
  takeTour(tour: SharedTour): Promise<string>;
  /** Takes over received own targets and says how it went. */
  takeTargets(targets: SharedTarget[]): string;
  /** A file picked in the scanner: a GPX tour or a file of own targets (reports itself). */
  importFile(file: File): void;
  /** A message after the dialog closed: in the live view a hint, on the start page the tour line. */
  report(text: string): void;
}

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** „auf etwa 6 m genau“ */
function exactness(tolerance: number): string {
  return `auf etwa ${formatNumber(tolerance)} m genau`;
}

function countTargets(n: number): string {
  return n === 1 ? '1 Ziel' : `${formatNumber(n)} Ziele`;
}

interface SendOptions {
  kind: string;
  title: string;
  qr: { prefix: string; code: string } | null;
  qrNote: string;
  detail: string;
  link: string | null;
  linkTitle: string;
  file: () => File;
  fileLabel: string;
  fileDone: (name: string, shared: boolean) => string;
  privacy: string;
}

export class TransferUi {
  private readonly dialog = byId<HTMLDialogElement>('transfer');
  private readonly video = byId<HTMLVideoElement>('transfer-video');
  private readonly scanner = new QrScanner();
  private stream: MediaStream | null = null;
  private holding = false;
  private sending: SendOptions | null = null;
  private received: SharedContent | null = null;
  /** The last code that was not from BergFuchs (said once, not every frame). */
  private foreign = '';
  private scanToken = 0;

  constructor(private readonly host: TransferHost) {
    byId('transfer-close').addEventListener('click', () => this.close());
    this.dialog.addEventListener('click', (event) => {
      if (event.target === this.dialog) this.close();
    });
    // Escape, the back gesture on Android, or close(): the camera goes off in every case.
    this.dialog.addEventListener('close', () => this.cleanUp());
    byId('transfer-link').addEventListener('click', () => void this.shareLink());
    byId('transfer-file').addEventListener('click', () => void this.shareFile());
    byId('transfer-image').addEventListener('click', () => byId<HTMLInputElement>('transfer-image-input').click());
    byId('transfer-pick-file').addEventListener('click', () => byId<HTMLInputElement>('transfer-file-input').click());
    byId<HTMLInputElement>('transfer-image-input').addEventListener('change', (event) => void this.readImage(event.target as HTMLInputElement));
    byId<HTMLInputElement>('transfer-file-input').addEventListener('change', (event) => {
      const input = event.target as HTMLInputElement;
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      this.close();
      this.host.importFile(file);
    });
    byId('transfer-paste').addEventListener('submit', (event) => {
      event.preventDefault();
      const input = byId<HTMLInputElement>('transfer-paste-input');
      if (!this.offer(input.value, false)) this.scanStatus(input.value.trim() ? 'In diesem Text steht kein vollständiger BergFuchs-Link. Vielleicht wurde er beim Kopieren abgeschnitten.' : 'Füge zuerst einen Link ein.');
    });
    byId('transfer-accept').addEventListener('click', () => void this.accept());
    byId('transfer-reject').addEventListener('click', () => this.close());
  }

  get open(): boolean {
    return this.dialog.open;
  }

  private show(view: 'send' | 'scan' | 'confirm', kind: string, title: string): void {
    for (const name of ['send', 'scan', 'confirm']) byId(`transfer-${name}`).hidden = name !== view;
    byId('transfer-kind').textContent = kind;
    byId('transfer-title').textContent = title;
    this.dialog.classList.toggle('scanning', view === 'scan');
    if (!this.dialog.open) this.dialog.showModal();
    this.dialog.querySelector('.transfer-body')!.scrollTop = 0;
  }

  close(): void {
    if (this.dialog.open) this.dialog.close();
    else this.cleanUp();
  }

  private cleanUp(): void {
    this.stopCamera();
    this.sending = null;
    this.received = null;
  }

  // ---------- passing on ----------

  /** The tour as QR code, link and GPX file. */
  sendTour(tour: Tour): void {
    const base = appBase(location.href);
    const qr = tourCode(tour, qrBytes(linkPrefix(base, 'tour')));
    const link = tourCode(tour, LINK_BYTES);
    const summary = tourSummary(new TourGeometry(tour.points));
    this.send({
      kind: 'Tour weitergeben',
      title: tour.name,
      qr: qr ? { prefix: linkPrefix(base, 'tour'), code: qr.code } : null,
      qrNote: qr
        ? 'Mit der Kamera des anderen Handys scannen. Liegt BergFuchs dort auf dem Home-Bildschirm, besser in BergFuchs selbst: Touren → „QR-Code scannen“.'
        : link ? 'Für einen QR-Code ist die Tour zu lang. Schick den Link oder die GPX-Datei.' : 'Für einen QR-Code und einen Link ist die Tour zu lang. Schick die GPX-Datei.',
      detail: [summary, qr ? `im QR-Code ${formatNumber(qr.points)} Punkte, ${exactness(qr.tolerance)}` : '', link && (!qr || link.tolerance < qr.tolerance) ? `im Link ${formatNumber(link.points)} Punkte, ${exactness(link.tolerance)}` : ''].filter(Boolean).join(' · '),
      link: link ? `${linkPrefix(base, 'tour')}${link.code}` : null,
      linkTitle: `BergFuchs: Tour „${tour.name}“`,
      file: () => new File([writeGpx(tour.name, tour.points)], gpxFileName(tour.name), { type: 'application/gpx+xml' }),
      fileLabel: 'Als GPX-Datei',
      fileDone: (name, shared) => `${shared ? 'Übergeben' : `Als „${name}“ gespeichert`}. Auf dem anderen Gerät: Touren → „GPX-Datei laden“. Die Datei enthält die ganze Tour.`,
      privacy: 'Die Tour steckt im Link selbst, hinter dem „#“. Diesen Teil schickt der Browser an keinen Server, auch nicht an BergFuchs.',
    });
  }

  /** Own targets as QR code, link and file. */
  sendTargets(targets: OwnTarget[]): void {
    const base = appBase(location.href);
    const qr = targetCode(targets, qrBytes(linkPrefix(base, 'targets')));
    const link = qr ?? targetCode(targets, LINK_BYTES);
    this.send({
      kind: 'Eigene Ziele weitergeben',
      title: countTargets(targets.length),
      qr: qr ? { prefix: linkPrefix(base, 'targets'), code: qr.code } : null,
      qrNote: qr
        ? 'Mit der Kamera des anderen Handys scannen, oder in BergFuchs: Suche → Eigene Ziele „Empfangen“.'
        : link ? 'Für einen QR-Code sind es zu viele Ziele. Schick den Link oder die Datei.' : 'Für einen QR-Code und einen Link sind es zu viele Ziele. Schick die Datei.',
      detail: targets.slice(0, 6).map((target) => target.name).join(' · ') + (targets.length > 6 ? ` und ${formatNumber(targets.length - 6)} weitere` : ''),
      link: link ? `${linkPrefix(base, 'targets')}${link.code}` : null,
      linkTitle: `BergFuchs: ${countTargets(targets.length)}`,
      file: () => new File([serializeOwnTargets(targets)], `bergfuchs-ziele-${fileStamp()}.json`, { type: 'application/json' }),
      fileLabel: 'Als Datei',
      fileDone: (name, shared) => `${shared ? 'Übergeben' : `Als „${name}“ gespeichert`}. Auf dem anderen Gerät: Suche → Eigene Ziele „Empfangen“ → „Datei wählen“.`,
      privacy: 'Die Ziele stecken im Link selbst, hinter dem „#“. Diesen Teil schickt der Browser an keinen Server, auch nicht an BergFuchs.',
    });
  }

  private send(options: SendOptions): void {
    this.stopCamera();
    this.sending = options;
    this.show('send', options.kind, options.title);
    const box = byId('transfer-qr-box');
    box.hidden = !options.qr;
    byId('transfer-qr-note').textContent = options.qrNote;
    byId('transfer-detail').textContent = options.detail;
    byId('transfer-privacy').textContent = options.link ? options.privacy : '';
    byId('transfer-send-status').textContent = '';
    const linkText = byId<HTMLInputElement>('transfer-link-text');
    linkText.hidden = true;
    linkText.value = '';
    const linkButton = byId<HTMLButtonElement>('transfer-link');
    linkButton.hidden = !options.link;
    linkButton.textContent = typeof navigator.share === 'function' ? 'Link teilen' : 'Link kopieren';
    linkButton.classList.toggle('transfer-primary', !options.qr);
    byId('transfer-file').textContent = options.fileLabel;
    // Never the previous code while the new one is built: an empty white box until it is drawn.
    const canvas = byId<HTMLCanvasElement>('transfer-qr');
    canvas.width = 1;
    canvas.height = 1;
    delete canvas.dataset.version;
    if (options.qr) {
      const { prefix, code } = options.qr;
      void qrMatrix(prefix, code).then((matrix) => {
        if (this.sending !== options) return;
        drawQr(canvas, matrix);
        canvas.dataset.version = String(matrix.version);
      }).catch(() => {
        if (this.sending !== options) return;
        box.hidden = true;
        byId('transfer-qr-note').textContent = 'Der QR-Code ließ sich nicht erzeugen. Schick den Link oder die Datei.';
      });
    }
  }

  private async shareLink(): Promise<void> {
    const options = this.sending;
    if (!options?.link) return;
    const status = byId('transfer-send-status');
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: options.linkTitle, url: options.link });
        status.textContent = 'Link übergeben.';
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(options.link);
      status.textContent = 'Link kopiert. Füge ihn in eine Nachricht ein.';
    } catch {
      const text = byId<HTMLInputElement>('transfer-link-text');
      text.value = options.link;
      text.hidden = false;
      text.select();
      status.textContent = 'Kopiere den Link aus dem Feld.';
    }
  }

  private async shareFile(): Promise<void> {
    const options = this.sending;
    if (!options) return;
    const file = options.file();
    const result = await shareOrDownload(file, options.linkTitle);
    if (result === 'cancelled' || this.sending !== options) return;
    byId('transfer-send-status').textContent = options.fileDone(file.name, result === 'shared');
  }

  /**
   * The question the other device asks when the link of `tour` arrives (the film shows it on this
   * one, without camera or network).
   */
  showReceived(tour: Tour): boolean {
    const link = tourCode(tour, LINK_BYTES);
    return link ? this.offer(`${linkPrefix(appBase(location.href), 'tour')}${link.code}`, false) : false;
  }

  // ---------- receiving ----------

  /** Opens the scanner: camera, picture, file or pasted link. */
  scan(): void {
    this.sending = null;
    this.received = null;
    this.foreign = '';
    byId<HTMLInputElement>('transfer-paste-input').value = '';
    this.show('scan', 'Empfangen', 'QR-Code scannen');
    prepareReader();
    void this.startCamera();
  }

  private scanStatus(text: string): void {
    byId('transfer-scan-status').textContent = text;
  }

  private async startCamera(): Promise<void> {
    const token = ++this.scanToken;
    this.scanStatus('Kamera startet …');
    byId('transfer-video-box').hidden = false;
    if (!this.holding) {
      this.holding = true;
      this.host.holdCamera(true);
    }
    try {
      const stream = await startScanCamera(this.video);
      if (token !== this.scanToken) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      this.scanStatus('Halte die Kamera auf den QR-Code.');
      this.scanner.start(this.video, (text) => this.onScanned(text));
    } catch (error) {
      if (token !== this.scanToken) return;
      // Without a picture the black box only takes room from the other ways in.
      byId('transfer-video-box').hidden = true;
      const denied = error instanceof DOMException && error.name === 'NotAllowedError';
      this.scanStatus(denied
        ? 'Die Kamera ist für BergFuchs gesperrt. Du kannst ein Bild mit dem Code wählen oder den Link einfügen.'
        : 'Die Kamera ließ sich nicht starten. Du kannst ein Bild mit dem Code wählen oder den Link einfügen.');
    }
  }

  private stopCamera(): void {
    this.scanToken += 1;
    this.scanner.stop();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.video.srcObject = null;
    if (this.holding) {
      this.holding = false;
      this.host.holdCamera(false);
    }
  }

  private onScanned(text: string): boolean {
    if (this.offer(text, false)) return true;
    if (text !== this.foreign) {
      this.foreign = text;
      this.scanStatus('Das ist kein QR-Code von BergFuchs. Halte die Kamera auf den Code einer Tour oder eigener Ziele.');
    }
    return false;
  }

  private async readImage(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.scanStatus('Lese das Bild …');
    try {
      const bitmap = await createImageBitmap(file);
      const texts = await readQrImage(bitmap);
      bitmap.close();
      if (texts.some((text) => this.offer(text, false))) return;
      this.scanStatus(texts.length ? 'Der Code auf dem Bild ist nicht von BergFuchs.' : 'Auf dem Bild ist kein QR-Code zu erkennen. Nimm einen Ausschnitt, auf dem der Code groß und scharf ist.');
    } catch {
      this.scanStatus('Das Bild ließ sich nicht lesen.');
    }
  }

  /**
   * Shows what a link or code carries and asks before taking it over. False if the text holds
   * nothing readable from BergFuchs. `fromOutside`: opened as a link, not scanned in the app.
   */
  offer(text: string, fromOutside: boolean): boolean {
    const content = readShared(text);
    if (!content) return false;
    this.stopCamera();
    this.received = content;
    if (content.kind === 'tour') {
      const geometry = new TourGeometry(content.tour.points);
      this.show('confirm', 'Tour empfangen', content.tour.name || 'Tour ohne Namen');
      byId('transfer-summary').textContent = `${tourSummary(geometry)}. Übernehmen legt sie zu deinen Touren und zeigt sie an.`;
      const profile = byId('transfer-profile');
      profile.innerHTML = drawTourProfile(geometry, null);
      profile.toggleAttribute('hidden', !geometry.hasHeights);
      byId('transfer-targets').hidden = true;
    } else {
      this.show('confirm', 'Eigene Ziele empfangen', countTargets(content.targets.length));
      byId('transfer-summary').textContent = 'Übernehmen legt sie zu deinen eigenen Zielen. Schon vorhandene bleiben, wie sie sind.';
      byId('transfer-profile').toggleAttribute('hidden', true);
      const list = byId('transfer-targets');
      list.hidden = false;
      list.replaceChildren(...content.targets.slice(0, 12).map((target) => {
        const item = document.createElement('li');
        item.textContent = `${target.name} · ${formatNumber(target.ele)} m`;
        return item;
      }));
      if (content.targets.length > 12) {
        const more = document.createElement('li');
        more.textContent = `und ${formatNumber(content.targets.length - 12)} weitere`;
        list.append(more);
      }
    }
    byId('transfer-ios').hidden = !(fromOutside && isIos() && !isStandalone());
    return true;
  }

  private async accept(): Promise<void> {
    const content = this.received;
    if (!content) return;
    this.close();
    try {
      const message = content.kind === 'tour' ? await this.host.takeTour(content.tour) : this.host.takeTargets(content.targets);
      this.host.report(message);
    } catch (error) {
      this.host.report(error instanceof Error ? error.message : 'Die Tour ließ sich nicht übernehmen.');
    }
  }
}
