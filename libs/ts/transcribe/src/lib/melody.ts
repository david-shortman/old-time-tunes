/** Picking the tune out of everything that was heard. */
import type { OTTNote } from '@ot-tunes/notes';

/** Strings in the same bow stroke start this close together. */
const TOGETHER = 0.05;

export const WEIGHT = { drone: 2, quiet: 0.5, leap: 1.5 };

const end = (n: OTTNote) => n.startTimeSeconds + n.durationSeconds;

/**
 * One note at a time, leaving out drones: the open strings an old-time player lets ring beside the tune.
 *
 * What gives a drone away is the company it keeps. It sounds with many different notes, while a note of the
 * tune only ever sounds with the string next to it. When a drone is all there is, it's the tune's own open string.
 */
export function pickMelody(
  notes: ReadonlyArray<OTTNote>,
  { openStrings, ghostRatio = 0.5 }: { openStrings?: ReadonlyArray<number> | null; ghostRatio?: number } = {}
): OTTNote[] {
  const sorted = [...notes].sort((a, b) => a.startTimeSeconds - b.startTimeSeconds || a.pitchMidi - b.pitchMidi);

  // notes that start together are one choice
  const strokes: OTTNote[][] = [];
  for (const n of sorted) {
    const last = strokes[strokes.length - 1];
    if (last && n.startTimeSeconds - last[0].startTimeSeconds <= TOGETHER) last.push(n);
    else strokes.push([n]);
  }
  const choices = strokes.map((s) => {
    const loudest = Math.max(...s.map((n) => n.amplitude));
    const best = new Map<number, OTTNote>();
    for (const n of s) {
      if (n.amplitude < loudest * ghostRatio) continue; // an overtone, not a string
      const had = best.get(n.pitchMidi);
      if (!had || n.amplitude > had.amplitude) best.set(n.pitchMidi, n);
    }
    return [...best.values()];
  });

  // who each pitch sounds with, above it and below it: a drone has many partners on one side
  const above = new Map<number, Map<number, number>>();
  const below = new Map<number, Map<number, number>>();
  const meet = (m: Map<number, Map<number, number>>, a: number, b: number) => {
    const partners = m.get(a) ?? new Map<number, number>();
    m.set(a, partners.set(b, (partners.get(b) ?? 0) + 1));
  };
  for (const c of choices)
    for (const a of c)
      for (const b of c) {
        if (b.pitchMidi > a.pitchMidi) meet(above, a.pitchMidi, b.pitchMidi);
        if (b.pitchMidi < a.pitchMidi) meet(below, a.pitchMidi, b.pitchMidi);
      }
  /** 0 to 1: how much n behaves like a drone beside these others */
  const droning = (n: OTTNote, others: OTTNote[]) => {
    let worst = 0;
    for (const o of others) {
      if (o === n) continue;
      const [mine, theirs] = o.pitchMidi > n.pitchMidi ? [above, below] : [below, above];
      const a = mine.get(n.pitchMidi)?.size ?? 0;
      const b = theirs.get(o.pitchMidi)?.size ?? 0;
      let d = a / (a + b);
      if (openStrings) {
        // a drone is an open string, so a fingered note beside one is the tune
        const [me, it] = [openStrings.includes(n.pitchMidi), openStrings.includes(o.pitchMidi)];
        if (me !== it) d = (d + (me ? 1 : 0)) / 2;
      }
      worst = Math.max(worst, d);
    }
    return worst;
  };

  // the cheapest path through the choices: away from drones, toward louder notes and small steps
  type Step = { cost: number; from: number };
  const paths: Step[][] = [];
  choices.forEach((c, i) => {
    const loudest = Math.max(...c.map((n) => n.amplitude));
    paths.push(
      c.map((n) => {
        const own = c.length > 1 ? WEIGHT.drone * droning(n, c) + WEIGHT.quiet * (1 - n.amplitude / loudest) : 0;
        if (!i) return { cost: own, from: -1 };
        let step: Step = { cost: Infinity, from: 0 };
        choices[i - 1].forEach((p, from) => {
          const cost = paths[i - 1][from].cost + WEIGHT.leap * (Math.min(12, Math.abs(p.pitchMidi - n.pitchMidi)) / 12);
          if (cost < step.cost) step = { cost, from };
        });
        return { cost: own + step.cost, from: step.from };
      })
    );
  });
  const tune: OTTNote[] = [];
  let at = paths.length ? paths[paths.length - 1].reduce((b, p, i, all) => (p.cost < all[b].cost ? i : b), 0) : 0;
  for (let i = choices.length - 1; i >= 0; i--) {
    tune.unshift({ ...choices[i][at] });
    at = paths[i][at].from;
  }

  // a new note ends the one before; a much quieter one during it is an overtone
  const out: OTTNote[] = [];
  for (const n of tune) {
    const cur = out[out.length - 1];
    if (cur && n.startTimeSeconds < end(cur)) {
      if (n.amplitude < cur.amplitude * ghostRatio) continue;
      cur.durationSeconds = n.startTimeSeconds - cur.startTimeSeconds;
      if (cur.durationSeconds <= 0.02) out.pop();
    }
    out.push(n);
  }
  return out;
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1] ?? 0;

/** Pitch is followed at this rate: enough for a fiddle's top notes, and quick. */
const RATE = 11025;

/** The pitch every 10 ms, as a MIDI number, or null where there isn't a clear one. After YIN (de Cheveigné, 2002). */
function followPitch(samples: Float32Array, sampleRate: number, from: number, to: number): (number | null)[] {
  const every = Math.max(1, Math.round(sampleRate / RATE));
  const rate = sampleRate / every;
  const start = Math.max(0, Math.floor(from * sampleRate));
  const n = Math.max(0, Math.floor((Math.min(samples.length, to * sampleRate) - start) / every));
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < every; j++) x[i] += samples[start + i * every + j];
    x[i] /= every;
  }
  const window = Math.round(rate * 0.04);
  const longest = Math.round(rate / 75);
  const shortest = Math.floor(rate / 1500);
  const diff = new Float32Array(longest + 1);
  const pitches: (number | null)[] = [];
  for (let s = 0; s + window + longest < n; s += Math.round(rate / 100)) {
    let energy = 0;
    for (let i = 0; i < window; i++) energy += x[s + i] ** 2;
    if (energy / window < 1e-6) {
      pitches.push(null);
      continue;
    }
    let sum = 0;
    for (let lag = 1; lag <= longest; lag++) {
      let d = 0;
      for (let i = 0; i < window; i++) d += (x[s + i] - x[s + i + lag]) ** 2;
      sum += d;
      diff[lag] = (d * lag) / (sum || 1);
    }
    let lag = shortest;
    while (lag < longest && !(diff[lag] < 0.2 && diff[lag] <= diff[lag + 1])) lag++;
    if (lag >= longest) {
      pitches.push(null);
      continue;
    }
    const [a, b, c] = [diff[lag - 1], diff[lag], diff[lag + 1]];
    const exact = lag + (a - c) / (2 * (a - 2 * b + c) || 1);
    pitches.push(69 + 12 * Math.log2(rate / exact / 440));
  }
  return pitches;
}

/**
 * How much of a stretch is spent on a steady pitch, 0 to 1. Playing and singing hold their notes; speech slides.
 * Measured 2026-12-23: fiddle 0.78 and up, a man singing 0.57 to 0.68, twelve spoken names 0 to 0.48.
 */
export function holdsPitch(samples: Float32Array, sampleRate: number, from: number, to: number): number {
  const pitches = followPitch(samples, sampleRate, from, to);
  const HELD = 12; // 120 ms
  const WOBBLE = 0.6; // semitones, top to bottom
  let voiced = 0;
  let held = 0;
  let counted = 0; // everything before this is counted already
  pitches.forEach((p, i) => {
    if (p === null) return;
    voiced++;
    let low = p;
    let high = p;
    let j = i;
    for (let k = i + 1; k < pitches.length; k++) {
      const q = pitches[k];
      if (q === null) break;
      low = Math.min(low, q);
      high = Math.max(high, q);
      if (high - low > WOBBLE) break;
      j = k;
    }
    if (j - i + 1 < HELD) return;
    held += j + 1 - Math.max(i, counted);
    counted = Math.max(counted, j + 1);
  });
  return voiced ? held / voiced : 0;
}

/** seconds */
const LONGEST_TALK = 15;

/**
 * Leave out talking before the tune ("this one's called...") and after it. To the listening model, speech is a run
 * of short, faint notes with a pause between it and the playing. A sung or timid phrase can look the same, so a
 * part only goes if its pitch slides too: a few stray notes are a nuisance, but losing real music is much worse.
 */
export function trimTalking(notes: ReadonlyArray<OTTNote>, samples: Float32Array, sampleRate: number): OTTNote[] {
  const parts: OTTNote[][] = [];
  for (const n of notes) {
    const last = parts[parts.length - 1];
    if (last && n.startTimeSeconds - end(last[last.length - 1]) < 0.3) last.push(n);
    else parts.push([n]);
  }
  if (!parts.length) return [];
  // the playing is whatever sounds longest
  const length = (p: OTTNote[]) => p.reduce((s, n) => s + n.durationSeconds * n.amplitude, 0);
  const tune = parts.reduce((b, p, i) => (length(p) > length(parts[b]) ? i : b), 0);
  const loud = median(parts[tune].map((n) => n.amplitude));
  const talking = (p: OTTNote[]) =>
    median(p.map((n) => n.durationSeconds)) < 0.2 &&
    median(p.map((n) => n.amplitude)) < loud * 0.85 &&
    holdsPitch(samples, sampleRate, p[0].startTimeSeconds, end(p[p.length - 1])) < 0.5;
  // Only what's before the first music and after the last can be talking about it, and nobody introduces a tune for
  // long. In a noisy jam a stretch of playing can pass for speech, and must not take everything beyond it along.
  let from = 0;
  while (from < tune && talking(parts[from])) from++;
  if (from && parts[from][0].startTimeSeconds - parts[0][0].startTimeSeconds > LONGEST_TALK) from = 0;
  let to = parts.length - 1;
  while (to > tune && talking(parts[to])) to--;
  const last = parts[parts.length - 1];
  if (end(last[last.length - 1]) - end(parts[to][parts[to].length - 1]) > LONGEST_TALK) to = parts.length - 1;
  return parts.slice(from, to + 1).flat();
}

/** Leave out notes that are only the last one still ringing, or the room: far quieter than the playing. */
export function dropRinging(notes: ReadonlyArray<OTTNote>, samples: Float32Array, sampleRate: number): OTTNote[] {
  const loudness = notes.map((n) => {
    const from = Math.floor(n.startTimeSeconds * sampleRate);
    const to = Math.min(samples.length, from + Math.floor(0.12 * sampleRate));
    let sum = 0;
    for (let i = from; i < to; i++) sum += samples[i] * samples[i];
    return Math.sqrt(sum / Math.max(1, to - from));
  });
  const usual = median(loudness);
  return notes.filter((_, i) => loudness[i] > usual * 0.1);
}
