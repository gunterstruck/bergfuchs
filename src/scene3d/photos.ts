/**
 * Photos in the tour flight (phase 3): read on the device, drawn as a smaller copy into a canvas,
 * and placed at a point of the tour. Only the pixels of the copy are used; the original file is
 * read, never changed, and none of its metadata (time, place, camera) goes anywhere. Nothing is
 * stored: the photos are gone when the tour flight closes.
 */

/** At most this many photos per flight (phase 3: a first try with a few photos). */
export const MAX_PHOTOS = 3;
/** The longer side of the copy. */
export const PHOTO_MAX_EDGE = 1_600;

export type PhotoTransition = 'fly' | 'fade';

export interface FlightPhoto {
  /** The copy, at most PHOTO_MAX_EDGE pixels on the longer side. */
  canvas: HTMLCanvasElement;
  /** Metres into the tour where the photo was taken. */
  along: number;
}

/** Size of the copy: the photo scaled down (never up) so its longer side is at most `max`. */
export function fitSize(width: number, height: number, max = PHOTO_MAX_EDGE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** True for files the way HEIC or HEIF photos (iPhone) are named or typed. */
export function looksLikeHeic(file: { name: string; type: string }): boolean {
  return /image\/hei[cf]/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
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

/** Reads a photo and draws the copy. Throws a PhotoError with a sentence for the user. */
export async function readPhoto(file: File): Promise<HTMLCanvasElement> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await decode(file);
  } catch {
    throw new PhotoError(
      looksLikeHeic(file)
        ? `„${file.name}“: Dieses Format (HEIC) kann der Browser nicht öffnen – bitte als JPEG exportieren.`
        : `„${file.name}“ ließ sich nicht als Bild öffnen.`,
    );
  }
  try {
    const size = fitSize(bitmap.width, bitmap.height);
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
