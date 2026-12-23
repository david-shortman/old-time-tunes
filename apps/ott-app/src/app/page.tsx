'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { OTTNote } from '@ot-tunes/notes';
import {
  groupTunes,
  keyTabs,
  searchTunes,
  type TuneSummary,
} from '@ot-tunes/library';
import { detectKey, estimateTempo } from '@old-time-tunes/ott-react-playback';
import { getRepository } from './lib/repository';
import { accountsOn, openLibrary, WhereItLives } from './lib/account';
import { useLibrary, waiting } from './lib/use-library';
import styles from './library.module.css';

const ALL = 'All';

/** Every tune, by key and then tuning: how a jam runs, and how players retune. */
export default function Library() {
  const repo = getRepository();
  const { recordings, error: readError } = useLibrary();
  const [query, setQuery] = useState('');
  const [key, setKey] = useState(ALL);
  const [error, setError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const [everyones, setEveryones] = useState(false);
  const [open, setOpen] = useState<TuneSummary[] | null>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('who') === 'everyone')
      setEveryones(accountsOn);
  }, []);
  useEffect(() => {
    if (!everyones) return;
    let gone = false;
    setError(null);
    openLibrary()
      .then((l) => l?.listPublic())
      .then((l) => !gone && setOpen(l ?? []))
      .catch(
        () =>
          !gone &&
          setError('Couldn’t load everyone’s tunes. Check your signal.')
      );
    return () => {
      gone = true;
    };
  }, [everyones]);

  const toName = everyones ? 0 : waiting(recordings ?? []).length;
  const source = everyones ? open : recordings;
  const named = useMemo(
    () => (source ?? []).filter((r) => r.status !== 'toName'),
    [source]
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

  const addSample = async () => {
    setSeeding(true);
    try {
      const notes = (await (
        await fetch('/samples/henry-reed-soldiers-joy.notes.json')
      ).json()) as OTTNote[];
      const audio = await (
        await fetch('/samples/henry-reed-soldiers-joy.mp3')
      ).blob();
      const k = detectKey(notes);
      const t = estimateTempo(notes);
      await repo.create({
        title: "Soldier's Joy",
        aka: ['Payday in the Army'],
        instrument: 'fiddle',
        key: k.name,
        tuning: 'GDAE (standard)',
        performer: 'Henry Reed',
        source: 'Library of Congress, AFC 1999/016 · Glen Lyn, VA, 1967',
        tags: ['reel', 'sample', 'field recording'],
        notes:
          'A classic. Fast and a little rough: a good test of what the transcriber gets right and wrong.',
        durationSeconds: 72,
        transcription: notes,
        grid: { bpm: t.bpm, offset: t.offset, key: k.name },
        audio,
        fileName: 'henry-reed-soldiers-joy.mp3',
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSeeding(false);
    }
  };

  return (
    <main className={styles.page}>
      <h1 className={styles.heading}>
        {searching || key === ALL ? 'Tunes' : `Tunes in ${key}`}
      </h1>
      {accountsOn && (
        <div className={styles.whose} role="group" aria-label="Whose tunes">
          {[false, true].map((all) => (
            <button
              key={String(all)}
              aria-pressed={everyones === all}
              onClick={() => {
                setEveryones(all);
                setKey(ALL);
                setQuery('');
                window.history.replaceState(
                  null,
                  '',
                  all ? '/?who=everyone' : '/'
                );
              }}
            >
              {all ? 'Everyone’s' : 'Yours'}
            </button>
          ))}
        </div>
      )}
      {(error ?? readError) && (
        <p className={styles.error}>{error ?? readError}</p>
      )}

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
            placeholder="Search every tune"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search every tune"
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

      {everyones && !open && !error && <p>Loading…</p>}
      {everyones && open && tunes.length === 0 && (
        <p>Nobody has made a tune public yet. Yours could be the first.</p>
      )}
      {!everyones && recordings && tunes.length === 0 && (
        <section className={styles.empty}>
          <h2>No tunes yet</h2>
          <p>
            Record yourself playing, or add an old field recording to see how it
            works.
          </p>
          <div className={styles.row}>
            <Link href="/record" className={styles.primary}>
              Record a tune
            </Link>
            <button
              className={styles.secondary}
              onClick={() => void addSample()}
              disabled={seeding}
            >
              {seeding ? 'Adding' : 'Add Henry Reed’s Soldier’s Joy'}
            </button>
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

      {!everyones && recordings && recordings.length > 0 && (
        <WhereItLives className={styles.footnote} />
      )}
    </main>
  );
}
