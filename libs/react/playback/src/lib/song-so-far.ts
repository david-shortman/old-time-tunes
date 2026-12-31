/** The shape of a tune as it comes together while it's being played: each part once, filling in bar by bar. */
import { nextPart, type Layout } from './bars';
import { sameChord, type Cell, type Chart } from './chord-chart';
import type { Ahead } from './look-ahead';

export type SongPart = {
  /** empty while it's one long stretch that hasn't come round yet */
  label: string;
  /** null where nothing has been heard yet */
  bars: (Cell[] | null)[];
  /** heard all the way through at least once, and come round again */
  settled: boolean;
  /** which bar is being played now */
  now: number | null;
};
export type Song = {
  parts: SongPart[];
  /** the parts in the order they've been played, the one now last */
  order: string[];
};

const PART = /^[A-H]$/;
const LETTERS = 'ABCDEFGH';
const USUAL = 8;

export function songSoFar(
  layout: Layout,
  chart: Chart,
  place: Ahead['place']
): Song {
  const { perBar } = chart;
  /** bars in a phrase; the last is short in a crooked one */
  const usual = Math.ceil(
    (((layout.phrase ?? USUAL * layout.barLength) / layout.barLength) *
      chart.halves) /
      perBar
  );
  const order: string[] = [];
  const times = new Map<string, number>();
  /** what to call each of the chart's parts, when that's not its own label */
  const names = new Map<string, string | null>();
  layout.sections.forEach((s, i) => {
    let label: string | null = s.label;
    if (s.label === 'Start') label = null;
    else if (!PART.test(s.label)) {
      const bars = s.length / layout.barLength;
      const expected = nextPart(order);
      if (s.label === '')
        label =
          bars > (layout.phrase ?? USUAL * layout.barLength) / layout.barLength
            ? ''
            : 'A';
      // the start of what should be a part we know: it isn't a new one until it proves to be
      else if (expected && i === layout.sections.length - 1) label = null;
      else label = LETTERS[new Set(order).size] ?? '';
    }
    names.set(s.label, label);
    if (label === null) {
      const expected = s.label === 'End' ? nextPart(order) : null;
      if (expected) order.push(expected);
      return;
    }
    order.push(label);
    times.set(label, (times.get(label) ?? 0) + 1);
  });

  const parts = chart.parts.flatMap((part, p): SongPart[] => {
    const label = names.get(part.label);
    if (label === null || label === undefined) return [];
    const count = Math.max(usual, Math.ceil(part.cells.length / perBar));
    return [
      {
        label,
        bars: Array.from({ length: count }, (_, b) => {
          const bar = part.cells.slice(b * perBar, (b + 1) * perBar);
          return bar.length ? bar : null;
        }),
        settled: PART.test(part.label) && (times.get(label) ?? 0) > 1,
        now:
          place?.part === p
            ? Math.min(count - 1, Math.floor(place.cell / perBar))
            : null,
      },
    ];
  });
  return { parts, order };
}

/**
 * Keep a chart from changing its mind out loud. A chord already on the page in a part we know is only replaced when
 * the new one has come up twice running.
 */
export function steady(before: Chart | null, next: Chart): Chart {
  if (!before || before.halves !== next.halves) return next;
  const [was, is] = [before.played[0], next.played[0]];
  // the bars themselves moved, so the old chords aren't about the same places
  const bar = is ? is.times[1] - is.times[0] : 0;
  if (!was || !is || Math.abs(was.times[0] - is.times[0]) > bar / 2)
    return next;
  return {
    ...next,
    parts: next.parts.map((part) => {
      const old = PART.test(part.label)
        ? before.parts.find((p) => p.label === part.label)
        : undefined;
      if (!old) return part;
      return {
        ...part,
        cells: part.cells.map((cell, i) => {
          const shown = old.cells[i];
          if (!shown || sameChord(shown.chord, cell.chord)) return cell;
          if (shown.doubt && sameChord(shown.doubt, cell.chord)) return cell;
          return { ...shown, doubt: cell.chord };
        }),
      };
    }),
  };
}
