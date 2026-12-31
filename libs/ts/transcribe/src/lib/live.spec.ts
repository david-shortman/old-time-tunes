import type { OTTNote } from '@ot-tunes/notes';
import { LiveEar, Resampler, mergeNotes } from './live';

const note = (start: number, length: number, pitchMidi = 69): OTTNote => ({
  noteName: '',
  startTimeSeconds: start,
  durationSeconds: length,
  amplitude: 0.7,
  pitchBends: [],
  pitchMidi,
});

describe('mergeNotes', () => {
  it('replaces what it thought with what it hears now, and leaves older notes alone', () => {
    const out = mergeNotes(
      [note(0, 0.5), note(1, 0.2, 60), note(2, 0.2, 61)],
      [note(0.9, 0.1, 50), note(2, 0.4, 62)],
      1.5
    );
    expect(out.map((n) => n.pitchMidi)).toEqual([69, 60, 62]);
  });
  it('lets a held note grow instead of counting it twice', () => {
    const out = mergeNotes([note(1, 0.5)], [note(1.1, 1.4)], 1.4);
    expect(out).toHaveLength(1);
    expect(out[0].durationSeconds).toBeCloseTo(1.5);
  });
});

describe('Resampler', () => {
  it('gives the same sound whatever size the pieces come in', () => {
    const input = Float32Array.from({ length: 48000 }, (_, i) =>
      Math.sin((2 * Math.PI * 440 * i) / 48000)
    );
    const whole = new Resampler(48000).push(input);
    const r = new Resampler(48000);
    const parts: number[] = [];
    for (let i = 0; i < input.length; i += 128)
      parts.push(...r.push(input.subarray(i, i + 128)));
    expect(Math.abs(parts.length - 22050)).toBeLessThan(3);
    for (let i = 0; i < parts.length; i += 97)
      expect(parts[i]).toBeCloseTo(whole[i], 4);
    // still an A
    let ups = 0;
    for (let i = 1; i < parts.length; i++)
      if (parts[i - 1] < 0 && parts[i] >= 0) ups++;
    expect(Math.abs(ups - 440)).toBeLessThan(3);
  });
});

describe('LiveEar', () => {
  it('goes back for what it missed when it falls behind', async () => {
    const lengths: number[] = [];
    const model = {
      run: async (samples: Float32Array) => {
        lengths.push(samples.length / 22050);
        const silence = (bins: number) =>
          Array.from({ length: Math.floor(samples.length / 256) }, () =>
            new Array<number>(bins).fill(0)
          );
        return { note: silence(88), onset: silence(88), contour: silence(264) };
      },
    };
    const ear = new LiveEar(model);
    ear.push(new Float32Array(22050 * 10));
    await ear.listen();
    ear.push(new Float32Array(22050));
    await ear.listen();
    ear.push(new Float32Array(22050 * 12));
    await ear.listen();
    expect(lengths[1]).toBeCloseTo(4);
    expect(lengths[2]).toBeGreaterThanOrEqual(13);
  });
});
