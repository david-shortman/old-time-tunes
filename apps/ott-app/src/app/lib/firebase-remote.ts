import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  onSnapshot,
  query,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {
  deleteObject,
  getBlob,
  ref,
  uploadBytes,
  type FirebaseStorage,
} from 'firebase/storage';
import type {
  RemoteLibrary,
  RemoteNotes,
  RemoteRecord,
  TuneRecord,
} from '@ot-tunes/library';

const MAX_NOTES_CHARS = 950_000; // a Firestore document tops out at 1 MiB

/** The account's library: recordings/{id}, its notes in body/current, its audio in file storage. */
export class FirebaseLibrary implements RemoteLibrary {
  constructor(private db: Firestore, private files: FirebaseStorage) {}

  private record(id: string) {
    return doc(this.db, 'recordings', id);
  }
  private body(id: string) {
    return doc(this.db, 'recordings', id, 'body', 'current');
  }
  private file(uid: string, id: string) {
    return ref(this.files, `recordings/${uid}/${id}`);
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
        onList(snap.docs.map((d) => d.data() as RemoteRecord));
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
      transcription,
      playedTranscription,
      ...meta
    } = record;
    const batch = writeBatch(this.db);
    batch.set(this.record(record.id), {
      ...meta,
      visibility: record.visibility ?? 'private',
    });
    batch.set(this.body(record.id), {
      json: notesJson({ transcription, playedTranscription }),
    });
    await batch.commit();
  }

  async uploadAudio(uid: string, id: string, audio: Blob) {
    await uploadBytes(this.file(uid, id), audio, {
      contentType: audio.type.split(';')[0] || 'audio/mp4',
      customMetadata: { visibility: 'private' },
    });
  }

  downloadAudio(uid: string, id: string) {
    return getBlob(this.file(uid, id));
  }

  async remove(uid: string, id: string) {
    await deleteObject(this.file(uid, id)).catch((e: { code?: string }) => {
      if (e.code !== 'storage/object-not-found') throw e;
    });
    if (!(await this.exists(id))) return;
    const batch = writeBatch(this.db);
    batch.delete(this.body(id));
    batch.delete(this.record(id));
    await batch.commit();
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
