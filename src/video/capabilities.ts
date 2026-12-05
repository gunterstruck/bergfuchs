/**
 * What this device can do for a video: WebCodecs encoders (path A), MediaRecorder formats (path B),
 * and sharing a video file. Nothing is sent anywhere; the result is shown and can be copied by hand.
 */
import { canShareFiles } from '../app/shareFile';

export const AVC_CODECS = [
  { codec: 'avc1.42E01F', label: 'H.264 Baseline 3.1' },
  { codec: 'avc1.4D4028', label: 'H.264 Main 4.0' },
  { codec: 'avc1.640028', label: 'H.264 High 4.0' },
] as const;

export const AUDIO_CODECS = [
  { codec: 'mp4a.40.2', label: 'AAC', key: 'aac' },
  { codec: 'opus', label: 'Opus', key: 'opus' },
] as const;

/** MediaRecorder formats, the most useful first: MP4 (plays everywhere, also in messengers), then WebM. */
export const RECORDER_TYPES = [
  'video/mp4;codecs="avc1.42E01F,mp4a.40.2"',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4;codecs=avc1,opus',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
] as const;

export type Container = 'mp4' | 'webm' | 'mkv';

/**
 * The container a MIME type names. The file name follows it: a WebM file is never called .mp4.
 * (Chrome's recorder can also report Matroska, e.g. for H.264 in WebM.)
 */
export function containerOf(mimeType: string): Container | null {
  const type = mimeType.trim().toLowerCase().split(';')[0].trim();
  if (type === 'video/mp4' || type === 'audio/mp4') return 'mp4';
  if (type === 'video/webm' || type === 'audio/webm') return 'webm';
  if (type === 'video/x-matroska' || type === 'video/matroska') return 'mkv';
  return null;
}

/** A neutral file name: no place, no date, no tour name. */
export function videoFileName(mimeType: string, path: 'a' | 'b'): string {
  const container = containerOf(mimeType);
  if (!container) throw new Error(`Unbekanntes Videoformat: ${mimeType}`);
  return `bergfuchs-videotest-${path}.${container}`;
}

/** The first MediaRecorder format the browser takes, or null. */
export function recorderType(isTypeSupported: (type: string) => boolean): string | null {
  for (const type of RECORDER_TYPES) {
    try {
      if (isTypeSupported(type)) return type;
    } catch {
      // Some browsers throw for types they do not know.
    }
  }
  return null;
}

export interface Capabilities {
  webgl2: boolean;
  video: { codec: string; label: string; supported: boolean; hardware: boolean }[];
  audio: { codec: string; label: string; key: 'aac' | 'opus'; supported: boolean }[];
  recorder: { type: string; supported: boolean }[];
  /** Whether the share sheet takes an MP4 file; null where the browser cannot share files at all. */
  shareVideo: boolean | null;
  /** Whether the page runs as the installed app. */
  installed: boolean;
}

async function videoSupported(codec: string, width: number, height: number, hardwareAcceleration: HardwareAcceleration): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined') return false;
  try {
    const result = await VideoEncoder.isConfigSupported({ codec, width, height, bitrate: 5_000_000, framerate: 30, hardwareAcceleration, avc: { format: 'avc' } });
    return Boolean(result.supported);
  } catch {
    return false;
  }
}

async function audioSupported(codec: string): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined') return false;
  try {
    const result = await AudioEncoder.isConfigSupported({ codec, sampleRate: 48_000, numberOfChannels: 2, bitrate: 128_000 });
    return Boolean(result.supported);
  } catch {
    return false;
  }
}

/** Whether the share sheet takes the file; null where the browser cannot share files at all. */
export function canShareFile(file: File, nav: Navigator = navigator): boolean | null {
  return typeof nav.canShare === 'function' ? canShareFiles(file, nav) : null;
}

export async function probeCapabilities(width = 720, height = 1280): Promise<Capabilities> {
  const canvas = document.createElement('canvas');
  const webgl2 = Boolean(canvas.getContext('webgl2'));
  const video = await Promise.all(
    AVC_CODECS.map(async ({ codec, label }) => ({
      codec,
      label,
      supported: await videoSupported(codec, width, height, 'no-preference'),
      hardware: await videoSupported(codec, width, height, 'prefer-hardware'),
    })),
  );
  const audio = await Promise.all(AUDIO_CODECS.map(async ({ codec, label, key }) => ({ codec, label, key, supported: await audioSupported(codec) })));
  const recorder = RECORDER_TYPES.map((type) => {
    let supported = false;
    try {
      supported = typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type);
    } catch {
      supported = false;
    }
    return { type, supported };
  });
  const shareVideo = canShareFile(new File([new Uint8Array(16)], 'test.mp4', { type: 'video/mp4' }));
  const installed = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return { webgl2, video, audio, recorder, shareVideo, installed };
}
