'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { TuneRecord } from '@ot-tunes/library';
import { detectKey, estimateTempo } from '@old-time-tunes/ott-react-playback';
import { stringsOf } from '../tune/how-its-played';
import { getRepository } from './repository';
import { ListenerProgress, useListener, whyNot } from './use-listener';
import styles from './note-finder.module.css';

type Props = {
  tune: TuneRecord;
  audio: Blob;
  onFound: (next: TuneRecord) => void;
};

/**
 * Works out the notes of a recording, here on the device. The first time it asks, because it has to fetch
 * the part that listens. After that it just does it.
 */
export function NoteFinder({ tune, audio, onFound }: Props) {
  const listener = useListener();
  const { hear, ready } = listener;
  const [problem, setProblem] = useState<string | null>(null);
  const started = useRef(false);

  const find = useCallback(async () => {
    if (started.current) return;
    started.current = true;
    setProblem(null);
    try {
      const { notes } = await hear(
        audio,
        tune.tuning ? stringsOf(tune)?.map((s) => s.pitch) : null
      );
      if (!notes.length) {
        setProblem(
          'We couldn’t make out any notes. A take closer to the fiddle, played slowly, would help.'
        );
        return;
      }
      const key = detectKey(notes).name;
      const tempo = estimateTempo(notes);
      onFound(
        await getRepository().update(tune.id, {
          transcription: notes,
          playedTranscription: undefined, // that was the last set of notes
          grid: { bpm: tempo.bpm, offset: tempo.offset, key },
          // a guess: the naming screen offers it as one, and a named tune keeps what its person said
          ...(tune.status === 'toName' && !tune.key ? { key } : {}),
        })
      );
    } catch (e) {
      setProblem(whyNot(e as Error));
    } finally {
      started.current = false;
    }
  }, [hear, audio, onFound, tune]);

  // already have what it needs: no reason to ask
  const tried = useRef(false);
  useEffect(() => {
    if (!ready || tried.current) return;
    tried.current = true;
    void find();
  }, [ready, find]);

  const busy = listener.downloading || listener.listening !== null;
  return (
    <section className={styles.finder}>
      <h2>Learn it note by note</h2>
      <ListenerProgress listener={listener} />
      {!busy && (
        <>
          {problem ? (
            <p role="alert">{problem}</p>
          ) : (
            <p>
              We can listen to this and work out the notes and where your
              fingers go. It happens on this device.
              {!ready &&
                ` The first time needs a ${listener.downloadSize} download.`}
            </p>
          )}
          <button onClick={() => void find()}>
            {problem ? 'Try again' : 'Work out the notes'}
          </button>
        </>
      )}
    </section>
  );
}
