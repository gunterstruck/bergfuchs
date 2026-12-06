/**
 * "Überblenden": over the landscape (made soft) the photo fades in like a print with a white edge,
 * holds with a slow zoom, and fades out. Drawn with the 2D canvas, the same way on the screen and
 * into the pictures of a video.
 */

let soft: HTMLCanvasElement | null = null;

/**
 * Draws the moment into `ctx` (size `width` × `height`). `scene`: the landscape just drawn, made
 * soft by scaling it down and up again (works in every browser, unlike a canvas filter); null leaves
 * what is in `ctx` as it is. `weight` and `progress` from `photoTimeline`.
 */
export function drawPhotoFade(
  ctx: CanvasRenderingContext2D,
  scene: CanvasImageSource | null,
  photo: HTMLCanvasElement,
  weight: number,
  progress: number,
  width: number,
  height: number,
): void {
  if (weight <= 0) return;
  ctx.save();
  if (scene) {
    soft ??= document.createElement('canvas');
    soft.width = Math.max(8, Math.round(width / 14));
    soft.height = Math.max(8, Math.round(height / 14));
    const small = soft.getContext('2d')!;
    small.drawImage(scene, 0, 0, soft.width, soft.height);
    ctx.globalAlpha = weight;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(soft, 0, 0, width, height);
  }
  ctx.globalAlpha = weight;
  ctx.fillStyle = 'rgba(7, 23, 20, 0.32)';
  ctx.fillRect(0, 0, width, height);
  // A light vignette around the edges.
  const vignette = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.35, width / 2, height / 2, Math.hypot(width, height) * 0.62);
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.45)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
  // The photo: as large as fits with a margin, growing slowly while it shows.
  const fit = Math.min((width * 0.86) / photo.width, (height * 0.72) / photo.height);
  const grow = (0.94 + 0.06 * weight) * (1 + 0.05 * progress);
  const w = photo.width * fit * grow;
  const h = photo.height * fit * grow;
  const x = (width - w) / 2;
  const y = (height - h) / 2;
  const edge = Math.max(3, Math.round(Math.min(width, height) * 0.014));
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = edge * 4;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - edge, y - edge, w + 2 * edge, h + 2 * edge);
  ctx.shadowColor = 'transparent';
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(photo, x, y, w, h);
  ctx.restore();
}
