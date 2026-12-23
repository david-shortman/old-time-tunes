'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { accountsOn, describe, useAccount } from '../lib/account';
import { getStore } from '../lib/repository';
import styles from './account.module.css';

type Step = 'ask' | 'sent' | 'confirm' | 'finishing';

const explain = (e: { code?: string; message: string }) => {
  switch (e.code) {
    case 'auth/invalid-email':
    case 'auth/missing-email':
      return 'That doesn’t look like an email address.';
    case 'auth/invalid-action-code':
    case 'auth/expired-action-code':
      return 'That link has expired or was already used. We can send a new one.';
    case 'auth/network-request-failed':
      return 'No connection. Try again when you’re back online.';
    case 'auth/quota-exceeded':
    case 'auth/too-many-requests':
      return 'Too many links have gone out just now. Try again later.';
    default:
      return `That didn’t work: ${e.message}`;
  }
};

/** Sign in with an emailed link, or see the account you're in. */
export default function AccountPage() {
  const account = useAccount();
  const router = useRouter();
  const [step, setStep] = useState<Step>('ask');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [here, setHere] = useState(0);
  const checked = useRef(false); // a link works once, so only try it once

  useEffect(() => {
    void getStore()
      .list()
      .then((l) => setHere(l.length))
      .catch(() => undefined);
  }, [account.user]);

  const finish = async (address: string) => {
    setStep('finishing');
    setError(null);
    try {
      await account.finish(address);
      router.replace('/');
    } catch (e) {
      const err = e as { code?: string; message: string };
      setError(explain(err));
      setStep(err.code === 'auth/invalid-email' ? 'confirm' : 'ask');
    }
  };

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    void account
      .isLink()
      .then((yes) => {
        if (!yes) return;
        const known = account.sentTo();
        if (known) void finish(known);
        else setStep('confirm');
      })
      .catch((e: Error) => setError(explain(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!accountsOn)
    return (
      <main className={styles.page}>
        <h1>Accounts aren’t on here</h1>
        <p>Your recordings stay on this device.</p>
      </main>
    );

  if (account.user)
    return (
      <main className={styles.page}>
        <h1>Your account</h1>
        <p className={styles.email}>{account.user.email}</p>
        <p role="status">{describe(account.sync)}</p>
        <p className={styles.quiet}>
          Your recordings are private. Other people can’t find or play them. The
          person who runs this site could open them if something needs fixing.
        </p>
        <button
          className={styles.secondary}
          disabled={busy}
          onClick={async () => {
            const left = account.sync?.pending ?? 0;
            if (
              left &&
              !window.confirm(
                `${left} not saved to your account yet. They’ll stay on this device, out of sight, until you sign in here again. Sign out?`
              )
            )
              return;
            setBusy(true);
            await account.signOut().catch((e: Error) => setError(explain(e)));
            setBusy(false);
            setStep('ask');
          }}
        >
          {busy ? 'Signing out' : 'Sign out'}
        </button>
        {error && <p className={styles.problem}>{error}</p>}
      </main>
    );

  if (step === 'finishing' || account.user === undefined)
    return (
      <main className={styles.page}>
        <h1>{step === 'finishing' ? 'Signing you in' : 'One moment'}</h1>
      </main>
    );

  if (step === 'sent')
    return (
      <main className={styles.page}>
        <h1>Check your email</h1>
        <p>
          We sent a link to <strong>{email}</strong>. Open it on this device, in
          this browser.
        </p>
        <p className={styles.quiet}>
          Nothing after a few minutes? Look in spam for a message from
          old-time-tunes.
        </p>
        <button className={styles.secondary} onClick={() => setStep('ask')}>
          Use a different email
        </button>
      </main>
    );

  const confirming = step === 'confirm';
  return (
    <main className={styles.page}>
      <h1>{confirming ? 'Which email was it?' : 'Sign in'}</h1>
      <p>
        {confirming
          ? 'Type the address we sent the link to, so we know it’s you.'
          : 'We’ll email you a link, so there’s no password. If you’re new, it makes your account.'}
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const address = email.trim();
          if (confirming) return void finish(address);
          setBusy(true);
          setError(null);
          try {
            await account.sendLink(address);
            setStep('sent');
          } catch (err) {
            setError(explain(err as Error));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {error && (
          <p role="alert" className={styles.problem}>
            {error}
          </p>
        )}
        <button className={styles.primary} disabled={busy}>
          {confirming ? 'Sign in' : busy ? 'Sending' : 'Email me a link'}
        </button>
      </form>
      {!confirming && here > 0 && (
        <p className={styles.quiet}>
          {here === 1
            ? 'The recording on this device'
            : `The ${here} recordings on this device`}{' '}
          will be saved to your account, private to you.
        </p>
      )}
      <Link href="/">Not now</Link>
    </main>
  );
}
