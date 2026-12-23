'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { TuneRecord } from '@ot-tunes/library';
import {
  detectKey,
  estimateTempo,
  stringsFor,
} from '@old-time-tunes/ott-react-playback';
import { formatBytes, transcribeAudio } from '@ot-tunes/transcribe';
import { getRepository } from './repository';
import { useTranscriberAssets } from './use-transcriber-assets';
import styles from './note-finder.module.css';

const FILES = {
  modelUrl: '/model/nmp.onnx',
  wasmUrl: '/ort/ort-wasm-simd-threaded.wasm',
};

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
  const assets = useTranscriberAssets(FILES);
  const [listening, setListening] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const started = useRef(false);

  const find = useCallback(async () => {
    if (started.current) return;
    started.current = true;
    setProblem(null);
    try {
      const bytes = await assets.ensure();
      setListening(0);
      const { notes } = await transcribeAudio(
        await audio.arrayBuffer(),
        { modelUrl: FILES.modelUrl, wasmPaths: '/ort/', assets: bytes },
        {
          monophonic: true,
          minNoteLengthMs: 58,
          openStrings:
            tune.instrument === 'fiddle' && tune.tuning
              ? stringsFor(tune.tuning)?.map((s) => s.pitch)
              : null,
        },
        setListening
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
      setProblem(
        navigator.onLine
          ? `That didn’t work: ${(e as Error).message}`
          : 'You’re offline. The part that listens has to come down once first.'
      );
    } finally {
      started.current = false;
      setListening(null);
    }
  }, [
    assets,
    audio,
    onFound,
    tune.id,
    tune.key,
    tune.status,
    tune.instrument,
    tune.tuning,
  ]);

  // already have what it needs: no reason to ask
  const tried = useRef(false);
  useEffect(() => {
    if (assets.status !== 'ready' || tried.current) return;
    tried.current = true;
    void find();
  }, [assets.status, find]);

  const { progress } = assets;
  const share =
    assets.status === 'downloading'
      ? progress?.total
        ? progress.loaded / progress.total
        : 0
      : listening;

  return (
    <section className={styles.finder}>
      <h2>Learn it note by note</h2>
      {share !== null ? (
        <>
          <p role="status">
            {listening === null
              ? `Getting the part that listens. ${formatBytes(
                  progress?.loaded ?? 0
                )} of ${formatBytes(
                  progress?.total ?? assets.approxBytes
                )}, just this once.`
              : 'Listening for the notes. This can take a little while.'}
          </p>
          <div
            className={styles.bar}
            role="progressbar"
            aria-label={listening === null ? 'Download' : 'Listening'}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(share * 100)}
          >
            <div style={{ width: `${Math.round(share * 100)}%` }} />
          </div>
        </>
      ) : (
        <>
          {problem ? (
            <p role="alert">{problem}</p>
          ) : (
            <p>
              We can listen to this and work out the notes and where your
              fingers go. It happens on this device.
              {assets.status !== 'ready' &&
                ` The first time needs a ${formatBytes(
                  assets.approxBytes
                )} download.`}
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
