// Who can touch what. Run with: npm run test:rules (starts the emulators itself).
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  deleteObject,
  getBytes,
  listAll,
  ref,
  updateMetadata,
  uploadBytes,
} from 'firebase/storage';

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-ott',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
    storage: { rules: readFileSync('storage.rules', 'utf8') },
  });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
});

const rec = (ownerUid, over = {}) => ({
  id: 'r1',
  ownerUid,
  visibility: 'private',
  title: '',
  status: 'toName',
  aka: [],
  instrument: 'fiddle',
  key: '',
  tags: [],
  durationSeconds: 12.5,
  noteCount: 0,
  audio: { fileName: 'a.m4a', mimeType: 'audio/mp4', bytes: 3 },
  createdAt: '2026-12-23T00:00:00.000Z',
  updatedAt: '2026-12-23T00:00:00.000Z',
  place: 0,
  hasAudio: false,
  ...over,
});
const db = (uid, claims) =>
  (uid
    ? env.authenticatedContext(uid, claims)
    : env.unauthenticatedContext()
  ).firestore();
const files = (uid, claims) =>
  (uid
    ? env.authenticatedContext(uid, claims)
    : env.unauthenticatedContext()
  ).storage();
/** The way the app saves: the recording, its notes and its place, all or nothing. */
const save = (uid, data = rec(uid), { claim = true, claims } = {}) => {
  const d = db(uid, claims);
  const b = writeBatch(d);
  b.set(doc(d, `recordings/${data.id}`), data);
  b.set(doc(d, `recordings/${data.id}/body/current`), { json: '[]' });
  if (claim)
    b.set(doc(d, `users/${uid}/places/${data.place}`), { recording: data.id });
  return b.commit();
};
const put = (uid, path, meta = { contentType: 'audio/mp4' }) =>
  uploadBytes(ref(files(uid), path), new Uint8Array([1, 2, 3]), meta);

test('an owner can save, read, list, change and delete', async () => {
  await assertSucceeds(save('katie'));
  const d = db('katie');
  await assertSucceeds(getDoc(doc(d, 'recordings/r1')));
  await assertSucceeds(getDoc(doc(d, 'recordings/r1/body/current')));
  await assertSucceeds(
    getDocs(
      query(collection(d, 'recordings'), where('ownerUid', '==', 'katie'))
    )
  );
  await assertSucceeds(
    updateDoc(doc(d, 'recordings/r1'), { title: 'June Apple' })
  );
  const b = writeBatch(d);
  b.delete(doc(d, 'recordings/r1/body/current'));
  b.delete(doc(d, 'recordings/r1'));
  b.delete(doc(d, 'users/katie/places/0'));
  await assertSucceeds(b.commit());
});

test('asking after a recording that is not there gets a plain no', async () => {
  const d = db('katie');
  await assertSucceeds(getDoc(doc(d, 'recordings/nope')));
  await assertSucceeds(getDoc(doc(d, 'users/katie/places/0')));
  // the way the app saves: look first, then write, in one transaction
  await assertSucceeds(
    runTransaction(d, async (tx) => {
      await tx.get(doc(d, 'recordings/r1'));
      await tx.get(doc(d, 'users/katie/places/0'));
      tx.set(doc(d, 'recordings/r1'), rec('katie'));
      tx.set(doc(d, 'recordings/r1/body/current'), { json: '[]' });
      tx.set(doc(d, 'users/katie/places/0'), { recording: 'r1' });
    })
  );
});

test('private means nobody else, signed in or not', async () => {
  await save('katie');
  for (const who of ['mallory', null]) {
    const d = db(who);
    await assertFails(getDoc(doc(d, 'recordings/r1')));
    await assertFails(getDoc(doc(d, 'recordings/r1/body/current')));
    await assertFails(getDocs(collection(d, 'recordings')));
    await assertFails(
      getDocs(
        query(collection(d, 'recordings'), where('ownerUid', '==', 'katie'))
      )
    );
  }
});

test('public can be read by anyone and changed by no one else', async () => {
  await save(
    'katie',
    rec('katie', { visibility: 'public', title: 'June Apple' })
  );
  await assertSucceeds(getDoc(doc(db(null), 'recordings/r1')));
  await assertSucceeds(getDoc(doc(db(null), 'recordings/r1/body/current')));
  const all = (d) =>
    getDocs(
      query(collection(d, 'recordings'), where('visibility', '==', 'public'))
    );
  await assertFails(all(db(null))); // by its link only: nobody has listened to it yet
  await assertFails(all(db('mallory')));
  await assertSucceeds(all(db('ed', { editor: true })));
  const m = db('mallory');
  await assertFails(updateDoc(doc(m, 'recordings/r1'), { title: 'x' }));
  await assertFails(deleteDoc(doc(m, 'recordings/r1')));
  await assertFails(setDoc(doc(m, 'recordings/r1'), rec('mallory')));
  await assertFails(
    setDoc(doc(m, 'recordings/r1/body/current'), { json: '[]' })
  );
  await assertFails(deleteDoc(doc(m, 'recordings/r1/body/current')));
});

test('nobody can save as somebody else, or give a recording away', async () => {
  await assertFails(save('mallory', rec('katie')));
  await assertFails(save(null, rec('katie')));
  await save('katie');
  await assertFails(
    updateDoc(doc(db('katie'), 'recordings/r1'), { ownerUid: 'mallory' })
  );
});

test('junk is refused', async () => {
  for (const bad of [
    { extra: 1 },
    { title: 'x'.repeat(201) },
    { visibility: 'friends' },
    { durationSeconds: -1 },
    { audio: { fileName: 'a', mimeType: 'audio/mp4', bytes: 1, path: '/etc' } },
  ])
    await assertFails(save('katie', rec('katie', bad)));
  const d = db('katie');
  const wrongId = writeBatch(d);
  wrongId.set(doc(d, 'recordings/r1'), rec('katie', { id: 'r2' }));
  wrongId.set(doc(d, 'users/katie/places/0'), { recording: 'r1' });
  await assertFails(wrongId.commit());
  await assertFails(setDoc(doc(db('katie'), 'anything/else'), { a: 1 }));
});

test('audio: only the owner writes, and nobody writes over it', async () => {
  await assertSucceeds(put('katie', 'recordings/katie/0'));
  await assertSucceeds(getBytes(ref(files('katie'), 'recordings/katie/0')));
  for (const who of ['mallory', null]) {
    await assertFails(put(who, 'recordings/katie/0'));
    await assertFails(put(who, 'recordings/katie/7'));
    await assertFails(getBytes(ref(files(who), 'recordings/katie/0')));
    await assertFails(deleteObject(ref(files(who), 'recordings/katie/0')));
  }
});

test('audio: public opens it to listeners, private closes it again', async () => {
  await put('katie', 'recordings/katie/0');
  const mine = ref(files('katie'), 'recordings/katie/0');
  await assertFails(
    updateMetadata(ref(files('mallory'), 'recordings/katie/0'), {
      customMetadata: { visibility: 'public' },
    })
  );
  await assertSucceeds(
    updateMetadata(mine, { customMetadata: { visibility: 'public' } })
  );
  await assertSucceeds(getBytes(ref(files(null), 'recordings/katie/0')));
  await assertSucceeds(
    updateMetadata(mine, { customMetadata: { visibility: 'private' } })
  );
  await assertFails(getBytes(ref(files(null), 'recordings/katie/0')));
});

test('audio: only audio, and only in the right place', async () => {
  await assertFails(
    put('katie', 'recordings/katie/0', { contentType: 'text/html' })
  );
  await assertFails(put('katie', 'elsewhere/katie/0'));
});

test('limits: every recording needs its own place, and there are 10', async () => {
  await assertFails(save('katie', rec('katie'), { claim: false }));
  await assertSucceeds(save('katie', rec('katie', { place: 9 })));
  for (const place of [10, -1, 1.5, '3'])
    await assertFails(save('katie', rec('katie', { id: 'r2', place })));
  // two recordings can't share one
  await assertFails(save('katie', rec('katie', { id: 'r2', place: 9 })));
  // nor point at a place another recording holds
  await assertFails(
    save('katie', rec('katie', { id: 'r2', place: 9 }), { claim: false })
  );
  // nor move, which would leave the old one free
  await assertFails(updateDoc(doc(db('katie'), 'recordings/r1'), { place: 3 }));
});

test('limits: a place is only free once its recording is gone', async () => {
  await save('katie');
  const d = db('katie');
  await assertFails(deleteDoc(doc(d, 'users/katie/places/0')));
  await assertFails(
    setDoc(doc(d, 'users/katie/places/0'), { recording: 'r2' })
  );
  await assertFails(
    setDoc(doc(d, 'users/katie/places/1'), { recording: 'r1' })
  );
  await deleteDoc(doc(d, 'recordings/r1/body/current'));
  await deleteDoc(doc(d, 'recordings/r1'));
  await assertSucceeds(save('katie', rec('katie', { id: 'r2' })));
  // and nobody touches somebody else's
  await assertFails(getDoc(doc(db('mallory'), 'users/katie/places/0')));
  await assertFails(
    setDoc(doc(db('mallory'), 'users/katie/places/5'), { recording: 'r2' })
  );
});

test('limits: audio only goes in a numbered place, up to 25 MB', async () => {
  for (const name of ['10', '01', '-1', 'r1', '1.0'])
    await assertFails(put('katie', `recordings/katie/${name}`));
  const mb = (n) => new Uint8Array(n * 1024 * 1024);
  const file = ref(files('katie'), 'recordings/katie/1');
  await assertSucceeds(uploadBytes(file, mb(25), { contentType: 'audio/mp4' }));
  await assertFails(uploadBytes(file, mb(26), { contentType: 'audio/mp4' }));
});

test('public: needs a name, and strangers can hear but not browse the files', async () => {
  await assertFails(save('katie', rec('katie', { visibility: 'public' })));
  await put('katie', 'recordings/katie/0', {
    contentType: 'audio/mp4',
    customMetadata: { visibility: 'public' },
  });
  await assertSucceeds(getBytes(ref(files(null), 'recordings/katie/0')));
  await assertFails(listAll(ref(files('mallory'), 'recordings/katie')));
});

test('reports: signed in, about something public, once each, and unreadable', async () => {
  const report = (uid, over = {}) =>
    setDoc(doc(db(uid), `reports/r1_${uid}`), {
      recording: 'r1',
      by: uid,
      reason: 'not theirs',
      at: serverTimestamp(),
      ...over,
    });
  await save('katie', rec('katie', { title: 'x' }));
  await assertFails(report('mallory')); // private: they shouldn't know it exists
  await updateDoc(doc(db('katie'), 'recordings/r1'), { visibility: 'public' });
  await assertFails(report('mallory', { by: 'katie' }));
  await assertFails(report('mallory', { reason: 'x'.repeat(501) }));
  await assertSucceeds(report('mallory'));
  await assertFails(report('mallory'));
  await assertFails(getDoc(doc(db('katie'), 'reports/r1_mallory')));
});

test('limits: an account we gave more room gets exactly that much', async () => {
  const claims = { places: 500 };
  const upload = (n) =>
    uploadBytes(
      ref(files('katie', claims), `recordings/katie/${n}`),
      new Uint8Array(3),
      {
        contentType: 'audio/mp4',
      }
    );
  await assertSucceeds(save('katie', rec('katie', { place: 499 }), { claims }));
  await assertFails(
    save('katie', rec('katie', { id: 'r2', place: 500 }), { claims })
  );
  await assertSucceeds(upload(499));
  await assertFails(upload(500));
  // and nobody else does
  await assertFails(save('mallory', rec('mallory', { id: 'r3', place: 10 })));
});

const ED = { editor: true };
const entry = (kind, slug) => ({
  kind,
  slug,
  json: '{"name":"x"}',
  at: '2026-12-23',
});

test('the directory: drafts are for editors, what they publish is for everyone', async () => {
  const draft = (uid, claims, id = 'tune-soldiers-joy') =>
    setDoc(
      doc(db(uid, claims), `directory/${id}`),
      entry('tune', 'soldiers-joy')
    );
  await assertFails(draft('mallory'));
  await assertFails(draft('mallory', { editor: 'yes' }));
  await assertFails(draft(null));
  await assertSucceeds(draft('ed', ED));
  await assertFails(draft('ed', ED, 'tune-another-name')); // the address has to match
  for (const uid of ['mallory', null]) {
    await assertFails(getDoc(doc(db(uid), 'directory/tune-soldiers-joy')));
    await assertFails(getDocs(collection(db(uid), 'directory')));
    await assertFails(
      setDoc(
        doc(db(uid), 'published/tune-soldiers-joy'),
        entry('tune', 'soldiers-joy')
      )
    );
    await assertFails(
      setDoc(doc(db(uid), 'published/_index'), { json: '[]', at: '' })
    );
  }
  const d = db('ed', ED);
  await assertSucceeds(
    setDoc(doc(d, 'published/tune-soldiers-joy'), entry('tune', 'soldiers-joy'))
  );
  await assertSucceeds(
    setDoc(doc(d, 'published/_index'), { json: '[]', at: '' })
  );
  await assertSucceeds(getDoc(doc(db(null), 'published/tune-soldiers-joy')));
  await assertSucceeds(getDoc(doc(db(null), 'published/_index')));
  await assertFails(
    deleteDoc(doc(db('mallory'), 'published/tune-soldiers-joy'))
  );
});

test('only editors flip the switches', async () => {
  await assertFails(
    setDoc(doc(db('mallory'), 'settings/site'), { offersOpen: true })
  );
  await assertSucceeds(
    setDoc(doc(db('ed', ED), 'settings/site'), { offersOpen: true })
  );
  await assertSucceeds(getDoc(doc(db(null), 'settings/site')));
});

test('offers: your own public recording, answered by an editor', async () => {
  const offer = (uid, over = {}, claims) =>
    setDoc(doc(db(uid, claims), 'offers/r1'), {
      recording: 'r1',
      by: uid,
      title: 'June Apple',
      key: 'A modal',
      tuning: 'AEAE (cross A)',
      rights: 'mine',
      rightsNote: '',
      credit: 'Katie',
      state: 'waiting',
      reply: '',
      at: '2026-12-23',
      ...over,
    });
  await save('katie', rec('katie', { title: 'June Apple' }));
  await assertFails(offer('katie')); // not open yet, and private
  await setDoc(doc(db('ed', ED), 'settings/site'), { offersOpen: true });
  await assertFails(offer('katie')); // still private
  await updateDoc(doc(db('katie'), 'recordings/r1'), { visibility: 'public' });
  await assertFails(offer('mallory')); // not theirs to offer
  await assertFails(offer('katie', { by: 'mallory' }));
  await assertFails(offer('katie', { rights: 'permission' })); // from whom?
  await assertFails(offer('katie', { state: 'yes' }));
  await assertSucceeds(offer('katie'));

  const at = (uid, claims) => doc(db(uid, claims), 'offers/r1');
  await assertFails(getDoc(at('mallory')));
  await assertFails(updateDoc(at('katie'), { state: 'yes' }));
  await assertFails(updateDoc(at('ed', ED), { credit: 'Ed' })); // theirs to say, not ours
  await assertSucceeds(
    updateDoc(at('ed', ED), { state: 'question', reply: 'Which tuning?' })
  );
  await assertFails(
    updateDoc(at('katie'), { state: 'waiting', reply: 'changed' })
  );
  await assertSucceeds(
    updateDoc(at('katie'), { state: 'waiting', tuning: 'AEAE (cross A)' })
  );
  await assertSucceeds(updateDoc(at('ed', ED), { state: 'yes', reply: '' }));
  await assertFails(updateDoc(at('katie'), { credit: 'Someone else' })); // decided: ask again instead
  await assertSucceeds(deleteDoc(at('katie')));
});

test('editors read and clear reports, and still cannot see what is private', async () => {
  await save('katie', rec('katie', { title: 'x', visibility: 'public' }));
  await setDoc(doc(db('mallory'), 'reports/r1_mallory'), {
    recording: 'r1',
    by: 'mallory',
    reason: 'not theirs',
    at: serverTimestamp(),
  });
  const d = db('ed', ED);
  await assertSucceeds(getDocs(collection(d, 'reports')));
  await assertFails(getDocs(collection(db('mallory'), 'reports')));
  await assertSucceeds(deleteDoc(doc(d, 'reports/r1_mallory')));
  await updateDoc(doc(db('katie'), 'recordings/r1'), { visibility: 'private' });
  await assertFails(getDoc(doc(d, 'recordings/r1')));
  await assertFails(updateDoc(doc(d, 'recordings/r1'), { title: 'y' }));
});
