'use client';
import { useEffect, useRef, useState } from 'react';
import {
  RIGHTS,
  type Offer,
  type Rights,
  type TuneRecord,
} from '@ot-tunes/library';
import { useAccount } from '../lib/account';
import type { Offers } from '../lib/desk-remote';
import styles from './tune.module.css';

/** Asking for a public recording to go on its tune's page. An editor listens first, always. */
export function OfferIt({ tune, uid }: { tune: TuneRecord; uid: string }) {
  const { editor } = useAccount();
  const remote = useRef<Offers | null>(null);
  const [offer, setOffer] = useState<Offer | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [filling, setFilling] = useState(false);
  const [rights, setRights] = useState<Rights | ''>('');
  const [note, setNote] = useState('');
  const [credit, setCredit] = useState(tune.performer ?? '');
  const [agreed, setAgreed] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let gone = false;
    const stops: (() => void)[] = [];
    // loaded here, so the tune page doesn't carry the database code for everyone
    void import('../lib/desk-remote')
      .then((m) => m.openDesk())
      .then((d) => {
        if (gone || !d) return;
        remote.current = d.offers;
        stops.push(
          d.offers.watch(tune.id, setOffer, () => setOffer(null)),
          d.offers.watchOpen(setOpen)
        );
      })
      .catch(() => undefined);
    return () => {
      gone = true;
      stops.forEach((s) => s());
    };
  }, [tune.id]);

  if (offer === undefined || (!offer && !open && !editor)) return null;

  const run = async (what: () => Promise<void> | undefined) => {
    setBusy(true);
    setProblem(null);
    try {
      await what();
      setFilling(false);
    } catch {
      setProblem('That didn’t send. Try again.');
    }
    setBusy(false);
  };
  const send = (r: Rights, reply: string) =>
    run(() =>
      remote.current?.send({
        recording: tune.id,
        by: uid,
        title: tune.title,
        key: tune.key,
        tuning: tune.tuning ?? '',
        rights: r,
        rightsNote: note.trim(),
        credit: credit.trim(),
        state: 'waiting',
        reply,
        at: new Date().toISOString(),
      })
    );
  const takeBack = (words: string) => (
    <button
      className={styles.quietButton}
      disabled={busy}
      onClick={() => void run(() => remote.current?.takeBack(tune.id))}
    >
      {words}
    </button>
  );

  if (offer && !filling)
    return (
      <div className={styles.offer} role="status">
        {offer.state === 'waiting' && (
          <>
            <p>
              <strong>We’ll listen to this soon.</strong> If it fits, it goes on
              the page for {offer.title}.
            </p>
            {takeBack('Take it back')}
          </>
        )}
        {offer.state === 'question' && (
          <>
            <p>
              <strong>We have a question:</strong> {offer.reply}
            </p>
            <label htmlFor="offer-answer">Your answer</label>
            <textarea
              id="offer-answer"
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <button
              className={styles.primary}
              disabled={busy || !note.trim()}
              onClick={() => void send(offer.rights, offer.reply)}
            >
              Send it
            </button>
            {takeBack('Take it back')}
          </>
        )}
        {offer.state === 'yes' && (
          <p>
            <strong>This was accepted for the page for {offer.title}.</strong>{' '}
            It’s still yours. Making it private, or deleting it, takes it down.
          </p>
        )}
        {offer.state === 'no' && (
          <>
            <p>
              <strong>We didn’t add this one.</strong> {offer.reply}
            </p>
            {takeBack('OK')}
          </>
        )}
        {problem && (
          <p role="alert" className={styles.error}>
            {problem}
          </p>
        )}
      </div>
    );

  if (!filling)
    return (
      <div className={styles.offer}>
        <p>
          Want everyone looking for this tune to hear it? We can put it on the
          tune’s own page.
        </p>
        <button className={styles.secondary} onClick={() => setFilling(true)}>
          Offer it for the tune’s page
        </button>
      </div>
    );

  return (
    <form
      className={styles.offer}
      onSubmit={(e) => {
        e.preventDefault();
        if (rights) void send(rights, '');
      }}
    >
      <fieldset>
        <legend>Can we use it?</legend>
        {(Object.keys(RIGHTS) as Rights[]).map((r) => (
          <label key={r}>
            <input
              type="radio"
              name="rights"
              required
              checked={rights === r}
              onChange={() => setRights(r)}
            />
            {RIGHTS[r]}
          </label>
        ))}
      </fieldset>
      {rights && rights !== 'mine' && (
        <>
          <label htmlFor="offer-note">
            {rights === 'permission'
              ? 'Who said yes, and when?'
              : 'How do you know?'}
          </label>
          <textarea
            id="offer-note"
            rows={2}
            maxLength={1000}
            required
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </>
      )}
      <label htmlFor="offer-credit">
        Whose name should we show? Leave it empty for none.
      </label>
      <input
        id="offer-credit"
        maxLength={120}
        value={credit}
        onChange={(e) => setCredit(e.target.value)}
      />
      <label className={styles.agree}>
        <input
          type="checkbox"
          required
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
        />
        People may learn from it and share it with credit, but not sell it.
      </label>
      <div className={styles.row}>
        <button className={styles.primary} disabled={busy}>
          {busy ? 'Sending' : 'Send it'}
        </button>
        <button
          type="button"
          className={styles.secondary}
          onClick={() => setFilling(false)}
        >
          Not now
        </button>
      </div>
      {problem && (
        <p role="alert" className={styles.error}>
          {problem}
        </p>
      )}
    </form>
  );
}
