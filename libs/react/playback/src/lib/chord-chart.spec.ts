import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { OTTNote } from '@ot-tunes/notes';
import {
  capoFor,
  chordName,
  chordsIn,
  findChords,
  findKey,
  listen,
  placeAt,
  sameChord,
  type Chart,
} from './chord-chart';
import {
  madeUpTune,
  type MadeUpOptions,
  type MadeUpTune,
} from './made-up-tunes';
import {
  MODES,
  keyName,
  missingTelltale,
  nameIn,
  readKey,
  sameKey,
  type ModalKey,
} from './modal-keys';

const TONICS = {
  major: [2, 7, 9, 0],
  mixolydian: [9, 2, 7, 4],
  dorian: [9, 4, 2, 7],
  minor: [9, 4, 2, 11],
};
/** Not the tunes the numbers in the finder were settled on. */
const SEED = 900_000;

type Case = { key: ModalKey; tune: MadeUpTune };
const cases = (options: Partial<MadeUpOptions> = {}, each = 6): Case[] =>
  MODES.flatMap((mode, m) =>
    Array.from({ length: each }, (_, i) => {
      const tonic = TONICS[mode][i % 4];
      const seed = SEED + m * 100 + i;
      return {
        key: { tonic, mode },
        tune: madeUpTune({ seed, tonic, mode, ...options }),
      };
    })
  );
const right = (of: Case[], ok: (c: Case) => boolean) =>
  of.filter(ok).length / of.length;
const hear = (t: MadeUpTune) => listen(t.melody, t.heard);

const chordAt = (chart: Chart, t: number) => {
  const at = placeAt(chart, t);
  return at && chart.parts[chart.played[at.turn].part].cells[at.cell].chord;
};
/** how much of the time the chart has the chord the tune was made from */
const chordsRight = ({ key, tune }: Case) => {
  const l = hear(tune);
  const chart = findChords(l, findKey(l).layout, key);
  const good = tune.chords.filter(({ start, end, chord }) => {
    const c = chordAt(chart, (start + end) / 2);
    return c && `${c.root}${c.minor ? 'm' : ''}` === chord;
  });
  return good.length / tune.chords.length;
};
const average = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('finding the key', () => {
  it.each([
    ['at an easy pace', {}],
    [
      'at jam speed, with drones and slips',
      { barSeconds: 1.15, drone: true, pickup: true, mistakes: 0.12 },
    ],
    ['with a guitar', { guitar: true }],
    ['once through', { timesThrough: 1 }],
  ])('gets the tonic and the mode %s', (_, options) => {
    const all = cases(options);
    expect(
      right(all, ({ key, tune }) =>
        sameKey(findKey(hear(tune)).keys[0].key, key)
      )
    ).toBeGreaterThanOrEqual(0.85);
  });

  it('still has the tonic when the sixth and seventh are left out, and says what is missing', () => {
    const all = cases({ gapped: true });
    expect(
      right(
        all,
        ({ key, tune }) => findKey(hear(tune)).keys[0].key.tonic === key.tonic
      )
    ).toBeGreaterThanOrEqual(0.9);
    const { tune, key } = all.find((c) => c.key.mode === 'mixolydian') as Case;
    expect(missingTelltale(tune.melody, key, { ...key, mode: 'major' })).toBe(
      'seventh'
    );
  });

  it('gives chances that add up to one', () => {
    const { keys } = findKey(hear(cases()[0].tune));
    expect(keys).toHaveLength(48);
    expect(keys.reduce((s, k) => s + k.chance, 0)).toBeCloseTo(1);
  });
});

describe('finding the bars and parts', () => {
  it.each([
    ['a reel', {}],
    ['a pickup', { pickup: true }],
    ['a waltz', { beatsPerBar: 3 as const }],
    ['two extra beats in every part', { crooked: true }],
  ])('finds A A B B in %s', (_, options) => {
    const ok = ({ tune }: Case) => {
      const l = hear(tune);
      const { sections } = findKey(l).layout;
      return tune.parts.every(({ label, start }) =>
        sections.some(
          (s) => s.label === label && Math.abs(l.pulse[s.from] - start) < 0.15
        )
      );
    };
    expect(right(cases(options), ok)).toBeGreaterThanOrEqual(0.85);
  });

  it('knows an extra beat in every phrase from an ordinary tune', () => {
    // two bars of four and one beat over, as in a tune from a jam: cut a beat's worth out of a made-up one
    const { tune } = cases({
      guitar: true,
      timesThrough: 3,
      barSeconds: 1.2,
    })[0];
    const beat = 0.6;
    const phrase = 8 * 1.2;
    const start = tune.bars[0];
    const squeeze = (ns: typeof tune.melody) =>
      ns.flatMap((n) => {
        const into = (n.startTimeSeconds - start) / phrase;
        const which = Math.floor(into + 1e-3);
        if (which < 0 || into - which > 1 - (7 * beat) / phrase) return [];
        return [
          { ...n, startTimeSeconds: n.startTimeSeconds - which * 7 * beat },
        ];
      });
    const l = listen(squeeze(tune.melody), squeeze(tune.heard));
    expect(l.phrase).toBe(36);
    expect(findKey(l).layout.phrase).toBe(36);
    for (const c of cases({ guitar: true }, 2))
      expect(hear(c.tune).phrase).toBeNull();
  });

  it('finds where parts really begin when the recording starts partway through one', () => {
    const joined = cases({ guitar: true, timesThrough: 3 }, 3).map(
      ({ tune }) => {
        const from = tune.bars[4] - 0.05;
        const after = <T extends { startTimeSeconds: number }>(ns: T[]) =>
          ns.filter((n) => n.startTimeSeconds >= from);
        const l = listen(after(tune.melody), after(tune.heard));
        return findKey(l)
          .layout.sections.filter((s) => /^[A-H]$/.test(s.label))
          .every(({ from: i }) =>
            tune.parts.some((p) => Math.abs(p.start - l.pulse[i]) < 0.35)
          );
      }
    );
    expect(joined.filter(Boolean).length / joined.length).toBeGreaterThan(0.7);
  });

  it('keeps bars where a person put them', () => {
    const l = hear(cases()[0].tune);
    const { layout } = findKey(l, { barLength: 16, firstBar: 3 });
    expect(layout).toMatchObject({ barLength: 16, firstBar: 3 });
  });
});

describe('finding the chords', () => {
  it('nearly always gets them when a guitar is playing them', () => {
    expect(average(cases({ guitar: true }).map(chordsRight))).toBeGreaterThan(
      0.9
    );
  });

  it('does better than staying on the home chord when there is only a fiddle', () => {
    const all = cases();
    const home = average(
      all.map(
        ({ key, tune }) =>
          tune.chords.filter((c) => parseInt(c.chord, 10) === key.tonic)
            .length / tune.chords.length
      )
    );
    expect(average(all.map(chordsRight))).toBeGreaterThan(home + 0.05);
  });

  it('does not flicker: most bars have one chord, and only chords a guitar would use', () => {
    for (const { key, tune } of cases({ mistakes: 0.2 }, 3)) {
      const l = hear(tune);
      const { parts, halves } = findChords(l, findKey(l).layout, key);
      const cells = parts.flatMap((p) => p.cells);
      const split = cells.filter(
        (c, i) => i % halves && !sameChord(c.chord, cells[i - 1].chord)
      );
      expect(split.length / (cells.length / halves)).toBeLessThan(0.35);
      expect(
        cells.every((c) => chordsIn(key).some((k) => sameChord(k, c.chord)))
      ).toBe(true);
    }
  });

  it('puts a chord someone chose everywhere that bar comes round, and keeps it in another key', () => {
    const { key, tune } = cases({ guitar: true })[0];
    const l = hear(tune);
    const { layout } = findKey(l);
    const [first, again] = tune.parts.filter((p) => p.label === 'A');
    const chord = { root: 1, minor: true };
    const changed = [{ at: first.start + 0.3, chord }];
    for (const k of [key, { tonic: 5, mode: 'dorian' as const }]) {
      const chart = findChords(l, layout, k, changed);
      expect(chordAt(chart, first.start + 0.3)).toEqual(chord);
      expect(chordAt(chart, again.start + 0.3)).toEqual(chord);
    }
  });

  it('knows nothing is playing before the start and after the end', () => {
    const { key, tune } = cases()[0];
    const l = hear(tune);
    const chart = findChords(l, findKey(l).layout, key);
    expect(placeAt(chart, 0)).toBeNull();
    expect(placeAt(chart, 10_000)).toBeNull();
  });

  it.each([0, 1, 3, 9])('copes with only %i notes', (n) => {
    const tune = cases()[0].tune.melody.slice(0, n);
    const l = listen(tune, tune);
    const { layout, keys } = findKey(l);
    expect(() => findChords(l, layout, keys[0].key)).not.toThrow();
  });
});

describe('names', () => {
  const key = (text: string) => readKey(text) as ModalKey;
  it('spells chords the way the key is written', () => {
    expect(nameIn(key('A mixolydian'), 7)).toBe('G');
    expect(nameIn(key('F major'), 10)).toBe('B♭');
    expect(nameIn(key('E major'), 8)).toBe('G♯');
    expect(nameIn(key('G dorian'), 10)).toBe('B♭');
    expect(chordName(key('E minor'), { root: 11, minor: true })).toBe('Bm');
  });
  it('reads keys as the library writes them', () => {
    expect(keyName(key('A# major'))).toBe('B♭ major');
    expect(readKey('A modal')).toBeNull();
    expect(readKey('unknown')).toBeNull();
  });
  it('finds the lowest easy capo', () => {
    expect(capoFor(key('A major'))).toMatchObject({
      fret: 2,
      shapes: { tonic: 7 },
    });
    expect(capoFor(key('D major')).fret).toBe(0);
    expect(capoFor(key('B minor'))).toMatchObject({
      fret: 2,
      shapes: { tonic: 9 },
    });
  });
});

/** Real tunes, written down by other people, so this doesn't only test us against ourselves. */
describe('six real tunes', () => {
  const TUNES = join(__dirname, '../../../../../apps/ott-bp-api/eval/tunes');
  const SHARPS: Record<string, string> = {
    D: 'FC',
    Amix: 'FC',
    A: 'FCG',
    G: 'F',
  };
  const PITCH: Record<string, number> = {
    C: 60,
    D: 62,
    E: 64,
    F: 65,
    G: 67,
    A: 69,
    B: 71,
  };

  /** Just enough ABC for these: notes, lengths, dotted pairs and repeated parts. */
  const read = (file: string, eighth: number): OTTNote[] => {
    const lines = readFileSync(join(TUNES, `${file}.abc`), 'utf8').split('\n');
    const sharps =
      SHARPS[(lines.find((l) => l.startsWith('K:')) ?? '').slice(2).trim()];
    const body = lines.filter((l) => !/^([A-Z]:|%)/.test(l)).join(' ');
    const times = body.includes('|:') ? 2 : 1;
    const notes: OTTNote[] = [];
    let t = 0.4;
    let owed = 1;
    const parts = body.split(/\|:|:\||\|\|/).filter((p) => /[A-Ga-g]/.test(p));
    for (const part of [...parts, ...parts])
      for (let i = 0; i < times; i++)
        for (const m of part.matchAll(
          /([A-Ga-g])([,']*)(\d*)(\/?)(\d*)(>?)/g
        )) {
          let length = Number(m[3] || 1) * owed;
          owed = 1;
          if (m[4]) length /= Number(m[5] || 2);
          if (m[6]) [length, owed] = [length * 1.5, 0.5];
          const letter = m[1].toUpperCase();
          const pitchMidi =
            PITCH[letter] +
            (m[1] === letter ? 0 : 12) +
            (sharps.includes(letter) ? 1 : 0) +
            (m[2].includes("'") ? 12 : 0) -
            (m[2].includes(',') ? 12 : 0);
          notes.push({
            pitchMidi,
            noteName: '',
            startTimeSeconds: t,
            durationSeconds: length * eighth * 0.93,
            amplitude: 0.7,
            pitchBends: [],
          });
          t += length * eighth;
        }
    return notes;
  };
  const chart = (file: string, eighth = 0.3) => {
    const notes = read(file, eighth);
    const l = listen(notes, notes);
    const { keys, layout } = findKey(l);
    const { key } = keys[0];
    return {
      key: keyName(key),
      parts: findChords(l, layout, key).parts.map((p) =>
        p.cells
          .filter((_, i) => i % 2 === 0)
          .map((c) => chordName(key, c.chord))
          .join(' ')
      ),
    };
  };

  it.each([
    ['angeline-the-baker', 'D major'],
    ['boil-the-cabbage-down', 'D major'],
    ['cripple-creek', 'A major'],
    ['old-joe-clark', 'A mixolydian'],
    ['shady-grove', 'A dorian'],
    ['soldier-s-joy', 'D major'],
  ])('%s is in %s, slow or fast', (file, key) => {
    expect(chart(file).key).toBe(key);
    expect(chart(file, 0.14).key).toBe(key);
  });

  it('backs Boil Them Cabbage the way everyone does, but for the quick A at the end', () => {
    const { parts } = chart('boil-the-cabbage-down');
    expect(parts).toHaveLength(2);
    expect(parts[1]).toBe('D G D A D G D D');
  });
});
