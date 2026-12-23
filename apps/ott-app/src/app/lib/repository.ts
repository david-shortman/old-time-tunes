import {
  IndexedDbDraftStore,
  IndexedDbTuneRepository,
  type DraftStore,
  type TuneRepository,
} from '@ot-tunes/library';

const UID_KEY = 'ott-uid';
let store: IndexedDbTuneRepository | null = null;

/** This device's library, with the side that syncing needs. Pages use getRepository. */
export function getStore(): IndexedDbTuneRepository {
  if (!store) {
    store = new IndexedDbTuneRepository();
    // remembered so the right recordings show at once, before Firebase loads or without a signal
    if (typeof window !== 'undefined')
      store.owner = window.localStorage.getItem(UID_KEY);
  }
  return store;
}

export function setOwner(uid: string | null) {
  getStore().owner = uid;
  if (uid) window.localStorage.setItem(UID_KEY, uid);
  else window.localStorage.removeItem(UID_KEY);
}

export function getRepository(): TuneRepository {
  return getStore();
}

let drafts: DraftStore | null = null;

/** Takes in progress. Stays on this device even when the library moves to the cloud. */
export function getDrafts(): DraftStore {
  if (!drafts) drafts = new IndexedDbDraftStore();
  return drafts;
}

/** "Tonight, 7:42": how an unnamed recording is told apart from the next one. */
export const spokenTime = (iso: string, now = new Date()) => {
  const d = new Date(iso);
  const midnight = (x: Date) =>
    new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(d)) / 86_400_000);
  const h = d.getHours();
  const today = h < 12 ? 'This morning' : h < 17 ? 'This afternoon' : 'Tonight';
  const day =
    days === 0
      ? today
      : days === 1
      ? 'Yesterday'
      : days < 7
      ? d.toLocaleDateString(undefined, { weekday: 'long' })
      : d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
  const time = d.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  // "This morning" already says AM
  return `${day}, ${days === 0 ? time.replace(/\s?[AP]M$/i, '') : time}`;
};

export const formatDuration = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export const relativeDate = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return new Date(iso).toLocaleDateString();
};
