import {
  emptyEntry,
  gaps,
  inKey,
  listing,
  pathOf,
  publicCopy,
  publishPlan,
  slugify,
  whatsMissing,
  type Entry,
  type PersonEntry,
  type TuneEntry,
} from './directory';

const book: Entry = {
  kind: 'source',
  slug: 'book',
  name: 'A Book',
  read: 'in full',
  updatedAt: '',
};
const wine = {
  ...emptyEntry('person', 'Melvin Wine'),
  story: [{ text: 'He played.', sources: ['book'] }],
} as PersonEntry;
const joy: TuneEntry = {
  ...(emptyEntry('tune', "Soldier's Joy") as TuneEntry),
  story: [
    { text: ' It is old. ', sources: ['book', 'gone'] },
    { text: 'My cousin says so.', sources: [] },
    { text: 'Cites a source we deleted.', sources: ['gone'] },
  ],
  people: ['melvin-wine', 'nobody'],
  versions: [{ key: 'D major', tuning: 'GDAE (standard)' }],
  elsewhere: [{ label: 'An archive', url: 'https://example.org' }],
};
const all = [book, wine, joy];

it('makes addresses people can read', () => {
  expect(slugify("Soldier's Joy")).toBe('soldiers-joy');
  expect(slugify('Elzic’s  Farewell (C#)')).toBe('elzics-farewell-c-sharp');
  expect(pathOf(wine)).toBe('/people/melvin-wine');
});

describe('publicCopy', () => {
  const copy = publicCopy(joy, all, () => true, 'now');
  it('leaves out every sentence without a source we have', () => {
    expect(copy.entry.story).toEqual([
      { text: 'It is old.', sources: ['book'] },
    ]);
  });
  it('carries its sources, without our notes about them', () => {
    expect(copy.sources).toEqual([
      { kind: 'source', slug: 'book', name: 'A Book', updatedAt: '' },
    ]);
  });
  it('links only to what is public', () => {
    expect(copy.people).toEqual([{ slug: 'melvin-wine', name: 'Melvin Wine' }]);
    expect(publicCopy(joy, all, () => false).people).toEqual([]);
  });
  it('gives a person the tunes that mention them', () => {
    expect(publicCopy(wine, all, () => true).tunes).toEqual([
      { slug: 'soldiers-joy', name: "Soldier's Joy" },
    ]);
  });
});

it('says what a page still needs', () => {
  expect(whatsMissing(joy, all)).toEqual([]);
  expect(whatsMissing(emptyEntry('tune', 'New One'), all)).toHaveLength(2);
  expect(whatsMissing(emptyEntry('place', 'Copen'), all)).toEqual([
    'At least one sentence with a source',
  ]);
});

it('lists a tune under its keys, and finds the gaps', () => {
  const l = listing(joy);
  expect(l).toMatchObject({
    keys: ['D major'],
    tunings: ['GDAE (standard)'],
    sound: false,
  });
  expect(inKey(l, 'D')).toBe(true);
  expect(inKey(l, 'A')).toBe(false);
  const g = gaps(all);
  expect(g.noSound).toEqual([joy]);
  expect(g.unsourced).toEqual([joy]);
  expect(g.noStory).toEqual([]);
});

describe('publishPlan', () => {
  const first = publishPlan({ publish: joy }, [], all, 'one');
  it('publishes a tune without naming a person who has no page', () => {
    expect(first.write).toHaveLength(1);
    expect(first.write[0].people).toEqual([]);
    expect(first.index.entries.map((e) => e.slug)).toEqual(['soldiers-joy']);
  });
  const second = publishPlan({ publish: wine }, first.write, all, 'two');
  it('links both ways once the person has one', () => {
    const bySlug = Object.fromEntries(
      second.write.map((p) => [p.entry.slug, p])
    );
    expect(bySlug['melvin-wine'].tunes).toHaveLength(1);
    expect(bySlug['soldiers-joy'].people).toEqual([
      { slug: 'melvin-wine', name: 'Melvin Wine' },
    ]);
  });
  it('unlinks when the person is taken down', () => {
    const third = publishPlan({ takeDown: wine }, second.write, all, 'three');
    expect(third.write.map((p) => [p.entry.slug, p.people])).toEqual([
      ['soldiers-joy', []],
    ]);
    expect(third.index.entries).toHaveLength(1);
  });
  it('leaves other pages alone, and does not publish their drafts', () => {
    const edited = { ...joy, name: 'Soldier’s Joy, being rewritten' };
    const plan = publishPlan(
      { publish: emptyEntry('place', 'Copen') as never },
      second.write,
      [book, wine, edited],
      'x'
    );
    expect(plan.write.map((p) => p.entry.slug)).toEqual(['copen']);
  });
  it('keeps the sources of public pages when the desk loses one', () => {
    expect(publishPlan({}, second.write, [], 'x').write).toEqual([]);
  });
});
