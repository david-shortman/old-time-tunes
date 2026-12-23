/**
 * The whole story against local copies of the servers: an editor writes up a tune, a player offers a recording,
 * the editor listens and adds it, and a stranger hears it. Nothing live is touched.
 *
 *   npx firebase emulators:start --project demo-ott --only auth,firestore,storage,hosting
 *   (then the export, built with the emulator settings in docs/testing.md)
 *   node tools/explore/rehearse.mjs [folder for screenshots]
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { PHONE, TAKES, bringIn, nameIt, open, workOut } from './app.mjs';

const SITE = 'http://127.0.0.1:5050';
const AUTH = 'http://127.0.0.1:9399';
const shots = process.argv[2];
const admin = {
  authorization: 'Bearer owner',
  'content-type': 'application/json',
};
for (const wipe of [
  `${AUTH}/emulator/v1/projects/demo-ott/accounts`,
  'http://127.0.0.1:8380/emulator/v1/projects/demo-ott/databases/(default)/documents',
])
  await fetch(wipe, { method: 'DELETE', headers: admin });

const browser = await open();
const failed = [];
const step = async (what, run) => {
  if (failed.length) return; // each step builds on the last
  const t = Date.now();
  try {
    await run();
    console.log(`ok    ${what} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
  } catch (e) {
    failed.push(what);
    console.log(
      `FAIL  ${what}\n      ${e.message
        .split('\n')
        .slice(0, 6)
        .join('\n      ')}`
    );
  }
};
const someone = async (name, options) => {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(12_000);
  page.on('pageerror', (e) =>
    console.log(`      ${name}: ERROR ON PAGE ${e.message}`)
  );
  return page;
};
const shot = (page, name, fullPage = true) =>
  shots && page.screenshot({ path: join(shots, `${name}.png`), fullPage });

const links = async (email) => {
  const { oobCodes = [] } = await (
    await fetch(`${AUTH}/emulator/v1/projects/demo-ott/oobCodes`)
  ).json();
  return oobCodes.filter((c) => c.email === email).map((c) => c.oobLink);
};
async function signIn(page, email, claims) {
  const old = await links(email); // from an earlier rehearsal
  await page.goto(`${SITE}/account`);
  await page.getByRole('textbox').fill(email);
  await page.keyboard.press('Enter');
  // the app remembers the address once it's sent; following the link sooner makes it ask again
  await page.waitForFunction(() => localStorage.getItem('ott-signin-email'));
  let link;
  for (let i = 0; i < 40 && !link; i++) {
    link = (await links(email)).find((l) => !old.includes(l));
    if (!link) await page.waitForTimeout(150);
  }
  await page.goto(link);
  await page.waitForURL(`${SITE}/mine`);
  if (!claims) return;
  const { users } = await (
    await fetch(
      `${AUTH}/identitytoolkit.googleapis.com/v1/projects/demo-ott/accounts:lookup`,
      {
        method: 'POST',
        headers: admin,
        body: JSON.stringify({ email: [email] }),
      }
    )
  ).json();
  await fetch(
    `${AUTH}/identitytoolkit.googleapis.com/v1/projects/demo-ott/accounts:update`,
    {
      method: 'POST',
      headers: admin,
      body: JSON.stringify({
        localId: users[0].localId,
        customAttributes: JSON.stringify(claims),
      }),
    }
  );
}

const katie = await someone('editor', {
  viewport: { width: 1280, height: 860 },
});
const player = await someone('player', PHONE);
const stranger = await someone('stranger', PHONE);
const saved = () =>
  katie
    .getByRole('status')
    .filter({ hasText: /^Saved$/ })
    .waitFor();
let id;

await step(
  'a stranger sees the front page before anything is in it',
  async () => {
    await stranger.goto(SITE);
    await stranger.getByText('We’re just getting started').waitFor();
    await shot(stranger, '1-front-empty');
  }
);
await step('the desk turns away someone who isn’t an editor', async () => {
  await signIn(player, 'player@example.com');
  await player.goto(`${SITE}/desk`);
  await player.getByText('isn’t set up as an editor').waitFor();
});
await step('the editor signs in and gets their desk', async () => {
  await signIn(katie, 'editor@example.com', { editor: true });
  await katie.goto(`${SITE}/desk`);
  await katie.getByRole('heading', { name: 'Your desk' }).waitFor();
});
await step(
  'writes up a tune, and can’t publish it without a source',
  async () => {
    await katie.getByRole('searchbox').fill('Soldier’s Joy');
    await katie.getByRole('button', { name: 'Add “Soldier’s Joy”' }).click();
    await katie.getByRole('button', { name: 'Add a sentence' }).click();
    await katie
      .getByLabel('Sentence 1')
      .fill('People have played this for a long time.');
    assert.ok(
      await katie
        .getByRole('button', { name: 'Publish', exact: true })
        .isDisabled()
    );
    await katie.getByLabel('Where did you learn this?').fill('A Book of Tunes');
    await katie.keyboard.press('Enter');
    await katie.getByRole('button', { name: 'Add a sentence' }).click();
    await katie
      .getByLabel('Sentence 2')
      .fill('My neighbor says it came from a ship.');
    await katie
      .getByLabel('Other names, with commas between')
      .fill('Soldiers Joy, Payday in the Army');
    await katie.getByRole('button', { name: 'Add a key' }).click();
    await katie.getByLabel('Tuning').selectOption('GDAE (standard)');
    await katie.getByLabel('People').fill('A Fiddler');
    await katie.keyboard.press('Enter');
    await katie.getByRole('button', { name: 'Add a link' }).click();
    await katie
      .getByLabel('Who, when and which archive')
      .fill('An old recording, at an archive');
    await katie.getByLabel('Web address').fill('https://example.org/joy');
    await saved();
    await shot(katie, '2-desk-writing');
  }
);
await step('previews it, then publishes it', async () => {
  await katie.getByRole('button', { name: 'Preview' }).click();
  await katie.getByRole('heading', { name: 'Where this comes from' }).waitFor();
  assert.equal(await katie.getByText('My neighbor says').count(), 0);
  await shot(katie, '3-desk-preview');
  await katie.getByRole('button', { name: 'Publish', exact: true }).click();
  await katie.getByText('Public', { exact: true }).first().waitFor();
});
await step(
  'a stranger finds it at once, without the unsourced sentence or the draft person',
  async () => {
    await stranger.goto(SITE);
    await stranger.getByRole('searchbox').fill('payday');
    await stranger.getByRole('link', { name: /Soldier’s Joy/ }).click();
    await stranger.getByText('People have played this').waitFor();
    assert.ok(stranger.url().endsWith('/tunes/soldiers-joy'));
    const text = await stranger.locator('main').innerText();
    assert.ok(
      !text.includes('My neighbor') && !text.includes('A Fiddler'),
      text
    );
    await stranger.reload();
    await stranger.getByText('People have played this').waitFor();
  }
);
await step(
  'a player records, works out the notes, and makes it public',
  async () => {
    id = await bringIn(player, SITE, join(TAKES, 'soldier-s-joy.slow.wav'));
    await nameIt(player, 'Soldiers Joy', 'D', 'GDAE');
    await workOut(player, SITE, id);
    await player.getByRole('button', { name: 'Anyone with the link' }).click();
    await player.getByRole('button', { name: 'Share the link' }).waitFor();
    assert.equal(
      await player.getByRole('button', { name: /Offer it/ }).count(),
      0
    ); // offers aren't open yet
  }
);
await step('the editor opens offers, and the player makes one', async () => {
  await katie.getByRole('button', { name: 'Back to the desk' }).click();
  await katie
    .getByLabel('Let anyone with an account offer a recording')
    .check();
  await player.getByRole('button', { name: /Offer it/ }).click();
  await player.getByLabel('I played it').check();
  await player.getByLabel(/Whose name/).fill('Pat Player');
  await player.getByLabel(/People may learn from it/).check();
  await shot(player, '4-offer');
  await player.getByRole('button', { name: 'Send it' }).click();
  await player.getByText('We’ll listen to this soon').waitFor();
});
await step(
  'the editor hears it, asks a question, and gets an answer',
  async () => {
    const card = katie.locator('article').filter({ hasText: 'Pat Player' });
    await card.getByRole('button', { name: 'Play' }).click();
    await card.locator('audio').waitFor();
    assert.match(
      await card
        .getByLabel('Which tune is it?')
        .locator('option:checked')
        .innerText(),
      /same name/
    );
    await shot(katie, '5-desk-waiting');
    await card
      .getByRole('button', { name: 'Ask something, or say no' })
      .click();
    await card
      .getByLabel(/What do you want to say/)
      .fill('Who did you learn it from?');
    await card.getByRole('button', { name: 'Ask them' }).click();
    await player.getByText('Who did you learn it from?').waitFor();
    await player.getByLabel('Your answer').fill('My aunt.');
    await player.getByRole('button', { name: 'Send it' }).click();
    await katie.getByText('My aunt.').waitFor();
  }
);
await step(
  'says yes and publishes, and the player hears about it',
  async () => {
    await katie.getByRole('button', { name: 'Yes, add it' }).click();
    await katie.getByText('Public, with changes').waitFor();
    await katie.getByRole('button', { name: 'Publish changes' }).click();
    await katie.getByText('Public', { exact: true }).first().waitFor();
    await player.getByText('This was accepted').waitFor();
  }
);
await step('the stranger, signed out, plays it and learns a note', async () => {
  await stranger.goto(`${SITE}/tunes/soldiers-joy`);
  await stranger
    .getByRole('heading', { name: 'Pat Player plays it' })
    .waitFor();
  await shot(stranger, '6-tune-page');
  await stranger.getByRole('button', { name: 'Play', exact: true }).click();
  await stranger.locator('audio').first().waitFor();
  await stranger.getByRole('button', { name: 'Learn it note by note' }).click();
  await stranger.getByRole('button', { name: 'Next', exact: true }).click();
  await stranger.getByRole('button', { name: /Note 2 of/ }).waitFor();
  await shot(stranger, '7-tune-learning');
});
await step(
  'the player changes their mind, and it can’t be heard any more',
  async () => {
    await player.getByRole('button', { name: 'Only me' }).click();
    await player.getByText('Private to you.').waitFor();
    await stranger.waitForTimeout(2500);
    await stranger.goto(`${SITE}/tunes/soldiers-joy`);
    await stranger.getByRole('button', { name: 'Play', exact: true }).click();
    await stranger.getByText('taken down by the person who made it').waitFor();
  }
);
await step('the editor takes the page down, and it’s gone', async () => {
  katie.on('dialog', (d) => d.accept());
  await katie.getByRole('button', { name: 'Take its page down' }).click();
  await katie.getByText('Only you can see this').waitFor();
  await stranger.goto(`${SITE}/tunes/soldiers-joy`);
  await stranger.getByText('There’s nothing here').waitFor();
});
await browser.close();
console.log(failed.length ? 'Stopped there.' : 'All good.');
process.exit(failed.length ? 1 : 0);
