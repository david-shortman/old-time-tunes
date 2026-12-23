// Give one account more room:  npm run allow -- someone@example.com 500 --account you@example.com
// Uses the Firebase CLI's own login, so there is no key file to keep safe. The person sees it on their next visit.
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const PROJECT = 'old-time-tunes';
const args = process.argv.slice(2);
const at = args.indexOf('--account');
const account = at >= 0 ? args.splice(at, 2)[1] : undefined;
const [email, count] = args;
const places = Number(count);
if (
  !email?.includes('@') ||
  !Number.isInteger(places) ||
  places < 1 ||
  places > 999
) {
  console.error(
    'Usage: npm run allow -- <their email> <1 to 999> [--account <your CLI login>]'
  );
  process.exit(1);
}

const bin = realpathSync(
  execFileSync('which', ['firebase'], { encoding: 'utf8' }).trim()
);
const require = createRequire(import.meta.url);
const lib = join(dirname(bin), '..');
const { requireAuth } = require(join(lib, 'requireAuth.js'));
const { findUser, setCustomClaim } = require(join(lib, 'gcp', 'auth.js'));
const { getAllAccounts, setActiveAccount } = require(join(lib, 'auth.js'));

const options = { project: PROJECT, projectId: PROJECT };
if (account) {
  const mine = getAllAccounts().find((a) => a.user.email === account);
  if (!mine) throw new Error(`The Firebase CLI isn't signed in as ${account}.`);
  setActiveAccount(options, mine);
}
await requireAuth(options);
const user = await findUser(PROJECT, email).catch(() => undefined);
if (!user) {
  console.error(
    `${email} hasn't signed in to Old Time Tunes yet. Ask them to, then run this again.`
  );
  process.exit(1);
}
await setCustomClaim(PROJECT, user.uid, { places }, { merge: true });
console.log(`${email} can now keep ${places} recordings.`);
process.exit(0);
