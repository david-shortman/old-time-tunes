'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  emptyEntry,
  entryId,
  gaps,
  pathOf,
  publicCopy,
  slugify,
  whatsMissing,
  type Entry,
  type Kind,
  type Offer,
  type PageEntry,
  type Published,
} from '@ot-tunes/library';
import { EntryView } from '../directory/entry-view';
import { useAccount } from '../lib/account';
import { openDesk, type Desk, type Report } from '../lib/desk-remote';
import { EditEntry } from './edit-entry';
import { Waiting } from './waiting';
import styles from './desk.module.css';

const KINDS: { kind: Kind; title: string; one: string }[] = [
  { kind: 'tune', title: 'Tunes', one: 'tune' },
  { kind: 'person', title: 'People', one: 'person' },
  { kind: 'place', title: 'Places', one: 'place' },
  { kind: 'source', title: 'Sources', one: 'source' },
];

/** The editor's desk: what's waiting, what's missing, and everything in the directory. */
export default function DeskPage() {
  const { user, editor } = useAccount();
  if (user === undefined) return <Note>Loading…</Note>;
  if (!user)
    return (
      <Note>
        This is the editor’s desk.{' '}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/account">Sign in</a>
      </Note>
    );
  if (!editor)
    return (
      <Note>
        This is the editor’s desk, and this account isn’t set up as an editor.
        If it was just added, reload the page.
      </Note>
    );
  return <TheDesk />;
}

const Note = ({ children }: { children: React.ReactNode }) => (
  <main className={styles.note}>
    <p>{children}</p>
  </main>
);

function TheDesk() {
  const [desk, setDesk] = useState<Desk | null>(null);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [published, setPublished] = useState<Published[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>('tune');
  const [find, setFind] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    const stops: (() => void)[] = [];
    const oops = (e: Error) => setProblem(e.message);
    void openDesk()
      .then((d) => {
        if (gone || !d) return;
        setDesk(d.desk);
        stops.push(
          d.desk.watchEntries(setEntries, oops),
          d.desk.watchPublished(setPublished, oops),
          d.desk.watchOffers(setOffers, oops),
          d.desk.watchOpen(setOpen)
        );
        d.desk
          .reports()
          .then((r) => !gone && setReports(r))
          .catch(oops);
      })
      .catch(oops);
    return () => {
      gone = true;
      stops.forEach((s) => s());
    };
  }, []);

  /** Save the working copy. Shown at once; the watcher confirms it. */
  const save = useCallback(
    async (e: Entry) => {
      const next = { ...e, updatedAt: new Date().toISOString() };
      setEntries((all) => [
        ...(all ?? []).filter((x) => entryId(x) !== entryId(next)),
        next,
      ]);
      await desk?.save(next);
    },
    [desk]
  );

  if (!desk || !entries)
    return <Note>{problem ?? 'Getting your desk ready…'}</Note>;

  const add = async (k: Kind, name: string): Promise<Entry | null> => {
    const fresh = emptyEntry(k, name);
    if (!fresh.slug) return null;
    const there = entries.find((e) => entryId(e) === entryId(fresh));
    if (!there) await save(fresh);
    return there ?? fresh;
  };
  const current = entries.find((e) => entryId(e) === chosen);
  const shown = entries
    .filter(
      (e) =>
        e.kind === kind &&
        slugify(
          `${e.name} ${e.kind === 'source' ? e.by ?? '' : e.aka.join(' ')}`
        ).includes(slugify(find))
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  const typed = find.trim();
  const { noSound, noStory, unsourced } = gaps(entries);

  return (
    <main className={styles.desk} data-chosen={Boolean(current)}>
      <div className={styles.side}>
        <h1>Your desk</h1>
        {problem && (
          <p role="alert" className={styles.problem}>
            {problem}
          </p>
        )}
        <div className={styles.kinds} role="group" aria-label="What to look at">
          {KINDS.map((k) => (
            <button
              key={k.kind}
              aria-pressed={kind === k.kind}
              onClick={() => {
                setKind(k.kind);
                setFind('');
              }}
            >
              {k.title}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!typed) return;
            void add(kind, typed)
              .then((made) => made && setChosen(entryId(made)))
              .then(() => setFind(''))
              .catch((x: Error) => setProblem(x.message));
          }}
        >
          <input
            type="search"
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder="Find one, or type a new name"
            aria-label={`Find or add a ${
              KINDS.find((k) => k.kind === kind)?.one
            }`}
          />
          {typed && !shown.some((e) => slugify(e.name) === slugify(typed)) && (
            <button className={styles.add}>Add “{typed}”</button>
          )}
        </form>
        <ul className={styles.entries}>
          {shown.map((e) => (
            <li key={entryId(e)}>
              <button
                aria-current={entryId(e) === chosen}
                onClick={() => {
                  setChosen(entryId(e));
                  window.scrollTo(0, 0);
                }}
              >
                <span>{e.name}</span>
                <small>{standing(e, published)}</small>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className={styles.work}>
        {current ? (
          <Work
            key={entryId(current)}
            entry={current}
            entries={entries}
            published={published}
            desk={desk}
            save={save}
            add={add}
            close={() => setChosen(null)}
            choose={setChosen}
          />
        ) : (
          <>
            <Waiting
              desk={desk}
              offers={offers}
              reports={reports}
              entries={entries}
              open={open}
              setOpen={(now) => {
                setOpen(now); // answer the tap; the watcher has the last word
                desk.setOpen(now).catch((e: Error) => {
                  setOpen(!now);
                  setProblem(e.message);
                });
              }}
              save={save}
              add={add}
              choose={setChosen}
              cleared={(id) => setReports((r) => r.filter((x) => x.id !== id))}
            />
            <section className={styles.gaps}>
              <h2>Things that would help</h2>
              <Gap
                title="Nothing to hear yet"
                of={noSound}
                choose={setChosen}
              />
              <Gap title="No story yet" of={noStory} choose={setChosen} />
              <Gap
                title="A sentence needs a source"
                of={unsourced}
                choose={setChosen}
              />
              {!noSound.length && !noStory.length && !unsourced.length && (
                <p>
                  {entries.length
                    ? 'Nothing missing. Add another tune?'
                    : 'Start by typing a tune’s name on the left.'}
                </p>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}

const publicOf = (e: Entry, published: Published[]) =>
  published.find((p) => entryId(p.entry) === entryId(e));

/** "Public", or what's different. A source has no page, so nothing to say. */
function standing(e: Entry, published: Published[]): string {
  if (e.kind === 'source') return e.by ?? '';
  const out = publicOf(e, published);
  if (!out) return 'Draft';
  return e.updatedAt > out.publishedAt ? 'Changed' : 'Public';
}

function Gap({
  title,
  of,
  choose,
}: {
  title: string;
  of: Entry[];
  choose: (id: string) => void;
}) {
  if (!of.length) return null;
  return (
    <div>
      <h3>
        {title}: {of.length}
      </h3>
      <p>
        {of.slice(0, 8).map((e) => (
          <button key={entryId(e)} onClick={() => choose(entryId(e))}>
            {e.name}
          </button>
        ))}
        {of.length > 8 && `and ${of.length - 8} more`}
      </p>
    </div>
  );
}

type WorkProps = {
  entry: Entry;
  entries: Entry[];
  published: Published[];
  desk: Desk;
  save: (e: Entry) => Promise<void>;
  add: (k: Kind, name: string) => Promise<Entry | null>;
  close: () => void;
  choose: (id: string) => void;
};

function Work({
  entry,
  entries,
  published,
  desk,
  save,
  add,
  close,
  choose,
}: WorkProps) {
  const [draft, setDraft] = useState(entry);
  const [state, setState] = useState<'saved' | 'typing' | 'saving' | 'failed'>(
    'saved'
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const timer = useRef<number>();
  const latest = useRef(draft);
  latest.current = draft;
  const unsaved = useRef(false);

  const keep = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (!unsaved.current) return;
    unsaved.current = false;
    setState('saving');
    try {
      await save(latest.current);
      setState((s) => (s === 'saving' ? 'saved' : s));
    } catch (e) {
      unsaved.current = true;
      setState('failed');
      setProblem((e as Error).message);
    }
  }, [save]);
  // leaving for another entry keeps what was typed
  useEffect(() => () => void keep(), [keep]);

  const change = (next: Entry) => {
    setDraft(next);
    latest.current = next;
    unsaved.current = true;
    setState('typing');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void keep(), 800);
  };

  const all = useMemo(
    () => entries.map((e) => (entryId(e) === entryId(draft) ? draft : e)),
    [entries, draft]
  );
  const page = draft.kind === 'source' ? null : (draft as PageEntry);
  const out = publicOf(entry, published);
  const missing = whatsMissing(draft, all);
  const held =
    page?.story.filter((l) => l.text.trim() && !l.sources.length).length ?? 0;

  const go = async (what: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await keep();
      await what();
    } catch (e) {
      setProblem(`That didn’t work: ${(e as Error).message}`);
    }
    setBusy(false);
  };

  return (
    <article className={styles.entry}>
      <header className={styles.top}>
        <button className={styles.back} onClick={close}>
          Back to the desk
        </button>
        <span role="status">
          {state === 'saved' && 'Saved'}
          {state === 'typing' && 'Saving soon'}
          {state === 'saving' && 'Saving'}
          {state === 'failed' && 'Not saved'}
        </span>
      </header>
      {problem && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}

      {page && (
        <div className={styles.publish}>
          <div>
            <strong>
              {!out
                ? 'Only you can see this'
                : entry.updatedAt > out.publishedAt || state !== 'saved'
                ? 'Public, with changes you haven’t published'
                : 'Public'}
            </strong>
            {missing.length > 0 && <p>Still needs: {missing.join('. ')}.</p>}
            {held > 0 && (
              <p>
                {held === 1
                  ? '1 sentence has no source, so it stays here.'
                  : `${held} sentences have no source, so they stay here.`}
              </p>
            )}
            {out && (
              <a href={pathOf(page)} target="_blank" rel="noreferrer">
                See its page
              </a>
            )}
          </div>
          <div className={styles.buttons}>
            <button
              className={styles.plain}
              aria-pressed={preview}
              onClick={() => setPreview(!preview)}
            >
              {preview ? 'Keep writing' : 'Preview'}
            </button>
            <button
              className={styles.solid}
              disabled={busy || missing.length > 0}
              onClick={() =>
                void go(() =>
                  desk.publish(
                    { publish: latest.current as PageEntry },
                    published,
                    all
                  )
                )
              }
            >
              {busy ? 'Working' : out ? 'Publish changes' : 'Publish'}
            </button>
          </div>
        </div>
      )}

      {preview && page ? (
        <div className={styles.preview}>
          <EntryView page={publicCopy(page, all, () => true)} />
        </div>
      ) : (
        <EditEntry
          entry={draft}
          all={all}
          onChange={change}
          add={add}
          choose={choose}
        />
      )}

      <footer className={styles.end}>
        {out && page && (
          <button
            disabled={busy}
            onClick={() =>
              void go(() =>
                desk.publish(
                  { takeDown: { kind: page.kind, slug: page.slug } },
                  published,
                  all
                )
              )
            }
          >
            Take its page down
          </button>
        )}
        {!out && (
          <button
            disabled={busy}
            onClick={() => {
              if (!window.confirm(`Delete “${draft.name}” from the desk?`))
                return;
              unsaved.current = false;
              void go(() => desk.remove(entry)).then(close);
            }}
          >
            Delete it
          </button>
        )}
      </footer>
    </article>
  );
}
