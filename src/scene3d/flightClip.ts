/**
 * The tour flight as pictures for a video: the same world and the same drone flight as on the
 * screen, drawn for any moment into a picture of fixed size, with the title at the start and the
 * sources (music, heights, path) at the end burnt in. With photos, the flight stops at each of them
 * as on the screen (photoTimeline).
 */
import { PerspectiveCamera, WebGLRenderer } from 'three';
import { MUSIC_CREDIT_HTML } from '../film/audio';
import { sliceLine } from '../flight/drape';
import { cameraAt, flightAlong, flightTime, planFlight, type FlightPlan } from '../flight/flightPath';
import { photoPose } from '../flight/photoPose';
import { photoTimeline, type PhotoTimeline } from '../flight/photoTimeline';
import type { LineRange } from '../flight/privateZone';
import { FAR, HEIGHTS_CREDIT_TEXT, type FlightWorld } from './flightWorld';
import { landscapeCredit, type LandscapeLayer } from './landscapeLayer';
import { drawPhotoFade } from './photoFade';
import type { FlightPhoto, PhotoTransition } from './photos';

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

/** The photos a video of this piece of the tour shows: none inside a privacy zone. */
export function photosInRange(photos: readonly FlightPhoto[], range: LineRange | null): FlightPhoto[] {
  return photos.filter((photo) => !range || (photo.along >= range.from && photo.along <= range.to));
}

export const MUSIC_CREDIT_VIDEO = `${MUSIC_CREDIT_HTML.replace(/<[^>]+>/g, '')}, gekürzt, ein- und ausgeblendet`;

/** Line and markers are drawn as on a phone of this many CSS pixels across. */
const PHONE_WIDTH = 360;
const TITLE_SECONDS = 3;
/** The sources show this long at the end (less in very short videos). */
const CREDITS_SECONDS = 4;

export class FlightClip {
  /** The picture to take for the video: the landscape with the text over it. */
  readonly canvas = document.createElement('canvas');
  private readonly glCanvas = document.createElement('canvas');
  private readonly renderer: WebGLRenderer;
  private readonly camera: PerspectiveCamera;
  private readonly plan: FlightPlan;
  private readonly context: CanvasRenderingContext2D;
  private readonly ratio: number;
  /** Metres along the tour where the flight of the video begins (0, or the end of a privacy zone). */
  private readonly offset: number;
  private readonly timeline: PhotoTimeline;
  /** The photos shown, each with its index in the world's photo list. */
  private readonly shown: { photo: FlightPhoto; index: number }[];
  private readonly transition: PhotoTransition;
  private creditLines: string[] = [];

  /**
   * `range`: only this piece of the tour is flown and drawn (start and finish hidden); null for the
   * whole tour. The world shows the piece until `dispose`. `photos`: the flight stops at these
   * (those inside a privacy zone left out); they must be the world's photos.
   */
  constructor(
    private readonly world: FlightWorld,
    readonly width: number,
    readonly height: number,
    private readonly text: ClipText,
    range: LineRange | null = null,
    photos: ClipPhotos | null = null,
  ) {
    this.canvas.width = this.glCanvas.width = width;
    this.canvas.height = this.glCanvas.height = height;
    this.renderer = new WebGLRenderer({ canvas: this.glCanvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera = new PerspectiveCamera(50, width / height, 10, FAR);
    this.offset = range ? range.from : 0;
    this.plan = planFlight(range ? sliceLine(world.line, range.from, range.to) : world.line, world.ground, width / height);
    world.setRange(range);
    const kept = new Set(photosInRange(photos?.photos ?? [], range));
    this.shown = world.photos.photos.flatMap((photo, index) => (kept.has(photo) ? [{ photo, index }] : []));
    this.transition = photos?.transition ?? 'fly';
    const plan = this.plan;
    this.timeline = photoTimeline(plan.duration, this.shown.map(({ photo }) => flightTime(plan, photo.along - this.offset)));
    this.ratio = width / PHONE_WIDTH;
    world.ends.resize(this.ratio);
    world.here.resize(this.ratio);
    world.photos.resize(this.ratio);
    this.context = this.canvas.getContext('2d')!;
  }

  /** Seconds of the whole flight, with the stops at the photos. */
  get flightSeconds(): number {
    return this.timeline.duration;
  }

  /** How many photos the video shows. */
  get photoCount(): number {
    return this.shown.length;
  }

  /** Paints the moment `seconds` into the flight and returns the picture. */
  draw(seconds: number, clipSeconds: number): HTMLCanvasElement {
    const time = Math.min(this.timeline.duration, Math.max(0, seconds));
    const along = flightAlong(this.plan, this.timeline.clockAt(time));
    const moment = this.timeline.momentAt(time);
    const shown = moment ? this.shown[moment.index] : undefined;
    let state = cameraAt(this.plan, along);
    if (moment && shown && this.transition === 'fly') {
      const pose = photoPose(state, moment.weight, moment.progress, this.width / this.height, this.camera.fov, shown.photo.canvas.width / shown.photo.canvas.height);
      state = pose.state;
      this.world.photos.showCard(shown.index, pose.card);
    } else this.world.photos.hideCard();
    // The tour flight on the screen may resize the shared markers meanwhile (a turned phone).
    this.world.ends.resize(this.ratio);
    this.world.here.resize(this.ratio);
    this.world.photos.resize(this.ratio);
    this.world.render(this.renderer, this.camera, state, this.offset + along, this.ratio);
    const ctx = this.context;
    ctx.drawImage(this.glCanvas, 0, 0);
    if (moment && shown && this.transition === 'fade') drawPhotoFade(ctx, this.glCanvas, shown.photo.canvas, moment.weight, moment.progress, this.width, this.height);
    this.drawTitle(seconds);
    this.drawCredits(seconds, clipSeconds);
    return this.canvas;
  }

  private drawTitle(seconds: number): void {
    if (seconds >= TITLE_SECONDS) return;
    const ctx = this.context;
    const alpha = seconds < TITLE_SECONDS - 0.8 ? 1 : (TITLE_SECONDS - seconds) / 0.8;
    const pad = Math.round(this.width * 0.05);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `800 ${Math.round(this.width * 0.052)}px system-ui, sans-serif`;
    const titleWidth = Math.min(this.width - 2 * pad, ctx.measureText(this.text.title).width);
    ctx.font = `700 ${Math.round(this.width * 0.032)}px system-ui, sans-serif`;
    const boxWidth = Math.max(titleWidth, ctx.measureText(this.text.subtitle).width) + 2 * pad * 0.6;
    const top = Math.round(this.height * 0.05);
    ctx.fillStyle = 'rgba(7, 23, 20, 0.62)';
    roundRect(ctx, pad, top, Math.min(this.width - 2 * pad, boxWidth), this.width * 0.15, this.width * 0.03);
    ctx.fill();
    ctx.fillStyle = '#83f1df';
    ctx.textBaseline = 'top';
    ctx.fillText(this.text.subtitle.toUpperCase(), pad * 1.6, top + this.width * 0.025, this.width - 3.2 * pad);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(this.width * 0.052)}px system-ui, sans-serif`;
    ctx.fillText(this.text.title, pad * 1.6, top + this.width * 0.068, this.width - 3.2 * pad);
    ctx.restore();
  }

  /** The sources at the end, like the credits of the tour flight: the last seconds of the video. */
  private drawCredits(seconds: number, clipSeconds: number): void {
    const from = clipSeconds - Math.max(2.5, Math.min(CREDITS_SECONDS, clipSeconds * 0.4));
    if (seconds < from) return;
    const ctx = this.context;
    const size = Math.round(this.width * 0.025);
    ctx.save();
    ctx.globalAlpha = Math.min(1, (seconds - from) / 0.5);
    ctx.font = `600 ${size}px system-ui, sans-serif`;
    if (!this.creditLines.length) this.creditLines = this.text.credits.flatMap((line) => wrap(ctx, line, this.width * 0.86));
    const lineHeight = size * 1.35;
    const boxHeight = this.creditLines.length * lineHeight + size;
    const top = this.height - boxHeight - this.height * 0.03;
    ctx.fillStyle = 'rgba(7, 23, 20, 0.6)';
    roundRect(ctx, this.width * 0.04, top, this.width * 0.92, boxHeight, this.width * 0.025);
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
export function clipCredits(music: string | null, tourCredit: string | undefined, landscape?: LandscapeLayer | null): string[] {
  const shown = landscape?.visible ? landscapeCredit(landscape, 'text', tourCredit) : { credit: undefined, tour: tourCredit };
  return [music, [HEIGHTS_CREDIT_TEXT, shown.credit, shown.tour].filter(Boolean).join(' · '), 'Tourflug mit BergFuchs · alle Quellen: bergfuchs.vercel.app/lizenz.html'].filter(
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
