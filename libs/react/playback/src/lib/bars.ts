/** Finding the pulse, the bars and the parts of a tune from its notes. */
import type { OTTNote } from '@ot-tunes/notes';
import { estimateTempo } from './music';
import { pitchClass } from './modal-keys';

const FPS = 100;
/** The quickest running note to believe, in seconds: a bar of eight in 0.84. */
const QUICKEST = 0.105;

/** The most common step between notes that isn't rare: the running notes of the tune, in seconds. */
function runningNote(melody: ReadonlyArray<OTTNote>): number {
  const eighth = 30 / estimateTempo(melody).bpm;
  const gaps = melody
    .slice(1)
    .map((n, i) => n.startTimeSeconds - melody[i].startTimeSeconds)
    .filter((d) => d > 0.07);
  const near = (unit: number) =>
    gaps.filter((d) => Math.abs(d / unit - 1) < 0.25).length /
    (gaps.length || 1);
  let run = eighth;
  // quicker notes than the tempo suggests: a jam-speed reel looks like sixteenths
  if (run / 2 > 0.09 && near(run / 2) > 0.15) run /= 2;
  // nothing that quick at all: the running notes are the quarters
  else if (near(run) < 0.12 && run * 2 < 0.5) run *= 2;
  return run;
}

/** How well a step fits everyone's playing: whether notes keep starting 1, 2, 4 and 8 steps after other notes. */
function stepFit(heard: ReadonlyArray<OTTNote>): (seconds: number) => number {
  const end = heard.reduce((m, n) => Math.max(m, n.startTimeSeconds), 0) + 0.5;
  const starts = new Float64Array(Math.ceil(end * FPS));
  for (const n of heard) {
    const at = n.startTimeSeconds * FPS;
    for (let f = Math.max(0, Math.ceil(at - 4)); f <= at + 4; f++)
      if (f < starts.length)
        starts[f] += n.amplitude * Math.exp(-(((f - at) / 1.5) ** 2) / 2);
  }
  let usual = 0;
  starts.forEach((v, i) => {
    starts[i] = Math.min(1.5, v); // a strummed chord is one start, not six
    usual += starts[i] / starts.length;
  });
  starts.forEach((v, i) => (starts[i] = v - usual));
  const after = (lag: number) => {
    const whole = Math.floor(lag);
    const part = lag - whole;
    let sum = 0;
    for (let i = 0; i + whole + 1 < starts.length; i++)
      sum +=
        starts[i] *
        ((1 - part) * starts[i + whole] + part * starts[i + whole + 1]);
    return sum / Math.max(1, starts.length - whole);
  };
  return (seconds) =>
    [1, 2, 4, 8].reduce((sum, k) => sum + after(seconds * k * FPS), 0);
}

/**
 * Check the tune's running note against everyone's playing. One line picked out of a jam can suggest a pace nobody is
 * playing at, and then no bar or part can come out right.
 */
function agreedStep(run: number, heard: ReadonlyArray<OTTNote>): number {
  const fit = stepFit(heard);
  let best = run;
  let most = -Infinity;
  for (let step = 0.1; step < 0.32; step *= 1.01) {
    const f = fit(step);
    if (f > most) [best, most] = [step, f];
  }
  // half or double is the same pace counted differently, and the tune knows better which. Everyone together knows the
  // exact pace better: a few percent out is several bars by the end.
  const same = [0.5, 1, 2].find((x) => Math.abs((best * x) / run - 1) < 0.08);
  const mine = Math.max(...[0.98, 1, 1.02].map((x) => fit(run * x)));
  if (mine > most * 0.8) return run;
  if (same) return best * same;
  if (mine > most * 0.6) return run;
  return best > 0.21 ? best / 2 : best; // eight to a bar, and a bar is a second or so at a jam
}

/**
 * When each running note falls, played or held, following the player as they push and drag. The cheapest path
 * through the starts of notes that keeps an even step. After Ellis, "Beat Tracking by Dynamic Programming", 2007.
 */
export function followPulse(
  melody: ReadonlyArray<OTTNote>,
  heard: ReadonlyArray<OTTNote>,
  /** seconds, when the pace is already known */
  known?: number
): number[] {
  if (melody.length < 4) return melody.map((n) => n.startTimeSeconds);
  let running = known ?? agreedStep(runningNote(melody), heard);
  // nobody plays bars this short: it's counting twice for each note
  if (!known && running < QUICKEST) running *= 2;
  const step = running * FPS;
  const from = melody[0].startTimeSeconds - 0.05;
  const last = melody[melody.length - 1];
  const length =
    Math.ceil((last.startTimeSeconds + last.durationSeconds - from) * FPS) + 1;
  const starts = new Float64Array(length);
  const mark = (n: OTTNote, weight: number) => {
    const at = (n.startTimeSeconds - from) * FPS;
    for (let f = Math.ceil(at - 5); f <= at + 5; f++)
      if (f >= 0 && f < length)
        starts[f] += weight * Math.exp(-(((f - at) / 2) ** 2) / 2);
  };
  melody.forEach((n) => mark(n, 1));
  heard.forEach((n) => mark(n, 0.4));
  for (let f = 0; f < length; f++) starts[f] = Math.min(1.5, starts[f]);

  const EVEN = 30;
  const score = new Float64Array(length);
  const back = new Int32Array(length).fill(-1);
  const near = Math.max(1, Math.round(step * 0.6));
  const far = Math.round(step * 1.5);
  for (let f = 0; f < length; f++) {
    // it can begin anywhere in the first two steps
    let best = f < step * 2 ? 0 : -Infinity;
    for (let d = near; d <= far && d <= f; d++) {
      const s = score[f - d] - EVEN * Math.log(d / step) ** 2;
      if (s > best) [best, back[f]] = [s, f - d];
    }
    score[f] = best + starts[f];
  }
  let at = length - 1;
  for (let f = Math.max(0, Math.floor(length - 1 - step)); f < length; f++)
    if (score[f] > score[at]) at = f;
  const pulse: number[] = [];
  for (; at >= 0; at = back[at]) pulse.unshift(from + at / FPS);
  return pulse;
}

export type Section = {
  label: string;
  /** which pulse it starts on, and how many it lasts. Crooked tunes don't come out in whole bars. */
  from: number;
  length: number;
};
export type Layout = {
  /** running notes in a bar: 8 for a reel, 6 for a waltz */
  barLength: number;
  /** the pulse the first full bar starts on */
  firstBar: number;
  /** running notes in a phrase, when the tune is crooked all the way through */
  phrase?: number;
  /** the parts in the order they're played, covering every bar. One unlabelled section if we can't tell. */
  sections: Section[];
};
/**
 * How a player counts it. A reel's eight running notes are only half a bar of 4/4: the foot comes down every four, and
 * a bar is sixteen. (A player tapped along to a jam, December 2026: a "one" every 2.34 s, where our bars were 1.17.)
 */
export type Count = {
  /** running notes to a beat, and beats to a bar */
  beat: number;
  beats: number;
  /** how many of our bars make one of theirs */
  group: number;
};
export const countOf = (barLength: number): Count =>
  barLength === 8
    ? { beat: 4, beats: 4, group: 2 }
    : barLength % 8 === 0
    ? { beat: 4, beats: barLength / 4, group: 1 }
    : { beat: 2, beats: barLength / 2, group: 1 };

export type LayoutChoice = {
  barLength?: number;
  firstBar?: number;
  /** still being played: don't take where it has got to for the end, or an echo within a part for a whole one */
  live?: boolean;
  /** where the bars were a moment ago: they stay put unless somewhere else is plainly better */
  before?: { barLength: number; seconds: number };
};

/** What the tune is doing on each running note. */
type Slot = { pitch: number | null; starts: number };

function slotsOf(melody: ReadonlyArray<OTTNote>, pulse: number[]): Slot[] {
  const slots: Slot[] = pulse.map(() => ({ pitch: null, starts: 0 }));
  let i = 0;
  const at = melody.map((n) => {
    while (
      i + 1 < pulse.length &&
      Math.abs(pulse[i + 1] - n.startTimeSeconds) <=
        Math.abs(pulse[i] - n.startTimeSeconds)
    )
      i++;
    return i;
  });
  melody.forEach((n, k) => {
    const until = k + 1 < at.length ? at[k + 1] : pulse.length;
    const length = Math.max(1, until - at[k]);
    if (slots[at[k]].starts < length) slots[at[k]].starts = Math.min(8, length);
    for (let s = at[k]; s < Math.max(until, at[k] + 1) && s < at[k] + 8; s++)
      if (s < slots.length) slots[s].pitch = pitchClass(n.pitchMidi);
  });
  return slots;
}

/** The part most likely to follow, going by how it went before, or else by the usual A A B B. */
export function nextPart(played: ReadonlyArray<string>): string | null {
  // how many times each part was played before moving on
  const runs: { label: string; times: number }[] = [];
  for (const label of played) {
    const last = runs[runs.length - 1];
    if (last?.label === label) last.times++;
    else runs.push({ label, times: 1 });
  }
  const now = runs[runs.length - 1];
  if (!now) return null;
  // the first may have been joined partway, so go by how often the others were played
  const usual = Math.max(0, ...runs.slice(0, -1).map((r) => r.times));
  for (let i = runs.length - 2; i >= 0; i--)
    if (runs[i].label === now.label)
      return now.times < (i ? runs[i].times : usual)
        ? now.label
        : runs[i + 1].label;
  if (now.times < 2) return now.label;
  // after two As comes something new; after two of anything else, usually the top again
  return now.label === 'A' ? null : 'A';
}

/**
 * How alike two stretches sound, from about 0 for different music to 1 for the same. It compares everything that
 * sounded, not only the tune: at a jam no single line can be picked out for long, but the whole of it still repeats.
 */
export type Alike = (a: number, b: number, length: number) => number;

export function soundsAlike(
  melody: ReadonlyArray<OTTNote>,
  heard: ReadonlyArray<OTTNote>,
  pulse: number[]
): Alike {
  const n = pulse.length;
  const loud = pulse.map(() => new Float64Array(12));
  const add = (notes: ReadonlyArray<OTTNote>, weight: number) => {
    let first = 0;
    for (const {
      startTimeSeconds: a,
      durationSeconds,
      pitchMidi,
      amplitude,
    } of notes) {
      while (first + 1 < n && pulse[first + 1] <= a) first++;
      for (let i = first; i < n && pulse[i] < a + durationSeconds; i++) {
        const until =
          pulse[i + 1] ?? pulse[i] + (pulse[i] - (pulse[i - 1] ?? 0));
        const share =
          (Math.min(until, a + durationSeconds) - Math.max(pulse[i], a)) /
          (until - pulse[i]);
        if (share > 0)
          loud[i][pitchClass(pitchMidi)] += weight * share * amplitude;
      }
    }
  };
  add(melody, 1);
  add(heard, 1);
  // a little blur forgives a note that comes early; taking away the average leaves out drones and the key itself
  const soft = loud.map((_, i) =>
    loud[i].map((v, p) =>
      Math.sqrt(
        0.5 * v +
          0.25 * (loud[i - 1]?.[p] ?? v) +
          0.25 * (loud[i + 1]?.[p] ?? v)
      )
    )
  );
  const usual = new Float64Array(12);
  soft.forEach((x) => x.forEach((v, p) => (usual[p] += v / (n || 1))));
  soft.forEach((x) => x.forEach((v, p) => (x[p] = v - usual[p])));

  const sums = (f: (i: number) => number, length: number) => {
    const out = new Float64Array(length + 1);
    for (let i = 0; i < length; i++) out[i + 1] = out[i] + f(i);
    return out;
  };
  const dot = (x: Float64Array, y: Float64Array) => {
    let sum = 0;
    for (let p = 0; p < 12; p++) sum += x[p] * y[p];
    return sum;
  };
  const size = sums((i) => dot(soft[i], soft[i]), n);
  // running totals for each distance apart, so any two stretches can be compared at once
  const apart = new Map<number, Float64Array>();
  return (a, b, wanted) => {
    const [x, y] = a < b ? [a, b] : [b, a];
    const length = Math.min(wanted, n - y);
    if (x < 0 || length <= wanted / 2) return 0;
    const lag = y - x;
    let total = apart.get(lag);
    if (!total)
      apart.set(
        lag,
        (total = sums((i) => dot(soft[i], soft[i + lag]), n - lag))
      );
    const both = Math.sqrt(
      (size[x + length] - size[x]) * (size[y + length] - size[y])
    );
    return both ? Math.max(0, (total[x + length] - total[x]) / both) : 0;
  };
}

/** Running notes in the phrase most tunes are made of: sixteen beats, played twice, then another played twice. */
export const USUAL_PHRASE = 64;

/**
 * How long this tune's phrases are, in running notes. Straight tunes come round every 64 and, once through, every 256.
 * A crooked one has a beat or two more or less in every phrase, and comes round at that instead. Null when it's an
 * ordinary tune or there isn't enough to say.
 */
export function crookedPhrase(alike: Alike, end: number): number | null {
  const again = (lag: number) => {
    let sum = 0;
    let count = 0;
    for (let a = 0; a + lag + 32 <= end; a += 16, count++)
      sum += Math.max(...[-1, 0, 1].map((off) => alike(a, a + lag + off, 32)));
    return count > 2 ? sum / count : 0;
  };
  const both = (whole: number) => {
    const [time, phrase] = [again(whole), again(Math.round(whole / 4))];
    return time > 0.3 && phrase > 0.15 ? time + phrase : 0;
  };
  const most = (from: number, to: number) => {
    let best = { whole: 0, score: 0 };
    for (let whole = from; whole <= to && whole + 80 <= end; whole++) {
      const score = both(whole);
      if (score > best.score) best = { whole, score };
    }
    return best;
  };
  const straight = Math.max(
    ...[248, 252, 256, 260, 264].map((w) =>
      w + 80 <= end ? again(w) + again(64) : 0
    )
  );
  // three-time has phrases of 48, and is found by its bars. Close to 64, it's a part with a beat or two put in
  // somewhere, which `cut` follows better.
  const found = [most(104, 172), most(212, 226), most(304, 330)].reduce(
    (a, b) => (b.score > a.score ? b : a)
  );
  return found.score > straight + 0.3 ? found.whole / 4 : null;
}

/** The start tells parts apart. Many tunes end both parts the same way. */
const samePart = (alike: Alike, a: number, b: number, size: number) =>
  0.65 * alike(a, b, size >> 1) +
  0.35 * alike(a + (size >> 1), b + (size >> 1), size - (size >> 1));

const LABELS = 'ABCDEFGH';
/**
 * From a real jam (Big Sciota, two minutes, December 2026): the same part again scored 0.26 to 0.81, a different part 0.25
 * at most. Made-up tunes are cleaner: 0.48 and up, against 0.35 at most.
 */
const ALIKE = 0.38;
/**
 * And at least this much of the best match so far. Two parts over the same chords, as in Boil Them Cabbage, are fairly
 * alike, but when the playing is clean enough to repeat nearly perfectly, fairly alike isn't the same.
 */
const OF_BEST = 0.65;
/** Enough when it's the part we were expecting anyway: a rough patch in the playing, or in our hearing. */
const ALIKE_AS_EXPECTED = 0.26;
/** A part that comes round early or late has to fit this much better to be believed. */
const OFF_TIME = 0.15;

/**
 * Cut into parts from one place, and see which are the same tune again. A part is expected after `size`, but when it
 * plainly comes round a little early or late, the tune is crooked: the part before is that much longer or shorter.
 */
function cut(
  alike: Alike,
  end: number,
  from: number,
  barLength: number,
  size: number
) {
  const known: { first: number; length: number | null }[] = [];
  const turns: { part: number; from: number; length: number }[] = [];
  let repeats = 0;
  let closest = 0;
  let at = from;
  while (at + size - barLength / 2 <= end) {
    const expected = at;
    let part = -1;
    let start = expected;
    let how = 0;
    let nearest = 0;
    const sameEnough = Math.max(ALIKE, OF_BEST * closest);
    const usual = nextPart(turns.map((t) => LABELS[t.part] ?? '?'));
    known.forEach((_, k) => {
      const enough = LABELS[k] === usual ? ALIKE_AS_EXPECTED : sameEnough;
      for (let off = -barLength; off <= barLength; off++) {
        // the best of every time it's come round: one of them may have been a rough one
        const s = Math.max(
          ...turns
            .filter((t) => t.part === k)
            .map((t) => samePart(alike, expected + off, t.from, size))
        );
        nearest = Math.max(nearest, s);
        const worth = s - (off ? OFF_TIME + 0.005 * Math.abs(off) : 0);
        if (s > (off ? sameEnough : enough) && worth > how)
          [part, start, how] = [k, expected + off, worth];
      }
    });
    closest = Math.max(closest, nearest);
    const before = turns[turns.length - 1];
    if (before && start !== at) {
      before.length = start - before.from;
      known[before.part].length ??= before.length;
    }
    if (part < 0) part = known.push({ first: at, length: null }) - 1;
    else repeats += how;
    const length = known[part].length ?? size;
    turns.push({ part, from: start, length });
    at = start + length;
  }
  return {
    turns,
    known,
    next: at,
    // out of how many there's room for, so starting later never looks better by leaving a part unfinished
    repeats: repeats / Math.max(1, Math.round(end / size) - 1),
  };
}

const STAY = 0.25;
/** How much better the repeats have to match before believing the tune was joined partway through. */
const JOINED_LATE = 0.07;
/** Live, how much of a part has to be heard, and how much better it has to fit, before calling it one we didn't expect. */
const EARLY_BARS = 4;
const PLAINLY_ANOTHER = 0.15;
/** What each part past the second has to earn. A third is rare, and a rough repeat of the first easily looks like one. */
const ANOTHER_PART = 0.1;
/**
 * With the whole recording to go on there's nothing to hold steady, so the better answer wins, near enough.
 * Not in a waltz, where the made-up ones start wrong without the bigger margin and we have no real one to check.
 */
const HEARD_IT_ALL = 0.02;
const AT_REST = 0.06;
/** How much of the difference between parts a start may lose and still count as just as good. */
const STILL_ITSELF = 0.95;
const LOST_ITSELF = 0.88;

/** How old-time tunes usually go, from wherever the listening began. */
const FORMS = ['AABB', 'ABBA', 'ABAB'];
/** How far a part may slide from where it's due, in running notes, as players push and drag. */
const SLIDE = 5;
/** A head start for going the usual way, since most tunes do. */
const USUAL_WAY = 0.05;

const goesTheUsualWay = (turns: ReadonlyArray<{ part: number }>) =>
  FORMS.some((form) =>
    turns.every(
      ({ part }, i) => part === (form[i % form.length] === form[0] ? 0 : 1)
    )
  );

/**
 * Suppose the tune goes the usual way from here, and see where each part would fall. Two parts over the same chords
 * can be too alike to tell apart one by one, but across a whole tune the pattern shows.
 */
function follow(
  alike: Alike,
  end: number,
  from: number,
  size: number,
  form: string
): ReturnType<typeof cut> & { apart: number } {
  const turns: { part: number; from: number; length: number }[] = [];
  let [same, sames, other, others] = [0, 0, 0, 0];
  let due = from;
  for (let i = 0; due + size * 0.75 <= end; i++) {
    const part = form[i % form.length] === form[0] ? 0 : 1;
    const like = turns.filter((t) => t.part === part).slice(-3);
    const unlike = turns.filter((t) => t.part !== part).slice(-3);
    let start = due;
    let best = -Infinity;
    const slide = i ? SLIDE : 0;
    for (let off = -slide; off <= slide; off++) {
      const fit =
        like.reduce((sum, t) => sum + alike(t.from, due + off, size), 0) /
          (like.length || 1) -
        0.004 * Math.abs(off);
      if (fit > best) [best, start] = [fit, due + off];
    }
    for (const t of like)
      [same, sames] = [same + alike(t.from, start, size), sames + 1];
    for (const t of unlike)
      [other, others] = [other + alike(t.from, start, size), others + 1];
    const last = turns[turns.length - 1];
    if (last) last.length = start - last.from;
    turns.push({ part, from: start, length: size });
    due = start + size;
  }
  const known = [0, 1].flatMap((part) => {
    const first = turns.find((t) => t.part === part);
    return first ? [{ first: first.from, length: size as number | null }] : [];
  });
  return {
    turns,
    known,
    next: due,
    repeats: 0,
    apart: sames > 1 && others > 1 ? same / sames - other / others : 0,
  };
}

/** Where the bars and parts fall. Anything in `choice` was settled by a person and isn't questioned. */
export function layOut(
  melody: ReadonlyArray<OTTNote>,
  heard: ReadonlyArray<OTTNote>,
  pulse: number[],
  choice: LayoutChoice = {},
  phrase: number | null = null,
  alike = soundsAlike(melody, heard, pulse)
): Layout {
  /** how long a part should be */
  const sizeOf = (bar: number) => phrase ?? 8 * bar;
  const slots = slotsOf(melody, pulse);
  const usual =
    slots.reduce((s, x) => s + x.starts, 0) / (slots.length || 1) || 1;
  const weight = (i: number) => slots[i]?.starts ?? 0;
  const average = (xs: number[]) =>
    xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length / usual : 0;
  /** A part comes to rest at its end, on the last strong beat or the one before. */
  const restsAtEnds = (parts: ReturnType<typeof cut>, bar: number) =>
    average(
      parts.turns.map(({ from, length }) =>
        Math.max(
          weight(from + length - bar / 2),
          0.6 * weight(from + length - bar)
        )
      )
    );
  let bestScore = -Infinity;
  let best = {
    barLength: choice.barLength ?? 8,
    firstBar: choice.firstBar ?? 0,
    parts: null as ReturnType<typeof cut> | null,
  };

  for (const barLength of choice.barLength
    ? [choice.barLength]
    : phrase
    ? [8]
    : [8, 6]) {
    const starts =
      choice.firstBar !== undefined
        ? [choice.firstBar]
        : Array.from(
            { length: Math.min(3 * barLength, Math.max(1, slots.length >> 1)) },
            (_, i) => i
          );
    for (const firstBar of starts) {
      const wait =
        firstBar <= 2
          ? 0
          : firstBar <= barLength / 2
          ? 0.12
          : 0.2 + 0.1 * (firstBar / barLength);
      for (const bars of choice.live || phrase ? [8] : [8, 4]) {
        const parts = cut(
          alike,
          slots.length,
          firstBar,
          barLength,
          bars === 8 ? sizeOf(barLength) : bars * barLength
        );
        const strong: number[] = [];
        const middle: number[] = [];
        for (const t of [
          ...parts.turns,
          { from: parts.next, length: slots.length - parts.next },
        ])
          for (let i = 0; i < t.length; i += barLength) {
            strong.push(weight(t.from + i));
            middle.push(weight(t.from + i + barLength / 2));
          }
        const rest = restsAtEnds(parts, barLength);
        const score =
          1.6 * parts.repeats +
          0.5 * (0.75 * average(strong) + 0.25 * average(middle)) +
          0.25 * rest -
          wait -
          (barLength === 6 ? 0.25 : 0) -
          (bars === 4 ? 0.45 : 0);
        const stay =
          choice.before?.barLength === barLength &&
          Math.abs(pulse[firstBar] - choice.before.seconds) < 0.1
            ? STAY
            : 0;
        if (score + stay <= bestScore) continue;
        bestScore = score + stay;
        best = { barLength, firstBar, parts };
      }
    }
  }

  if (choice.firstBar === undefined && best.parts)
    best = asLateAsItCan(joinedLate(best));
  const { barLength, firstBar, parts } = best;

  /**
   * If listening began partway through a part, cutting from there makes every part the end of one and the beginning of
   * the next, and the repeats only half match. The cut that matches from first bar to last is where parts really begin.
   */
  function joinedLate(was: typeof best): typeof best {
    const { barLength: bar } = was;
    const { before } = choice;
    // where it was a moment ago is the one to beat
    const held =
      before?.barLength === bar
        ? pulse.findIndex((t) => Math.abs(t - before.seconds) < 0.1)
        : -1;
    const at = (from: number) => ({
      barLength: bar,
      firstBar: from,
      parts: cut(alike, slots.length, from, bar, sizeOf(bar)),
    });
    const phases = [...new Set([was.firstBar, held].filter((x) => x >= 0))];
    const tries = phases
      .flatMap((x) =>
        Array.from(
          { length: Math.ceil(sizeOf(bar) / bar) },
          (_, k) => (x % bar) + k * bar
        )
      )
      .filter((from) => slots.length - from > 3 * sizeOf(bar))
      .map(at);
    const usual = Array.from({ length: sizeOf(bar) }, (_, from) => from)
      .filter((from) => slots.length - from > 3 * sizeOf(bar))
      .flatMap((from) =>
        FORMS.map((form) => ({
          barLength: bar,
          firstBar: from,
          parts: follow(alike, slots.length, from, sizeOf(bar), form),
        }))
      )
      .sort((a, b) => b.parts.apart - a.parts.apart);
    tries.push(...usual.slice(0, 12));
    // the one it was following a moment ago, however good, has to stay in the running
    tries.push(
      ...usual.filter((t) => Math.abs(t.firstBar - held) < 2).slice(0, 2)
    );
    /** how much more alike the repeats are than parts that differ, all the way through */
    const worth = ({ firstBar: from, parts: p }: typeof best) => {
      let [same, sames, other, others] = [0, 0, 0, 0];
      p?.turns.forEach((x, i) =>
        p.turns.slice(0, i).forEach((y) => {
          const s = alike(x.from, y.from, sizeOf(bar));
          if (x.part === y.part) [same, sames] = [same + s, sames + 1];
          else [other, others] = [other + s, others + 1];
        })
      );
      // one repeat is no evidence: anything can happen once
      if (!p || sames < 3 || others < 3) return 0;
      return (
        (goesTheUsualWay(p.turns) ? USUAL_WAY : 0) +
        same / sames -
        other / others +
        // when both parts share a last bar, only this tells it from the first
        AT_REST * restsAtEnds(p, bar) -
        ANOTHER_PART * Math.max(0, p.known.length - 2) -
        // all else equal, don't throw away what came first
        0.015 * (from / bar)
      );
    };
    const now =
      held >= 0 && slots.length - held > 3 * sizeOf(bar)
        ? tries
            .filter((t) => Math.abs(t.firstBar - held) < 2)
            .reduce((a, t) => (worth(t) > worth(a) ? t : a), at(held))
        : was;
    const better = tries.reduce((a, t) => (worth(t) > worth(a) ? t : a), now);
    if (!worth(better)) return was;
    return worth(better) >
      worth(now) + (choice.live || bar !== 8 ? JOINED_LATE : HEARD_IT_ALL)
      ? better
      : now;
  }

  /**
   * Parts often end alike, so starting a little early costs nothing: it only takes in a bit of the shared ending. Start
   * late, though, and a part loses the opening that makes it itself. So of the starting points that tell the parts apart
   * about equally well, the true one is near the last.
   */
  function asLateAsItCan(was: typeof best): typeof best {
    const { barLength: bar, firstBar, parts } = was;
    if (!parts || parts.known.length < 2 || parts.turns.length < 4) return was;
    const { turns } = parts;
    // not in a waltz, or a crooked tune, where a part's length is part of what was found
    const plain = turns.filter(
      ({ length }) => Math.abs(length - sizeOf(bar)) <= 3
    ).length;
    if (bar !== 8 || plain < turns.length * 0.7) return was;
    const apart = (by: number) => {
      let [same, sames, other, others] = [0, 0, 0, 0];
      turns.forEach((x, i) =>
        turns.slice(Math.max(0, i - 6), i).forEach((y) => {
          const s = alike(x.from + by, y.from + by, sizeOf(bar));
          if (x.part === y.part) [same, sames] = [same + s, sames + 1];
          else [other, others] = [other + s, others + 1];
        })
      );
      return sames > 1 && others > 1 ? same / sames - other / others : 0;
    };
    const moves = Array.from(
      { length: 4 * bar + 1 },
      (_, i) => i - 2 * bar
    ).filter((by) => firstBar + by >= 0);
    const each = moves.map(apart);
    const most = Math.max(...each);
    if (most <= 0) return was;
    const peak = each.indexOf(most);
    let last = peak;
    while (last + 1 < each.length && each[last + 1] >= most * STILL_ITSELF)
      last++;
    // back to a bar line, the way they were found to fall
    const line = phrase ? bar / 2 : bar;
    const by = Math.floor(moves[last] / line) * line;
    if (!by || firstBar + by < 0) return was;
    // live, where it already is has to be plainly wrong before the whole chart shifts
    const here = moves.indexOf(0);
    if (
      choice.live &&
      choice.before &&
      Math.abs(pulse[firstBar] - choice.before.seconds) < 0.1 &&
      (by > 0 ? each[here + by] < most * 0.98 : each[here] > most * LOST_ITSELF)
    )
      return was;
    return {
      ...was,
      firstBar: firstBar + by,
      parts: {
        ...parts,
        turns: turns.map((t) => ({ ...t, from: t.from + by })),
        known: parts.known.map((k) => ({ ...k, first: k.first + by })),
        next: parts.next + by,
      },
    };
  }

  const sections: Section[] = [];
  const wholeBars = (n: number) =>
    Math.max(1, Math.ceil((n - barLength / 4) / barLength)) * barLength;
  // nothing came round again: call it one long tune
  if (
    !parts ||
    (parts.known.length === parts.turns.length && parts.turns.length !== 1)
  )
    sections.push({
      label: '',
      from: firstBar,
      length: wholeBars(slots.length - firstBar),
    });
  else {
    for (const { part, from, length } of parts.turns)
      sections.push({ label: LABELS[part] ?? '?', from, length });
    const left = slots.length - parts.next;
    if (left > barLength / 4) {
      // stopped partway through a part, or tagged an ending on
      const much = parts.known.map(({ first }) =>
        left > barLength * 1.5
          ? alike(parts.next, first, left - barLength / 2)
          : 0
      );
      let again = much.findIndex((m) => m > ALIKE);
      if (choice.live && again >= 0) {
        // a few notes in, almost anything could be coming round. Go by how tunes run until it plainly isn't that.
        again = much.indexOf(Math.max(...much));
        const usual = nextPart(
          parts.turns.map(({ part }) => LABELS[part] ?? '?')
        );
        const expected = usual ? LABELS.indexOf(usual) : -1;
        if (
          expected >= 0 &&
          expected !== again &&
          (left < barLength * EARLY_BARS ||
            much[again] - (much[expected] ?? 0) < PLAINLY_ANOTHER)
        )
          again = -1;
      }
      sections.push({
        label: again >= 0 ? LABELS[again] : 'End',
        from: parts.next,
        length: wholeBars(left),
      });
    }
  }
  const before = Math.floor(firstBar / barLength) * barLength;
  if (before > 0)
    sections.unshift({
      label: 'Start',
      from: firstBar - before,
      length: before,
    });
  return { barLength, firstBar, sections, ...(phrase ? { phrase } : {}) };
}

/** The note that closes each part, as MIDI numbers: the last long one before the next part. */
export function endingsOf(
  melody: ReadonlyArray<OTTNote>,
  pulse: number[],
  layout: Layout,
  live = false
): number[] {
  const ends: number[] = [];
  for (const s of live ? layout.sections.slice(0, -1) : layout.sections) {
    const to = pulse[s.from + s.length] ?? Infinity;
    const from = pulse[s.from + s.length - layout.barLength] ?? 0;
    const closing = melody.filter(
      (n) => n.startTimeSeconds > from - 0.05 && n.startTimeSeconds < to - 0.05
    );
    if (!closing.length) continue;
    ends.push(
      closing.reduce((a, b) => (b.durationSeconds >= a.durationSeconds ? b : a))
        .pitchMidi
    );
  }
  const last = melody[melody.length - 1];
  if (last && !live) ends.push(last.pitchMidi, last.pitchMidi);
  return ends;
}
