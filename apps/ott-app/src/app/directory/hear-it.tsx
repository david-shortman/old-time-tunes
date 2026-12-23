'use client';
import { useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { Attached, TuneRecord } from '@ot-tunes/library';
import styles from './directory.module.css';

const Learn = dynamic(() => import('./learn'), { ssr: false });

/** One recording on a tune's page. Nothing is fetched until it's asked for, so the page opens fast anywhere. */
export function HearIt({
  recording,
  first,
}: {
  recording: Attached;
  first: boolean;
}) {
  const [found, setFound] = useState<{ tune: TuneRecord; url: string }>();
  const [state, setState] = useState<'idle' | 'loading' | 'gone' | 'failed'>(
    'idle'
  );
  const [learning, setLearning] = useState(false);
  const sound = useRef<HTMLAudioElement>(null);

  const load = async () => {
    setState('loading');
    try {
      const { openLibrary } = await import('../lib/account');
      const library = await openLibrary();
      const tune = await library?.getPublic(recording.id);
      if (!library || !tune?.hasAudio) return setState('gone');
      const url = URL.createObjectURL(await library.downloadAudio(tune));
      setFound({ tune, url });
      // a phone may refuse to start by itself after the wait; the play button is right there
      window.setTimeout(
        () => void sound.current?.play().catch(() => undefined),
        50
      );
    } catch {
      setState('failed');
    }
  };

  const who = recording.credit ? `${recording.credit} plays it` : 'Hear it';
  const how = [recording.key, recording.tuning].filter(Boolean).join(' · ');
  if (state === 'gone')
    return first ? (
      <p className={styles.gone}>
        This recording has been taken down by the person who made it.
      </p>
    ) : null;

  return (
    <section className={styles.hear}>
      <h2>{who}</h2>
      {how && <p>{how}</p>}
      {!found ? (
        <button
          className={first ? styles.play : styles.playToo}
          onClick={() => void load()}
          disabled={state === 'loading'}
        >
          {state === 'loading'
            ? 'Getting it'
            : state === 'failed'
            ? 'That didn’t load. Try again'
            : 'Play'}
        </button>
      ) : (
        <>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <audio ref={sound} controls src={found.url} />
          {found.tune.transcription.length > 0 &&
            (learning ? (
              <Learn tune={found.tune} url={found.url} />
            ) : (
              <button
                className={styles.playToo}
                onClick={() => setLearning(true)}
              >
                Learn it note by note
              </button>
            ))}
        </>
      )}
    </section>
  );
}
