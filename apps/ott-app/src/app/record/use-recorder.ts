'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DraftStore } from '@ot-tunes/library';

export type Take = {
  draftId: string;
  audio: Blob;
  seconds: number;
  startedAt: string;
  /** the phone stopped it (screen lock, a call, another app), not the player */
  cutShort: boolean;
  /** not one sample above zero: the microphone was on but sent nothing */
  silent: boolean;
};

export type RecorderStatus = 'idle' | 'starting' | 'recording' | 'saving';

export const CHUNK_MS = 2000;
/** held while a take is live, so another tab doesn't mistake it for an abandoned one */
export const draftLock = (id: string) => `ott-draft-${id}`;
const LEVELS = 36;
/** A working mic is never this quiet, even in an empty room. Only a dead one sends pure zeros. */
const DEAD = 1e-5;
const DEAD_AFTER_S = 3;
/** Stop fills the screen, so a second tap lands on whatever comes next. Ignore it. */
const REST_MS = 800;

/** AAC first: it plays everywhere. Left to choose, Chrome puts Opus in an mp4, which older iPhones can't play. */
const pickMime = () =>
  [
    'audio/mp4;codecs=mp4a.40.2',
    'audio/webm;codecs=opus',
    'audio/mp4',
    'audio/webm',
  ].find((m) => MediaRecorder.isTypeSupported(m)) ?? '';

/** Phone mics are tuned for speech; those filters chew up a fiddle. Ask for none, settle for any mic. */
export async function openMic(): Promise<MediaStream> {
  // Dev only: /record?mic=tone records a test tone, for simulators and browsers without a microphone
  if (
    process.env.NODE_ENV !== 'production' &&
    new URLSearchParams(window.location.search).get('mic') === 'tone'
  ) {
    const context = new AudioContext();
    await context.resume();
    const tone = context.createOscillator();
    const volume = context.createGain();
    volume.gain.value = 0.4;
    const out = context.createMediaStreamDestination();
    tone.connect(volume).connect(out);
    tone.start();
    return out.stream;
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
  } catch (e) {
    if ((e as Error).name !== 'OverconstrainedError') throw e;
    return navigator.mediaDevices.getUserMedia({ audio: true });
  }
}

export function explain(e: Error): string {
  if (e.name === 'NotAllowedError')
    return 'The microphone is turned off for this site. Allow it in your browser settings, then try again.';
  if (e.name === 'NotFoundError') return 'No microphone found.';
  if (e.name === 'NotReadableError')
    return 'Another app is using the microphone. Close it, then try again.';
  return `Could not record: ${e.message}`;
}

export function useRecorder(
  drafts: DraftStore,
  onTake: (take: Take) => Promise<void>
) {
  const [status, setStatus] = useState<RecorderStatus>('idle');
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [unheard, setUnheard] = useState(false);
  const endedAt = useRef(-Infinity);
  const stopRef = useRef<(() => void) | null>(null);
  const onTakeRef = useRef(onTake);
  onTakeRef.current = onTake;
  const mounted = useRef(false);

  const start = useCallback(
    async (tuning?: string) => {
      if (stopRef.current || performance.now() - endedAt.current < REST_MS)
        return;
      stopRef.current = () => undefined; // claimed: a second tap does nothing
      setError(null);
      setSeconds(0);
      setLevels([]);
      setUnheard(false);
      setStatus('starting');
      let stream: MediaStream | null = null;
      let context: AudioContext | null = null;
      let ticker = 0;
      let lock: WakeLockSentinel | null = null;
      let over = false;
      let unlockDraft: () => void = () => undefined;

      const holdScreen = async () => {
        if (over || document.visibilityState !== 'visible') return;
        try {
          const held = await navigator.wakeLock?.request('screen');
          if (over) void held?.release();
          else lock = held ?? null;
        } catch {
          // Low Power Mode can refuse; recording still works while the screen is on
        }
      };
      const release = () => {
        over = true;
        window.clearInterval(ticker);
        document.removeEventListener('visibilitychange', holdScreen);
        stream?.getTracks().forEach((t) => t.stop());
        void context?.close().catch(() => undefined);
        void lock?.release().catch(() => undefined);
        stopRef.current = null;
      };

      try {
        if (!navigator.mediaDevices || typeof MediaRecorder === 'undefined')
          throw new Error('this browser has no recorder');
        stream = await openMic();
        if (!mounted.current) return release(); // left the page during the permission prompt
        const mimeType = pickMime();
        const recorder = new MediaRecorder(stream, {
          ...(mimeType ? { mimeType } : {}),
          audioBitsPerSecond: 128_000,
        });
        const draftId = crypto.randomUUID();
        const startedAt = new Date().toISOString();
        void navigator.locks?.request(
          draftLock(draftId),
          () => new Promise<void>((resolve) => (unlockDraft = resolve))
        );
        await drafts.begin({
          id: draftId,
          startedAt,
          mimeType: recorder.mimeType || mimeType,
          tuning,
        });

        let seq = 0;
        let asked = false;
        let writes: Promise<void> = Promise.resolve();
        let writeError: Error | null = null;
        const pieces: Blob[] = [];
        recorder.ondataavailable = (e) => {
          if (!e.data.size) return;
          const n = seq++;
          pieces.push(e.data);
          writes = writes
            .then(() => drafts.append(draftId, n, e.data))
            .catch((err: Error) => {
              writeError = err;
            });
        };

        const t0 = performance.now();
        const elapsed = () => (performance.now() - t0) / 1000;
        let length = 0;
        let heardAt = 0;
        let heardAny = false;
        const finish = () => {
          length = length || elapsed();
          if (recorder.state !== 'inactive') recorder.stop();
        };
        recorder.onstop = async () => {
          length = length || elapsed();
          release();
          endedAt.current = performance.now();
          setStatus('saving');
          await writes;
          try {
            if (!pieces.length) {
              await drafts.discard(draftId);
              setError(
                'Nothing was recorded. The microphone was on, but no sound came through.'
              );
              return;
            }
            await onTakeRef.current({
              draftId,
              audio: new Blob(pieces, {
                type: recorder.mimeType || pieces[0].type,
              }),
              seconds: length,
              startedAt,
              cutShort: !asked,
              silent: !heardAny,
            });
            await drafts.discard(draftId);
          } catch (e) {
            setError(`Could not save: ${(writeError ?? (e as Error)).message}`);
          } finally {
            unlockDraft();
            setStatus('idle');
          }
        };
        // iOS ends or mutes the track when the screen locks or a call comes in
        const track = stream.getAudioTracks()[0];
        track.addEventListener('ended', finish);
        track.addEventListener('mute', finish);

        context = new AudioContext();
        const meter = context.createAnalyser();
        meter.fftSize = 1024;
        context.createMediaStreamSource(stream).connect(meter);
        void context.resume().catch(() => undefined);
        const samples = new Float32Array(meter.fftSize);
        ticker = window.setInterval(() => {
          // iOS can end the track without firing 'ended'
          if (track.readyState === 'ended') return finish();
          meter.getFloatTimeDomainData(samples);
          const peak = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
          const now = elapsed();
          if (peak > DEAD) {
            heardAt = now;
            heardAny = true;
          }
          setUnheard(now - heardAt > DEAD_AFTER_S);
          setLevels((l) => [...l.slice(1 - LEVELS), Math.min(1, peak * 1.3)]);
          setSeconds(Math.floor(elapsed()));
        }, 100);

        recorder.start(CHUNK_MS);
        stopRef.current = () => {
          asked = true;
          finish();
        };
        document.addEventListener('visibilitychange', holdScreen);
        void holdScreen();
        setStatus('recording');
      } catch (e) {
        release();
        unlockDraft();
        setStatus('idle');
        setError(explain(e as Error));
      }
    },
    [drafts]
  );

  const stop = useCallback(() => stopRef.current?.(), []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopRef.current?.();
    };
  }, []);

  /** true just after a recording ends, while a stray second tap is likely */
  const justEnded = useCallback(
    () => performance.now() - endedAt.current < REST_MS,
    []
  );

  return { status, seconds, levels, error, unheard, start, stop, justEnded };
}
