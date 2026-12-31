'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LiveEar, Resampler, type BasicPitchOnnx } from '@ot-tunes/transcribe';
import {
  ENOUGH_NOTES,
  findChords,
  findKey,
  listen,
  lookAhead,
  sameKey,
  steady,
  type Ahead,
  type Chart,
  type KeyGuess,
  type Layout,
  type ModalKey,
} from '@old-time-tunes/ott-react-playback';
import { explain, openMic } from '../record/use-recorder';

/** A pause this long is between tunes. */
const NEW_TUNE_S = 5;
/** Only the last few times through matter, and remembering more would slow the phone down. */
const REMEMBER_S = 200;
/** Sound takes a moment to get here, and hands take a moment to move. */
const EARLY_S = 0.2;
const REST_MS = 600;
/** The chart changes its mind about the key only when it has thought so this many times running. */
const TIMES_TO_CONVINCE = 3;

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

export type Understood = {
  key: KeyGuess;
  layout: Layout;
  chart: Chart;
  pulse: number[];
};

/** Listens to the room and keeps rethinking the key and chart as more of the tune goes by. */
export function useLive(load: () => Promise<BasicPitchOnnx>) {
  const [status, setStatus] = useState<'starting' | 'listening'>('starting');
  const [error, setError] = useState<string | null>(null);
  const [understood, setUnderstood] = useState<Understood | null>(null);
  const [ahead, setAhead] = useState<Ahead | null>(null);
  const [quiet, setQuiet] = useState(false);
  const latest = useRef<Understood | null>(null);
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

      let held: ModalKey | null = null;
      let doubts = 0;
      const startOver = (from: number) => {
        ear.forget(from);
        held = null;
        doubts = 0;
        latest.current = null;
        setUnderstood(null);
        setAhead(null);
      };
      fresh.current = () => startOver(now());

      const think = async () => {
        const { melody, heard } = await ear.listen();
        if (over) return;
        const last = melody[melody.length - 1];
        const silence = last
          ? ear.seconds - last.startTimeSeconds - last.durationSeconds
          : Infinity;
        setQuiet(silence > 2);
        const gap = melody.findIndex(
          (n, i) =>
            i > 0 &&
            n.startTimeSeconds -
              melody[i - 1].startTimeSeconds -
              melody[i - 1].durationSeconds >
              NEW_TUNE_S
        );
        if (gap > 0) {
          startOver(melody[gap].startTimeSeconds - 0.05);
          return;
        }
        if (melody.length < ENOUGH_NOTES) return;
        const l = listen(melody, heard);
        const { keys, layout } = findKey(l, {
          live: true,
          before: latest.current
            ? {
                barLength: latest.current.layout.barLength,
                seconds: latest.current.pulse[latest.current.layout.firstBar],
              }
            : undefined,
        });
        const best = keys[0];
        if (!held || sameKey(held, best.key)) doubts = 0;
        else doubts++;
        // early on there's nothing worth holding on to
        if (
          !held ||
          doubts >= TIMES_TO_CONVINCE ||
          layout.sections.length < 2
        ) {
          held = best.key;
          doubts = 0;
        }
        const chosen = held;
        const next: Understood = {
          key: keys.find((k) => sameKey(k.key, chosen)) ?? best,
          layout,
          chart: steady(
            latest.current?.chart ?? null,
            findChords(l, layout, chosen, [], true)
          ),
          pulse: l.pulse,
        };
        latest.current = next;
        setUnderstood(next);
        if (ear.seconds - melody[0].startTimeSeconds > REMEMBER_S) {
          // let go up to the start of an A part, so the parts keep their names
          const from = [...layout.sections]
            .reverse()
            .find(
              (s) =>
                s.label === 'A' &&
                ear.seconds - l.pulse[s.from] > REMEMBER_S / 2
            );
          if (from) ear.forget(l.pulse[from.from] - 0.1);
        }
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
        const u = latest.current;
        if (u) {
          const minor =
            u.key.key.mode === 'dorian' || u.key.key.mode === 'minor';
          const next = lookAhead(
            u,
            u.layout,
            u.chart,
            { root: u.key.key.tonic, minor },
            now() + EARLY_S
          );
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
