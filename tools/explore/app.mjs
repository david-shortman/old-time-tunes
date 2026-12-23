/** The built app in a real browser, for exploratory sessions. See docs/testing.md. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import playwright from 'playwright';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const TAKES = join(HERE, 'out');
const SITE = join(HERE, '../../apps/ott-app/out');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
};

/** Serve the export the way Hosting does. Needs `npx nx run ott-app:export` first. */
export async function serve() {
  const server = createServer(async (req, res) => {
    const path = normalize(new URL(req.url, 'http://x').pathname);
    const name =
      path === '/' ? '/index.html' : extname(path) ? path : `${path}.html`;
    try {
      const body = await readFile(join(SITE, name));
      res.writeHead(200, {
        'content-type': TYPES[extname(name)] ?? 'application/octet-stream',
        'cross-origin-opener-policy': 'same-origin',
        'cross-origin-embedder-policy': 'require-corp',
        'cross-origin-resource-policy': 'same-origin',
      });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => server.close(),
  };
}

export const open = (engine = 'chromium', options = {}) =>
  playwright[engine].launch({
    ...(engine === 'chromium' && {
      channel: 'chrome', // the installed one, with a fresh temporary profile
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--autoplay-policy=no-user-gesture-required',
      ],
    }),
    ...options,
  });

/** An iPhone at ordinary size, and the same phone zoomed to 125%. */
export const PHONE = {
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 2,
};
export const ZOOMED = { ...PHONE, viewport: { width: 322, height: 560 } };

/** Bring in a sound file as a visitor does. Gives back the recording's id. */
export async function bringIn(page, url, file) {
  await page.goto(`${url}/new`);
  await page.setInputFiles('input[type=file]', file);
  await page.waitForURL(/\/name\?id=/);
  return new URL(page.url()).searchParams.get('id');
}

/** Name it by tapping through the questions, the way the screen asks. key and tuning are how the button starts. */
export async function nameIt(page, title, key, tuning) {
  await page.getByRole('textbox').fill(title);
  await page.keyboard.press('Enter');
  await page
    .getByRole('button', { name: new RegExp(`^${key}`) })
    .first()
    .click();
  await page
    .getByRole('button', { name: new RegExp(`^${tuning}`) })
    .first()
    .click();
  await page.getByText('Where’d you learn it?').waitFor(); // everything so far is saved by now
}

/** Open a tune and have its notes worked out. */
export async function workOut(page, url, id) {
  await page.goto(`${url}/tune?id=${id}`);
  const player = page.getByRole('region', { name: 'One note at a time' });
  const ask = page.getByRole('button', { name: 'Work out the notes' });
  // it asks the first time on a device, and just starts after that
  await player.or(ask).first().waitFor({ timeout: 20_000 });
  if (await ask.isVisible())
    await ask.click({ timeout: 2_000 }).catch(() => undefined);
  await player.waitFor({ timeout: 40_000 });
}

/** What the app has saved for a recording. */
export const saved = (page, id) =>
  page.evaluate(async (wanted) => {
    const db = await new Promise((r) => {
      const q = indexedDB.open('ott-library');
      q.onsuccess = () => r(q.result);
    });
    try {
      for (const s of db.objectStoreNames) {
        const all = await new Promise((r) => {
          const q = db.transaction(s).objectStore(s).getAll();
          q.onsuccess = () => r(q.result);
        });
        const hit = all.find((x) => x?.id === wanted && x.transcription);
        if (hit) return { ...hit, audio: undefined };
      }
    } finally {
      db.close();
    }
  }, id);
