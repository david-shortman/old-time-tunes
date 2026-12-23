import type { NewTune, RecordingDraft, TuneRecord, TuneSummary } from './types';

/** Storage for the tune library. Implemented on IndexedDB today; a cloud store later. */
export interface TuneRepository {
  /** false when this environment has no storage (old browser, private mode, test runner) */
  readonly available: boolean;
  list(): Promise<TuneSummary[]>;
  get(id: string): Promise<TuneRecord | undefined>;
  getAudio(id: string): Promise<Blob | undefined>;
  create(tune: NewTune): Promise<TuneRecord>;
  update(
    id: string,
    patch: Partial<Omit<TuneRecord, 'id' | 'createdAt' | 'audio'>>
  ): Promise<TuneRecord>;
  remove(id: string): Promise<void>;
  /** called whenever something changes, here or in the account; returns the way to stop */
  subscribe(onChange: () => void): () => void;
}

export type Deletion = { id: string; ownerUid: string; place?: number };
export type AccountFacts = Partial<
  Pick<TuneRecord, 'place' | 'audioUploaded' | 'audioVisibility'>
>;

/** The device's side of syncing. Nothing here counts as an edit. */
export interface SyncStore {
  /** whose recordings to show; null when signed out */
  owner: string | null;
  all(): Promise<TuneRecord[]>;
  localAudio(id: string): Promise<Blob | undefined>;
  putFromAccount(record: TuneRecord): Promise<void>;
  /** no-op if it was edited again since `updatedAt` */
  markSynced(id: string, updatedAt: string): Promise<void>;
  /** bookkeeping about the account's copy; never counts as an edit */
  note(id: string, facts: AccountFacts): Promise<void>;
  /** take it off this device only */
  forget(ids: string[]): Promise<void>;
  /** give recordings made before signing in to this account; returns how many */
  adopt(uid: string): Promise<number>;
  deletions(): Promise<Deletion[]>;
  clearDeletion(id: string): Promise<void>;
}

/** The account's side: metadata and notes in a database, audio in file storage. */
export interface RemoteLibrary {
  /** every recording this account has, now and after each change. Notes are not included. */
  watch(
    uid: string,
    onList: (records: RemoteRecord[]) => void,
    onError: (e: Error) => void
  ): () => void;
  exists(id: string): Promise<boolean>;
  fetchNotes(id: string): Promise<RemoteNotes>;
  /** Save the recording and its notes. The first time (`isNew`) it finds it a place, and the sound has to
   *  follow. Throws LimitError when there is no place left. */
  save(record: TuneRecord): Promise<{ place: number; isNew: boolean }>;
  /** Send the audio, then tell the account it is there. Throws LimitError when it is too big. */
  uploadAudio(record: TuneRecord, audio: Blob): Promise<void>;
  /** open the audio file to everyone, or close it again */
  setAudioVisibility(
    record: TuneRecord,
    visibility: 'private' | 'public'
  ): Promise<void>;
  downloadAudio(record: Pick<TuneRecord, 'ownerUid' | 'place'>): Promise<Blob>;
  remove(deletion: Deletion): Promise<void>;
}
export type RemoteNotes = Pick<
  TuneRecord,
  'transcription' | 'playedTranscription'
>;
export type RemoteRecord = Omit<TuneRecord, keyof RemoteNotes>;

/** Holds a take while it is being recorded. Always local, wherever the library itself lives. */
export interface DraftStore {
  begin(draft: RecordingDraft): Promise<void>;
  append(id: string, seq: number, chunk: Blob): Promise<void>;
  /** the take so far and how many pieces it has; undefined when nothing was captured */
  assemble(id: string): Promise<{ audio: Blob; pieces: number } | undefined>;
  discard(id: string): Promise<void>;
  /** takes that never finished */
  list(): Promise<RecordingDraft[]>;
}
