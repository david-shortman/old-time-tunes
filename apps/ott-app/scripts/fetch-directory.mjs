/** Before `next build`: save what's public in the directory, so every entry gets a finished page. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const here = new URL('../', import.meta.url).pathname;
const env = { ...process.env };
if (existsSync(`${here}.env.local`))
  for (const line of readFileSync(`${here}.env.local`, 'utf8').split('\n')) {
    const [, key, value] = /^(\w+)=(.*)$/.exec(line) ?? [];
    if (key && !(key in env)) env[key] = value.replace(/^["']|["']$/g, '');
  }
const project = env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const host =
  env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS === '1'
    ? 'http://127.0.0.1:8380'
    : 'https://firestore.googleapis.com';

let index = { entries: [], publishedAt: '' };
const pages = [];
if (project) {
  let token = '';
  do {
    const res = await fetch(
      `${host}/v1/projects/${project}/databases/(default)/documents/published?pageSize=300&key=${
        env.NEXT_PUBLIC_FIREBASE_API_KEY
      }${token && `&pageToken=${token}`}`
    );
    // better no new site than one that has lost its pages
    if (!res.ok)
      throw new Error(
        `Couldn't read the directory: ${res.status} ${await res.text()}`
      );
    const { documents = [], nextPageToken } = await res.json();
    for (const d of documents) {
      const data = JSON.parse(d.fields.json.stringValue);
      if (d.name.endsWith('/_index')) index = data;
      else pages.push(data);
    }
    token = nextPageToken ?? '';
  } while (token);
}
writeFileSync(`${here}.directory.json`, JSON.stringify({ index, pages }));
console.log(
  project
    ? `directory: ${pages.length} pages`
    : 'directory: no project set, so none'
);
