/**
 * After `next build`: write out/sw.js, which lets the app open without a signal.
 *
 * The screens and their code are kept on the phone when it first visits. Pages always come from the network
 * when there is one, so nobody is stuck on an old version. The 14 MB listener isn't in here: people ask for that.
 */
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const out = new URL('../out/', import.meta.url).pathname;
const files = (await readdir(out, { recursive: true, withFileTypes: true }))
  .filter((f) => f.isFile())
  .map((f) => relative(out, join(f.parentPath, f.name)));

/** the app's own screens; pages about tunes and people are kept as they're visited */
const SCREENS = ['index', 'mine', 'record', 'name', 'new', 'tune', 'chords'];
const keep = files.filter(
  (f) =>
    /^_next\/static\//.test(f) ||
    /^ort\/.*\.mjs$/.test(f) ||
    /^icons\/(icon|apple)/.test(f) ||
    f === 'manifest.webmanifest'
);
const screens = SCREENS.filter((s) => files.includes(`${s}.html`));
const hash = createHash('sha256');
for (const f of [...keep, ...screens.map((s) => `${s}.html`)].sort())
  hash.update(f).update(await readFile(join(out, f)));

const worker = `const KEEP = ${JSON.stringify([
  ...screens.map((s) => (s === 'index' ? '/' : `/${s}`)),
  ...keep.map((f) => `/${f}`),
])};
const APP = 'ott-app-${hash.digest('hex').slice(0, 12)}';
const VISITED = 'ott-visited';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP).then((c) => c.addAll(KEEP)));
});

// takes over only once every page from the last version is closed, so code and screens always match
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((n) => n.startsWith('ott-app-') && n !== APP).map((n) => caches.delete(n)))
    )
  );
});

/** Bars but no signal: don't leave someone looking at a blank page. */
const fetchSoon = (request) =>
  Promise.race([fetch(request), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]);

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // signing in needs the network anyway, and its page has its own rules
  if (url.pathname.startsWith('/account') || url.pathname.startsWith('/__')) return;

  if (e.request.mode === 'navigate') {
    e.respondWith(
      (async () => {
        const kept = () =>
          caches.open(APP).then((c) => c.match(url.pathname)).then((hit) => hit ?? caches.match(url.pathname, { cacheName: VISITED }));
        try {
          const fresh = await fetchSoon(e.request);
          if (fresh.ok && !KEEP.includes(url.pathname)) {
            const copy = fresh.clone();
            e.waitUntil(caches.open(VISITED).then((c) => c.put(url.pathname, copy)));
          }
          return fresh;
        } catch (problem) {
          const hit = await kept();
          if (hit) return hit;
          // slow and not kept: waiting is all there is
          return fetch(e.request);
        }
      })()
    );
    return;
  }
  if (KEEP.includes(url.pathname))
    e.respondWith(caches.open(APP).then((c) => c.match(url.pathname)).then((hit) => hit ?? fetch(e.request)));
});
`;
await writeFile(join(out, 'sw.js'), worker);
console.log(`offline: ${screens.length} screens and ${keep.length} files`);
