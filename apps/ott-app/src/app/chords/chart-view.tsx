import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import {
  allChords,
  chordName,
  chordsIn,
  placeAt,
  sameChord,
  type ByHand,
  type Cell,
  type Chart,
  type Chord,
  type ModalKey,
} from '@old-time-tunes/ott-react-playback';
import styles from './chords.module.css';

const ACROSS = 4;
const TIMES = ['once', 'twice'];

type Props = {
  chart: Chart;
  tuneKey: ModalKey;
  url: string | null;
  byHand: ByHand[];
  onChange: (byHand: ByHand[]) => void;
};

/** The bars of one part. The last can be short, in a crooked tune. */
const barsOf = (cells: Cell[], perBar: number) =>
  Array.from({ length: Math.ceil(cells.length / perBar) }, (_, i) =>
    cells.slice(i * perBar, (i + 1) * perBar)
  );
/** The chords of a bar as you'd write them: once each time it changes. */
const changesIn = (bar: Cell[]) =>
  bar.filter((c, i) => !i || !sameChord(c.chord, bar[i - 1].chord));
const oneChord = (bar: Cell[]) =>
  bar.every((c) => sameChord(c.chord, bar[0].chord));

/** The chart, following the recording as it plays. Each part is written once, however often it comes round. */
export function ChartView({ chart, tuneKey, url, byHand, onChange }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const [now, setNow] = useState<ReturnType<typeof placeAt>>(null);
  const [open, setOpen] = useState<{ part: number; bar: number } | null>(null);
  const [split, setSplit] = useState(false);
  const { perBar, parts, played } = chart;
  const name = (c: Chord) => chordName(tuneKey, c);

  // where the sound has got to, every frame while it plays
  const follow = useCallback(() => {
    const at = placeAt(chart, audio.current?.currentTime ?? 0);
    setNow((was) =>
      was?.turn === at?.turn && was?.cell === at?.cell ? was : at
    );
  }, [chart]);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    follow();
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      follow();
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [playing, follow]);

  const nowPart = now ? played[now.turn].part : -1;
  const nowBar = now ? Math.floor(now.cell / perBar) : -1;
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (playing && !open)
      current.current?.scrollIntoView?.({ block: 'nearest' });
  }, [playing, open, nowPart, nowBar]);

  const sounding = now ? parts[nowPart].cells[now.cell]?.chord : undefined;
  /** the next different chord, looking on into the next part */
  const coming = () => {
    if (!now || !sounding) return undefined;
    for (let t = now.turn; t < played.length; t++) {
      const turn = played[t];
      const cells = parts[turn.part].cells.slice(0, turn.times.length - 1);
      const next = cells
        .slice(t === now.turn ? now.cell + 1 : 0)
        .find((c) => !sameChord(c.chord, sounding));
      if (next) return next.chord;
    }
    return undefined;
  };
  const upNext = coming();

  /** the seconds covered by one half bar, each time it's played */
  const spans = (part: number, cell: number) =>
    played
      .filter((t) => t.part === part && cell + 1 < t.times.length)
      .map((t) => [t.times[cell], t.times[cell + 1]]);
  const without = (part: number, cells: number[]) =>
    byHand.filter(
      ({ at }) =>
        !cells.some((c) => spans(part, c).some(([a, b]) => a <= at && at < b))
    );
  const put = (part: number, cells: number[], chord: Chord) =>
    onChange([
      ...without(part, cells),
      ...cells.map((c) => {
        const [[a, b]] = spans(part, c);
        return { at: (a + b) / 2, chord };
      }),
    ]);

  const playFrom = (part: number, bar: number) => {
    if (!audio.current) return;
    audio.current.currentTime = spans(part, bar * perBar)[0][0];
    void audio.current.play().catch(() => undefined);
  };

  const title = (label: string) =>
    label === ''
      ? 'The tune'
      : label === 'Start'
      ? 'Before the first whole part'
      : label === 'End'
      ? 'The ending'
      : `${label} part`;

  const editor = (part: number, bar: number) => {
    const cells = barsOf(parts[part].cells, perBar)[bar];
    const first = bar * perBar;
    const all = cells.map((_, i) => first + i);
    const apart = cells.length > 1 && (split || !oneChord(cells));
    const choices = (ids: number[], cell: Cell, label: string) => {
      const usual = chordsIn(tuneKey);
      const known = usual.some((c) => sameChord(c, cell.chord))
        ? usual
        : [cell.chord, ...usual];
      return (
        <div role="group" aria-label={label} className={styles.chords}>
          {known.map((c) => (
            <button
              key={name(c)}
              aria-pressed={sameChord(c, cell.chord)}
              onClick={() => put(part, ids, c)}
            >
              {name(c)}
            </button>
          ))}
          <select
            aria-label={`${label}, another chord`}
            value=""
            onChange={(e) => {
              const c = allChords(tuneKey)[Number(e.target.value)];
              if (e.target.value && c) put(part, ids, c);
            }}
          >
            <option value="">Other</option>
            {allChords(tuneKey).map((c, i) => (
              <option key={i} value={i}>
                {name(c)}
              </option>
            ))}
          </select>
        </div>
      );
    };
    return (
      <div className={styles.editor}>
        <div className={styles.editorHead}>
          <h3>Bar {bar + 1}</h3>
          <button className={styles.plain} onClick={() => setOpen(null)}>
            Done
          </button>
        </div>
        {cells.some((c) => !c.sure) && (
          <p>
            We’re not sure here. It could also be{' '}
            {name((cells.find((c) => !c.sure) as Cell).other)}.
          </p>
        )}
        {apart ? (
          [0, 1].map((h) => {
            const half = Math.ceil(cells.length / 2);
            const ids = all.slice(h * half, (h + 1) * half);
            const label = h ? 'Second half' : 'First half';
            return (
              <Fragment key={label}>
                <p>{label}</p>
                {choices(ids, cells[h * half], label)}
              </Fragment>
            );
          })
        ) : (
          <>{choices(all, cells[0], 'The whole bar')}</>
        )}
        <div className={styles.row}>
          {url && (
            <button
              className={styles.outline}
              onClick={() => playFrom(part, bar)}
            >
              Play from here
            </button>
          )}
          {cells.length > 1 && !apart && (
            <button className={styles.outline} onClick={() => setSplit(true)}>
              Two chords in this bar
            </button>
          )}
          {cells.some((c) => c.byHand) && (
            <button
              className={styles.outline}
              onClick={() => {
                onChange(without(part, all));
                setSplit(false);
              }}
            >
              Put our guess back
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <section className={styles.chart} aria-label="Chords">
      <p className={styles.warn}>
        <strong>A starting point, not the answer.</strong> A fiddle by itself
        only hints at its chords, so some of these will be wrong. Tap a bar to
        change it.
      </p>
      {url && (
        <div className={styles.now}>
          <p>
            <strong>{sounding ? name(sounding) : 'Play it'}</strong>
            <span>
              {sounding
                ? upNext
                  ? `then ${name(upNext)}`
                  : 'to the end'
                : 'and the chart follows along'}
            </span>
          </p>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <audio
            ref={audio}
            controls
            src={url}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onSeeked={follow}
          />
        </div>
      )}
      {parts.map((part, p) => {
        const bars = barsOf(part.cells, perBar);
        const turns = played
          .map((t, i) => ({ ...t, i }))
          .filter((t) => t.part === p);
        const turn = turns.findIndex((t) => t.i === now?.turn);
        return (
          <div key={part.label} className={styles.part}>
            <h2>
              {title(part.label)}
              {turns.length > 1 && (
                <small>
                  {turn >= 0
                    ? `time ${turn + 1} of ${turns.length}`
                    : `played ${
                        TIMES[turns.length - 1] ?? `${turns.length} times`
                      }`}
                </small>
              )}
            </h2>
            <div className={styles.bars}>
              {bars.map((bar, b) => {
                const here = p === nowPart && b === nowBar;
                const chords = changesIn(bar);
                const lastOfRow =
                  b % ACROSS === ACROSS - 1 || b === bars.length - 1;
                const inRow =
                  open?.part === p &&
                  Math.floor(open.bar / ACROSS) === Math.floor(b / ACROSS);
                return (
                  <Fragment key={b}>
                    <button
                      ref={here ? current : undefined}
                      className={[
                        styles.bar,
                        bar.some((c) => c.byHand) ? styles.byHand : '',
                        here ? styles.here : '',
                      ].join(' ')}
                      aria-expanded={open?.part === p && open.bar === b}
                      aria-current={here ? 'true' : undefined}
                      aria-label={`Bar ${b + 1}, ${chords
                        .map((c) => name(c.chord))
                        .join(' then ')}${
                        bar.some((c) => !c.sure) ? ', not sure' : ''
                      }`}
                      onClick={() => {
                        setSplit(false);
                        setOpen(
                          open?.part === p && open.bar === b
                            ? null
                            : { part: p, bar: b }
                        );
                      }}
                    >
                      {chords.map((c, i) => (
                        <span key={i}>
                          {name(c.chord)}
                          {!c.sure && <i>?</i>}
                        </span>
                      ))}
                    </button>
                    {lastOfRow && inRow && open && editor(p, open.bar)}
                  </Fragment>
                );
              })}
            </div>
          </div>
        );
      })}
      <p className={styles.quiet}>
        Yellow is our guess, and a question mark means another chord fits nearly
        as well. White is yours.
      </p>
    </section>
  );
}
