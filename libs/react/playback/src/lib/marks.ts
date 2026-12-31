/** Bars and parts from someone tapping along: "here's the one", "here's where A starts". */
import { nextPart, type Layout, type Section } from './bars';
import { keysFor, type Found, type Listened } from './chord-chart';

export type MarkKind = 'one' | 'A' | 'B' | 'C';
/** `at` is in seconds, exactly when they tapped */
export type Mark = { kind: MarkKind; at: number };

/** Tapping again this close to an old mark means they're having another go at it. */
const SAME_ONE = 0.45;
const SAME_PART = 2;
const isPart = (m: Mark) => m.kind !== 'one';
const byTime = (a: Mark, b: Mark) => a.at - b.at;

export function addMark(marks: ReadonlyArray<Mark>, mark: Mark): Mark[] {
  const near = (m: Mark) =>
    isPart(m) === isPart(mark) &&
    Math.abs(m.at - mark.at) < (isPart(mark) ? SAME_PART : SAME_ONE);
  return [...marks.filter((m) => !near(m)), mark].sort(byTime);
}

const median = (xs: number[]) =>
  xs.length ? [...xs].sort((a, b) => a - b)[xs.length >> 1] : 0;

const nearest = (pulse: ReadonlyArray<number>, t: number) => {
  let best = 0;
  for (let i = 1; i < pulse.length; i++)
    if (Math.abs(pulse[i] - t) < Math.abs(pulse[best] - t)) best = i;
  return best;
};

/** Bars worth believing, in running notes: 2 beats, a waltz, 4 beats, a jig counted slow, 8 beats. */
const BARS = [4, 6, 8, 12, 16];

/**
 * How far behind the music someone taps, on the whole. Everybody is steadily a bit early or late, and so is every
 * phone. Only as much as half a running note can be told: past that, it looks like the next note along.
 */
export function tapDelay(
  pulse: ReadonlyArray<number>,
  marks: ReadonlyArray<Mark>
): number {
  return median(marks.map((m) => m.at - pulse[nearest(pulse, m.at)]));
}

/** The layout someone tapped out, or null when there isn't enough to go on. */
export function layoutFromMarks(
  { pulse }: Pick<Listened, 'pulse'>,
  marks: ReadonlyArray<Mark>,
  /** what to use for anything they didn't tap */
  guess: Layout
): Layout | null {
  if (pulse.length < 8) return null;
  const late = tapDelay(pulse, marks);
  const sorted = [...marks].sort(byTime);
  const place = (m: Mark) => nearest(pulse, m.at - late);
  const parts = sorted.filter(isPart);
  // where a part starts is a "one" too
  const ones = [...new Set(sorted.map(place))];
  const tapped = sorted.filter((m) => !isPart(m)).length;
  if (!parts.length && tapped < 4) return null;

  let { barLength } = guess;
  if (tapped >= 4) {
    // some get missed, so go by the usual gap and not the average
    const gap = median(ones.slice(1).map((p, i) => p - ones[i]));
    barLength = BARS.reduce((a, b) =>
      Math.abs(Math.log(b / gap)) < Math.abs(Math.log(a / gap)) ? b : a
    );
  }

  if (!parts.length) {
    // the place in the bar most of their taps agree on, keeping the parts we found if they still fit
    const votes = new Array<number>(barLength).fill(0);
    ones.forEach((p) => votes[p % barLength]++);
    const firstBar = votes.indexOf(Math.max(...votes));
    const move = firstBar - (guess.firstBar % barLength);
    const by = ((move + barLength * 1.5) % barLength) - barLength / 2;
    if (barLength === guess.barLength && guess.firstBar + by >= 0)
      return {
        ...guess,
        firstBar: guess.firstBar + by,
        sections: guess.sections
          .map((s) => ({ ...s, from: s.from + by }))
          .filter((s) => s.from >= 0),
      };
    return {
      barLength,
      firstBar,
      sections: [
        { label: '', from: firstBar, length: pulse.length - firstBar },
      ],
    };
  }

  const starts = parts.map((m) => ({ label: m.kind, from: place(m) }));
  const sections: Section[] = [];
  const add = (label: string, from: number, length: number) => {
    // one tap for A A: a part played twice is two parts
    const times = Math.max(1, Math.round(length / (8 * barLength)));
    const each = times > 1 && length >= 14 * barLength ? times : 1;
    for (let i = 0; i < each; i++) {
      const a = Math.round((length * i) / each);
      const b = Math.round((length * (i + 1)) / each);
      sections.push({ label, from: from + a, length: b - a });
    }
  };
  starts.forEach(({ label, from }, i) => {
    const next = starts[i + 1];
    if (next && next.from > from) add(label, from, next.from - from);
  });
  // nobody taps the end of the last part, and they may have stopped early: carry on the way tunes usually go
  const usual = (label: string) =>
    sections.find((s) => s.label === label)?.length ??
    (sections.length ? median(sections.map((s) => s.length)) : 8 * barLength);
  let label: string | null = starts[starts.length - 1].label;
  let { from } = starts[starts.length - 1];
  while (label && pulse.length - from >= usual(label) - barLength / 2) {
    const length = usual(label);
    sections.push({ label, from, length });
    from += length;
    label = nextPart(sections.map((s) => s.label));
  }
  const rest = pulse.length - from;
  if (rest > barLength / 2)
    sections.push({
      label: label ?? 'End',
      from,
      length: Math.ceil(rest / barLength) * barLength,
    });
  const first = starts[0].from;
  const before = Math.floor(first / barLength) * barLength;
  if (before)
    sections.unshift({ label: 'Start', from: first - before, length: before });
  return { barLength, firstBar: first, sections };
}

/** The key, with the bars and parts someone tapped. Null when they haven't tapped enough yet. */
export function findKeyFromMarks(
  l: Listened,
  marks: ReadonlyArray<Mark>,
  guess: Layout
): Found | null {
  const layout = layoutFromMarks(l, marks, guess);
  return layout && { layout, keys: keysFor(l, layout) };
}

/** Marks as text, to paste somewhere: one line for each kind. */
export function marksAsText(marks: ReadonlyArray<Mark>): string {
  return (['one', 'A', 'B', 'C'] as const)
    .map((kind) => ({
      kind,
      times: marks.filter((m) => m.kind === kind).map((m) => m.at.toFixed(2)),
    }))
    .filter(({ times }) => times.length)
    .map(({ kind, times }) => `${kind}: ${times.join(' ')}`)
    .join('\n');
}
