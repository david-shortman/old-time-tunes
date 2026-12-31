import { findChords, findKey, listen, type Chart } from './chord-chart';
import { madeUpTune } from './made-up-tunes';
import { songSoFar, steady } from './song-so-far';

const key = { tonic: 2, mode: 'major' as const };
const tune = madeUpTune({ seed: 42, ...key, barSeconds: 1.3, guitar: true });
const at = (seconds: number) => {
  const soFar = <T extends { startTimeSeconds: number }>(ns: T[]) =>
    ns.filter((n) => n.startTimeSeconds < seconds);
  const l = listen(soFar(tune.melody), soFar(tune.heard));
  const { layout } = findKey(l, { live: true });
  return songSoFar(layout, findChords(l, layout, key, [], true), null);
};
const heard = (bars: unknown[]) => bars.filter(Boolean).length;
const into = (part: number, bars: number) =>
  tune.parts[part].start + bars * 1.3;

describe('songSoFar', () => {
  it('fills the first part in bar by bar, with the rest left empty', () => {
    const [early, later] = [at(into(0, 3)), at(into(0, 6))];
    expect(early.parts).toHaveLength(1);
    expect(early.parts[0].label).toBe('A');
    expect(early.parts[0].bars).toHaveLength(4);
    expect(heard(early.parts[0].bars)).toBeLessThan(3);
    expect(heard(later.parts[0].bars)).toBeGreaterThan(
      heard(early.parts[0].bars)
    );
  });

  it('keeps A on the page while B fills in below it', () => {
    const { parts, order } = at(into(2, 4));
    expect(order.join('')).toBe('AAB');
    expect(parts.map((p) => [p.label, p.settled])).toEqual([
      ['A', true],
      ['B', false],
    ]);
    expect(heard(parts[0].bars)).toBe(4);
    expect(heard(parts[1].bars)).toBeGreaterThan(0);
    expect(heard(parts[1].bars)).toBeLessThan(4);
  });

  it('has the whole song by the end', () => {
    const { parts, order } = at(Infinity);
    expect(order.join('')).toBe('AABBAABB');
    expect(parts.every((p) => p.settled && heard(p.bars) === 4)).toBe(true);
  });
});

describe('steady', () => {
  const chart = (root: number, start = 0): Chart => ({
    halves: 2,
    perBar: 4,
    parts: [
      {
        label: 'A',
        cells: [
          {
            chord: { root, minor: false },
            other: { root: 0, minor: false },
            sure: true,
          },
        ],
      },
    ],
    played: [{ part: 0, times: [start, start + 1] }],
  });
  const root = (c: Chart) => c.parts[0].cells[0].chord.root;

  it('waits for a new chord to come up twice', () => {
    const once = steady(chart(2), chart(7));
    expect(root(once)).toBe(2);
    expect(root(steady(once, chart(7)))).toBe(7);
  });
  it('forgets a passing doubt', () => {
    const calm = steady(steady(chart(2), chart(7)), chart(2));
    expect(root(steady(calm, chart(7)))).toBe(2);
  });
  it('starts afresh when the bars themselves have moved', () => {
    expect(root(steady(chart(2), chart(7, 5)))).toBe(7);
  });
});
