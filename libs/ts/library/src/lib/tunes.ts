import type { TuneSummary } from './types';

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’.,!?]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** "Soldier’s Joy" and "soldiers joy" are the same tune. */
export const sameTune = (a: string, b: string) => plain(a) === plain(b);

export type Tune = {
  title: string;
  /** "A", "Bb"; empty when nobody has said */
  keyLetter: string;
  key: string;
  tuning: string;
  /** newest first */
  recordings: TuneSummary[];
};

export const keyLetter = (key: string) =>
  /^[A-G][b#]?(?=\s|$)/.exec(key.trim())?.[0] ?? '';
const shortTuning = (t?: string) => t?.split(' ')[0] ?? '';

/** Recordings gathered into tunes. The same tune in another key or tuning gets its own entry, as it would at a jam. */
export function groupTunes(recordings: TuneSummary[]): Tune[] {
  const tunes = new Map<string, Tune>();
  const newestFirst = [...recordings].sort((a, b) =>
    (b.recordedAt ?? b.createdAt).localeCompare(a.recordedAt ?? a.createdAt)
  );
  for (const r of newestFirst) {
    const letter = keyLetter(r.key);
    const tuning = shortTuning(r.tuning);
    const id = [plain(r.title), letter, tuning].join('|');
    const tune = tunes.get(id);
    if (tune) tune.recordings.push(r);
    else
      tunes.set(id, {
        title: r.title,
        keyLetter: letter,
        key: r.key,
        tuning,
        recordings: [r],
      });
  }
  return [...tunes.values()].sort((a, b) => a.title.localeCompare(b.title));
}

/** The keys to offer as tabs: the four most common first, then whatever else is in the library. */
export function keyTabs(tunes: Tune[]): string[] {
  const usual = ['G', 'D', 'A', 'C'];
  const have = new Set(tunes.map((t) => t.keyLetter).filter(Boolean));
  return [...usual, ...[...have].filter((k) => !usual.includes(k)).sort()];
}

/** Well-known traditional titles, so a name is a tap. Only a starting point: any name can be typed. */
export const COMMON_TUNES = [
  'Angeline the Baker',
  'Arkansas Traveler',
  'Barlow Knife',
  'Big Sciota',
  'Bill Cheatham',
  'Billy in the Low Ground',
  'Black Mountain Rag',
  'Blackberry Blossom',
  'Bonaparte’s Retreat',
  'Boil Them Cabbage Down',
  'Breaking Up Christmas',
  'Chicken Reel',
  'Cluck Old Hen',
  'Cotton Eyed Joe',
  'Cripple Creek',
  'Cumberland Gap',
  'Durang’s Hornpipe',
  'Eighth of January',
  'Fisher’s Hornpipe',
  'Forked Deer',
  'Fire on the Mountain',
  'Girl I Left Behind Me',
  'Grey Eagle',
  'Groundhog',
  'Hangman’s Reel',
  'John Henry',
  'June Apple',
  'Kitchen Girl',
  'Leather Britches',
  'Liberty',
  'Liza Jane',
  'Mississippi Sawyer',
  'Needlecase',
  'Old Joe Clark',
  'Old Molly Hare',
  'Red Haired Boy',
  'Red Wing',
  'Sail Away Ladies',
  'Sally Ann',
  'Sally Goodin',
  'Sally Johnson',
  'Salt Creek',
  'Sandy Boys',
  'Shove That Pig’s Foot',
  'Soldier’s Joy',
  'Sourwood Mountain',
  'Spotted Pony',
  'Squirrel Hunters',
  'Sugar in the Gourd',
  'Temperance Reel',
  'Turkey in the Straw',
  'Waynesboro',
  'West Fork Gals',
  'Whiskey Before Breakfast',
  'Yellow Rose of Texas',
];

export type NameChoice = { title: string; count: number };

/** Names to tap: tunes already in the library first, then well-known ones once there is something to go on. */
export function suggestNames(
  library: TuneSummary[],
  typed: string,
  max = 4
): NameChoice[] {
  const q = plain(typed);
  const counts = new Map<string, NameChoice>();
  for (const r of [...library].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  )) {
    if (!r.title) continue;
    const id = plain(r.title);
    const c = counts.get(id);
    if (c) c.count++;
    else counts.set(id, { title: r.title, count: 1 });
  }
  const mine = [...counts.values()];
  const known = q
    ? COMMON_TUNES.filter((t) => !counts.has(plain(t))).map((title) => ({
        title,
        count: 0,
      }))
    : [];
  const starts = (t: NameChoice) => (plain(t.title).startsWith(q) ? 0 : 1);
  return [...mine, ...known]
    .filter((t) => plain(t.title).includes(q))
    .map((t, i) => ({ t, i }))
    .sort((a, b) => (q ? starts(a.t) - starts(b.t) : 0) || a.i - b.i)
    .slice(0, max)
    .map(({ t }) => t);
}

/** What this tune was last time, to offer as a guess. */
export function lastTime(
  library: TuneSummary[],
  title: string,
  exceptId?: string
): Pick<TuneSummary, 'key' | 'tuning'> | undefined {
  return [...library]
    .filter((r) => r.id !== exceptId && r.key && sameTune(r.title, title))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}
