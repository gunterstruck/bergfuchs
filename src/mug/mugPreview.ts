/**
 * Interaktive 3D-Tasse auf der Startseiten-Tourkarte, schon bevor das Tassen-Studio geöffnet wird.
 * Lädt three.js erst über scene3d/mugScene, sobald die Tasse ins Bild kommt, zeigt standardmäßig
 * die echte Landschaft hinter der Tour (oder eine gespeicherte Konfiguration aus dem Studio) und
 * bietet direktes Vollbild im Viewport mit 2-Finger-Zoom (ohne Browser-Fullscreen-API).
 */
import type { SavedMugDraft } from '../memories/drafts';
import type { TimeProfile } from '../tour/timeProfile';
import { TourGeometry, type TourPoint } from '../tour/tour';
import { defaultDesign, drawMugArt, mugFacts, type GroundPicture, type MugDesign } from './mugArt';
import { MUG_FORMATS, type MugFormat } from './mugFormats';
import type { MugLightMood } from './mugGround';
import { routeTurn, ZOOM_RANGE, zoomStep } from './mugMotion';

type MugScene = import('../scene3d/mugScene').MugScene;

/** Ausgangswinkel: zeigt links die Karte und rechts den Titel der Tour. */
export const PREVIEW_TURN_OFFSET = -0.32;

const HINT_DEFAULT = '↻ Ziehen zum Drehen';
const HINT_FULL = 'Ziehen dreht · zwei Finger zoomen';

export function previewInitialTurn(format: MugFormat = 'panorama'): number {
  const spec = MUG_FORMATS[format];
  return format === 'panorama' ? routeTurn(spec) + PREVIEW_TURN_OFFSET : routeTurn(spec);
}

export interface MugPreviewTour {
  id: string;
  name: string;
  points: readonly TourPoint[];
  times?: TimeProfile | null;
}

export interface MugPreviewHost {
  /** Aktive geladene GPX-Tour, oder null wenn keine aktiv ist. */
  activeTour(): MugPreviewTour | null;
  /** Gespeicherte Tassen-Konfiguration für die aktive Tour. */
  savedMug?(): Promise<SavedMugDraft | null> | SavedMugDraft | null;
  /** Rendert die echte Landschaft hinter der Route (geteilt mit der Tourenkarte, ohne doppeltes Laden). */
  renderGround?(tour: MugPreviewTour, format: MugFormat, mood: MugLightMood): Promise<GroundPicture | null>;
  /** Höhen aus dem Geländemodell, falls eine eigene GPX-Datei keine enthält. */
  terrainHeights?(points: readonly TourPoint[]): Promise<number[] | null>;
  /** Ob die Startseite gerade sichtbar und nicht durch Kamera, Flug oder Studio überdeckt ist. */
  canRender(): boolean;
}

export interface MugPreviewHandle {
  /** Aktualisiert das Druckbild (bei neuer Tour oder nach Änderungen im Studio). */
  updateTour(force?: boolean): void;
  /** Pausiert oder setzt die 3D-Darstellung fort (z. B. beim Öffnen/Schließen von Flug oder Studio). */
  syncActive(): void;
  /** Schließt eine eventuell offene Vollbildansicht der Startseiten-Tasse und wartet auf ausstehendes history.back(). */
  exitFullscreen(): Promise<void>;
  dispose(): void;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Bild fehlt: ${url}`));
    img.src = url;
  });
}

async function drawBlob(target: HTMLCanvasElement, blob: Blob): Promise<void> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    target.width = img.naturalWidth;
    target.height = img.naturalHeight;
    target.getContext('2d')!.drawImage(img, 0, 0);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Macht die Tasse in `figure` drehbar und direkt im Vollbild vergrößerbar: zeigt eine gespeicherte
 * Studio-Konfiguration oder die eigene Tour mit echter Landschaft dahinter.
 */
export async function mountMugPreview(figure: HTMLElement, host: MugPreviewHost): Promise<MugPreviewHandle | null> {
  const canvas = figure.querySelector<HTMLCanvasElement>('.tasse-canvas');
  if (!canvas) return null;

  const tools = figure.querySelector<HTMLElement>('.tasse-tools');
  const fullButton = figure.querySelector<HTMLButtonElement>('.tasse-full');
  const zoomButtons = [...figure.querySelectorAll<HTMLButtonElement>('.tasse-zoom')];
  const hint = figure.querySelector<HTMLElement>('.tasse-dreh-hinweis');

  const art = document.createElement('canvas');
  let scene: MugScene | null = null;
  let currentFormat: MugFormat = 'panorama';
  let disposed = false;
  let inView = true;
  let full = false;
  let skipPop = false;
  let pendingBack: Promise<void> | null = null;
  let resolveBack: (() => void) | null = null;
  let renderedKey: string | null = null;
  let generation = 0;

  const syncActive = (): void => {
    if (!scene || disposed) return;
    scene.setActive(Boolean(host.activeTour()) && (inView || full) && !document.hidden && host.canRender());
  };

  const renderZoom = (zoom: number): void => {
    for (const button of zoomButtons) {
      button.disabled = button.dataset.zoom === 'in' ? zoom >= ZOOM_RANGE.max - 0.01 : zoom <= ZOOM_RANGE.min + 0.01;
    }
  };

  const setFull = (on: boolean, popped = false): void => {
    if (on === full || disposed) return;
    if (on && !scene) return;
    full = on;
    figure.classList.toggle('is-full', on);
    if (fullButton) {
      fullButton.setAttribute('aria-pressed', String(on));
      fullButton.setAttribute('aria-label', on ? 'Vollbild beenden' : 'Tasse im Vollbild zeigen');
      fullButton.title = on ? 'Vollbild beenden' : 'Vollbild';
    }
    for (const button of zoomButtons) button.hidden = !on;
    if (hint) hint.textContent = on ? HINT_FULL : HINT_DEFAULT;
    scene?.setZoomable(on);
    renderZoom(1);
    syncActive();
    if (on) {
      history.pushState({ ...(history.state as object | null), mugPreviewFull: true }, '');
      canvas.focus({ preventScroll: true });
    } else {
      if (!popped && (history.state as { mugPreviewFull?: boolean } | null)?.mugPreviewFull) {
        skipPop = true;
        pendingBack = new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            window.clearTimeout(timer);
            if (resolveBack === finish) resolveBack = null;
            pendingBack = null;
            resolve();
          };
          const timer = window.setTimeout(finish, 250);
          resolveBack = finish;
        });
        history.back();
      }
      fullButton?.focus({ preventScroll: true });
    }
  };

  const applyToScene = (format: MugFormat): void => {
    if (!scene) {
      currentFormat = format;
      return;
    }
    if (format !== currentFormat) {
      currentFormat = format;
      scene.setFormat(MUG_FORMATS[format], art);
    } else {
      scene.setArt(art);
    }
  };

  const drawTour = async (tour: MugPreviewTour | null, token: number, force = false): Promise<boolean> => {
    if (!tour) {
      renderedKey = null;
      if (full) setFull(false);
      syncActive();
      return false;
    }
    const saved = await Promise.resolve(host.savedMug?.() ?? null).catch(() => null);
    if (disposed || token !== generation) return false;

    const format: MugFormat = saved?.design?.format && saved.design.format in MUG_FORMATS ? saved.design.format : 'panorama';
    const key = `tour:${tour.id}|${format}|${saved?.print ? saved.print.size : 0}|${saved ? JSON.stringify(saved.design) : ''}`;
    if (!force && renderedKey === key && art.width > 0) return true;

    if (saved?.print) {
      await drawBlob(art, saved.print);
      if (disposed || token !== generation) return false;
      renderedKey = key;
      applyToScene(format);
      syncActive();
      return true;
    }

    let currentTour = tour;
    let geometry = new TourGeometry(currentTour.points);
    let facts = mugFacts(currentTour, geometry);
    const baseDesign = defaultDesign(currentTour, facts);
    const design: MugDesign = saved?.design ? { ...baseDesign, ...saved.design } : baseDesign;
    let photoCanvas: HTMLCanvasElement | null = null;
    if (saved?.photo?.blob) {
      photoCanvas = document.createElement('canvas');
      await drawBlob(photoCanvas, saved.photo.blob).catch(() => { photoCanvas = null; });
      if (disposed || token !== generation) return false;
    }

    let ground: GroundPicture | null = null;
    const redraw = (): void => {
      if (disposed || token !== generation) return;
      drawMugArt(art, currentTour, design, photoCanvas, geometry, facts, ground);
      applyToScene(design.format);
      syncActive();
    };

    // Sofort erste 3D-Ansicht zeichnen, dann Höhen & echte Landschaft nahtlos nachladen.
    renderedKey = key;
    redraw();

    if (!geometry.hasHeights && host.terrainHeights && currentTour.points.length >= 2) {
      void host.terrainHeights(currentTour.points).then((heights) => {
        if (disposed || token !== generation || !heights || heights.length !== currentTour.points.length) return;
        if (heights.some((h) => !Number.isFinite(h))) return;
        currentTour = {
          ...currentTour,
          points: currentTour.points.map((point, i) => ({ ...point, ele: Math.round(heights[i] * 10) / 10 })),
        };
        geometry = new TourGeometry(currentTour.points);
        facts = mugFacts(currentTour, geometry);
        redraw();
      }).catch(() => undefined);
    }

    if (design.ground !== 'lines' && host.renderGround) {
      const mood = design.ground as MugLightMood;
      void host.renderGround(currentTour, design.format, mood).then((picture) => {
        if (disposed || token !== generation || !picture) return;
        ground = picture;
        redraw();
      }).catch(() => undefined);
    }

    return true;
  };

  try {
    const token = ++generation;
    const [ok, { MugScene }] = await Promise.all([
      drawTour(host.activeTour(), token),
      import('../scene3d/mugScene'),
    ]);
    if (disposed || !ok) return null;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    scene = new MugScene({
      canvas,
      art,
      spec: MUG_FORMATS[currentFormat],
      reducedMotion,
      skipEntrance: true,
      initialTurn: previewInitialTurn(currentFormat),
      onZoom: (zoom) => renderZoom(zoom),
      onInteract: () => figure.classList.add('is-gedreht'),
    });
  } catch {
    return null;
  }

  canvas.tabIndex = 0;
  canvas.removeAttribute('aria-hidden');
  figure.classList.add('is-3d');
  if (tools) tools.hidden = false;

  const onFullClick = (): void => setFull(!full);
  fullButton?.addEventListener('click', onFullClick);

  const zoomHandlers: Array<[HTMLButtonElement, () => void]> = zoomButtons.map((button) => {
    const fn = (): void => {
      if (!scene) return;
      scene.setZoom(zoomStep(scene.zoomLevel, button.dataset.zoom === 'in' ? 1 : -1));
    };
    button.addEventListener('click', fn);
    return [button, fn];
  });

  const onKeyDown = (event: KeyboardEvent): void => {
    if (full && event.key === 'Escape') {
      event.preventDefault();
      setFull(false);
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const onPopState = (): void => {
    if (skipPop) {
      skipPop = false;
      resolveBack?.();
      return;
    }
    if (full) setFull(false, true);
  };
  window.addEventListener('popstate', onPopState);

  const observer = typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver((entries) => {
      inView = entries.some((entry) => entry.isIntersecting);
      syncActive();
    }, { threshold: 0.01 })
    : null;
  observer?.observe(figure);

  const onVisibility = (): void => syncActive();
  document.addEventListener('visibilitychange', onVisibility);
  syncActive();

  return {
    updateTour(force = false) {
      if (disposed) return;
      const token = ++generation;
      void drawTour(host.activeTour(), token, force);
    },
    syncActive,
    exitFullscreen() {
      if (full) setFull(false);
      return pendingBack ?? Promise.resolve();
    },
    dispose() {
      if (disposed) return;
      if (full) setFull(false, true);
      resolveBack?.();
      disposed = true;
      generation += 1;
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('popstate', onPopState);
      fullButton?.removeEventListener('click', onFullClick);
      for (const [button, fn] of zoomHandlers) button.removeEventListener('click', fn);
      scene?.dispose();
      scene = null;
      if (tools) tools.hidden = true;
      figure.classList.remove('is-3d', 'is-gedreht', 'is-full');
      canvas.tabIndex = -1;
      canvas.setAttribute('aria-hidden', 'true');
    },
  };
}
