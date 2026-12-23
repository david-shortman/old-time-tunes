import type { OTTNote } from '@ot-tunes/notes';
import { dropRinging, pickMelody, trimTalking } from './melody';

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

describe('trimTalking', () => {
  const tune = TUNE.map((p, i) => note(p, 3 + i * 0.3));
  const talk = (at: number) => [57, 58, 56, 54, 53].map((p, i) => note(p, at + i * 0.12, 0.1, 0.45));

  it('drops what was said before and after', () => {
    expect(trimTalking([...talk(0.2), ...talk(1.2), ...tune, ...talk(6.5)])).toEqual(tune);
  });
  it('keeps quick playing before a pause', () => {
    const pickup = [69, 71, 73].map((p, i) => note(p, 1 + i * 0.14, 0.13));
    expect(trimTalking([...pickup, ...tune])).toHaveLength(11);
    expect(trimTalking([])).toEqual([]);
  });
});

it('drops a note that is only the last one still ringing', () => {
  const samples = new Float32Array(4000).fill(0.5, 0, 2000).fill(0.01, 2000);
  expect(dropRinging([note(62, 0), note(64, 1), note(64, 3)], samples, 1000)).toHaveLength(2);
});
