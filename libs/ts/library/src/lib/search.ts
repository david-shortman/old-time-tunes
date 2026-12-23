import type { Listed } from './directory';
import type { TuneSummary } from './types';

export type LibraryFilter = {
  query?: string;
  instrument?: string;
  key?: string;
};

const words = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .split(/[^a-z0-9#]+/)
    .filter(Boolean);
const SMALL = new Set(['the', 'a', 'an', 'in', 'of', 'and', 'on', 'em', 'um']);

/** Within one slip of the finger, or two in a long word: "cabage", "angelina". */
function nearly(typed: string, word: string): boolean {
  if (typed.length < 5 || typed[0] !== word[0]) return false;
  const allowed = typed.length < 9 ? 1 : 2;
  if (Math.abs(typed.length - word.length) > allowed) return false;
  let row = Array.from({ length: word.length + 1 }, (_, i) => i);
  for (let i = 1; i <= typed.length; i++) {
    const next = [i];
    for (let j = 1; j <= word.length; j++)
      next[j] = Math.min(
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + (typed[i - 1] === word[j - 1] ? 0 : 1)
      );
    row = next;
  }
  return row[word.length] <= allowed;
}

/**
 * How well something fits what was typed. Every word has to be in there somewhere (little ones can be
 * missing); names count more than the rest. 0 means it doesn't fit.
 */
function fit(query: string, fields: [text: string, weight: number][]): number {
  const all = words(query);
  const asked = all.filter((w) => !SMALL.has(w));
  const texts = fields.map(([t, weight]) => ({ words: words(t), weight }));
  let score = 0;
  for (const w of asked.length ? asked : all) {
    let best = 0;
    for (const t of texts)
      for (const x of t.words) {
        const how = x === w ? 4 : x.startsWith(w) ? 3 : x.includes(w) ? 2 : 0;
        best = Math.max(best, t.weight * (how || (nearly(w, x) ? 1 : 0)));
      }
    if (!best) return 0;
    score += best;
  }
  return score;
}

/** Score a tune against free text: its names first, then key, tuning, player and the rest. */
export function scoreTune(t: TuneSummary, query: string): number {
  if (!words(query).length) return 1;
  return fit(query, [
    [t.title, 10],
    ...t.aka.map((a): [string, number] => [a, 8]),
    [t.key, 4],
    [t.tuning ?? '', 4],
    [t.performer ?? '', 4],
    [t.tags.join(' '), 3],
    [t.instrument, 2],
    [t.source ?? '', 1],
    [t.notes ?? '', 1],
  ]);
}

/** The directory's list, best match first. */
export const searchListed = (entries: Listed[], query: string): Listed[] =>
  entries
    .map((e) => ({
      e,
      s: fit(query, [
        [e.name, 10],
        ...e.aka.map((a): [string, number] => [a, 8]),
        [e.keys.join(' '), 4],
        [e.tunings.join(' '), 4],
      ]),
    }))
    .filter(({ s }) => s > 0)
    .sort((a, b) => b.s - a.s || a.e.name.localeCompare(b.e.name))
    .map(({ e }) => e);

/** Filter and rank; falls back to most recently updated when there is no query. */
export function searchTunes(
  tunes: TuneSummary[],
  f: LibraryFilter
): TuneSummary[] {
  return tunes
    .filter(
      (t) =>
        (!f.instrument || t.instrument === f.instrument) &&
        (!f.key || t.key === f.key)
    )
    .map((t) => ({ t, s: scoreTune(t, f.query ?? '') }))
    .filter(({ s }) => s > 0)
    .sort((a, b) => b.s - a.s || b.t.updatedAt.localeCompare(a.t.updatedAt))
    .map(({ t }) => t);
}
