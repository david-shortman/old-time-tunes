import { useEffect, useMemo, useRef, useState } from 'react';
import type { OTTNote } from '@ot-tunes/notes';
import { Fingerboard } from './fingerboard';
import { STANDARD, violinFingering, type OpenString } from './fingering';
import {
  addAfter,
  describeNote,
  movePitch,
  removeNote,
  splitPhrases,
  startAt,
} from './lesson';
import type { Tempo } from './music';
import {
  hush,
  renderNotes,
  soundNote,
  soundWithSilentSwitchOn,
  putSpeakerAway,
} from './synth';
import styles from './step-player.module.css';

export type StepPlayerProps = {
  notes: ReadonlyArray<OTTNote>;
  /** the recording, for "Play it for me". Without it the notes play in a plain voice. */
  audioUrl?: string | null;
  /** "D major": decides F♯ or G♭ */
  tuneKey?: string;
  tempo?: Tempo;
  /** how it's tuned, lowest string first. Null shows the notes with no fingers. */
  strings?: ReadonlyArray<OpenString> | null;
  /** where they left off, as a note number; and where they are now */
  startAtNote?: number;
  onMove?: (note: number) => void;
  /** Given only to someone who may fix the notes. */
  onNotesChange?: (notes: OTTNote[]) => void;
};

const SPEEDS = [
  { rate: 0.5, label: 'Slow' },
  { rate: 0.75, label: 'Medium' },
  { rate: 1, label: 'Full speed' },
];

/**
 * One note at a time. The learner taps for the next one; nothing moves unless they move it.
 * "Play it for me" is there, slow first, but it's the second choice.
 */
export function StepPlayer({
  notes: given,
  audioUrl,
  tuneKey,
  tempo,
  strings = STANDARD,
  startAtNote = 0,
  onMove,
  onNotesChange,
}: StepPlayerProps) {
  const [notes, setNotes] = useState(() => sorted(given));
  const [index, setIndex] = useState(startAtNote);
  const [resting, setResting] = useState(false); // at the end of a phrase
  const [rate, setRate] = useState(0.5);
  const [playing, setPlaying] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [past, setPast] = useState<OTTNote[][]>([]); // for Undo
  const phrases = useMemo(() => splitPhrases(notes, tempo), [notes, tempo]);

  const i = Math.min(index, notes.length - 1);
  const phrase = Math.max(
    0,
    phrases.findIndex(([a, b]) => i >= a && i <= b)
  );
  const [first, last] = phrases[phrase] ?? [0, 0];
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  useEffect(() => onMoveRef.current?.(first), [first]);
  const note = notes[i];

  const audio = useRef<HTMLAudioElement | null>(null);
  const stopRef = useRef<() => void>(() => undefined);
  const stop = () => stopRef.current();
  useEffect(() => {
    const release = soundWithSilentSwitchOn();
    // one thing sounding at a time: starting any other player on the page stops this one
    const other = (e: Event) => {
      if (e.target === audio.current) return;
      stopRef.current();
      hush();
    };
    document.addEventListener('play', other, true);
    return () => {
      document.removeEventListener('play', other, true);
      stopRef.current();
      putSpeakerAway();
      release();
    };
  }, []);
  const quietOthers = () =>
    document.querySelectorAll('audio').forEach((el) => {
      if (el !== audio.current) el.pause();
    });
  const sound = (midi: number) => {
    quietOthers();
    soundNote(midi);
  };

  if (!note)
    return <p className={styles.none}>There are no notes in this one yet.</p>;

  const go = (to: number, aloud = true) => {
    stop();
    setResting(false);
    setIndex(to);
    if (aloud) sound(notes[to].pitchMidi);
  };
  const next = () => {
    if (i < last) go(i + 1);
    else {
      stop();
      setResting(true);
    }
  };
  const back = () => {
    if (resting) setResting(false);
    else if (i > 0) go(i - 1);
  };

  /** The phrase from the recording, slowed without changing its pitch, with the notes keeping up. */
  const playPhrase = async () => {
    if (playing) return stop();
    hush();
    quietOthers();
    setResting(false);
    setPlaying(true);
    const from = notes[first].startTimeSeconds;
    const end = notes[last].startTimeSeconds + notes[last].durationSeconds;
    const until = Math.min(
      end + 0.15,
      notes[last + 1]?.startTimeSeconds ?? Infinity
    );
    let frame = 0;
    let quiet: () => void = () => undefined;
    let over = false;
    const finish = (reachedEnd: boolean) => {
      if (over) return;
      over = true;
      cancelAnimationFrame(frame);
      quiet();
      stopRef.current = () => undefined;
      setPlaying(false);
      if (reachedEnd) {
        setIndex(last);
        setResting(true);
      }
    };
    stopRef.current = () => finish(false);
    const follow = (now: () => number) => {
      const t = now();
      if (t >= until) return finish(true);
      let at = first;
      while (at < last && notes[at + 1].startTimeSeconds <= t + 0.02) at++;
      setIndex(at);
      frame = requestAnimationFrame(() => follow(now));
    };
    try {
      if (audioUrl && audio.current) {
        const el = audio.current;
        el.preservesPitch = true;
        el.playbackRate = rate;
        el.currentTime = Math.max(0, from - 0.03);
        quiet = () => el.pause();
        await el.play();
        if (over) return el.pause();
        follow(() => el.currentTime);
      } else {
        const bit = notes.slice(first, last + 1).map((n) => ({
          ...n,
          startTimeSeconds: n.startTimeSeconds - from,
        }));
        const ctx = new AudioContext();
        quiet = () => void ctx.close().catch(() => undefined);
        const buffer = await renderNotes(bit, end - from, rate);
        if (over) return;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        const began = ctx.currentTime;
        source.start();
        follow(() => from + (ctx.currentTime - began) * rate);
      }
    } catch {
      finish(false);
    }
  };

  const change = (to: OTTNote[], at: number) => {
    if (!to.length) return;
    setPast((p) => [...p.slice(-19), notes]);
    setNotes(to);
    setIndex(Math.max(0, Math.min(at, to.length - 1)));
    onNotesChange?.(to);
  };
  const undo = () => {
    const was = past[past.length - 1];
    if (!was) return;
    setPast(past.slice(0, -1));
    setNotes(was);
    setIndex(Math.min(i, was.length - 1));
    onNotesChange?.(was);
  };
  const shift = (by: number) => {
    const to = movePitch(notes, i, by);
    change(to, i);
    sound(to[i].pitchMidi);
  };

  const words = describeNote(note.pitchMidi, tuneKey, strings);
  const lastPhrase = phrase === phrases.length - 1;

  return (
    <section
      className={styles.player}
      aria-label="One note at a time"
      onKeyDown={(e) => {
        // the arrows, but not while typing or choosing something
        if ((e.target as HTMLElement).closest('input, select, textarea'))
          return;
        if (e.key === 'ArrowRight') next();
        else if (e.key === 'ArrowLeft') back();
        else return;
        e.preventDefault();
      }}
    >
      {audioUrl && <audio ref={audio} src={audioUrl} preload="auto" />}

      <div className={styles.where}>
        <button
          onClick={() => go(phrases[phrase - 1][0], false)}
          disabled={phrase === 0}
          aria-label="Phrase before"
        >
          ‹
        </button>
        <span>
          Phrase {phrase + 1} of {phrases.length}
        </span>
        <button
          onClick={() => go(phrases[phrase + 1][0], false)}
          disabled={lastPhrase}
          aria-label="Phrase after"
        >
          ›
        </button>
      </div>
      <div className={styles.dots} aria-hidden="true">
        {notes.slice(first, last + 1).map((_, j) => (
          <span
            key={j}
            className={
              first + j < i || resting
                ? styles.done
                : first + j === i
                ? styles.here
                : ''
            }
          />
        ))}
      </div>

      {resting ? (
        <div className={styles.rest} role="status">
          <p className={styles.big}>
            {lastPhrase ? 'That’s the whole tune.' : 'That’s the phrase.'}
          </p>
          <div className={styles.moves}>
            <button className={styles.plain} onClick={() => go(first)}>
              Again
            </button>
            {lastPhrase ? (
              <button className={styles.main} onClick={() => go(0)}>
                From the top
              </button>
            ) : (
              <button
                className={styles.main}
                onClick={() => go(phrases[phrase + 1][0])}
              >
                Next phrase
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <button
            className={styles.card}
            onClick={next}
            aria-label={`${[words.spoken, words.finger]
              .filter(Boolean)
              .join('. ')}${words.hint ? `, ${words.hint}` : ''}. Note ${
              i - first + 1
            } of ${last - first + 1}. Tap for the next note.`}
          >
            {/* a new key for each note, so two the same in a row still show a change */}
            <span key={i} className={styles.note}>
              <span className={styles.letter}>{words.letter}</span>
              <span className={styles.finger}>{words.finger}</span>
              <span className={styles.hint}>{words.hint}</span>
            </span>
            {strings && (
              <Fingerboard
                fingering={violinFingering(note.pitchMidi, strings)}
                strings={strings}
              />
            )}
          </button>
          <div className={styles.moves}>
            <button
              className={styles.plain}
              onClick={back}
              disabled={i === 0 || playing}
            >
              Back
            </button>
            <button
              className={styles.plain}
              onClick={() => {
                stop();
                sound(note.pitchMidi);
              }}
            >
              Hear it
            </button>
            <button className={styles.main} onClick={next}>
              {fixing ? 'Right, next' : 'Next'}
            </button>
          </div>
        </>
      )}

      {fixing && !resting && (
        <div className={styles.fix} role="group" aria-label="Fix this note">
          <p>Is that the note? If not:</p>
          <div>
            <button onClick={() => shift(1)}>Higher</button>
            <button onClick={() => shift(-1)}>Lower</button>
            <button
              onClick={() => change(removeNote(notes, i), i)}
              disabled={notes.length < 2}
            >
              Not a note
            </button>
            <button onClick={() => change(addAfter(notes, i), i + 1)}>
              Missed one after this
            </button>
            {i > 0 && (
              <button onClick={() => change(startAt(notes, i), 0)}>
                The tune starts here
              </button>
            )}
            {past.length > 0 && <button onClick={undo}>Undo</button>}
          </div>
        </div>
      )}

      <div className={styles.listen}>
        <button className={styles.play} onClick={() => void playPhrase()}>
          {playing ? 'Stop' : 'Play this phrase for me'}
        </button>
        <div role="group" aria-label="Speed" className={styles.speeds}>
          {SPEEDS.map((s) => (
            <button
              key={s.rate}
              aria-pressed={rate === s.rate}
              onClick={() => {
                stop();
                setRate(s.rate);
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {onNotesChange && (
        <button className={styles.quiet} onClick={() => setFixing(!fixing)}>
          {fixing ? 'Done checking' : 'Check or fix the notes'}
        </button>
      )}
    </section>
  );
}

const sorted = (notes: ReadonlyArray<OTTNote>) =>
  [...notes].sort((a, b) => a.startTimeSeconds - b.startTimeSeconds);
