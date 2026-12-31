import { CONTOURS_BINS_PER_SEMITONE as BINS } from './constants';
import { offPitch, otherWay, retune } from './off-pitch';

/** peaks a given part of a semitone from true, on a few notes of a scale */
const contours = (off: number) =>
  [30, 32, 34, 37, 39].map((note) =>
    Array.from({ length: 264 }, (_, i) =>
      Math.exp(-(((i - (note + off) * BINS - 1) / 1.2) ** 2))
    )
  );

describe('off concert pitch', () => {
  it.each([-0.4, -0.2, 0, 0.1, 0.45])('hears %s of a semitone', (off) => {
    expect(offPitch(contours(off))).toBeCloseTo(off, 1);
  });

  it('goes by the open strings when it could be either key', () => {
    const notes = (pitches: number[]) =>
      pitches.map((pitchMidi, i) => ({
        pitchMidi,
        startTimeSeconds: i,
        durationSeconds: 1,
        amplitude: 0.5,
        noteName: '',
        pitchBends: [],
      }));
    const d = [62, 64, 66, 67, 69, 71, 73, 74];
    const pitches = (n: { pitchMidi: number }[]) => n.map((x) => x.pitchMidi);
    expect(pitches(otherWay(notes(d), 0.45))).toEqual(d);
    expect(pitches(otherWay(notes(d.map((m) => m + 1)), -0.45))).toEqual(d);
    expect(pitches(otherWay(notes(d.map((m) => m + 1)), 0.1))).not.toEqual(d);
  });

  it('says nothing about silence', () => {
    expect(offPitch([new Array(264).fill(0)])).toBe(0);
    expect(offPitch([])).toBe(0);
  });

  it('brings a sharp note down to where it belongs', () => {
    const rate = 22050;
    const sharp = 440 * 2 ** (0.45 / 12);
    const wave = Float32Array.from({ length: rate }, (_, i) =>
      Math.sin((2 * Math.PI * sharp * i) / rate)
    );
    const fixed = retune(wave, 2 ** (0.45 / 12));
    let ups = 0;
    for (let i = 1; i < rate; i++) if (fixed[i - 1] < 0 && fixed[i] >= 0) ups++;
    expect(Math.abs(ups - 440)).toBeLessThan(2);
  });
});
