/** Following a tune while it's still being played: where it is now, and what's likely to come next. */
import { countOf, nextPart, type Layout } from './bars';
import {
  sameChord,
  type Chart,
  type Chord,
  type Listened,
} from './chord-chart';

export type Ahead = {
  /** which of the chart's parts, and which half bar of it. Null while there's no telling. */
  place: { part: number; cell: number } | null;
  chord: Chord | null;
  /** the next different chord, and how many beats until it comes */
  next: { chord: Chord; beats: number } | null;
  /** true once this has come round before, so what's next is remembered and not only heard */
  known: boolean;
  /** beats into the bar, from 0 */
  beat: number;
};

const PART = /^[A-H]$/;

/** Which running note is sounding at a moment, fractions included, carrying on at the latest pace past the end. */
export function pulseAt(pulse: ReadonlyArray<number>, seconds: number): number {
  const last = pulse.length - 1;
  if (last < 1) return 0;
  if (seconds >= pulse[last]) {
    const back = Math.min(16, last);
    const step = (pulse[last] - pulse[last - back]) / back;
    return last + (seconds - pulse[last]) / step;
  }
  let i = 0;
  while (i < last && pulse[i + 1] <= seconds) i++;
  return i + (seconds - pulse[i]) / (pulse[i + 1] - pulse[i]);
}

export function lookAhead(
  { pulse }: Pick<Listened, 'pulse'>,
  layout: Layout,
  chart: Chart,
  home: Chord,
  seconds: number
): Ahead {
  const at = pulseAt(pulse, seconds);
  const size = layout.barLength / chart.halves;
  const { sections } = layout;
  const count = countOf(layout.barLength);
  /** beats into a player's bar, counting from where the part starts */
  const beatFrom = (from: number) =>
    Math.floor((((at - from) / count.beat) % count.beats) + count.beats) %
    count.beats;
  const partOf = (label: string) =>
    chart.parts.findIndex((p) => p.label === label);
  const lengthOf = (label: string) =>
    sections.find((s) => s.label === label)?.length ?? 0;

  /**
   * Eight bars, the second four beginning like the first, and home at the end. What's been heard of it comes first,
   * except the last bar, which is only half heard.
   */
  function firstTime(from: number): Ahead {
    const eight = layout.phrase ?? 8 * layout.barLength;
    // more than eight bars without a repeat: count on from the latest eight
    const start = from + Math.floor((at - from) / eight) * eight;
    const label = sections[sections.length - 1].label;
    const part = partOf(label);
    const cells = chart.parts[part].cells;
    const offset = Math.round((start - from) / size);
    const heard = Math.floor((pulse.length - 1 - start) / size);
    const cellsIn = Math.round(eight / size);
    // a crooked phrase has no middle to echo
    const half = layout.phrase ? cellsIn : 4 * chart.halves;
    const guess = (i: number): Chord => {
      const cell = cells[offset + i];
      if (i < heard && cell) return cell.chord;
      if (i >= cellsIn - chart.halves) return home;
      if (i >= half) return guess(i - half);
      return cell?.sure ? cell.chord : home;
    };
    const i = Math.floor((at - start) / size);
    const chord = guess(i);
    let next: Ahead['next'] = null;
    for (let k = i + 1; k < cellsIn && !next; k++)
      if (!sameChord(guess(k), chord))
        next = { chord: guess(k), beats: (start + k * size - at) / count.beat };
    return {
      place: { part, cell: offset + i },
      chord,
      next,
      known: false,
      beat: beatFrom(start),
    };
  }

  // what's been played, then what we expect after it
  const turns: { label: string; from: number; length: number }[] = [];
  const history: string[] = [];
  for (const [i, s] of sections.entries()) {
    const newest = i === sections.length - 1;
    const label =
      newest && s.label === 'End' ? nextPart(history) ?? 'End' : s.label;
    const known = PART.test(label);
    turns.push({
      label,
      from: s.from,
      length: newest && known ? lengthOf(label) : s.length,
    });
    if (known) history.push(label);
  }
  const extend = () => {
    const last = turns[turns.length - 1];
    const label = last && PART.test(last.label) ? nextPart(history) : null;
    if (!label) return false;
    turns.push({
      label,
      from: last.from + last.length,
      length: lengthOf(label),
    });
    history.push(label);
    return true;
  };
  const end = () => {
    const last = turns[turns.length - 1];
    return last ? last.from + last.length : 0;
  };
  while (at >= end() && turns.length < 200 && extend());

  let turn = turns.findIndex((t) => at >= t.from && at < t.from + t.length);
  // a part nobody has heard before: go by how tunes usually run until it comes round
  const newest = turns[turns.length - 1];
  if (
    newest &&
    !PART.test(newest.label) &&
    newest.label !== 'Start' &&
    at >= newest.from
  )
    return firstTime(newest.from);
  const past = turn < 0 && at >= end();
  if (past) turn = turns.length - 1;
  const bar = turns[turn] ?? { from: layout.firstBar, label: '' };
  const beat = beatFrom(bar.from);
  if (turn < 0)
    return { place: null, chord: null, next: null, known: false, beat };

  const cellsOf = (t: (typeof turns)[number]) => {
    const { cells } = chart.parts[partOf(t.label)];
    return cells.slice(0, Math.max(1, Math.round(t.length / size)));
  };
  const cells = cellsOf(turns[turn]);
  const cell = Math.min(
    cells.length - 1,
    Math.floor((at - turns[turn].from) / size)
  );
  const { chord } = cells[cell];
  const first = turns.findIndex((t) => t.label === turns[turn].label);
  const known = !past && PART.test(turns[turn].label) && first < turn;

  let next: Ahead['next'] = null;
  if (!past)
    for (
      let t = turn, c = cell + 1;
      t < turns.length && t < turn + 4;
      t++, c = 0
    ) {
      const ahead = cellsOf(turns[t]);
      while (c < ahead.length && sameChord(ahead[c].chord, chord)) c++;
      if (c < ahead.length) {
        next = {
          chord: ahead[c].chord,
          beats: Math.max(0, (turns[t].from + c * size - at) / count.beat),
        };
        break;
      }
      if (t === turns.length - 1 && !extend()) break;
    }
  return {
    place: { part: partOf(turns[turn].label), cell },
    chord,
    next,
    known,
    beat,
  };
}
