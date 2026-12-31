/**
 * Two small neural networks, trained by us on about 900 written folk tunes with chords (see docs/key-and-chords.md).
 * One knows what the start of a part looks like, the other what chords people put under a tune. They run right here:
 * a few matrix sums, no library and nothing to download.
 */
import { CHORD_SENSE, START_SENSE } from './tune-sense-weights';

/** A network's numbers, squeezed to a byte each, and how much to scale each table by. */
export type Packed = {
  tables: { name: string; shape: number[]; scale: number }[];
  bytes: string;
};

type Tables = Record<string, { shape: number[]; at: Float32Array }>;

export function unpack({ tables, bytes }: Packed): Tables {
  const raw = atob(bytes);
  const found: Tables = {};
  let from = 0;
  for (const { name, shape, scale } of tables) {
    const at = new Float32Array(shape.reduce((a, b) => a * b, 1));
    for (let i = 0; i < at.length; i++) {
      const byte = raw.charCodeAt(from++);
      at[i] = (byte > 127 ? byte - 256 : byte) * scale;
    }
    // kept in the order `along` reads it, which is several times quicker
    if (shape.length === 3) {
      const [outs, ins, wide] = shape;
      const was = at.slice();
      let cell = 0;
      for (let w = 0; w < wide; w++)
        for (let o = 0; o < outs; o++)
          for (let i = 0; i < ins; i++)
            at[cell++] = was[(o * ins + i) * wide + w];
    }
    found[name] = { shape, at };
  }
  return found;
}

/** Rows of numbers: a row for each moment, a column for each thing known about it. */
type Rows = Float32Array[];

function dense(t: Tables, name: string, x: Float32Array): Float32Array {
  const { shape, at } = t[`${name}.weight`];
  const add = t[`${name}.bias`].at;
  const out = new Float32Array(shape[0]);
  for (let o = 0; o < shape[0]; o++) {
    let sum = add[o];
    const row = o * shape[1];
    for (let i = 0; i < shape[1]; i++) sum += at[row + i] * x[i];
    out[o] = sum;
  }
  return out;
}

/** Looks along the rows a few at a time. Its table goes by place, then what comes out, then what goes in. */
function along(
  t: Tables,
  name: string,
  x: Rows,
  stride: number,
  pad: number,
  /** what's been worked out already, by where it is in the tune. Only the ends of a window depend on the window. */
  known?: { by: Map<number, Float32Array>; from: number; step: number }
): Rows {
  const { shape, at } = t[`${name}.weight`];
  const [outs, ins, wide] = shape;
  const add = t[`${name}.bias`].at;
  const count = Math.floor((x.length + 2 * pad - wide) / stride) + 1;
  return Array.from({ length: count }, (_, k) => {
    const place =
      known && k > 0 && k < count - 1 ? known.from + k * known.step : null;
    const before = place !== null && known?.by.get(place);
    if (before) return before;
    const out = new Float32Array(add);
    for (let w = 0; w < wide; w++) {
      const row = x[k * stride + w - pad];
      if (!row) continue;
      let cell = w * outs * ins;
      for (let o = 0; o < outs; o++) {
        let sum = 0;
        for (let i = 0; i < ins; i++) sum += at[cell++] * row[i];
        out[o] += sum;
      }
    }
    if (known) for (let o = 0; o < outs; o++) out[o] = Math.max(0, out[o]);
    if (place !== null) known?.by.set(place, out);
    return out;
  });
}

const relu = (x: Float32Array) => x.map((v) => Math.max(0, v));

const size = (v: ArrayLike<number>) => {
  let sum = 0;
  for (let i = 0; i < v.length; i++) sum += v[i] * v[i];
  return Math.sqrt(sum);
};

export function softmax(x: ArrayLike<number>): number[] {
  const list = Array.from(x);
  const top = Math.max(...list);
  const e = list.map((v) => Math.exp(v - top));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
}

/** How many running notes the network looks at before a part, and after its sixty-four. */
export const LOOKS_BACK = 32;
export const LOOKS_ON = 24;
const LOOKS = LOOKS_BACK + 64 + LOOKS_ON;

let start: Tables | null = null;
let chords: Tables | null = null;

/**
 * How much each place looks like the start of a part; higher is likelier. `melody` has a row for each running note:
 * how much of it each of the twelve notes sounded, counting up from the key's home note.
 */
export function startsAt(
  melody: ReadonlyArray<ArrayLike<number>>,
  places: ReadonlyArray<number>
): number[] {
  const t = (start ??= unpack(START_SENSE));
  const loud =
    melody.reduce((sum, row) => sum + size(row), 0) / melody.length + 1e-6;
  // what's sounding, then what's just been struck
  const seen = melody.map((row, i) => {
    const out = new Float32Array(24);
    const last = melody[Math.max(0, i - 1)];
    for (let p = 0; p < 12; p++) {
      out[p] = row[p] / loud;
      out[12 + p] = Math.max(0, (row[p] - last[p]) / loud);
    }
    return out;
  });
  const heard = seen.map((row) => relu(dense(t, 'e', row)));
  const silent = relu(dense(t, 'e', new Float32Array(24)));
  const known = [0, 1, 2].map(() => new Map<number, Float32Array>());
  return places.map((place) => {
    let x: Rows = Array.from(
      { length: LOOKS },
      (_, i) => heard[place - LOOKS_BACK + i] ?? silent
    );
    for (let c = 0; c < 3; c++)
      x = along(t, `c.${c}`, x, 2, 1, {
        by: known[c],
        from: place,
        step: 2 ** (c + 1),
      });
    const wide = x[0].length;
    const flat = new Float32Array(wide * x.length);
    x.forEach((row, k) => row.forEach((v, h) => (flat[h * x.length + k] = v)));
    return dense(t, 'o', relu(dense(t, 'f', flat)))[0];
  });
}

/**
 * The chance of each chord in each half bar: twelve major ones counting up from home, then twelve minor.
 * Four rows of melody to a half bar, and one of bass.
 */
export function chordsUnder(
  melody: ReadonlyArray<ArrayLike<number>>,
  bass: ReadonlyArray<ArrayLike<number>>
): number[][] {
  const t = (chords ??= unpack(CHORD_SENSE));
  const cells = Math.floor(melody.length / 4);
  const all = size(melody.slice(0, cells * 4).map((row) => size(row)));
  const loud = all / Math.sqrt(cells) + 1e-6;
  const deepest = Math.max(0, ...bass.flatMap((b) => Array.from(b))) + 1e-3;
  const whole = new Float32Array(12);
  melody
    .slice(0, cells * 4)
    .forEach((row) => whole.forEach((_, p) => (whole[p] += row[p])));
  const wholeSize = size(whole) + 1e-6;
  let x: Rows = Array.from({ length: cells }, (_, c) => {
    const row = new Float32Array(100);
    const pool = new Float32Array(12);
    for (let s = 0; s < 4; s++)
      for (let p = 0; p < 12; p++) {
        row[s * 12 + p] = melody[c * 4 + s][p] / loud;
        pool[p] += melody[c * 4 + s][p];
      }
    const poolSize = size(pool) + 1e-3;
    for (let p = 0; p < 12; p++) {
      row[48 + p] = pool[p] / poolSize;
      row[60 + p] = (bass[c]?.[p] ?? 0) / deepest;
      row[72 + p] = whole[p] / wholeSize;
    }
    row[84 + (c % 16)] = 1;
    return relu(dense(t, 'i', row));
  });
  for (let c = 0; c < 2; c++) {
    const more = along(t, `c.${c}`, x, 1, 2).map(relu);
    x = x.map((row, i) => row.map((v, h) => v + more[i][h]));
  }
  return x.map((row) => softmax(dense(t, 'o', row)));
}
