/**
 * Photos in the tour flight (phase 3): read on the device, drawn as a smaller copy into a canvas,
 * and placed at a point of the tour. Only the pixels of the copy are shown; the original file is
 * read, never changed. Its time and place (EXIF) are checked against the tour and shown in the
 * photo panel. The memory keeps the pixel copy and the information needed for the film.
 */
import { EXIF_BYTES, photoTime, photoTimeFromFilename, readExif } from '../flight/exif';
import type { GeoPoint } from '../flight/localFrame';
import type { PhotoClues, PhotoPlace, PlaceCertainty } from '../flight/photoPlace';
import type { SavedTourPhoto } from '../memories/store';

/** The longer side of the copy. */
export const PHOTO_MAX_EDGE = 1_600;

export type { PhotoTransition } from '../flight/flightTour';

export interface FlightPhoto {
  /** The copy, at most PHOTO_MAX_EDGE pixels on the longer side. */
  canvas: HTMLCanvasElement;
  /** Name of a place shown by a demo photo. */
  title?: string;
  /** Metres into the tour where the photo was taken. */
  along: number;
  takenAt?: number;
  captureLocation?: GeoPoint;
  afterTour?: PhotoPlace['afterTour'];
  /** The original GPS point is at a private endpoint, even if the display position differs. */
  privateCapture?: boolean;
  /** Original metadata when imported in this session. */
  clues?: PhotoClues;
  /** How the place was found: from the photo (with how sure), or set by hand with "Hierher". */
  place?: { certainty: PlaceCertainty | 'hand'; reason: string };
}

export function photoCaptureLocation(photo: FlightPhoto): GeoPoint | null {
  return photo.captureLocation ?? photo.clues?.position ?? photo.afterTour?.position ?? null;
}

/** The slider sets the playback position. A closing photo keeps its own GPS destination. */
export function assignFlightPhoto(photo: FlightPhoto, along: number, length: number, closing = false): FlightPhoto {
  const captureLocation = photoCaptureLocation(photo);
  const after = closing || (along === length && Boolean(photo.afterTour || captureLocation));
  return {
    ...photo,
    along: after ? length : along,
    captureLocation: captureLocation ?? undefined,
    afterTour: after ? { position: captureLocation } : undefined,
    place: { certainty: 'hand', reason: '' },
  };
}

/** Sort equal positions by capture time. On an untimed route, use the GPS stops in chronological order. */
export function orderFlightPhotos(photos: readonly FlightPhoto[], hasRouteTimes: boolean): FlightPhoto[] {
  const byTime = (a: FlightPhoto, b: FlightPhoto) => (a.takenAt ?? Infinity) - (b.takenAt ?? Infinity);
  const ordered = [...photos].sort((a, b) => {
    if (a.afterTour && b.afterTour) return byTime(a, b);
    return Number(Boolean(a.afterTour)) - Number(Boolean(b.afterTour)) || a.along - b.along || byTime(a, b);
  });
  if (hasRouteTimes) return ordered;
  const isTimed = (photo: FlightPhoto) => !photo.afterTour && photo.takenAt !== undefined && photo.place?.certainty !== 'hand';
  const timed = ordered.filter(isTimed).sort(byTime);
  let next = 0;
  return ordered.map((slot) => {
    if (!isTimed(slot)) return slot;
    const photo = timed[next++];
    return photo.along === slot.along ? photo : {
      ...photo,
      along: slot.along,
      place: { certainty: 'unsicher', reason: 'Nach Aufnahmezeit eingeordnet' },
    };
  });
}

export interface ReadPhoto {
  canvas: HTMLCanvasElement;
  /** What the photo says about when and where it was taken. */
  clues: PhotoClues;
}

/** Size of the copy: the photo scaled down (never up) so its longer side is at most `max`. */
export function fitSize(width: number, height: number, max = PHOTO_MAX_EDGE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export class PhotoError extends Error {}

async function decode(file: Blob): Promise<ImageBitmap> {
  try {
    // Turned the way the camera held it (the orientation tag of the photo).
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (error) {
    // Older browsers do not know the option; they turn photos anyway or not at all.
    if (error instanceof TypeError) return createImageBitmap(file);
    throw error;
  }
}

/** Inspect the JPEG header without decoding the image. */
export async function readPhotoClues(file: File): Promise<PhotoClues> {
  const header = new Uint8Array(await file.slice(0, EXIF_BYTES).arrayBuffer());
  if (header[0] !== 0xff || header[1] !== 0xd8 || header[2] !== 0xff) {
    throw new PhotoError(`„${file.name}“ ist kein JPEG. Bitte eine JPG- oder JPEG-Datei auswählen.`);
  }
  const fields = readExif(header);
  return {
    time: (fields ? photoTime(fields) : null) ?? photoTimeFromFilename(file.name),
    position: fields && fields.lat !== null && fields.lon !== null ? { lat: fields.lat, lon: fields.lon } : null,
  };
}

/** Reads a photo and draws the copy. Throws a PhotoError with a sentence for the user. */
export async function readPhoto(file: File, maxEdge = PHOTO_MAX_EDGE): Promise<ReadPhoto> {
  const clues = await readPhotoClues(file);
  return { canvas: await drawCopy(file, maxEdge), clues };
}

/** Any image (JPEG, PNG, WebP, HEIC where the browser reads it) as an upright copy in a canvas. */
export function readImageCopy(file: File, maxEdge = PHOTO_MAX_EDGE): Promise<HTMLCanvasElement> {
  return drawCopy(file, maxEdge);
}

async function drawCopy(file: File, maxEdge = PHOTO_MAX_EDGE): Promise<HTMLCanvasElement> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await decode(file);
  } catch {
    throw new PhotoError(`„${file.name}“ ließ sich nicht als Bild öffnen.`);
  }
  try {
    const size = fitSize(bitmap.width, bitmap.height, maxEdge);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, size.width, size.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

/** A small picture of a photo for a list: drawn into a canvas (no image address needed). */
export function drawThumb(target: HTMLCanvasElement, photo: HTMLCanvasElement, size: number, keepEdges = false): void {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  target.width = Math.round(size * ratio);
  target.height = Math.round(size * ratio);
  const ctx = target.getContext('2d')!;
  // Demo illustrations carry a disclosure in the bottom right corner.
  if (keepEdges) {
    const scale = target.width / Math.max(photo.width, photo.height);
    const w = photo.width * scale, h = photo.height * scale;
    ctx.drawImage(photo, (target.width - w) / 2, (target.height - h) / 2, w, h);
    return;
  }
  // Cropped to a square from the middle.
  const side = Math.min(photo.width, photo.height);
  ctx.drawImage(photo, (photo.width - side) / 2, (photo.height - side) / 2, side, side, 0, 0, target.width, target.height);
}

/** Encode the drawn pixels without EXIF and store the intended placement separately. */
export function savePhoto(photo: FlightPhoto): Promise<SavedTourPhoto> {
  return new Promise((resolve, reject) => {
    photo.canvas.toBlob((image) => {
      if (image) resolve({
        image, along: photo.along, takenAt: photo.takenAt,
        captureLocation: photoCaptureLocation(photo) ?? undefined,
        afterTour: photo.afterTour, privateCapture: photo.privateCapture,
        assignedByHand: photo.place?.certainty === 'hand',
      });
      else reject(new PhotoError('Das Foto ließ sich nicht speichern.'));
    }, 'image/jpeg', 0.9);
  });
}

export async function restorePhoto(photo: SavedTourPhoto): Promise<FlightPhoto> {
  const canvas = await drawCopy(new File([photo.image], 'Erinnerungsfoto.jpg', { type: photo.image.type }));
  return {
    canvas, along: photo.along, takenAt: photo.takenAt, captureLocation: photo.captureLocation,
    afterTour: photo.afterTour, privateCapture: photo.privateCapture,
    place: photo.assignedByHand ? { certainty: 'hand', reason: '' } : undefined,
  };
}
