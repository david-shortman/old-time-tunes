'use client';
import { useEffect } from 'react';
import {
  chordName,
  howSure,
  keyName,
  sameChord,
} from '@old-time-tunes/ott-react-playback';
import { useAwake } from '../lib/use-awake';
import { ListenerProgress, useListener } from '../lib/use-listener';
import { useLive } from './use-live';
import styles from './live.module.css';

/** The chord now and the one that's coming, worked out while the tune is being played. */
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
  const name = (c: Parameters<typeof chordName>[1]) =>
    key ? chordName(key.key, c) : '';
  const chart = understood?.chart;
  const place = ahead?.place;
  const part = place && chart ? chart.parts[place.part] : undefined;
  const halves = chart?.halves ?? 2;
  // eight bars at a time, around where it is
  const first = place ? Math.floor(place.cell / (8 * halves)) * 8 * halves : 0;
  const cells = part?.cells.slice(first, first + 8 * halves) ?? [];
  const nowBar = place ? Math.floor((place.cell - first) / halves) : -1;
  // it can be a bar ahead of what's been heard
  const bars = Math.max(Math.ceil(cells.length / halves), nowBar + 1);
  const beats = understood ? Math.ceil(understood.layout.barLength / 2) : 4;
  const wait = ahead?.next ? Math.ceil(ahead.next.beats) : 0;
  // however sure it sounds, a key heard for a few seconds isn't settled
  const settled =
    understood &&
    understood.layout.sections.length > 1 &&
    howSure(understood.key.chance) !== 'just a guess';

  return (
    <main data-full className={styles.live}>
      <header>
        <p className={styles.key}>
          {key ? `${settled ? '' : 'Maybe '}${keyName(key.key)}` : 'Listening'}
        </p>
        <p role="status">
          {error ??
            (status === 'starting'
              ? 'Getting ready.'
              : !understood
              ? 'Play a tune, or point it at one.'
              : quiet
              ? 'It’s gone quiet.'
              : ahead?.known
              ? `${part?.label} part again, so this is from memory.`
              : 'New to us, so these are guesses. It gets better when the part comes round again.')}
        </p>
        {!error && <ListenerProgress listener={listener} />}
      </header>

      <div className={ahead?.known ? styles.known : styles.guess}>
        <strong>{ahead?.chord ? name(ahead.chord) : '·'}</strong>
        <div className={styles.beats} aria-hidden>
          {Array.from({ length: beats }, (_, i) => (
            <i key={i} className={ahead?.beat === i ? styles.on : ''} />
          ))}
        </div>
        <p>
          {ahead?.next
            ? `${name(ahead.next.chord)} ${
                wait <= 1 ? 'next' : `in ${wait} beats`
              }`
            : '\u00a0'}
        </p>
      </div>

      <div className={styles.bars}>
        {Array.from({ length: bars }, (_, b) => {
          const bar = cells.slice(b * halves, (b + 1) * halves);
          const here = b === nowBar;
          const [one] = bar; // none when it has run ahead of what's been heard
          const shown =
            one && bar.every((c) => sameChord(c.chord, one.chord))
              ? [one]
              : bar;
          return (
            <span key={b} className={here ? styles.here : ''}>
              {shown.map((c, i) => (
                <b key={i}>{name(c.chord)}</b>
              ))}
            </span>
          );
        })}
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
