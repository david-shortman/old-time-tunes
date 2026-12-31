import { madeUpTune, type MadeUpOptions } from './made-up-tunes';
import { inCommon, plainlySame, soundOf } from './same-tune';

const tune = (
  seed: number,
  more: Partial<MadeUpOptions> = {},
  /** semitones to move it by. A new `tonic` would make up a different tune. */
  up = 0
) => {
  const t = madeUpTune({
    seed,
    tonic: 2,
    mode: 'major',
    barSeconds: 1.2,
    ...more,
  });
  const moved = (notes: typeof t.melody) =>
    notes.map((n) => ({ ...n, pitchMidi: n.pitchMidi + up }));
  return soundOf(moved(t.melody), moved(t.heard));
};

describe('a tune heard before', () => {
  // another key, slower, with a guitar and wrong notes
  const again = tune(3, { barSeconds: 1.4, guitar: true, mistakes: 0.1 }, 5);
  const library = [1, 2, 3, 4, 5, 6].map((seed) => ({
    name: `tune ${seed}`,
    score: inCommon(again, tune(seed)),
  }));

  it('is known again, in another key and at another speed', () => {
    expect(plainlySame(library)?.name).toBe('tune 3');
  });

  it('is left unnamed when it is not one of them', () => {
    expect(plainlySame(library.filter((t) => t.name !== 'tune 3'))).toBeNull();
    expect(plainlySame([])).toBeNull();
  });

  it('does not count two recordings of one tune against each other', () => {
    expect(
      plainlySame([
        { name: 'Cotton-Eyed Joe', score: 4 },
        { name: 'Cotton-Eyed Joe', score: 3.9 },
        { name: 'Sandy Boys', score: 1.5 },
      ])?.name
    ).toBe('Cotton-Eyed Joe');
  });
});
