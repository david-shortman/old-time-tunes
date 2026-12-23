/**
 * The directory: what's behind the recordings. Each entry has two copies in the account's database: a working
 * copy only editors see (`directory/{id}`), and the public one (`published/{id}`), written by Publish.
 */
import { keyLetter } from './tunes';

/** One sentence of a story, and where we got it. */
export type Line = { text: string; sources: string[] };

type Common = {
  /** the last part of its address: soldiers-joy */
  slug: string;
  name: string;
  /** other names it goes by */
  aka: string[];
  story: Line[];
  updatedAt: string;
};

export type Version = { key: string; tuning?: string; note?: string };

/** What may be done with a recording, chosen by whoever adds it and checked by an editor. */
export const RIGHTS = {
  mine: 'I played it',
  permission: 'I have permission from whoever played it',
  publicDomain: 'It’s in the public domain',
} as const;
export type Rights = keyof typeof RIGHTS;

/** Someone's public recording, on a tune's page. The recording itself stays theirs. */
export type Attached = {
  id: string;
  /** who to credit, if they want it */
  credit?: string;
  key?: string;
  tuning?: string;
  rights: Rights;
};

export type TuneEntry = Common & {
  kind: 'tune';
  origin: 'traditional' | 'written' | 'unknown';
  writer?: string;
  versions: Version[];
  /** slugs */
  people: string[];
  places: string[];
  /** the first is the one people hear first */
  recordings: Attached[];
  /** recordings an archive holds: we link, we don't copy */
  elsewhere: { label: string; url: string }[];
};
export type PersonEntry = Common & {
  kind: 'person';
  lived?: string;
  places: string[];
};
export type PlaceEntry = Common & { kind: 'place'; lat?: number; lng?: number };
export type SourceEntry = Omit<Common, 'story' | 'aka'> & {
  kind: 'source';
  by?: string;
  year?: string;
  url?: string;
  /** how we read it, for the editor: "in full", "search summary" */
  read?: string;
};

export type Entry = TuneEntry | PersonEntry | PlaceEntry | SourceEntry;
export type Kind = Entry['kind'];
/** Things with a page of their own. */
export type PageEntry = Exclude<Entry, SourceEntry>;
export type PageKind = PageEntry['kind'];

export const FOLDER: Record<PageKind, string> = {
  tune: 'tunes',
  person: 'people',
  place: 'places',
};
export const entryId = (e: { kind: Kind; slug: string }) =>
  `${e.kind}-${e.slug}`;
export const pathOf = (e: { kind: PageKind; slug: string }) =>
  `/${FOLDER[e.kind]}/${e.slug}`;

export const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .replace(/#/g, '-sharp')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

export type Ref = { slug: string; name: string };

/** A public page's data, with everything it mentions already in it, so one read shows the whole page. */
export type Published = {
  entry: PageEntry;
  /** the sources its lines use, in the order they're first used */
  sources: Omit<SourceEntry, 'read'>[];
  people: Ref[];
  places: Ref[];
  /** for a person or place: the tunes that mention them */
  tunes: Ref[];
  publishedAt: string;
};

/** One line in the public list. */
export type Listed = {
  kind: PageKind;
  slug: string;
  name: string;
  aka: string[];
  keys: string[];
  tunings: string[];
  /** has something to hear here */
  sound: boolean;
  lat?: number;
  lng?: number;
};
export type PublicIndex = { entries: Listed[]; publishedAt: string };

export const emptyEntry = (
  kind: Kind,
  name: string,
  now = new Date().toISOString()
): Entry => {
  const base = { slug: slugify(name), name: name.trim(), updatedAt: now };
  const told = { ...base, aka: [], story: [] };
  switch (kind) {
    case 'source':
      return { kind, ...base };
    case 'place':
      return { kind, ...told };
    case 'person':
      return { kind, ...told, places: [] };
    case 'tune':
      return {
        kind,
        ...told,
        origin: 'unknown',
        versions: [],
        people: [],
        places: [],
        recordings: [],
        elsewhere: [],
      };
  }
};

/** What stops an entry from having a public page yet, in words for the editor. Empty means it's ready. */
export function whatsMissing(e: Entry, all: ReadonlyArray<Entry>): string[] {
  if (e.kind === 'source') return [];
  const missing: string[] = [];
  if (!e.name.trim()) missing.push('A name');
  if (!sourced(e, all).length)
    missing.push('At least one sentence with a source');
  if (
    e.kind === 'tune' &&
    !e.recordings.length &&
    !e.elsewhere.some((x) => x.label.trim() && isWeb(x.url))
  )
    missing.push('Something to hear, here or at an archive');
  return missing;
}

const known = (all: ReadonlyArray<Entry>, kind: Kind, slug: string) =>
  all.find((x) => x.kind === kind && x.slug === slug);

/** The sentences that name a source we have. Only these are ever public. */
export const sourced = (e: PageEntry, all: ReadonlyArray<Entry>): Line[] =>
  e.story
    .filter((l) => l.text.trim())
    .map((l) => ({
      text: l.text.trim(),
      sources: l.sources.filter((s) => known(all, 'source', s)),
    }))
    .filter((l) => l.sources.length > 0);

const isWeb = (url: string) => /^https?:\/\/[^\s]+$/.test(url);

/**
 * The public copy of an entry. Links only to things that are public themselves, so nothing leads to a
 * missing page or gives away a draft.
 */
export function publicCopy(
  e: PageEntry,
  all: ReadonlyArray<Entry>,
  isPublic: (kind: PageKind, slug: string) => boolean,
  now = new Date().toISOString()
): Published {
  const story = sourced(e, all);
  const used = [...new Set(story.flatMap((l) => l.sources))];
  const refs = (kind: PageKind, slugs: string[]): Ref[] =>
    slugs.flatMap((slug) => {
      const hit = known(all, kind, slug);
      return hit && isPublic(kind, slug) ? [{ slug, name: hit.name }] : [];
    });
  const mentions = (t: Entry): t is TuneEntry =>
    t.kind === 'tune' &&
    (e.kind === 'person'
      ? t.people.includes(e.slug)
      : e.kind === 'place'
      ? t.places.includes(e.slug)
      : false);
  const entry: PageEntry = {
    ...e,
    name: e.name.trim(),
    aka: e.aka.map((x) => x.trim()).filter(Boolean),
    story,
    ...(e.kind === 'tune' && {
      elsewhere: e.elsewhere.filter((x) => x.label.trim() && isWeb(x.url)),
    }),
  };
  return {
    entry,
    sources: used.map((slug) => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { read, ...s } = known(all, 'source', slug) as SourceEntry;
      return s.url && !isWeb(s.url) ? { ...s, url: undefined } : s;
    }),
    people: e.kind === 'tune' ? refs('person', e.people) : [],
    places: e.kind === 'place' ? [] : refs('place', e.places),
    tunes: refs(
      'tune',
      all.filter(mentions).map((t) => t.slug)
    ),
    publishedAt: now,
  };
}

export function listing(e: PageEntry): Listed {
  const versions = e.kind === 'tune' ? [...e.recordings, ...e.versions] : [];
  const each = (xs: (string | undefined)[]) => [
    ...new Set(xs.filter((x): x is string => Boolean(x))),
  ];
  return {
    kind: e.kind,
    slug: e.slug,
    name: e.name,
    aka: e.aka,
    keys: each(versions.map((v) => v.key)),
    tunings: each(versions.map((v) => v.tuning)),
    sound: e.kind === 'tune' && e.recordings.length > 0,
    ...(e.kind === 'place' && e.lat !== undefined && e.lng !== undefined
      ? { lat: e.lat, lng: e.lng }
      : {}),
  };
}

export const inKey = (l: Listed, letter: string) =>
  l.keys.some((k) => keyLetter(k) === letter);

/**
 * What to write when one entry is published or taken down. Pages that mention it change too: a person's
 * page gains the tune, and nothing is left pointing at a page that's gone.
 */
export function publishPlan(
  change: { publish?: PageEntry; takeDown?: { kind: PageKind; slug: string } },
  published: ReadonlyArray<Published>,
  working: ReadonlyArray<Entry>,
  now = new Date().toISOString()
): { write: Published[]; index: PublicIndex } {
  const gone = change.publish ?? change.takeDown;
  const others = published.filter(
    (p) => !gone || entryId(p.entry) !== entryId(gone)
  );
  const sources = new Map<string, Entry>();
  // a source that's been deleted from the desk still backs what's already public
  for (const s of others.flatMap((p) => p.sources)) sources.set(s.slug, s);
  for (const s of working) if (s.kind === 'source') sources.set(s.slug, s);
  const pages = [
    ...others.map((p) => p.entry),
    ...(change.publish ? [change.publish] : []),
  ];
  const all: Entry[] = [...pages, ...sources.values()];
  const same = (a: Published, b: Published) =>
    JSON.stringify({ ...a, publishedAt: '' }) ===
    JSON.stringify({ ...b, publishedAt: '' });

  const write: Published[] = [];
  for (const p of others) {
    const next = publicCopy(p.entry, all, () => true, now);
    if (!same(next, p)) write.push(next);
  }
  if (change.publish)
    write.push(publicCopy(change.publish, all, () => true, now));
  return {
    write,
    index: {
      entries: pages.map(listing).sort((a, b) => a.name.localeCompare(b.name)),
      publishedAt: now,
    },
  };
}

/** "Something's missing" lists for the editor: always a useful next thing to do. */
export function gaps(all: ReadonlyArray<Entry>) {
  const pages = all.filter((e): e is PageEntry => e.kind !== 'source');
  const tunes = pages.filter((e): e is TuneEntry => e.kind === 'tune');
  return {
    noSound: tunes.filter((t) => !t.recordings.length),
    noStory: pages.filter((e) => !e.story.some((l) => l.text.trim())),
    unsourced: pages.filter((e) =>
      e.story.some((l) => l.text.trim() && !l.sources.length)
    ),
  };
}

/** Someone asking for their recording to be on a tune's page. */
export type Offer = {
  /** the recording's id, so there's one offer for each */
  recording: string;
  by: string;
  title: string;
  key: string;
  tuning: string;
  rights: Rights;
  /** who gave permission, or why it's public domain */
  rightsNote: string;
  /** the name to show; empty for none */
  credit: string;
  state: 'waiting' | 'question' | 'yes' | 'no';
  /** what the editor asked or said */
  reply: string;
  at: string;
};
