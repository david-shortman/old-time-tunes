import type { OTTNote } from '@ot-tunes/notes';
import { decodeToModelRate } from './audio';
import { AUDIO_SAMPLE_RATE } from './constants';
import { dropRinging, pickMelody, trimTalking } from './melody';
import { BasicPitchOnnx, type ModelOptions } from './model';
import { offPitch, otherWay, retune } from './off-pitch';
import { outputToNotes, type PostprocessOptions } from './postprocess';

export type TranscribeTiming = { decodeMs: number; loadMs: number; inferMs: number; postMs: number; audioSeconds: number };
export type TranscribeResult = {
  notes: OTTNote[];
  /** everything that sounded, before the tune was picked out: drones, second strings, a guitar */
  heard: OTTNote[];
  timing: TranscribeTiming;
};

/** Off concert pitch by this much of a semitone, it's worth listening twice. */
const WORTH_RETUNING = 0.2;

let cached: { key: string; model: Promise<BasicPitchOnnx> } | null = null;

/** Load the model once per page; subsequent calls with the same options reuse it. */
export function getModel(opts: ModelOptions): Promise<BasicPitchOnnx> {
  const key = JSON.stringify({ ...opts, assets: opts.assets ? 'bytes' : undefined });
  if (!cached || cached.key !== key) cached = { key, model: BasicPitchOnnx.load(opts) };
  return cached.model;
}

/** Decode an audio file, run Basic Pitch in the browser, and post-process to notes. */
export async function transcribeAudio(
  data: ArrayBuffer,
  model: ModelOptions,
  post: PostprocessOptions = {},
  onProgress?: (fraction: number) => void
): Promise<TranscribeResult> {
  const t0 = performance.now();
  const samples = await decodeToModelRate(data);
  const t1 = performance.now();
  const m = await getModel(model);
  const t2 = performance.now();
  let output = await m.run(samples, (done, total) => onProgress?.(done / total));
  // an old tape, or a fiddle tuned to itself: bring it to pitch and listen again, or notes fall between two
  const off = offPitch(output.contour);
  const slower = Math.abs(off) >= WORTH_RETUNING ? 2 ** (off / 12) : 1;
  if (slower !== 1) output = await m.run(retune(samples, slower), (done, total) => onProgress?.(done / total));
  const t3 = performance.now();
  const heard = otherWay(
    outputToNotes(output, { ...post, monophonic: false }).map((n) => ({
      ...n,
      startTimeSeconds: n.startTimeSeconds / slower,
      durationSeconds: n.durationSeconds / slower,
    })),
    off
  );
  let notes = heard;
  if (post.monophonic ?? true) notes = trimTalking(dropRinging(pickMelody(heard, post), samples, AUDIO_SAMPLE_RATE), samples, AUDIO_SAMPLE_RATE);
  const t4 = performance.now();
  return {
    notes,
    heard,
    timing: { decodeMs: t1 - t0, loadMs: t2 - t1, inferMs: t3 - t2, postMs: t4 - t3, audioSeconds: samples.length / 22050 },
  };
}
