/**
 * Tunes made up for testing the key and the chords: the key, the mode and every chord are known because we chose
 * them. Used by the specs and by tools/explore/chords.mjs. Not part of the app.
 *
 * They are only as hard as we knew how to make them. The chords come first and the tune is woven around them, which
 * is kinder than real life, so a score here is the most to hope for, not what a real fiddle will get.
 */
import type { OTTNote } from '@ot-tunes/notes';

export type MadeUpMode = 'major' | 'mixolydian' | 'dorian' | 'minor';

export type MadeUpOptions = {
  seed: number;
  /** 0 is C */
  tonic: number;
  mode: MadeUpMode;
  /** seconds for one bar of eight running notes */
  barSeconds?: number;
  beatsPerBar?: 3 | 4;
  timesThrough?: number;
  /** open strings ringing beside the tune */
  drone?: boolean;
  /** a guitar playing bass and strum */
  guitar?: boolean;
  /** leave the sixth and seventh out of the tune, as many old tunes do */
  gapped?: boolean;
  /** notes before the first bar */
  pickup?: boolean;
  /** one bar in every part has two extra beats */
  crooked?: boolean;
  /** share of notes the listening gets wrong, or misses */
  mistakes?: number;
};

export type MadeUpTune = {
  /** the tune by itself */
  melody: OTTNote[];
  /** everything that sounds */
  heard: OTTNote[];
  /** two for each bar, or one in three-time: when it starts, and what a guitar would play ("9m" is A minor) */
  chords: { start: number; end: number; chord: string }[];
  bars: number[];
  /** where each part starts */
  parts: { label: string; start: number }[];
};

const SCALES: Record<MadeUpMode, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
};

/** Eight bars each, as semitones above the tonic. "0" fills a bar, "0/7" splits it. */
const PROGRESSIONS: Record<MadeUpMode, string[]> = {
  major: [
    '0 0 5 0 0 0 7 0',
    '0 5 0 7 0 5 0/7 0',
    '0 0 0 7 0 0 7 0',
    '5 0 5 0 5 0 7 0',
    '0 0 9m 9m 5 0 7 0',
    '0 9m 5 7 0 9m 5/7 0',
    '0 7 0 7 0 5 7 0',
  ],
  mixolydian: [
    '0 0 0 10 0 0 0/10 0',
    '0 0 10 10 0 0 10 0',
    '0 0 0 7 0 0 10 0',
    '0 10 0 10 0 10 5/10 0',
    '0 0 5 5 0 0 10 0',
  ],
  dorian: [
    '0m 0m 10 10 0m 0m 10 0m',
    '0m 0m 0m 10 0m 0m 0m/10 0m',
    '0m 10 0m 5 0m 10 0m/10 0m',
    '3 3 10 10 0m 0m 10 0m',
  ],
  minor: [
    '0m 0m 10 0m 0m 0m 10 0m',
    '0m 8 10 0m 0m 8 10 0m',
    '0m 5m 0m 10 0m 5m 10 0m',
    '3 3 10 0m 8 8 10 0m',
  ],
};

const RHYTHMS = [
  [1, 1, 1, 1],
  [1, 1, 1, 1],
  [2, 1, 1],
  [2, 1, 1],
  [1, 1, 2],
  [2, 2],
  [3, 1],
];

export function madeUpTune(o: MadeUpOptions): MadeUpTune {
  let s = (o.seed * 2654435761) >>> 0;
  // mulberry32: the same tune every time
  const random = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)];
  const wobble = () => random() + random() - 1;

  const beats = o.beatsPerBar ?? 4;
  const eighth = (o.barSeconds ?? 2) / 8;
  const half = beats === 3 ? 6 : 4; // running notes for each chord
  const scale = SCALES[o.mode].filter(
    (_, i) => !o.gapped || (i !== 5 && i !== 6)
  );
  const pcOf = (m: number) => (((m - o.tonic) % 12) + 12) % 12;
  const tones: number[] = [];
  for (let m = 59; m <= 83; m++) if (scale.includes(pcOf(m))) tones.push(m);
  const inChord = (m: number, chord: string) => {
    const root = parseInt(chord, 10);
    const third = chord.endsWith('m') ? 3 : 4;
    return [0, third, 7].includes((((pcOf(m) - root) % 12) + 12) % 12);
  };

  // compose A and B: notes as [slot, length, pitch], a slot being one running note
  type Written = [slot: number, length: number, pitch: number];
  const progressions = [...PROGRESSIONS[o.mode]];
  const compose = (low: boolean) => {
    const chords = progressions
      .splice(Math.floor(random() * progressions.length), 1)[0]
      .split(' ')
      .flatMap((bar) => {
        const [a, b = a] = bar.split('/');
        return beats === 3 ? [a] : [a, b];
      });
    const [from, to] = low ? [59, 74] : [66, 83];
    const range = tones.filter((m) => m >= from && m <= to);
    let at = Math.floor(range.length / 2);
    const nearest = (ok: (m: number) => boolean) => {
      let best = at;
      let far = Infinity;
      range.forEach((m, i) => {
        const d = Math.abs(i - at) + random() * 0.9 + (i === at ? 1 : 0);
        if (ok(m) && d < far) [best, far] = [i, d];
      });
      return best;
    };
    const notes: Written[] = [];
    chords.forEach((chord, c) => {
      const last = c === chords.length - 1;
      const rhythm = last
        ? [half]
        : half === 6
        ? [
            2,
            ...pick([
              [2, 2],
              [1, 1, 2],
              [1, 1, 1, 1],
              [2, 1, 1],
            ]),
          ]
        : pick(RHYTHMS);
      let slot = c * half;
      rhythm.forEach((length, i) => {
        if (last) at = nearest((m) => pcOf(m) === 0);
        else if (i === 0 ? random() < 0.85 : slot % 2 === 0 && random() < 0.55)
          at = nearest((m) => inChord(m, chord));
        else
          at = Math.max(
            0,
            Math.min(range.length - 1, at + pick([-2, -1, -1, 1, 1, 2]))
          );
        notes.push([slot, length, range[at]]);
        slot += length;
      });
    });
    return { chords, notes };
  };
  const parts = { A: compose(random() < 0.6), B: compose(random() < 0.4) };

  const melody: OTTNote[] = [];
  const others: OTTNote[] = [];
  const out: MadeUpTune = {
    melody,
    heard: [],
    chords: [],
    bars: [],
    parts: [],
  };
  const note = (
    start: number,
    length: number,
    pitch: number,
    amplitude: number
  ): OTTNote => ({
    noteName: '',
    startTimeSeconds: Math.max(0, start + wobble() * 0.015),
    durationSeconds: Math.max(0.06, length),
    amplitude,
    pitchBends: [],
    pitchMidi: pitch,
  });
  const mistakes = o.mistakes ?? 0.04;

  let t = 0.6;
  // nobody plays like a clock: the pace drifts a little
  let pace = 1;
  const drift = () => {
    pace = Math.max(0.95, Math.min(1.05, pace + wobble() * 0.006));
  };
  if (o.pickup) {
    const lead = nearestTones(tones, parts.A.notes[0][2], random);
    lead.forEach((p) => {
      melody.push(note(t, eighth * 0.9, p, 0.6));
      t += eighth;
    });
  }
  const strings =
    o.tonic === 9 || o.tonic === 4 ? [57, 64, 69, 76] : [55, 62, 69, 76];

  for (let time = 0; time < (o.timesThrough ?? 2); time++)
    for (const label of ['A', 'A', 'B', 'B'] as const) {
      const part = parts[label];
      out.parts.push({ label, start: t });
      // when each slot of this part starts, extra beats included
      const slots: number[] = [];
      for (let i = 0; i <= part.chords.length * half; i++) {
        slots.push(t);
        drift();
        t += eighth * pace;
        if (o.crooked && i === half * 8 - 1) t += eighth * pace * 4;
      }
      t = slots[slots.length - 1];
      part.chords.forEach((c, i) => {
        const chord = `${(parseInt(c, 10) + o.tonic) % 12}${
          c.endsWith('m') ? 'm' : ''
        }`;
        out.chords.push({
          start: slots[i * half],
          end: slots[(i + 1) * half],
          chord,
        });
        if (beats === 3 || i % 2 === 0) out.bars.push(slots[i * half]);
        if (o.guitar) {
          const root = 40 + ((((parseInt(chord, 10) - 4) % 12) + 12) % 12);
          const triad = [0, chord.endsWith('m') ? 3 : 4, 7];
          others.push(
            note(slots[i * half], eighth * 1.8, i % 2 ? root + 7 : root, 0.6)
          );
          for (let k = i * half + 2; k < (i + 1) * half; k += 2)
            for (const x of triad)
              if (random() < 0.8)
                others.push(note(slots[k], eighth * 1.2, root + 12 + x, 0.4));
        }
      });
      for (const [slot, length, written] of part.notes) {
        // the same part never comes out quite the same twice
        let pitch = written;
        if (length < 4 && random() < 0.07)
          pitch =
            tones[
              Math.max(
                0,
                Math.min(
                  tones.length - 1,
                  tones.indexOf(written) + pick([-1, 1])
                )
              )
            ];
        if (random() < mistakes / 2) continue;
        if (random() < mistakes / 2) pitch += pick([-1, 1, 12, 7]);
        const start = slots[slot];
        const long = slots[slot + length] - start;
        melody.push(note(start, long * 0.92, pitch, 0.55 + random() * 0.3));
        if (o.drone && random() < 0.6) {
          const below = strings.filter((x) => x < pitch && x >= pitch - 12);
          if (below.length)
            others.push(note(start, long * 0.9, below[below.length - 1], 0.45));
        }
      }
    }
  melody.sort((a, b) => a.startTimeSeconds - b.startTimeSeconds);
  out.heard = [...melody, ...others].sort(
    (a, b) => a.startTimeSeconds - b.startTimeSeconds
  );
  return out;
}

/** Two notes climbing or falling into the first one. */
function nearestTones(
  tones: number[],
  first: number,
  random: () => number
): number[] {
  const i = tones.indexOf(first);
  const from = random() < 0.5 ? -1 : 1;
  return [2, 1].map(
    (k) => tones[Math.max(0, Math.min(tones.length - 1, i + from * k))]
  );
}
