// Admin commands use the Firebase CLI's own login, so there is no key file to keep safe.
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

export const PROJECT = 'old-time-tunes';

/** Take `--account you@example.com` out of the arguments; what's left is the command's own. */
export function readArgs() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--account');
  const account = at >= 0 ? args.splice(at, 2)[1] : undefined;
  return { args, account };
}

const bin = realpathSync(
  execFileSync('which', ['firebase'], { encoding: 'utf8' }).trim()
);
const require = createRequire(import.meta.url);
const lib = join(dirname(bin), '..');

export async function signIn(account) {
  const { requireAuth } = require(join(lib, 'requireAuth.js'));
  const { getAllAccounts, setActiveAccount } = require(join(lib, 'auth.js'));
  const options = { project: PROJECT, projectId: PROJECT };
  if (account) {
    const mine = getAllAccounts().find((a) => a.user.email === account);
    if (!mine)
      throw new Error(`The Firebase CLI isn't signed in as ${account}.`);
    setActiveAccount(options, mine);
  }
  await requireAuth(options);
}

/** Change what we've said about someone's account. They see it on their next visit. */
export async function say(email, claims) {
  const { findUser, setCustomClaim } = require(join(lib, 'gcp', 'auth.js'));
  const user = await findUser(PROJECT, email).catch(() => undefined);
  if (!user) {
    console.error(
      `${email} hasn't signed in to Old Time Tunes yet. Ask them to, then run this again.`
    );
    process.exit(1);
  }
  await setCustomClaim(PROJECT, user.uid, claims, { merge: true });
}

export async function accessToken() {
  const { getAccessToken } = require(join(lib, 'apiv2.js'));
  return getAccessToken();
}
