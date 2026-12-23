import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PageKind, Published, PublicIndex } from '@ot-tunes/library';

export const SITE = 'https://oldtimetunes.com';

type Built = { index: PublicIndex; pages: Published[] };

/** What was public when the site was built. scripts/fetch-directory.mjs writes it just before. Server side only. */
export function built(): Built {
  for (const at of ['.directory.json', 'apps/ott-app/.directory.json']) {
    const file = join(process.cwd(), at);
    if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  }
  return { index: { entries: [], publishedAt: '' }, pages: [] };
}

export const builtPage = (kind: PageKind, slug: string) =>
  built().pages.find((p) => p.entry.kind === kind && p.entry.slug === slug);

/**
 * Hosting sends any address it has no file for to "_", which looks the entry up in the browser. So a page
 * works the moment it's published, before the site is next built.
 */
export const LOOK_IT_UP = '_';
export const slugsOf = (kind: PageKind) => [
  { slug: LOOK_IT_UP },
  ...built()
    .pages.filter((p) => p.entry.kind === kind)
    .map((p) => ({ slug: p.entry.slug })),
];
