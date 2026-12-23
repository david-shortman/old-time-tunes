// Give one account more room:  npm run allow -- someone@example.com 500 --account you@example.com
import { readArgs, say, signIn } from './cli.mjs';

const { args, account } = readArgs();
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
await signIn(account);
await say(email, { places });
console.log(`${email} can now keep ${places} recordings.`);
process.exit(0);
