'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { groupTunes, keyTabs, searchTunes } from '@ot-tunes/library';
import { WhereItLives } from '../lib/account';
import { useLibrary, waiting } from '../lib/use-library';
import styles from './library.module.css';

const ALL = 'All';

/** Your own recordings, by key and then tuning: how a jam runs, and how players retune. */
export default function Library() {
  const { recordings, error: readError } = useLibrary();
  const [query, setQuery] = useState('');
  const [key, setKey] = useState(ALL);

  const toName = waiting(recordings ?? []).length;
  const named = useMemo(
    () => (recordings ?? []).filter((r) => r.status !== 'toName'),
    [recordings]
  );
  const tunes = useMemo(() => groupTunes(named), [named]);
  const searching = query.trim() !== '';
  // searching looks through every key, whichever tab is open
  const shown = useMemo(
    () =>
      searching
        ? groupTunes(searchTunes(named, { query }))
        : tunes.filter((t) => key === ALL || t.keyLetter === key),
    [searching, named, query, tunes, key]
  );
  const tunings = [...new Set(shown.map((t) => t.tuning))].sort();

  return (
    <main className={styles.page}>
      <h1 className={styles.heading}>
        {searching || key === ALL ? 'Your tunes' : `Your tunes in ${key}`}
      </h1>
      {readError && <p className={styles.error}>{readError}</p>}

      {tunes.length > 0 && (
        <>
          <div className={styles.keys} role="group" aria-label="Key">
            {[ALL, ...keyTabs(tunes)].map((k) => (
              <button
                key={k}
                aria-pressed={!searching && key === k}
                onClick={() => {
                  setKey(k);
                  setQuery('');
                }}
              >
                {k}
              </button>
            ))}
          </div>
          <input
            className={styles.search}
            type="search"
            placeholder="Search your tunes"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search your tunes"
          />
        </>
      )}

      {toName > 0 && (
        <Link href="/name" className={styles.toName}>
          {toName === 1
            ? '1 recording needs a name'
            : `${toName} recordings need names`}
        </Link>
      )}

      {recordings && tunes.length === 0 && (
        <section className={styles.empty}>
          <h2>No tunes yet</h2>
          <p>
            Record yourself playing, or bring in a recording you already have.
          </p>
          <div className={styles.row}>
            <Link href="/record" className={styles.primary}>
              Record a tune
            </Link>
            <Link href="/new" className={styles.secondary}>
              Bring in a file
            </Link>
          </div>
        </section>
      )}

      {tunes.length > 0 && shown.length === 0 && (
        <p>{searching ? 'Nothing matches that.' : `Nothing in ${key} yet.`}</p>
      )}

      {tunings.map((tuning) => (
        <section key={tuning} className={styles.group}>
          <h2>{tuning ? `Tuned ${tuning}` : 'Tuning not given'}</h2>
          <ul>
            {shown
              .filter((t) => t.tuning === tuning)
              .map((t) => (
                <li key={t.recordings[0].id}>
                  <Link href={`/tune?id=${t.recordings[0].id}`}>
                    <span className={styles.title}>{t.title}</span>
                    <span className={styles.count}>
                      {(searching || key === ALL) && t.keyLetter
                        ? `${t.keyLetter}, `
                        : ''}
                      {t.recordings.length === 1
                        ? '1 recording'
                        : `${t.recordings.length} recordings`}
                    </span>
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ))}

      {recordings && recordings.length > 0 && (
        <WhereItLives className={styles.footnote} />
      )}
    </main>
  );
}
