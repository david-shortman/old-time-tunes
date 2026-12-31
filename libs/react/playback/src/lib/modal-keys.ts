/** Keys as old-time players use them: major, mixolydian, dorian and minor. */
import type { OTTNote } from '@ot-tunes/notes';

export const MODES = ['major', 'mixolydian', 'dorian', 'minor'] as const;
export type ModeName = (typeof MODES)[number];
export type ModalKey = { tonic: number; mode: ModeName };

export const SCALE: Record<ModeName, readonly number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
};

export const pitchClass = (n: number) => ((n % 12) + 12) % 12;
export const sameKey = (a: ModalKey, b: ModalKey) =>
  a.tonic === b.tonic && a.mode === b.mode;

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_PITCH = [0, 2, 4, 5, 7, 9, 11];
/** how a player names each tonic: B flat, never A sharp */
const MAJOR_TONICS = 'C Db D Eb E F F# G Ab A Bb B'.split(' ');
const MINOR_TONICS = 'C C# D Eb E F F# G G# A Bb B'.split(' ');
/** how many letters above the tonic each semitone is written: the flat seventh of A is G, not F double sharp */
const STEPS = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6];

const tonicName = (k: ModalKey) =>
  (k.mode === 'major' || k.mode === 'mixolydian' ? MAJOR_TONICS : MINOR_TONICS)[
    k.tonic
  ];
const pretty = (name: string) => name.replace('#', '♯').replace('b', '♭');

/** A note's name as it's written in this key: B♭ in F, A♯ in B. */
export function nameIn(key: ModalKey, pitch: number): string {
  const tonic = tonicName(key);
  const letter =
    (LETTERS.indexOf(tonic[0]) + STEPS[pitchClass(pitch - key.tonic)]) % 7;
  const off = pitchClass(pitch - LETTER_PITCH[letter] + 6) - 6;
  if (Math.abs(off) > 1) return pretty(MAJOR_TONICS[pitchClass(pitch)]);
  return `${LETTERS[letter]}${off === 1 ? '♯' : off === -1 ? '♭' : ''}`;
}

export const keyName = (k: ModalKey) => `${pretty(tonicName(k))} ${k.mode}`;

/** Read a key someone wrote: "Bb major", "A# minor", "A dorian". "A modal" and anything vague is null. */
export function readKey(text: string): ModalKey | null {
  const m = /^([A-G])([b#♭♯]?) (major|mixolydian|dorian|minor)$/.exec(
    text.trim()
  );
  if (!m) return null;
  const shift = !m[2] ? 0 : m[2] === 'b' || m[2] === '♭' ? -1 : 1;
  return {
    tonic: pitchClass(LETTER_PITCH[LETTERS.indexOf(m[1])] + shift),
    mode: m[3] as ModeName,
  };
}

/** How much of a tune each step of the scale gets, roughly. Everything outside the scale shares what's left. */
const SHARE: Record<ModeName, Record<number, number>> = {
  major: { 0: 0.23, 2: 0.14, 4: 0.17, 5: 0.08, 7: 0.17, 9: 0.12, 11: 0.06 },
  mixolydian: {
    0: 0.23,
    2: 0.14,
    4: 0.16,
    5: 0.08,
    7: 0.17,
    9: 0.11,
    10: 0.08,
  },
  dorian: { 0: 0.24, 2: 0.13, 3: 0.14, 5: 0.1, 7: 0.17, 9: 0.07, 10: 0.12 },
  minor: { 0: 0.24, 2: 0.13, 3: 0.15, 5: 0.1, 7: 0.17, 8: 0.06, 10: 0.12 },
};
const OUTSIDE = 0.006;

/** Most tunes are major. Slippery Hill marks 15.2% of its A tunes as modal (docs/recording-loop.md). */
const MODE_ODDS: Record<ModeName, number> = {
  major: 0.6,
  mixolydian: 0.16,
  dorian: 0.14,
  minor: 0.1,
};
/** The keys fiddlers play in. A nudge, not a rule: the rest aren't ruled out. */
const TONIC_ODDS = [3, 0.4, 5, 0.4, 2, 1, 0.4, 5, 0.4, 5, 1, 1];

/** How far to trust each clue. Settled on made-up tunes; see docs/key-and-chords.md. */
const TRUST = { notes: 16, endings: 3.2, bass: 1.6, start: 0.7 };

export type KeyClues = {
  /** the tune, one note at a time */
  melody: ReadonlyArray<OTTNote>;
  /** everything that sounded */
  heard: ReadonlyArray<OTTNote>;
  /** the notes that end parts, and the last of all: where home usually is */
  endings: ReadonlyArray<number>;
};
export type KeyGuess = { key: ModalKey; chance: number };

const share = (hist: number[]) => {
  const total = hist.reduce((a, b) => a + b, 0) || 1;
  return hist.map((h) => h / total);
};

/** Every key with its chance, likeliest first. The chances add up to 1. */
export function rankKeys({ melody, heard, endings }: KeyClues): KeyGuess[] {
  const notes = new Array<number>(12).fill(0);
  const bass = new Array<number>(12).fill(0);
  for (const n of melody)
    notes[pitchClass(n.pitchMidi)] += Math.min(1, n.durationSeconds);
  for (const n of heard) {
    const w = Math.min(1, n.durationSeconds) * n.amplitude;
    notes[pitchClass(n.pitchMidi)] += w * 0.35;
    if (n.pitchMidi < 53) bass[pitchClass(n.pitchMidi)] += w;
  }
  const ends = new Array<number>(12).fill(0);
  for (const p of endings) ends[pitchClass(p)]++;
  const [ofNotes, ofBass, ofEnds] = [notes, bass, ends].map(share);
  const all = MODES.flatMap((mode) =>
    Array.from({ length: 12 }, (_, tonic) => {
      let score = Math.log(MODE_ODDS[mode]) + Math.log(TONIC_ODDS[tonic] / 25);
      ofNotes.forEach((w, p) => {
        score +=
          TRUST.notes *
          w *
          Math.log(SHARE[mode][pitchClass(p - tonic)] ?? OUTSIDE);
      });
      // resting on the fifth is common too, but it's weaker evidence
      score +=
        TRUST.endings * (ofEnds[tonic] + 0.25 * ofEnds[(tonic + 7) % 12]);
      score += TRUST.bass * (ofBass[tonic] + 0.4 * ofBass[(tonic + 7) % 12]);
      if (melody.length && pitchClass(melody[0].pitchMidi) === tonic)
        score += TRUST.start * 0.3;
      return { key: { tonic, mode }, score };
    })
  );
  const best = Math.max(...all.map((a) => a.score));
  const odds = all.map((a) => Math.exp(a.score - best));
  const total = odds.reduce((a, b) => a + b, 0);
  return all
    .map(({ key }, i) => ({ key, chance: odds[i] / total }))
    .sort((a, b) => b.chance - a.chance);
}

export type Sureness = 'pretty sure' | 'fairly sure' | 'just a guess';

/** In words, because the chances come from made-up tunes and a real fiddle is harder. */
export const howSure = (chance: number): Sureness =>
  chance >= 0.8
    ? 'pretty sure'
    : chance >= 0.5
    ? 'fairly sure'
    : 'just a guess';

/** The next likeliest, when it's close enough to be worth a listen. */
export const runnerUp = (keys: ReadonlyArray<KeyGuess>): KeyGuess | null =>
  keys[1] && keys[1].chance >= 0.12 ? keys[1] : null;

/**
 * The one note that tells two keys on the same tonic apart, if the tune hardly plays it. Many old tunes leave out the
 * sixth or the seventh, and then nobody could say from the tune alone.
 */
export function missingTelltale(
  melody: ReadonlyArray<OTTNote>,
  a: ModalKey,
  b: ModalKey
): 'third' | 'sixth' | 'seventh' | null {
  if (a.tonic !== b.tonic) return null;
  const differ = [0, 1, 2, 3, 4, 5, 6].filter(
    (i) => SCALE[a.mode][i] !== SCALE[b.mode][i]
  );
  if (differ.length !== 1) return null;
  const [i] = differ;
  const telling = [SCALE[a.mode][i], SCALE[b.mode][i]];
  let played = 0;
  let total = 0;
  for (const n of melody) {
    total += n.durationSeconds;
    if (telling.includes(pitchClass(n.pitchMidi - a.tonic)))
      played += n.durationSeconds;
  }
  if (!total || played / total > 0.015) return null;
  return i === 2 ? 'third' : i === 5 ? 'sixth' : 'seventh';
}
