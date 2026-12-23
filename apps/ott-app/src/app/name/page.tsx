'use client';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ALL_KEYS } from '@old-time-tunes/ott-react-playback';
import {
  FIDDLE_TUNINGS,
  lastTime,
  suggestNames,
  type TuneRecord,
  type TuneSummary,
} from '@ot-tunes/library';
import { formatDuration, getRepository, spokenTime } from '../lib/repository';
import { Player } from '../lib/player';
import { useLibrary, waiting } from '../lib/use-library';
import styles from './name.module.css';

type Patch = Partial<
  Pick<TuneRecord, 'title' | 'status' | 'key' | 'tuning' | 'source'>
>;
type Done = { title: string; id: string; before: Patch };

const KEYS = ['G major', 'D major', 'A major', 'C major', 'A modal'];
const FROM = ['A jam', 'A friend', 'A record', 'A book', 'Made it up'];
const short = (t: string) => t.split(' ')[0];
const nickname = (t: string) => /\((.+)\)/.exec(t)?.[1] ?? '';

/** The pile of unnamed recordings, one question at a time. Every answer saves as it is given. */
export default function NamePage() {
  return (
    <Suspense fallback={null}>
      <Pile />
    </Suspense>
  );
}

function Pile() {
  const router = useRouter();
  const asked = useSearchParams().get('id');
  const { recordings, error } = useLibrary();
  const [skipped, setSkipped] = useState<string[]>([]);
  const [current, setCurrent] = useState<string | null>(asked);
  const [done, setDone] = useState<Done | null>(null);
  // undone: ask about it again from the top, whatever the list has caught up to
  const [undone, setUndone] = useState<Done | null>(null);

  const pile = useMemo(() => {
    const all = waiting(recordings ?? []);
    // "not sure" sends one to the back
    return [
      ...all.filter((r) => !skipped.includes(r.id)),
      ...all.filter((r) => skipped.includes(r.id)),
    ];
  }, [recordings, skipped]);

  if (error)
    return (
      <main className={styles.page}>
        <p>{error}</p>
      </main>
    );
  if (!recordings) return <main className={styles.page} />;
  const take = recordings.find((r) => r.id === current) ?? pile[0];

  const redo = take && undone?.id === take.id ? undone.before : undefined;

  return (
    <main className={styles.page}>
      {take ? (
        <Questions
          key={redo ? `${take.id}-again` : take.id}
          before={redo}
          take={take}
          library={recordings}
          left={pile.length}
          onStart={() => {
            setCurrent(take.id); // stay on it once it has a name and leaves the pile
            setDone(null);
          }}
          onSkip={() => {
            setUndone(null);
            setSkipped((s) => [...s.filter((id) => id !== take.id), take.id]);
            setCurrent(null);
          }}
          onDone={(d) => {
            setDone(d);
            setUndone(null);
            setCurrent(null);
            // came from a take just recorded: back to recording
            if (asked === take.id)
              router.replace(
                `/record?named=${encodeURIComponent(d.title)}&id=${d.id}`
              );
          }}
        />
      ) : (
        <>
          <h1>Everything has a name</h1>
          <p>New recordings wait here until you tell us what they are.</p>
          <Link href="/mine" className={styles.main}>
            See the tunes
          </Link>
        </>
      )}
      {done && (
        <div role="status" className={styles.toast}>
          <span>{done.title} is in your tunes</span>
          <button
            onClick={async () => {
              await getRepository().update(done.id, done.before);
              setUndone(done);
              setCurrent(done.id);
              setDone(null);
            }}
          >
            Undo
          </button>
        </div>
      )}
    </main>
  );
}

type Props = {
  take: TuneSummary;
  /** set when starting over after Undo: how it was before any answers */
  before?: Patch;
  library: TuneSummary[];
  left: number;
  onStart: () => void;
  onSkip: () => void;
  onDone: (d: Done) => void;
};

function Questions({
  take,
  before: asWas,
  library,
  left,
  onStart,
  onSkip,
  onDone,
}: Props) {
  const [title, setTitle] = useState(asWas ? '' : take.title);
  const [step, setStep] = useState(title ? 1 : 0);
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  // how it was before any answers, for Undo
  const before = useRef<Patch>(
    asWas ?? {
      title: '',
      status: 'toName',
      key: take.key,
      tuning: take.tuning,
      source: take.source,
    }
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current) heading.current?.focus(); // so a screen reader hears the next question
    moved.current = true;
  }, [step]);

  const last = useMemo(
    () => lastTime(library, title, take.id),
    [library, title, take.id]
  );
  const sources = useMemo(() => {
    const mine = library
      .filter((r) => r.source && r.source.length <= 30)
      .map((r) => r.source as string);
    return [...new Set([...mine, ...FROM])].slice(0, 6);
  }, [library]);

  const answer = async (patch: Patch) => {
    setProblem(null);
    if (step === 0) onStart();
    try {
      await getRepository().update(take.id, patch);
    } catch (e) {
      setProblem(`That didn’t save: ${(e as Error).message}`);
      return;
    }
    setTyped('');
    if (step < 3) setStep(step + 1);
    else finish();
  };
  const finish = () => onDone({ title, id: take.id, before: before.current });
  const name = (chosen: string) => {
    if (!chosen.trim()) return;
    setTitle(chosen.trim());
    void answer({ title: chosen.trim(), status: 'named' });
  };

  const guessedKey = take.key || last?.key;
  const keys =
    guessedKey && guessedKey !== 'unknown' && !KEYS.includes(guessedKey)
      ? [guessedKey, ...KEYS.slice(0, 4)]
      : KEYS;
  const names = suggestNames(
    library.filter((r) => r.id !== take.id),
    typed
  );
  const exact = names.some(
    (n) => n.title.toLowerCase() === typed.trim().toLowerCase()
  );

  return (
    <>
      <p className={styles.about}>
        <span>
          {spokenTime(take.recordedAt ?? take.createdAt)},{' '}
          {formatDuration(take.durationSeconds)}
        </span>
        {left > 1 && step === 0 && <span>{left} to name</span>}
      </p>
      <Player id={take.id} className={styles.player} />
      {step > 0 && (
        <p className={styles.named}>
          <strong>{title}</strong>
          <button onClick={() => setStep(0)}>Change</button>
        </p>
      )}
      <h1 ref={heading} tabIndex={-1}>
        {
          [
            'What’s this one called?',
            'What key is it in?',
            'How were you tuned?',
            'Where’d you learn it?',
          ][step]
        }
      </h1>

      {step === 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            name(typed);
          }}
        >
          <input
            aria-label="Tune name"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Start typing"
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="done"
          />
          <ul>
            {names.map((n) => (
              <li key={n.title}>
                <button type="button" onClick={() => name(n.title)}>
                  <span>{n.title}</span>
                  <small>
                    {n.count === 0
                      ? ''
                      : n.count === 1
                      ? '1 recording'
                      : `${n.count} recordings`}
                  </small>
                </button>
              </li>
            ))}
            {typed.trim() && !exact && (
              <li>
                <button type="submit">
                  <span>{typed.trim()}</span>
                  <small>use this name</small>
                </button>
              </li>
            )}
          </ul>
        </form>
      )}

      {step === 1 && (
        <div className={styles.choices}>
          {keys.map((k) => (
            <button
              key={k}
              className={k === guessedKey ? styles.guess : ''}
              onClick={() => void answer({ key: k })}
            >
              {k.replace(' major', '')}
              {k === guessedKey ? (
                <small>
                  {take.key ? 'what we heard' : 'same as last time'}
                </small>
              ) : (
                k === 'A modal' && <small>neither major nor minor</small>
              )}
            </button>
          ))}
          <label className={styles.other}>
            Another key
            <select
              value=""
              onChange={(e) =>
                e.target.value && void answer({ key: e.target.value })
              }
            >
              <option value="">Choose</option>
              {[
                ...ALL_KEYS.map((k) => k.name),
                'G modal',
                'D modal',
                'E modal',
              ].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
        </div>
      )}

      {step === 2 && (
        <div className={styles.choices}>
          {FIDDLE_TUNINGS.map((t) => (
            <button
              key={t}
              className={t === take.tuning ? styles.guess : ''}
              onClick={() => void answer({ tuning: t })}
            >
              {short(t)}
              <small>
                {t === take.tuning ? 'set when you recorded' : nickname(t)}
              </small>
            </button>
          ))}
        </div>
      )}

      {step === 3 && (
        <>
          <div className={styles.choices}>
            {sources.map((s) => (
              <button key={s} onClick={() => void answer({ source: s })}>
                {s}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (typed.trim()) void answer({ source: typed.trim() });
            }}
            className={styles.inline}
          >
            <input
              aria-label="Someone or somewhere else"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="Someone or somewhere else"
              autoComplete="off"
              enterKeyHint="done"
            />
            {typed.trim() && <button type="submit">Save</button>}
          </form>
        </>
      )}

      {problem && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
      <button
        className={styles.skip}
        onClick={step === 0 && !title ? onSkip : finish}
      >
        {step === 0 && !title
          ? left > 1
            ? 'Not sure, show me the next one'
            : ''
          : 'That’s enough, save it'}
      </button>
    </>
  );
}
