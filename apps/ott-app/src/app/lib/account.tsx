'use client';
import Link from 'next/link';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Auth, User } from 'firebase/auth';
import { SyncEngine, type SyncStatus } from '@ot-tunes/library';
import { getStore, setOwner } from './repository';

const EMAIL_KEY = 'ott-signin-email';
/** Firebase is only worth loading for a build that has a project to talk to. */
export const accountsOn = Boolean(process.env.NEXT_PUBLIC_FIREBASE_API_KEY);

type Account = {
  /** undefined while we find out */
  user: User | null | undefined;
  sync: SyncStatus | null;
  sendLink: (email: string) => Promise<void>;
  /** the email the last link went to, if it was asked for in this browser */
  sentTo: () => string | null;
  isLink: () => Promise<boolean>;
  finish: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
};
const Context = createContext<Account | null>(null);

export function useAccount(): Account {
  const account = useContext(Context);
  if (!account) throw new Error('useAccount needs AccountProvider');
  return account;
}

async function loadAuth(): Promise<{
  sdk: typeof import('firebase/auth');
  auth: Auth;
}> {
  const [sdk, { getFirebase }] = await Promise.all([
    import('firebase/auth'),
    import('./firebase'),
  ]);
  const services = getFirebase();
  if (!services) throw new Error('Accounts are not set up in this build.');
  return { sdk, auth: services.auth };
}

export function AccountProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(
    accountsOn ? undefined : null
  );
  const [sync, setSync] = useState<SyncStatus | null>(null);
  const engine = useRef<SyncEngine | null>(null);

  useEffect(() => {
    if (!accountsOn) return;
    let gone = false;
    let unsubscribe: (() => void) | undefined;
    void loadAuth()
      .then(({ sdk, auth }) => {
        if (gone) return;
        unsubscribe = sdk.onAuthStateChanged(auth, setUser);
      })
      .catch(() => {
        // no signal on a first visit: everything still works on this device
        if (!gone) setUser(null);
      });
    return () => {
      gone = true;
      unsubscribe?.();
    };
  }, []);

  const uid = user?.uid;
  useEffect(() => {
    if (!uid) return;
    let gone = false;
    const store = getStore();
    const start = async () => {
      setOwner(uid);
      await store.adopt(uid);
      const [{ FirebaseLibrary }, { getFirebase }] = await Promise.all([
        import('./firebase-remote'),
        import('./firebase'),
      ]);
      const services = getFirebase();
      if (gone || !services) return;
      const remote = new FirebaseLibrary(services.db, services.storage);
      store.fetchAudio = (r) => remote.downloadAudio(uid, r.id);
      engine.current = new SyncEngine(store, remote, uid, setSync);
      engine.current.start();
    };
    const online = () => void engine.current?.kick();
    window.addEventListener('online', online);
    void start().catch((e: Error) =>
      setSync({ state: 'waiting', pending: 0, error: e.message })
    );
    return () => {
      gone = true;
      window.removeEventListener('online', online);
      engine.current?.stop();
      engine.current = null;
      store.fetchAudio = null;
      setSync(null);
    };
  }, [uid]);

  const sendLink = useCallback(async (email: string) => {
    const { sdk, auth } = await loadAuth();
    await sdk.sendSignInLinkToEmail(auth, email, {
      url: `${window.location.origin}/account`,
      handleCodeInApp: true,
    });
    window.localStorage.setItem(EMAIL_KEY, email);
  }, []);

  const finish = useCallback(async (email: string) => {
    const { sdk, auth } = await loadAuth();
    await sdk.signInWithEmailLink(auth, email, window.location.href);
    window.localStorage.removeItem(EMAIL_KEY);
  }, []);

  const isLink = useCallback(async () => {
    if (!accountsOn || !window.location.search.includes('oobCode'))
      return false;
    const { sdk, auth } = await loadAuth();
    return sdk.isSignInWithEmailLink(auth, window.location.href);
  }, []);

  const signOut = useCallback(async () => {
    const store = getStore();
    await engine.current?.kick();
    engine.current?.stop();
    const { sdk, auth } = await loadAuth();
    const id = auth.currentUser?.uid;
    await sdk.signOut(auth);
    setOwner(null);
    // The account has these. Anything it doesn't have stays, hidden, until this person signs in again.
    await store.forget(
      (await store.all())
        .filter((r) => r.ownerUid === id && !r.dirty)
        .map((r) => r.id)
    );
  }, []);

  const value = useMemo(
    () => ({
      user,
      sync,
      sendLink,
      finish,
      isLink,
      signOut,
      sentTo: () => window.localStorage.getItem(EMAIL_KEY),
    }),
    [user, sync, sendLink, finish, isLink, signOut]
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function AccountLink() {
  const { user } = useAccount();
  if (!accountsOn || user === undefined) return null;
  return (
    <Link href="/account" className="account-link">
      {user ? 'Account' : 'Sign in'}
    </Link>
  );
}

/** One plain sentence about where the recordings are right now. */
export function WhereItLives({ className }: { className?: string }) {
  const { user, sync } = useAccount();
  if (user === undefined) return null;
  return (
    <p className={className} role="status">
      {user ? (
        describe(sync)
      ) : accountsOn ? (
        <>
          These are only on this device.{' '}
          <Link href="/account">Sign in to keep them safe</Link>
        </>
      ) : (
        'These are only on this device.'
      )}
    </p>
  );
}

export function describe(sync: SyncStatus | null): string {
  if (!sync) return 'Checking your account…';
  const n = sync.pending === 1 ? '1 recording' : `${sync.pending} recordings`;
  if (sync.state === 'working') return `Saving ${n} to your account…`;
  if (sync.state === 'waiting')
    return sync.pending
      ? `${n} still to save to your account. We’ll keep trying.`
      : 'Can’t reach your account right now. We’ll keep trying.';
  return 'Everything is saved to your account.';
}
