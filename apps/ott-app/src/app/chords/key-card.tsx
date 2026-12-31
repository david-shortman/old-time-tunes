import { useState } from 'react';
import type { OTTNote } from '@ot-tunes/notes';
import {
  MODES,
  howSure,
  keyName,
  missingTelltale,
  runnerUp,
  sameKey,
  type KeyGuess,
  type ModalKey,
} from '@old-time-tunes/ott-react-playback';
import styles from './chords.module.css';

type Props = {
  chosen: ModalKey;
  by: 'us' | 'library' | 'hand';
  /** what we heard, likeliest first */
  heard: KeyGuess[];
  melody: ReadonlyArray<OTTNote>;
  /** undefined: go back to what it was before anyone touched it */
  onChoose: (key: ModalKey | undefined) => void;
};

/** The key, how sure we are, and what else it might be. Yellow while it's our guess. */
export function KeyCard({ chosen, by, heard, melody, onChoose }: Props) {
  const [picking, setPicking] = useState(false);
  const [best] = heard;
  const next = runnerUp(heard);
  const sure = howSure(best.chance);
  const missing = next && missingTelltale(melody, best.key, next.key);

  return (
    <section className={by === 'us' ? styles.guessCard : styles.card}>
      <h2>{by === 'us' ? 'Likely key' : 'Key'}</h2>
      <p className={styles.key}>{keyName(chosen)}</p>
      {by === 'us' ? (
        <p>
          {sure === 'just a guess' ? 'This is just a guess.' : `We’re ${sure}.`}
          {next && ` It could also be ${keyName(next.key)}.`}
          {missing &&
            ` The ${missing} is what tells those two apart, and this tune hardly plays it.`}
        </p>
      ) : (
        <p>
          {by === 'hand'
            ? 'You chose this.'
            : 'It’s down as this in your tunes.'}{' '}
          {sameKey(best.key, chosen)
            ? `We hear the same, and we’re ${
                sure === 'just a guess' ? 'only guessing' : sure
              }.`
            : `What we heard was ${keyName(best.key)}${
                sure === 'just a guess' ? ', but only as a guess' : `, ${sure}`
              }.`}
        </p>
      )}
      <div className={styles.row}>
        {by === 'us' && next && (
          <button className={styles.outline} onClick={() => onChoose(next.key)}>
            Try {keyName(next.key)}
          </button>
        )}
        {by === 'hand' && (
          <button
            className={styles.outline}
            onClick={() => onChoose(undefined)}
          >
            Undo
          </button>
        )}
        {by === 'library' && !sameKey(best.key, chosen) && (
          <button className={styles.outline} onClick={() => onChoose(best.key)}>
            Try {keyName(best.key)}
          </button>
        )}
        <button
          className={styles.outline}
          aria-expanded={picking}
          onClick={() => setPicking(!picking)}
        >
          {picking ? 'Done' : 'Change the key'}
        </button>
      </div>
      {picking && (
        <div className={styles.picker}>
          <div role="group" aria-label="Home note" className={styles.tonics}>
            {Array.from({ length: 12 }, (_, tonic) => (
              <button
                key={tonic}
                aria-pressed={chosen.tonic === tonic}
                onClick={() => onChoose({ tonic, mode: chosen.mode })}
              >
                {keyName({ tonic, mode: chosen.mode }).split(' ')[0]}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Kind of key" className={styles.modes}>
            {MODES.map((mode) => (
              <button
                key={mode}
                aria-pressed={chosen.mode === mode}
                onClick={() => onChoose({ tonic: chosen.tonic, mode })}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
