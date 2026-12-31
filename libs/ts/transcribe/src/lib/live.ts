import type { OTTNote } from '@ot-tunes/notes';
import { AUDIO_SAMPLE_RATE } from './constants';
import { pickMelody } from './melody';
import type { BasicPitchOnnx } from './model';
import { outputToNotes, type PostprocessOptions } from './postprocess';

/** How much it goes back over each time, and how much of the start of that it doesn't trust: notes cut in half. */
const LISTEN_TO = 4;
/** Sound kept for a phone that has fallen behind, in seconds. It catches up from where it left off. */
const KEEP = 30;
const UNSURE = 0.6;
/** The model fades in at the very end, so the last moment is left for next time. */
const TOO_FRESH = 0.12;

/** Put what was just heard in place of what we thought before, from `since` on. */
export function mergeNotes(
  before: ReadonlyArray<OTTNote>,
  fresh: ReadonlyArray<OTTNote>,
  since: number
): OTTNote[] {
  const kept = before.filter((n) => n.startTimeSeconds < since);
  const out = [...kept];
  for (const n of fresh) {
    if (n.startTimeSeconds >= since) {
      out.push(n);
      continue;
    }
    // it was sounding already: it may have gone on longer than we knew
    const end = n.startTimeSeconds + n.durationSeconds;
    const i = out.findIndex(
      (k) =>
        k.pitchMidi === n.pitchMidi &&
        k.startTimeSeconds + k.durationSeconds > since - 0.2 &&
        k.startTimeSeconds < end
    );
    if (i >= 0)
      out[i] = {
        ...out[i],
        durationSeconds: Math.max(
          out[i].durationSeconds,
          end - out[i].startTimeSeconds
        ),
      };
  }
  return out.sort((a, b) => a.startTimeSeconds - b.startTimeSeconds);
}

/** Turns sound into the model's sample rate as it arrives, in pieces of any size. */
export class Resampler {
  private readonly ratio: number;
  /** where the next output sample falls, in input samples from the start of `rest` */
  private at = 0;
  private rest = new Float32Array(0);
  constructor(from: number, to = AUDIO_SAMPLE_RATE) {
    this.ratio = from / to;
  }
  push(piece: Float32Array): Float32Array {
    const all = new Float32Array(this.rest.length + piece.length);
    all.set(this.rest);
    all.set(piece, this.rest.length);
    const count = Math.max(0, Math.floor((all.length - this.at) / this.ratio));
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      // the average over each output sample's width, which also softens what's too high to keep
      const a = this.at + i * this.ratio;
      const b = Math.min(all.length, a + this.ratio);
      let sum = 0;
      for (let k = Math.floor(a); k < b; k++)
        sum += all[k] * (Math.min(b, k + 1) - Math.max(a, k));
      out[i] = sum / (b - a);
    }
    const used = this.at + count * this.ratio;
    this.rest = all.slice(Math.floor(used));
    this.at = used - Math.floor(used);
    return out;
  }
}

/** Hears a tune as it's played. Give it sound, and ask now and then for everything it has heard so far. */
export class LiveEar {
  private sound = new Float32Array(KEEP * AUDIO_SAMPLE_RATE);
  private total = 0;
  private heard: OTTNote[] = [];
  private upTo = 0;
  private from = 0;

  constructor(
    private readonly model: Pick<BasicPitchOnnx, 'run'>,
    private readonly options: PostprocessOptions = {}
  ) {}

  /** seconds of sound given so far */
  get seconds() {
    return this.total / AUDIO_SAMPLE_RATE;
  }

  push(samples: Float32Array) {
    const size = this.sound.length;
    if (samples.length >= size)
      this.sound.set(samples.subarray(samples.length - size));
    else {
      this.sound.copyWithin(0, samples.length);
      this.sound.set(samples, size - samples.length);
    }
    this.total += samples.length;
  }

  async listen(): Promise<{ melody: OTTNote[]; heard: OTTNote[] }> {
    const now = this.seconds;
    // back over the end of last time, and everything since
    const wanted = Math.max(LISTEN_TO, now - this.upTo + LISTEN_TO - 1);
    const have = Math.min(
      this.total,
      this.sound.length,
      Math.round(wanted * AUDIO_SAMPLE_RATE)
    );
    const start = now - have / AUDIO_SAMPLE_RATE;
    const output = await this.model.run(
      this.sound.slice(this.sound.length - have)
    );
    const fresh = outputToNotes(output, { ...this.options, monophonic: false })
      .map((n) => ({ ...n, startTimeSeconds: n.startTimeSeconds + start }))
      .filter((n) => n.startTimeSeconds < now - TOO_FRESH);
    // never leave a hole, even when the phone couldn't keep up
    const since =
      start === 0 ? 0 : Math.max(start + UNSURE, Math.min(this.upTo - 1, now));
    // asked after listening, in case it was told to forget meanwhile
    this.heard = mergeNotes(this.heard, fresh, since).filter(
      (n) => n.startTimeSeconds >= this.from
    );
    this.upTo = now;
    return { melody: pickMelody(this.heard, this.options), heard: this.heard };
  }

  /** Let go of everything before a moment, so a long night doesn't slow it down. */
  forget(before: number) {
    this.from = before;
    this.heard = this.heard.filter((n) => n.startTimeSeconds >= before);
  }
}
