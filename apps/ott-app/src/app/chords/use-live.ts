'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LiveEar, Resampler, type BasicPitchOnnx } from '@ot-tunes/transcribe';
import {
  Follower,
  type Ahead,
  type Understood,
} from '@old-time-tunes/ott-react-playback';
import { explain, openMic } from '../record/use-recorder';

/** Sound takes a moment to get here, and hands take a moment to move. */
const EARLY_S = 0.2;
const REST_MS = 600;
const COLLECTOR = `registerProcessor('collect', class extends AudioWorkletProcessor {
  constructor() { super(); this.kept = new Float32Array(2048); this.n = 0; }
  process([input]) {
    const [channel] = input;
    if (channel) for (const v of channel) {
      this.kept[this.n++] = v;
      if (this.n === 2048) { this.port.postMessage(this.kept.slice()); this.n = 0; }
    }
    return true;
  }
});`;

/** Listens to the room and keeps rethinking the key and chart as more of the tune goes by. */
export function useLive(load: () => Promise<BasicPitchOnnx>) {
  const [status, setStatus] = useState<'starting' | 'listening'>('starting');
  const [error, setError] = useState<string | null>(null);
  const [understood, setUnderstood] = useState<Understood | null>(null);
  const [ahead, setAhead] = useState<Ahead | null>(null);
  const [quiet, setQuiet] = useState(false);
  const fresh = useRef<() => void>(() => undefined);

  useEffect(() => {
    let over = false;
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let timer = 0;
    let screen = 0;

    const start = async () => {
      // the microphone first, while the tap that asked for it still counts
      context = new AudioContext();
      void context.resume().catch(() => undefined);
      stream = await openMic();
      if (over) return stop();
      stream.getAudioTracks()[0].addEventListener('ended', () => {
        if (!over) setError('The phone took the microphone away. Start again.');
      });
      const url = URL.createObjectURL(
        new Blob([COLLECTOR], { type: 'text/javascript' })
      );
      const [model] = await Promise.all([
        load(),
        context.audioWorklet.addModule(url),
      ]);
      URL.revokeObjectURL(url);
      if (over) return stop();

      const ear = new LiveEar(model);
      const resampler = new Resampler(context.sampleRate);
      let pushedAt = performance.now();
      const collect = new AudioWorkletNode(context, 'collect');
      collect.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        ear.push(resampler.push(data));
        pushedAt = performance.now();
      };
      // held on to: a browser may throw away a source nobody refers to, and the sound just stops
      source = context.createMediaStreamSource(stream);
      source.connect(collect);
      const now = () => ear.seconds + (performance.now() - pushedAt) / 1000;

      const follower = new Follower();
      const startOver = (from: number) => {
        ear.forget(from);
        follower.reset();
        setUnderstood(null);
        setAhead(null);
      };
      fresh.current = () => startOver(now());

      const think = async () => {
        const notes = await ear.listen();
        if (over) return;
        const {
          silence,
          startOver: from,
          forget,
        } = follower.think(notes, ear.seconds);
        setQuiet(silence > 2);
        if (from !== undefined) return startOver(from);
        setUnderstood(follower.latest);
        if (forget !== undefined) ear.forget(forget);
      };
      const loop = async () => {
        const began = performance.now();
        try {
          if (ear.seconds > 2) await think();
        } catch (e) {
          if (!over) setError(`That didn’t work: ${(e as Error).message}`);
          return;
        }
        if (!over) {
          const took = performance.now() - began;
          performance.measure?.('think', { start: began, duration: took });
          // a slow phone gets as long a rest as the work took, so the screen keeps moving
          timer = window.setTimeout(loop, Math.max(REST_MS, took));
        }
      };
      const show = () => {
        const next = follower.at(now() + EARLY_S);
        if (next) {
          setAhead((was) =>
            was &&
            was.beat === next.beat &&
            was.known === next.known &&
            JSON.stringify([was.chord, was.place, was.next?.chord]) ===
              JSON.stringify([next.chord, next.place, next.next?.chord]) &&
            Math.ceil(was.next?.beats ?? 0) === Math.ceil(next.next?.beats ?? 0)
              ? was
              : next
          );
        }
        screen = requestAnimationFrame(show);
      };
      setStatus('listening');
      void loop();
      show();
    };
    const stop = () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(screen);
      source?.disconnect();
      stream?.getTracks().forEach((t) => t.stop());
      void context?.close().catch(() => undefined);
    };
    start().catch((e: Error) => {
      stop();
      if (!over)
        setError(
          navigator.onLine || /^Not/.test(e.name)
            ? explain(e).replace('Could not record', 'That didn’t work')
            : 'You’re offline. The part that listens has to come down once first.'
        );
    });
    return () => {
      over = true;
      stop();
    };
  }, [load]);

  const newTune = useCallback(() => fresh.current(), []);
  return { status, error, understood, ahead, quiet, newTune };
}
