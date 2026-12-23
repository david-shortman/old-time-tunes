'use client';
import { useState } from 'react';
import {
  entryId,
  RIGHTS,
  sameTune,
  type Entry,
  type Kind,
  type Offer,
  type TuneEntry,
} from '@ot-tunes/library';
import type { Desk, Report } from '../lib/desk-remote';
import { HearIt } from '../directory/hear-it';
import styles from './desk.module.css';

type Props = {
  desk: Desk;
  offers: Offer[];
  reports: Report[];
  entries: Entry[];
  open: boolean;
  setOpen: (open: boolean) => void;
  save: (e: Entry) => Promise<void>;
  add: (k: Kind, name: string) => Promise<Entry | null>;
  choose: (id: string) => void;
  cleared: (report: string) => void;
};

/** What needs an answer, oldest first. */
export function Waiting(props: Props) {
  const { desk, offers, reports, open } = props;
  const waiting = offers
    .filter((o) => o.state === 'waiting')
    .sort((a, b) => a.at.localeCompare(b.at));
  const asked = offers.length - waiting.length;
  return (
    <section className={styles.waiting}>
      <h2>
        {waiting.length + reports.length
          ? 'Waiting for you'
          : 'Nothing is waiting for you'}
      </h2>
      {waiting.map((o) => (
        <OneOffer key={o.recording} offer={o} {...props} />
      ))}
      {reports.map((r) => (
        <article key={r.id} className={styles.card}>
          <h3>Someone reported a recording</h3>
          <p>{r.reason}</p>
          <div className={styles.buttons}>
            <a
              href={`/tune?id=${r.recording}`}
              target="_blank"
              rel="noreferrer"
            >
              Listen to it
            </a>
            <button
              className={styles.plain}
              onClick={() =>
                void desk.clearReport(r.id).then(() => props.cleared(r.id))
              }
            >
              Dealt with
            </button>
          </div>
        </article>
      ))}
      {asked > 0 && (
        <p>
          {asked === 1
            ? '1 more is waiting for its player to answer you.'
            : `${asked} more are waiting for their players to answer you.`}
        </p>
      )}
      <label className={styles.switch}>
        <input
          type="checkbox"
          checked={open}
          onChange={(e) => props.setOpen(e.target.checked)}
        />
        Let anyone with an account offer a recording
      </label>
    </section>
  );
}

function OneOffer({
  offer,
  desk,
  entries,
  save,
  add,
  choose,
}: { offer: Offer } & Props) {
  const tunes = entries
    .filter((e): e is TuneEntry => e.kind === 'tune')
    .sort((a, b) => a.name.localeCompare(b.name));
  const guess = tunes.find((t) =>
    [t.name, ...t.aka].some((n) => sameTune(n, offer.title))
  );
  const [slug, setSlug] = useState(guess?.slug ?? '');
  const [asking, setAsking] = useState(false);
  const [reply, setReply] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (what: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await what();
    } catch (e) {
      setProblem(`That didn’t work: ${(e as Error).message}`);
      setBusy(false);
    }
  };
  const accept = () =>
    run(async () => {
      const tune = (tunes.find((t) => t.slug === slug) ??
        (await add('tune', offer.title))) as TuneEntry | null;
      if (!tune) throw new Error('it needs a tune to go with');
      await save({
        ...tune,
        recordings: [
          ...tune.recordings.filter((r) => r.id !== offer.recording),
          {
            id: offer.recording,
            rights: offer.rights,
            ...(offer.credit && { credit: offer.credit }),
            ...(offer.key && { key: offer.key }),
            ...(offer.tuning && { tuning: offer.tuning }),
          },
        ],
      });
      await desk.answer(offer.recording, 'yes', '');
      choose(entryId(tune)); // it still has to be published
    });

  return (
    <article className={styles.card}>
      <h3>{offer.title}</h3>
      <p>
        {[offer.key, offer.tuning].filter(Boolean).join(', ')}
        {offer.credit ? `. Credit ${offer.credit}` : '. No name to be shown'}
      </p>
      <p>
        <strong>{RIGHTS[offer.rights]}.</strong> {offer.rightsNote}
      </p>
      {offer.reply && <p>You asked: {offer.reply}</p>}
      <HearIt first recording={{ id: offer.recording, rights: offer.rights }} />
      <label>
        Which tune is it?
        <select value={slug} onChange={(e) => setSlug(e.target.value)}>
          <option value="">A new one: {offer.title}</option>
          {tunes.map((t) => (
            <option key={t.slug} value={t.slug}>
              {t.name}
              {t === guess ? ' (same name)' : ''}
            </option>
          ))}
        </select>
      </label>
      {asking && (
        <label>
          What do you want to say? They’ll see it.
          <textarea
            rows={2}
            maxLength={1000}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
          />
        </label>
      )}
      {problem && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
      <div className={styles.buttons}>
        {asking ? (
          <>
            <button
              className={styles.solid}
              disabled={busy || !reply.trim()}
              onClick={() =>
                void run(() =>
                  desk.answer(offer.recording, 'question', reply.trim())
                )
              }
            >
              Ask them
            </button>
            <button
              className={styles.plain}
              disabled={busy || !reply.trim()}
              onClick={() =>
                void run(() => desk.answer(offer.recording, 'no', reply.trim()))
              }
            >
              Say no
            </button>
            <button className={styles.quiet} onClick={() => setAsking(false)}>
              Never mind
            </button>
          </>
        ) : (
          <>
            <button
              className={styles.solid}
              disabled={busy}
              onClick={() => void accept()}
            >
              Yes, add it
            </button>
            <button className={styles.plain} onClick={() => setAsking(true)}>
              Ask something, or say no
            </button>
          </>
        )}
      </div>
    </article>
  );
}
