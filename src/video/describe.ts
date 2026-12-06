/**
 * The tracks of a path-A video in words, for the lab's report: what the encoders handed out and
 * what went into the file. No place, no time, nothing personal.
 */
import type { AudioNotes, AudioProbe, VideoNotes } from './encode';
import { AAC_FRAME, type Mp4Audio, type Mp4Video } from './mp4';

const number = (value: number, digits = 1) => value.toLocaleString('de-DE', { maximumFractionDigits: digits });
const ms = (microseconds: number) => `${number(microseconds / 1_000)} ms`;

export function describeVideoTrack(video: Mp4Video, notes: VideoNotes): string {
  const [shortest, longest] = notes.gaps;
  const gaps = ms(shortest) === ms(longest) ? `Abstand ${ms(shortest)}` : `Abstand ${ms(shortest)} bis ${ms(longest)}`;
  const changes = notes.descriptionChanges ? `Kennung ${notes.descriptionChanges}× gewechselt (im Bild nachgetragen)` : 'Kennung gleichbleibend';
  return `Bild: ${video.samples.length} Bilder, ${notes.keyFrames} Schlüsselbilder, ${gaps}, ${changes}`;
}

/** Seconds of sound the file holds. */
export function audioSeconds(audio: Mp4Audio): number {
  const frames = audio.samples.filter((sample) => sample.data.length > 0);
  return audio.codec === 'aac' ? (frames.length * AAC_FRAME) / audio.sampleRate : frames.reduce((sum, sample) => sum + sample.duration, 0) / 1e6;
}

export function describeAudioTrack(audio: Mp4Audio, notes: AudioNotes): string {
  const given = notes.given?.length ?? 0;
  const parts = [
    `Ton: ${audio.codec === 'aac' ? 'AAC' : 'Opus'} ${number(audio.sampleRate / 1_000)} kHz, ${audio.channels} Kanäle, ${audio.samples.length} Pakete = ${number(audioSeconds(audio))} s`,
  ];
  if (audio.codec === 'aac') {
    const source = {
      encoder: `Kennung vom Encoder (${given} Bytes)`,
      unwrapped: `Kennung aus Apple-Hülle ausgepackt (Encoder: ${given} Bytes)`,
      adts: 'Kennung aus ADTS-Kopf gebildet',
      built: given ? `Kennung selbst gebildet (Encoder-Angabe mit ${given} Bytes unbrauchbar)` : 'Kennung selbst gebildet (Encoder gab keine)',
    }[notes.ascSource ?? 'built'];
    parts.push(source);
  } else parts.push(given ? `Kennung vom Encoder (${given} Bytes)` : 'ohne Kennung vom Encoder');
  if (notes.missingDurations) parts.push(`Längenangabe fehlte bei ${notes.missingDurations} Paketen`);
  if (notes.adtsFrames) parts.push(`ADTS-Kopf bei ${notes.adtsFrames} Paketen entfernt`);
  return parts.join(', ');
}

/** The result of the sound check in words. */
export function describeProbe(probe: AudioProbe): string {
  const length = `${number(probe.seconds)} s dekodiert`;
  if (probe.peak === null) return `${length}, Pegel nicht messbar`;
  if (probe.peak < 0.001) return `stumm (${length})`;
  return `hörbar, ${length}, lauteste Stelle ${number(probe.peak * 100, 0)} %`;
}
