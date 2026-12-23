import type { TuneRecord } from '@ot-tunes/library';

/** The key to spell notes in: what a person said if they did, or what we heard. Never shown as a fact. */
export const spellingKey = (tune: TuneRecord): string | undefined =>
  /^[A-G]/.test(tune.key) ? tune.key : tune.grid?.key;
