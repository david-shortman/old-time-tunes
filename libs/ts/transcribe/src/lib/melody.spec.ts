import type { OTTNote } from '@ot-tunes/notes';
import { dropRinging, holdsPitch, pickMelody, trimTalking } from './melody';

const note = (pitchMidi: number, startTimeSeconds: number, durationSeconds = 0.3, amplitude = 0.8): OTTNote => ({
  pitchMidi,
  noteName: '',
  startTimeSeconds,
  durationSeconds,
  amplitude,
  pitchBends: [],
});
const pitches = (ns: OTTNote[]) => ns.map((n) => n.pitchMidi);
const TUNE = [66, 67, 69, 71, 69, 67, 66, 64];
const STANDARD = [55, 62, 69, 76];

describe('pickMelody', () => {
  it('follows the tune over a drone below it, or above it', () => {
    for (const drone of [62, 76]) {
      const both = TUNE.flatMap((p, i) => [note(p, i * 0.3), note(drone, i * 0.3 + 0.01, 0.3, 0.75)]);
      expect(pitches(pickMelody(both))).toEqual(TUNE);
      expect(pitches(pickMelody(both, { openStrings: STANDARD }))).toEqual(TUNE);
    }
  });

  it('believes the fingered note when the drone is louder', () => {
    const both = [note(66, 0, 0.3, 0.5), note(62, 0, 0.3, 0.9)];
    expect(pitches(pickMelody(both, { openStrings: STANDARD }))).toEqual([66]);
  });

  it('keeps open strings that are the tune', () => {
    const open = [62, 69, 76, 69].map((p, i) => note(p, i * 0.3));
    expect(pitches(pickMelody(open, { openStrings: STANDARD }))).toEqual([62, 69, 76, 69]);
  });

  it('ends a note when the next one starts, and drops faint overtones', () => {
    const out = pickMelody([note(62, 0, 1), note(74, 0.2, 0.3, 0.2), note(64, 0.5)]);
    expect(pitches(out)).toEqual([62, 64]);
    expect(out[0].durationSeconds).toBeCloseTo(0.5);
    expect(pickMelody([])).toEqual([]);
  });
});

/** Sound that follows a pitch over time, given as MIDI numbers. */
const RATE = 11025;
const sounding = (seconds: number, pitchAt: (t: number) => number | null) => {
  const x = new Float32Array(seconds * RATE);
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const p = pitchAt(i / RATE);
    if (p === null) continue;
    phase += (440 * 2 ** ((p - 69) / 12)) / RATE;
    x[i] = 0.5 * Math.sin(2 * Math.PI * phase);
  }
  return x;
};
/** up and down a fifth, three times a second, as a voice does */
const sliding = (t: number) => 54 + 3.5 * Math.sin(2 * Math.PI * 3 * t);

it('knows a held note from a sliding voice', () => {
  const steps = sounding(2, (t) => [57, 54, 50, 54][Math.floor(t * 4) % 4]);
  expect(holdsPitch(steps, RATE, 0, 2)).toBeGreaterThan(0.8);
  expect(holdsPitch(sounding(2, sliding), RATE, 0, 2)).toBeLessThan(0.3);
  expect(holdsPitch(new Float32Array(RATE), RATE, 0, 1)).toBe(0);
});

describe('trimTalking', () => {
  const tune = TUNE.map((p, i) => note(p, 3 + i * 0.3));
  // what the model makes of talking, or of a quiet sung phrase: short, faint notes
  const faint = (at: number) => [57, 58, 56, 54, 53].map((p, i) => note(p, at + i * 0.12, 0.1, 0.45));
  const with_ = (before: (t: number) => number | null) => sounding(8, (t) => (t < 2.5 || t > 6.3 ? before(t) : 69));
  const trim = (notes: OTTNote[], x: Float32Array) => trimTalking(notes, x, RATE);

  it('drops what was said before and after', () => {
    expect(trim([...faint(0.2), ...faint(1.2), ...tune, ...faint(6.5)], with_(sliding))).toEqual(tune);
  });
  it('keeps a faint phrase that holds its notes: someone singing the start', () => {
    expect(trim([...faint(1.2), ...tune], with_((t) => (t < 1.5 ? 57 : 54)))).toHaveLength(13);
  });
  it('keeps music that comes back after something that passes for talking', () => {
    // a noisy stretch in the middle of a jam, then the tune goes on
    const later = tune.slice(0, 5).map((n) => ({ ...n, startTimeSeconds: n.startTimeSeconds + 4.5 }));
    const sound = sounding(10, (t) => (t > 5.6 && t < 7.4 ? sliding(t) : 69));
    expect(trim([...tune, ...faint(6.1), ...later], sound)).toHaveLength(18);
  });
  it('keeps quick playing before a pause', () => {
    const pickup = [69, 71, 73].map((p, i) => note(p, 1 + i * 0.14, 0.13));
    expect(trim([...pickup, ...tune], with_(sliding))).toHaveLength(11);
    expect(trim([], new Float32Array(10))).toEqual([]);
  });
});

it('drops a note that is only the last one still ringing', () => {
  const samples = new Float32Array(4000).fill(0.5, 0, 2000).fill(0.01, 2000);
  expect(dropRinging([note(62, 0), note(64, 1), note(64, 3)], samples, 1000)).toHaveLength(2);
});
