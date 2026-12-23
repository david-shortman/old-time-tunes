import 'fake-indexeddb/auto';
import { IndexedDbTuneRepository } from './indexeddb-repository';
import type { RemoteLibrary, RemoteRecord } from './repository';
import { SyncEngine, type SyncStatus } from './sync';
import {
  LimitError,
  MAX_AUDIO_BYTES,
  type NewTune,
  type TuneRecord,
} from './types';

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
  room = 10;
  async save(r: TuneRecord) {
    this.check();
    const have = this.records.get(r.id);
    if (!have && this.records.size >= this.room) throw new LimitError('full');
    const used = new Set([...this.records.values()].map((x) => x.place));
    let place = have?.place ?? 0;
    while (!have && used.has(place)) place++;
    this.records.set(r.id, { ...r, place, dirty: undefined });
    this.tell();
    return { place, isNew: !have };
  }
  async uploadAudio(r: TuneRecord, audio: Blob) {
    this.check();
    this.uploads++;
    this.audio.set(r.id, audio);
    this.open.set(r.id, r.visibility ?? 'private');
    this.records.set(r.id, {
      ...(this.records.get(r.id) as TuneRecord),
      hasAudio: true,
    });
    this.tell();
  }
  open = new Map<string, string>();
  async setAudioVisibility(r: TuneRecord, v: 'private' | 'public') {
    this.check();
    this.open.set(r.id, v);
  }
  async downloadAudio(r: { place?: number }) {
    this.check();
    const id = [...this.records.values()].find((x) => x.place === r.place)?.id;
    return this.audio.get(id ?? '') as Blob;
  }
  async remove({ id }: { id: string }) {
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

  it('sends a new recording and its sound', async () => {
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
    store.fetchAudio = (r) => account.downloadAudio(r);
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

  it('keeps an edit made after one from a device whose clock runs fast', async () => {
    await makeRemote('x', 'theirs', '2099-01-01T00:00:00.000Z');
    await begin();
    await store.update('x', { title: 'mine, later' });
    await settle();
    expect(account.records.get('x')?.title).toBe('mine, later');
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

  it('says when the account is full, and keeps the recording here', async () => {
    account.room = 1;
    await begin();
    await store.create(take('first'));
    await settle();
    const second = await store.create(take('second'));
    await settle();
    expect(status).toEqual({ state: 'done', pending: 1, limit: 'full' });
    expect(await store.getAudio(second.id)).toBeDefined();
    account.room = 2;
    await settle();
    expect(status).toEqual({ state: 'done', pending: 0 });
  });

  it('does not let one that is too big hold up the others', async () => {
    await begin();
    const big = await store.create({
      ...take('big'),
      audio: new Blob([new Uint8Array(MAX_AUDIO_BYTES + 1)]),
    });
    const small = await store.create(take('small'));
    await settle();
    expect(account.audio.has(small.id)).toBe(true);
    expect(account.records.has(big.id)).toBe(false);
    expect(status).toEqual({ state: 'done', pending: 1, limit: 'too-big' });
  });

  it('stops instead of looping when the account never settles', async () => {
    let saves = 0;
    const save = account.save.bind(account);
    account.save = async (r) => {
      saves++;
      const done = await save(r);
      await store.update(r.id, { title: `again ${saves}` }); // always something new to send
      return done;
    };
    const errors: Array<string | undefined> = [];
    engine = new SyncEngine(store, account, UID, (x) => errors.push(x.error));
    engine.start();
    await store.create(take());
    await settle();
    engine.stop();
    expect(errors).toContain('sync did not settle');
    expect(saves).toBeLessThan(60);
  });

  it('opens and closes the sound along with the recording', async () => {
    await begin();
    const r = await store.create(take('June Apple'));
    await settle();
    expect(account.open.get(r.id)).toBe('private');
    await store.update(r.id, { visibility: 'public' });
    await settle();
    expect(account.open.get(r.id)).toBe('public');
    expect(account.records.get(r.id)?.visibility).toBe('public');
    await store.update(r.id, { visibility: 'private' });
    await settle();
    expect(account.open.get(r.id)).toBe('private');
    expect(account.uploads).toBe(1);
  });

  it('picks up the sound when it arrives after the notes', async () => {
    await makeRemote('x', 'June Apple');
    account.records.set('x', {
      ...(account.records.get('x') as TuneRecord),
      hasAudio: false,
    });
    await begin();
    expect((await store.get('x'))?.audioUploaded).toBe(false);
    account.records.set('x', {
      ...(account.records.get('x') as TuneRecord),
      hasAudio: true,
    });
    account.tell();
    await settle();
    expect((await store.get('x'))?.audioUploaded).toBe(true);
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
      place: 40,
      hasAudio: true,
    };
    account.records.set(id, r);
    account.audio.set(id, new Blob(['there'], { type: 'audio/mp4' }));
    return r;
  }
});
