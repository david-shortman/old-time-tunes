'use client';
import { useEffect, useState } from 'react';
import type { TuneSummary } from '@ot-tunes/library';
import { getRepository } from './repository';

/** Every recording on this device that this person may see, kept up to date. null until read. */
export function useLibrary() {
  const [recordings, setRecordings] = useState<TuneSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const repo = getRepository();
    let gone = false;
    const read = () => {
      if (!repo.available) return setRecordings([]);
      repo
        .list()
        .then((l) => !gone && setRecordings(l))
        .catch((e: Error) => !gone && setError(e.message));
    };
    read();
    const stop = repo.subscribe(read);
    return () => {
      gone = true;
      stop();
    };
  }, []);
  return { recordings, error };
}

/** Recordings waiting for a name, newest first. */
export const waiting = (recordings: TuneSummary[]) =>
  recordings
    .filter((r) => r.status === 'toName')
    .sort((a, b) =>
      (b.recordedAt ?? b.createdAt).localeCompare(a.recordedAt ?? a.createdAt)
    );
