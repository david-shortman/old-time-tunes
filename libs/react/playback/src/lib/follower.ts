/** Rethinks the key, bars and chords of a tune as more of it is heard, without changing its mind too readily. */
import type { OTTNote } from '@ot-tunes/notes';
import type { Layout } from './bars';
import {
  ENOUGH_NOTES,
  findChords,
  findKey,
  listen,
  type Chart,
} from './chord-chart';
import { lookAhead, type Ahead } from './look-ahead';
import { sameKey, type KeyGuess, type ModalKey } from './modal-keys';
import { steady } from './song-so-far';

/** A pause this long is between tunes. */
const NEW_TUNE_S = 5;
/** Only the last few times through matter, and remembering more would slow a phone down. */
const REMEMBER_S = 200;
/** It changes its mind about the key only when it has thought so this many times running. */
const TIMES_TO_CONVINCE = 3;

export type Understood = {
  key: KeyGuess;
  layout: Layout;
  chart: Chart;
  pulse: number[];
};
export type Thought = {
  /** seconds since the last note */
  silence: number;
  /** a new tune began: forget everything before this moment, and what we thought */
  startOver?: number;
  /** nothing before this moment is needed any more */
  forget?: number;
};

export class Follower {
  latest: Understood | null = null;
  private held: ModalKey | null = null;
  private doubts = 0;
  private crooked = false;

  reset() {
    this.latest = null;
    this.held = null;
    this.doubts = 0;
    this.crooked = false;
  }

  /** `seconds`: how much has been listened to. */
  think(
    { melody, heard }: { melody: OTTNote[]; heard: OTTNote[] },
    seconds: number
  ): Thought {
    const endOf = (n: OTTNote) => n.startTimeSeconds + n.durationSeconds;
    const last = melody[melody.length - 1];
    const silence = last ? seconds - endOf(last) : Infinity;
    const gap = melody.findIndex(
      (n, i) => i > 0 && n.startTimeSeconds - endOf(melody[i - 1]) > NEW_TUNE_S
    );
    if (gap > 0) {
      this.reset();
      return { silence, startOver: melody[gap].startTimeSeconds - 0.05 };
    }
    if (melody.length < ENOUGH_NOTES) return { silence };

    // once could be chance, and taking a straight tune for crooked upsets the whole chart
    let l = listen(melody, heard);
    const crooked = l.phrase !== null;
    if (crooked && !this.crooked) l = listen(melody, heard, false);
    this.crooked = crooked;
    const was = this.latest;
    const { keys, layout } = findKey(l, {
      live: true,
      before: was
        ? {
            barLength: was.layout.barLength,
            seconds: was.pulse[was.layout.firstBar],
          }
        : undefined,
    });
    const [best] = keys;
    if (!this.held || sameKey(this.held, best.key)) this.doubts = 0;
    else this.doubts++;
    // early on there's nothing worth holding on to
    if (
      !this.held ||
      this.doubts >= TIMES_TO_CONVINCE ||
      layout.sections.length < 2
    ) {
      this.held = best.key;
      this.doubts = 0;
    }
    const chosen = this.held;
    this.latest = {
      key: keys.find((k) => sameKey(k.key, chosen)) ?? best,
      layout,
      chart: steady(
        was?.chart ?? null,
        findChords(l, layout, chosen, [], true)
      ),
      pulse: l.pulse,
    };
    if (seconds - melody[0].startTimeSeconds <= REMEMBER_S) return { silence };
    // let go up to the start of an A part, so the parts keep their names
    const from = [...layout.sections]
      .reverse()
      .find(
        (s) => s.label === 'A' && seconds - l.pulse[s.from] > REMEMBER_S / 2
      );
    return { silence, forget: from && l.pulse[from.from] - 0.1 };
  }

  /** Where the tune should be at this moment. Null until there's something to go on. */
  at(seconds: number): Ahead | null {
    const u = this.latest;
    if (!u) return null;
    const { tonic, mode } = u.key.key;
    const minor = mode === 'dorian' || mode === 'minor';
    return lookAhead(u, u.layout, u.chart, { root: tonic, minor }, seconds);
  }
}
