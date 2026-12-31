'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { OTTNote } from '@ot-tunes/notes';
import { sameTune, type TuneRecord } from '@ot-tunes/library';
import {
  ALL_KEYS,
  OttReactPlayback,
  StepPlayer,
} from '@old-time-tunes/ott-react-playback';
import {
  formatDuration,
  getRepository,
  relativeDate,
  spokenTime,
} from '../lib/repository';
import {
  TuneForm,
  emptyDetails,
  splitList,
  type TuneDetails,
} from '../tune-form';
import { useLibrary } from '../lib/use-library';
import { NoteFinder } from '../lib/note-finder';
import { PublicTune } from './public-tune';
import { useAwake } from '../lib/use-awake';
import { spellingKey, stringsOf } from './how-its-played';
import { keepPlace, placeIn } from './place';
import { WhoCanHear } from './who-can-hear';
import styles from './tune.module.css';

type SaveState = 'saved' | 'saving' | 'dirty' | 'error';

/** One tune: follow along, break it down, fix notes, edit details. Edits save to the library. */
export default function TunePage() {
  return (
    <Suspense
      fallback={
        <main className={styles.page}>
          <p className={styles.muted}>Loading…</p>
        </main>
      }
    >
      <TuneView />
    </Suspense>
  );
}

function TuneView() {
  const id = useSearchParams().get('id') ?? '';
  const router = useRouter();
  const repo = getRepository();
  const [tune, setTune] = useState<TuneRecord | null | undefined>(undefined);
  const { recordings } = useLibrary();
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audio, setAudio] = useState<Blob | null>(null);
  const [fullEditor, setFullEditor] = useState(false);
  const [again, setAgain] = useState(false);
  const stayAwake = useAwake();
  const [noSound, setNoSound] = useState(false);
  const [editing, setEditing] = useState(false);
  const [details, setDetails] = useState<TuneDetails>(emptyDetails());
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<{
    transcription?: OTTNote[];
    playedTranscription?: OTTNote[];
    grid?: TuneRecord['grid'];
  }>({});
  const timer = useRef<number>();

  useEffect(() => {
    let url: string | null = null;
    repo
      .get(id)
      .then(async (rec) => {
        // the recording is worth showing even when its sound can't be fetched
        const blob = rec
          ? await repo.getAudio(id).catch(() => undefined)
          : undefined;
        setNoSound(!blob);
        setTune(rec ?? null);
        if (rec) {
          setDetails(
            emptyDetails({
              title: rec.title,
              aka: rec.aka.join(', '),
              instrument: rec.instrument,
              key: rec.key,
              tuning: rec.tuning ?? '',
              performer: rec.performer ?? '',
              source: rec.source ?? '',
              tags: rec.tags.join(', '),
              notes: rec.notes ?? '',
            })
          );
        }
        if (blob) {
          url = URL.createObjectURL(blob);
          setAudioUrl(url);
          setAudio(blob);
        }
      })
      .catch((e: Error) => setError(e.message));
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  /** Note and grid edits save a moment after the last change. */
  const queueSave = (patch: {
    transcription?: OTTNote[];
    playedTranscription?: OTTNote[];
    grid?: TuneRecord['grid'];
  }) => {
    pending.current = { ...pending.current, ...patch };
    setSaveState('dirty');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      const p = pending.current;
      pending.current = {};
      setSaveState('saving');
      try {
        const next = await repo.update(id, p);
        setTune((t) =>
          t ? { ...t, ...next, transcription: t.transcription } : next
        );
        setSaveState('saved');
      } catch (e) {
        setError(`Could not save: ${(e as Error).message}`);
        setSaveState('error');
      }
    }, 800);
  };

  const saveDetails = async () => {
    if (!details.title.trim()) return;
    setSaveState('saving');
    try {
      const next = await repo.update(id, {
        title: details.title.trim(),
        aka: splitList(details.aka),
        instrument: details.instrument,
        key: details.key.trim() || 'unknown',
        tuning: details.tuning.trim() || undefined,
        performer: details.performer.trim() || undefined,
        source: details.source.trim() || undefined,
        tags: splitList(details.tags),
        notes: details.notes.trim() || undefined,
      });
      setTune(next);
      setEditing(false);
      setSaveState('saved');
    } catch (e) {
      setError(`Could not save: ${(e as Error).message}`);
      setSaveState('error');
    }
  };

  const remove = async () => {
    if (
      !tune ||
      !window.confirm(
        `Remove ${
          tune.title ? `“${tune.title}”` : 'this one'
        }? The recording goes too.`
      )
    )
      return;
    await repo.remove(id);
    router.push('/mine');
  };

  if (tune === undefined)
    return (
      <main className={styles.page}>
        {error ? (
          <p className={styles.error}>{error}</p>
        ) : (
          <p className={styles.muted}>Loading…</p>
        )}
      </main>
    );
  // not in this person's library: maybe it's somebody's public recording
  if (tune === null) return <PublicTune id={id} />;

  const others = (recordings ?? []).filter(
    (r) => r.id !== id && r.title && sameTune(r.title, tune.title)
  );

  return (
    <main className={`${styles.page} ${fullEditor ? styles.wide : ''}`}>
      <nav className={styles.crumbs}>
        <Link href="/mine">Your tunes</Link>
      </nav>

      <header className={styles.header}>
        <div>
          <h1>{tune.title || 'Not named yet'}</h1>
          {tune.aka.length > 0 && (
            <p className={styles.aka}>also known as {tune.aka.join(', ')}</p>
          )}
          <p className={styles.meta}>
            {[tune.instrument, tune.status !== 'toName' && tune.key]
              .filter(Boolean)
              .join(' · ')}
            {tune.tuning ? ` · ${tune.tuning}` : ''}
            {tune.performer ? ` · played by ${tune.performer}` : ''} ·{' '}
            {formatDuration(tune.durationSeconds)}
          </p>
          {tune.status === 'toName' && (
            <Link href={`/name?id=${id}`}>Give it a name</Link>
          )}
          {tune.source && <p className={styles.muted}>From: {tune.source}</p>}
          {tune.tags.length > 0 && (
            <p className={styles.tags}>
              {tune.tags.map((g) => (
                <span key={g} className={styles.tag}>
                  {g}
                </span>
              ))}
            </p>
          )}
        </div>
      </header>

      {tune.notes && (
        <section className={styles.learnerNotes}>
          <h2>Notes for learners</h2>
          <p>{tune.notes}</p>
        </section>
      )}

      {error && <p className={styles.error}>{error}</p>}

      <p>
        <Link href={`/chords?id=${id}`}>Key and chords</Link>
      </p>

      {!audio || !audioUrl ? (
        <p className={styles.muted}>
          {noSound
            ? 'The sound isn’t on this device yet.'
            : 'Loading the sound…'}
        </p>
      ) : fullEditor ? (
        <>
          <button
            className={styles.quietButton}
            onClick={() => setFullEditor(false)}
          >
            Back to one note at a time
          </button>
          <OttReactPlayback
            title={undefined}
            subtitle="Changes save by themselves"
            audioUrl={audioUrl}
            notes={tune.transcription}
            playedNotes={tune.playedTranscription}
            autoFit={false}
            strings={stringsOf(tune)}
            fileName={tune.title.replace(/[^\w]+/g, '-').toLowerCase()}
            initialGrid={tune.grid}
            onNotesChange={(active, st) => {
              setTune((t) => (t ? { ...t, transcription: active } : t));
              queueSave({
                transcription: active,
                playedTranscription:
                  st.view === 'fitted' && st.fitted ? st.played : undefined,
              });
            }}
            onGridChange={(grid) => queueSave({ grid })}
          />
        </>
      ) : (
        <>
          {tune.transcription.length === 0 || again ? (
            <>
              <section className={styles.whole}>
                <h2>The whole recording</h2>
                {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                <audio controls src={audioUrl} />
              </section>
              <NoteFinder
                tune={tune}
                audio={audio}
                onFound={(next) => {
                  keepPlace(id, 0);
                  setTune(next);
                  setAgain(false);
                }}
              />
            </>
          ) : (
            <>
              <div onPointerDownCapture={stayAwake}>
                <StepPlayer
                  notes={tune.transcription}
                  audioUrl={audioUrl}
                  tuneKey={spellingKey(tune)}
                  strings={stringsOf(tune)}
                  tempo={tune.grid}
                  startAtNote={placeIn(id)}
                  onMove={(n) => keepPlace(id, n)}
                  onNotesChange={(notes) => {
                    setTune((t) => (t ? { ...t, transcription: notes } : t));
                    queueSave({ transcription: notes });
                  }}
                />
              </div>
              <section className={styles.whole}>
                <h2>The whole recording</h2>
                {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                <audio controls src={audioUrl} />
              </section>
            </>
          )}
        </>
      )}

      <WhoCanHear
        tune={tune}
        onChange={(next) =>
          setTune((t) => (t ? { ...t, visibility: next.visibility } : t))
        }
      />

      {others.length > 0 && (
        <section className={styles.others}>
          <h2>Other recordings of this tune</h2>
          <ul>
            {others.map((r) => (
              <li key={r.id}>
                <Link href={`/tune?id=${r.id}`}>
                  <span>
                    {spokenTime(r.recordedAt ?? r.createdAt)}
                    <small>
                      {[
                        r.key,
                        r.tuning,
                        r.performer,
                        r.source && `From: ${r.source}`,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </small>
                  </span>
                  <span>{formatDuration(r.durationSeconds)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={styles.keeping}>
        <div className={styles.row}>
          <button
            className={styles.secondary}
            onClick={() => setEditing((e) => !e)}
          >
            {editing ? 'Close details' : 'Edit details'}
          </button>
          {tune.transcription.length > 0 && !fullEditor && (
            <button
              className={styles.secondary}
              onClick={() => {
                setFullEditor(true);
                window.scrollTo(0, 0);
              }}
            >
              Full note editor
            </button>
          )}
          {tune.transcription.length > 0 && audio && !again && (
            <button
              className={styles.secondary}
              onClick={() => {
                if (
                  !window.confirm(
                    'Listen again and work out the notes from scratch? Any notes you’ve fixed will be replaced.'
                  )
                )
                  return;
                setFullEditor(false);
                setAgain(true);
                window.scrollTo(0, 0);
              }}
            >
              Work out the notes again
            </button>
          )}
          <button className={styles.danger} onClick={() => void remove()}>
            Remove
          </button>
        </div>
        {editing && (
          <section className={styles.panel}>
            <TuneForm
              value={details}
              onChange={setDetails}
              keyOptions={ALL_KEYS.map((k) => k.name)}
            />
            <div className={styles.row}>
              <button
                className={styles.primary}
                onClick={() => void saveDetails()}
                disabled={!details.title.trim()}
              >
                Save details
              </button>
              <button
                className={styles.secondary}
                onClick={() => setEditing(false)}
              >
                Cancel
              </button>
            </div>
          </section>
        )}

        <p className={styles.saveState} aria-live="polite">
          {saveState === 'saved' && `Saved ${relativeDate(tune.updatedAt)}`}
          {saveState === 'dirty' && 'Not saved yet'}
          {saveState === 'saving' && 'Saving'}
          {saveState === 'error' && 'That didn’t save'}
        </p>
      </section>
    </main>
  );
}
