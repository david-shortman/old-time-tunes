import type {
  RemoteLibrary,
  RemoteRecord,
  SyncStore,
  TuneRepository,
} from './repository';

export type SyncStatus = {
  state: 'working' | 'done' | 'waiting';
  /** recordings with something the account doesn't have yet */
  pending: number;
  error?: string;
};

const RETRY_MS = 30_000;

/**
 * Keeps this device and the account the same. The device always saves first, so recording never waits
 * for a signal; this catches the account up. When both sides changed, the newer edit wins.
 */
export class SyncEngine {
  private stopWatching: (() => void) | null = null;
  private stopListening: (() => void) | null = null;
  private latest: RemoteRecord[] | null = null;
  private running: Promise<void> | null = null;
  private again = false;
  private stopped = false;
  private retry: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private store: SyncStore & Pick<TuneRepository, 'subscribe'>,
    private remote: RemoteLibrary,
    private uid: string,
    private onStatus: (s: SyncStatus) => void = () => undefined
  ) {}

  start() {
    this.stopWatching = this.remote.watch(
      this.uid,
      (records) => {
        this.latest = records;
        void this.kick();
      },
      (e) => void this.report(e)
    );
    this.stopListening = this.store.subscribe(() => {
      if (!this.running) void this.kick();
      else this.again = true;
    });
    void this.kick();
  }

  stop() {
    this.stopped = true;
    this.stopWatching?.();
    this.stopListening?.();
    if (this.retry) clearTimeout(this.retry);
  }

  /** Catch up now. Runs one at a time; a change during a run causes one more. */
  kick(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run() {
    if (this.retry) clearTimeout(this.retry);
    try {
      do {
        this.again = false;
        await this.pull();
        await this.push();
      } while (this.again && !this.stopped && (await this.hasWork()));
      await this.report();
    } catch (e) {
      await this.report(e as Error);
      if (!this.stopped)
        this.retry = setTimeout(() => void this.kick(), RETRY_MS);
    }
  }

  private async pending() {
    return (await this.store.all()).filter(
      (r) => r.ownerUid === this.uid && r.dirty
    );
  }

  private async hasWork() {
    return (
      this.latest !== null ||
      (await this.pending()).length > 0 ||
      (await this.store.deletions()).some((d) => d.ownerUid === this.uid)
    );
  }

  private async report(e?: Error) {
    if (this.stopped) return;
    const pending = (await this.pending()).length;
    this.onStatus({
      state: e ? 'waiting' : 'done',
      pending,
      ...(e ? { error: e.message } : {}),
    });
  }

  private async pull() {
    const list = this.latest;
    if (!list || this.stopped) return;
    const local = new Map((await this.store.all()).map((r) => [r.id, r]));
    const deleting = new Set((await this.store.deletions()).map((d) => d.id));

    for (const r of list) {
      if (this.stopped) return;
      if (deleting.has(r.id)) continue;
      const mine = local.get(r.id);
      if (mine && mine.updatedAt >= r.updatedAt) continue;
      const notes = await this.remote.fetchNotes(r.id);
      await this.store.putFromAccount({ ...r, ...notes });
    }

    // Synced here but not in the account: deleted on another device. Ask once more before letting go,
    // since the list may be older than something we just sent.
    const there = new Set(list.map((r) => r.id));
    for (const r of local.values()) {
      if (this.stopped) return;
      if (r.ownerUid !== this.uid || there.has(r.id)) continue;
      if (r.dirty && !r.audioUploaded) continue; // brand new, about to be sent
      if (await this.remote.exists(r.id)) continue;
      // edited here after being deleted there: the edit wins, so its audio has to go up again
      if (r.dirty) await this.store.markAudioUploaded(r.id, false);
      else await this.store.forget([r.id]);
    }
    if (this.latest === list) this.latest = null;
  }

  private async push() {
    for (const d of await this.store.deletions()) {
      if (this.stopped) return;
      if (d.ownerUid !== this.uid) continue;
      await this.remote.remove(this.uid, d.id);
      await this.store.clearDeletion(d.id);
    }
    const dirty = await this.pending();
    if (dirty.length)
      this.onStatus({ state: 'working', pending: dirty.length });
    for (const r of dirty) {
      if (this.stopped) return;
      if (!r.audioUploaded) {
        // audio first, so the account never lists a recording it can't play
        const audio = await this.store.localAudio(r.id);
        if (!audio) continue;
        await this.remote.uploadAudio(this.uid, r.id, audio);
        await this.store.markAudioUploaded(r.id, true);
      }
      await this.remote.save(r);
      await this.store.markSynced(r.id, r.updatedAt);
    }
  }
}
