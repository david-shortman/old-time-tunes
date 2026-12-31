import type { LayoutChoice } from '@old-time-tunes/ott-react-playback';
import styles from './chords.module.css';

const LENGTHS = [
  { barLength: 8, label: '4 beats' },
  { barLength: 6, label: '3 beats' },
  { barLength: 4, label: 'Half as long' },
  { barLength: 32, label: 'Twice as long' },
];

type Props = {
  layout: { barLength: number; firstBar: number };
  choice?: LayoutChoice;
  onChange: (choice: LayoutChoice | undefined) => void;
};

/** For when the bars came out wrong: how long one is, and where the first begins. */
export function BarLines({ layout, choice, onChange }: Props) {
  const { barLength, firstBar } = layout;
  const move = (by: number) => {
    // before the very first note there's nothing, so go round to the same place in the next bar
    const next = firstBar + by;
    onChange({ barLength, firstBar: next < 0 ? next + barLength : next });
  };
  return (
    <details className={styles.card} open={Boolean(choice) || undefined}>
      <summary>Do the bars look off?</summary>
      <p id="bar-length">How long is a bar?</p>
      <div role="group" aria-labelledby="bar-length" className={styles.lengths}>
        {LENGTHS.map((l) => (
          <button
            key={l.barLength}
            aria-pressed={barLength === l.barLength}
            onClick={() => onChange({ barLength: l.barLength })}
          >
            {l.label}
          </button>
        ))}
      </div>
      <p>Where does the first bar start?</p>
      <div className={styles.row}>
        <button className={styles.outline} onClick={() => move(-1)}>
          A note earlier
        </button>
        <button className={styles.outline} onClick={() => move(1)}>
          A note later
        </button>
        {choice && (
          <button
            className={styles.outline}
            onClick={() => onChange(undefined)}
          >
            Put our bars back
          </button>
        )}
      </div>
    </details>
  );
}
