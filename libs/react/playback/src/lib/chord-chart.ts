/**
 * A chart of the chords a backup guitar might play under a tune. A fiddle only hints at its chords, so this is a
 * sensible guess: the few chords players use in that key, changed as seldom as the notes allow.
 */
import type { OTTNote } from '@ot-tunes/notes';
import {
  countOf,
  crookedPhrase,
  endingsOf,
  followPulse,
  layOut,
  soundsAlike,
  type Layout,
  type LayoutChoice,
} from './bars';
import {
  SCALE,
  nameIn,
  pitchClass,
  rankKeys,
  type KeyGuess,
  type ModalKey,
  type ModeName,
} from './modal-keys';

export type Chord = { root: number; minor: boolean };
export type Cell = {
  chord: Chord;
  /** false when another chord fits nearly as well */
  sure: boolean;
  /** the next best */
  other: Chord;
  /** a person chose it */
  byHand?: boolean;
  /** while listening live: a different chord that has come up once */
  doubt?: Chord;
};
export type ChartPart = { label: string; cells: Cell[] };
export type Chart = {
  /** chords in one of our bars: 2, or 1 in three-time */
  halves: number;
  /** chords in a bar as a player counts it */
  perBar: number;
  /** each different part once */
  parts: ChartPart[];
  /** the parts as they were played. Times are in seconds, one for each half bar and one more for the end. */
  played: { part: number; times: number[] }[];
};
export type ByHand = { at: number; chord: Chord };

export const sameChord = (a: Chord, b: Chord) =>
  a.root === b.root && a.minor === b.minor;
export const chordName = (key: ModalKey, c: Chord) =>
  `${nameIn(key, c.root)}${c.minor ? 'm' : ''}`;

/** What backup players reach for, in semitones above the tonic, and how much of a stretch each one is. */
const USUAL: Record<ModeName, [step: number, minor: boolean, cost: number][]> =
  {
    major: [
      [0, false, 0],
      [7, false, 0.3],
      [5, false, 0.3],
      [9, true, 1.3],
      [2, true, 2.4],
      [10, false, 2.4],
    ],
    mixolydian: [
      [0, false, 0],
      [10, false, 0.2],
      [5, false, 0.6],
      [7, false, 0.7],
      [9, true, 2],
    ],
    dorian: [
      [0, true, 0],
      [10, false, 0.2],
      [5, false, 0.8],
      [3, false, 0.8],
      [7, false, 1.5],
      [7, true, 1.2],
    ],
    minor: [
      [0, true, 0],
      [10, false, 0.3],
      [8, false, 0.7],
      [3, false, 0.7],
      [5, true, 0.7],
      [7, false, 1.2],
      [7, true, 1],
    ],
  };

export const chordsIn = (key: ModalKey): Chord[] =>
  USUAL[key.mode].map(([step, minor]) => ({
    root: pitchClass(key.tonic + step),
    minor,
  }));

/** Settled on made-up tunes; see docs/key-and-chords.md. */
const TUNING = {
  /** how far to trust what sounded, against what players usually do */
  trust: 0.4,
  /** what each chord costs is multiplied by this */
  usual: 2.4,
  change: 0.3,
  /** changing halfway through a bar costs this much more */
  midBar: 4,
  notHome: 2.2,
  notHomeAtEnd: 4,
  /** the note under the guitar's bass note counts this many times */
  first: 2.5,
  /** strings beside the tune, and what's below a fiddle's range */
  others: 0.3,
  bass: 6,
  ringing: 0.7,
  sure: 1.6,
};

/** How strongly each pitch sounds during each half bar, and in the bass. */
type Sound = { all: number[]; bass: number[] };

function soundIn(
  melody: ReadonlyArray<OTTNote>,
  heard: ReadonlyArray<OTTNote>,
  spans: [number, number][],
  step: number
): Sound[] {
  const sounds = spans.map(() => ({
    all: new Array<number>(12).fill(0),
    bass: new Array<number>(12).fill(0),
  }));
  const each = (
    notes: ReadonlyArray<OTTNote>,
    add: (s: Sound, n: OTTNote, weight: number) => void
  ) => {
    for (const n of notes) {
      const end = n.startTimeSeconds + n.durationSeconds;
      spans.forEach(([a, b], i) => {
        if (b <= n.startTimeSeconds || a >= end) return;
        const overlap =
          (Math.min(end, b) - Math.max(n.startTimeSeconds, a)) / step;
        // the note under the guitar's bass note says the most
        const first = Math.abs(n.startTimeSeconds - a) < step * 0.4;
        if (overlap > 0.15)
          add(sounds[i], n, overlap * (first ? TUNING.first : 1));
      });
    }
  };
  each(melody, (s, n, w) => {
    s.all[pitchClass(n.pitchMidi)] += Math.min(4, w);
  });
  // a string that rings all the way through is a drone, and says nothing about the chord
  const ringing = new Map<number, Set<number>>();
  heard.forEach((n) =>
    spans.forEach(([a, b], i) => {
      if (n.startTimeSeconds < b && n.startTimeSeconds + n.durationSeconds > a)
        ringing.set(
          n.pitchMidi,
          (ringing.get(n.pitchMidi) ?? new Set()).add(i)
        );
    })
  );
  each(heard, (s, n, w) => {
    const often = (ringing.get(n.pitchMidi)?.size ?? 0) / (spans.length || 1);
    const said = w * n.amplitude * Math.max(0, 1 - TUNING.ringing * often);
    s.all[pitchClass(n.pitchMidi)] += TUNING.others * said;
    if (n.pitchMidi < 53) s.bass[pitchClass(n.pitchMidi)] += said;
  });
  return sounds;
}

/** How well a chord fits what sounded. */
function fit(sound: Sound, chord: Chord, key: ModalKey): number {
  const dominant = !chord.minor && pitchClass(chord.root - key.tonic) === 7;
  let score = 0;
  sound.all.forEach((w, p) => {
    if (!w) return;
    const step = pitchClass(p - chord.root);
    const chance =
      step === 0
        ? 0.3
        : step === 7
        ? 0.21
        : step === (chord.minor ? 3 : 4)
        ? 0.24
        : dominant && step === 10
        ? 0.13 // A7 is still an A
        : SCALE[key.mode].includes(pitchClass(p - key.tonic))
        ? 0.06
        : 0.015;
    score += w * Math.log(chance);
  });
  const bass = sound.bass.reduce((a, b) => a + b, 0);
  if (bass)
    score +=
      TUNING.bass *
      Math.min(3, bass) *
      ((sound.bass[chord.root] + 0.6 * sound.bass[pitchClass(chord.root + 7)]) /
        bass);
  return score * TUNING.trust;
}

/** The likeliest way through a part: staying put is free, changing costs, more so in the middle of a bar. */
function chordsFor(
  sounds: Sound[],
  key: ModalKey,
  halves: number,
  finished: boolean
): Cell[] {
  const chords = chordsIn(key);
  const costs = USUAL[key.mode].map(([, , cost]) => cost * TUNING.usual);
  const n = sounds.length;
  const own = sounds.map((s) => chords.map((c) => fit(s, c, key)));
  const move = (from: number, to: number, at: number) =>
    from === to
      ? 0
      : -(TUNING.change + costs[to] + (at % halves ? TUNING.midBar : 0));
  // best score of any path arriving at, and leaving from, each chord in each place
  const before = own.map((row) => row.map(() => 0));
  const after = own.map((row) => row.map(() => 0));
  for (let i = 0; i < n; i++)
    chords.forEach((_, c) => {
      before[i][c] = i
        ? Math.max(
            ...chords.map(
              (__, p) => before[i - 1][p] + own[i - 1][p] + move(p, c, i)
            )
          )
        : c
        ? -(TUNING.notHome + costs[c])
        : 0;
    });
  for (let i = n - 1; i >= 0; i--)
    chords.forEach((_, c) => {
      after[i][c] =
        i < n - 1
          ? Math.max(
              ...chords.map(
                (__, q) => after[i + 1][q] + own[i + 1][q] + move(c, q, i + 1)
              )
            )
          : c && finished
          ? -TUNING.notHomeAtEnd
          : 0;
    });
  return sounds.map((_, i) => {
    const total = chords.map((__, c) => before[i][c] + own[i][c] + after[i][c]);
    const order = total.map((__, c) => c).sort((a, b) => total[b] - total[a]);
    return {
      chord: chords[order[0]],
      other: chords[order[1]],
      sure: total[order[0]] - total[order[1]] > TUNING.sure,
    };
  });
}

export type Listened = {
  melody: ReadonlyArray<OTTNote>;
  heard: ReadonlyArray<OTTNote>;
  pulse: number[];
  /** running notes in a phrase, for a tune that's crooked all through */
  phrase: number | null;
};

/** The slow, unchanging half of the work. Notes outside the tune, such as talking, are left out. */
export function listen(
  melody: ReadonlyArray<OTTNote>,
  everything: ReadonlyArray<OTTNote>,
  /** false to take it for an ordinary tune whatever it sounds like */
  mayBeCrooked = true
): Listened {
  const tune = [...melody].sort(
    (a, b) => a.startTimeSeconds - b.startTimeSeconds
  );
  const last = tune[tune.length - 1];
  const heard = everything.filter(
    (n) =>
      tune.length > 0 &&
      n.startTimeSeconds > tune[0].startTimeSeconds - 0.3 &&
      n.startTimeSeconds < last.startTimeSeconds + last.durationSeconds
  );
  let pulse = followPulse(tune, heard);
  let phrase = mayBeCrooked
    ? crookedPhrase(soundsAlike(tune, heard, pulse), pulse.length)
    : null;
  if (phrase) {
    // phrases are whole beats long, which says exactly how fast it's going
    const beats = Math.round(phrase / 4);
    const step = (pulse[pulse.length - 1] - pulse[0]) / (pulse.length - 1);
    if (Math.abs(phrase / 4 / beats - 1) > 0.005)
      pulse = followPulse(tune, heard, (step * phrase) / 4 / beats);
    phrase = beats * 4;
  }
  return { melody: tune, heard, pulse, phrase };
}

/** Fewest notes worth guessing from. */
export const ENOUGH_NOTES = 8;

export type Found = { keys: KeyGuess[]; layout: Layout };

/** Chords that change halfway through a bar, against those that change on the bar line. */
function changes({ parts, halves }: Chart) {
  let middle = 0;
  let line = 0;
  for (const { cells } of parts)
    cells.forEach((c, i) => {
      if (!i || sameChord(c.chord, cells[i - 1].chord)) return;
      if (i % halves) middle++;
      else line++;
    });
  return { middle, line };
}

/**
 * The key, bars and parts. Bar lines that came out half a bar off show in the chords, which then seem to change in the
 * middle of nearly every bar, so if moving the lines puts that right, they're moved.
 */
export function findKey(l: Listened, choice?: LayoutChoice): Found {
  const found = keyAndBars(l, choice);
  const { barLength, firstBar } = found.layout;
  if (choice?.firstBar !== undefined || barLength % 4) return found;
  const look = (f: Found) =>
    changes(findChords(l, f.layout, f.keys[0].key, [], choice?.live));
  const now = look(found);
  if (now.middle < 3 || now.middle <= now.line) return found;
  for (const move of [-barLength / 2, barLength / 2]) {
    if (firstBar + move < 0) continue;
    const other = keyAndBars(l, {
      ...choice,
      barLength,
      firstBar: firstBar + move,
    });
    const then = look(other);
    if (then.middle * 2 <= now.middle && then.line > then.middle) return other;
  }
  return found;
}

/** The keys, likeliest first, given where the bars and parts are. */
export const keysFor = (l: Listened, layout: Layout, live = false) =>
  rankKeys({
    ...l,
    endings: endingsOf(l.melody, l.pulse, layout, live),
  });

function keyAndBars(l: Listened, choice?: LayoutChoice): Found {
  const layout = layOut(l.melody, l.heard, l.pulse, choice, l.phrase);
  return { layout, keys: keysFor(l, layout, choice?.live) };
}

export function findChords(
  { melody, heard, pulse }: Omit<Listened, 'phrase'>,
  layout: Layout,
  key: ModalKey,
  byHand: ReadonlyArray<ByHand> = [],
  live = false
): Chart {
  // a waltz's guitar changes on the bar; a reel's may change halfway
  const halves = layout.barLength % 4 ? 1 : 2;
  const size = layout.barLength / halves;
  const step =
    (pulse[pulse.length - 1] - pulse[0]) / (pulse.length - 1) || 0.25;
  const timeOf = (i: number) =>
    i < pulse.length
      ? pulse[Math.max(0, i)]
      : pulse[pulse.length - 1] + (i - pulse.length + 1) * step;

  const labels = [...new Set(layout.sections.map((s) => s.label))];
  const played = layout.sections.map((s) => {
    const count = Math.max(1, Math.round(s.length / size));
    return {
      part: labels.indexOf(s.label),
      // the last one takes up any slack, when a part isn't a whole number of half bars
      times: Array.from({ length: count + 1 }, (_, i) =>
        timeOf(s.from + (i === count ? s.length : i * size))
      ),
    };
  });
  const sounds = played.map(({ times }) =>
    times.slice(1).map((end, i): [number, number] => [times[i], end])
  );
  const flat = soundIn(melody, heard, sounds.flat(), step);
  const parts = labels.map((label, part): ChartPart => {
    // every time through adds what it knows
    const length = Math.max(
      ...played.filter((p) => p.part === part).map((p) => p.times.length - 1)
    );
    const together: Sound[] = Array.from({ length }, () => ({
      all: new Array<number>(12).fill(0),
      bass: new Array<number>(12).fill(0),
    }));
    const times = new Array<number>(length).fill(0);
    let at = 0;
    sounds.forEach((spans, s) => {
      if (played[s].part === part)
        spans.forEach((_, i) => {
          times[i]++;
          (['all', 'bass'] as const).forEach((k) =>
            flat[at + i][k].forEach((w, p) => (together[i][k][p] += w))
          );
        });
      at += spans.length;
    });
    // twice the evidence is worth more, but not twice as much: it's the same tune again
    together.forEach((s, i) => {
      const by = 1 / Math.sqrt(times[i] || 1);
      s.all = s.all.map((w) => w * by);
      s.bass = s.bass.map((w) => w * by);
    });
    return {
      label,
      cells: chordsFor(together, key, halves, !live || label.length === 1),
    };
  });

  // a chord someone changed goes wherever that moment is now, every time that part comes round
  for (const { at, chord } of byHand)
    for (const { part, times } of played) {
      const i = times.findIndex((t, k) => t <= at && at < times[k + 1]);
      if (i >= 0)
        parts[part].cells[i] = {
          ...parts[part].cells[i],
          chord,
          sure: true,
          byHand: true,
        };
    }
  return {
    halves,
    perBar: halves * countOf(layout.barLength).group,
    parts,
    played,
  };
}

/** Where the playing is: which time through, and which half bar of it. Null before it starts and after it ends. */
export function placeAt(
  chart: Chart,
  seconds: number
): { turn: number; cell: number } | null {
  for (let turn = 0; turn < chart.played.length; turn++) {
    const { times } = chart.played[turn];
    if (seconds < times[0] || seconds >= times[times.length - 1]) continue;
    return {
      turn,
      cell: times.findIndex((t, i) => t <= seconds && seconds < times[i + 1]),
    };
  }
  return null;
}

/** Every major and minor chord, for a menu, starting from home. */
export const allChords = (key: ModalKey): Chord[] =>
  Array.from({ length: 12 }, (_, i) => pitchClass(key.tonic + i)).flatMap(
    (root) => [
      { root, minor: false },
      { root, minor: true },
    ]
  );

export type Capo = { fret: number; shapes: ModalKey };

/** The lowest capo that gives easy open shapes: G, C or D for major sounds, Am, Em or Dm for minor ones. */
export function capoFor(key: ModalKey): Capo {
  const open =
    key.mode === 'major' || key.mode === 'mixolydian' ? [7, 0, 2] : [9, 4, 2];
  return open
    .map((tonic) => ({
      fret: pitchClass(key.tonic - tonic),
      shapes: { tonic, mode: key.mode },
    }))
    .reduce((a, b) => (b.fret < a.fret ? b : a));
}
