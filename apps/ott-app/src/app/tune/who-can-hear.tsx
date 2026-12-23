'use client';
import { useState } from 'react';
import type { TuneRecord } from '@ot-tunes/library';
import { accountsOn, useAccount } from '../lib/account';
import { getRepository } from '../lib/repository';
import { OfferIt } from './offer';
import styles from './tune.module.css';

type Props = { tune: TuneRecord; onChange: (next: TuneRecord) => void };

export const publicLink = (id: string) =>
  `${window.location.origin}/tune?id=${id}`;

export async function share(title: string, id: string): Promise<boolean> {
  const url = publicLink(id);
  if (navigator.share) {
    // closing the share sheet rejects; that's a choice, not a failure
    await navigator.share({ title, url }).catch(() => undefined);
    return false;
  }
  await navigator.clipboard.writeText(url);
  return true;
}

/** Private until its owner says otherwise. */
export function WhoCanHear({ tune, onChange }: Props) {
  const { user, sync } = useAccount();
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!accountsOn || user === undefined) return null;

  const open = tune.visibility === 'public';
  const set = async (visibility: 'private' | 'public') => {
    if (visibility === (tune.visibility ?? 'private')) return;
    setProblem(null);
    try {
      onChange(await getRepository().update(tune.id, { visibility }));
    } catch (e) {
      setProblem(`That didn’t save: ${(e as Error).message}`);
    }
  };
  // the link only works once the account has caught up
  const ready = sync?.state === 'done' && !sync.pending;

  return (
    <section className={styles.who} aria-labelledby="who-heading">
      <h2 id="who-heading">Who can hear this?</h2>
      {!user ? (
        <p>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          Only you, on this device. <a href="/account">Sign in</a> to make it
          public.
        </p>
      ) : (
        <>
          <div
            className={styles.pick}
            role="group"
            aria-labelledby="who-heading"
          >
            <button aria-pressed={!open} onClick={() => void set('private')}>
              Only me
            </button>
            <button aria-pressed={open} onClick={() => void set('public')}>
              Anyone with the link
            </button>
          </div>
          {open ? (
            <>
              <p>
                Anyone with the link can play it, and see its name, key, tuning,
                who played it, where it was learned and your notes. Never your
                email.
              </p>
              {ready ? (
                <button
                  className={styles.primary}
                  onClick={() =>
                    void share(tune.title, tune.id)
                      .then(setCopied)
                      .catch(() =>
                        setProblem(
                          'Couldn’t copy the link. Copy it from the address bar.'
                        )
                      )
                  }
                >
                  {copied ? 'Link copied' : 'Share the link'}
                </button>
              ) : (
                <p role="status">
                  {sync?.state === 'waiting' || sync?.limit
                    ? 'Not public yet. It hasn’t reached your account.'
                    : 'Making it public…'}
                </p>
              )}
              {ready && <OfferIt tune={tune} uid={user.uid} />}
            </>
          ) : (
            <p>Private to you.</p>
          )}
        </>
      )}
      {problem && (
        <p role="alert" className={styles.error}>
          {problem}
        </p>
      )}
    </section>
  );
}
