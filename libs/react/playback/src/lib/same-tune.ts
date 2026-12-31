/**
 * Is this a tune we've heard before? Compares two recordings' notes beat by beat and looks for a long stretch that runs
 * alongside, allowing for beats dropped or added (Smith and Waterman's way of comparing DNA, 1981). Different players
 * vary a tune, so what counts is how much of it runs along, not whether the notes are the same.
 */
import type { OTTNote } from '@ot-tunes/notes';
import { listen } from './chord-chart';

/** A row for each beat: how much more than usual each of the twelve notes sounded. */
export type TuneSound = number[][];

const OTHERS = 0.5;
/** Notes that only match by chance score about this much, so it's taken off. */
const CHANCE = 0.18;
const SKIP = 0.5;
/**
 * Below this it's anybody's guess. On nine jam recordings cut in half, among sixty-nine tunes, these two named six rightly and none
 * wrongly. See docs/key-and-chords.md.
 */
const SURELY = 2.3;
const AHEAD = 1.12;

export function soundOf(
  melody: ReadonlyArray<OTTNote>,
  heard: ReadonlyArray<OTTNote> = melody
): TuneSound {
  const { pulse } = listen(melody, heard);
  const rows: number[][] = [];
  for (let i = 0; i + 1 < pulse.length; i += 2) {
    const from = pulse[i];
    const to = pulse[Math.min(pulse.length - 1, i + 2)];
    const row = new Array<number>(12).fill(0);
    const add = (n: OTTNote, weight: number) => {
      const overlap =
        Math.min(to, n.startTimeSeconds + n.durationSeconds) -
        Math.max(from, n.startTimeSeconds);
      if (overlap > 0) row[((n.pitchMidi % 12) + 12) % 12] += overlap * weight;
    };
    melody.forEach((n) => add(n, 1));
    heard.forEach((n) => add(n, OTHERS * n.amplitude));
    rows.push(row);
  }
  const usual = Array.from(
    { length: 12 },
    (_, p) => rows.reduce((sum, row) => sum + row[p], 0) / (rows.length || 1)
  );
  return rows.map((row) => {
    const more = row.map((v, p) => v - usual[p]);
    const size = Math.hypot(...more) || 1;
    return more.map((v) => v / size);
  });
}

function runsAlong(a: TuneSound, b: TuneSound, up: number): number {
  let best = 0;
  let last = new Float32Array(b.length + 1);
  for (const row of a) {
    const moved = row.map((_, p) => row[(p - up + 12) % 12]);
    const now = new Float32Array(b.length + 1);
    for (let j = 1; j <= b.length; j++) {
      const other = b[j - 1];
      let same = -CHANCE;
      for (let p = 0; p < 12; p++) same += moved[p] * other[p];
      now[j] = Math.max(
        0,
        last[j - 1] + same,
        last[j] - SKIP + same / 2,
        now[j - 1] - SKIP
      );
      if (now[j] > best) best = now[j];
    }
    last = now;
  }
  return best;
}

/** How much two recordings have in common, in whatever key each was played. Different tunes come out below about 2. */
export function inCommon(a: TuneSound, b: TuneSound): number {
  if (!a.length || !b.length) return 0;
  let best = 0;
  for (let up = 0; up < 12; up++) best = Math.max(best, runsAlong(a, b, up));
  return best / Math.sqrt(Math.min(a.length, b.length));
}

/** The one it plainly is, if any: well alike, and clearly more so than any other tune. */
export function plainlySame<T extends { name: string; score: number }>(
  scores: ReadonlyArray<T>
): T | null {
  const [best, ...rest] = [...scores].sort((a, b) => b.score - a.score);
  if (!best || best.score < SURELY) return null;
  // several recordings of one tune agree with each other, and aren't rivals
  const rival = rest.find((r) => r.name !== best.name);
  return !rival || best.score > rival.score * AHEAD ? best : null;
}
