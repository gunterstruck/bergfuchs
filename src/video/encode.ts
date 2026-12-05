/**
 * Path A: picture by picture with WebCodecs. Each picture is drawn for its own moment (i / fps),
 * encoded at once and kept only as encoded bytes; the time it takes does not change the video.
 */
import { opusPreSkip, type Mp4Audio, type Mp4Sample, type Mp4Video } from './mp4';

export interface VideoSettings {
  width: number;
  height: number;
  fps: number;
  /** Bits per second. */
  bitrate: number;
  /** A key frame every so many seconds. */
  keySeconds: number;
}

export const VIDEO_SETTINGS: VideoSettings = { width: 720, height: 1280, fps: 30, bitrate: 5_000_000, keySeconds: 2 };

/** The first H.264 profile the device encodes at this size. */
export async function chooseVideoConfig(settings: VideoSettings, codecs: readonly string[]): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const codec of codecs) {
    const config: VideoEncoderConfig = {
      codec,
      width: settings.width,
      height: settings.height,
      bitrate: settings.bitrate,
      framerate: settings.fps,
      latencyMode: 'quality',
      avc: { format: 'avc' },
    };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
    } catch {
      // Next one.
    }
  }
  return null;
}

/** A copy of a decoder description, whatever kind of buffer the browser gave. */
function copyBytes(source: AllowSharedBufferSource): Uint8Array {
  return ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength).slice() : new Uint8Array(source).slice();
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class Cancelled extends Error {
  constructor() {
    super('Abgebrochen.');
  }
}

/**
 * Encodes `frames` pictures. `draw(i)` paints picture i and returns the canvas to take it from.
 * `progress(i)` after each one; `cancelled()` is asked between pictures.
 */
export async function encodeVideo(
  config: VideoEncoderConfig,
  settings: VideoSettings,
  frames: number,
  draw: (index: number) => HTMLCanvasElement | OffscreenCanvas,
  progress: (done: number) => void,
  cancelled: () => boolean,
): Promise<Mp4Video> {
  const samples: Mp4Sample[] = [];
  let description: Uint8Array | null = null;
  let failure: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      const desc = metadata?.decoderConfig?.description;
      if (desc && !description) description = copyBytes(desc);
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, timestamp: chunk.timestamp, duration: chunk.duration ?? Math.round(1e6 / settings.fps), key: chunk.type === 'key' });
    },
    error: (error) => {
      failure = error instanceof Error ? error : new Error(String(error));
    },
  });
  encoder.configure(config);
  const keyEvery = Math.max(1, Math.round(settings.keySeconds * settings.fps));
  try {
    for (let i = 0; i < frames; i += 1) {
      if (cancelled()) throw new Cancelled();
      if (failure) throw failure;
      const canvas = draw(i);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / settings.fps), duration: Math.round(1e6 / settings.fps) });
      encoder.encode(frame, { keyFrame: i % keyEvery === 0 });
      frame.close();
      progress(i + 1);
      // Not too many pictures waiting for the encoder (memory), and a moment for the page to update.
      while (encoder.encodeQueueSize > 3 && !failure) await pause(2);
      if (i % 3 === 2) await pause(0);
    }
    await encoder.flush();
    if (failure) throw failure;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  if (!description) throw new Error('Der Encoder hat keine H.264-Beschreibung (avcC) geliefert.');
  return { width: settings.width, height: settings.height, description, samples };
}

/** AAC where the device has it (plays everywhere), else Opus; null if neither. */
export async function chooseAudioCodec(): Promise<'aac' | 'opus' | null> {
  if (typeof AudioEncoder === 'undefined') return null;
  for (const [key, codec] of [['aac', 'mp4a.40.2'], ['opus', 'opus']] as const) {
    try {
      if ((await AudioEncoder.isConfigSupported({ codec, sampleRate: 48_000, numberOfChannels: 2, bitrate: 128_000 })).supported) return key;
    } catch {
      // Next one.
    }
  }
  return null;
}

/** AAC-LC, 48 kHz, stereo: the AudioSpecificConfig, if the encoder does not give one. */
const AAC_LC_48K_STEREO = Uint8Array.of(0x11, 0x90);

export async function encodeAudio(buffer: AudioBuffer, codec: 'aac' | 'opus'): Promise<Mp4Audio> {
  const sampleRate = buffer.sampleRate;
  const channels = Math.min(2, buffer.numberOfChannels);
  const samples: Mp4Sample[] = [];
  let description: Uint8Array | null = null;
  let failure: Error | null = null;
  const frameSize = codec === 'aac' ? 1024 : Math.round(sampleRate / 50);
  const encoder = new AudioEncoder({
    output: (chunk, metadata) => {
      const desc = metadata?.decoderConfig?.description;
      if (desc && !description) description = copyBytes(desc);
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, timestamp: chunk.timestamp, duration: chunk.duration ?? Math.round((frameSize * 1e6) / sampleRate) });
    },
    error: (error) => {
      failure = error instanceof Error ? error : new Error(String(error));
    },
  });
  encoder.configure({ codec: codec === 'aac' ? 'mp4a.40.2' : 'opus', sampleRate, numberOfChannels: channels, bitrate: 128_000 });
  const block = Math.round(sampleRate / 10);
  try {
    for (let start = 0; start < buffer.length; start += block) {
      if (failure) throw failure;
      const length = Math.min(block, buffer.length - start);
      const planes = new Float32Array(length * channels);
      for (let c = 0; c < channels; c += 1) planes.set(buffer.getChannelData(c).subarray(start, start + length), c * length);
      const data = new AudioData({ format: 'f32-planar', sampleRate, numberOfFrames: length, numberOfChannels: channels, timestamp: Math.round((start * 1e6) / sampleRate), data: planes });
      encoder.encode(data);
      data.close();
      while (encoder.encodeQueueSize > 8 && !failure) await pause(1);
    }
    await encoder.flush();
    if (failure) throw failure;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  return codec === 'aac'
    ? { codec, sampleRate, channels, description: description ?? AAC_LC_48K_STEREO, samples }
    : { codec, sampleRate, channels, preSkip: opusPreSkip(description), samples };
}

/**
 * The music for a video of `seconds`: from the start of the piece, faded in and out, at `volume`.
 * Decoded and mixed on the device (OfflineAudioContext), 48 kHz stereo.
 */
export async function renderMusic(url: string, seconds: number, volume = 0.8, fadeIn = 0.6, fadeOut = 1.5): Promise<AudioBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Die Musik ließ sich nicht laden.');
  const encoded = await response.arrayBuffer();
  const sampleRate = 48_000;
  const length = Math.max(1, Math.round(seconds * sampleRate));
  const context = new OfflineAudioContext(2, length, sampleRate);
  const decoded = await context.decodeAudioData(encoded);
  const source = context.createBufferSource();
  source.buffer = decoded;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0, 0);
  gain.gain.linearRampToValueAtTime(volume, Math.min(fadeIn, seconds / 3));
  gain.gain.setValueAtTime(volume, Math.max(fadeIn, seconds - fadeOut));
  gain.gain.linearRampToValueAtTime(0, seconds);
  source.connect(gain).connect(context.destination);
  source.start(0);
  return context.startRendering();
}
