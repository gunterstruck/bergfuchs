/**
 * Path B: a real-time recording of a canvas with MediaRecorder. The browser picks format and
 * quality; when the device is busy, pictures are dropped. The file type is the one the recorder
 * really wrote.
 */
import { Cancelled } from './encode';

export interface Recording {
  blob: Blob;
  mimeType: string;
  /** Pictures drawn during the recording (fewer than seconds × fps when the device was busy). */
  drawn: number;
}

/**
 * Records `seconds` of `canvas` while `draw(t)` paints it for the time t (seconds since the start)
 * on every animation frame. `audio`: a buffer played into the recording (not to the speakers),
 * with an AudioContext that was created during the tap that started it.
 */
export async function recordCanvas(options: {
  canvas: HTMLCanvasElement;
  seconds: number;
  fps: number;
  mimeType: string;
  bitrate: number;
  draw: (seconds: number) => void;
  audio?: { context: AudioContext; buffer: AudioBuffer } | null;
  progress: (seconds: number) => void;
  cancelled: () => boolean;
}): Promise<Recording> {
  const { canvas, seconds, fps, mimeType, bitrate, draw, audio, progress, cancelled } = options;
  options.draw(0);
  const stream = canvas.captureStream(fps);
  let source: AudioBufferSourceNode | null = null;
  if (audio) {
    await audio.context.resume();
    const destination = audio.context.createMediaStreamDestination();
    source = audio.context.createBufferSource();
    source.buffer = audio.buffer;
    source.connect(destination);
    for (const track of destination.stream.getAudioTracks()) stream.addTrack(track);
  }
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate, audioBitsPerSecond: 128_000 });
  const parts: Blob[] = [];
  recorder.addEventListener('dataavailable', (event) => {
    if (event.data.size) parts.push(event.data);
  });
  const stopped = new Promise<void>((resolve, reject) => {
    recorder.addEventListener('stop', () => resolve());
    recorder.addEventListener('error', (event) => reject((event as Event & { error?: Error }).error ?? new Error('Die Aufnahme ist fehlgeschlagen.')));
  });
  let drawn = 0;
  let aborted = false;
  recorder.start(1_000);
  source?.start();
  const start = performance.now();
  await new Promise<void>((resolve) => {
    const step = (now: number) => {
      const t = (now - start) / 1_000;
      if (cancelled()) {
        aborted = true;
        resolve();
        return;
      }
      if (t >= seconds) {
        resolve();
        return;
      }
      draw(t);
      drawn += 1;
      progress(t);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  draw(seconds);
  recorder.stop();
  source?.stop();
  await stopped;
  for (const track of stream.getTracks()) track.stop();
  if (aborted) throw new Cancelled();
  const type = recorder.mimeType || mimeType;
  return { blob: new Blob(parts, { type }), mimeType: type, drawn };
}
