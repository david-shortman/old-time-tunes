'use client';
import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import {
  connectStorageEmulator,
  getStorage,
  type FirebaseStorage,
} from 'firebase/storage';

/** Firebase web config from NEXT_PUBLIC_FIREBASE_* (see apps/ott-app/.env.local.example). */
export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const useEmulators = process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS === '1';

/** True when the build was given a Firebase config; otherwise the app runs browser-only. */
export const firebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId
);

let services: {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  storage: FirebaseStorage;
} | null = null;

/** Lazily initialise Firebase once per page. Returns null when not configured. */
export function getFirebase() {
  if (!firebaseConfigured || typeof window === 'undefined') return null;
  if (services) return services;
  const app = getApps()[0] ?? initializeApp(firebaseConfig);
  // getAuth would fetch Google's popup scripts on every page, on every phone. Only /account needs them,
  // and there they must load before the tap: Safari blocks a window that opens late.
  const popups =
    process.env.NEXT_PUBLIC_GOOGLE_SIGN_IN === '1' &&
    window.location.pathname.startsWith('/account');
  const auth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    ...(popups ? { popupRedirectResolver: browserPopupRedirectResolver } : {}),
  });
  // no Firestore cache: this device's library is the copy that works offline (see libs/ts/library sync.ts)
  const db = initializeFirestore(app, { ignoreUndefinedProperties: true });
  const storage = getStorage(app);
  if (useEmulators) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9399', {
      disableWarnings: true,
    });
    connectFirestoreEmulator(db, '127.0.0.1', 8380);
    connectStorageEmulator(storage, '127.0.0.1', 9499);
  }
  services = { app, auth, db, storage };
  return services;
}
