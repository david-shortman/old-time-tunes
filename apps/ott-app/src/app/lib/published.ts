import {
  entryId,
  type PageKind,
  type PublicIndex,
  type Published,
} from '@ot-tunes/library';

/** The public directory, read with plain requests: these pages have to be light, and need no account. */
const PROJECT = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const HOST =
  process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS === '1'
    ? 'http://127.0.0.1:8380'
    : 'https://firestore.googleapis.com';

async function read<T>(id: string): Promise<T | null> {
  if (!PROJECT) return null;
  const res = await fetch(
    `${HOST}/v1/projects/${PROJECT}/databases/(default)/documents/published/${id}?key=${process.env.NEXT_PUBLIC_FIREBASE_API_KEY}`
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`The directory answered ${res.status}`);
  const doc = (await res.json()) as {
    fields: { json: { stringValue: string } };
  };
  return JSON.parse(doc.fields.json.stringValue) as T;
}

export const readPublished = (kind: PageKind, slug: string) =>
  read<Published>(entryId({ kind, slug }));
export const readIndex = () => read<PublicIndex>('_index');
