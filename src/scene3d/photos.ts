/**
 * Photos in the tour flight (phase 3): read on the device, drawn as a smaller copy into a canvas,
 * and placed at a point of the tour. Only the pixels of the copy are shown; the original file is
 * read, never changed. Its time and place (EXIF) are checked against the tour and shown in the
 * photo panel. Only the smaller copy and its tour position are saved when added to a memory.
 */
import { EXIF_BYTES, photoTime, readExif } from '../flight/exif';
import type { PhotoClues, PlaceCertainty } from '../flight/photoPlace';

/** At most this many photos per flight (phase 3: a first try with a few photos). */
export const MAX_PHOTOS = 3;
/** The longer side of the copy. */
export const PHOTO_MAX_EDGE = 1_600;

export type { PhotoTransition } from '../flight/flightTour';

export interface FlightPhoto {
  /** The copy, at most PHOTO_MAX_EDGE pixels on the longer side. */
  canvas: HTMLCanvasElement;
  /** Metres into the tour where the photo was taken. */
  along: number;
  /** Original metadata when imported in this session. Restored photos carry only pixels. */
  clues?: PhotoClues;
  /** How the place was found: from the photo (with how sure), or set by hand with "Hierher". */
  place?: { certainty: PlaceCertainty | 'hand'; reason: string };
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

/** Reads a photo, draws the copy and reads its time and place. Throws a PhotoError with a sentence for the user. */
export async function readPhoto(file: File, maxEdge = PHOTO_MAX_EDGE): Promise<ReadPhoto> {
  const header = new Uint8Array(await file.slice(0, EXIF_BYTES).arrayBuffer());
  if (header[0] !== 0xff || header[1] !== 0xd8 || header[2] !== 0xff) {
    throw new PhotoError(`„${file.name}“ ist kein JPEG. Bitte eine JPG- oder JPEG-Datei auswählen.`);
  }
  const fields = readExif(header);
  const clues = {
    time: fields ? photoTime(fields) : null,
    position: fields && fields.lat !== null && fields.lon !== null ? { lat: fields.lat, lon: fields.lon } : null,
  };
  const canvas = await drawCopy(file, maxEdge);
  return { canvas, clues };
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
export function drawThumb(target: HTMLCanvasElement, photo: HTMLCanvasElement, size: number): void {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  target.width = Math.round(size * ratio);
  target.height = Math.round(size * ratio);
  const ctx = target.getContext('2d')!;
  // Cropped to a square from the middle.
  const side = Math.min(photo.width, photo.height);
  ctx.drawImage(photo, (photo.width - side) / 2, (photo.height - side) / 2, side, side, 0, 0, target.width, target.height);
}

/** Encode the drawn pixels only, without the original photo's metadata. */
export function savePhoto(photo: FlightPhoto): Promise<{ image: Blob; along: number }> {
  return new Promise((resolve, reject) => {
    photo.canvas.toBlob((image) => {
      if (image) resolve({ image, along: photo.along });
      else reject(new PhotoError('Das Foto ließ sich nicht speichern.'));
    }, 'image/jpeg', 0.9);
  });
}

export async function restorePhoto(photo: { image: Blob; along: number }): Promise<FlightPhoto> {
  const canvas = await drawCopy(new File([photo.image], 'Erinnerungsfoto.jpg', { type: photo.image.type }));
  return { canvas, along: photo.along };
}
