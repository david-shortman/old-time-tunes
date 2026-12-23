'use client';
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
import { MAX_RECORDINGS, SyncEngine, type SyncStatus } from '@ot-tunes/library';
import { getStore, setOwner } from './repository';

const EMAIL_KEY = 'ott-signin-email';
/** Firebase is only worth loading for a build that has a project to talk to. */
export const accountsOn = Boolean(process.env.NEXT_PUBLIC_FIREBASE_API_KEY);

/** Off until Google sign-in is switched on for the Firebase project. */
export const googleOn = process.env.NEXT_PUBLIC_GOOGLE_SIGN_IN === '1';

type Account = {
  /** undefined while we find out */
  user: User | null | undefined;
  sync: SyncStatus | null;
  /** how many recordings this account may keep */
  room: number;
  /** may edit the directory; the rules have the last word */
  editor: boolean;
  sendLink: (email: string) => Promise<void>;
  /** the email the last link went to, if it was asked for in this browser */
  sentTo: () => string | null;
  isLink: () => Promise<boolean>;
  finish: (email: string) => Promise<void>;
  withGoogle: () => Promise<void>;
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
  const [room, setRoom] = useState(MAX_RECORDINGS);
  const [editor, setEditor] = useState(false);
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
    if (!uid || !user) return;
    let gone = false;
    const store = getStore();
    const start = async () => {
      setOwner(uid);
      await store.adopt(uid);
      const { places, editor: edits } = await standing(user);
      if (gone) return;
      setRoom(places);
      setEditor(edits);
      const remote = await openLibrary(places);
      if (gone || !remote) return;
      store.fetchAudio = (r) => remote.downloadAudio(r);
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
      setEditor(false);
    };
    // the account, not the object Firebase hands us each time
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const withGoogle = useCallback(async () => {
    const { sdk, auth } = await loadAuth();
    const google = new sdk.GoogleAuthProvider();
    google.setCustomParameters({ prompt: 'select_account' });
    await sdk.signInWithPopup(auth, google, sdk.browserPopupRedirectResolver);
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
      room,
      editor,
      sendLink,
      finish,
      isLink,
      withGoogle,
      signOut,
      sentTo: () => window.localStorage.getItem(EMAIL_KEY),
    }),
    [user, sync, room, editor, sendLink, finish, isLink, withGoogle, signOut]
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function AccountLink() {
  const { user } = useAccount();
  if (!accountsOn || user === undefined) return null;
  return (
    // a full page load, not a Link: /account is served with headers that let Google's window talk back
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a href="/account" className="account-link">
      {user ? 'Account' : 'Sign in'}
    </a>
  );
}

/** One plain sentence about where the recordings are right now. */
export function WhereItLives({ className }: { className?: string }) {
  const { user, sync, room } = useAccount();
  if (user === undefined) return null;
  return (
    <p className={className} role="status">
      {user ? (
        describe(sync, room)
      ) : accountsOn ? (
        <>
          These are only on this device.{' '}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/account">Sign in to keep them safe</a>
        </>
      ) : (
        'These are only on this device.'
      )}
    </p>
  );
}

/** What we've said about this account. Asks Google for a fresh answer, so a change shows up on the next visit. */
async function standing(user: User) {
  const { claims } = await user
    .getIdTokenResult(true)
    .catch(() => user.getIdTokenResult());
  const places = Number(claims['places']);
  return {
    places: places > 0 ? places : MAX_RECORDINGS,
    editor: claims['editor'] === true,
  };
}

export function describe(
  sync: SyncStatus | null,
  room = MAX_RECORDINGS
): string {
  if (!sync) return 'Checking your account…';
  const n = sync.pending === 1 ? '1 recording' : `${sync.pending} recordings`;
  if (sync.state === 'working') return `Saving ${n} to your account…`;
  if (sync.limit === 'full')
    return `Your account is full at ${room} recordings. ${n} ${
      sync.pending === 1 ? 'is' : 'are'
    } only on this device.`;
  if (sync.limit === 'too-big')
    return `${n} too big for your account, over 25 MB. Kept on this device only.`;
  if (sync.state === 'waiting')
    return sync.pending
      ? `${n} still to save to your account. We’ll keep trying.`
      : 'Can’t reach your account right now. We’ll keep trying.';
  return 'Everything is saved to your account.';
}

/** The Firebase side for pages that show other people's public recordings. Needs no account. */
export async function openLibrary(room?: number) {
  const [{ FirebaseLibrary }, { getFirebase }] = await Promise.all([
    import('./firebase-remote'),
    import('./firebase'),
  ]);
  const services = getFirebase();
  return services && new FirebaseLibrary(services.db, services.storage, room);
}
