'use client';
import { useEffect, useMemo, useRef } from 'react';
import {
  chordName,
  howSure,
  keyName,
  sameChord,
  songSoFar,
  type Cell,
} from '@old-time-tunes/ott-react-playback';
import { useAwake } from '../lib/use-awake';
import { ListenerProgress, useListener } from '../lib/use-listener';
import { useLive } from './use-live';
import styles from './live.module.css';

/** How much of the order played to show: the last time or two through. */
const RECENT = 8;

/** The song filling in as it's played: every part on one page, where it is now, and the chord that's coming. */
export function FollowLive({ onStop }: { onStop: () => void }) {
  const listener = useListener();
  const { status, error, understood, ahead, quiet, newTune } = useLive(
    listener.model
  );
  const stayAwake = useAwake();
  useEffect(() => {
    stayAwake();
    const again = window.setInterval(stayAwake, 60_000); // nobody touches it while they play
    return () => window.clearInterval(again);
  }, [stayAwake]);

  const key = understood?.key;
  const name = (c: Cell['chord']) => (key ? chordName(key.key, c) : '');
  const song = useMemo(
    () =>
      understood &&
      songSoFar(understood.layout, understood.chart, ahead?.place ?? null),
    [understood, ahead?.place]
  );
  const beats = understood ? Math.ceil(understood.layout.barLength / 2) : 4;
  const wait = ahead?.next ? Math.ceil(ahead.next.beats) : 0;
  // however sure it sounds, a key heard for a few seconds isn't settled
  const settled =
    understood &&
    understood.layout.sections.length > 1 &&
    howSure(understood.key.chance) !== 'just a guess';

  // long songs don't fit: keep the bar being played in sight
  const here = useRef<HTMLSpanElement>(null);
  const nowAt = song?.parts
    .map((p) => (p.now === null ? '' : `${p.label}${p.now}`))
    .join('');
  useEffect(() => {
    here.current?.scrollIntoView?.({ block: 'nearest' });
  }, [nowAt]);

  const order = song?.order.filter(Boolean).slice(-RECENT) ?? [];
  const missed = (song?.order.filter(Boolean).length ?? 0) - order.length;

  return (
    <main data-full className={styles.live}>
      <header>
        <div className={styles.top}>
          <p className={styles.key}>
            {key
              ? `${settled ? '' : 'Maybe '}${keyName(key.key)}`
              : 'Listening'}
          </p>
          {order.length > 0 && (
            <ol aria-label="Parts so far" className={styles.order}>
              {missed > 0 && <li aria-hidden>…</li>}
              {order.map((label, i) => (
                <li
                  key={i}
                  aria-current={i === order.length - 1 ? 'true' : undefined}
                >
                  {label}
                </li>
              ))}
            </ol>
          )}
        </div>
        {(error || !understood || quiet) && (
          <p role="status">
            {error ??
              (status === 'starting'
                ? 'Getting ready.'
                : quiet && understood
                ? 'It’s gone quiet.'
                : 'Play a tune, or point it at one. The song fills in as you go.')}
          </p>
        )}
        {!error && <ListenerProgress listener={listener} />}
      </header>

      {understood && (
        <div className={ahead?.known ? styles.known : styles.guess}>
          <strong>{ahead?.chord ? name(ahead.chord) : '·'}</strong>
          <div>
            <div className={styles.beats} aria-hidden>
              {Array.from({ length: beats }, (_, i) => (
                <i key={i} className={ahead?.beat === i ? styles.on : ''} />
              ))}
            </div>
            <p>
              {ahead?.next
                ? `${name(ahead.next.chord)} ${
                    wait <= 1 ? 'next' : `in ${wait}`
                  }`
                : '\u00a0'}
            </p>
          </div>
        </div>
      )}

      <div className={styles.song}>
        {song?.parts.map((part) => (
          <section key={part.label || 'so far'}>
            <h2>{part.label ? `${part.label} part` : 'So far'}</h2>
            <div className={styles.bars}>
              {part.bars.map((bar, b) => {
                const now = part.now === b;
                const [one] = bar ?? [];
                const shown =
                  bar && bar.every((c) => sameChord(c.chord, one.chord))
                    ? [one]
                    : bar ?? [];
                return (
                  <span
                    key={b}
                    ref={now ? here : undefined}
                    aria-current={now ? 'true' : undefined}
                    className={[
                      !bar ? styles.empty : part.settled ? styles.sure : '',
                      now ? styles.here : '',
                    ].join(' ')}
                  >
                    {shown.map((c, i) => (
                      <b key={i}>{name(c.chord)}</b>
                    ))}
                  </span>
                );
              })}
            </div>
          </section>
        ))}
        {song && (
          <p className={styles.legend}>
            Yellow is a guess. White has come round again.
          </p>
        )}
      </div>

      <footer>
        <button onClick={newTune} disabled={!understood}>
          New tune
        </button>
        <button className={styles.stop} onClick={onStop}>
          Stop
        </button>
      </footer>
    </main>
  );
}
