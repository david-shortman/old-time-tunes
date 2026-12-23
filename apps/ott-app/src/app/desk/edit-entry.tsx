'use client';
import { useId, useState } from 'react';
import {
  entryId,
  FIDDLE_TUNINGS,
  type Entry,
  type Kind,
  type Line,
  type PageEntry,
  type TuneEntry,
} from '@ot-tunes/library';
import styles from './desk.module.css';

const KEYS = [
  'D major',
  'G major',
  'A major',
  'C major',
  'A modal',
  'G modal',
  'D modal',
  'E minor',
  'A minor',
  'E major',
  'F major',
  'Bb major',
];

type Props = {
  entry: Entry;
  all: Entry[];
  onChange: (e: Entry) => void;
  /** finds or makes an entry by name */
  add: (kind: Kind, name: string) => Promise<Entry | null>;
  choose: (id: string) => void;
};

export function EditEntry({ entry, all, onChange, add, choose }: Props) {
  // the same few fields on every kind, so one loosely typed setter covers them
  const set = (patch: Partial<TuneEntry> | object) =>
    onChange({ ...entry, ...patch } as Entry);
  const links = { all, add, choose };

  return (
    <div className={styles.fields}>
      <Text
        label="Name"
        value={entry.name}
        onChange={(name) => set({ name })}
      />
      {entry.kind === 'source' ? (
        <>
          <Text
            label="Who wrote or made it"
            value={entry.by ?? ''}
            onChange={(by) => set({ by })}
          />
          <div className={styles.pair}>
            <Text
              label="Year"
              value={entry.year ?? ''}
              onChange={(year) => set({ year })}
            />
            <Text
              label="Web address"
              type="url"
              value={entry.url ?? ''}
              onChange={(url) => set({ url })}
            />
          </div>
          <Text
            label="How it was read (only you see this)"
            value={entry.read ?? ''}
            onChange={(read) => set({ read })}
          />
          <UsedBy entry={entry.slug} all={all} choose={choose} />
        </>
      ) : (
        <>
          <Text
            label="Other names, with commas between"
            value={entry.aka.join(', ')}
            onChange={(v) =>
              set({ aka: v.split(',').map((x) => x.replace(/^\s+/, '')) })
            }
            onDone={() =>
              set({ aka: entry.aka.map((x) => x.trim()).filter(Boolean) })
            }
          />
          <Story
            entry={entry}
            onChange={(story) => set({ story })}
            {...links}
          />
        </>
      )}

      {entry.kind === 'tune' && (
        <>
          <div className={styles.pair}>
            <label>
              Where it’s from
              <select
                value={entry.origin}
                onChange={(e) => set({ origin: e.target.value })}
              >
                <option value="unknown">Not sure</option>
                <option value="traditional">Traditional</option>
                <option value="written">Someone wrote it</option>
              </select>
            </label>
            {entry.origin === 'written' && (
              <Text
                label="Who wrote it"
                value={entry.writer ?? ''}
                onChange={(writer) => set({ writer })}
              />
            )}
          </div>
          <Versions entry={entry} set={set} />
          <Linked
            label="People"
            kind="person"
            slugs={entry.people}
            onChange={(people) => set({ people })}
            {...links}
          />
          <Linked
            label="Places"
            kind="place"
            slugs={entry.places}
            onChange={(places) => set({ places })}
            {...links}
          />
          <Recordings entry={entry} set={set} />
          <Elsewhere entry={entry} set={set} />
        </>
      )}
      {entry.kind === 'person' && (
        <>
          <Text
            label="Lived, like “1909 to 2003”"
            value={entry.lived ?? ''}
            onChange={(lived) => set({ lived })}
          />
          <Linked
            label="Places"
            kind="place"
            slugs={entry.places}
            onChange={(places) => set({ places })}
            {...links}
          />
        </>
      )}
      {entry.kind === 'place' && (
        <div className={styles.pair}>
          <Text
            label="Latitude"
            value={entry.lat?.toString() ?? ''}
            onChange={(v) => set({ lat: numberOr(v) })}
          />
          <Text
            label="Longitude"
            value={entry.lng?.toString() ?? ''}
            onChange={(v) => set({ lng: numberOr(v) })}
          />
        </div>
      )}
    </div>
  );
}

const numberOr = (v: string) =>
  v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined;

/** Holds what's being typed itself, so a half-typed "-80." isn't tidied away under the cursor. */
function Text({
  label,
  value,
  onChange,
  onDone,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onDone?: () => void;
  type?: string;
}) {
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <label>
      {label}
      <input
        type={type}
        value={typing ?? value}
        onChange={(e) => {
          setTyping(e.target.value);
          onChange(e.target.value);
        }}
        onBlur={() => {
          setTyping(null);
          onDone?.();
        }}
      />
    </label>
  );
}

/** Two sources often share a name, so theirs says who made it too. */
const called = (e: Entry) =>
  e.kind === 'source' && e.by ? `${e.name}, ${e.by}` : e.name;

type LinkProps = Pick<Props, 'all' | 'add' | 'choose'>;

/** One box for each sentence, with where it came from right under it. */
function Story({
  entry,
  onChange,
  all,
  add,
  choose,
}: { entry: PageEntry; onChange: (l: Line[]) => void } & LinkProps) {
  const lines = entry.story;
  const put = (i: number, l: Line) =>
    onChange(lines.map((x, j) => (j === i ? l : x)));
  const swap = (i: number, j: number) => {
    const next = [...lines];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <fieldset>
      <legend>Its story, a sentence at a time</legend>
      {lines.map((l, i) => (
        <div
          key={i}
          className={styles.line}
          data-bare={Boolean(l.text.trim()) && !l.sources.length}
        >
          <textarea
            rows={Math.max(2, Math.ceil(l.text.length / 78))}
            value={l.text}
            aria-label={`Sentence ${i + 1}`}
            onChange={(e) => put(i, { ...l, text: e.target.value })}
          />
          <Linked
            label={l.sources.length ? 'From' : 'Where did you learn this?'}
            kind="source"
            slugs={l.sources}
            onChange={(sources) => put(i, { ...l, sources })}
            all={all}
            add={add}
            choose={choose}
          />
          <div className={styles.small}>
            {i > 0 && <button onClick={() => swap(i, i - 1)}>Move up</button>}
            <button onClick={() => onChange(lines.filter((_, j) => j !== i))}>
              Remove
            </button>
          </div>
        </div>
      ))}
      <button
        className={styles.plain}
        onClick={() => onChange([...lines, { text: '', sources: [] }])}
      >
        Add a sentence
      </button>
    </fieldset>
  );
}

/** Other entries this one mentions. Type a name: pick one we have, or make it. */
function Linked({
  label,
  kind,
  slugs,
  onChange,
  all,
  add,
  choose,
}: {
  label: string;
  kind: Kind;
  slugs: string[];
  onChange: (slugs: string[]) => void;
} & LinkProps) {
  const id = useId();
  const [typed, setTyped] = useState('');
  const options = all.filter((e) => e.kind === kind && !slugs.includes(e.slug));
  const take = async () => {
    if (!typed.trim()) return;
    const hit =
      options.find((o) => called(o) === typed.trim()) ??
      (await add(kind, typed.trim()));
    if (hit && !slugs.includes(hit.slug)) onChange([...slugs, hit.slug]);
    setTyped('');
  };
  return (
    <div className={styles.linked}>
      <label htmlFor={id}>{label}</label>
      <span>
        {slugs.map((slug) => {
          const e = all.find((x) => x.kind === kind && x.slug === slug);
          return (
            <span key={slug} className={styles.chip}>
              <button onClick={() => e && choose(entryId(e))} disabled={!e}>
                {e ? called(e) : `${slug} (deleted)`}
              </button>
              <button
                aria-label={`Unlink ${e ? called(e) : slug}`}
                onClick={() => onChange(slugs.filter((s) => s !== slug))}
              >
                ×
              </button>
            </span>
          );
        })}
        <input
          id={id}
          list={`${id}-list`}
          value={typed}
          placeholder={slugs.length ? 'Another' : 'Type a name'}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            void take();
          }}
          onBlur={() => {
            // choosing from the list ends here; a half-typed name waits for Enter
            if (options.some((o) => called(o) === typed.trim())) void take();
          }}
        />
        <datalist id={`${id}-list`}>
          {options.map((o) => (
            <option key={o.slug} value={called(o)} />
          ))}
        </datalist>
      </span>
    </div>
  );
}

type TuneProps = { entry: TuneEntry; set: (p: Partial<TuneEntry>) => void };

function Versions({ entry, set }: TuneProps) {
  const put = (i: number, patch: object) =>
    set({
      versions: entry.versions.map((v, j) =>
        j === i ? { ...v, ...patch } : v
      ),
    });
  return (
    <fieldset>
      <legend>How it’s played</legend>
      {entry.versions.map((v, i) => (
        <div key={i} className={styles.rowOf}>
          <select
            aria-label="Key"
            value={v.key}
            onChange={(e) => put(i, { key: e.target.value })}
          >
            {[...new Set([v.key, ...KEYS])].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <select
            aria-label="Tuning"
            value={v.tuning ?? ''}
            onChange={(e) => put(i, { tuning: e.target.value || undefined })}
          >
            <option value="">Any tuning</option>
            {[...new Set([v.tuning, ...FIDDLE_TUNINGS])]
              .filter(Boolean)
              .map((t) => (
                <option key={t}>{t}</option>
              ))}
          </select>
          <input
            aria-label="Anything to add"
            placeholder="Anything to add"
            value={v.note ?? ''}
            onChange={(e) => put(i, { note: e.target.value || undefined })}
          />
          <button
            aria-label={`Remove ${v.key}`}
            onClick={() =>
              set({ versions: entry.versions.filter((_, j) => j !== i) })
            }
          >
            ×
          </button>
        </div>
      ))}
      <button
        className={styles.plain}
        onClick={() =>
          set({ versions: [...entry.versions, { key: 'D major' }] })
        }
      >
        Add a key
      </button>
    </fieldset>
  );
}

function Recordings({ entry, set }: TuneProps) {
  const { recordings } = entry;
  return (
    <fieldset>
      <legend>Recordings here</legend>
      {recordings.length === 0 && (
        <p>None yet. Offers from players land on the desk.</p>
      )}
      {recordings.map((r, i) => (
        <div key={r.id} className={styles.rowOf}>
          <a href={`/tune?id=${r.id}`} target="_blank" rel="noreferrer">
            {[r.key, r.tuning?.split(' ')[0]].filter(Boolean).join(', ') ||
              'Listen'}
          </a>
          <input
            aria-label="Who to credit"
            placeholder="Who to credit"
            value={r.credit ?? ''}
            onChange={(e) =>
              set({
                recordings: recordings.map((x, j) =>
                  j === i ? { ...x, credit: e.target.value || undefined } : x
                ),
              })
            }
          />
          {i === 0 ? (
            <span>Heard first</span>
          ) : (
            <button
              onClick={() =>
                set({
                  recordings: [r, ...recordings.filter((x) => x !== r)],
                })
              }
            >
              Hear first
            </button>
          )}
          <button
            aria-label="Take this recording off the page"
            onClick={() =>
              set({ recordings: recordings.filter((x) => x !== r) })
            }
          >
            ×
          </button>
        </div>
      ))}
    </fieldset>
  );
}

function Elsewhere({ entry, set }: TuneProps) {
  const put = (i: number, patch: object) =>
    set({
      elsewhere: entry.elsewhere.map((v, j) =>
        j === i ? { ...v, ...patch } : v
      ),
    });
  return (
    <fieldset>
      <legend>Recordings an archive has</legend>
      {entry.elsewhere.map((e, i) => (
        <div key={i} className={styles.rowOf}>
          <input
            aria-label="Who, when and which archive"
            placeholder="Henry Reed, 1967, Library of Congress"
            value={e.label}
            onChange={(x) => put(i, { label: x.target.value })}
          />
          <input
            type="url"
            aria-label="Web address"
            placeholder="https://"
            value={e.url}
            onChange={(x) => put(i, { url: x.target.value })}
          />
          <button
            aria-label={`Remove ${e.label || 'this link'}`}
            onClick={() =>
              set({ elsewhere: entry.elsewhere.filter((_, j) => j !== i) })
            }
          >
            ×
          </button>
        </div>
      ))}
      <button
        className={styles.plain}
        onClick={() =>
          set({ elsewhere: [...entry.elsewhere, { label: '', url: '' }] })
        }
      >
        Add a link
      </button>
    </fieldset>
  );
}

function UsedBy({
  entry,
  all,
  choose,
}: {
  entry: string;
  all: Entry[];
  choose: (id: string) => void;
}) {
  const users = all.filter(
    (e) => e.kind !== 'source' && e.story.some((l) => l.sources.includes(entry))
  );
  return (
    <div className={styles.linked}>
      <strong>Used by</strong>
      <span>
        {users.length
          ? users.map((u) => (
              <span key={entryId(u)} className={styles.chip}>
                <button onClick={() => choose(entryId(u))}>{u.name}</button>
              </span>
            ))
          : 'Nothing yet'}
      </span>
    </div>
  );
}
