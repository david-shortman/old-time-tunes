'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { MAX_AUDIO_BYTES } from '@ot-tunes/library';
import { getRepository } from '../lib/repository';
import styles from './page.module.css';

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

/** Bring in recordings made somewhere else. They're kept straight away, then named like any other. */
export default function AddFiles() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);

  const add = async (files: File[]) => {
    setBusy(true);
    const wrong: string[] = [];
    let last: string | null = null;
    for (const file of files) {
      try {
        if (file.size > MAX_AUDIO_BYTES) {
          wrong.push(`${file.name} is over 25 MB, which is too big.`);
          continue;
        }
        const seconds = await lengthOf(file);
        const made = await getRepository().create({
          title: '',
          status: 'toName',
          recordedAt: new Date(file.lastModified || Date.now()).toISOString(),
          aka: [],
          instrument: 'fiddle',
          key: '',
          tags: [],
          durationSeconds: seconds,
          transcription: [],
          audio: file,
          fileName: file.name,
        });
        last = made.id;
      } catch {
        wrong.push(`${file.name} isn’t a sound file we can play.`);
      }
    }
    setProblems(wrong);
    setBusy(false);
    if (last && !wrong.length)
      router.push(files.length === 1 ? `/name?id=${last}` : '/name');
  };

  return (
    <main className={styles.page}>
      <h1>Bring in a recording</h1>
      <label className={styles.pick}>
        <input
          type="file"
          accept="audio/*,.m4a,.mp3,.wav"
          multiple
          disabled={busy}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = ''; // so the same file can be picked again
            if (files.length) void add(files);
          }}
        />
        <span>{busy ? 'Bringing it in' : 'Choose a file'}</span>
      </label>
      {problems.length > 0 && (
        <ul role="alert" className={styles.problems}>
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <section>
        <h2>From Voice Memos on an iPhone</h2>
        <ol>
          <li>Open the recording and tap the three dots.</li>
          <li>
            Tap <strong>Save to Files</strong>.
          </li>
          <li>Come back here and choose it.</li>
        </ol>
      </section>
      <p className={styles.quiet}>
        Bring in your own playing, or something you have permission to keep
        here.
      </p>
    </main>
  );
}
