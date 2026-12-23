import type { OTTNote } from '@ot-tunes/notes';

export const INSTRUMENTS = [
  'fiddle',
  'banjo',
  'mandolin',
  'guitar',
  'voice',
  'other',
] as const;
export type Instrument = (typeof INSTRUMENTS)[number];

/** Common fiddle tunings, lowest string first. */
export const FIDDLE_TUNINGS = [
  'GDAE (standard)',
  'AEAE (cross A)',
  'ADAE',
  'GDAD (sawmill)',
  'AEAC# (calico)',
  'DDAD (dead man)',
] as const;

/** The grid the editor was using when the tune was saved, so bar lines don't move between sessions. */
export type SavedGrid = { bpm: number; offset: number; key: string };

/** Everything the library knows about one recorded variant of a tune. */
export type TuneRecord = {
  id: string;
  /** empty until someone names it; see `status` */
  title: string;
  /** a fresh recording waits as 'toName'. Missing means named, as every record was before this field. */
  status?: 'toName' | 'named';
  /** when it was played, for recordings made in the app */
  recordedAt?: string;
  /** other names the tune goes by */
  aka: string[];
  instrument: Instrument;
  /** e.g. "D major" */
  key: string;
  tuning?: string;
  performer?: string;
  /** where it came from: "me, kitchen, Oct 2026" or "Henry Reed, Library of Congress 1967" */
  source?: string;
  tags: string[];
  /** free text: what to watch for, which part is hard, etc. */
  notes?: string;
  durationSeconds: number;
  noteCount: number;
  audio: { fileName: string; mimeType: string; bytes: number };
  transcription: OTTNote[];
  /** the untouched transcription when `transcription` is a rhythm-fitted or edited version of it */
  playedTranscription?: OTTNote[];
  grid?: SavedGrid;
  createdAt: string;
  updatedAt: string;
  /** the account it belongs to; missing until someone signs in on this device */
  ownerUid?: string;
  /** missing means private */
  visibility?: 'private' | 'public';
  /** has changes the account doesn't have yet. Local bookkeeping, never uploaded. */
  dirty?: boolean;
  /** the account has the audio. Local bookkeeping, never uploaded. */
  audioUploaded?: boolean;
};

/** What a list view needs; the transcription itself is loaded on demand. */
export type TuneSummary = Omit<
  TuneRecord,
  'transcription' | 'playedTranscription'
>;

export type NewTune = Omit<
  TuneRecord,
  | 'id'
  | 'createdAt'
  | 'updatedAt'
  | 'noteCount'
  | 'audio'
  | 'ownerUid'
  | 'dirty'
  | 'audioUploaded'
> & { audio: Blob; fileName: string };

/** Audio saved piece by piece while recording, so a crash or a dead battery costs seconds, not the take. */
export type RecordingDraft = {
  id: string;
  startedAt: string;
  mimeType: string;
  tuning?: string;
};
