/**
 * Lebendige Vorschau in der GPX-Tourkarte auf der Startseite (BergFuchs): echte Landschaft hinter
 * der GPX-Route, drehbare 3D-Tasse mit direktem Vollbild & dauerhaftem Entwurf (IndexedDB),
 * Endlosschleife für den eigenen Kurzfilm sowie App-Link-Teilen in der Kopfzeile.
 *
 * Lädt three.js/scene3d ausschließlich dynamisch (lazy.test.ts).
 */
import { getTourDraft, updateTourDraft, type SavedFilmDraft, type TourDraft } from '../memories/drafts';
import { mugLayout, routeFit, type GroundPicture } from '../mug/mugArt';
import type { MugFormat } from '../mug/mugFormats';
import type { MugLightMood } from '../mug/mugGround';
import { mountMugPreview, type MugPreviewHandle, type MugPreviewTour } from '../mug/mugPreview';
import type { MugStudioSaved } from '../mug/mugStudio';
import type { Tour, TourPoint } from '../tour/tour';
import { shareAppLink, shareOrDownload } from './shareFile';
import { formatFilmDuration, tourSvgProjection } from './tourPreviewMath';

type MugLandscape = import('../scene3d/mugLandscape').MugLandscape;

export interface LandingTourPreviewHost {
  activeTour(): Tour | null;
  hasCoverage(points: readonly TourPoint[]): Promise<boolean>;
  terrainHeights(points: readonly TourPoint[]): Promise<number[] | null>;
  canRenderLanding(): boolean;
  onOpenFilmModal(film: SavedFilmDraft, tour: Tour): void;
  onToast(text: string, duration?: number): void;
}

export interface LandingTourPreviewController {
  refresh(forceMug?: boolean): Promise<void>;
  syncMedia(): void;
  exitMugFullscreen(): void;
  openMug(tour: Tour): Promise<void>;
  saveFilm(tourId: string, film: { file: File; durationSeconds: number; poster: Blob | null; wide?: boolean }): Promise<void>;
  isStudioOpen(): boolean;
}

const DEFAULT_MUG_SUB = 'In 3D gestalten · Druckvorlage für CEWE';

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

function canvasFromBlob(blob: Blob): Promise<HTMLCanvasElement | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d')!.drawImage(img, 0, 0);
      resolve(canvas);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

function isNearViewport(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return false;
  return rect.bottom >= -200 && rect.top <= window.innerHeight + 200;
}

export function createLandingTourPreview(host: LandingTourPreviewHost): LandingTourPreviewController {
  const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

  const mapBg = byId<HTMLImageElement>('landing-tour-map-bg');
  const filmBox = byId('landing-tour-film');
  const filmOpenBtn = byId<HTMLButtonElement>('landing-tour-film-open');
  const filmLoop = byId<HTMLVideoElement>('landing-tour-film-loop');
  const filmDuration = byId('landing-tour-film-dauer');
  const filmShareBtn = byId<HTMLButtonElement>('landing-tour-film-share');
  const mugStage = byId('landing-tour-mug-stage');
  const mugSavedPill = byId('landing-tour-mug-saved');
  const mugSub = byId('landing-tour-mug-sub');
  const appShareBtn = document.getElementById('app-share');
  const landingToast = document.getElementById('landing-toast');

  const blobUrls = new Map<Blob, string>();
  const landscapeRequests = new Set<string>();
  let sharedLandscape: { tourId: string; promise: Promise<MugLandscape | null> } | null = null;
  let activeDraft: TourDraft | null = null;
  let activeFilm: SavedFilmDraft | null = null;
  let refreshGeneration = 0;
  let studioOpen = false;
  let mugPreview: MugPreviewHandle | null = null;
  let mugPreviewMount: Promise<void> | null = null;
  let mugFailed = false;
  let mugInView = false;
  let filmInView = true;
  let landingToastTimer = 0;

  function showLandingPill(text: string, duration = 2_800): void {
    if (!landingToast) {
      host.onToast(text, duration);
      return;
    }
    landingToast.textContent = text;
    landingToast.hidden = false;
    landingToast.classList.remove('leaving');
    window.clearTimeout(landingToastTimer);
    landingToastTimer = window.setTimeout(() => {
      landingToast.hidden = true;
    }, duration);
  }

  function useBlobUrl(blob: Blob): string {
    const existing = blobUrls.get(blob);
    if (existing) return existing;
    const url = URL.createObjectURL(blob);
    blobUrls.set(blob, url);
    return url;
  }

  function pruneUnusedBlobUrls(keep: Set<Blob>): void {
    for (const [blob, url] of blobUrls) {
      if (!keep.has(blob)) {
        URL.revokeObjectURL(url);
        blobUrls.delete(blob);
      }
    }
  }

  function canRunMedia(): boolean {
    return !studioOpen && !document.hidden && host.canRenderLanding();
  }

  function syncFilmLoop(): void {
    if (!activeFilm || filmBox.hidden || !filmLoop.getAttribute('src')) {
      filmLoop.pause();
      return;
    }
    if (canRunMedia() && filmInView) {
      void filmLoop.play().catch(() => undefined);
    } else {
      filmLoop.pause();
    }
  }

  function syncMedia(): void {
    mugPreview?.syncActive();
    syncFilmLoop();
  }

  function getTourLandscape(tour: MugPreviewTour): Promise<MugLandscape | null> {
    if (sharedLandscape?.tourId === tour.id) return sharedLandscape.promise;
    const previous = sharedLandscape;
    const promise = (async (): Promise<MugLandscape | null> => {
      if (!(await host.hasCoverage(tour.points).catch(() => false))) return null;
      const { loadMugLandscape } = await import('../scene3d/mugLandscape');
      return loadMugLandscape({ name: tour.name, points: tour.points }, () => host.activeTour()?.id !== tour.id);
    })().catch(() => null);
    sharedLandscape = { tourId: tour.id, promise };
    if (previous) void previous.promise.then((landscape) => landscape?.dispose());
    return promise;
  }

  async function renderMugGround(tour: MugPreviewTour, format: MugFormat, mood: MugLightMood): Promise<GroundPicture | null> {
    const landscape = await getTourLandscape(tour);
    if (!landscape || host.activeTour()?.id !== tour.id) return null;
    try {
      const route = mugLayout(format).route;
      const fit = routeFit(tour.points, format, mood);
      const image = landscape.draw(
        { width: route.width, height: route.height, at: (x, y) => fit.unproject(route.x + x, route.y + y) },
        mood,
      );
      return { image, credit: landscape.credit };
    } catch {
      return null;
    }
  }

  async function ensureRouteLandscape(tour: Tour): Promise<void> {
    if (landscapeRequests.has(tour.id)) return;
    landscapeRequests.add(tour.id);
    try {
      const landscape = await getTourLandscape(tour);
      if (!landscape || host.activeTour()?.id !== tour.id) return;
      const proj = tourSvgProjection(tour.points, 300, 160, 16);
      const canvas = landscape.draw(
        { width: 600, height: 320, at: (x, y) => proj.unproject(x / 2, y / 2) },
        'day',
      );
      const blob = await canvasToBlob(canvas, 'image/jpeg', 0.86);
      if (!blob) return;
      const updated = await updateTourDraft(tour.id, { routeLandscape: blob });
      if (host.activeTour()?.id === tour.id) {
        activeDraft = updated;
        applyDraftToDom(tour, updated);
      }
    } catch {
      // Ohne Netz, WebGL oder außerhalb der Abdeckung bleibt die klare SVG-Spur sichtbar.
    } finally {
      landscapeRequests.delete(tour.id);
    }
  }

  function ensureMugPreview(): void {
    if (mugPreview || mugPreviewMount || mugFailed) return;
    if (!host.activeTour()) return;
    mugPreviewMount = mountMugPreview(mugStage, {
      activeTour: () => host.activeTour(),
      savedMug: async () => {
        const tour = host.activeTour();
        if (!tour) return null;
        if (activeDraft?.id === tour.id) return activeDraft.mug ?? null;
        return (await getTourDraft(tour.id))?.mug ?? null;
      },
      renderGround: renderMugGround,
      terrainHeights: (points) => host.terrainHeights(points),
      canRender: () => canRunMedia(),
    }).then((handle) => {
      if (handle) {
        mugPreview = handle;
        mugStage.hidden = false;
        handle.syncActive();
      } else if (host.activeTour()) {
        mugFailed = true;
        mugStage.hidden = true;
      }
    }).finally(() => {
      mugPreviewMount = null;
    });
  }

  function applyDraftToDom(tour: Tour | null, draft: TourDraft | null): void {
    const keep = new Set<Blob>();
    if (!tour) {
      mapBg.hidden = true;
      mapBg.removeAttribute('src');
      activeFilm = null;
      filmBox.hidden = true;
      filmLoop.pause();
      filmLoop.removeAttribute('src');
      filmLoop.removeAttribute('poster');
      filmLoop.load();
      mugSavedPill.hidden = true;
      mugSub.textContent = DEFAULT_MUG_SUB;
      pruneUnusedBlobUrls(keep);
      return;
    }

    // B1: Echte Landschaft hinter der GPX-Route
    if (draft?.routeLandscape) {
      keep.add(draft.routeLandscape);
      const url = useBlobUrl(draft.routeLandscape);
      if (mapBg.getAttribute('src') !== url) mapBg.src = url;
      mapBg.hidden = false;
    } else {
      mapBg.hidden = true;
      mapBg.removeAttribute('src');
    }

    // B3: Inline-Kurzfilm in Endlosschleife
    const film = draft?.film ?? null;
    activeFilm = film;
    if (film) {
      keep.add(film.blob);
      const filmUrl = useBlobUrl(film.blob);
      if (film.poster) {
        keep.add(film.poster);
        const posterUrl = useBlobUrl(film.poster);
        if (filmLoop.getAttribute('poster') !== posterUrl) filmLoop.poster = posterUrl;
      } else {
        filmLoop.removeAttribute('poster');
      }
      if (filmLoop.getAttribute('src') !== filmUrl) {
        filmLoop.src = filmUrl;
        filmLoop.load();
      }
      filmDuration.textContent = formatFilmDuration(film.durationSeconds);
      filmBox.toggleAttribute('data-wide', film.wide === true);
      filmBox.hidden = false;
    } else {
      filmBox.hidden = true;
      filmLoop.pause();
      filmLoop.removeAttribute('src');
      filmLoop.removeAttribute('poster');
      filmLoop.load();
    }

    // B2: Tassen-Status
    const hasSavedMug = Boolean(draft?.mug);
    mugSavedPill.hidden = !hasSavedMug;
    mugSub.textContent = hasSavedMug ? 'Gespeicherter Entwurf · weiter gestalten' : DEFAULT_MUG_SUB;
    if (!mugFailed) mugStage.hidden = false;

    pruneUnusedBlobUrls(keep);
    syncFilmLoop();
  }

  async function refresh(forceMug = false): Promise<void> {
    const token = ++refreshGeneration;
    const tour = host.activeTour();
    if (!tour) {
      activeDraft = null;
      applyDraftToDom(null, null);
      mugPreview?.updateTour(true);
      return;
    }
    const draft = await getTourDraft(tour.id);
    if (token !== refreshGeneration || host.activeTour()?.id !== tour.id) return;
    activeDraft = draft;
    applyDraftToDom(tour, draft);
    if (!draft?.routeLandscape) void ensureRouteLandscape(tour);
    if (mugPreview) {
      mugPreview.updateTour(forceMug);
    } else if (mugInView || isNearViewport(mugStage)) {
      ensureMugPreview();
    }
  }

  async function persistMugDraft(tourId: string, saved: MugStudioSaved): Promise<void> {
    const [photoBlob, printBlob] = await Promise.all([
      saved.photo ? canvasToBlob(saved.photo.canvas, 'image/jpeg', 0.9) : Promise.resolve(null),
      saved.art ? canvasToBlob(saved.art, 'image/jpeg', 0.88) : Promise.resolve(null),
    ]);
    const updated = await updateTourDraft(tourId, {
      mug: {
        design: saved.design,
        photo: saved.photo && photoBlob ? { blob: photoBlob, name: saved.photo.name } : null,
        print: printBlob,
      },
    });
    if (host.activeTour()?.id === tourId) {
      activeDraft = updated;
      applyDraftToDom(host.activeTour(), updated);
      mugPreview?.updateTour(true);
    }
  }

  async function openMug(tour: Tour): Promise<void> {
    try {
      const [, draft, { openMugStudio }] = await Promise.all([
        mugPreview?.exitFullscreen() ?? Promise.resolve(),
        getTourDraft(tour.id),
        import('../mug/mugStudio'),
      ]);
      const savedPhoto = draft?.mug?.photo?.blob
        ? await canvasFromBlob(draft.mug.photo.blob).then((canvas) => (canvas ? { canvas, name: draft.mug!.photo!.name } : null))
        : null;
      studioOpen = true;
      syncMedia();
      openMugStudio(
        { name: tour.name, points: tour.points, times: tour.times ?? null },
        {
          terrainHeights: (points) => host.terrainHeights(points),
          initialDesign: draft?.mug?.design ?? null,
          initialPhoto: savedPhoto,
          onSaveDraft: (saved) => { void persistMugDraft(tour.id, saved); },
          onClose: () => {
            studioOpen = false;
            syncMedia();
            void refresh(true);
          },
        },
      );
    } catch {
      studioOpen = false;
      syncMedia();
      showLandingPill('Das Tassen-Studio ließ sich nicht laden. Beim ersten Öffnen braucht es Netz.');
    }
  }

  async function saveFilm(tourId: string, film: { file: File; durationSeconds: number; poster: Blob | null; wide?: boolean }): Promise<void> {
    const updated = await updateTourDraft(tourId, {
      film: {
        blob: film.file,
        name: film.file.name,
        durationSeconds: film.durationSeconds,
        poster: film.poster,
        wide: film.wide === true,
      },
    });
    if (host.activeTour()?.id === tourId) {
      activeDraft = updated;
      applyDraftToDom(host.activeTour(), updated);
    }
  }

  filmOpenBtn.addEventListener('click', () => {
    const tour = host.activeTour();
    if (!tour || !activeFilm) return;
    mugPreview?.exitFullscreen();
    host.onOpenFilmModal(activeFilm, tour);
  });

  filmShareBtn.addEventListener('click', () => {
    const tour = host.activeTour();
    if (!tour || !activeFilm) return;
    void shareOrDownload(new File([activeFilm.blob], activeFilm.name, { type: 'video/mp4' }), tour.name);
  });

  appShareBtn?.addEventListener('click', () => {
    void shareAppLink(window.location.origin).then((result) => {
      if (result === 'copied') showLandingPill('Link kopiert – du kannst ihn jetzt einfügen und teilen.');
      else if (result === 'failed') showLandingPill('Link konnte nicht kopiert werden.');
    });
  });

  if (typeof IntersectionObserver !== 'undefined') {
    const mugObserver = new IntersectionObserver((entries) => {
      mugInView = entries.some((entry) => entry.isIntersecting);
      if (mugInView && host.activeTour()) ensureMugPreview();
    }, { rootMargin: '200px 0px', threshold: 0.01 });
    mugObserver.observe(mugStage);

    const filmObserver = new IntersectionObserver((entries) => {
      filmInView = entries.some((entry) => entry.isIntersecting);
      syncFilmLoop();
    }, { threshold: 0.05 });
    filmObserver.observe(filmBox);
  }

  document.addEventListener('visibilitychange', () => syncMedia());

  return {
    refresh,
    syncMedia,
    exitMugFullscreen: () => { void mugPreview?.exitFullscreen(); },
    openMug,
    saveFilm,
    isStudioOpen: () => studioOpen,
  };
}
