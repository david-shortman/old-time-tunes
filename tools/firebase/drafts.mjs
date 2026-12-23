// Put researched drafts on the editor's desk:  npm run drafts -- file.json --account you@example.com
// Only ever adds: anything already on the desk is left as it is. Nothing here is public until someone publishes it.
// With FIRESTORE_EMULATOR_HOST set, it fills the emulator instead.
import { readFileSync } from 'node:fs';
import { PROJECT, accessToken, readArgs, signIn } from './cli.mjs';

const { args, account } = readArgs();
const { entries } = JSON.parse(readFileSync(args[0], 'utf8'));
const local = process.env.FIRESTORE_EMULATOR_HOST;
const project = local ? 'demo-ott' : PROJECT;
if (!local) await signIn(account);
const token = local ? 'owner' : await accessToken();
const base = `${
  local ? `http://${local}` : 'https://firestore.googleapis.com'
}/v1/projects/${project}/databases/(default)/documents/directory`;

const now = new Date().toISOString();
const start = {
  tune: {
    aka: [],
    story: [],
    origin: 'unknown',
    versions: [],
    people: [],
    places: [],
    recordings: [],
    elsewhere: [],
  },
  person: { aka: [], story: [], places: [] },
  place: { aka: [], story: [] },
  source: {},
};
const slugs = new Set(entries.map((e) => `${e.kind}-${e.slug}`));
for (const e of entries) {
  if (!start[e.kind] || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(e.slug) || !e.name)
    throw new Error(`Can't use this one: ${JSON.stringify(e).slice(0, 200)}`);
  for (const s of (e.story ?? []).flatMap((l) => l.sources))
    if (!slugs.has(`source-${s}`))
      throw new Error(`${e.slug} cites ${s}, which isn't in the file`);
}

let added = 0;
for (const e of entries) {
  const entry = { ...start[e.kind], ...e, updatedAt: now };
  // the desk keeps sources on sentences, not on keys
  if (entry.versions)
    entry.versions = entry.versions.map(({ sources, ...v }) => v);
  const id = `${e.kind}-${e.slug}`;
  const res = await fetch(`${base}?documentId=${id}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      fields: {
        kind: { stringValue: e.kind },
        slug: { stringValue: e.slug },
        json: { stringValue: JSON.stringify(entry) },
        at: { stringValue: now },
      },
    }),
  });
  if (res.ok) added++;
  else if (res.status !== 409)
    throw new Error(`${id}: ${res.status} ${await res.text()}`);
}
console.log(`${added} added, ${entries.length - added} already there.`);
process.exit(0);
