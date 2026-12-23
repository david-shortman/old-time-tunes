'use client';
import { useEffect, useState } from 'react';
import { getRepository } from './repository';

/** Plays one recording, fetching it from the account the first time if this device doesn't have it. */
export function Player({ id, className }: { id: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let made: string | null = null;
    let gone = false;
    setUrl(null);
    setProblem(null);
    getRepository()
      .getAudio(id)
      .then((audio) => {
        if (gone) return;
        if (!audio) return setProblem('The sound isn’t on this device yet.');
        made = URL.createObjectURL(audio);
        setUrl(made);
      })
      .catch(
        () => !gone && setProblem('Couldn’t get the sound. Check your signal.')
      );
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);
  if (problem) return <p role="status">{problem}</p>;
  // eslint-disable-next-line jsx-a11y/media-has-caption
  return <audio controls src={url ?? undefined} className={className} />;
}
