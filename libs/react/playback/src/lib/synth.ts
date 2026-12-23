/** Turn transcribed notes back into sound in the browser, and pull waveform peaks out of audio. */
import type { OTTNote } from '@ot-tunes/notes';

const SAMPLE_RATE = 22050;

export function notesEnd(notes: ReadonlyArray<OTTNote>): number {
  return notes.reduce(
    (m, n) => Math.max(m, n.startTimeSeconds + n.durationSeconds),
    0
  );
}

/**
 * Render notes to an AudioBuffer with a simple bowed-string-ish voice
 * (sawtooth → low-pass → envelope). `rate` time-stretches without changing pitch.
 */
export async function renderNotes(
  notes: ReadonlyArray<OTTNote>,
  durationSeconds: number,
  rate = 1
): Promise<AudioBuffer> {
  const length = Math.max(
    1,
    Math.ceil(((durationSeconds + 0.5) / rate) * SAMPLE_RATE)
  );
  const ctx = new OfflineAudioContext(1, length, SAMPLE_RATE);
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(ctx.destination);

  for (const n of notes) {
    const start = n.startTimeSeconds / rate;
    const dur = Math.max(0.03, n.durationSeconds / rate);
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 440 * Math.pow(2, (n.pitchMidi - 69) / 12);
    if (n.pitchBends && n.pitchBends.length > 1) {
      // bends are in semitones relative to the note; detune is in cents
      const cents = Float32Array.from(n.pitchBends, (b) =>
        Math.max(-200, Math.min(200, b * 100))
      );
      osc.detune.setValueCurveAtTime(cents, start, dur);
    }
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(8000, osc.frequency.value * 6);
    filter.Q.value = 0.7;

    const env = ctx.createGain();
    const level = 0.18 * (0.4 + 0.6 * Math.min(1, n.amplitude));
    const attack = Math.min(0.02, dur / 3);
    const release = Math.min(0.05, dur / 3);
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(level, start + attack);
    env.gain.setValueAtTime(level, start + dur - release);
    env.gain.linearRampToValueAtTime(0, start + dur);

    osc.connect(filter).connect(env).connect(master);
    osc.start(start);
    osc.stop(start + dur + 0.01);
  }
  return ctx.startRendering();
}

/** Decode a URL (or object URL) to an AudioBuffer. */
export async function decodeAudioUrl(url: string): Promise<AudioBuffer> {
  const res = await fetch(url);
  const data = await res.arrayBuffer();
  const ctx = new AudioContext();
  try {
    return await ctx.decodeAudioData(data);
  } finally {
    void ctx.close();
  }
}

/** Max-abs amplitude per bin across `bins` equal time slices covering `durationSeconds`. */
export function waveformPeaks(
  buffer: AudioBuffer,
  bins: number,
  durationSeconds: number
): Float32Array {
  const peaks = new Float32Array(bins);
  const samplesPerBin = (durationSeconds * buffer.sampleRate) / bins;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let b = 0; b < bins; b++) {
      const s0 = Math.floor(b * samplesPerBin);
      const s1 = Math.min(data.length, Math.floor((b + 1) * samplesPerBin));
      let max = 0;
      for (let i = s0; i < s1; i++) {
        const v = Math.abs(data[i]);
        if (v > max) max = v;
      }
      if (max > peaks[b]) peaks[b] = max;
    }
  }
  return peaks;
}

/**
 * A way out to the speakers that is never trusted for long. A browser can leave an old one looking fine and
 * playing to nowhere: when headphones connect, when the microphone has been on, or after a phone call.
 */
export class Speaker {
  private ctx: AudioContext | null = null;
  private stale = false;
  /** the two clocks when it was last used: if only the wall's has moved, it's dead */
  private seen = { wall: 0, own: 0 };
  private changed = () => {
    this.stale = true;
  };

  constructor() {
    navigator.mediaDevices?.addEventListener?.('devicechange', this.changed);
  }

  /** One that works. Call it from a tap: phones and Safari won't make sound otherwise. */
  get(): AudioContext {
    const old = this.ctx;
    if (old) {
      const state = old.state as string; // Safari also has "interrupted"
      const waited = (performance.now() - this.seen.wall) / 1000;
      const frozen =
        state === 'running' &&
        waited > 0.5 &&
        old.currentTime - this.seen.own < waited * 0.1;
      if (
        this.stale ||
        frozen ||
        state === 'closed' ||
        state === 'interrupted'
      ) {
        void old.close().catch(() => undefined);
        this.ctx = null;
      }
    }
    const ctx = (this.ctx ??= new AudioContext());
    this.stale = false;
    if (ctx.state !== 'running')
      ctx.resume().catch(() => {
        this.stale = true; // try a new one next time
      });
    this.seen = { wall: performance.now(), own: ctx.currentTime };
    return ctx;
  }

  close() {
    navigator.mediaDevices?.removeEventListener?.('devicechange', this.changed);
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }
}

let speaker: Speaker | null = null;
let ringing: { gain: AudioParam; ctx: AudioContext } | null = null;

/** Sound one note now, about as long as a slow bow. Call it from a tap. */
export function soundNote(pitchMidi: number, seconds = 0.9): void {
  hush();
  speaker ??= new Speaker();
  const ctx = speaker.get();
  const now = ctx.currentTime + 0.01;
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = 440 * Math.pow(2, (pitchMidi - 69) / 12);
  const soften = ctx.createBiquadFilter();
  soften.type = 'lowpass';
  soften.frequency.value = Math.min(6000, osc.frequency.value * 5);
  const bow = ctx.createGain();
  bow.gain.setValueAtTime(0, now);
  bow.gain.linearRampToValueAtTime(0.22, now + 0.03);
  bow.gain.setValueAtTime(0.22, now + seconds - 0.25);
  bow.gain.linearRampToValueAtTime(0, now + seconds);
  osc.connect(soften).connect(bow).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + seconds + 0.05);
  ringing = { gain: bow.gain, ctx };
}

/** Stop the last sounded note, so quick taps don't pile up. */
export function hush(): void {
  if (!ringing) return;
  const { gain, ctx } = ringing;
  gain.cancelScheduledValues(ctx.currentTime);
  gain.setTargetAtTime(0, ctx.currentTime, 0.015);
  ringing = null;
}

/** Done with single notes for now. The next one starts fresh. */
export function putSpeakerAway(): void {
  hush();
  speaker?.close();
  speaker = null;
}

/**
 * An iPhone's silent switch mutes sounds we make but not recordings, so half the player would go quiet.
 * This asks for both to be treated as music. Call what it returns when done, or recording can't start.
 */
export function soundWithSilentSwitchOn(): () => void {
  const session = (navigator as { audioSession?: { type: string } })
    .audioSession;
  // only phones have the switch; on a Mac this just disturbs the sound
  if (!session || !navigator.maxTouchPoints) return () => undefined;
  session.type = 'playback';
  return () => {
    session.type = 'auto';
  };
}
