/**
 * Path A: picture by picture with WebCodecs. Each picture is drawn for its own moment (i / fps),
 * encoded at once and kept only as encoded bytes; the time it takes does not change the video.
 */
import { aacConfig, adtsHeaderLength, rawAacFrame, type AscSource } from './aac';
import { AVC_CODECS } from './capabilities';
import { AAC_FRAME, mp4Parts, opusPreSkip, withParameterSets, type Mp4Audio, type Mp4Sample, type Mp4Video } from './mp4';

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
/** The same video in landscape (1280 × 720). */
export const WIDE_VIDEO_SETTINGS: VideoSettings = { ...VIDEO_SETTINGS, width: VIDEO_SETTINGS.height, height: VIDEO_SETTINGS.width };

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

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((value, i) => value === b[i]);

/** What the video encoder handed out, for the lab's report. */
export interface VideoNotes {
  keyFrames: number;
  /** How often a later key frame came with other parameter sets (SPS/PPS) than the first. */
  descriptionChanges: number;
  /** Shortest and longest gap between pictures, microseconds. */
  gaps: [number, number];
}

/** What the audio encoder handed out, for the lab's report. */
export interface AudioNotes {
  /** The description the encoder gave, as it was; null if none. */
  given: Uint8Array | null;
  /** AAC: where the AudioSpecificConfig in the file comes from. */
  ascSource: AscSource | null;
  /** Packets without a duration (missing or 0). */
  missingDurations: number;
  /** AAC packets that came with an ADTS header (taken off in the file). */
  adtsFrames: number;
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
  draw: (index: number) => HTMLCanvasElement | OffscreenCanvas | Promise<HTMLCanvasElement | OffscreenCanvas>,
  progress: (done: number) => void,
  cancelled: () => boolean,
): Promise<{ video: Mp4Video; notes: VideoNotes }> {
  const samples: Mp4Sample[] = [];
  let description: Uint8Array | null = null;
  let current: Uint8Array | null = null;
  let descriptionChanges = 0;
  let failure: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      const desc = metadata?.decoderConfig?.description;
      if (desc) {
        const given = copyBytes(desc);
        if (!description) description = given;
        else if (!sameBytes(given, current ?? description)) descriptionChanges += 1;
        current = given;
      }
      let data: Uint8Array = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      // New parameter sets after the start: the file has room for only one set in its header, so
      // the new ones go in front of the picture that needs them.
      if (description && current && chunk.type === 'key' && !sameBytes(current, description)) data = withParameterSets(data, current, description);
      samples.push({ data, timestamp: chunk.timestamp, duration: chunk.duration || Math.round(1e6 / settings.fps), key: chunk.type === 'key' });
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
      const drawing = draw(i);
      const canvas = drawing instanceof Promise ? await drawing : drawing;
      if (cancelled()) throw new Cancelled();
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
  const times = samples.map((sample) => sample.timestamp).sort((a, b) => a - b);
  const gaps = times.slice(1).map((time, i) => time - times[i]);
  return {
    video: { width: settings.width, height: settings.height, description, samples },
    notes: {
      keyFrames: samples.filter((sample) => sample.key).length,
      descriptionChanges,
      gaps: gaps.length ? [Math.min(...gaps), Math.max(...gaps)] : [0, 0],
    },
  };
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

export async function encodeAudio(buffer: AudioBuffer, codec: 'aac' | 'opus'): Promise<{ audio: Mp4Audio; notes: AudioNotes }> {
  const sampleRate = buffer.sampleRate;
  const channels = Math.min(2, buffer.numberOfChannels);
  const samples: Mp4Sample[] = [];
  let description: Uint8Array | null = null;
  let failure: Error | null = null;
  const frameSize = codec === 'aac' ? AAC_FRAME : Math.round(sampleRate / 50);
  let missingDurations = 0;
  const encoder = new AudioEncoder({
    output: (chunk, metadata) => {
      const desc = metadata?.decoderConfig?.description;
      if (desc && !description) description = copyBytes(desc);
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      if (!chunk.duration) missingDurations += 1;
      samples.push({ data, timestamp: chunk.timestamp, duration: chunk.duration || Math.round((frameSize * 1e6) / sampleRate) });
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
  const given = description as Uint8Array | null;
  const notes: AudioNotes = { given, ascSource: null, missingDurations, adtsFrames: 0 };
  if (codec === 'opus') return { audio: { codec, sampleRate, channels, preSkip: opusPreSkip(given), samples }, notes };
  const asc = aacConfig(given, sampleRate, channels, samples[0]?.data);
  notes.ascSource = asc.source;
  notes.adtsFrames = samples.filter((sample) => adtsHeaderLength(sample.data) > 0).length;
  return { audio: { codec, sampleRate, channels, description: asc.config, samples }, notes };
}

/** A whole path-A video and what went into it. */
export interface Mp4Result {
  blob: Blob;
  config: VideoEncoderConfig;
  video: Mp4Video;
  videoNotes: VideoNotes;
  /** Null without music, or where the device encodes neither AAC nor Opus. */
  audio: Mp4Audio | null;
  audioNotes: AudioNotes | null;
  /** Milliseconds the pictures took (drawing and encoding). */
  pictureMs: number;
}

/**
 * Path A from start to file: `frames` pictures from `draw(i)` as H.264, the music (if any) as AAC or
 * Opus, and an MP4 of our own without metadata. Used by the tour flight's video and the video lab.
 */
export async function makeMp4(options: {
  settings: VideoSettings;
  frames: number;
  draw: (index: number) => HTMLCanvasElement | OffscreenCanvas | Promise<HTMLCanvasElement | OffscreenCanvas>;
  music: AudioBuffer | null;
  onPicture: (done: number) => void;
  onSound?: () => void;
  cancelled: () => boolean;
}): Promise<Mp4Result> {
  const { settings, frames, music } = options;
  const config = await chooseVideoConfig(settings, AVC_CODECS.map((c) => c.codec));
  if (!config) throw new Error('Dieses Gerät hat keinen H.264-Encoder für WebCodecs.');
  const audioCodec = music ? await chooseAudioCodec() : null;
  const started = performance.now();
  const { video, notes: videoNotes } = await encodeVideo(config, settings, frames, options.draw, options.onPicture, options.cancelled);
  const pictureMs = performance.now() - started;
  let audio: Mp4Audio | null = null;
  let audioNotes: AudioNotes | null = null;
  if (music && audioCodec) {
    if (options.cancelled()) throw new Cancelled();
    options.onSound?.();
    ({ audio, notes: audioNotes } = await encodeAudio(music, audioCodec));
  }
  const blob = new Blob(mp4Parts(video, audio) as BlobPart[], { type: 'video/mp4' });
  return { blob, config, video, videoNotes, audio, audioNotes, pictureMs };
}

/** What decoding a track's sound gave: its length and the loudest sample (0 … 1; null if not measurable). */
export interface AudioProbe {
  seconds: number;
  peak: number | null;
}

function loudest(values: ArrayLike<number>, scale: number): number {
  let max = 0;
  for (let i = 0; i < values.length; i += 1) max = Math.max(max, Math.abs(values[i]));
  return max / scale;
}

/** The loudest sample of the first channel; null where the browser does not give the numbers. */
function peakOf(data: AudioData): number | null {
  try {
    const plane = new Float32Array(data.numberOfFrames);
    data.copyTo(plane, { planeIndex: 0, format: 'f32-planar' });
    return loudest(plane, 1);
  } catch {
    // This browser does not convert; take the samples as they come.
  }
  try {
    const size = data.allocationSize({ planeIndex: 0 });
    if (data.format === 'f32' || data.format === 'f32-planar') {
      const plane = new Float32Array(size / 4);
      data.copyTo(plane, { planeIndex: 0 });
      return loudest(plane, 1);
    }
    if (data.format === 's16' || data.format === 's16-planar') {
      const plane = new Int16Array(size / 2);
      data.copyTo(plane, { planeIndex: 0 });
      return loudest(plane, 32_768);
    }
  } catch {
    // Not measurable.
  }
  return null;
}

/**
 * Decodes the sound as it goes into the file (the same AudioSpecificConfig, the same frames) on
 * this device. `description` replaces the one of the track, to try the encoder's own.
 */
export async function probeAudio(audio: Mp4Audio, description?: Uint8Array | null): Promise<AudioProbe> {
  if (typeof AudioDecoder === 'undefined') throw new Error('Dieser Browser hat keinen AudioDecoder.');
  let frames = 0;
  let peak: number | null = null;
  let failure: Error | null = null;
  const decoder = new AudioDecoder({
    output: (data) => {
      frames += data.numberOfFrames;
      const level = peakOf(data);
      if (level !== null) peak = Math.max(peak ?? 0, level);
      data.close();
    },
    error: (error) => {
      failure = error instanceof Error ? error : new Error(String(error));
    },
  });
  const config: AudioDecoderConfig =
    audio.codec === 'aac'
      ? {
          codec: 'mp4a.40.2',
          sampleRate: audio.sampleRate,
          numberOfChannels: audio.channels,
          description: description ?? aacConfig(audio.description, audio.sampleRate, audio.channels, audio.samples[0]?.data).config,
        }
      : { codec: 'opus', sampleRate: audio.sampleRate, numberOfChannels: audio.channels };
  try {
    decoder.configure(config);
    let time = 0;
    for (const sample of audio.samples) {
      if (failure) break;
      const data = audio.codec === 'aac' ? rawAacFrame(sample.data) : sample.data;
      if (!data.length) continue;
      decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(time), data }));
      time += audio.codec === 'aac' ? (AAC_FRAME * 1e6) / audio.sampleRate : sample.duration;
      while (decoder.decodeQueueSize > 16 && !failure) await pause(1);
    }
    if (!failure) await decoder.flush();
  } catch (error) {
    failure ??= error instanceof Error ? error : new Error(String(error));
  } finally {
    if (decoder.state !== 'closed') decoder.close();
  }
  if (failure) throw failure;
  return { seconds: frames / audio.sampleRate, peak };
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
