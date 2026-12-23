/** First-position fiddle fingering derived from a MIDI pitch, for however the fiddle is tuned. */

export type OpenString = {
  /** "A", or "low A" when the fiddle has two of them */
  name: string;
  letter: string;
  pitch: number;
};

export type Fingering = {
  /** the string's name, e.g. "D" or "low E" */
  string: string;
  /** which string: 0 is the lowest */
  place: number;
  /** 0 = open string, 1–4 = finger number */
  finger: 0 | 1 | 2 | 3 | 4;
  /** semitones above the open string */
  semitones: number;
  /** 'low' / 'high' placement of the finger, when it matters */
  variant: '' | 'low' | 'high';
  /** e.g. "A string, 2nd finger (high)" */
  label: string;
};

const string = (name: string, pitch: number): OpenString => ({
  name,
  letter: name.split(' ').pop() ?? name,
  pitch,
});

/** Lowest string first. */
export const STANDARD: ReadonlyArray<OpenString> = [
  string('G', 55),
  string('D', 62),
  string('A', 69),
  string('E', 76),
];

const TUNINGS: Record<string, ReadonlyArray<OpenString>> = {
  GDAE: STANDARD,
  AEAE: [
    string('low A', 57),
    string('low E', 64),
    string('A', 69),
    string('E', 76),
  ],
  ADAE: [
    string('low A', 57),
    string('D', 62),
    string('A', 69),
    string('E', 76),
  ],
  GDAD: [
    string('G', 55),
    string('low D', 62),
    string('A', 69),
    string('high D', 74),
  ],
  'AEAC#': [
    string('low A', 57),
    string('E', 64),
    string('A', 69),
    string('C#', 73),
  ],
  DDAD: [
    string('low D', 50),
    string('middle D', 62),
    string('A', 69),
    string('high D', 74),
  ],
};

/**
 * The strings of a tuning written like "AEAE (cross A)". Standard when nobody has said.
 * Null for one we don't know: better no finger than a wrong one.
 */
export function stringsFor(tuning?: string): ReadonlyArray<OpenString> | null {
  const name = tuning?.trim().split(/[\s(]/)[0].toUpperCase();
  return name ? TUNINGS[name] ?? null : STANDARD;
}

const FINGER_FOR_SEMITONES: ReadonlyArray<
  [0 | 1 | 2 | 3 | 4, '' | 'low' | 'high']
> = [
  [0, ''], // open
  [1, 'low'], // half step
  [1, 'high'], // whole step
  [2, 'low'],
  [2, 'high'],
  [3, ''],
  [3, 'high'], // or low 4th
  [4, ''],
];

const ORDINAL = ['open', '1st', '2nd', '3rd', '4th'];

export function violinFingering(
  midi: number,
  strings: ReadonlyArray<OpenString> = STANDARD
): Fingering | null {
  // highest string first, so the lowest finger number wins
  for (let place = strings.length - 1; place >= 0; place--) {
    const { name, pitch } = strings[place];
    const semitones = midi - pitch;
    if (semitones >= 0 && semitones <= 7) {
      const [finger, variant] = FINGER_FOR_SEMITONES[semitones];
      const where =
        finger === 0
          ? 'open'
          : `${ORDINAL[finger]} finger${variant ? ` (${variant})` : ''}`;
      return {
        string: name,
        place,
        finger,
        semitones,
        variant,
        label: `${name} string, ${where}`,
      };
    }
  }
  const place = strings.length - 1;
  const top = strings[place];
  if (midi > top.pitch + 7) {
    // Above first position on the top string: report it rather than guess a shift.
    return {
      string: top.name,
      place,
      finger: 4,
      semitones: midi - top.pitch,
      variant: '',
      label: `${top.name} string, above first position`,
    };
  }
  return null;
}

const NOTE_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
];

/** Scientific pitch notation: 60 → C4, 69 → A4. */
export function midiToNoteName(midi: number): string {
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}
