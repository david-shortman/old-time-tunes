import type { Metadata } from 'next';
import {
  FOLDER,
  pathOf,
  type PageKind,
  type Published,
} from '@ot-tunes/library';
import { builtPage, LOOK_IT_UP, SITE } from '../lib/built';
import { EntryPage } from './entry-page';

type Props = { params: { slug: string } };

const summary = ({ entry }: Published) =>
  entry.story
    .map((l) => l.text)
    .join(' ')
    .slice(0, 155);

/** For search engines, in words they know: schema.org. */
function markup({ entry, people }: Published) {
  const url = SITE + pathOf(entry);
  const about = {
    '@context': 'https://schema.org',
    '@id': url,
    url,
    name: entry.name,
    ...(entry.aka.length && { alternateName: entry.aka }),
  };
  if (entry.kind === 'person') return { ...about, '@type': 'Person' };
  if (entry.kind === 'place')
    return {
      ...about,
      '@type': 'Place',
      ...(entry.lat !== undefined && {
        geo: {
          '@type': 'GeoCoordinates',
          latitude: entry.lat,
          longitude: entry.lng,
        },
      }),
    };
  return {
    ...about,
    '@type': 'MusicComposition',
    ...(entry.versions[0] && { musicalKey: entry.versions[0].key }),
    ...(entry.writer && {
      composer: { '@type': 'Person', name: entry.writer },
    }),
    ...(entry.recordings.length && {
      recordedAs: entry.recordings.map((r) => ({
        '@type': 'MusicRecording',
        name: entry.name,
        ...(r.credit && { byArtist: { '@type': 'Person', name: r.credit } }),
      })),
    }),
    ...(people.length && {
      mentions: people.map((p) => ({
        '@type': 'Person',
        name: p.name,
        url: SITE + pathOf({ kind: 'person', slug: p.slug }),
      })),
    }),
  };
}

/** The three parts every /tunes/x, /people/x and /places/x page needs. */
export function pageFor(kind: PageKind) {
  function Page({ params }: Props) {
    const page = builtPage(kind, params.slug);
    return (
      <>
        {page && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              // "<" escaped, so nothing an editor types can end the script early
              __html: JSON.stringify(markup(page)).replace(/</g, '\\u003c'),
            }}
          />
        )}
        <EntryPage kind={kind} page={page} />
      </>
    );
  }
  function generateMetadata({ params }: Props): Metadata {
    const page = builtPage(kind, params.slug);
    if (!page || params.slug === LOOK_IT_UP)
      return { title: 'Old Time Tunes', robots: { index: false } };
    const what = kind === 'tune' ? ': old-time fiddle tune' : '';
    const title = `${page.entry.name}${what} | Old Time Tunes`;
    const url = `${SITE}/${FOLDER[kind]}/${params.slug}`;
    return {
      title,
      description: summary(page),
      alternates: { canonical: url },
      openGraph: {
        title,
        description: summary(page),
        url,
        siteName: 'Old Time Tunes',
        images: [`${SITE}/icons/share.png`],
      },
    };
  }
  return { Page, generateMetadata };
}
