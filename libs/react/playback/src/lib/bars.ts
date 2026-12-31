/** Finding the pulse, the bars and the parts of a tune from its notes. */
import type { OTTNote } from '@ot-tunes/notes';
import { estimateTempo } from './music';
import { pitchClass } from './modal-keys';

const FPS = 100;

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

/**
 * When each running note falls, played or held, following the player as they push and drag. The cheapest path
 * through the starts of notes that keeps an even step. After Ellis, "Beat Tracking by Dynamic Programming", 2007.
 */
export function followPulse(
  melody: ReadonlyArray<OTTNote>,
  heard: ReadonlyArray<OTTNote>
): number[] {
  if (melody.length < 4) return melody.map((n) => n.startTimeSeconds);
  const step = runningNote(melody) * FPS;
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
  /** the parts in the order they're played, covering every bar. One unlabelled section if we can't tell. */
  sections: Section[];
};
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
  for (let i = runs.length - 2; i >= 0; i--)
    if (runs[i].label === now.label)
      return now.times < runs[i].times ? now.label : runs[i + 1].label;
  if (now.times < 2) return now.label;
  // after two As comes something new; after two of anything else, usually the top again
  return now.label === 'A' ? null : 'A';
}

/** How alike two stretches are, 0 to 1, note against note. */
function alike(slots: Slot[], a: number, b: number, length: number): number {
  let same = 0;
  let counted = 0;
  for (let i = 0; i < length; i++) {
    const x = slots[a + i]?.pitch ?? null;
    const y = slots[b + i]?.pitch ?? null;
    if (x === null || y === null) continue;
    counted++;
    if (x === y) same++;
  }
  return counted > length / 2 ? same / counted : 0;
}

/** The start tells parts apart. Many tunes end both parts the same way. */
const samePart = (slots: Slot[], a: number, b: number, size: number) =>
  0.65 * alike(slots, a, b, size >> 1) +
  0.35 * alike(slots, a + (size >> 1), b + (size >> 1), size - (size >> 1));

const LABELS = 'ABCDEFGH';
const ALIKE = 0.55;
/** Enough when it's the part we were expecting anyway: a rough patch in the playing, or in our hearing. */
const ALIKE_AS_EXPECTED = 0.4;
/** A part that comes round early or late has to fit this much better to be believed. */
const OFF_TIME = 0.15;

/**
 * Cut into parts from one place, and see which are the same tune again. A part is expected after `size`, but when it
 * plainly comes round a little early or late, the tune is crooked: the part before is that much longer or shorter.
 */
function cut(slots: Slot[], from: number, barLength: number, size: number) {
  const known: { first: number; length: number | null }[] = [];
  const turns: { part: number; from: number; length: number }[] = [];
  let repeats = 0;
  let at = from;
  while (at + size - barLength / 2 <= slots.length) {
    const expected = at;
    let part = -1;
    let start = expected;
    let how = 0;
    const usual = nextPart(turns.map((t) => LABELS[t.part] ?? '?'));
    known.forEach(({ first }, k) => {
      const enough = LABELS[k] === usual ? ALIKE_AS_EXPECTED : ALIKE;
      for (let off = -barLength; off <= barLength; off++) {
        const s = samePart(slots, expected + off, first, size);
        const worth = s - (off ? OFF_TIME + 0.005 * Math.abs(off) : 0);
        if (s > (off ? ALIKE : enough) && worth > how)
          [part, start, how] = [k, expected + off, worth];
      }
    });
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
    repeats: repeats / Math.max(1, Math.round(slots.length / size) - 1),
  };
}

const STAY = 0.25;

/** Where the bars and parts fall. Anything in `choice` was settled by a person and isn't questioned. */
export function layOut(
  melody: ReadonlyArray<OTTNote>,
  pulse: number[],
  choice: LayoutChoice = {}
): Layout {
  const slots = slotsOf(melody, pulse);
  const usual =
    slots.reduce((s, x) => s + x.starts, 0) / (slots.length || 1) || 1;
  const weight = (i: number) => slots[i]?.starts ?? 0;
  const average = (xs: number[]) =>
    xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length / usual : 0;
  let bestScore = -Infinity;
  let best = {
    barLength: choice.barLength ?? 8,
    firstBar: choice.firstBar ?? 0,
    parts: null as ReturnType<typeof cut> | null,
  };

  for (const barLength of choice.barLength ? [choice.barLength] : [8, 6]) {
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
      for (const bars of choice.live ? [8] : [8, 4]) {
        const parts = cut(slots, firstBar, barLength, bars * barLength);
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
        // a part comes to rest at its end, on the last strong beat or the one before
        const rest = parts.turns.map(({ from, length }) =>
          Math.max(
            weight(from + length - barLength / 2),
            0.6 * weight(from + length - barLength)
          )
        );
        const score =
          1.6 * parts.repeats +
          0.5 * (0.75 * average(strong) + 0.25 * average(middle)) +
          0.25 * average(rest) -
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

  const { barLength, firstBar, parts } = best;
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
      const again =
        left > barLength * 1.5
          ? parts.known.findIndex(
              ({ first }) =>
                alike(slots, parts.next, first, left - barLength / 2) > ALIKE
            )
          : -1;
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
  return { barLength, firstBar, sections };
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
