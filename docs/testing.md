# Testing it against what musicians need

Status: first version, 2026-12-23. Rounds are written up in [testing/](testing/).

## Three kinds of evidence, and what each can prove

| | What it is | It can show | It can't show |
|---|---|---|---|
| **1. Ear tests** | Tunes with known notes, played through the real app | That the notes are right | That anyone can learn from them |
| **2. Sessions** | Claude uses the app as one musician, in one moment, with one question | Where it breaks, misleads or gets in the way | That a musician finds it useful |
| **3. Sit-downs** | A musician uses it with an instrument in hand while we say nothing | Whether it meets the need | Rare bugs |

**Only a sit-down can mark a need as met.** The most Claude can say is "holds up so far". In a comparison across 78 design
tasks, answers from simulated users differed from real people's in 44% of them [1].

## What musicians need

Each need has a test that it can fail. "Why" says how sure we are.

| | Need | Why we think so | Test, and the mark to hit |
|---|---|---|---|
| **N1** | The notes are right | Ours: a wrong note gets learned | Ear test: 95% of runs of 8 notes have nothing wrong, drones included |
| **N2** | The finger is right for how *my* fiddle is tuned | Six tunings cover 99.4% of 7,128 tunes on Slippery Hill [2] | Walk a tune in all six. No wrong strings |
| **N3** | I can work on a small bit, again and again | In 15 of 18 videos of people learning by ear, they learned only part of the song [3] | Repeat a phrase five times without looking for the button |
| **N4** | It holds the note while I find it | In 10 of the 18 videos, players held notes in memory while they searched [3] | Nothing moves or times out for two minutes |
| **N5** | My hands are full | Ours, untested | Phone on a stand: screen stays on, main button in reach without scrolling |
| **N6** | I can hear the tune before I learn it | The same authors suspect knowing the tune helps, and haven't tested it [3] | One tap to the sound, on every tune page |
| **N7** | Catch it now, sort it out later | See [recording-loop.md](recording-loop.md) | One tap to record, nothing lost, whatever interrupts |
| **N8** | Find it at the jam | Ours, from how a jam runs by key | From the name, half the name, the key or the tuning: under 10 seconds |
| **N9** | It works where we play | Ours, untested | Opens with no signal. Copes with a noisy kitchen |
| **N10** | It's still my version | Variation is normal in old-time fiddling [4] | Never "corrects" a player. Private until they say so |

**One of our bets has evidence against it.** We make "Slow" the first speed, but 13 of the musicians in those videos only ever
listened at full speed [3]. They were mostly guitarists who already played well. Beginners may differ, so ask them.

## 1. Ear tests

Six fiddle tunes, each played eleven ways: slow, jam speed, tuned 30 cents sharp, in a noisy kitchen, with five kinds of drone,
and with the name said first, short and long (because our screen asks for that). The sound comes from a synthesizer. **A take that fails here will fail
on a real fiddle. One that passes still has to pass on a real one.**

```bash
cd apps/ott-bp-api && poetry run python ../../tools/explore/make_takes.py
```

```bash
npx nx run ott-app:export && node tools/explore/ear.mjs
```

It counts what a learner would trip on: wrong, missed and extra notes, and how many runs of 8 have nothing wrong. Timing isn't
scored, because the learner sets the pace.

The gap to fill: real fiddle takes with notes checked by a player. Three from Katie would be worth more than all 66 of these.

### The rehearsal

Ear tests say nothing about people working together. `tools/explore/rehearse.mjs` plays an editor, a player and a stranger
through the whole story against local copies of the servers: write up, publish, offer, ask, answer, accept, listen, take down.
Run it when anything about the desk, offers, accounts or public pages changes.

```bash
npx firebase emulators:start --project demo-ott --only auth,firestore,storage,hosting
```

```bash
NEXT_PUBLIC_GOOGLE_SIGN_IN=1 NEXT_PUBLIC_FIREBASE_USE_EMULATORS=1 NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-ott NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=demo-ott.appspot.com npx nx run ott-app:export --skip-nx-cache && node tools/explore/rehearse.mjs
```

Build again without those settings before deploying.

## 2. Sessions

Adapted from session-based test management [5]. One session is one charter:

> **Explore** *(part of the app)* **as** *(who, where, what's in their hands)* **to find out** *(one question)*

Rules:

1. **Pick a moment, not a feature.** "At a jam, someone calls a tune in A", not "test search".
2. **Set the scene for real.** Their phone size, their tuning, an unnamed pile, bad signal, a take with a false start.
3. **Follow the need, not the happy path.** At each step ask: would they know to do this, see how, understand the words, and
   see that it worked? [6]
4. **Chase surprises.** Leaving the charter is fine if you write it down.
5. **Check your own tools first.** Before calling something a bug, make sure the script didn't cause it.
6. **Write only what was seen.** A guess is marked as a guess, and "not covered" is never left empty.

Ways to make trouble, for when a session goes too smoothly: cross-tune it, add a drone, talk first, stop halfway, lock the
phone, lose the signal, zoom to 125%, two tunes with nearly the same name, 200 recordings, come back tomorrow, hand it to someone else.

`tools/explore/walk.mjs` walks a tune card by card. `tools/explore/app.mjs` has the pieces for anything else.

### How bad is it?

| | Means | What we do |
|---|---|---|
| **1** | Teaches something wrong, loses a recording, or shares something private | Fix before anything new |
| **2** | A musician would have to stop | Fix before the next sit-down |
| **3** | Slows them down | Goes on the list |
| **4** | Looks off | Fix when nearby |

### The sheet

One file for each round in `docs/testing/`: the charter, what was set up, what happened, what was found (with a need and a
number from the table above), what wasn't covered, and what to ask a musician.

## 3. Sit-downs

Fifteen minutes, their own instrument, their own phone if they'll use it. One person watches and writes. **Say nothing** except
"what are you thinking?" If they're stuck for a full minute, that's a finding, and then help.

| Who | Ask them to | Watch for |
|---|---|---|
| **A beginner** (three of Katie's students) | "Learn the first bit of this tune." Half start by tapping, half with "Play this phrase for me". Then swap | First correct phrase, and how long. Which way they go back to by choice. Whether they look at the letter, the finger or the picture |
| **Katie** | "Record three tunes, then find the second one again." Then "Is this what you'd teach?" on a tune whose notes we worked out | Every note she'd change. Anything she says out loud |
| **A jam friend** | "What have we got in A?" with three people waiting | Seconds. Whether they give up and just play |

Afterwards, three questions: What did you want it to do that it didn't? Was anything it told you wrong? When would you
use this, if ever?

For anyone under 18, a parent agrees first, and we don't record them. Write down what happened, not who it was.

Three people won't prove anything general. They're enough to find out what's in the way.

## When to do what

| When | Do |
|---|---|
| Something that touches notes, keys or fingers changes | Ear tests (under a minute), and walk one cross-tuned tune |
| A screen changes | One session, for the moment that screen belongs to |
| Before sharing it with someone new | A session for that person's moment, on the live site |
| A step in [plan.md](plan.md) is finished | A sit-down |

## Where each need stands

Update this after every round. States: **fails**, **holds up so far**, **met** (sit-down only), **not tested**.

| | After round 2, 2026-12-23 | |
|---|---|---|
| N1 Right notes | **Fails**, just | 100% on slow drones below, 80% when they come and go as loud as the tune |
| N2 Right finger | Holds up so far | Three of the six tunings walked |
| N3 Small bits, again | Not tested | |
| N4 Holds the note | Not tested | Nothing moves by itself, but the two minutes weren't timed |
| N5 Hands full | Holds up so far | Next in reach, screen stays on. Never on a real stand |
| N6 Hear it first | Holds up so far | |
| N7 Catch it now | Holds up so far | David's iPhone, through a screen lock. Never with a fiddle |
| N8 Find it at the jam | Holds up so far | Not by tuning, and not misspelled |
| N9 Where we play | Holds up so far | Opens without a signal. Not tried on an iPhone |
| N10 Still mine | Not tested | |

## Sources

1. [Distorted Perspectives of LLM-Simulated Preferences](https://arxiv.org/html/2605.18311), 2026 preprint. 29 real studies,
   2,073 people. About design preferences, not music.
2. Franco, 2025, [Slippery-Hill statistics](https://sdf5y.github.io/SH_EDA/slippery_hill_statistics_ada.html). The sum is ours.
3. Liscio and Brown, 2024, [Watching Popular Musicians Learn by Ear](https://arxiv.org/pdf/2406.04058). 18 videos: guitarists,
   two saxophonists, two pianists, all apparently men. The authors call it a study for forming ideas, not proving them.
   Nobody played old-time fiddle.
4. Read through a search summary of transcribers' notes, not a study.
5. Jonathan Bach, [Session-Based Test Management](https://www.ida.liu.se/~TDDD04/labs/2019/exploratory_testing/stqe-sbtm.pdf). His sessions run about 90 minutes and end in a talk
   with the test lead. Ours are shorter, and the talk is with David.
6. Nielsen Norman Group, [Cognitive walkthroughs](https://www.nngroup.com/articles/cognitive-walkthroughs/), in our words.

We found no study of how old-time players use an app like this. The sit-downs are the study.
