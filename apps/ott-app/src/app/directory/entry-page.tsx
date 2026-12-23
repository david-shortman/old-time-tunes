'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { PageKind, Published } from '@ot-tunes/library';
import { readPublished } from '../lib/published';
import { EntryView } from './entry-view';
import styles from './directory.module.css';

/**
 * The page for one entry. The finished page is already here; this asks once whether an editor has changed it
 * since the site was built. With nothing built (see LOOK_IT_UP), it finds the entry from the address.
 */
export function EntryPage({
  kind,
  page,
}: {
  kind: PageKind;
  page?: Published;
}) {
  const [shown, setShown] = useState<Published | null | undefined>(page);
  const [problem, setProblem] = useState(false);

  useEffect(() => {
    const slug =
      page?.entry.slug ?? window.location.pathname.split('/').pop() ?? '';
    readPublished(kind, decodeURIComponent(slug))
      .then((now) => {
        if (!now) return setShown(null);
        if (now.publishedAt !== page?.publishedAt) setShown(now);
        if (!page) document.title = `${now.entry.name} | Old Time Tunes`;
      })
      .catch(() => setProblem(!page)); // offline with the page in hand is fine
  }, [kind, page]);

  return (
    <main className={styles.page}>
      <nav className={styles.crumbs}>
        <Link href="/">All tunes</Link>
      </nav>
      {shown ? (
        <EntryView page={shown} />
      ) : shown === null ? (
        <>
          <h1>There’s nothing here</h1>
          <p>It may have moved, or it isn’t finished yet.</p>
          <Link href="/">See what we have</Link>
        </>
      ) : (
        <p role="status">
          {problem ? 'Couldn’t load this. Check your signal.' : 'Loading…'}
        </p>
      )}
    </main>
  );
}
