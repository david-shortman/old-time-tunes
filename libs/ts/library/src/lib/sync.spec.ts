import 'fake-indexeddb/auto';
import { IndexedDbTuneRepository } from './indexeddb-repository';
import type { RemoteLibrary, RemoteRecord } from './repository';
import { SyncEngine, type SyncStatus } from './sync';
import type { NewTune, TuneRecord } from './types';

const UID = 'katie';
const take = (title = ''): NewTune => ({
  title,
  aka: [],
  instrument: 'fiddle',
  key: '',
  tags: [],
  durationSeconds: 3,
  transcription: [],
  audio: new Blob(['sound'], { type: 'audio/mp4' }),
  fileName: 'a.m4a',
});

/** An account in memory, with a switch to pull the plug. */
class FakeAccount implements RemoteLibrary {
  records = new Map<string, TuneRecord>();
  audio = new Map<string, Blob>();
  offline = false;
  uploads = 0;
  private listeners = new Set<(r: RemoteRecord[]) => void>();
  private check() {
    if (this.offline) throw new Error('offline');
  }
  tell() {
    this.listeners.forEach((f) => f([...this.records.values()]));
  }
  watch(_uid: string, onList: (r: RemoteRecord[]) => void) {
    this.listeners.add(onList);
    if (!this.offline) onList([...this.records.values()]);
    return () => void this.listeners.delete(onList);
  }
  async exists(id: string) {
    this.check();
    return this.records.has(id);
  }
  async fetchNotes(id: string) {
    this.check();
    return { transcription: this.records.get(id)?.transcription ?? [] };
  }
  async save(r: TuneRecord) {
    this.check();
    if (!this.audio.has(r.id)) throw new Error('listed without audio');
    this.records.set(r.id, {
      ...r,
      dirty: undefined,
      audioUploaded: undefined,
    });
    this.tell();
  }
  async uploadAudio(_uid: string, id: string, audio: Blob) {
    this.check();
    this.uploads++;
    this.audio.set(id, audio);
  }
  async downloadAudio(_uid: string, id: string) {
    this.check();
    return this.audio.get(id) as Blob;
  }
  async remove(_uid: string, id: string) {
    this.check();
    this.records.delete(id);
    this.audio.delete(id);
    this.tell();
  }
}

describe('SyncEngine', () => {
  let store: IndexedDbTuneRepository;
  let account: FakeAccount;
  let engine: SyncEngine;
  let status: SyncStatus | undefined;
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await engine.kick();
      await new Promise((r) => setTimeout(r, 5));
    }
  };
  const begin = () => {
    engine = new SyncEngine(store, account, UID, (s) => (status = s));
    engine.start();
    return settle();
  };

  beforeEach(async () => {
    store = new IndexedDbTuneRepository();
    store.owner = UID;
    await store.forget((await store.all()).map((r) => r.id));
    for (const d of await store.deletions()) await store.clearDeletion(d.id);
    account = new FakeAccount();
    status = undefined;
  });
  afterEach(() => engine.stop());

  it('sends a new recording, audio first', async () => {
    await begin();
    const r = await store.create(take());
    await settle();
    expect(account.records.has(r.id)).toBe(true);
    expect(account.audio.has(r.id)).toBe(true);
    expect((await store.get(r.id))?.dirty).toBe(false);
    expect(status).toEqual({ state: 'done', pending: 0 });
  });

  it('keeps recordings made offline and sends them later', async () => {
    account.offline = true;
    await begin();
    const r = await store.create(take());
    await settle();
    expect(status).toMatchObject({ state: 'waiting', pending: 1 });
    expect(await store.getAudio(r.id)).toBeDefined();
    account.offline = false;
    await settle();
    expect(account.records.has(r.id)).toBe(true);
    expect(status).toEqual({ state: 'done', pending: 0 });
  });

  it('brings down what another device made, and its audio when asked', async () => {
    const other = { ...(await makeRemote('x', 'June Apple')) };
    await begin();
    expect((await store.get(other.id))?.title).toBe('June Apple');
    expect(await store.localAudio(other.id)).toBeUndefined();
    store.fetchAudio = (r) => account.downloadAudio(UID, r.id);
    expect(await (await store.getAudio(other.id))?.text()).toBe('there');
    expect(await store.localAudio(other.id)).toBeDefined();
  });

  it('lets the newer edit win, both ways', async () => {
    await makeRemote('x', 'old', '2020-01-01T00:00:00.000Z');
    await begin();
    await store.update('x', { title: 'mine' });
    await settle();
    expect(account.records.get('x')?.title).toBe('mine');
    await makeRemote('x', 'theirs', '2099-01-01T00:00:00.000Z');
    account.tell();
    await settle();
    expect((await store.get('x'))?.title).toBe('theirs');
  });

  it('never drops a recording the account has not got', async () => {
    account.offline = true;
    await begin();
    const r = await store.create(take('mine'));
    await settle();
    account.offline = false;
    account.tell(); // an empty list arrives before ours was sent
    await settle();
    expect(await store.get(r.id)).toBeDefined();
    expect(account.records.has(r.id)).toBe(true);
  });

  it('is not fooled by a stale list that arrives after sending', async () => {
    await begin();
    const r = await store.create(take('mine'));
    await settle();
    const real = account.records;
    account.records = new Map();
    account.tell();
    account.records = real; // the server does have it when asked
    await settle();
    expect(await store.get(r.id)).toBeDefined();
  });

  it('deletes everywhere, even when deleted offline', async () => {
    await begin();
    const r = await store.create(take());
    await settle();
    account.offline = true;
    await store.remove(r.id);
    await settle();
    expect(account.records.has(r.id)).toBe(true);
    account.offline = false;
    account.tell();
    await settle();
    expect(account.records.has(r.id)).toBe(false);
    expect(await store.get(r.id)).toBeUndefined();
    expect(await store.deletions()).toEqual([]);
  });

  it('follows a delete made on another device', async () => {
    await makeRemote('x', 'gone soon');
    await begin();
    account.records.delete('x');
    account.tell();
    await settle();
    expect(await store.get('x')).toBeUndefined();
  });

  it('keeps an edit made here after a delete there, audio included', async () => {
    await begin();
    const r = await store.create(take());
    await settle();
    account.offline = true;
    await store.update(r.id, { title: 'keep me' });
    account.records.delete(r.id);
    account.audio.delete(r.id);
    account.offline = false;
    account.tell();
    await settle();
    expect(account.records.get(r.id)?.title).toBe('keep me');
    expect(account.audio.has(r.id)).toBe(true);
  });

  it('uploads audio once, not on every edit', async () => {
    await begin();
    const r = await store.create(take());
    await settle();
    await store.update(r.id, { title: 'a' });
    await settle();
    await store.update(r.id, { title: 'b' });
    await settle();
    expect(account.uploads).toBe(1);
    expect(account.records.get(r.id)?.title).toBe('b');
  });

  it('adopts recordings made before signing in, and hides other accounts', async () => {
    store.owner = null;
    const before = await store.create(take('before'));
    store.owner = UID;
    expect(await store.adopt(UID)).toBe(1);
    await begin();
    expect(account.records.get(before.id)?.ownerUid).toBe(UID);
    store.owner = 'someone-else';
    expect(await store.list()).toEqual([]);
    expect(await store.get(before.id)).toBeUndefined();
    expect(await store.getAudio(before.id)).toBeUndefined();
    store.owner = UID;
  });

  async function makeRemote(id: string, title: string, updatedAt?: string) {
    const at = updatedAt ?? '2026-01-01T00:00:00.000Z';
    const r: TuneRecord = {
      ...(({ audio: _a, fileName: _f, ...rest }) => rest)(take(title)),
      id,
      ownerUid: UID,
      noteCount: 0,
      audio: { fileName: 'a.m4a', mimeType: 'audio/mp4', bytes: 5 },
      createdAt: at,
      updatedAt: at,
    };
    account.records.set(id, r);
    account.audio.set(id, new Blob(['there'], { type: 'audio/mp4' }));
    return r;
  }
});
