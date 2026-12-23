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

/**
 * Leave out talking before the tune ("this one's called...") and after it. To the listening model, speech is
 * a run of short, faint notes with a pause between it and the playing.
 */
export function trimTalking(notes: ReadonlyArray<OTTNote>): OTTNote[] {
  const parts: OTTNote[][] = [];
  for (const n of notes) {
    const last = parts[parts.length - 1];
    if (last && n.startTimeSeconds - end(last[last.length - 1]) < 0.3) last.push(n);
    else parts.push([n]);
  }
  // the playing is whatever sounds longest
  const length = (p: OTTNote[]) => p.reduce((s, n) => s + n.durationSeconds * n.amplitude, 0);
  const tune = parts.reduce((b, p, i) => (length(p) > length(parts[b]) ? i : b), 0);
  if (!parts.length) return [];
  const loud = median(parts[tune].map((n) => n.amplitude));
  const talking = (p: OTTNote[]) =>
    median(p.map((n) => n.durationSeconds)) < 0.2 && median(p.map((n) => n.amplitude)) < loud * 0.85;
  let from = tune;
  while (from > 0 && !talking(parts[from - 1])) from--;
  let to = tune;
  while (to < parts.length - 1 && !talking(parts[to + 1])) to++;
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
