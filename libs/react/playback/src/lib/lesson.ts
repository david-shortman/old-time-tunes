/** Cutting a tune into bites a beginner can finish, and naming notes the way a teacher would. */
import type { OTTNote } from '@ot-tunes/notes';
import {
  STANDARD,
  midiToNoteName,
  violinFingering,
  type OpenString,
} from './fingering';
import { ALL_KEYS, PC_NAMES, type Tempo } from './music';
import { keySignatureSharps, spell } from './staff';

const FEWEST = 3;
const MOST = 12;
const USUAL = 8;
const BEATS = 8; // two bars of four

/** [first, last] note numbers of each phrase, covering every note once and in order. */
export function splitPhrases(
  notes: ReadonlyArray<OTTNote>,
  tempo?: Tempo
): Array<[number, number]> {
  if (!notes.length) return [];
  const gaps = notes
    .slice(1)
    .map((n, i) => n.startTimeSeconds - notes[i].startTimeSeconds);
  const usualGap = [...gaps].sort((a, b) => a - b)[gaps.length >> 1] ?? 0;
  const bite = tempo ? (60 / tempo.bpm) * BEATS : 0;
  const phraseOf = (t: number) =>
    bite && tempo ? Math.floor((t - tempo.offset + bite / 16) / bite) : 0;

  const phrases: Array<[number, number]> = [];
  let first = 0;
  for (let i = 1; i < notes.length; i++) {
    const size = i - first;
    const breath = gaps[i - 1] > usualGap * 2.2;
    const bar = bite
      ? phraseOf(notes[i].startTimeSeconds) !==
        phraseOf(notes[i - 1].startTimeSeconds)
      : size >= USUAL;
    if (size >= MOST || (size >= FEWEST && (breath || bar))) {
      phrases.push([first, i - 1]);
      first = i;
    }
  }
  const last: [number, number] = [first, notes.length - 1];
  const before = phrases[phrases.length - 1];
  // a leftover note or two belongs with what came before
  if (before && last[1] - last[0] + 1 < FEWEST) before[1] = last[1];
  else phrases.push(last);
  return phrases;
}

const sharpsFor = (key?: string): number => {
  const known = ALL_KEYS.find((k) => k.name === key);
  if (known) return keySignatureSharps(known);
  const modal = /^([A-G]#?) modal$/.exec(key ?? '');
  if (!modal) return 0;
  // modal fiddle tunes flatten the seventh: A modal has D major's sharps
  const tonic = (PC_NAMES as readonly string[]).indexOf(modal[1]);
  return keySignatureSharps({
    tonic: (tonic + 5) % 12,
    mode: 'major',
    name: '',
  });
};

export type NoteWords = {
  /** "F♯" */
  letter: string;
  /** "F sharp", for a screen reader */
  spoken: string;
  /** "Open D string", "2nd finger on the A string" */
  finger: string;
  /** "high: closer to your 3rd finger", when the same finger has two places */
  hint: string;
};

const ORDINAL = ['', '1st', '2nd', '3rd', '4th'];

export function describeNote(
  midi: number,
  key?: string,
  /** null when we don't know where the fingers go: another instrument, or a tuning we don't know */
  strings: ReadonlyArray<OpenString> | null = STANDARD
): NoteWords {
  const s = spell(midi, sharpsFor(key));
  const name = 'CDEFGAB'[s.letter];
  const sign = s.accidental === '#' ? '♯' : s.accidental === 'b' ? '♭' : '';
  const word = sign === '♯' ? ' sharp' : sign === '♭' ? ' flat' : '';
  if (!strings)
    return {
      letter: `${name}${sign}`,
      spoken: `${name}${word}`,
      finger: '',
      hint: '',
    };
  const f = violinFingering(midi, strings);
  let finger = 'Lower than this fiddle goes';
  let hint = '';
  const string = f?.string.replace('#', '♯');
  if (f && f.semitones > 7) finger = 'Higher than first position';
  else if (f && f.finger === 0) finger = `Open ${string} string`;
  else if (f) {
    finger = `${ORDINAL[f.finger]} finger on the ${string} string`;
    if (f.variant === 'low')
      hint =
        f.finger === 1
          ? 'low: right up by the nut'
          : `low: touching your ${ORDINAL[f.finger - 1]} finger`;
    if (f.variant === 'high' && f.finger === 2)
      hint = 'high: touching your 3rd finger';
    if (f.variant === 'high' && f.finger === 3)
      hint = 'high: a little above its usual place';
  }
  return { letter: `${name}${sign}`, spoken: `${name}${word}`, finger, hint };
}

// ---- fixing what was heard, one note at a time. Each returns a new list.

const at = (notes: ReadonlyArray<OTTNote>, i: number, n: OTTNote) =>
  notes.map((x, j) => (j === i ? n : x));

export const movePitch = (
  notes: ReadonlyArray<OTTNote>,
  i: number,
  by: number
): OTTNote[] => {
  const pitchMidi = notes[i].pitchMidi + by;
  return at(notes, i, {
    ...notes[i],
    pitchMidi,
    noteName: midiToNoteName(pitchMidi),
    pitchBends: [], // the bends belonged to the note it isn't
  });
};

export const removeNote = (notes: ReadonlyArray<OTTNote>, i: number) =>
  notes.filter((_, j) => j !== i);

/** Someone said its name first, or tuned up: the tune starts at note i. */
export const startAt = (notes: ReadonlyArray<OTTNote>, i: number) =>
  notes.slice(i);

/** A note we missed, right after note i. It takes the second half of that note's time. */
export function addAfter(notes: ReadonlyArray<OTTNote>, i: number): OTTNote[] {
  const n = notes[i];
  const next = notes[i + 1]?.startTimeSeconds;
  const room = next ? next - n.startTimeSeconds : n.durationSeconds * 2;
  const half = Math.max(0.03, room / 2);
  const added: OTTNote = {
    ...n,
    startTimeSeconds: n.startTimeSeconds + half,
    durationSeconds: half,
    pitchBends: [],
  };
  return [
    ...notes.slice(0, i),
    {
      ...n,
      durationSeconds: Math.min(n.durationSeconds, half),
      pitchBends: [],
    },
    added,
    ...notes.slice(i + 1),
  ];
}
