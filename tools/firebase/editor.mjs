// Let someone edit the directory:  npm run editor -- someone@example.com --account you@example.com
// Or stop them:                    npm run editor -- someone@example.com off --account you@example.com
import { readArgs, say, signIn } from './cli.mjs';

const { args, account } = readArgs();
const [email, off] = args;
if (!email?.includes('@') || (off && off !== 'off')) {
  console.error(
    'Usage: npm run editor -- <their email> [off] [--account <your CLI login>]'
  );
  process.exit(1);
}
await signIn(account);
await say(email, { editor: !off });
console.log(
  off
    ? `${email} can't edit the directory any more, within the hour.`
    : `${email} can edit the directory. Their desk is at https://oldtimetunes.com/desk`
);
process.exit(0);
