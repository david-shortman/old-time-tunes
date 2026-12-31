'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  inCommon,
  plainlySame,
  soundOf,
  type Listened,
} from '@old-time-tunes/ott-react-playback';
import { getRepository, spokenTime } from '../lib/repository';
import { readHeard } from './saved';
import styles from './chords.module.css';

/** Fewer notes than this could be anything. */
const ENOUGH = 60;
/** The most recent ones, so a big library doesn't keep a phone busy. */
const MOST = 150;

type Match = { id: string; name: string; when: string; score: number };

const breathe = () => new Promise((next) => setTimeout(next, 0));

/** Compares this recording with the named ones on this device, and speaks up only when it's plain. */
export function SoundsLike({
  id,
  title,
  heard,
}: {
  id: string;
  title: string;
  heard: Listened;
}) {
  const [match, setMatch] = useState<Match | null>(null);

  useEffect(() => {
    let gone = false;
    setMatch(null);
    if (heard.melody.length < ENOUGH) return;
    const look = async () => {
      const repo = getRepository();
      const named = (await repo.list())
        .filter((t) => t.id !== id && t.title)
        .slice(0, MOST);
      if (!named.length) return;
      const ours = soundOf(heard.melody, heard.heard);
      const scores: Match[] = [];
      for (const { id: other } of named) {
        await breathe();
        if (gone) return;
        const tune = await repo.get(other);
        const checked = tune?.playedTranscription ?? tune?.transcription ?? [];
        const notes = checked.length ? checked : readHeard(other)?.melody ?? [];
        if (!tune || notes.length < ENOUGH) continue;
        scores.push({
          id: other,
          name: tune.title,
          // in the middle of a sentence
          when: spokenTime(tune.recordedAt ?? tune.createdAt).replace(
            /^(This|Tonight|Yesterday)/,
            (word) => word.toLowerCase()
          ),
          score: inCommon(ours, soundOf(notes)),
        });
      }
      if (!gone) setMatch(plainlySame(scores));
    };
    // a nicety: if it can't, the page is fine without it
    look().catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [id, heard]);

  if (!match || match.name === title) return null;
  return (
    <section className={styles.card} aria-live="polite">
      <h2>Sounds like {match.name}</h2>
      <p>
        It has a lot in common with your recording from {match.when}.{' '}
        <Link href={`/chords?id=${match.id}`}>See that one’s chords</Link>
        {!title && (
          <>
            {' '}
            or <Link href={`/name?id=${id}`}>name this one</Link>
          </>
        )}
        .
      </p>
    </section>
  );
}
