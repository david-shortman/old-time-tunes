import {
  groupTunes,
  keyLetter,
  keyTabs,
  lastTime,
  sameTune,
  suggestNames,
} from './tunes';
import type { TuneSummary } from './types';

let n = 0;
const rec = (over: Partial<TuneSummary>): TuneSummary => ({
  id: `r${++n}`,
  title: '',
  aka: [],
  instrument: 'fiddle',
  key: '',
  tags: [],
  durationSeconds: 1,
  noteCount: 0,
  audio: { fileName: '', mimeType: '', bytes: 0 },
  createdAt: `2026-01-01T00:00:${String(n).padStart(2, '0')}Z`,
  updatedAt: `2026-01-01T00:00:${String(n).padStart(2, '0')}Z`,
  ...over,
});

describe('tunes', () => {
  it('sees through apostrophes and capitals', () => {
    expect(sameTune('Soldier’s Joy', "soldier's joy")).toBe(true);
    expect(sameTune('Sally Ann', 'Sally Goodin')).toBe(false);
  });

  it('reads the letter of a key', () => {
    expect(
      ['A major', 'A modal', 'Bb major', 'F# minor', '', 'unknown'].map(
        keyLetter
      )
    ).toEqual(['A', 'A', 'Bb', 'F#', '', '']);
  });

  it('gathers recordings of one tune, newest first, and splits by key and tuning', () => {
    const tunes = groupTunes([
      rec({
        id: 'old',
        title: "Soldier's Joy",
        key: 'D major',
        tuning: 'GDAE (standard)',
      }),
      rec({
        id: 'new',
        title: 'Soldier’s Joy',
        key: 'D major',
        tuning: 'GDAE (standard)',
      }),
      rec({
        id: 'cross',
        title: 'Soldier’s Joy',
        key: 'D major',
        tuning: 'ADAE',
      }),
    ]);
    expect(tunes.map((t) => t.recordings.map((r) => r.id))).toEqual([
      ['cross'],
      ['new', 'old'],
    ]);
  });

  it('offers the usual keys, plus the unusual ones that are there', () => {
    expect(keyTabs(groupTunes([rec({ title: 'x', key: 'F major' })]))).toEqual([
      'G',
      'D',
      'A',
      'C',
      'F',
    ]);
  });

  it('suggests the library first, and well-known names only once typing starts', () => {
    const lib = [
      rec({ title: 'Sandy River Belle' }),
      rec({ title: 'Sandy River Belle' }),
    ];
    expect(suggestNames(lib, '')).toEqual([
      { title: 'Sandy River Belle', count: 2 },
    ]);
    expect(suggestNames(lib, 'sand').map((s) => s.title)).toEqual([
      'Sandy River Belle',
      'Sandy Boys',
    ]);
    expect(suggestNames(lib, 'soldiers j')[0].title).toBe('Soldier’s Joy');
    expect(suggestNames(lib, 'zzz')).toEqual([]);
  });

  it('remembers how a tune was played last time', () => {
    const lib = [
      rec({ title: 'June Apple', key: 'A major', tuning: 'AEAE (cross A)' }),
      rec({ id: 'me', title: 'June Apple', key: 'G major' }),
    ];
    expect(lastTime(lib, 'june apple', 'me')?.key).toBe('A major');
    expect(lastTime(lib, 'Liberty')).toBeUndefined();
  });
});
