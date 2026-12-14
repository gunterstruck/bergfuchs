/**
 * The tour flight as pictures for a video: the same world and the same drone flight as on the
 * screen, drawn for any moment into a picture of fixed size, with the title at the start and the
 * sources (music, heights, path) at the end burnt in. With photos, the flight stops at each of them
 * as on the screen (photoTimeline).
 *
 * The memory film follows the director's script in five acts and names the high point.
 * Exported tour flights and memory films end on a card with the logo, name and tour statistics.
 */
import { PerspectiveCamera, WebGLRenderer } from 'three';
import { MUSIC_CREDIT_HTML } from '../film/audio';
import { shortSunLabel, tourClock, tourDate, weatherSymbol, type AtmosphereMoment, type AtmosphereSample, type TourAtmosphere } from '../flight/atmosphere';
import { chooseHighlight, directFilm, type ActName, type FilmFacts, type HighlightKind, type MemoryFilmDuration } from '../flight/director';
import { sliceLine } from '../flight/drape';
import { cameraAt, flightAlong, flightTime, planFlight, type FlightView } from '../flight/flightPath';
import { droneLook, withFilmHorizon } from '../flight/filmHorizon';
import type { OrbitState } from '../flight/orbit';
import { afterTourSeconds, photoLocationInScene, planAfterTour } from '../flight/photoEpilogue';
import { photoPose } from '../flight/photoPose';
import { photoTimeline, type PhotoMoment } from '../flight/photoTimeline';
import { positionInPrivateZone, type LineRange } from '../flight/privateZone';
import { overviewState } from '../flight/tourFrame';
import { FAR, HEIGHTS_CREDIT_TEXT, type FlightWorld } from './flightWorld';
import { landscapeCredit, type LandscapeLayer } from './landscapeLayer';
import type { FlightLightMode } from './landscape';
import { drawPhotoFade } from './photoFade';
import { landmarksOutsidePrivateZones, placeFlightLandmarks, projectFlightLabel, type FlightLandmark } from './flightLandmarks';
import { drawWeatherIcon } from './flightWeatherIcon';
import { photoCaptureLocation, type FlightPhoto, type PhotoTransition } from './photos';

export interface ClipText {
  title: string;
  subtitle: string;
  /** Lines along the bottom, small; wrapped to the width. */
  credits: readonly string[];
}

/** The music's credit in a video: the piece is cut to the video's length and faded in and out. */
export interface ClipPhotos {
  photos: readonly FlightPhoto[];
  transition: PhotoTransition;
}

/** The card at the end of either video format, with the running time for a memory film. */
export interface ClipFilm {
  facts: FilmFacts;
  /** null: the card without the logo (it did not load). */
  logo: CanvasImageSource | null;
  seconds?: MemoryFilmDuration;
  /** Formatted tour date (if known and enabled), shown between title and tour figures. */
  date?: string;
}

export interface ClipOverlays {
  atmosphere?: TourAtmosphere;
  lightMode?: FlightLightMode;
  time?: boolean;
  weather?: boolean;
  /** Formatted tour date (if known and enabled), shown in the time/weather badge. */
  date?: string;
  landmarks?: readonly FlightLandmark[];
  horizon?: { along: number; heading?: number };
}

/** The logo on the card at the end of a memory film: the app's icon, from the app's own origin. */
export const FILM_LOGO_URL = '/icons/icon-192.png';

export function loadFilmLogo(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = FILM_LOGO_URL;
  });
}

const number = (value: number) => Math.round(value).toLocaleString('de-DE');
const km = (metres: number) => (metres / 1_000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** The lines of numbers on the card at the end of a memory film. */
export function filmFactLines(facts: FilmFacts): string[] {
  return [`${km(facts.length)} km${Math.round(facts.ascent) >= 1 ? ` · ↑ ${number(facts.ascent)} m` : ''}`, `höchster Punkt ${number(facts.highest)} m`];
}

/** Date shown in the time/weather badge: the moment's exact day when real, otherwise the tour's date. */
export function timeWeatherBadgeDate(date: string | undefined, shownTime: number | null | undefined, hasRealMomentTime: boolean): string {
  if (!date) return '';
  if (shownTime != null && hasRealMomentTime) return tourDate(shownTime);
  return date;
}

/**
 * The caption over the high point of a memory film. `top`: whether the film's summit is the highest
 * point of the whole tour (not hidden in a privacy zone); then it carries the tour's own number.
 */
export function highlightCaption(kind: HighlightKind, height: number, along: number, facts: FilmFacts, top: boolean): string {
  if (kind === 'summit') return top ? `Höchster Punkt · ${number(facts.highest)} m` : `Hoch oben · ${number(height)} m`;
  if (kind === 'view') return `Weitblick · ${km(along)} km`;
  return kind === 'turn' ? `Umkehrpunkt · nach ${km(along)} km` : `Halbzeit · ${km(along)} km`;
}

/** The photos a video of this piece of the tour shows: none inside a privacy zone. */
export function photosInRange(photos: readonly FlightPhoto[], range: LineRange | null, world?: Pick<FlightWorld, 'frame' | 'line'>): FlightPhoto[] {
  if (!range) return [...photos];
  return photos.filter((photo) => {
    if (photo.privateCapture) return false;
    if (!photo.afterTour) return photo.along >= range.from && photo.along <= range.to;
    const location = photoCaptureLocation(photo);
    return Boolean(location && world && !positionInPrivateZone(location, world.frame.center, world.line));
  });
}

export const MUSIC_CREDIT_VIDEO = `${MUSIC_CREDIT_HTML.replace(/<[^>]+>/g, '')}, gekürzt, ein- und ausgeblendet`;

/** Line, markers and labels are drawn as on a phone of this many CSS pixels across the short side. */
const PHONE_WIDTH = 360;
const TITLE_SECONDS = 3;
/** The sources show this long at the end (less in very short videos). */
const CREDITS_SECONDS = 4;
export const FLIGHT_END_CARD_SECONDS = 4;

interface ClipFrame {
  state: OrbitState;
  along: number | null;
  moment: PhotoMoment | null;
  act?: ActName;
  actTime?: number;
  actDuration?: number;
  afterTour?: FlightPhoto;
}

export class FlightClip {
  /** The picture to take for the video: the landscape with the text over it. */
  readonly canvas = document.createElement('canvas');
  private readonly glCanvas = document.createElement('canvas');
  private readonly renderer: WebGLRenderer;
  private readonly camera: PerspectiveCamera;
  private readonly context: CanvasRenderingContext2D;
  /** The short side of the picture: text and markers are sized by it, in portrait as in landscape. */
  private readonly unit: number;
  private readonly ratio: number;
  /** Metres along the tour where the flight of the video begins (0, or the end of a privacy zone). */
  private readonly offset: number;
  private readonly endAlong: number;
  /** Seconds of the video's flight, and the camera, the point on the way and the photo at a moment. */
  private readonly duration: number;
  private readonly frameAt: (seconds: number) => ClipFrame;
  /** The photos a moment can show (by its index), each with its index in the world's photo list. */
  private readonly photosByMoment: { photo: FlightPhoto; index: number }[];
  private readonly count: number;
  private readonly transition: PhotoTransition;
  private readonly caption: string = '';
  private readonly landmarks: readonly FlightLandmark[];
  private readonly moments: readonly AtmosphereMoment[];
  private readonly showEnds: boolean;
  private creditLines: string[] = [];

  /**
   * `range`: only this piece of the tour is flown and drawn (start and finish hidden); null for the
   * whole tour. The world shows the piece until `dispose`. `photos`: the flight stops at these
   * (those inside a privacy zone left out); they must be the world's photos. `film` configures the
   * closing card and optionally the running time of a memory film. `view`: from above at a slant, or
   * low behind the way like a drone.
   */
  constructor(
    private readonly world: FlightWorld,
    readonly width: number,
    readonly height: number,
    private readonly text: ClipText,
    range: LineRange | null = null,
    photos: ClipPhotos | null = null,
    private readonly film: ClipFilm | null = null,
    aerial = false,
    private readonly overlays: ClipOverlays = {},
    private readonly view: FlightView = 'above',
  ) {
    this.canvas.width = this.glCanvas.width = width;
    this.canvas.height = this.glCanvas.height = height;
    this.renderer = new WebGLRenderer({ canvas: this.glCanvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance', stencil: aerial });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera = new PerspectiveCamera(50, width / height, 10, FAR);
    const offset = range ? range.from : 0;
    this.offset = offset;
    const line = range ? sliceLine(world.line, range.from, range.to) : world.line;
    this.endAlong = offset + line.length;
    this.moments = overlays.atmosphere?.moments.filter(({ along }) => !range || (along >= range.from && along <= range.to)) ?? [];
    const horizon = overlays.horizon;
    const shot = horizon && horizon.along >= offset && horizon.along <= this.endAlong
      ? { ...horizon, along: horizon.along - offset }
      : undefined;
    this.showEnds = range === null;
    this.landmarks = range && overlays.landmarks ? landmarksOutsidePrivateZones(overlays.landmarks, world.line) : overlays.landmarks ?? [];
    const aspect = width / height;
    world.setRange(range);
    const kept = new Set(photosInRange(photos?.photos ?? [], range, world));
    const indexed = world.photos.photos.flatMap((photo, index) => kept.has(photo) ? [{ photo, index }] : []);
    const candidates = indexed.filter(({ photo }) => !photo.afterTour);
    const later = indexed.filter(({ photo }) => photo.afterTour);
    const afterSeconds = afterTourSeconds(later.length, film?.seconds);
    this.photosByMoment = [...candidates, ...later];
    this.transition = photos?.transition ?? 'fly';
    let routeFrame: (seconds: number) => ClipFrame;
    let endOfRoute: number;
    if (film?.seconds !== undefined) {
      const middle = (overlays.time || overlays.weather) ? this.moments.find(({ name }) => name === 'Mitte') : undefined;
      const script = directFilm({
        line,
        ground: world.ground,
        aspect,
        overview: overviewState(world.frame, world.ground, undefined, aspect),
        photos: candidates.map(({ photo }) => photo.along - offset),
        seconds: film.seconds,
        afterSeconds,
        viewpoint: shot?.along,
        pauseAt: middle ? middle.along - offset : undefined,
        view,
      });
      this.duration = film.seconds;
      routeFrame = (seconds) => script.frameAt(seconds);
      endOfRoute = script.acts.at(-1)!.start;
      this.count = script.photos.length + later.length;
      const { kind, height: high, along } = script.highlight;
      const whole = chooseHighlight(world.line);
      const top = kind === 'summit' && whole.kind === 'summit' && whole.along >= offset && whole.along <= offset + line.length;
      this.caption = highlightCaption(kind, high, offset + along, film.facts, top);
    } else {
      const plan = planFlight(line, world.ground, aspect, { view });
      const timeline = photoTimeline(plan.duration, candidates.map(({ photo }) => flightTime(plan, photo.along - offset)));
      this.duration = timeline.duration + afterSeconds + (film ? FLIGHT_END_CARD_SECONDS : 0);
      endOfRoute = timeline.duration;
      const finish = cameraAt(plan, line.length);
      routeFrame = (seconds) => {
        if (film && seconds >= timeline.duration) {
          return { state: finish, along: null, moment: null, act: 'abspann', actTime: seconds - timeline.duration };
        }
        const time = Math.min(timeline.duration, Math.max(0, seconds));
        const along = flightAlong(plan, timeline.clockAt(time));
        return { state: cameraAt(plan, along), along, moment: timeline.momentAt(time) };
      };
      this.count = indexed.length;
    }
    // The drone view looks towards the horizon all the way; the view from above gets one short look.
    if (film && view !== 'drone') routeFrame = withFilmHorizon(routeFrame, endOfRoute, line.length, world.ground, shot);
    if (later.length) {
      const spots = later.map(({ photo }) => {
        const location = photoCaptureLocation(photo);
        return location ? photoLocationInScene(location, world.frame) : null;
      });
      const chapter = planAfterTour(routeFrame(endOfRoute).state, spots, world.ground, afterSeconds);
      this.frameAt = (seconds) => {
        const time = seconds - endOfRoute;
        if (time < 0) return routeFrame(seconds);
        if (time >= afterSeconds) return { ...routeFrame(seconds - afterSeconds), state: chapter.finish, along: null };
        const { state, photo, moment } = chapter.frameAt(time);
        return {
          state, along: null, afterTour: later[photo].photo,
          moment: moment ? { ...moment, index: candidates.length + moment.index } : null,
        };
      };
    } else this.frameAt = routeFrame;
    this.unit = Math.min(width, height);
    this.ratio = this.unit / PHONE_WIDTH;
    world.ends.resize(this.ratio);
    world.here.resize(this.ratio);
    world.photos.resize(this.ratio);
    this.context = this.canvas.getContext('2d')!;
  }

  /** Seconds of the whole flight, with the stops at the photos. */
  get flightSeconds(): number {
    return this.duration;
  }

  /** How many photos the video shows. */
  get photoCount(): number {
    return this.count;
  }

  /** Position for loading the aerial tiles before drawing this shot. */
  positionAt(seconds: number): number | null {
    const along = this.frameAt(seconds).along;
    return along === null ? null : along + this.offset;
  }

  /** Paints the moment `seconds` into the flight and returns the picture. */
  draw(seconds: number, clipSeconds: number): HTMLCanvasElement {
    const frame = this.frameAt(seconds);
    const moment = frame.moment;
    const shown = moment ? this.photosByMoment[moment.index] : undefined;
    let state = this.view === 'drone' ? droneLook(frame.state, this.world.ground) : frame.state;
    if (moment && shown && this.transition === 'fly') {
      const pose = photoPose(state, moment.weight, moment.progress, this.width / this.height, this.camera.fov, shown.photo.canvas.width / shown.photo.canvas.height);
      state = pose.state;
      this.world.photos.showCard(shown.index, pose.card);
    } else this.world.photos.hideCard();
    // The tour flight on the screen may resize the shared markers meanwhile (a turned phone).
    this.world.ends.resize(this.ratio);
    this.world.here.resize(this.ratio);
    this.world.photos.resize(this.ratio);
    const along = frame.along === null ? null : this.offset + frame.along;
    const readingAlong = shown?.photo.along ?? along
      ?? (frame.afterTour || frame.act === 'finale' || frame.act === 'abspann' ? this.endAlong : this.offset);
    const atmosphere = this.overlays.atmosphere?.sample(readingAlong);
    const light = atmosphere && !this.overlays.weather ? { ...atmosphere, weather: null } : atmosphere;
    this.world.render(this.renderer, this.camera, state, along, this.ratio, light, this.overlays.lightMode);
    const ctx = this.context;
    ctx.drawImage(this.glCanvas, 0, 0);
    if (moment && shown && this.transition === 'fade') drawPhotoFade(ctx, this.glCanvas, shown.photo.canvas, moment.weight, moment.progress, this.width, this.height);
    this.drawTitle(seconds);
    if (!shown && !frame.afterTour && frame.act !== 'abspann') this.drawLandmarks();
    if (frame.act !== 'abspann') {
      const moment = frame.afterTour ? undefined : this.moments.find(({ along }) => Math.abs(along - readingAlong) <= this.world.line.length * 0.045);
      if (light || frame.afterTour || moment) this.drawTimeAndWeather(moment ? moment.sample : light ?? null, moment?.name, frame.afterTour);
    }
    if (frame.act === 'hoehepunkt') this.drawCaption(frame.actTime ?? 0, frame.actDuration ?? 0);
    if (this.film && frame.act === 'abspann') this.drawEndCard(frame.actTime ?? 0, this.film);
    this.drawCredits(seconds, clipSeconds);
    return this.canvas;
  }

  private drawTimeAndWeather(sample: AtmosphereSample | null, moment?: AtmosphereMoment['name'], afterTour?: FlightPhoto): void {
    const weather = afterTour || !this.overlays.weather ? null : sample?.weather;
    if (!afterTour && !this.overlays.time && !weather) return;
    const ctx = this.context;
    const size = Math.round(this.unit * 0.034);
    const pad = this.unit * 0.05;
    const top = this.height * 0.05 + this.unit * 0.17;
    const icon = weather ? weatherSymbol(weather, sample?.sun ?? null) : null;
    const shownTime = afterTour ? afterTour.takenAt : sample?.time;
    const time = this.overlays.time && shownTime != null ? tourClock(shownTime) : '';
    const hasRealMomentTime = Boolean(afterTour || this.overlays.atmosphere?.recorded || (this.overlays.atmosphere?.moments.length ?? 0) > 0);
    const date = timeWeatherBadgeDate(this.overlays.date, shownTime, hasRealMomentTime);
    const heading = [moment, time || (moment && this.overlays.time ? 'Zeit unbekannt' : '')].filter(Boolean).join(' · ');
    const value = afterTour ? 'Nach der Tour' : weather ? `${Math.round(weather.temperature)} °C` : '';
    const source = afterTour
      ? date
      : [
        date,
        time && !this.overlays.atmosphere?.recorded ? 'Zeitvorschau' : '',
        time && moment && this.overlays.atmosphere?.recorded ? 'GPX-Zeit' : '',
        weather ? 'Archivwetter (Modell)' : moment && this.overlays.weather ? 'Wetter unbekannt' : '',
        moment && sample?.sun && shortSunLabel(sample.sun),
      ].filter(Boolean).join(' · ');
    if (!heading && !value) return;
    ctx.save();
    const labelFont = `700 ${size}px system-ui, sans-serif`;
    const sourceFont = `650 ${Math.round(size * 0.78)}px system-ui, sans-serif`;
    ctx.font = labelFont;
    const headingWidth = ctx.measureText(heading).width;
    const height = size * (source ? 2.85 : 1.9);
    const inset = size * 0.67;
    const labelWidth = headingWidth + (heading && (icon || value) ? size * 0.55 : 0)
      + (icon ? size * 1.63 : 0) + ctx.measureText(value).width;
    ctx.font = sourceFont;
    const width = Math.min(this.width - 2 * pad, 2 * inset + Math.max(labelWidth, ctx.measureText(source).width));
    ctx.fillStyle = 'rgba(7, 23, 20, 0.83)';
    roundRect(ctx, pad, top, width, height, size * 0.55);
    ctx.fill();
    ctx.fillStyle = '#e6f4f0';
    ctx.textBaseline = 'middle';
    ctx.font = labelFont;
    let left = pad + inset;
    if (heading) {
      ctx.fillText(heading, left, top + size * 0.95);
      left += headingWidth + size * 0.55;
    }
    if (icon) {
      drawWeatherIcon(ctx, icon, left, top + size * 0.28, size * 1.33);
      left += size * 1.63;
    }
    if (value) ctx.fillText(value, left, top + size * 0.95);
    if (source) {
      ctx.font = sourceFont;
      ctx.fillStyle = '#bfe7dc';
      ctx.fillText(source, pad + inset, top + size * 2.06, width - 2 * inset);
    }
    ctx.restore();
  }

  private drawLandmarks(): void {
    if (!this.landmarks.length) return;
    const scale = this.ratio;
    const width = this.width / scale;
    const height = this.height / scale;
    const ground = this.world.ground;
    const anchors = this.showEnds ? this.world.endPoints.flatMap((p) => projectFlightLabel(p, this.camera, ground, width, height) ?? []) : [];
    const placed = placeFlightLandmarks(this.landmarks, this.camera, ground, width, height, anchors, height * 0.78);
    if (!placed.length) return;
    const ctx = this.context;
    ctx.save();
    ctx.scale(scale, scale);
    ctx.font = '650 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#d5f3e7';
    for (const { x, y, title, boxCenter, boxBottom, boxWidth } of placed) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, boxBottom);
      ctx.stroke();
      ctx.fillStyle = 'rgba(16, 43, 38, 0.91)';
      roundRect(ctx, boxCenter - boxWidth / 2, boxBottom - 21, boxWidth, 21, 5);
      ctx.fill();
      ctx.fillStyle = '#effbf7';
      ctx.fillText(title, boxCenter, boxBottom - 10.5, boxWidth - 10);
    }
    ctx.restore();
  }

  /** The name of the high point while the film is there: a band low in the picture. */
  private drawCaption(time: number, duration: number): void {
    if (!this.caption || time < 0.8 || time > duration - 0.6) return;
    const ctx = this.context;
    const alpha = Math.min(1, (time - 0.8) / 0.5, (duration - 0.6 - time) / 0.5);
    const size = Math.round(this.unit * 0.045);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `800 ${size}px system-ui, sans-serif`;
    const width = Math.min(this.width * 0.9, ctx.measureText(this.caption).width + size * 1.6);
    const top = this.height * 0.8;
    ctx.fillStyle = 'rgba(7, 23, 20, 0.62)';
    roundRect(ctx, (this.width - width) / 2, top, width, size * 2, size);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.caption, this.width / 2, top + size, this.width * 0.9 - size);
    ctx.restore();
  }

  /** The card at the end of a memory film: logo, name, optional date and the numbers of the tour. */
  private drawEndCard(time: number, film: ClipFilm): void {
    const from = 0.3;
    if (time < from) return;
    const ctx = this.context;
    const w = this.unit;
    const logo = film.logo ? w * 0.17 : 0;
    const titleSize = Math.round(w * 0.05);
    const factSize = Math.round(w * 0.04);
    const dateSize = Math.round(factSize * 0.92);
    const lines = filmFactLines(film.facts);
    const pad = w * 0.045;
    // In landscape the card stands on the left, clear of the middle.
    const wide = this.width > this.height;
    const boxWidth = wide ? Math.min(w * 0.84, this.width * 0.4) : w * 0.84;
    const left = wide ? this.width * 0.05 : (this.width - boxWidth) / 2;
    const textWidth = boxWidth - 2 * pad;
    const middle = left + boxWidth / 2;
    ctx.save();
    ctx.font = `800 ${titleSize}px system-ui, sans-serif`;
    const title = wrap(ctx, this.text.title, textWidth);
    if (title.length > 3) title.splice(2, title.length - 2, `${title[2]}…`);
    const titleLine = titleSize * 1.22;
    const factLine = factSize * 1.35;
    const dateHeight = film.date ? dateSize * 1.45 : 0;
    const boxHeight = 2 * pad + (logo ? logo + pad * 0.6 : 0) + title.length * titleLine + dateHeight + pad * 0.35 + lines.length * factLine;
    // Exported players can place their own replay button in the centre of the video.
    const top = Math.max(w * 0.06, this.height * 0.40 - boxHeight);
    ctx.globalAlpha = Math.min(1, (time - from) / 0.6);
    ctx.fillStyle = 'rgba(7, 23, 20, 0.66)';
    roundRect(ctx, left, top, boxWidth, boxHeight, w * 0.04);
    ctx.fill();
    let y = top + pad;
    if (film.logo) {
      ctx.drawImage(film.logo, middle - logo / 2, y, logo, logo);
      y += logo + pad * 0.6;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#ffffff';
    for (const line of title) {
      ctx.fillText(line, middle, y, textWidth);
      y += titleLine;
    }
    if (film.date) {
      ctx.fillStyle = '#e6f4f0';
      ctx.font = `600 ${dateSize}px system-ui, sans-serif`;
      ctx.fillText(film.date, middle, y + dateSize * 0.12, textWidth);
      y += dateHeight;
    }
    y += pad * 0.35;
    ctx.fillStyle = '#83f1df';
    ctx.font = `700 ${factSize}px system-ui, sans-serif`;
    for (const line of lines) {
      ctx.fillText(line, middle, y, textWidth);
      y += factLine;
    }
    ctx.restore();
  }

  private drawTitle(seconds: number): void {
    if (seconds >= TITLE_SECONDS) return;
    const ctx = this.context;
    const alpha = seconds < TITLE_SECONDS - 0.8 ? 1 : (TITLE_SECONDS - seconds) / 0.8;
    const u = this.unit;
    const pad = Math.round(u * 0.05);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `800 ${Math.round(u * 0.052)}px system-ui, sans-serif`;
    const titleWidth = Math.min(this.width - 2 * pad, ctx.measureText(this.text.title).width);
    ctx.font = `700 ${Math.round(u * 0.032)}px system-ui, sans-serif`;
    const subtitle = this.text.subtitle.toUpperCase();
    const boxWidth = Math.max(titleWidth, ctx.measureText(subtitle).width) + 2 * pad * 0.6;
    const top = Math.round(this.height * 0.05);
    ctx.fillStyle = 'rgba(7, 23, 20, 0.62)';
    roundRect(ctx, pad, top, Math.min(this.width - 2 * pad, boxWidth), u * 0.15, u * 0.03);
    ctx.fill();
    ctx.fillStyle = '#83f1df';
    ctx.textBaseline = 'top';
    ctx.fillText(subtitle, pad * 1.6, top + u * 0.025, this.width - 3.2 * pad);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(u * 0.052)}px system-ui, sans-serif`;
    ctx.fillText(this.text.title, pad * 1.6, top + u * 0.068, this.width - 3.2 * pad);
    ctx.restore();
  }

  /** The sources at the end, like the credits of the tour flight: the last seconds of the video. */
  private drawCredits(seconds: number, clipSeconds: number): void {
    const from = clipSeconds - Math.max(2.5, Math.min(CREDITS_SECONDS, clipSeconds * 0.4));
    if (seconds < from) return;
    const ctx = this.context;
    const size = Math.round(this.unit * 0.025);
    ctx.save();
    ctx.globalAlpha = Math.min(1, (seconds - from) / 0.5);
    ctx.font = `600 ${size}px system-ui, sans-serif`;
    if (!this.creditLines.length) this.creditLines = this.text.credits.flatMap((line) => wrap(ctx, line, this.width * 0.86));
    const lineHeight = size * 1.35;
    const boxHeight = this.creditLines.length * lineHeight + size;
    const top = this.height - boxHeight - this.height * 0.03;
    ctx.fillStyle = 'rgba(7, 23, 20, 0.6)';
    roundRect(ctx, this.width * 0.04, top, this.width * 0.92, boxHeight, this.unit * 0.025);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    this.creditLines.forEach((line, i) => ctx.fillText(line, this.width / 2, top + size * 0.5 + i * lineHeight));
    ctx.restore();
  }

  dispose(): void {
    this.world.setRange(null);
    this.world.photos.hideCard();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/** The usual lines of sources for a tour flight video, with those of the landscape layers when they show. */
export function clipCredits(music: string | null, tourCredit: string | undefined, landscape?: LandscapeLayer | null, kind: 'Tourflug' | 'Erinnerungsfilm' = 'Tourflug', aerial?: { orthophoto: boolean; mesh: boolean; buildings: boolean }): string[] {
  const shown = landscape && (landscape.visible || aerial) ? landscapeCredit(landscape, 'text', tourCredit) : { credit: undefined, tour: tourCredit };
  const parts = aerial ? [aerial.orthophoto && 'Luftbilder', aerial.mesh && '3D-Mesh', aerial.buildings && '3D-Gebäude'].filter(Boolean) : [];
  const source = parts.length ? `${parts.join(', ')}: © Geobasis NRW (dl-de/zero-2-0)` : null;
  return [music, [HEIGHTS_CREDIT_TEXT, shown.credit, shown.tour].filter(Boolean).join(' · '), source, `${kind} mit BergFuchs · alle Quellen: bergfuchs.vercel.app/lizenz.html`].filter(
    (line): line is string => Boolean(line),
  );
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
