'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  inKey,
  pathOf,
  searchListed,
  type Listed,
  type PublicIndex,
} from '@ot-tunes/library';
import { readIndex } from '../lib/published';
import styles from './directory.module.css';

const KEYS = ['G', 'D', 'A', 'C'];
const short = (tuning: string) => tuning.split(' ')[0];

/** The directory's front door. Someone's come with a tune in mind, or a key. */
export function FrontPage({ index }: { index: PublicIndex }) {
  const [now, setNow] = useState(index);
  const [query, setQuery] = useState('');
  const [key, setKey] = useState('');
  useEffect(() => {
    readIndex()
      .then((i) => i && setNow(i))
      .catch(() => undefined); // what was built is still good
  }, []);

  const searching = query.trim() !== '';
  const found = useMemo(
    () => (searching ? searchListed(now.entries, query) : now.entries),
    [now, query, searching]
  );
  const tunes = found.filter(
    (e) => e.kind === 'tune' && (searching || !key || inKey(e, key))
  );
  const others = (kind: Listed['kind']) =>
    searching || !key ? found.filter((e) => e.kind === kind) : [];
  const empty = now.entries.length === 0;

  return (
    <main className={styles.page}>
      <header className={styles.front}>
        <h1>Old-time tunes, and where they come from</h1>
        <p>
          Fiddle and banjo music from Appalachia, West Virginia most of all.
          Hear it, learn it a note at a time, and see who played it.
        </p>
      </header>

      {empty ? (
        <section className={styles.starting}>
          <h2>We’re just getting started</h2>
          <p>
            The first tunes are being written up. Meanwhile, record your own and
            learn from them.
          </p>
          <Link href="/record" className={styles.record}>
            Record a tune
          </Link>
        </section>
      ) : (
        <>
          <input
            className={styles.search}
            type="search"
            placeholder="A tune, a person or a place"
            aria-label="Search the directory"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className={styles.keys} role="group" aria-label="Key">
            {KEYS.map((k) => (
              <button
                key={k}
                aria-pressed={!searching && key === k}
                onClick={() => {
                  setKey(key === k ? '' : k);
                  setQuery('');
                }}
              >
                {k}
              </button>
            ))}
          </div>
          <List
            title={!searching && key ? `Tunes in ${key}` : 'Tunes'}
            entries={tunes}
          />
          {!tunes.length && !searching && <p>Nothing in {key} yet.</p>}
          <List title="People" entries={others('person')} />
          <List title="Places" entries={others('place')} />
          {searching && !found.length && (
            <p>
              Nothing matches that. We’re adding tunes all the time.{' '}
              <Link href="/record">Record it yourself</Link>
            </p>
          )}
        </>
      )}
    </main>
  );
}

function List({ title, entries }: { title: string; entries: Listed[] }) {
  if (!entries.length) return null;
  return (
    <section>
      <h2>{title}</h2>
      <ul className={styles.list}>
        {entries.map((e) => (
          <li key={`${e.kind}-${e.slug}`}>
            <Link href={pathOf(e)} prefetch={false}>
              <span>{e.name}</span>
              <small>
                {[
                  e.keys
                    .map((k) => k.replace(' major', ''))
                    .slice(0, 2)
                    .join(' or '),
                  e.tunings.map(short).slice(0, 2).join(' or '),
                ]
                  .filter(Boolean)
                  .join(', ')}
              </small>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
