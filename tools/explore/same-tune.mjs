/**
 * Same tune test: names two made-up tunes, brings in another take of one of them (slower, with a guitar and wrong notes)
 * and a tune nobody has heard, and reads what the chords page says each sounds like.
 *
 *   npx nx run ott-app:export && node tools/explore/same-tune.mjs [recordings to use instead: first take, another tune, second take]
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { madeUpTune } from '../../libs/react/playback/src/lib/made-up-tunes.ts';
import { HERE, PHONE, nameIt, open, serve } from './app.mjs';
import { sound } from './synth.mjs';

const OUT = join(HERE, 'out', 'same-tune');
await mkdir(OUT, { recursive: true });
const take = async (name, seed, more = {}) => {
  const file = join(OUT, `${name}.wav`);
  const tune = madeUpTune({
    seed,
    tonic: 2,
    mode: 'major',
    barSeconds: 1.2,
    timesThrough: 2,
    ...more,
  });
  await writeFile(file, sound(tune));
  return file;
};
const own = process.argv.slice(2);
const takes = own.length
  ? own
  : [
      await take('first', 3),
      await take('other', 4),
      await take('again', 3, {
        barSeconds: 1.4,
        guitar: true,
        mistakes: 0.1,
      }),
      await take('new', 9),
    ];

const site = await serve();
const browser = await open(
  'chromium',
  process.env.CHROME
    ? { channel: undefined, executablePath: process.env.CHROME }
    : {}
);
const page = await (await browser.newContext(PHONE)).newPage();
const NAMES = ['Sandy Boys', 'Cold Frosty Morning'];
for (const [i, file] of takes.entries()) {
  await page.goto(`${site.url}/chords`);
  await page.setInputFiles('input[type=file]', file);
  await page.waitForURL(/chords\?id=/);
  const chart = page.getByRole('region', { name: 'Chords' });
  const ask = page.getByRole('button', { name: 'Find the key and chords' });
  await chart.or(ask).first().waitFor();
  if (await ask.isVisible())
    await ask.click({ timeout: 2000 }).catch(() => undefined);
  await chart.waitFor({ timeout: 180_000 });
  const like = page.getByRole('heading', { name: /^Sounds like/ });
  await like.waitFor({ timeout: 15_000 }).catch(() => undefined);
  const said = (await like.count()) ? await like.innerText() : 'nothing';
  console.log(`${file.split('/').slice(-2).join('/')}: ${said}`);
  if (i === 2) await page.screenshot({ path: join(OUT, 'again.png') });
  if (NAMES[i]) {
    await page.goto(page.url().replace('/chords', '/name'));
    await nameIt(page, NAMES[i], 'D', 'GDAE');
  }
}
await browser.close();
site.close();
