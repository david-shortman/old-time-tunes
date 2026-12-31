'use client';
import { useCallback, useState } from 'react';
import {
  formatBytes,
  getModel,
  transcribeAudio,
  type TranscribeResult,
} from '@ot-tunes/transcribe';
import { useTranscriberAssets } from './use-transcriber-assets';
import styles from './note-finder.module.css';

const FILES = {
  modelUrl: '/model/nmp.onnx',
  wasmUrl: '/ort/ort-wasm-simd-threaded.wasm',
};

/** Listens to a recording here on the device, fetching the part that listens the first time. */
export function useListener() {
  const assets = useTranscriberAssets(FILES);
  const { ensure } = assets;
  const [listening, setListening] = useState<number | null>(null);

  /** `openStrings`: how the fiddle is tuned, when we know, as MIDI numbers. */
  const hear = useCallback(
    async (
      audio: Blob,
      openStrings: number[] | null = null
    ): Promise<TranscribeResult> => {
      try {
        const bytes = await ensure();
        setListening(0);
        return await transcribeAudio(
          await audio.arrayBuffer(),
          { modelUrl: FILES.modelUrl, wasmPaths: '/ort/', assets: bytes },
          { monophonic: true, minNoteLengthMs: 58, openStrings },
          setListening
        );
      } finally {
        setListening(null);
      }
    },
    [ensure]
  );

  /** The part that listens, ready to use, for following along live. */
  const model = useCallback(
    async () =>
      getModel({
        modelUrl: FILES.modelUrl,
        wasmPaths: '/ort/',
        assets: await ensure(),
      }),
    [ensure]
  );

  return {
    hear,
    model,
    listening,
    /** already on this device, so there's nothing to ask */
    ready: assets.status === 'ready',
    downloading: assets.status === 'downloading',
    progress: assets.progress,
    downloadSize: formatBytes(assets.approxBytes),
    approxBytes: assets.approxBytes,
  };
}
export type Listener = ReturnType<typeof useListener>;

/** What went wrong, in words to show. */
export const whyNot = (e: Error) =>
  navigator.onLine
    ? `That didn’t work: ${e.message}`
    : 'You’re offline. The part that listens has to come down once first.';

/** How far along the download or the listening is. Nothing when neither is happening. */
export function ListenerProgress({ listener }: { listener: Listener }) {
  const { listening, downloading, progress, approxBytes } = listener;
  if (!downloading && listening === null) return null;
  const share = downloading
    ? progress?.total
      ? progress.loaded / progress.total
      : 0
    : listening ?? 0;
  return (
    <>
      <p role="status">
        {listening === null
          ? `Getting the part that listens. ${formatBytes(
              progress?.loaded ?? 0
            )} of ${formatBytes(
              progress?.total ?? approxBytes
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
  );
}
