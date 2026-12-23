import type { DraftStore, TuneRepository } from './repository';
import type { NewTune, RecordingDraft, TuneRecord, TuneSummary } from './types';

const DB_NAME = 'ott-library';
const DB_VERSION = 2;
const TUNES = 'tunes';
const AUDIO = 'audio';
const DRAFTS = 'drafts';
const CHUNKS = 'draftChunks';

const req = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

const done = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined')
    return Promise.reject(
      new Error('IndexedDB is not available in this browser')
    );
  if (!dbPromise) {
    const open = indexedDB.open(DB_NAME, DB_VERSION);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains(TUNES))
        db.createObjectStore(TUNES, { keyPath: 'id' }).createIndex(
          'updatedAt',
          'updatedAt'
        );
      if (!db.objectStoreNames.contains(AUDIO)) db.createObjectStore(AUDIO);
      if (!db.objectStoreNames.contains(DRAFTS))
        db.createObjectStore(DRAFTS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(CHUNKS)) db.createObjectStore(CHUNKS);
    };
    dbPromise = req(open).then((db) => {
      // let another tab upgrade the database instead of blocking it
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      return db;
    });
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

/** The tune library stored in this browser. Metadata and notes in one store, audio blobs in another. */
export class IndexedDbTuneRepository implements TuneRepository {
  readonly available = typeof indexedDB !== 'undefined';

  private db(): Promise<IDBDatabase> {
    return openDb();
  }

  async list(): Promise<TuneSummary[]> {
    const db = await this.db();
    const all = await req(
      db.transaction(TUNES).objectStore(TUNES).getAll() as IDBRequest<
        TuneRecord[]
      >
    );
    return all
      .map((r) => {
        const summary: TuneSummary = { ...r };
        delete (summary as Partial<TuneRecord>).transcription;
        delete (summary as Partial<TuneRecord>).playedTranscription;
        return summary;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async get(id: string): Promise<TuneRecord | undefined> {
    const db = await this.db();
    return req(
      db.transaction(TUNES).objectStore(TUNES).get(id) as IDBRequest<
        TuneRecord | undefined
      >
    );
  }

  async getAudio(id: string): Promise<Blob | undefined> {
    const db = await this.db();
    return req(
      db.transaction(AUDIO).objectStore(AUDIO).get(id) as IDBRequest<
        Blob | undefined
      >
    );
  }

  async create(input: NewTune): Promise<TuneRecord> {
    const db = await this.db();
    const now = new Date().toISOString();
    const { audio, fileName, ...rest } = input;
    const record: TuneRecord = {
      ...rest,
      id: newId(),
      noteCount: input.transcription.length,
      audio: {
        fileName,
        mimeType: audio.type || 'application/octet-stream',
        bytes: audio.size,
      },
      createdAt: now,
      updatedAt: now,
    };
    const tx = db.transaction([TUNES, AUDIO], 'readwrite');
    tx.objectStore(TUNES).put(record);
    tx.objectStore(AUDIO).put(audio, record.id);
    await done(tx);
    return record;
  }

  async update(
    id: string,
    patch: Partial<Omit<TuneRecord, 'id' | 'createdAt' | 'audio'>>
  ): Promise<TuneRecord> {
    const db = await this.db();
    const tx = db.transaction(TUNES, 'readwrite');
    const store = tx.objectStore(TUNES);
    const current = await req(
      store.get(id) as IDBRequest<TuneRecord | undefined>
    );
    if (!current) throw new Error(`No tune with id ${id}`);
    const next: TuneRecord = {
      ...current,
      ...patch,
      id,
      createdAt: current.createdAt,
      audio: current.audio,
      updatedAt: new Date().toISOString(),
    };
    if (patch.transcription) next.noteCount = patch.transcription.length;
    store.put(next);
    await done(tx);
    return next;
  }

  async remove(id: string): Promise<void> {
    const db = await this.db();
    const tx = db.transaction([TUNES, AUDIO], 'readwrite');
    tx.objectStore(TUNES).delete(id);
    tx.objectStore(AUDIO).delete(id);
    await done(tx);
  }
}

export class IndexedDbDraftStore implements DraftStore {
  async begin(draft: RecordingDraft): Promise<void> {
    const tx = (await openDb()).transaction(DRAFTS, 'readwrite');
    tx.objectStore(DRAFTS).put(draft);
    await done(tx);
  }

  async append(id: string, seq: number, chunk: Blob): Promise<void> {
    const tx = (await openDb()).transaction(CHUNKS, 'readwrite');
    tx.objectStore(CHUNKS).put(chunk, [id, seq]);
    await done(tx);
  }

  async assemble(
    id: string
  ): Promise<{ audio: Blob; pieces: number } | undefined> {
    const tx = (await openDb()).transaction([DRAFTS, CHUNKS]);
    const draft = tx.objectStore(DRAFTS).get(id) as IDBRequest<
      RecordingDraft | undefined
    >;
    const chunks = tx
      .objectStore(CHUNKS)
      .getAll(IDBKeyRange.bound([id, 0], [id, Infinity])) as IDBRequest<Blob[]>;
    await done(tx);
    if (!chunks.result.length) return undefined;
    return {
      audio: new Blob(chunks.result, {
        type: draft.result?.mimeType || chunks.result[0].type,
      }),
      pieces: chunks.result.length,
    };
  }

  async discard(id: string): Promise<void> {
    const tx = (await openDb()).transaction([DRAFTS, CHUNKS], 'readwrite');
    tx.objectStore(DRAFTS).delete(id);
    tx.objectStore(CHUNKS).delete(IDBKeyRange.bound([id, 0], [id, Infinity]));
    await done(tx);
  }

  async list(): Promise<RecordingDraft[]> {
    const db = await openDb();
    return req(
      db.transaction(DRAFTS).objectStore(DRAFTS).getAll() as IDBRequest<
        RecordingDraft[]
      >
    );
  }
}
