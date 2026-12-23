'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { TuneRecord } from '@ot-tunes/library';
import { StepPlayer } from '@old-time-tunes/ott-react-playback';
import { accountsOn, openLibrary, useAccount } from '../lib/account';
import { formatDuration } from '../lib/repository';
import { useAwake } from '../lib/use-awake';
import { spellingKey, stringsOf } from './how-its-played';
import { keepPlace, placeIn } from './place';
import { share } from './who-can-hear';
import styles from './tune.module.css';

type Found = { tune: TuneRecord; audioUrl: string | null };

/** Somebody else's public recording: hear it, follow along, share it. Nothing here can change it. */
export function PublicTune({ id }: { id: string }) {
  const [found, setFound] = useState<Found | null | undefined>(undefined);
  const [problem, setProblem] = useState<string | null>(null);
  const stayAwake = useAwake();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let url: string | null = null;
    let gone = false;
    const look = async () => {
      const library = accountsOn && id ? await openLibrary() : null;
      const tune = await library?.getPublic(id);
      if (gone) return;
      if (!library || !tune) return setFound(null);
      setFound({ tune, audioUrl: null });
      if (!tune.hasAudio) return;
      const audio = await library.downloadAudio(tune);
      if (gone) return;
      url = URL.createObjectURL(audio);
      setFound({ tune, audioUrl: url });
    };
    look().catch(
      () => !gone && setProblem('Couldn’t load this. Check your signal.')
    );
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);

  if (problem && !found)
    return (
      <main className={styles.page}>
        <p className={styles.error}>{problem}</p>
      </main>
    );
  if (found === undefined)
    return (
      <main className={styles.page}>
        <p className={styles.muted}>Loading…</p>
      </main>
    );
  if (found === null)
    return (
      <main className={styles.page}>
        <h1>Nothing to hear here</h1>
        <p>
          This recording is private, or it’s been removed. If it’s yours, sign
          in to the account it’s in.
        </p>
        <Link href="/">See the tunes</Link>
      </main>
    );

  const { tune, audioUrl } = found;
  return (
    <main className={styles.page}>
      <nav className={styles.crumbs}>
        <Link href="/?who=everyone">Everyone’s tunes</Link>
      </nav>
      <header>
        <h1>{tune.title}</h1>
        {tune.aka.length > 0 && (
          <p className={styles.aka}>also known as {tune.aka.join(', ')}</p>
        )}
        <p className={styles.meta}>
          {[
            tune.instrument,
            tune.key,
            tune.tuning,
            tune.performer && `played by ${tune.performer}`,
            formatDuration(tune.durationSeconds),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {tune.source && <p className={styles.muted}>From: {tune.source}</p>}
      </header>
      {tune.notes && (
        <section className={styles.learnerNotes}>
          <h2>Notes for learners</h2>
          <p>{tune.notes}</p>
        </section>
      )}
      {problem ? (
        <p className={styles.error}>{problem}</p>
      ) : !audioUrl ? (
        <p className={styles.muted}>
          {tune.hasAudio ? 'Loading the sound…' : 'The sound isn’t here yet.'}
        </p>
      ) : (
        <>
          {tune.transcription.length > 0 && (
            <div onPointerDownCapture={stayAwake}>
              <StepPlayer
                notes={tune.transcription}
                audioUrl={audioUrl}
                tuneKey={spellingKey(tune)}
                strings={stringsOf(tune)}
                tempo={tune.grid}
                startAtNote={placeIn(id)}
                onMove={(n) => keepPlace(id, n)}
              />
            </div>
          )}
          <section className={styles.whole}>
            <h2>The whole recording</h2>
            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
            <audio controls src={audioUrl} />
          </section>
        </>
      )}
      <div className={styles.row}>
        <button
          className={styles.primary}
          onClick={() => void share(tune.title, tune.id).then(setCopied)}
        >
          {copied ? 'Link copied' : 'Share the link'}
        </button>
      </div>
      <Report id={tune.id} />
    </main>
  );
}

function Report({ id }: { id: string }) {
  const { user } = useAccount();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [state, setState] = useState<'asking' | 'sending' | 'sent' | 'failed'>(
    'asking'
  );
  if (state === 'sent') return <p role="status">Thanks. We’ll take a look.</p>;
  if (!open)
    return (
      <button className={styles.quietButton} onClick={() => setOpen(true)}>
        Something wrong with this?
      </button>
    );
  if (!user)
    return (
      <p>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/account">Sign in</a> to report it, so we can tell reports from
        spam.
      </p>
    );
  return (
    <form
      className={styles.panel}
      onSubmit={async (e) => {
        e.preventDefault();
        setState('sending');
        try {
          await (await openLibrary())?.report(id, user.uid, reason.trim());
          setState('sent');
        } catch (err) {
          // one report each: a second is refused, and the first still stands
          const again = (err as { code?: string }).code === 'permission-denied';
          setState(again ? 'sent' : 'failed');
        }
      }}
    >
      <label htmlFor="report-reason">What’s wrong?</label>
      <textarea
        id="report-reason"
        rows={3}
        maxLength={500}
        required
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <div className={styles.row}>
        <button className={styles.primary} disabled={state === 'sending'}>
          {state === 'sending' ? 'Sending' : 'Send'}
        </button>
      </div>
      {state === 'failed' && (
        <p role="alert" className={styles.error}>
          That didn’t send. Try again.
        </p>
      )}
    </form>
  );
}
