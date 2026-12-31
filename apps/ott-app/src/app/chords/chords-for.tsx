'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { TuneRecord } from '@ot-tunes/library';
import {
  ENOUGH_NOTES,
  capoFor,
  chordName,
  findChords,
  findKey,
  findKeyFromMarks,
  keyName,
  settle,
  readKey,
  sameChord,
  sameKey,
  type KeyGuess,
  type Listened,
  type ModalKey,
} from '@old-time-tunes/ott-react-playback';
import { getRepository, spokenTime } from '../lib/repository';
import { useAwake } from '../lib/use-awake';
import { ListenerProgress, useListener, whyNot } from '../lib/use-listener';
import { stringsOf } from '../tune/how-its-played';
import { BarLines } from './bar-lines';
import { ChartView } from './chart-view';
import { KeyCard } from './key-card';
import { SoundsLike } from './sounds-like';
import { TapAlong } from './tap-along';
import {
  keepChanges,
  keepHeard,
  readChanges,
  readHeard,
  type Changes,
  type Heard,
} from './saved';
import styles from './chords.module.css';

/** The key someone gave this tune. "A modal" is whichever modal A we think likeliest. */
function toldKey(tune: TuneRecord, keys: KeyGuess[]): ModalKey | null {
  if (tune.status === 'toName') return null; // still our own guess
  const modal = readKey(tune.key.replace(/ modal$/, ' dorian'));
  if (!/ modal$/.test(tune.key)) return modal;
  return (
    keys.find((k) => k.key.tonic === modal?.tonic && k.key.mode !== 'major')
      ?.key ?? null
  );
}

/** One recording's key and chart. */
export function ChordsFor({ id }: { id: string }) {
  const [tune, setTune] = useState<TuneRecord | null | undefined>(undefined);
  const [audio, setAudio] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [notes, setNotes] = useState<Heard | null>(null);
  /** the chart came from the saved notes, so nobody has listened for a guitar yet */
  const [tuneOnly, setTuneOnly] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [changes, setChanges] = useState<Changes>({});
  const [unkept, setUnkept] = useState(false);
  const [tapping, setTapping] = useState(false);
  const listener = useListener();
  const { hear, ready } = listener;
  const stayAwake = useAwake();

  useEffect(() => {
    let made: string | null = null;
    let gone = false;
    const repo = getRepository();
    const load = async () => {
      const record = await repo.get(id);
      const sound = record
        ? await repo.getAudio(id).catch(() => undefined)
        : undefined;
      if (gone) return;
      if (record) {
        const before = readHeard(id);
        // notes someone has checked beat ours. As played, not evened out, so they stay with the sound.
        const checked = record.playedTranscription ?? record.transcription;
        const melody = checked.length ? checked : before?.melody;
        if (melody) setNotes({ melody, heard: before?.heard ?? melody });
        setTuneOnly(!before);
        setChanges(readChanges(id));
      }
      if (sound) {
        made = URL.createObjectURL(sound);
        setAudio(sound);
        setUrl(made);
      }
      setTune(record ?? null);
    };
    load().catch((e: Error) => {
      if (gone) return;
      setProblem(e.message);
      setTune(null);
    });
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);

  const started = useRef(false);
  const find = useCallback(async () => {
    if (started.current || !tune || !audio) return;
    started.current = true;
    setProblem(null);
    try {
      const result = await hear(
        audio,
        tune.tuning ? stringsOf(tune)?.map((s) => s.pitch) : null
      );
      const checked = tune.playedTranscription ?? tune.transcription;
      keepHeard(id, { melody: result.notes, heard: result.heard });
      setNotes({
        melody: checked.length ? checked : result.notes,
        heard: result.heard,
      });
      setTuneOnly(false);
    } catch (e) {
      setProblem(whyNot(e as Error));
    } finally {
      started.current = false;
    }
  }, [hear, audio, tune, id]);

  // already have what it needs: no reason to ask
  const tried = useRef(false);
  useEffect(() => {
    if (!ready || tried.current || notes || !audio) return;
    tried.current = true;
    void find();
  }, [ready, find, notes, audio]);

  const [heard, setHeard] = useState<Listened | null>(null);
  const [settling, setSettling] = useState(false);
  useEffect(() => {
    setHeard(null);
    if (!notes || notes.melody.length < ENOUGH_NOTES) return;
    let gone = false;
    setSettling(true);
    settle(
      notes.melody,
      notes.heard,
      () => new Promise((next) => setTimeout(next, 0))
    )
      .then((l) => !gone && setHeard(l))
      .catch((e: Error) => !gone && setProblem(e.message))
      .finally(() => !gone && setSettling(false));
    return () => {
      gone = true;
      setSettling(false);
    };
  }, [notes]);
  const guessed = useMemo(
    () => (heard ? findKey(heard, changes.layout) : null),
    [heard, changes.layout]
  );
  // what someone tapped beats what we worked out
  const tapped = useMemo(
    () =>
      heard && guessed && changes.marks
        ? findKeyFromMarks(heard, changes.marks, guessed.layout)
        : null,
    [heard, guessed, changes.marks]
  );
  const found = tapped ?? guessed;
  const told = useMemo(
    () => (tune && found ? toldKey(tune, found.keys) : null),
    [tune, found]
  );
  const key = changes.key ?? told ?? found?.keys[0].key ?? null;
  const chart = useMemo(
    () =>
      heard && found && key
        ? findChords(heard, found.layout, key, changes.chords)
        : null,
    [heard, found, key, changes.chords]
  );

  const change = (patch: Partial<Changes>) => {
    const next = { ...changes, ...patch };
    setChanges(next);
    setUnkept(!keepChanges(id, next));
  };

  if (tune === undefined) return <main className={styles.page} />;
  if (tune === null)
    return (
      <main className={styles.page}>
        <h1>Key and chords</h1>
        <p role="alert">{problem ?? 'That recording isn’t on this device.'}</p>
        <Link href="/chords">Choose another tune</Link>
      </main>
    );

  if (tapping && url)
    return (
      <TapAlong
        title={tune.title || spokenTime(tune.recordedAt ?? tune.createdAt)}
        link={`${window.location.origin}/tune?id=${id}`}
        url={url}
        marks={changes.marks ?? []}
        onChange={(marks) => change({ marks })}
        onDone={() => setTapping(false)}
      />
    );

  const listening = listener.downloading || listener.listening !== null;
  const busy = listening || settling;
  const used = chart
    ? chart.parts
        .flatMap((p) => p.cells.map((c) => c.chord))
        .filter((c, i, all) => all.findIndex((d) => sameChord(c, d)) === i)
    : [];
  const capo = key && capoFor(key);

  return (
    <main className={styles.page} onPointerDownCapture={stayAwake}>
      <header className={styles.head}>
        <Link href="/chords">Another tune</Link>
        <h1>{tune.title || 'Key and chords'}</h1>
        {!tune.title && (
          <p className={styles.quiet}>
            {spokenTime(tune.recordedAt ?? tune.createdAt)}.{' '}
            <Link href={`/name?id=${id}`}>Give it a name</Link>
          </p>
        )}
      </header>

      {(busy || !chart) && (
        <section className={styles.card}>
          <h2>{busy ? 'Finding the key and chords' : 'Listen to this one'}</h2>
          {settling && !listening ? (
            <p role="status">Working out the bars and parts…</p>
          ) : (
            <ListenerProgress listener={listener} />
          )}
          {!busy && (
            <>
              {problem ? (
                <p role="alert">{problem}</p>
              ) : notes ? (
                <p role="alert">
                  We couldn’t make out enough notes. A longer take, closer to
                  the fiddle, would help.
                </p>
              ) : audio ? (
                <p>
                  It happens on this device, and nothing is sent anywhere.
                  {!ready &&
                    ` The first time needs a ${listener.downloadSize} download.`}
                </p>
              ) : (
                <p>The sound isn’t on this device yet.</p>
              )}
              {audio && (
                <button className={styles.main} onClick={() => void find()}>
                  {problem || notes ? 'Try again' : 'Find the key and chords'}
                </button>
              )}
            </>
          )}
          {!chart && url && (
            // eslint-disable-next-line jsx-a11y/media-has-caption
            <audio controls src={url} />
          )}
        </section>
      )}

      {chart && found && heard && key && capo && (
        <>
          <SoundsLike id={id} title={tune.title} heard={heard} />
          <KeyCard
            chosen={key}
            by={changes.key ? 'hand' : told ? 'library' : 'us'}
            heard={found.keys}
            melody={heard.melody}
            onChoose={(k) =>
              change({
                key:
                  // back to what it would be anyway: nothing to remember
                  k && sameKey(k, told ?? found.keys[0].key) ? undefined : k,
              })
            }
          />
          <ChartView
            chart={chart}
            tuneKey={key}
            url={url}
            byHand={changes.chords ?? []}
            onChange={(chords) => change({ chords })}
          />
          {unkept && (
            <p role="alert" className={styles.problem}>
              This device wouldn’t keep that change. It’ll be gone when you
              leave.
            </p>
          )}
          <section className={styles.card}>
            <h2>{capo.fret ? `Capo ${capo.fret}` : 'No capo needed'}</h2>
            <p>
              {capo.fret
                ? `Play as if it’s in ${keyName(capo.shapes)}: `
                : 'These are all easy open shapes, or near them: '}
              {used
                .map((c) =>
                  capo.fret
                    ? `${chordName(capo.shapes, {
                        ...c,
                        root: c.root - capo.fret,
                      })} for ${chordName(key, c)}`
                    : chordName(key, c)
                )
                .join(', ')}
              .
            </p>
          </section>
          {tuneOnly && audio && !busy && (
            <section className={styles.card}>
              <h2>Is there a guitar or banjo on it?</h2>
              <p>
                This chart comes from the tune alone. If someone’s backing it
                up, we can listen for their chords too.
                {!ready && ` It needs a ${listener.downloadSize} download.`}
              </p>
              {problem && <p role="alert">{problem}</p>}
              <button className={styles.outline} onClick={() => void find()}>
                Listen for backup
              </button>
            </section>
          )}
          {url && (
            <section className={styles.card}>
              <h2>
                {tapped ? 'You tapped the parts' : 'Do the parts look off?'}
              </h2>
              <p>
                {tapped
                  ? 'The bars and parts above come from your taps.'
                  : 'Play it back and tap where the bars and parts start. The chart follows what you tap.'}
              </p>
              <button
                className={styles.outline}
                onClick={() => {
                  setTapping(true);
                  window.scrollTo(0, 0);
                }}
              >
                {changes.marks?.length ? 'Tap some more' : 'Tap along'}
              </button>
            </section>
          )}
          {!tapped && (
            <BarLines
              layout={found.layout}
              choice={changes.layout}
              onChange={(layout) => change({ layout })}
            />
          )}
          <p className={styles.quiet}>
            What you change here stays on this device.{' '}
            <Link href={`/tune?id=${id}`}>Learn it note by note</Link>
          </p>
        </>
      )}
    </main>
  );
}
