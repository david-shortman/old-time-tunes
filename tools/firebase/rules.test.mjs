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
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  deleteObject,
  getBytes,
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
  ...over,
});
const db = (uid) =>
  (uid
    ? env.authenticatedContext(uid)
    : env.unauthenticatedContext()
  ).firestore();
const files = (uid) =>
  (uid
    ? env.authenticatedContext(uid)
    : env.unauthenticatedContext()
  ).storage();
const save = (uid, data = rec(uid)) => {
  const d = db(uid);
  const b = writeBatch(d);
  b.set(doc(d, 'recordings/r1'), data);
  b.set(doc(d, 'recordings/r1/body/current'), { json: '[]' });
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
  await assertSucceeds(b.commit());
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
  await save('katie', rec('katie', { visibility: 'public' }));
  await assertSucceeds(getDoc(doc(db(null), 'recordings/r1')));
  await assertSucceeds(getDoc(doc(db(null), 'recordings/r1/body/current')));
  await assertSucceeds(
    getDocs(
      query(
        collection(db(null), 'recordings'),
        where('visibility', '==', 'public')
      )
    )
  );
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
    { id: 'other' },
    { durationSeconds: -1 },
    { audio: { fileName: 'a', mimeType: 'audio/mp4', bytes: 1, path: '/etc' } },
  ])
    await assertFails(save('katie', rec('katie', bad)));
  await assertFails(setDoc(doc(db('katie'), 'anything/else'), { a: 1 }));
});

test('audio: only the owner writes, and nobody writes over it', async () => {
  await assertSucceeds(put('katie', 'recordings/katie/r1'));
  await assertSucceeds(getBytes(ref(files('katie'), 'recordings/katie/r1')));
  for (const who of ['mallory', null]) {
    await assertFails(put(who, 'recordings/katie/r1'));
    await assertFails(put(who, 'recordings/katie/new'));
    await assertFails(getBytes(ref(files(who), 'recordings/katie/r1')));
    await assertFails(deleteObject(ref(files(who), 'recordings/katie/r1')));
  }
});

test('audio: public opens it to listeners, private closes it again', async () => {
  await put('katie', 'recordings/katie/r1');
  const mine = ref(files('katie'), 'recordings/katie/r1');
  await assertFails(
    updateMetadata(ref(files('mallory'), 'recordings/katie/r1'), {
      customMetadata: { visibility: 'public' },
    })
  );
  await assertSucceeds(
    updateMetadata(mine, { customMetadata: { visibility: 'public' } })
  );
  await assertSucceeds(getBytes(ref(files(null), 'recordings/katie/r1')));
  await assertSucceeds(
    updateMetadata(mine, { customMetadata: { visibility: 'private' } })
  );
  await assertFails(getBytes(ref(files(null), 'recordings/katie/r1')));
});

test('audio: only audio, and only in the right place', async () => {
  await assertFails(
    put('katie', 'recordings/katie/r1', { contentType: 'text/html' })
  );
  await assertFails(put('katie', 'elsewhere/katie/r1'));
});
