/**
 * Chord test: made-up tunes in known keys, turned into sound, brought in through the real page, and read back off it
 * the way a guitarist would: go to a moment in the recording and see which chord the chart shows.
 *
 *   npx nx run ott-app:export && node tools/explore/chords.mjs [part of a take's name]
 *
 * Needs Node 22.18 or newer. The sound is a simple synthesizer, so a real fiddle will be harder than this.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { madeUpTune } from '../../libs/react/playback/src/lib/made-up-tunes.ts';
import { HERE, PHONE, open, serve } from './app.mjs';
import { NAMES, plain, sound } from './synth.mjs';

const OUT = join(HERE, 'out', 'chords');

const WAYS = {
  alone: {},
  jam: { barSeconds: 1.2, pickup: true },
  drones: { drone: true, pickup: true },
  guitar: { guitar: true },
  crooked: { crooked: true },
  waltz: { beatsPerBar: 3 },
  // an old tape running a quarter tone sharp
  offpitch: { cents: 45 },
};
const KEYS = [
  { tonic: 2, mode: 'major' },
  { tonic: 7, mode: 'major' },
  { tonic: 9, mode: 'mixolydian' },
  { tonic: 9, mode: 'dorian' },
  { tonic: 4, mode: 'minor' },
];

const only = process.argv[2] ?? '';
await mkdir(OUT, { recursive: true });
const takes = Object.entries(WAYS)
  .flatMap(([way, { cents, ...options }], w) =>
    KEYS.map((key, k) => ({
      way,
      key,
      name: `${way}-${NAMES[key.tonic]}-${key.mode}`,
      cents,
      tune: madeUpTune({
        seed: 70_000 + w * 100 + k,
        timesThrough: 1,
        ...key,
        ...options,
      }),
    }))
  )
  .filter((t) => t.name.includes(only));

const site = await serve();
const browser = await open(
  'chromium',
  process.env.CHROME
    ? { channel: undefined, executablePath: process.env.CHROME }
    : {}
);
const results = [];
const queue = [...takes];
await Promise.all(
  Array.from({ length: 3 }, async () => {
    const page = await (await browser.newContext(PHONE)).newPage();
    for (let take; (take = queue.shift()); ) {
      const file = join(OUT, `${take.name}.wav`);
      try {
        await writeFile(file, sound(take.tune, take.cents));
        await page.goto(`${site.url}/chords`);
        await page.setInputFiles('input[type=file]', file);
        await page.waitForURL(/chords\?id=/);
        const chart = page.getByRole('region', { name: 'Chords' });
        const ask = page.getByRole('button', {
          name: 'Find the key and chords',
        });
        await chart.or(ask).first().waitFor();
        // it asks the first time on a device, and just starts after that
        if (await ask.isVisible())
          await ask.click({ timeout: 2000 }).catch(() => undefined);
        await chart.waitFor({ timeout: 90_000 });
        const card = await page.locator('main > section').first().innerText();
        const shown = await page.evaluate(
          async (times) => {
            const audio = document.querySelector('audio');
            const found = [];
            for (const t of times) {
              await new Promise((r) => {
                audio.onseeked = r;
                audio.currentTime = t;
              });
              await new Promise((r) =>
                requestAnimationFrame(() => setTimeout(r))
              );
              found.push(
                audio.parentElement.querySelector('strong').textContent
              );
            }
            return found;
          },
          take.tune.chords.map((c) => (c.start + c.end) / 2)
        );
        const right = take.tune.chords.filter(
          (c, i) =>
            plain(shown[i]) ===
            `${NAMES[parseInt(c.chord, 10)]}${c.chord.endsWith('m') ? 'm' : ''}`
        ).length;
        const home = take.tune.chords.filter(
          (c) => parseInt(c.chord, 10) === take.key.tonic
        ).length;
        const parts = (
          await chart.getByRole('heading', { level: 2 }).allInnerTexts()
        ).map((s) => s.split('\n')[0]);
        const heard = card.split('\n').filter(Boolean)[1];
        results.push({
          ...take,
          heard,
          keyRight:
            plain(heard) === `${NAMES[take.key.tonic]} ${take.key.mode}`,
          tonicRight: plain(heard).split(' ')[0] === NAMES[take.key.tonic],
          partsRight: parts.join() === 'A part,B part',
          chords: right / take.tune.chords.length,
          home: home / take.tune.chords.length,
          note: `${card.split('\n').filter(Boolean)[2]} [${parts.join(', ')}]`,
        });
      } catch (e) {
        results.push({ ...take, failed: e.message.split('\n')[0] });
      }
    }
  })
);
await browser.close();
site.close();

const percent = (xs) =>
  `${Math.round((100 * xs.reduce((a, b) => a + b, 0)) / xs.length)}%`;
console.log(
  'way       key     home note  parts   chords  (always playing the home chord)'
);
for (const way of Object.keys(WAYS)) {
  const rs = results.filter((r) => r.way === way && !r.failed);
  if (!rs.length) continue;
  const count = (k) =>
    `${rs.filter((r) => r[k]).length} of ${rs.length}`.padEnd(8);
  console.log(
    `${way.padEnd(9)} ${count('keyRight')}${count('tonicRight')}   ${count(
      'partsRight'
    )}${percent(rs.map((r) => r.chords)).padEnd(8)}(${percent(
      rs.map((r) => r.home)
    )})`
  );
}
for (const r of results.filter((x) => !x.keyRight || !x.partsRight))
  console.log(
    r.name,
    r.failed ? `FAILED ${r.failed}` : `heard ${r.heard}. ${r.note}`
  );
