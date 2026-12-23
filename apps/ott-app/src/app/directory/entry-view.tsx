import Link from 'next/link';
import { pathOf, type Line, type Published, type Ref } from '@ot-tunes/library';
import { HearIt } from './hear-it';
import styles from './directory.module.css';

const short = (tuning?: string) => tuning?.split(' ')[0];

/** A tune, person or place, as anyone sees it. The desk shows the same thing as a preview. */
export function EntryView({ page }: { page: Published }) {
  const { entry, sources, people, places, tunes } = page;
  const number = new Map(sources.map((s, i) => [s.slug, i + 1]));
  const said = (l: Line, i: number) => (
    <p key={i}>
      {l.text}{' '}
      {l.sources.map((s) => (
        <a
          key={s}
          href="#sources"
          className={styles.cite}
          aria-label={`Source ${number.get(s)}`}
        >
          {number.get(s)}
        </a>
      ))}
    </p>
  );
  const tune = entry.kind === 'tune' ? entry : null;

  const archive = tune && tune.elsewhere.length > 0 && (
    <section>
      <h2>Hear it at an archive</h2>
      <ul className={styles.links}>
        {tune.elsewhere.map((e) => (
          <li key={e.url}>
            <a href={e.url} rel="noopener">
              {e.label}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <>
      <header className={styles.head}>
        <h1>{entry.name}</h1>
        {entry.aka.length > 0 && <p>Also called {entry.aka.join(', ')}</p>}
        {entry.kind === 'person' && entry.lived && <p>{entry.lived}</p>}
        {tune && tune.origin !== 'unknown' && (
          <p>
            {tune.origin === 'traditional'
              ? 'Traditional'
              : `Written${tune.writer ? ` by ${tune.writer}` : ''}`}
          </p>
        )}
      </header>

      {tune?.recordings.map((r, i) => (
        <HearIt key={r.id} recording={r} first={i === 0} />
      ))}

      {/* nothing to play here: where it can be heard comes first */}
      {tune && tune.recordings.length === 0 && archive}

      {entry.story.length > 0 && (
        <section className={styles.story} aria-label="Its story">
          {entry.story.map(said)}
        </section>
      )}

      {tune && tune.versions.length > 0 && (
        <section>
          <h2>How it’s played</h2>
          <ul className={styles.plain}>
            {tune.versions.map((v, i) => (
              <li key={i}>
                In {v.key}
                {v.tuning && `, tuned ${short(v.tuning)}`}
                {v.note && `. ${v.note}`}
              </li>
            ))}
          </ul>
        </section>
      )}

      {tune && tune.recordings.length > 0 && archive}

      <Mentions title="Tunes" kind="tune" refs={tunes} />
      <Mentions title="People" kind="person" refs={people} />
      <Mentions title="Places" kind="place" refs={places} />

      {sources.length > 0 && (
        <section id="sources" className={styles.sources}>
          <h2>Where this comes from</h2>
          <ol>
            {sources.map((s) => (
              <li key={s.slug}>
                {s.url ? (
                  <a href={s.url} rel="noopener">
                    {s.name}
                  </a>
                ) : (
                  s.name
                )}
                {[s.by, s.year].filter(Boolean).map((x) => `, ${x}`)}
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}

function Mentions({
  title,
  kind,
  refs,
}: {
  title: string;
  kind: 'tune' | 'person' | 'place';
  refs: Ref[];
}) {
  if (!refs.length) return null;
  return (
    <section>
      <h2>{title}</h2>
      <ul className={styles.links}>
        {refs.map((r) => (
          <li key={r.slug}>
            <Link href={pathOf({ kind, slug: r.slug })} prefetch={false}>
              {r.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
