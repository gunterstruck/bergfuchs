/**
 * QR codes: writing with „qrcode“ (MIT), reading with the browser's own BarcodeDetector where there
 * is one (Chrome on Android), else with „jsQR“ (Apache 2.0). Both are bundled with the app and only
 * loaded when needed; nothing is fetched from elsewhere.
 */

export interface QrMatrix {
  size: number;
  /** 1 for a dark module, row by row. */
  data: Uint8Array;
  version: number;
}

/**
 * The link as a QR code: the address part in byte mode, the code (digits and capitals) in the denser
 * alphanumeric mode. Error correction L: the code is shown on a screen, not printed and scuffed.
 */
export async function qrMatrix(prefix: string, code: string): Promise<QrMatrix> {
  const { create } = await import('qrcode');
  const qr = create([{ data: new TextEncoder().encode(prefix), mode: 'byte' }, { data: code, mode: 'alphanumeric' }], { errorCorrectionLevel: 'L' });
  return { size: qr.modules.size, data: Uint8Array.from(qr.modules.data), version: qr.version };
}

/** Quiet zone around the code, in modules (the standard asks for four). */
export const QR_MARGIN = 4;

/** Draws the code in whole pixels per module, black on white, about `target` pixels wide. */
export function drawQr(canvas: HTMLCanvasElement, matrix: QrMatrix, target = 720): void {
  const modules = matrix.size + 2 * QR_MARGIN;
  const scale = Math.max(2, Math.floor(target / modules));
  canvas.width = modules * scale;
  canvas.height = modules * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (matrix.data[row * matrix.size + col]) ctx.fillRect((col + QR_MARGIN) * scale, (row + QR_MARGIN) * scale, scale, scale);
    }
  }
}

/** RGBA pixels of a code (for tests and for reading back): `scale` pixels per module. */
export function qrPixels(matrix: QrMatrix, scale = 4): { data: Uint8ClampedArray; width: number; height: number } {
  const side = (matrix.size + 2 * QR_MARGIN) * scale;
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let y = 0; y < side; y += 1) {
    const row = Math.floor(y / scale) - QR_MARGIN;
    for (let x = 0; x < side; x += 1) {
      const col = Math.floor(x / scale) - QR_MARGIN;
      if (row < 0 || col < 0 || row >= matrix.size || col >= matrix.size || !matrix.data[row * matrix.size + col]) continue;
      const at = (y * side + x) * 4;
      data[at] = 0;
      data[at + 1] = 0;
      data[at + 2] = 0;
    }
  }
  return { data, width: side, height: side };
}

// ---------- reading ----------

interface DetectedBarcode {
  rawValue: string;
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource | ImageBitmap): Promise<DetectedBarcode[]>;
}

interface BarcodeDetectorClass {
  new (options: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats?(): Promise<string[]>;
}

let detector: Promise<BarcodeDetectorLike | null> | null = null;

/** The browser's own reader, if it knows QR codes. */
function nativeDetector(): Promise<BarcodeDetectorLike | null> {
  detector ??= (async () => {
    const Detector = (globalThis as { BarcodeDetector?: BarcodeDetectorClass }).BarcodeDetector;
    if (typeof Detector !== 'function') return null;
    try {
      const formats = await Detector.getSupportedFormats?.();
      if (formats && !formats.includes('qr_code')) return null;
      return new Detector({ formats: ['qr_code'] });
    } catch {
      return null;
    }
  })();
  return detector;
}

type JsQr = typeof import('jsqr').default;
let jsQrModule: Promise<JsQr> | null = null;

function loadJsQr(): Promise<JsQr> {
  // A webpack bundle: depending on the bundler's interop the function is `default` or `default.default`.
  jsQrModule ??= import('jsqr').then((module) => {
    const value = module.default as JsQr | { default: JsQr };
    return typeof value === 'function' ? value : value.default;
  });
  return jsQrModule;
}

/** Starts loading the reader early, e.g. when the scanner opens. */
export function prepareReader(): void {
  void nativeDetector().then((native) => {
    if (!native) void loadJsQr().catch(() => undefined);
  });
}

/**
 * jsQR on a part of the source, scaled down: on very large pictures it gets slow and unsure, on very
 * small ones the modules blur. `crop` is the share of the shorter side, centred.
 */
function readRegion(jsQr: JsQr, source: CanvasImageSource, width: number, height: number, crop: number, maxSide: number, canvas: HTMLCanvasElement, invert: boolean): string | null {
  const side = Math.min(width, height) * crop;
  const sw = crop >= 1 ? width : side;
  const sh = crop >= 1 ? height : side;
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, (width - sw) / 2, (height - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return jsQr(image.data, image.width, image.height, { inversionAttempts: invert ? 'attemptBoth' : 'dontInvert' })?.data || null;
}

/** For the live picture one attempt per frame, taking turns: whole picture, then the middle. */
const VIDEO_ATTEMPTS: [number, number][] = [[1, 1280], [0.7, 1000], [0.5, 800]];
/** For a photo or screenshot all attempts in a row. */
const IMAGE_ATTEMPTS: [number, number][] = [[1, 1600], [1, 1000], [0.8, 1400], [0.6, 1200], [1, 700], [0.45, 1000], [1, 2400]];

/** Reads the camera picture again and again until `onText` accepts a code, or `stop` is called. */
export class QrScanner {
  private run = 0;
  private readonly canvas = document.createElement('canvas');

  start(video: HTMLVideoElement, onText: (text: string) => boolean): void {
    const run = ++this.run;
    let attempt = 0;
    const tick = async (): Promise<void> => {
      if (run !== this.run) return;
      if (video.readyState >= 2 && video.videoWidth > 0) {
        const texts: string[] = [];
        const native = await nativeDetector();
        if (native) {
          try {
            texts.push(...(await native.detect(video)).map((code) => code.rawValue).filter(Boolean));
          } catch {
            /* a frame that could not be read */
          }
        } else {
          const jsQr = await loadJsQr().catch(() => null);
          const [crop, maxSide] = VIDEO_ATTEMPTS[attempt++ % VIDEO_ATTEMPTS.length];
          const text = jsQr ? readRegion(jsQr, video, video.videoWidth, video.videoHeight, crop, maxSide, this.canvas, false) : null;
          if (text) texts.push(text);
        }
        if (run !== this.run) return;
        for (const text of texts) if (onText(text)) return;
      }
      window.setTimeout(() => void tick(), 140);
    };
    void tick();
  }

  stop(): void {
    this.run += 1;
  }
}

/** All codes found on a picture (a photo or a screenshot of a code). */
export async function readQrImage(bitmap: ImageBitmap): Promise<string[]> {
  const native = await nativeDetector();
  if (native) {
    try {
      const codes = (await native.detect(bitmap)).map((code) => code.rawValue).filter(Boolean);
      if (codes.length) return codes;
    } catch {
      /* fall back to jsQR */
    }
  }
  const jsQr = await loadJsQr();
  const canvas = document.createElement('canvas');
  for (const [crop, maxSide] of IMAGE_ATTEMPTS) {
    const text = readRegion(jsQr, bitmap, bitmap.width, bitmap.height, crop, maxSide, canvas, true);
    if (text) return [text];
  }
  return [];
}

/** Opens the back camera for scanning: sharp enough for a dense code, with continuous focus where offered. */
export async function startScanCamera(video: HTMLVideoElement): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera');
  const constraints = { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, advanced: [{ focusMode: 'continuous' }] } as unknown as MediaTrackConstraints;
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: constraints });
  } catch (error) {
    if (error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError')) throw error;
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } });
  }
  video.srcObject = stream;
  await video.play();
  return stream;
}
