'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { accountsOn, describe, googleOn, useAccount } from '../lib/account';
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
    case 'auth/popup-blocked':
      return 'Your browser blocked Google’s window. Allow pop-ups here, or use an emailed link.';
    case 'auth/account-exists-with-different-credential':
      return 'That email signs in another way here. Try an emailed link.';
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
  const [withGoogle, setWithGoogle] = useState(false);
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
      router.replace('/mine');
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
        <p role="status">{describe(account.sync, account.room)}</p>
        {account.sync?.error && (
          <p className={styles.quiet}>Reason: {account.sync.error}</p>
        )}
        {account.editor && <Link href="/desk">Go to the editor’s desk</Link>}
        <p className={styles.quiet}>
          Your recordings are private unless you make them public. The person
          who runs this site could open private ones if something needs fixing.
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
          Nothing after a few minutes? Look in spam for a message from Old Time
          Tunes.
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
      {googleOn && !confirming && (
        <>
          <button
            className={styles.google}
            disabled={busy || withGoogle}
            onClick={async () => {
              setWithGoogle(true);
              setError(null);
              try {
                await account.withGoogle();
                router.replace('/mine');
              } catch (e) {
                const err = e as { code?: string; message: string };
                const closed =
                  err.code === 'auth/popup-closed-by-user' ||
                  err.code === 'auth/cancelled-popup-request';
                if (!closed) setError(explain(err));
              } finally {
                setWithGoogle(false);
              }
            }}
          >
            <GoogleMark />
            Continue with Google
          </button>
          <p className={styles.or}>or</p>
        </>
      )}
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
        <button className={styles.primary} disabled={busy || withGoogle}>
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
      <Link href="/mine">Not now</Link>
    </main>
  );
}

/** Google's own mark, as its sign-in branding rules ask. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}
