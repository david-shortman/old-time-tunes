import { MAX_AUDIO_BYTES, type TuneRecord } from '@ot-tunes/library';
import type { Take } from '../record/use-recorder';
import { getRepository } from './repository';

/** Everything a recording starts with, before anyone has said what it is. */
const UNNAMED = {
  title: '',
  status: 'toName' as const,
  aka: [],
  instrument: 'fiddle' as const,
  key: '',
  tags: [],
  transcription: [],
};

/** Keep a take the moment it stops. */
export const keepTake = (
  take: Pick<Take, 'audio' | 'seconds' | 'startedAt'>,
  tuning?: string
): Promise<TuneRecord> => {
  const ext = take.audio.type.includes('mp4') ? 'm4a' : 'webm';
  return getRepository().create({
    ...UNNAMED,
    recordedAt: take.startedAt,
    tuning,
    durationSeconds: take.seconds,
    audio: take.audio,
    fileName: `${take.startedAt.slice(0, 19).replace(/:/g, '-')}.${ext}`,
  });
};

/** How long it plays, asked of the browser itself. */
const lengthOf = (file: Blob) =>
  new Promise<number>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const done = (f: () => void) => {
      URL.revokeObjectURL(url);
      f();
    };
    audio.preload = 'metadata';
    audio.onloadedmetadata = () =>
      done(() => resolve(Number.isFinite(audio.duration) ? audio.duration : 0));
    audio.onerror = () => done(() => reject(new Error('not a sound file')));
    audio.src = url;
  });

/** Keep a recording made somewhere else. Throws, in words to show, when it can't. */
export async function keepFile(file: File): Promise<TuneRecord> {
  if (file.size > MAX_AUDIO_BYTES)
    throw new Error(`${file.name} is over 25 MB, which is too big.`);
  try {
    const seconds = await lengthOf(file);
    return await getRepository().create({
      ...UNNAMED,
      recordedAt: new Date(file.lastModified || Date.now()).toISOString(),
      durationSeconds: seconds,
      audio: file,
      fileName: file.name,
    });
  } catch {
    throw new Error(`${file.name} isn’t a sound file we can play.`);
  }
}
