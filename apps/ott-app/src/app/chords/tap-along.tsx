import { useEffect, useRef, useState } from 'react';
import {
  addMark,
  marksAsText,
  type Mark,
  type MarkKind,
} from '@old-time-tunes/ott-react-playback';
import { formatDuration } from '../lib/repository';
import { useAwake } from '../lib/use-awake';
import styles from './tap.module.css';

type Props = {
  title: string;
  link: string;
  url: string;
  marks: Mark[];
  onChange: (marks: Mark[]) => void;
  onDone: () => void;
};

const PARTS: MarkKind[] = ['A', 'B', 'C'];
const FLASH_MS = 180;

/** Play it back and tap: the top for the first beat of a bar, the bottom when a part starts. */
export function TapAlong({ title, link, url, marks, onChange, onDone }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(0);
  const [length, setLength] = useState(0);
  const [lit, setLit] = useState<MarkKind | null>(null);
  const [past, setPast] = useState<Mark[][]>([]);
  const [copied, setCopied] = useState<'no' | 'yes' | 'by hand'>('no');
  const [problem, setProblem] = useState<string | null>(null);
  const light = useRef<number>();
  const stayAwake = useAwake();

  useEffect(() => () => window.clearTimeout(light.current), []);
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      setNow(audio.current?.currentTime ?? 0);
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const change = (next: Mark[]) => {
    setPast((p) => [...p.slice(-200), marks]);
    setCopied('no');
    onChange(next);
  };
  const tap = (kind: MarkKind) => {
    const sound = audio.current;
    if (!sound || sound.paused) return;
    stayAwake();
    change(addMark(marks, { kind, at: sound.currentTime }));
    setLit(kind);
    window.clearTimeout(light.current);
    light.current = window.setTimeout(() => setLit(null), FLASH_MS);
  };
  /** The moment a finger lands counts, not when it lifts. Keys work too. */
  const zone = (kind: MarkKind) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button === 0) tap(kind);
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.repeat || (e.key !== ' ' && e.key !== 'Enter')) return;
      e.preventDefault();
      tap(kind);
    },
  });

  const play = () => {
    const sound = audio.current;
    if (!sound) return;
    if (!sound.paused) return sound.pause();
    stayAwake();
    setProblem(null);
    sound.play().catch(() => setProblem('It wouldn’t play. Try again.'));
  };
  const back = () => {
    const sound = audio.current;
    if (!sound) return;
    sound.currentTime = Math.max(0, sound.currentTime - 5);
    setNow(sound.currentTime);
  };

  const text = `${title}\n${link}\n${marksAsText(marks)}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied('yes');
    } catch {
      setCopied('by hand');
    }
  };
  const count = (part: boolean) =>
    marks.filter((m) => (m.kind !== 'one') === part).length;

  return (
    <main data-full className={styles.tap}>
      <header>
        <button onClick={onDone}>Done</button>
        <h1>{title}</h1>
        <button
          disabled={!past.length}
          onClick={() => {
            onChange(past[past.length - 1]);
            setPast((p) => p.slice(0, -1));
            setCopied('no');
          }}
        >
          Undo
        </button>
      </header>

      <div className={styles.line}>
        <div className={styles.track} aria-hidden>
          {length > 0 &&
            marks.map((m) => (
              <i
                key={`${m.kind}${m.at}`}
                className={m.kind === 'one' ? styles.one : styles.part}
                style={{ left: `${(m.at / length) * 100}%` }}
              >
                {m.kind === 'one' ? '' : m.kind}
              </i>
            ))}
          {length > 0 && <b style={{ left: `${(now / length) * 100}%` }} />}
        </div>
        <p>
          {formatDuration(now)}
          <span>
            {count(false)} {count(false) === 1 ? 'one' : 'ones'}, {count(true)}{' '}
            {count(true) === 1 ? 'part' : 'parts'}
          </span>
        </p>
      </div>

      <div className={styles.zones}>
        <button
          className={`${styles.beat} ${lit === 'one' ? styles.lit : ''}`}
          disabled={!playing}
          {...zone('one')}
        >
          <strong>The one</strong>
          <span>First beat of each bar</span>
        </button>
        <div className={styles.parts} role="group" aria-label="A part starts">
          {PARTS.map((kind) => (
            <button
              key={kind}
              aria-label={`${kind} starts`}
              className={lit === kind ? styles.lit : ''}
              disabled={!playing}
              {...zone(kind)}
            >
              <strong>{kind}</strong>
              <span>starts</span>
            </button>
          ))}
        </div>
        {!playing && (
          <div className={styles.cover}>
            <p>
              Press Play, then tap as it goes. Parts matter most, so skip the
              ones if it’s too much at once. To fix a stretch, go back and tap
              it again.
            </p>
            {marks.length > 0 && (
              <>
                <div className={styles.row}>
                  <button onClick={() => void copy()}>
                    {copied === 'yes' ? 'Copied' : 'Copy marks'}
                  </button>
                  <button onClick={() => change([])}>Clear them all</button>
                </div>
                {copied === 'by hand' && (
                  <textarea
                    readOnly
                    aria-label="Your marks, to copy"
                    value={text}
                    onFocus={(e) => e.target.select()}
                  />
                )}
              </>
            )}
            {problem && <p role="alert">{problem}</p>}
          </div>
        )}
      </div>

      <footer>
        <button onClick={back}>Back 5</button>
        <button className={styles.play} onClick={play}>
          {playing ? 'Pause' : 'Play'}
        </button>
      </footer>
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio
        ref={audio}
        src={url}
        preload="auto"
        onLoadedMetadata={(e) => {
          const { duration } = e.currentTarget;
          if (Number.isFinite(duration)) setLength(duration);
        }}
        onDurationChange={(e) => {
          const { duration } = e.currentTarget;
          if (Number.isFinite(duration)) setLength(duration);
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
    </main>
  );
}
