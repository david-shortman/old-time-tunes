import { findKey, listen } from './chord-chart';
import { madeUpTune } from './made-up-tunes';
import {
  addMark,
  findKeyFromMarks,
  layoutFromMarks,
  marksAsText,
  type Mark,
} from './marks';

const tune = madeUpTune({
  seed: 11,
  tonic: 7,
  mode: 'major',
  barSeconds: 1.3,
  timesThrough: 2,
});
const l = listen(tune.melody, tune.heard);
const guess = findKey(l).layout;
/** a person: 60 ms late on the whole, and not quite steady */
const person = (at: number, i: number) =>
  at + 0.06 + ((i * 37) % 11) * 0.006 - 0.03;
const ones: Mark[] = tune.bars.map((b, i) => ({
  kind: 'one',
  at: person(b, i),
}));
const parts: Mark[] = tune.parts.map((p, i) => ({
  kind: p.label as 'A' | 'B',
  at: person(p.start, i),
}));
const startsOf = (marks: Mark[], from = guess) =>
  layoutFromMarks(l, marks, from)?.sections.map((s) => [
    s.label,
    l.pulse[s.from],
  ]) as [string, number][];
const expectParts = (found: [string, number][]) => {
  expect(found.map(([label]) => label).join('')).toBe('AABBAABB');
  found.forEach(([, at], i) =>
    expect(Math.abs(at - tune.parts[i].start)).toBeLessThan(0.1)
  );
};

describe('layoutFromMarks', () => {
  it('puts parts where they were tapped, late and unsteady taps and all', () => {
    expectParts(startsOf(parts));
    expectParts(startsOf([...ones, ...parts]));
  });

  it('takes one tap for A A as two As', () => {
    expectParts(startsOf(parts.filter((_, i) => i % 2 === 0)));
  });

  it('carries on the usual way when the tapping stops early', () => {
    expectParts(startsOf(parts.slice(0, 4)));
    expectParts(startsOf([parts[0], parts[2]]));
  });

  it('gets the bar length from the ones, even with some missed, whatever we thought', () => {
    const wrong = { barLength: 6, firstBar: 3, sections: [] };
    const some = ones.filter((_, i) => i % 5 !== 3);
    expect(layoutFromMarks(l, some, wrong)?.barLength).toBe(8);
  });

  it('moves bar lines that were off, and keeps the parts', () => {
    const off = {
      ...guess,
      firstBar: guess.firstBar + 3,
      sections: guess.sections.map((s) => ({ ...s, from: s.from + 3 })),
    };
    expectParts(startsOf(ones, off));
  });

  it('waits for enough to go on', () => {
    expect(layoutFromMarks(l, [], guess)).toBeNull();
    expect(layoutFromMarks(l, ones.slice(0, 2), guess)).toBeNull();
    expect(findKeyFromMarks(l, parts, guess)?.keys[0].key.tonic).toBe(7);
  });

  it('copes with taps in odd places', () => {
    for (const marks of [
      [{ kind: 'A', at: 0 }],
      [{ kind: 'B', at: 9999 }],
      [
        { kind: 'A', at: 5 },
        { kind: 'B', at: 5.01 },
      ],
    ] as Mark[][])
      expect(() => findKeyFromMarks(l, marks, guess)).not.toThrow();
  });
});

it('replaces a mark when someone has another go at it', () => {
  const one: Mark[] = [{ kind: 'one', at: 10 }];
  expect(addMark(one, { kind: 'one', at: 10.2 })).toEqual([
    { kind: 'one', at: 10.2 },
  ]);
  expect(addMark(one, { kind: 'one', at: 11 })).toHaveLength(2);
  expect(addMark(one, { kind: 'A', at: 10 })).toHaveLength(2);
  expect(addMark([{ kind: 'A', at: 30 }], { kind: 'B', at: 31 })).toEqual([
    { kind: 'B', at: 31 },
  ]);
});

it('writes marks as text', () => {
  expect(
    marksAsText([
      { kind: 'A', at: 8 },
      { kind: 'one', at: 8 },
      { kind: 'one', at: 9.456 },
    ])
  ).toBe('one: 8.00 9.46\nA: 8.00');
});
