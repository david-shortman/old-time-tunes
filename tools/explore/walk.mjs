/**
 * Walk through a tune as a learner, one tap at a time, and print every card.
 *
 *   node tools/explore/walk.mjs old-joe-clark.slow AEAE "A modal" [folder for screenshots]
 */
import { join } from 'node:path';
import { PHONE, TAKES, bringIn, open, serve, workOut } from './app.mjs';

const [take, tuning = 'GDAE', key = 'D', shots] = process.argv.slice(2);
const site = await serve();
const browser = await open();
const context = await browser.newContext(PHONE);
await context.addInitScript(() => {
  window.__awake = 0;
  if (!navigator.wakeLock) return;
  const ask = navigator.wakeLock.request.bind(navigator.wakeLock);
  navigator.wakeLock.request = (...a) => (window.__awake++, ask(...a));
});
const page = await context.newPage();
page.on('pageerror', (e) => console.log('ERROR ON PAGE', e.message));
const shot = (name) =>
  shots && page.screenshot({ path: join(shots, `${name}.png`) });

const id = await bringIn(page, site.url, join(TAKES, `${take}.wav`));
await page.getByRole('textbox').fill('Test tune');
await page.keyboard.press('Enter');
await page
  .getByRole('button', { name: new RegExp(`^${key}`) })
  .first()
  .click();
await page
  .getByRole('button', { name: new RegExp(`^${tuning}`) })
  .first()
  .click();
await page.getByText('Where’d you learn it?').waitFor(); // the tuning is saved by now
await workOut(page, site.url, id);
await shot('opens');

const player = page.getByRole('region', { name: 'One note at a time' });
const next = player.getByRole('button', { name: 'Next', exact: true });
const bar = await page.locator('.tab-bar').boundingBox();
const button = await next.boundingBox();
console.log(
  'Next is in reach when it opens:',
  button.y + button.height <= bar.y ? 'yes' : 'no, the bottom bar covers it'
);

const cards = new Map();
let taps = 0;
for (; taps < 400; taps++) {
  if (await next.isVisible()) {
    const said = (
      await player
        .getByRole('button', { name: /Tap for the next/ })
        .getAttribute('aria-label')
    ).split('. Note')[0];
    cards.set(said, (cards.get(said) ?? 0) + 1);
    await next.click();
  } else if (
    await player.getByRole('button', { name: 'Next phrase' }).isVisible()
  )
    await player.getByRole('button', { name: 'Next phrase' }).click();
  else break;
}
console.log(`${taps} taps to the end`);
for (const [card, times] of cards) console.log(`  ${times} x ${card}`);
await shot('ends');

const phrase = () => player.getByText(/^Phrase \d+ of \d+$/).innerText();
const was = await phrase();
await page.reload();
await player.waitFor();
console.log(`Leave and come back: was on ${was}, now on ${await phrase()}`);
console.log(
  'Asked the phone to keep its screen on:',
  (await page.evaluate(() => window.__awake)) ? 'yes' : 'no'
);
await context.setOffline(true);
site.close();
console.log(
  'Opens with no signal:',
  await page.reload({ timeout: 8000 }).then(
    (r) => (r?.ok() ? 'yes' : 'no'),
    () => 'no'
  )
);
await browser.close();
process.exit(0);
