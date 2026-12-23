import type { TuneRecord } from '@ot-tunes/library';
import { stringsFor } from '@old-time-tunes/ott-react-playback';

/** The key to spell notes in: what a person said if they did, or what we heard. Never shown as a fact. */
export const spellingKey = (tune: TuneRecord): string | undefined =>
  /^[A-G]/.test(tune.key) ? tune.key : tune.grid?.key;

/** The strings under the player's fingers. Null for other instruments: we only know fingers on a fiddle. */
export const stringsOf = (tune: TuneRecord) =>
  tune.instrument === 'fiddle' ? stringsFor(tune.tuning) : null;
