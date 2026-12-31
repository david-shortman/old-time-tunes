import type { OTTNote } from '@ot-tunes/notes';
import type {
  ByHand,
  LayoutChoice,
  Mark,
  ModalKey,
} from '@old-time-tunes/ott-react-playback';

/**
 * What someone changed on a chart, and what was heard in the recording. On this device only: the account's rules
 * don't have a place for charts yet, and would turn away a recording that carried one.
 */
const CHANGES = 'ott-chords-';
const HEARD = 'ott-heard-';

export type Changes = {
  key?: ModalKey;
  layout?: LayoutChoice;
  chords?: ByHand[];
  /** tapped along: where bars and parts start */
  marks?: Mark[];
};
export type Heard = { melody: OTTNote[]; heard: OTTNote[] };

export function readChanges(id: string): Changes {
  try {
    return JSON.parse(window.localStorage.getItem(CHANGES + id) ?? '{}');
  } catch {
    return {};
  }
}

/** False when the device wouldn't keep it. */
export function keepChanges(id: string, changes: Changes): boolean {
  const write = () => {
    if (
      changes.key ||
      changes.layout ||
      changes.chords?.length ||
      changes.marks?.length
    )
      window.localStorage.setItem(CHANGES + id, JSON.stringify(changes));
    else window.localStorage.removeItem(CHANGES + id);
  };
  try {
    write();
    return true;
  } catch {
    try {
      forgetHeard(); // someone's own work matters more than saving us a listen
      write();
      return true;
    } catch {
      return false;
    }
  }
}

type Packed = [start: number, length: number, pitch: number, loud: number][];
const pack = (notes: OTTNote[]): Packed =>
  notes.map((n) => [
    Math.round(n.startTimeSeconds * 1000),
    Math.round(n.durationSeconds * 1000),
    n.pitchMidi,
    Math.round(n.amplitude * 100),
  ]);
const unpack = (packed: Packed): OTTNote[] =>
  packed.map(([start, length, pitchMidi, loud]) => ({
    noteName: '',
    startTimeSeconds: start / 1000,
    durationSeconds: length / 1000,
    amplitude: loud / 100,
    pitchBends: [],
    pitchMidi,
  }));

export function readHeard(id: string): Heard | null {
  try {
    const kept = JSON.parse(window.localStorage.getItem(HEARD + id) ?? 'null');
    return kept && { melody: unpack(kept[0]), heard: unpack(kept[1]) };
  } catch {
    return null;
  }
}

const forgetHeard = () =>
  Object.keys(window.localStorage)
    .filter((k) => k.startsWith(HEARD))
    .forEach((k) => window.localStorage.removeItem(k));

/** Only saves listening again, so it goes when there's no room. */
export function keepHeard(id: string, { melody, heard }: Heard) {
  const text = JSON.stringify([pack(melody), pack(heard)]);
  try {
    window.localStorage.setItem(HEARD + id, text);
  } catch {
    try {
      forgetHeard();
      window.localStorage.setItem(HEARD + id, text);
    } catch {
      // private browsing: it listens again next time
    }
  }
}
