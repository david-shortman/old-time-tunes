import type { OTTNote } from '@ot-tunes/notes';
import {
  addAfter,
  describeNote,
  movePitch,
  removeNote,
  splitPhrases,
  startAt,
} from './lesson';
import { stringsFor, violinFingering } from './fingering';

const tune = (starts: number[], pitch = 69): OTTNote[] =>
  starts.map((startTimeSeconds) => ({
    pitchMidi: pitch,
    noteName: 'A4',
    startTimeSeconds,
    durationSeconds: 0.2,
    amplitude: 1,
    pitchBends: [0.1],
  }));
const even = (n: number, gap = 0.25) =>
  tune(Array.from({ length: n }, (_, i) => i * gap));

describe('splitPhrases', () => {
  it('covers every note once, in order', () => {
    for (const n of [1, 2, 3, 9, 17, 40]) {
      const p = splitPhrases(even(n), { bpm: 120, offset: 0 });
      expect(p[0][0]).toBe(0);
      expect(p[p.length - 1][1]).toBe(n - 1);
      p.slice(1).forEach(([a], i) => expect(a).toBe(p[i][1] + 1));
    }
    expect(splitPhrases([])).toEqual([]);
  });

  it('breaks every two bars', () => {
    // quarter notes at 120: eight beats, four seconds, to a phrase
    const p = splitPhrases(even(16, 0.5), { bpm: 120, offset: 0 });
    expect(p).toEqual([
      [0, 7],
      [8, 15],
    ]);
  });

  it('breaks where the player breathes', () => {
    const p = splitPhrases(tune([0, 0.25, 0.5, 0.75, 2, 2.25, 2.5, 2.75]));
    expect(p).toEqual([
      [0, 3],
      [4, 7],
    ]);
  });

  it('never leaves a stray note or two, or a phrase too long to hold', () => {
    const p = splitPhrases(even(33, 0.1), { bpm: 60, offset: 0 });
    p.forEach(([a, b]) => {
      expect(b - a + 1).toBeGreaterThanOrEqual(3);
      expect(b - a + 1).toBeLessThanOrEqual(14);
    });
  });
});

describe('describeNote', () => {
  it('talks like a teacher', () => {
    expect(describeNote(62)).toMatchObject({
      letter: 'D',
      finger: 'Open D string',
      hint: '',
    });
    expect(describeNote(71)).toMatchObject({
      letter: 'B',
      finger: '1st finger on the A string',
      hint: '',
    });
    expect(describeNote(66, 'D major')).toEqual({
      letter: 'F♯',
      spoken: 'F sharp',
      finger: '2nd finger on the D string',
      hint: 'high: touching your 3rd finger',
    });
    expect(describeNote(72).hint).toBe('low: touching your 1st finger');
  });

  it('spells a note the way the key does', () => {
    expect(describeNote(70, 'F major').letter).toBe('B♭');
    expect(describeNote(66, 'A modal').letter).toBe('F♯');
    expect(describeNote(67, 'A modal').letter).toBe('G');
  });

  it('says so when a fiddle can’t play it there', () => {
    expect(describeNote(50).finger).toBe('Lower than this fiddle goes');
    expect(describeNote(90).finger).toBe('Higher than first position');
  });
});

describe('other tunings', () => {
  const finger = (midi: number, tuning?: string) =>
    describeNote(midi, 'A major', stringsFor(tuning)).finger;

  it('puts the finger where that fiddle needs it', () => {
    // the G below the A string: 3rd finger on D in standard, 2nd on the low E in cross A
    expect(finger(67)).toBe('3rd finger on the D string');
    expect(finger(67, 'AEAE (cross A)')).toBe('2nd finger on the low E string');
    expect(finger(64, 'AEAE (cross A)')).toBe('Open low E string');
    expect(finger(76, 'GDAD (sawmill)')).toBe(
      '1st finger on the high D string'
    );
    expect(finger(73, 'AEAC# (calico)')).toBe('Open C♯ string');
    expect(finger(50, 'DDAD (dead man)')).toBe('Open low D string');
  });

  it('can play every scale note from the lowest string up, in every tuning', () => {
    for (const t of ['GDAE', 'AEAE', 'ADAE', 'GDAD', 'AEAC#', 'DDAD']) {
      const strings = stringsFor(t);
      if (!strings) throw new Error(t);
      strings.forEach((s, place) =>
        expect(violinFingering(s.pitch, strings)).toMatchObject({
          place,
          finger: 0,
        })
      );
    }
  });

  it('gives no finger when it does not know', () => {
    expect(stringsFor('FCGD')).toBeNull();
    expect(describeNote(69, 'A major', null)).toMatchObject({
      letter: 'A',
      finger: '',
    });
  });
});

describe('fixing notes', () => {
  const notes = even(4);
  it('moves, removes and trims without touching the original', () => {
    expect(movePitch(notes, 1, 2)[1]).toMatchObject({
      pitchMidi: 71,
      noteName: 'B4',
      pitchBends: [],
    });
    expect(removeNote(notes, 0)).toHaveLength(3);
    expect(startAt(notes, 2)[0].startTimeSeconds).toBe(0.5);
    expect(notes).toEqual(even(4));
  });
  it('fits a missed note in between', () => {
    const more = addAfter(notes, 1);
    expect(more.map((n) => n.startTimeSeconds)).toEqual([
      0, 0.25, 0.375, 0.5, 0.75,
    ]);
    expect(addAfter(notes, 3)[4].startTimeSeconds).toBeGreaterThan(0.75);
  });
});
