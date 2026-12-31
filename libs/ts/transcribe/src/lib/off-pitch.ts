import type { OTTNote } from '@ot-tunes/notes';
import { CONTOURS_BINS_PER_SEMITONE } from './constants';
import { midiToNoteName } from './postprocess';

/** A note in tune peaks in the middle one of its three. (Measured with sounds of known pitch, and on nine jams.) */
const MIDDLE = 1;

/**
 * How far a recording is from concert pitch, in semitones: -0.5 to 0.5, more being sharp. `contours` says how strongly
 * each third of a semitone sounded at each moment. Every clear peak votes for how far it is from the nearest note.
 */
export function offPitch(contours: ReadonlyArray<ArrayLike<number>>): number {
  let [x, y] = [0, 0];
  for (const row of contours)
    for (let i = 1; i < row.length - 1; i++) {
      const [below, here, above] = [row[i - 1], row[i], row[i + 1]];
      if (here < 0.3 || here < below || here <= above) continue;
      // the top of the curve through the three of them
      const bend = below - 2 * here + above;
      const at = i + (bend ? (0.5 * (below - above)) / bend : 0);
      const turn = (2 * Math.PI * (at - MIDDLE)) / CONTOURS_BINS_PER_SEMITONE;
      x += here * Math.cos(turn);
      y += here * Math.sin(turn);
    }
  return x || y ? Math.atan2(y, x) / (2 * Math.PI) : 0;
}

/** Play it slower by this ratio, which lowers it, or faster when it's under 1. */
export function retune(samples: Float32Array, slower: number): Float32Array {
  const out = new Float32Array(Math.floor(samples.length * slower));
  for (let i = 0; i < out.length; i++) {
    const at = i / slower;
    const a = Math.floor(at);
    const next = samples[a + 1] ?? samples[a];
    out[i] = samples[a] + (next - samples[a]) * (at - a);
  }
  return out;
}

const OPEN_STRINGS = [7, 2, 9, 4];

/**
 * Nearly half a semitone off could be sharp of one key or flat of the next. Fiddlers keep to keys that use the open
 * strings, so if moving everything over by one gives far more of those, it was the other key.
 */
export function otherWay(notes: OTTNote[], off: number): OTTNote[] {
  if (Math.abs(off) < 0.35) return notes;
  const by = Math.sign(off);
  const open = (move: number) =>
    notes
      .filter((n) => OPEN_STRINGS.includes((n.pitchMidi + move + 12) % 12))
      .reduce((sum, n) => sum + n.durationSeconds, 0);
  return open(by) > open(0) * 1.3
    ? notes.map((n) => ({
        ...n,
        pitchMidi: n.pitchMidi + by,
        noteName: midiToNoteName(n.pitchMidi + by),
      }))
    : notes;
}
