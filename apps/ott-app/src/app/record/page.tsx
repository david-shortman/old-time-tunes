'use client';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FIDDLE_TUNINGS, type TuneSummary } from '@ot-tunes/library';
import {
  formatDuration,
  getDrafts,
  getRepository,
  spokenTime,
} from '../lib/repository';
import { CHUNK_MS, draftLock, useRecorder, type Take } from './use-recorder';
import styles from './record.module.css';

const TUNING_KEY = 'ott-tuning';
const short = (tuning: string) => tuning.split(' ')[0];

/** Record, keep, name. The take is saved the moment it stops; a name can come any time after. */
export default function RecordPage() {
  return (
    <Suspense fallback={null}>
      <Recorder />
    </Suspense>
  );
}

function Recorder() {
  const repo = getRepository();
  const drafts = getDrafts();
  const router = useRouter();
  const openId = useSearchParams().get('id');
  const [tuning, setTuning] = useState<string>(FIDDLE_TUNINGS[0]);
  const [tunes, setTunes] = useState<TuneSummary[]>([]);
  const [kept, setKept] = useState<TuneSummary | null>(null);
  const [cutShort, setCutShort] = useState(false);
  const [silent, setSilent] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const reload = useCallback(
    () =>
      repo
        .list()
        .then(setTunes)
        .catch((e: Error) => setMessage(e.message)),
    [repo]
  );

  const keep = useCallback(
    async (
      take: Omit<Take, 'draftId' | 'cutShort' | 'silent'>,
      tunedTo?: string
    ) => {
      const ext = take.audio.type.includes('mp4') ? 'm4a' : 'webm';
      return repo.create({
        title: '',
        status: 'toName',
        recordedAt: take.startedAt,
        aka: [],
        instrument: 'fiddle',
        key: '',
        tuning: tunedTo,
        tags: [],
        durationSeconds: take.seconds,
        transcription: [],
        audio: take.audio,
        fileName: `${take.startedAt.slice(0, 19).replace(/:/g, '-')}.${ext}`,
      });
    },
    [repo]
  );

  const rec = useRecorder(drafts, async (take) => {
    const saved = await keep(take, tuning);
    setCutShort(take.cutShort);
    setSilent(take.silent);
    setKept(saved);
    void reload();
  });

  useEffect(() => {
    const last = window.localStorage.getItem(TUNING_KEY);
    if (last && (FIDDLE_TUNINGS as readonly string[]).includes(last))
      setTuning(last);
    void navigator.storage?.persist?.().catch(() => undefined);
    void reload();
  }, [reload]);

  // Takes the phone killed before they could finish: keep whatever reached the disk.
  const recovering = useRef(false);
  useEffect(() => {
    if (recovering.current || !repo.available) return;
    recovering.current = true;
    const rescue = async () => {
      let found = 0;
      for (const d of await drafts.list()) {
        const save = async (lock: Lock | null) => {
          if (!lock) return; // still being recorded in another tab
          const got = await drafts.assemble(d.id);
          if (got) {
            await keep(
              {
                audio: got.audio,
                seconds: (got.pieces * CHUNK_MS) / 1000,
                startedAt: d.startedAt,
              },
              d.tuning
            );
            found++;
          }
          await drafts.discard(d.id);
        };
        if (navigator.locks)
          await navigator.locks.request(
            draftLock(d.id),
            { ifAvailable: true },
            save
          );
      }
      if (found) {
        setMessage(
          found === 1
            ? 'A recording got interrupted last time. We kept what was saved.'
            : `${found} recordings got interrupted. We kept what was saved.`
        );
        void reload();
      }
    };
    rescue().catch((e: Error) => setMessage(e.message));
  }, [drafts, keep, reload, repo]);

  // Coming back to name one later
  useEffect(() => {
    if (!openId) {
      setKept(null);
      return;
    }
    repo
      .get(openId)
      .then((t) => (t ? setKept(t) : setMessage('That recording is gone.')))
      .catch((e: Error) => setMessage(e.message));
  }, [openId, repo]);

  const again = () => {
    if (rec.justEnded()) return;
    setKept(null);
    setSilent(false);
    setCutShort(false);
    setMessage(null);
    if (openId) router.replace('/record');
    void rec.start(tuning);
  };

  if (rec.status === 'recording')
    return (
      <main data-full className={`${styles.screen} ${styles.stage}`}>
        <p className={styles.live}>
          <span className={styles.dot} aria-hidden />
          Recording
        </p>
        <p className={styles.clock}>{formatDuration(rec.seconds)}</p>
        <svg
          className={styles.levels}
          viewBox="0 0 358 100"
          role="img"
          aria-label="Sound level"
        >
          {rec.levels.map((v, i) => (
            <line
              key={i}
              x1={4 + i * 10}
              x2={4 + i * 10}
              y1={50 - 3 - v * 44}
              y2={50 + 3 + v * 44}
            />
          ))}
        </svg>
        <p
          role="status"
          className={rec.unheard ? styles.unheard : styles.quiet}
        >
          {rec.unheard
            ? 'We can’t hear anything. Stop, then check the microphone.'
            : 'Saving as you play. Keep this open.'}
        </p>
        <button className={styles.stop} onClick={rec.stop}>
          Stop
        </button>
      </main>
    );

  if (kept)
    return (
      <Kept
        key={kept.id}
        take={kept}
        others={tunes.filter((t) => t.id !== kept.id)}
        cutShort={cutShort}
        silent={silent}
        again={again}
        later={() => {
          if (rec.justEnded()) return;
          setSilent(false);
          setKept(null);
          setCutShort(false);
          if (openId) router.push('/');
          else setMessage('Saved. It’s waiting under Tunes.');
        }}
        named={(id) => router.push(`/tune?id=${id}`)}
      />
    );

  const busy = rec.status !== 'idle';
  const waiting = tunes.filter((t) => t.status === 'toName').length;
  return (
    <main className={`${styles.screen} ${styles.ready}`}>
      <h1>Ready when you are</h1>
      <fieldset className={styles.tunings}>
        <legend>How are you tuned?</legend>
        {FIDDLE_TUNINGS.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tuning === t}
            onClick={() => {
              setTuning(t);
              window.localStorage.setItem(TUNING_KEY, t);
            }}
          >
            {short(t)}
          </button>
        ))}
      </fieldset>
      <div role="status" className={styles.messages}>
        {rec.error && <p className={styles.problem}>{rec.error}</p>}
        {message && !rec.error && <p>{message}</p>}
      </div>
      <div className={styles.center}>
        <p>Say its name, then play.</p>
        <button
          className={styles.record}
          disabled={busy}
          onClick={() => {
            setMessage(null);
            void rec.start(tuning);
          }}
        >
          {rec.status === 'saving' ? 'Saving' : 'Record'}
        </button>
        <Link href={waiting ? '/' : '/new'}>
          {waiting ? `To name: ${waiting}` : 'Bring in a Voice Memo'}
        </Link>
      </div>
    </main>
  );
}

type KeptProps = {
  take: TuneSummary;
  others: TuneSummary[];
  cutShort: boolean;
  silent: boolean;
  again: () => void;
  later: () => void;
  named: (id: string) => void;
};

function Kept({
  take,
  others,
  cutShort,
  silent,
  again,
  later,
  named,
}: KeptProps) {
  const repo = getRepository();
  const [url, setUrl] = useState<string | null>(null);
  const [name, setName] = useState(take.title);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let made: string | null = null;
    let gone = false;
    repo
      .getAudio(take.id)
      .then((b) => {
        if (!b || gone) return;
        made = URL.createObjectURL(b);
        setUrl(made);
      })
      .catch((e: Error) => setError(e.message));
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [repo, take.id]);

  const save = async (title: string) => {
    if (!title.trim()) return;
    try {
      await repo.update(take.id, { title: title.trim(), status: 'named' });
      named(take.id);
    } catch (e) {
      setError(`Could not save the name: ${(e as Error).message}`);
    }
  };

  const q = name.trim().toLowerCase();
  const matches = [...new Set(others.map((t) => t.title).filter(Boolean))]
    .filter((t) => t.toLowerCase().includes(q) && t.toLowerCase() !== q)
    .slice(0, 4);

  return (
    <main data-full className={styles.screen}>
      <header className={styles.keptHead}>
        <h1>
          {silent ? 'No sound' : cutShort ? 'It stopped early' : 'Got it'}
        </h1>
        <span>
          {spokenTime(take.recordedAt ?? take.createdAt)},{' '}
          {formatDuration(take.durationSeconds)}
        </span>
      </header>
      {silent && (
        <p className={styles.problem}>
          The microphone was on, but it sent only silence. Check it, then try
          another take.
        </p>
      )}
      {cutShort && !silent && (
        <p>
          The phone took the microphone away. Everything up to then is saved.
        </p>
      )}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      {url && <audio controls src={url} className={styles.player} />}
      <form
        className={styles.naming}
        onSubmit={(e) => {
          e.preventDefault();
          void save(name);
        }}
      >
        <label htmlFor="tune-name">What&apos;s it called?</label>
        <div className={styles.nameRow}>
          <input
            id="tune-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="done"
          />
          {q && <button type="submit">Save</button>}
        </div>
        {matches.length > 0 && (
          <ul>
            {matches.map((m) => (
              <li key={m}>
                <button type="button" onClick={() => void save(m)}>
                  {m}
                </button>
              </li>
            ))}
          </ul>
        )}
      </form>
      {error && (
        <p role="alert" className={styles.problem}>
          {error}
        </p>
      )}
      <div className={styles.choices}>
        <button className={styles.outline} onClick={again}>
          Another take
        </button>
        <button className={styles.solid} onClick={later}>
          Name it later
        </button>
      </div>
    </main>
  );
}
