import type { NewTune, RecordingDraft, TuneRecord, TuneSummary } from './types';

/** Storage for the tune library. Implemented on IndexedDB today; a cloud store later. */
export interface TuneRepository {
  /** false when this environment has no storage (old browser, private mode, test runner) */
  readonly available: boolean;
  list(): Promise<TuneSummary[]>;
  get(id: string): Promise<TuneRecord | undefined>;
  getAudio(id: string): Promise<Blob | undefined>;
  create(tune: NewTune): Promise<TuneRecord>;
  update(
    id: string,
    patch: Partial<Omit<TuneRecord, 'id' | 'createdAt' | 'audio'>>
  ): Promise<TuneRecord>;
  remove(id: string): Promise<void>;
}

/** Holds a take while it is being recorded. Always local, wherever the library itself lives. */
export interface DraftStore {
  begin(draft: RecordingDraft): Promise<void>;
  append(id: string, seq: number, chunk: Blob): Promise<void>;
  /** the take so far and how many pieces it has; undefined when nothing was captured */
  assemble(id: string): Promise<{ audio: Blob; pieces: number } | undefined>;
  discard(id: string): Promise<void>;
  /** takes that never finished */
  list(): Promise<RecordingDraft[]>;
}
