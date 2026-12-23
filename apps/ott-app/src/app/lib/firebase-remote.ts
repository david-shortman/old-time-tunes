import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
  type Transaction,
} from 'firebase/firestore';
import {
  deleteObject,
  getBlob,
  ref,
  updateMetadata,
  uploadBytes,
  type FirebaseStorage,
} from 'firebase/storage';
import {
  LimitError,
  MAX_AUDIO_BYTES,
  MAX_RECORDINGS,
  type RemoteLibrary,
  type RemoteNotes,
  type RemoteRecord,
  type TuneRecord,
} from '@ot-tunes/library';

const MAX_NOTES_CHARS = 950_000; // a Firestore document tops out at 1 MiB

/** The account's library: recordings/{id}, its notes in body/current, its audio in one of the
 *  owner's numbered places in file storage. */
export class FirebaseLibrary implements RemoteLibrary {
  /** which places the account's recordings hold, as last heard */
  private places = new Map<number, string>();

  /** `room` is how many recordings this account may keep; the rules have the last word */
  constructor(
    private db: Firestore,
    private files: FirebaseStorage,
    private room = MAX_RECORDINGS
  ) {}

  private record(id: string) {
    return doc(this.db, 'recordings', id);
  }
  private body(id: string) {
    return doc(this.db, 'recordings', id, 'body', 'current');
  }
  private file(r: { ownerUid?: string; place?: number }) {
    return ref(this.files, `recordings/${r.ownerUid}/${r.place}`);
  }

  watch(
    uid: string,
    onList: (records: RemoteRecord[]) => void,
    onError: (e: Error) => void
  ) {
    return onSnapshot(
      query(collection(this.db, 'recordings'), where('ownerUid', '==', uid)),
      { includeMetadataChanges: true },
      (snap) => {
        // only what the server has confirmed: an empty offline list must not look like "all deleted"
        if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
        const records = snap.docs.map((d) => d.data() as RemoteRecord);
        this.places = new Map(records.map((r) => [r.place ?? -1, r.id]));
        onList(records);
      },
      onError
    );
  }

  async exists(id: string) {
    return (await getDocFromServer(this.record(id))).exists();
  }

  async fetchNotes(id: string): Promise<RemoteNotes> {
    const snap = await getDoc(this.body(id));
    return snap.exists()
      ? (JSON.parse(snap.data()['json']) as RemoteNotes)
      : { transcription: [] };
  }

  async save(record: TuneRecord) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const {
      dirty,
      audioUploaded,
      audioVisibility,
      transcription,
      playedTranscription,
      ...meta
    } = record;
    const json = notesJson({ transcription, playedTranscription });
    const uid = record.ownerUid as string;
    return runTransaction(this.db, async (tx) => {
      const now = await tx.get(this.record(record.id));
      const isNew = !now.exists();
      const place = isNew
        ? await this.freePlace(tx, uid)
        : (now.data()['place'] as number);
      tx.set(this.record(record.id), {
        ...meta,
        visibility: record.visibility ?? 'private',
        hasAudio: !isNew && record.hasAudio === true,
        place,
      });
      tx.set(this.body(record.id), { json });
      if (isNew) tx.set(this.place(uid, place), { recording: record.id });
      this.places.set(place, record.id);
      return { place, isNew };
    });
  }

  private place(uid: string, n: number) {
    return doc(this.db, 'users', uid, 'places', String(n));
  }

  /** The lowest place nothing holds. The list says where to look first; the server has the last word. */
  private async freePlace(tx: Transaction, uid: string): Promise<number> {
    const all = [...Array(this.room).keys()];
    const likely = all.filter((n) => !this.places.has(n));
    for (const n of [...likely, ...all.filter((n) => this.places.has(n))]) {
      const held = await tx.get(this.place(uid, n));
      if (!held.exists()) return n;
      const by = await tx.get(this.record(held.data()['recording']));
      if (!by.exists()) return n;
    }
    throw new LimitError('full');
  }

  async uploadAudio(record: TuneRecord, audio: Blob) {
    if (audio.size > MAX_AUDIO_BYTES) throw new LimitError('too-big');
    await uploadBytes(this.file(record), audio, {
      contentType: audio.type.split(';')[0] || 'audio/mp4',
      cacheControl: 'private, max-age=0',
      customMetadata: { visibility: record.visibility ?? 'private' },
    });
    await updateDoc(this.record(record.id), { hasAudio: true });
  }

  async setAudioVisibility(
    record: TuneRecord,
    visibility: 'private' | 'public'
  ) {
    await updateMetadata(this.file(record), {
      customMetadata: { visibility },
    });
  }

  downloadAudio(record: { ownerUid?: string; place?: number }) {
    return getBlob(this.file(record));
  }

  async remove({
    id,
    ownerUid,
    place,
  }: {
    id: string;
    ownerUid: string;
    place?: number;
  }) {
    const now = await getDocFromServer(this.record(id));
    if (!now.exists()) return;
    const at = (now.data()['place'] as number | undefined) ?? place;
    if (at !== undefined)
      await deleteObject(this.file({ ownerUid, place: at })).catch(
        (e: { code?: string }) => {
          if (e.code !== 'storage/object-not-found') throw e;
        }
      );
    const batch = writeBatch(this.db);
    batch.delete(this.body(id));
    batch.delete(this.record(id));
    if (at !== undefined) batch.delete(this.place(ownerUid, at));
    await batch.commit();
  }

  // ---- what anyone can see, signed in or not

  /** The newest public recordings. */
  async listPublic(max = 200): Promise<RemoteRecord[]> {
    const snap = await getDocs(
      query(
        collection(this.db, 'recordings'),
        where('visibility', '==', 'public'),
        orderBy('updatedAt', 'desc'),
        limit(max)
      )
    );
    return snap.docs.map((d) => d.data() as RemoteRecord);
  }

  /** Someone's public recording, or undefined if there isn't one there to see. */
  async getPublic(id: string): Promise<TuneRecord | undefined> {
    try {
      const snap = await getDoc(this.record(id));
      if (!snap.exists()) return undefined;
      return {
        ...(snap.data() as RemoteRecord),
        ...(await this.fetchNotes(id)),
      };
    } catch (e) {
      // private and never-existed look the same from outside, on purpose
      if ((e as { code?: string }).code === 'permission-denied')
        return undefined;
      throw e;
    }
  }

  async report(id: string, uid: string, reason: string) {
    await setDoc(doc(this.db, 'reports', `${id}_${uid}`), {
      recording: id,
      by: uid,
      reason: reason.slice(0, 500),
      at: serverTimestamp(),
    });
  }
}

/** Very long tunes: leave out the pitch curves, then the untouched copy, before giving up on the notes. */
function notesJson(notes: RemoteNotes): string {
  const plain = (list: RemoteNotes['transcription'] | undefined) =>
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    list?.map(({ pitchBends, ...n }) => n);
  const tries = [
    () => notes,
    () => ({
      transcription: plain(notes.transcription),
      playedTranscription: plain(notes.playedTranscription),
    }),
    () => ({ transcription: plain(notes.transcription) }),
  ];
  for (const attempt of tries) {
    const json = JSON.stringify(attempt());
    if (json.length < MAX_NOTES_CHARS) return json;
  }
  throw new Error('This recording has too many notes to save to your account.');
}
