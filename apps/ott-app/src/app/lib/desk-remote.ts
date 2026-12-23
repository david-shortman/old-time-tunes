import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {
  entryId,
  publishPlan,
  type Entry,
  type Offer,
  type PageEntry,
  type PageKind,
  type Published,
} from '@ot-tunes/library';

export type Report = {
  id: string;
  recording: string;
  reason: string;
};

/** Everything only an editor can do. The security rules check every one of these again. */
export class Desk {
  constructor(private db: Firestore) {}

  watchEntries(onList: (e: Entry[]) => void, onError: (e: Error) => void) {
    return onSnapshot(
      collection(this.db, 'directory'),
      (snap) =>
        onList(snap.docs.map((d) => JSON.parse(d.data()['json']) as Entry)),
      onError
    );
  }

  watchPublished(
    onList: (p: Published[]) => void,
    onError: (e: Error) => void
  ) {
    return onSnapshot(
      collection(this.db, 'published'),
      (snap) =>
        onList(
          snap.docs
            .filter((d) => d.id !== '_index')
            .map((d) => JSON.parse(d.data()['json']) as Published)
        ),
      onError
    );
  }

  save(e: Entry) {
    return setDoc(doc(this.db, 'directory', entryId(e)), {
      kind: e.kind,
      slug: e.slug,
      json: JSON.stringify(e),
      at: e.updatedAt,
    });
  }

  remove(e: Entry) {
    return deleteDoc(doc(this.db, 'directory', entryId(e)));
  }

  /** Publish one entry, or take one down, along with every page that changes because of it. */
  async publish(
    change: {
      publish?: PageEntry;
      takeDown?: { kind: PageKind; slug: string };
    },
    published: Published[],
    working: Entry[]
  ) {
    const plan = publishPlan(change, published, working);
    const batch = writeBatch(this.db);
    for (const p of plan.write)
      batch.set(doc(this.db, 'published', entryId(p.entry)), {
        kind: p.entry.kind,
        slug: p.entry.slug,
        json: JSON.stringify(p),
        at: p.publishedAt,
      });
    if (change.takeDown)
      batch.delete(doc(this.db, 'published', entryId(change.takeDown)));
    batch.set(doc(this.db, 'published', '_index'), {
      json: JSON.stringify(plan.index),
      at: plan.index.publishedAt,
    });
    await batch.commit();
  }

  watchOffers(onList: (o: Offer[]) => void, onError: (e: Error) => void) {
    return onSnapshot(
      query(
        collection(this.db, 'offers'),
        where('state', 'in', ['waiting', 'question'])
      ),
      (snap) => onList(snap.docs.map((d) => d.data() as Offer)),
      onError
    );
  }

  answer(recording: string, state: Offer['state'], reply: string) {
    return updateDoc(doc(this.db, 'offers', recording), { state, reply });
  }

  async reports(): Promise<Report[]> {
    const snap = await getDocs(collection(this.db, 'reports'));
    return snap.docs.map((d) => ({
      id: d.id,
      recording: d.data()['recording'],
      reason: d.data()['reason'],
    }));
  }

  clearReport(id: string) {
    return deleteDoc(doc(this.db, 'reports', id));
  }

  watchOpen(onOpen: (open: boolean) => void) {
    return onSnapshot(
      doc(this.db, 'settings', 'site'),
      (snap) => onOpen(snap.data()?.['offersOpen'] === true),
      () => onOpen(false)
    );
  }

  setOpen(offersOpen: boolean) {
    return setDoc(doc(this.db, 'settings', 'site'), { offersOpen });
  }
}

/** The owner's side of an offer. */
export class Offers {
  constructor(private db: Firestore) {}

  watch(
    recording: string,
    onOffer: (o: Offer | null) => void,
    onError: (e: Error) => void
  ) {
    return onSnapshot(
      doc(this.db, 'offers', recording),
      (snap) => onOffer((snap.data() as Offer) ?? null),
      onError
    );
  }

  watchOpen(onOpen: (open: boolean) => void) {
    return new Desk(this.db).watchOpen(onOpen);
  }

  send(o: Offer) {
    return setDoc(doc(this.db, 'offers', o.recording), o);
  }

  takeBack(recording: string) {
    return deleteDoc(doc(this.db, 'offers', recording));
  }
}

export async function openDesk() {
  const { getFirebase } = await import('./firebase');
  const services = getFirebase();
  return (
    services && { desk: new Desk(services.db), offers: new Offers(services.db) }
  );
}
