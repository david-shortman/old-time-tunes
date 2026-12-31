import { LOOKS_BACK, chordsUnder, startsAt } from './tune-sense';

/** Boil Them Cabbage Down, near enough: two running notes to a letter, counted up from home. */
const TUNE = '4444555544442222444455554422000' + '0';
const melody = [...TUNE].flatMap((c) =>
  [0, 1].map(() =>
    Array.from({ length: 12 }, (_, p) => (p === Number(c) ? 1 : 0))
  )
);
const none = Array.from({ length: 16 }, () => new Array<number>(12).fill(0));

describe('what the networks learned', () => {
  it('puts the usual chords under a tune everyone knows', () => {
    const rows = chordsUnder(melody, none);
    const best = rows.map((row) => row.indexOf(Math.max(...row)));
    // home, the four chord, home
    expect([best[0], best[2], best[4]]).toEqual([0, 5, 0]);
    // one note held for a bar suits the five chord or the two minor
    expect(rows[6][7] + rows[6][12 + 2]).toBeGreaterThan(0.6);
    expect(best[15]).toBe(0);
  });

  it('gives chances that add up, even for silence', () => {
    const quiet = Array.from({ length: 64 }, () =>
      new Array<number>(12).fill(0)
    );
    for (const row of [
      ...chordsUnder(quiet, none),
      ...chordsUnder(melody, none),
    ])
      expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });

  it('knows where a tune that goes round begins', () => {
    const round = [...melody, ...melody, ...melody];
    const places = [-12, -8, -4, 0, 4, 8, 12].map((m) => 64 + m);
    expect(places[0]).toBeGreaterThan(LOOKS_BACK);
    const likely = startsAt(round, places);
    expect(places[likely.indexOf(Math.max(...likely))]).toBe(64);
  });
});
