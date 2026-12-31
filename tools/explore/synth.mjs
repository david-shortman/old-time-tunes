/** Turns made-up tunes into sound, for the chord tests. */
const RATE = 22050;
export const NAMES = 'C D♭ D E♭ E F F♯ G A♭ A B♭ B'.split(' ');
/** One spelling for each note, to compare with. */
export const plain = (s) =>
  s
    .replace('C♯', 'D♭')
    .replace('G♯', 'A♭')
    .replace('D♯', 'E♭')
    .replace('A♯', 'B♭')
    .replace('G♭', 'F♯');

/** A bowed string: a softened sawtooth with a little vibrato. */
function bow(out, n, hz) {
  const from = Math.floor(n.startTimeSeconds * RATE);
  const length = Math.floor(n.durationSeconds * RATE);
  const partials = Math.min(12, Math.floor(RATE / 2.2 / hz));
  let phase = 0;
  for (let i = 0; i < length && from + i < out.length; i++) {
    const t = i / RATE;
    phase += (2 * Math.PI * hz * (1 + 0.003 * Math.sin(35 * t))) / RATE;
    let v = 0;
    for (let p = 1; p <= partials; p++) v += Math.sin(p * phase) / p ** 1.3;
    const env = Math.min(1, t / 0.02, (length - i) / RATE / 0.03);
    out[from + i] += v * env * n.amplitude * 0.16;
  }
}
/** A plucked string, after Karplus and Strong. */
function pluck(out, n, hz, random) {
  const from = Math.floor(n.startTimeSeconds * RATE);
  const string = Float32Array.from(
    { length: Math.round(RATE / hz) },
    () => random() * 2 - 1
  );
  for (let i = 0; i < RATE * 1.2 && from + i < out.length; i++) {
    const k = i % string.length;
    const v = string[k];
    string[k] = 0.497 * (v + string[(k + 1) % string.length]);
    out[from + i] += v * n.amplitude * 0.3;
  }
}
export function sound(tune, cents = 0) {
  const last = tune.chords[tune.chords.length - 1].end;
  const out = new Float32Array(Math.ceil((last + 1) * RATE));
  let s = 1;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (const n of tune.heard) {
    const hz = 440 * 2 ** ((n.pitchMidi - 69 + cents / 100) / 12);
    if (n.pitchMidi < 55 || (n.amplitude <= 0.4 && !tune.melody.includes(n)))
      pluck(out, n, hz, random);
    else bow(out, n, hz);
  }
  const loudest = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const wav = Buffer.alloc(44 + out.length * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + out.length * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(out.length * 2, 40);
  out.forEach((v, i) =>
    wav.writeInt16LE(
      Math.round(((v / loudest) * 0.8 + (random() - 0.5) * 0.004) * 32767),
      44 + i * 2
    )
  );
  return wav;
}
