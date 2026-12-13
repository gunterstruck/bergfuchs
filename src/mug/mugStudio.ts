/**
 * „Tassen-Studio“: the loaded tour as a print for a mug. The print is drawn on the device (mugArt),
 * shown on a mug in 3D (scene3d/mugScene, loaded only now) or as a flat sheet, saved as a PNG with
 * 300 DPI, and the button below leads to the shop where one uploads it oneself. BergFuchs uploads
 * nothing; there is no shop and no account here.
 */
import './mugStudio.css';
import { downloadFile, shareOrDownload } from '../app/shareFile';
import { TourGeometry, type TourPoint } from '../tour/tour';
import type { TimeProfile } from '../tour/timeProfile';
import { formatNumber } from '../ui/describe';
import {
  dateHint, defaultDesign, drawGuides, drawMugArt, MUG_BACKGROUNDS, mugFacts, mugFileName, mugLayout, routeFit, TRACK_COLORS,
  type GroundPicture, type MugBackground, type MugDesign, type MugFacts, type MugTour,
} from './mugArt';
import { MUG_GROUNDS, type MugGround, type MugLightMood } from './mugGround';
import { MUG_DPI, MUG_FORMATS, pixelLabel, SHOPS, shopLink, sizeLabel, type MugFormat } from './mugFormats';
import { routeTurn, ZOOM_RANGE, zoomStep } from './mugMotion';
import { pngWithDpi } from './png';
import { IN_AREA } from '../terrain/coverageArea';

type MugScene = import('../scene3d/mugScene').MugScene;
type MugLandscape = import('../scene3d/mugLandscape').MugLandscape;

export interface MugStudioTour {
  name: string;
  points: readonly TourPoint[];
  times?: TimeProfile | null;
}

export interface MugStudioSaved {
  design: MugDesign;
  photo: { canvas: HTMLCanvasElement; name: string } | null;
  /** Current 2D print canvas (null while a chosen landscape ground is still loading). */
  art: HTMLCanvasElement | null;
}

export interface MugStudioHost {
  /** Heights of the terrain under the points, for a tour whose file has none (null: not available). */
  terrainHeights?(points: readonly TourPoint[]): Promise<number[] | null>;
  /** Previously saved mug configuration for this tour, restored on open. */
  initialDesign?: Partial<MugDesign> | null;
  /** Previously chosen photo for the mug polaroid, restored on open. */
  initialPhoto?: { canvas: HTMLCanvasElement; name: string } | null;
  /** Persists the current configuration so returning to the start page keeps every change. */
  onSaveDraft?(state: MugStudioSaved): void;
  /** Called once the studio dialog has closed and released its 3D scene. */
  onClose?(): void;
}

const SHOP = SHOPS.cewe;

function formatOption(format: MugFormat, checked: boolean): string {
  const spec = MUG_FORMATS[format];
  return `<label class="mug-format"><input type="radio" name="mug-format" value="${format}"${checked ? ' checked' : ''} />`
    + `<span><strong>${spec.name}</strong><small>${sizeLabel(spec)} · ${spec.summary}</small></span></label>`;
}

/** Four corners: bigger (full screen) and, turned inwards, back. */
const FULL_ICON = '<svg class="mug-full-open" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>'
  + '<svg class="mug-full-close" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/></svg>';

const FULL_HINT = window.matchMedia?.('(pointer: coarse)').matches
  ? 'Ziehen dreht · zwei Finger zoomen'
  : 'Ziehen dreht · Mausrad zoomt';

const MARKUP = `
<div class="mug-box">
  <header class="mug-head">
    <button type="button" class="mug-back" aria-label="Tassen-Studio schließen">←</button>
    <div class="mug-head-text">
      <p class="mug-eyebrow">Tassen-Studio</p>
      <h2 id="mug-heading">Tour als Tasse</h2>
    </div>
  </header>
  <div class="mug-main">
    <section class="mug-stage" aria-label="Vorschau">
      <div class="mug-tabs" role="tablist" aria-label="Ansicht">
        <button type="button" role="tab" class="mug-tab" id="mug-tab-3d" aria-selected="true" aria-controls="mug-view-3d">3D-Tasse</button>
        <button type="button" role="tab" class="mug-tab" id="mug-tab-sheet" aria-selected="false" aria-controls="mug-view-sheet">Druckbogen</button>
      </div>
      <div class="mug-view mug-view-3d" id="mug-view-3d" role="tabpanel" aria-labelledby="mug-tab-3d">
        <canvas class="mug-canvas" tabindex="0" aria-label="Die Tasse in 3D. Ziehen oder die Pfeiltasten drehen sie."></canvas>
        <p class="mug-3d-status" role="status">Die Tasse wird vorbereitet …</p>
        <div class="mug-view-tools" hidden>
          <button type="button" class="mug-tool mug-zoom" data-zoom="out" aria-label="Weiter weg" hidden>−</button>
          <button type="button" class="mug-tool mug-zoom" data-zoom="in" aria-label="Näher heran" hidden>＋</button>
          <button type="button" class="mug-tool mug-full" aria-pressed="false" aria-label="Tasse im Vollbild zeigen" title="Vollbild">${FULL_ICON}</button>
        </div>
        <div class="mug-stage-foot">
          <span class="mug-drag-hint">Ziehen dreht die Tasse</span>
          <button type="button" class="mug-replay" aria-label="Den Auftritt der Tasse noch einmal zeigen">↻ Nochmal</button>
        </div>
      </div>
      <div class="mug-view mug-view-sheet" id="mug-view-sheet" role="tabpanel" aria-labelledby="mug-tab-sheet" hidden>
        <canvas class="mug-sheet" aria-label="Der Druckbogen, so wie er gespeichert wird"></canvas>
        <p class="mug-sheet-note" id="mug-sheet-note"></p>
      </div>
    </section>
    <div class="mug-panel">
      <fieldset class="mug-group">
        <legend>Tasse</legend>
        <div class="mug-formats">${formatOption('panorama', true)}${formatOption('emaille', false)}</div>
      </fieldset>
      <fieldset class="mug-group">
        <legend>Texte</legend>
        <label class="mug-field"><span>Titel</span><input type="text" id="mug-title" maxlength="48" autocomplete="off" /></label>
        <label class="mug-field"><span>Datum oder Untertitel</span><input type="text" id="mug-subtitle" maxlength="48" autocomplete="off" placeholder="z. B. 14. September 2026" aria-describedby="mug-date-hint" /></label>
        <p class="mug-small mug-date-hint" id="mug-date-hint" hidden></p>
        <label class="mug-field"><span>Notiz</span><input type="text" id="mug-note" maxlength="60" autocomplete="off" placeholder="z. B. Mit Lena am Gipfel" /></label>
      </fieldset>
      <fieldset class="mug-group">
        <legend>Farben</legend>
        <p class="mug-label" id="mug-bg-label">Hintergrund</p>
        <div class="mug-swatches" role="radiogroup" aria-labelledby="mug-bg-label" id="mug-backgrounds">${(Object.keys(MUG_BACKGROUNDS) as MugBackground[]).map((id) =>
    `<button type="button" role="radio" class="mug-swatch" data-background="${id}" aria-checked="false"><span class="mug-dot" style="background:${MUG_BACKGROUNDS[id].palette.bg}"></span>${MUG_BACKGROUNDS[id].label}</button>`).join('')}</div>
        <p class="mug-label" id="mug-track-label">Linie und Profil</p>
        <div class="mug-swatches" role="radiogroup" aria-labelledby="mug-track-label" id="mug-tracks">${TRACK_COLORS.map((color) =>
    `<button type="button" role="radio" class="mug-swatch" data-track="${color.id}" aria-checked="false"><span class="mug-dot" style="background:${color.color}"></span>${color.label}</button>`).join('')}</div>
      </fieldset>
      <fieldset class="mug-group">
        <legend>Karte unter der Route</legend>
        <div class="mug-swatches" role="radiogroup" aria-label="Karte unter der Route" id="mug-grounds">${(Object.keys(MUG_GROUNDS) as MugGround[]).map((id) =>
    `<button type="button" role="radio" class="mug-swatch" data-ground="${id}" aria-checked="false"><span class="mug-dot" style="background:${MUG_GROUNDS[id].swatch}"></span>${MUG_GROUNDS[id].label}</button>`).join('')}</div>
        <p class="mug-small">Die Landschaft der Tour von oben, wie im Tourflug: Höhen, Wald, Wiesen, Wasser und Wege, im Licht des Tages, der goldenen Stunde oder des Mondes. Sie wird beim ersten Wählen geladen.</p>
      </fieldset>
      <fieldset class="mug-group">
        <legend>Foto</legend>
        <div class="mug-photo-row">
          <button type="button" class="mug-photo-add">＋ Foto wählen</button>
          <div class="mug-photo" hidden>
            <canvas class="mug-photo-thumb" width="88" height="88" aria-hidden="true"></canvas>
            <span class="mug-photo-name"></span>
            <button type="button" class="mug-photo-remove">Entfernen</button>
          </div>
        </div>
        <input type="file" class="mug-photo-input" accept="image/*" hidden />
        <p class="mug-small">Statt des BergFuchs-Stempels als Polaroid auf der Tasse. Das Foto bleibt auf deinem Gerät.</p>
      </fieldset>
      <fieldset class="mug-group">
        <legend>Angaben</legend>
        <label class="mug-check"><input type="checkbox" id="mug-peak" /><span>Höchster Punkt mit Koordinaten<small id="mug-peak-hint"></small></span></label>
        <label class="mug-check"><input type="checkbox" id="mug-guides" checked /><span>Sicherheitsrand im Druckbogen zeigen<small>Nur in der Vorschau, nie in der Datei.</small></span></label>
      </fieldset>
      <section class="mug-export" aria-labelledby="mug-export-title">
        <h3 id="mug-export-title">So kommt sie auf die Tasse</h3>
        <ol class="mug-steps">
          <li>
            <button type="button" class="mug-save">Druckvorlage speichern (PNG)</button>
            <small class="mug-file" id="mug-file"></small>
          </li>
          <li>
            <a class="mug-shop" target="_blank" rel="noopener noreferrer" href="#"><span class="mug-shop-text"></span> ↗</a>
            <span class="mug-advert" hidden>Werbung</span>
            <small>Dort eine Tasse wählen und das gespeicherte Bild im Editor hochladen.</small>
          </li>
        </ol>
        <p class="mug-small">BergFuchs lädt nichts hoch und verkauft nichts: Das Bild entsteht auf deinem Gerät. Was du bei CEWE hochlädst, gilt dort. Die Maße folgen der bedruckbaren Fläche, die CEWE angibt (Panorama-Tasse 19 × 8 cm); wie das Bild sitzt, zeigt der Editor des Shops.</p>
      </section>
    </div>
  </div>
  <p class="mug-status" role="status" aria-live="polite"></p>
</div>`;

class MugStudio {
  readonly dialog: HTMLDialogElement;
  private tour: MugTour;
  private geometry: TourGeometry;
  private facts: MugFacts;
  private design: MugDesign;
  private photo: HTMLCanvasElement | null = null;
  private photoName = '';
  private dirty = false;
  private saveTimer = 0;
  private readonly art = document.createElement('canvas');
  private scene: MugScene | null = null;
  private sceneLoading: Promise<void> | null = null;
  private landscape: MugLandscape | null = null;
  private landscapeLoading: Promise<MugLandscape | null> | null = null;
  /** Pictures of the landscape by format and light, drawn once each. */
  private readonly groundPictures = new Map<string, HTMLCanvasElement>();
  private webgl: boolean | null = null;
  private view: '3d' | 'sheet' = '3d';
  /** The 3D mug fills the screen (and may come closer). */
  private full = false;
  /** Full screen has its own history entry: the back button leaves it, not the studio. */
  private skipPop = false;
  private fullLeftAt = -Infinity;
  private showGuides = true;
  private redraw = 0;
  private closed = false;
  private readonly reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  constructor(tour: MugStudioTour, private readonly host: MugStudioHost) {
    this.tour = { name: tour.name, points: tour.points, times: tour.times ?? null };
    this.geometry = new TourGeometry(this.tour.points);
    this.facts = mugFacts(this.tour, this.geometry);
    const base = defaultDesign(this.tour, this.facts);
    const saved = host.initialDesign;
    const savedGround = saved?.ground && saved.ground in MUG_GROUNDS ? saved.ground : base.ground;
    this.design = {
      format: saved?.format && saved.format in MUG_FORMATS ? saved.format : base.format,
      title: typeof saved?.title === 'string' ? saved.title : base.title,
      subtitle: typeof saved?.subtitle === 'string' ? saved.subtitle : base.subtitle,
      note: typeof saved?.note === 'string' ? saved.note : base.note,
      background: saved?.background && saved.background in MUG_BACKGROUNDS ? saved.background : base.background,
      track: saved?.track && TRACK_COLORS.some((c) => c.id === saved.track) ? saved.track : base.track,
      peak: typeof saved?.peak === 'boolean' ? saved.peak : base.peak,
      ground: 'lines',
    };

    const dialog = document.createElement('dialog');
    dialog.className = 'mug-studio';
    dialog.setAttribute('aria-labelledby', 'mug-heading');
    dialog.innerHTML = MARKUP;
    document.body.append(dialog);
    this.dialog = dialog;
    this.part('#mug-heading').textContent = this.tour.name;
    for (const radio of this.dialog.querySelectorAll<HTMLInputElement>('input[name="mug-format"]')) {
      radio.checked = radio.value === this.design.format;
    }
    this.input('#mug-title').value = this.design.title;
    this.input('#mug-subtitle').value = this.design.subtitle;
    this.input('#mug-note').value = this.design.note;
    this.input('#mug-peak').checked = this.design.peak;
    if (host.initialPhoto) this.applyPhoto(host.initialPhoto.canvas, host.initialPhoto.name);
    this.wire();
    this.renderDateHint();
    this.renderChoices();
    this.draw();
    dialog.addEventListener('close', () => this.dispose());
    dialog.showModal();
    history.pushState({ ...(history.state as object | null), mug: true }, '');
    void this.loadScene();
    void this.fillHeights();
    if (savedGround !== 'lines') void this.chooseGround(savedGround, false);
  }

  private part<T extends HTMLElement = HTMLElement>(selector: string): T {
    return this.dialog.querySelector<T>(selector)!;
  }

  private input(selector: string): HTMLInputElement {
    return this.part<HTMLInputElement>(selector);
  }

  private applyPhoto(copy: HTMLCanvasElement, name: string): void {
    this.photo = copy;
    this.photoName = name;
    const thumb = this.part<HTMLCanvasElement>('.mug-photo-thumb');
    const ctx = thumb.getContext('2d')!;
    const side = Math.min(copy.width, copy.height);
    ctx.clearRect(0, 0, thumb.width, thumb.height);
    ctx.drawImage(copy, (copy.width - side) / 2, (copy.height - side) / 2, side, side, 0, 0, thumb.width, thumb.height);
    this.part('.mug-photo-name').textContent = name;
    this.part('.mug-photo').hidden = false;
    this.part('.mug-photo-add').textContent = 'Anderes Foto';
  }

  private markDirty(): void {
    this.dirty = true;
    if (!this.host.onSaveDraft) return;
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = 0;
      this.flushDraft();
    }, 350);
  }

  private flushDraft(): void {
    if (!this.dirty || !this.host.onSaveDraft) return;
    const artReady = this.design.ground === 'lines' || Boolean(this.landscape);
    this.host.onSaveDraft({
      design: { ...this.design },
      photo: this.photo ? { canvas: this.photo, name: this.photoName } : null,
      art: artReady ? this.art : null,
    });
  }

  private wire(): void {
    this.part('.mug-back').addEventListener('click', () => this.close());
    for (const radio of this.dialog.querySelectorAll<HTMLInputElement>('input[name="mug-format"]')) {
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        this.design.format = radio.value as MugFormat;
        this.draw(true);
        this.markDirty();
      });
    }
    const text = (selector: string, key: 'title' | 'subtitle' | 'note') => {
      this.input(selector).addEventListener('input', (event) => {
        this.design[key] = (event.target as HTMLInputElement).value;
        this.schedule();
        this.markDirty();
      });
    };
    text('#mug-title', 'title');
    text('#mug-subtitle', 'subtitle');
    this.input('#mug-subtitle').addEventListener('input', () => this.renderDateHint());
    text('#mug-note', 'note');
    this.part('#mug-backgrounds').addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-background]');
      if (!button) return;
      this.design.background = button.dataset.background as MugBackground;
      this.renderChoices();
      this.schedule();
      this.markDirty();
    });
    this.part('#mug-grounds').addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-ground]');
      if (!button) return;
      void this.chooseGround(button.dataset.ground as MugGround);
    });
    this.part('#mug-tracks').addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-track]');
      if (!button) return;
      this.design.track = button.dataset.track!;
      this.renderChoices();
      this.schedule();
      this.markDirty();
    });
    this.input('#mug-peak').addEventListener('change', (event) => {
      this.design.peak = (event.target as HTMLInputElement).checked;
      this.schedule();
      this.markDirty();
    });
    this.input('#mug-guides').addEventListener('change', (event) => {
      this.showGuides = (event.target as HTMLInputElement).checked;
      this.drawSheet();
    });
    const fileInput = this.input('.mug-photo-input');
    this.part('.mug-photo-add').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (file) void this.takePhoto(file);
    });
    this.part('.mug-photo-remove').addEventListener('click', () => {
      this.photo = null;
      this.photoName = '';
      this.part('.mug-photo').hidden = true;
      this.part('.mug-photo-add').textContent = '＋ Foto wählen';
      this.setStatus('Foto entfernt: Der BergFuchs-Stempel ist wieder auf der Tasse.');
      this.draw();
      this.markDirty();
    });
    for (const tab of this.dialog.querySelectorAll<HTMLButtonElement>('.mug-tab')) {
      tab.addEventListener('click', () => this.showView(tab.id === 'mug-tab-3d' ? '3d' : 'sheet'));
    }
    this.part('.mug-replay').addEventListener('click', () => this.scene?.replay());
    this.part('.mug-full').addEventListener('click', () => this.setFull(!this.full));
    for (const button of this.dialog.querySelectorAll<HTMLButtonElement>('.mug-zoom')) {
      button.addEventListener('click', () => {
        if (!this.scene) return;
        this.scene.setZoom(zoomStep(this.scene.zoomLevel, button.dataset.zoom === 'in' ? 1 : -1));
      });
    }
    // Escape leaves full screen first, then the studio.
    this.dialog.addEventListener('cancel', (event) => {
      if (this.full || performance.now() - this.fullLeftAt < 600) {
        event.preventDefault();
        this.setFull(false);
      }
    });
    this.part('.mug-save').addEventListener('click', () => void this.save());
    const onPop = () => {
      if (this.skipPop) {
        this.skipPop = false;
        return;
      }
      if (this.full) {
        this.setFull(false, true);
        return;
      }
      if (this.dialog.open) this.dialog.close();
    };
    window.addEventListener('popstate', onPop);
    this.dialog.addEventListener('close', () => window.removeEventListener('popstate', onPop), { once: true });
  }

  /** Marks the chosen colours, format texts and the shop link. */
  private renderChoices(): void {
    for (const button of this.dialog.querySelectorAll<HTMLButtonElement>('[data-background]')) {
      button.setAttribute('aria-checked', String(button.dataset.background === this.design.background));
    }
    for (const button of this.dialog.querySelectorAll<HTMLButtonElement>('[data-track]')) {
      button.setAttribute('aria-checked', String(button.dataset.track === this.design.track));
    }
    for (const button of this.dialog.querySelectorAll<HTMLButtonElement>('[data-ground]')) {
      button.setAttribute('aria-checked', String(button.dataset.ground === this.design.ground));
    }
    const spec = MUG_FORMATS[this.design.format];
    this.part('#mug-file').textContent = `${pixelLabel(spec)} · ${MUG_DPI} DPI · ${sizeLabel(spec)} · RGB`;
    const link = shopLink(SHOP, this.design.format);
    const anchor = this.part<HTMLAnchorElement>('.mug-shop');
    anchor.href = link.href;
    this.part('.mug-shop-text').textContent = link.text;
    this.part('.mug-advert').hidden = !link.advert;
    const peak = this.facts.peak;
    const peakBox = this.input('#mug-peak');
    peakBox.disabled = !peak;
    this.part('#mug-peak-hint').textContent = peak
      ? `▲ ${formatNumber(peak.ele)} m · aus = nichts über den Ort auf der Tasse`
      : 'Die Tour hat keine Höhenangaben.';
    this.part('#mug-sheet-note').textContent = `${spec.name}: ${sizeLabel(spec)} bei ${MUG_DPI} DPI. Gestrichelt: Sicherheitsrand, nur in der Vorschau.`;
  }

  /** Draws again at the next frame (typing redraws once per frame, not per key). */
  private schedule(): void {
    if (this.redraw) return;
    this.redraw = requestAnimationFrame(() => {
      this.redraw = 0;
      this.draw();
    });
  }

  private draw(formatChanged = false): void {
    if (this.closed) return;
    if (this.redraw) {
      cancelAnimationFrame(this.redraw);
      this.redraw = 0;
    }
    drawMugArt(this.art, this.tour, this.design, this.photo, this.geometry, this.facts, this.groundPicture());
    this.renderChoices();
    this.drawSheet();
    if (!this.scene) return;
    if (formatChanged) this.scene.setFormat(MUG_FORMATS[this.design.format], this.art);
    else this.scene.setArt(this.art);
  }

  private drawSheet(): void {
    if (this.view !== 'sheet') return;
    const sheet = this.part<HTMLCanvasElement>('.mug-sheet');
    const scale = 0.5;
    sheet.width = Math.round(this.art.width * scale);
    sheet.height = Math.round(this.art.height * scale);
    const ctx = sheet.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.art, 0, 0, sheet.width, sheet.height);
    if (this.showGuides) drawGuides(ctx, mugLayout(this.design.format), scale);
  }

  private showView(view: '3d' | 'sheet'): void {
    this.view = view;
    this.part('#mug-view-3d').hidden = view !== '3d';
    this.part('#mug-view-sheet').hidden = view !== 'sheet';
    this.part('#mug-tab-3d').setAttribute('aria-selected', String(view === '3d'));
    this.part('#mug-tab-sheet').setAttribute('aria-selected', String(view === 'sheet'));
    this.scene?.setActive(view === '3d');
    if (view === 'sheet') this.drawSheet();
  }

  /** The landscape for the current format and light, drawn now if it is loaded and not yet drawn. */
  private groundPicture(): GroundPicture | null {
    const ground = this.design.ground;
    if (ground === 'lines' || !this.landscape) return null;
    const format = this.design.format;
    const key = `${format}|${ground}`;
    let image = this.groundPictures.get(key);
    if (!image) {
      const route = mugLayout(format).route;
      const fit = routeFit(this.tour.points, format, ground);
      try {
        image = this.landscape.draw({ width: route.width, height: route.height, at: (x, y) => fit.unproject(route.x + x, route.y + y) }, ground as MugLightMood);
      } catch {
        this.setStatus('Die Landschaft ließ sich auf diesem Gerät nicht zeichnen (3D-Grafik fehlt).');
        this.design.ground = 'lines';
        return null;
      }
      this.groundPictures.set(key, image);
    }
    return { image, credit: this.landscape.credit };
  }

  /** Whether this browser draws 3D (WebGL 2, as three.js needs): the landscapes are drawn with it. Asked once. */
  private canDraw3d(): boolean {
    if (this.webgl === null) {
      const gl = document.createElement('canvas').getContext('webgl2');
      this.webgl = Boolean(gl);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    }
    return this.webgl;
  }

  private async chooseGround(ground: MugGround, userAction = true): Promise<void> {
    if (ground === this.design.ground) return;
    if (ground === 'lines') {
      this.design.ground = ground;
      this.draw();
      if (userAction) {
        this.scene?.present(routeTurn(MUG_FORMATS[this.design.format]));
        this.markDirty();
      }
      return;
    }
    if (!this.canDraw3d()) {
      this.setStatus('Die Landschaft ließ sich auf diesem Gerät nicht zeichnen (3D-Grafik fehlt).');
      return;
    }
    this.design.ground = ground;
    this.renderChoices();
    if (!this.landscape) {
      this.setStatus('Die Landschaft wird geladen: Höhen, Landbedeckung und Wege um die Tour …');
      this.landscapeLoading ??= import('../scene3d/mugLandscape')
        .then(({ loadMugLandscape }) => loadMugLandscape(this.tour, () => this.closed))
        .catch(() => null);
      const landscape = await this.landscapeLoading;
      if (this.closed) {
        landscape?.dispose();
        return;
      }
      if (!landscape) {
        this.landscapeLoading = null;
        this.design.ground = 'lines';
        this.draw();
        this.setStatus(`Die Landschaft ließ sich nicht laden. Es gibt sie für Touren ${IN_AREA}; beim ersten Mal braucht sie Netz.`);
        return;
      }
      this.landscape = landscape;
      // Another light may have been chosen while it loaded: draw the one chosen last.
    }
    this.setStatus(`Karte unter der Route: ${MUG_GROUNDS[this.design.ground].label}.`);
    this.draw();
    if (userAction) {
      this.scene?.present(routeTurn(MUG_FORMATS[this.design.format]));
      this.markDirty();
    } else if (this.dirty) {
      this.markDirty();
    }
  }

  /**
   * The 3D mug over the whole viewport, with + and − and two-finger zoom; again: back to the studio.
   * Deliberately avoids the Browser Fullscreen API so Android Chrome never overlays its grey exit toast.
   * `popped`: the back button already took the history entry of full screen.
   */
  private setFull(on: boolean, popped = false): void {
    if (on === this.full) return;
    if (on && (!this.scene || this.view !== '3d')) return;
    this.full = on;
    const stage = this.part('#mug-view-3d');
    stage.classList.toggle('is-full', on);
    this.dialog.classList.toggle('mug-is-full', on);
    const button = this.part('.mug-full');
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', on ? 'Vollbild beenden' : 'Tasse im Vollbild zeigen');
    button.title = on ? 'Vollbild beenden' : 'Vollbild';
    for (const zoom of this.dialog.querySelectorAll<HTMLElement>('.mug-zoom')) zoom.hidden = !on;
    this.part('.mug-drag-hint').textContent = on ? FULL_HINT : 'Ziehen dreht die Tasse';
    this.scene?.setZoomable(on);
    this.renderZoom(1);
    if (on) {
      history.pushState({ ...(history.state as object | null), mugFull: true }, '');
      this.part<HTMLCanvasElement>('.mug-canvas').focus({ preventScroll: true });
    } else {
      this.fullLeftAt = performance.now();
      if (!popped && (history.state as { mugFull?: boolean } | null)?.mugFull) {
        this.skipPop = true;
        history.back();
      }
      button.focus({ preventScroll: true });
    }
  }

  /** Says under „Datum oder Untertitel“ that the date came from the tour file, so that it gets checked. */
  private renderDateHint(): void {
    const hint = this.part('#mug-date-hint');
    const text = dateHint(this.facts, this.design.subtitle);
    hint.hidden = !text;
    hint.textContent = text ?? '';
  }

  /** The + and − buttons as far as the zoom goes. */
  private renderZoom(zoom: number): void {
    for (const button of this.dialog.querySelectorAll<HTMLButtonElement>('.mug-zoom')) {
      button.disabled = button.dataset.zoom === 'in' ? zoom >= ZOOM_RANGE.max - 0.01 : zoom <= ZOOM_RANGE.min + 0.01;
    }
  }

  private async loadScene(): Promise<void> {
    const status = this.part('.mug-3d-status');
    this.sceneLoading ??= (async () => {
      try {
        const { MugScene } = await import('../scene3d/mugScene');
        if (this.closed) return;
        this.scene = new MugScene({
          canvas: this.part<HTMLCanvasElement>('.mug-canvas'),
          art: this.art,
          spec: MUG_FORMATS[this.design.format],
          reducedMotion: this.reducedMotion,
          onZoom: (zoom) => this.renderZoom(zoom),
        });
        status.hidden = true;
        // Full screen and zoom only once there is a mug to show.
        this.part('.mug-view-tools').hidden = false;
        this.scene.setActive(this.view === '3d');
      } catch {
        status.hidden = false;
        status.textContent = 'Die 3D-Tasse geht auf diesem Gerät nicht (ohne WebGL oder ohne Netz beim ersten Öffnen). Der Druckbogen zeigt das Bild.';
        this.part('.mug-stage-foot').hidden = true;
        this.part('.mug-view-tools').hidden = true;
        this.showView('sheet');
      }
    })();
    return this.sceneLoading;
  }

  /** A tour without heights in its file: the terrain under it, as on the computer view. */
  private async fillHeights(): Promise<void> {
    if (this.geometry.hasHeights || !this.host.terrainHeights || this.tour.points.length < 2) return;
    this.setStatus('Die Datei hat keine Höhen: Das Profil kommt aus dem Geländemodell …');
    try {
      const heights = await this.host.terrainHeights(this.tour.points);
      if (this.closed) return;
      if (!heights || heights.length !== this.tour.points.length || heights.some((h) => !Number.isFinite(h))) {
        this.setStatus('Die Datei hat keine Höhen, und das Geländemodell ist hier nicht verfügbar: Die Tasse zeigt die Strecke ohne Profil.');
        return;
      }
      this.tour = { ...this.tour, points: this.tour.points.map((point, i) => ({ ...point, ele: Math.round(heights[i] * 10) / 10 })) };
      this.geometry = new TourGeometry(this.tour.points);
      this.facts = mugFacts(this.tour, this.geometry);
      this.setStatus('Profil mit den Höhen des Geländemodells (die Datei hat keine).');
      this.draw();
    } catch {
      if (!this.closed) this.setStatus('Die Datei hat keine Höhen: Die Tasse zeigt die Strecke ohne Profil.');
    }
  }

  private async takePhoto(file: File): Promise<void> {
    this.setStatus('Foto wird gelesen …');
    try {
      const { readImageCopy } = await import('../scene3d/photos');
      const copy = await readImageCopy(file, 1_600);
      if (this.closed) return;
      this.applyPhoto(copy, file.name);
      this.draw();
      this.scene?.present();
      this.markDirty();
      this.setStatus('Foto auf der Tasse.');
    } catch (error) {
      this.setStatus(error instanceof Error && error.message ? error.message : 'Das Foto ließ sich nicht lesen.');
    }
  }

  private async save(): Promise<void> {
    const button = this.part<HTMLButtonElement>('.mug-save');
    button.disabled = true;
    try {
      this.draw();
      const blob = await new Promise<Blob | null>((resolve) => this.art.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('empty');
      const bytes = pngWithDpi(new Uint8Array(await blob.arrayBuffer()), MUG_DPI);
      const file = new File([bytes], mugFileName(this.design.title || this.tour.name), { type: 'image/png' });
      const size = `${formatNumber(file.size / 1e6, 1)} MB`;
      // On a phone the share sheet saves to the photos (where the shop's app finds it); on a computer a download.
      const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      let result: 'shared' | 'cancelled' | 'downloaded' = 'downloaded';
      if (touch) result = await shareOrDownload(file, 'Druckvorlage für die Tasse');
      else downloadFile(file);
      if (result === 'cancelled') this.setStatus('Nicht gespeichert.');
      else this.setStatus(`Gespeichert: ${file.name} (${size}). Jetzt bei CEWE hochladen.`);
      this.part('#mug-file').textContent = `${file.name} · ${size} · ${pixelLabel(MUG_FORMATS[this.design.format])} · ${MUG_DPI} DPI`;
    } catch {
      this.setStatus('Das Bild ließ sich nicht speichern.');
    } finally {
      button.disabled = false;
    }
  }

  private setStatus(text: string): void {
    this.part('.mug-status').textContent = text;
  }

  close(): void {
    if (this.dialog.open) this.dialog.close();
  }

  private dispose(): void {
    if (this.closed) return;
    if (this.redraw) {
      cancelAnimationFrame(this.redraw);
      this.redraw = 0;
      this.draw();
    }
    window.clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    this.flushDraft();
    this.closed = true;
    this.scene?.dispose();
    this.scene = null;
    this.landscape?.dispose();
    this.landscape = null;
    void this.landscapeLoading?.then((landscape) => landscape?.dispose());
    this.groundPictures.clear();
    this.dialog.remove();
    // Opened with its own history entry (and one more in full screen): leave them again (the back button already did).
    const state = history.state as { mug?: boolean; mugFull?: boolean } | null;
    if (state?.mugFull && !this.skipPop) history.go(-2);
    else if (state?.mug) history.back();
    if (current === this) current = null;
    this.host.onClose?.();
  }
}

let current: MugStudio | null = null;

/** Opens the studio for a tour (one at a time). */
export function openMugStudio(tour: MugStudioTour, host: MugStudioHost = {}): void {
  current?.close();
  current = new MugStudio(tour, host);
}

/** For the address bar and tests: whether the studio is open. */
export function mugStudioOpen(): boolean {
  return current !== null;
}
