'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { searchTunes } from '@ot-tunes/library';
import { keepFile, keepTake } from '../lib/keep';
import { formatDuration, getDrafts, spokenTime } from '../lib/repository';
import { useLibrary } from '../lib/use-library';
import { RecordingNow } from '../record/recording-now';
import { useRecorder } from '../record/use-recorder';
import { FollowLive } from './live';
import { ChordsFor } from './chords-for';
import styles from './chords.module.css';

/** The key and chords of a tune, from a recording: one made now, a file, or one from the library. */
export default function ChordsPage() {
  return (
    <Suspense fallback={<main className={styles.page} />}>
      <Chords />
    </Suspense>
  );
}

function Chords() {
  const id = useSearchParams().get('id');
  return id ? <ChordsFor key={id} id={id} /> : <Choose />;
}

const MANY = 6;

function Choose() {
  const router = useRouter();
  const { recordings, error } = useLibrary();
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [silent, setSilent] = useState(false);
  const [live, setLive] = useState(false);
  const show = (id: string) => router.push(`/chords?id=${id}`);

  const rec = useRecorder(getDrafts(), async (take) => {
    const { id } = await keepTake(take); // kept even when silent, as on the record page
    if (take.silent) setSilent(true);
    else show(id);
  });
  if (live) return <FollowLive onStop={() => setLive(false)} />;
  if (rec.status === 'recording') return <RecordingNow rec={rec} />;

  const bringIn = async (file: File) => {
    setBusy(true);
    setProblem(null);
    try {
      show((await keepFile(file)).id);
    } catch (e) {
      setProblem((e as Error).message);
      setBusy(false);
    }
  };

  const all = recordings ?? [];
  const shown = query.trim() ? searchTunes(all, { query }) : all;
  const trouble =
    rec.error ??
    problem ??
    error ??
    (silent
      ? 'The microphone was on, but it sent only silence. Check it, then try another take.'
      : null);

  return (
    <main className={styles.page}>
      <h1>Key and chords</h1>
      <p>
        Give us a tune, and we’ll guess its key and make a chord chart for a
        guitar to follow.
      </p>
      {trouble && (
        <p role="alert" className={styles.problem}>
          {trouble}
        </p>
      )}
      <div className={styles.ways}>
        <button
          className={styles.follow}
          disabled={rec.status !== 'idle' || busy}
          onClick={() => setLive(true)}
        >
          Follow along live
          <small>Chords as it’s played. Nothing is recorded.</small>
        </button>
        <button
          className={styles.record}
          disabled={rec.status !== 'idle' || busy}
          onClick={() => {
            setSilent(false);
            setProblem(null);
            void rec.start();
          }}
        >
          {rec.status === 'saving' ? 'Saving' : 'Record a tune'}
        </button>
        <label className={styles.pick}>
          <input
            type="file"
            accept="audio/*,.m4a,.mp3,.wav"
            disabled={busy || rec.status !== 'idle'}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = ''; // so the same file can be picked again
              if (file) void bringIn(file);
            }}
          />
          <span>{busy ? 'Bringing it in' : 'Open a file'}</span>
        </label>
      </div>
      <p className={styles.quiet}>
        A tune you record or open is kept with your recordings, to name when you
        like.
      </p>

      {all.length > 0 && (
        <section className={styles.mine}>
          <h2>Or one you already have</h2>
          {all.length > MANY && (
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search your tunes"
              aria-label="Search your tunes"
            />
          )}
          {shown.length === 0 && <p>Nothing matches that.</p>}
          <ul>
            {shown.map((r) => (
              <li key={r.id}>
                <Link href={`/chords?id=${r.id}`}>
                  <strong>{r.title || 'Not named yet'}</strong>
                  <small>
                    {r.title
                      ? formatDuration(r.durationSeconds)
                      : spokenTime(r.recordedAt ?? r.createdAt)}
                  </small>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
