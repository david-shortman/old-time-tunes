import type { OTTNote } from '@ot-tunes/notes';
import { addPitchBendsToNoteEvents, noteFramesToTime, outputToNotesPoly } from '@spotify/basic-pitch/esm/toMidi.js';
import { AUDIO_SAMPLE_RATE, CONTOURS_BINS_PER_SEMITONE, FFT_HOP } from './constants';
import { pickMelody } from './melody';
import type { ModelOutput } from './model';

export type PostprocessOptions = {
  onsetThreshold?: number;
  frameThreshold?: number;
  /** drop notes shorter than this; 58 keeps fast runs, 128 (Basic Pitch's default) drops more ghosts */
  minNoteLengthMs?: number;
  minFrequencyHz?: number;
  maxFrequencyHz?: number;
  melodiaTrick?: boolean;
  /** one note at a time, for solo instruments */
  monophonic?: boolean;
  /** an overlapping note quieter than this fraction of the current one is a harmonic ghost */
  ghostRatio?: number;
  /** MIDI pitches of the open strings, when we know the tuning: a drone is always one of them */
  openStrings?: ReadonlyArray<number> | null;
};

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const midiToNoteName = (midi: number): string => `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;

/** Turn the model's frame activations into notes, matching the Python API's defaults. */
export function outputToNotes(output: ModelOutput, o: PostprocessOptions = {}): OTTNote[] {
  const minNoteLenFrames = Math.round(((o.minNoteLengthMs ?? 58) / 1000) * (AUDIO_SAMPLE_RATE / FFT_HOP));
  const poly = outputToNotesPoly(
    output.note,
    output.onset,
    o.onsetThreshold ?? 0.5,
    o.frameThreshold ?? 0.3,
    minNoteLenFrames,
    true,
    o.maxFrequencyHz ?? null,
    o.minFrequencyHz ?? null,
    o.melodiaTrick ?? true
  );
  const bent = addPitchBendsToNoteEvents(output.contour, poly);
  const timed = noteFramesToTime(bent);
  let notes: OTTNote[] = timed.map((n) => ({
    noteName: midiToNoteName(n.pitchMidi),
    startTimeSeconds: n.startTimeSeconds,
    durationSeconds: n.durationSeconds,
    amplitude: n.amplitude,
    pitchBends: (n.pitchBends ?? []).map((b) => b / CONTOURS_BINS_PER_SEMITONE),
    pitchMidi: n.pitchMidi,
  }));
  if (o.monophonic ?? true) notes = pickMelody(notes, o);
  return notes.sort((a, b) => a.startTimeSeconds - b.startTimeSeconds);
}
