import { LimitError, MAX_AUDIO_BYTES } from './types';
import type {
  RemoteLibrary,
  RemoteRecord,
  SyncStore,
  TuneRepository,
} from './repository';
import type { TuneRecord } from './types';

export type SyncStatus = {
  state: 'working' | 'done' | 'waiting';
  /** recordings with something the account doesn't have yet */
  pending: number;
  error?: string;
  /** the account can't take some of them, however often we try */
  limit?: 'full' | 'too-big';
};

const RETRY_MS = 30_000;
/** Our own changes come back to us as news. Settling takes two or three passes; more means a loop. */
const MAX_PASSES = 6;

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
  private limit: SyncStatus['limit'];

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
      let passes = 0;
      do {
        if (++passes > MAX_PASSES) throw new Error('sync did not settle');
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
      ...(pending && this.limit ? { limit: this.limit } : {}),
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
      if (mine && mine.updatedAt >= r.updatedAt) {
        // the notes came first; now the device that made it has sent the sound too
        if (r.hasAudio && !mine.audioUploaded && !mine.dirty)
          await this.store.note(r.id, { audioUploaded: true, place: r.place });
        continue;
      }
      const notes = await this.remote.fetchNotes(r.id);
      await this.store.putFromAccount({ ...r, ...notes });
    }

    // Synced here but not in the account: deleted on another device. Ask once more before letting go,
    // since the list may be older than something we just sent.
    const there = new Set(list.map((r) => r.id));
    for (const r of local.values()) {
      if (this.stopped) return;
      if (r.ownerUid !== this.uid || there.has(r.id)) continue;
      if (r.dirty && r.place === undefined) continue; // brand new, about to be sent
      if (await this.remote.exists(r.id)) continue;
      // edited here after being deleted there: the edit wins, so it goes up again as new
      if (r.dirty)
        await this.store.note(r.id, { place: undefined, audioUploaded: false });
      else await this.store.forget([r.id]);
    }
    if (this.latest === list) this.latest = null;
  }

  private async push() {
    for (const d of await this.store.deletions()) {
      if (this.stopped) return;
      if (d.ownerUid !== this.uid) continue;
      await this.remote.remove(d);
      await this.store.clearDeletion(d.id);
    }
    const dirty = await this.pending();
    if (dirty.length)
      this.onStatus({ state: 'working', pending: dirty.length });
    this.limit = undefined;
    for (const r of dirty) {
      if (this.stopped) return;
      try {
        await this.send(r);
      } catch (e) {
        // one that doesn't fit mustn't hold up the rest
        if (!(e instanceof LimitError)) throw e;
        this.limit = e.kind;
      }
    }
  }

  /** The recording first, which claims its place in the account; then its sound. */
  private async send(r: TuneRecord) {
    const visibility = r.visibility ?? 'private';
    // checked before anything is sent: a recording without its sound is no use to anyone
    if (!r.audioUploaded) {
      const size = (await this.store.localAudio(r.id))?.size ?? 0;
      if (size > MAX_AUDIO_BYTES) throw new LimitError('too-big');
    }
    // close the sound before anything else, so "only me" takes hold at once
    if (r.audioUploaded && visibility !== (r.audioVisibility ?? 'private')) {
      await this.remote.setAudioVisibility(r, visibility);
      await this.store.note(r.id, { audioVisibility: visibility });
    }
    const { place, isNew } = await this.remote.save({
      ...r,
      hasAudio: r.audioUploaded,
    });
    // new to the account means its sound isn't there, even if it was before being deleted elsewhere
    const needsSound = isNew || !r.audioUploaded;
    if (place !== r.place || needsSound)
      await this.store.note(r.id, { place, audioUploaded: !needsSound });
    if (needsSound) {
      const audio = await this.store.localAudio(r.id);
      if (audio) {
        await this.remote.uploadAudio({ ...r, place }, audio);
        await this.store.note(r.id, {
          audioUploaded: true,
          audioVisibility: visibility,
        });
      }
    }
    await this.store.markSynced(r.id, r.updatedAt);
  }
}
