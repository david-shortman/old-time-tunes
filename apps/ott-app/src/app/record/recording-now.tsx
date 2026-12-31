import { formatDuration } from '../lib/repository';
import type { useRecorder } from './use-recorder';
import styles from './record.module.css';

/** The whole screen while a take is being recorded: the clock, the level, and Stop. */
export function RecordingNow({ rec }: { rec: ReturnType<typeof useRecorder> }) {
  return (
    <main data-full className={`${styles.screen} ${styles.stage}`}>
      <p className={styles.live}>
        <span className={styles.dot} aria-hidden />
        Recording
      </p>
      <p className={styles.clock}>{formatDuration(rec.seconds)}</p>
      <svg
        className={styles.levels}
        viewBox="0 0 358 100"
        role="img"
        aria-label="Sound level"
      >
        {rec.levels.map((v, i) => (
          <line
            key={i}
            x1={4 + i * 10}
            x2={4 + i * 10}
            y1={50 - 3 - v * 44}
            y2={50 + 3 + v * 44}
          />
        ))}
      </svg>
      <p role="status" className={rec.unheard ? styles.unheard : styles.quiet}>
        {rec.unheard
          ? 'We can’t hear anything. Stop, then check the microphone.'
          : 'Saving as you play. Keep this open.'}
      </p>
      <button className={styles.stop} onClick={rec.stop}>
        Stop
      </button>
    </main>
  );
}
