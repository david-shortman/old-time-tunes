# The directory: how it works

Built 2026-12-23. What it's for is in [plan.md](plan.md).

## Two copies

| | Where | Who can read it |
|---|---|---|
| **Working copy** | `directory/{kind}-{slug}` | Editors |
| **Public copy** | `published/{kind}-{slug}`, and one list of everything in `published/_index` | Everyone |

Publish writes the public copy, plus any other page that changes because of it. A person's page gains the tune. Taking a page down
unlinks it everywhere. All of that is worked out by `publishPlan` in `libs/ts/library/src/lib/directory.ts`.

Rules it can't break:

- **A sentence with no source never leaves the desk.**
- **A tune can't be published with nothing to hear,** here or at an archive.
- Public pages never link to a draft.
- A recording on a tune's page still belongs to its player. Making it private or deleting it takes the sound down at once.

## Pages

`/tunes/soldiers-joy`, `/people/…`, `/places/…`. Each is a finished page made when the site is built
(`scripts/fetch-directory.mjs` saves what's public first). Then:

- **Just published:** Hosting sends an address it has no file for to a page that looks it up. So it works at once.
- **Just changed:** a finished page asks once whether there's a newer copy, and shows that.
- **Search engines** only get the finished page, so **build and deploy after publishing** (`npx nx run ott-app:deploy`).
  Doing that by itself every night needs a deploy key on GitHub, which isn't set up.

## Editors

An editor is an account with the `editor` claim. They sign in once first, then:

```bash
npm run editor -- their@email --account your-firebase-login@email
```

Add `off` after the email to stop. The desk is at `/desk`. An editor can't open anyone's private recordings.

## Offers

A player makes a recording public, then offers it for the tune's page: what right they have to share it, whose name to show, and that
people may learn from it and share it with credit, but not sell it. An editor listens, matches it to a tune, and says yes, asks a
question, or says no.

**Offers are closed until an editor ticks the box on the desk.** Before inviting strangers, a lawyer should look at that wording.

Public recordings are no longer listed for everyone. They're reached by link until someone has listened to them.

## Drafts

`npm run drafts -- file.json --account …` puts researched drafts on the desk. It only adds: it never changes or publishes anything. Don't
commit the file. This repository is public and the drafts haven't been checked.

## Not built

Joining two tunes that turn out to be one, lists ("Friday jam"), a map, versions side by side, and telling a player by email that we answered.
