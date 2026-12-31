import { findChords, findKey, listen } from './chord-chart';
import { nextPart } from './bars';
import { lookAhead, pulseAt } from './look-ahead';
import { madeUpTune } from './made-up-tunes';

describe('nextPart', () => {
  it.each([
    ['A', 'A'],
    ['AA', null],
    ['AAB', 'B'],
    ['AABB', 'A'],
    ['AABBA', 'A'],
    ['AABBAA', 'B'],
    ['ABA', 'B'],
    ['AAABBBAA', 'A'],
    // joined on the second A
    ['ABBA', 'A'],
  ])('after %s expects %s', (played, next) => {
    expect(nextPart(played.split(''))).toBe(next);
  });
});

it('carries the pulse on past the last note', () => {
  expect(pulseAt([0, 1, 2, 3], 1.5)).toBeCloseTo(1.5);
  expect(pulseAt([0, 1, 2, 3], 5)).toBeCloseTo(5);
});

describe('following a tune as it is played', () => {
  const home = { root: 2, minor: false };
  const tune = madeUpTune({
    seed: 42,
    tonic: 2,
    mode: 'major',
    barSeconds: 1.3,
    guitar: true,
  });
  /** what it would say at this moment, having heard everything up to a second ago */
  const at = (seconds: number) => {
    const soFar = <T extends { startTimeSeconds: number }>(ns: T[]) =>
      ns.filter((n) => n.startTimeSeconds < seconds - 1);
    const l = listen(soFar(tune.melody), soFar(tune.heard));
    const { layout } = findKey(l, { live: true });
    const chart = findChords(l, layout, { tonic: 2, mode: 'major' }, [], true);
    return lookAhead(l, layout, chart, home, seconds);
  };

  it('knows the chord ahead of time once a part comes round again', () => {
    let right = 0;
    const second = tune.chords.slice(68); // the second time through, past the first two bars
    for (const c of second) {
      const said = at((c.start + c.end) / 2);
      const { root, minor } = said.chord ?? { root: -1, minor: false };
      if (said.known && `${root}${minor ? 'm' : ''}` === c.chord) right++;
    }
    expect(right / second.length).toBeGreaterThan(0.85);
  });

  it('counts four beats to a bar, the way a player does', () => {
    const start = tune.parts[4].start; // two of our bars make one of theirs
    const beats = [0, 1, 2, 3].map(
      (b) => at(start + 2.6 + (b + 0.5) * 0.65).beat
    );
    expect(beats).toEqual([0, 1, 2, 3]);
  });

  it('does not claim to know a part it is hearing for the first time', () => {
    expect(at(tune.parts[0].start + 8).known).toBe(false);
    expect(at(tune.parts[2].start + 8).known).toBe(false);
  });
});
