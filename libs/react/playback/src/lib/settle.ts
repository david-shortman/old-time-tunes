/**
 * Listening to a finished recording several times over. Where the beat is found to fall hangs on hundredths of a second,
 * and now and then a small slip puts every bar in the wrong place. So the notes are shaken a little, it's all worked out
 * afresh, and the way of hearing it that most of them agree on is kept.
 */
import type { OTTNote } from '@ot-tunes/notes';
import { findKey, listen, type Listened } from './chord-chart';

const TIMES = 9;
/** seconds, from the earliest to the latest a note may be moved */
const SHAKE = 0.012;
/** starts this close are the same start */
const SAME_S = 0.2;

type Start = { at: number; label: string };

const startsOf = (l: Listened): Start[] =>
  findKey(l)
    .layout.sections.filter((s) => /^[A-Z]$/.test(s.label))
    .map((s) => ({ at: l.pulse[s.from] ?? Infinity, label: s.label }));

function agreement(a: Start[], b: Start[]): number {
  if (!a.length || !b.length) return a.length === b.length ? 1 : 0;
  const shared = a.filter((x) =>
    b.some((y) => Math.abs(x.at - y.at) < SAME_S)
  ).length;
  const kinds = (s: Start[]) => new Set(s.map((x) => x.label)).size;
  return (
    shared / Math.max(a.length, b.length) + (kinds(a) === kinds(b) ? 0.2 : 0)
  );
}

/** `pause` lets the screen breathe between goes. The same recording always comes out the same. */
export async function settle(
  melody: ReadonlyArray<OTTNote>,
  heard: ReadonlyArray<OTTNote>,
  pause: () => Promise<void> = () => Promise.resolve()
): Promise<Listened> {
  let seed = 978;
  const shaken = (notes: ReadonlyArray<OTTNote>) =>
    notes.map((n) => {
      seed = (seed * 16807) % 2147483647;
      const by = (seed / 2147483647 - 0.5) * SHAKE;
      return { ...n, startTimeSeconds: Math.max(0, n.startTimeSeconds + by) };
    });
  const goes: { l: Listened; starts: Start[] }[] = [];
  for (let i = 0; i < TIMES; i++) {
    const l = i ? listen(shaken(melody), shaken(heard)) : listen(melody, heard);
    goes.push({ l, starts: startsOf(l) });
    await pause();
  }
  const votes = goes.map((a) =>
    goes.reduce(
      (sum, b) => (a === b ? sum : sum + agreement(a.starts, b.starts)),
      0
    )
  );
  return goes[votes.indexOf(Math.max(...votes))].l;
}
