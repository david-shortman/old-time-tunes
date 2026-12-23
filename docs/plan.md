# Old Time Tunes: the plan

Status: draft for David and Katie, 2026-12-23. The recording side has its own detail in
[recording-loop.md](recording-loop.md), and the servers in [firebase-plan.md](firebase-plan.md).

## What it is

**A public directory of old-time music that you can learn from and add to.** Four parts, one library:

| Part | Who it's for | Their question |
|---|---|---|
| **The directory** | Anyone, mostly arriving from a search | What is this tune, where is it from, who played it? |
| **Learning** | A beginner with a fiddle in hand | What's the next note, and where does my finger go? |
| **Contributing** | A player with something to share | Can I add this easily, and will it be treated right? |
| **Katie's desk** | Katie, at a computer | What needs me today? |

The app that exists now is mostly the third part, with the start of the second.

## The idea that holds it together

Today everything is a recording with a name typed on it. A directory needs the things behind the
recordings, each with its own page:

| Thing | Example | Holds |
|---|---|---|
| **Tune** | Soldier's Joy | Names it goes by, its story, how it's related to other tunes |
| **Version** | In D, standard tuning, as Henry Reed played it | Key, tuning, notes, parts, how it differs |
| **Recording** | Katie, kitchen, December 2026 | The sound, who, when, where, and what we're allowed to do with it |
| **Person** | Henry Reed | Life, places, who they learned from, recordings |
| **Place** | Monroe County, West Virginia | Who played there, tunes from there |
| **Source** | A book, an archive, a conversation | Where a fact came from |

Two rules follow:

1. **Every fact names its source.** "Learned from his uncle" links to where we got it. No source, and it
   is shown as unconfirmed or not shown.
2. **Public is not the same as in the directory.** Anyone can make a recording public today. It joins a tune's
   page only after an editor has listened and matched it. Search engines only see the checked part.

## Rights, designed in from the start

This is the biggest risk, and the easiest to get wrong. It isn't legal advice; a lawyer should look at
the contributor terms before we invite strangers.

- **The tune and the recording are separate.** Most of these tunes are traditional. Some that sound it aren't:
  Ashokan Farewell was written in 1982. Each tune says which it is.
- **Old recordings are often still protected.** Federal protection for recordings made before 1972 ends in stages, the
  last on February 15, 2067 [1]. Unpublished field recordings seem to fall in that last group [2].
- **An archive putting something online isn't permission.** Slippery Hill has over 16,000 recordings, marked for
  educational use, with no license to reuse them [3]. So we link to archives and tell people what's there. We
  copy only with permission, or when the recording is in the public domain.

Every recording carries one of these, chosen by whoever adds it and checked by an editor:

| Status | What we do |
|---|---|
| I played it | Host it, under the terms the player agreed to |
| Permission given | Host it, and keep the permission on file |
| Public domain | Host it, and say why it is |
| Held by an archive | Describe it and link to it |

The Library of Congress sample the app started with (Henry Reed's Soldier's Joy) was taken out on 2026-12-23, because we
hadn't confirmed that we may host it.

## The four parts

### The directory

- **A real page for each tune, person, place, key and tuning,** at addresses like `/tunes/soldiers-joy`. Finished HTML,
  so they load fast on a weak signal and search engines can read them without running anything.
- **How:** the site is already built ahead of time and served as plain files. Publishing a change would rebuild the
  pages and put them up. No server to run.
- **For search engines:** a plain title and description, a sitemap, a preview picture when shared, and markup that
  says this recording is of this tune. Google can read that markup, but we found nothing saying it earns special
  placement for tunes [4].
- **No thin pages.** A tune gets a page when it has something to hear and at least one fact with a source.
- **Ways in:** search by any of a tune's names, by key and tuning, by person, and by place on a map.

### Learning

Simpler than what's there now. **One note at a time.**

- The screen shows one note: its name, big, and where the finger goes. **Tap for the next one.** Nothing moves unless
  the learner moves it.
- Tap the note to hear it. A small line shows where you are in the phrase.
- Tunes are cut into parts (A and B) and short phrases, so "learn the first four notes" is a thing you can finish.
- "Play it for me" is there, slow by default, but it's the second choice. The sliding cards go away.

We found no study showing that waiting for the learner beats playing along [5]. It's a good bet for true beginners, so
we test it: three of Katie's beginning students, one phrase each, both ways.

**Getting the notes should feel as easy as learning them.** After a recording is saved, the notes are worked out by
themselves. Then the same one-note screen checks them: it plays a note and asks "Right?" The answers are Yes, Higher,
Lower, Not a note, and Missed one. The full editor stays for people who want it. A slow, plain take, one note at a time,
will come out much cleaner than a dance-speed one, so the app should ask for one: "Play it slowly, for teaching."

### Contributing

- **Easy:** record or bring in a file, and answer one question at a time. Built.
- **Safe:** private first, limits per person, reports, and nothing in the directory unseen. Mostly built.
- **Checked:** the contributor says what the tune is and what right they have to share it. An editor listens,
  matches it to a tune and version, and says yes, or asks a question. The contributor sees where it stands.
- **Credited:** their name if they want it, on every page it appears.

### Katie's desk

On the computer, the first screen is a list of what's waiting, not a menu:

1. **To check:** new contributions and reports, one at a time, with the sound, our guess at the tune, and the ones it
   might match.
2. **Tunes:** names, story, versions, which recording people hear first, and joining two entries that turn out to be one.
3. **People and places:** the same, with sources beside each fact.
4. **Gaps:** tunes with no sound, no story, or no source, so there's always a useful next thing.
5. **Lists:** "First ten tunes", "Friday jam", "From West Virginia".

I can draft a tune's story from sources and mark every sentence with where it came from. Katie approves it before
anyone sees it.

## Order

Each step is useful by itself. Where it stands on 2026-12-23: steps 1 to 4 are built, and none of them is done until its
"done when" has happened. How the directory works is in [directory.md](directory.md).

| | Step | Done when |
|---|---|---|
| 1 | **One-note player,** and notes worked out by themselves | A beginner gets through a phrase without help |
| 2 | **Tunes, people, places and sources,** and Katie's desk to edit them | Katie has put in 10 tunes she'd stand behind |
| 3 | **The directory goes public** at oldtimetunes.com | Those 10 tunes have pages, and Google has them |
| 4 | **Contributions get checked** into tunes | Someone we don't know adds a recording and it ends up on a page |
| 5 | **Depth:** a map, versions side by side, who learned from whom, archives | We've asked WVU about linking to its West Virginia recordings |

The player is first because it will be the middle of every tune page, and Katie's students can use it right away.
Step 2 is where the shape of everything gets decided, so it's worth going slowly.

WVU Libraries has a digital collection of over 2,000 West Virginia field recordings made by Louis Chappell and others
[6]. It's close to home and worth a conversation early.

## How we'll know it's working

How we test against what musicians need, and where each need stands: [testing.md](testing.md).

- Tunes with a sourced story and something to hear: **0 today, aim for 10, then 100**
- Beginners who finish a first phrase, and a first tune
- People arriving from search, and which tunes they came for
- Contributions that make it into the directory, and how long they wait

## To decide

1. **What may others do with contributed recordings?** I'd suggest: free to learn from and share with credit, not to sell.
2. **How wide is "old time"?** I'd suggest Appalachian fiddle and banjo first, and West Virginia deepest.
3. **Who besides Katie can be an editor?** I'd suggest nobody until step 4 has run for a while.

## Sources

1. U.S. Copyright Office, [Pre-1972 sound recordings](https://www.copyright.gov/music-modernization/pre1972-soundrecordings/).
2. Our reading of [1], which doesn't mention unpublished recordings by name. Ohio State's
   [public domain guide](https://library.osu.edu/site/publicdomain/2020/07/27/when-does-music-enter-the-public-domain-in-the-united-states/)
   gives them the 2067 date.
3. Slippery Hill, [home page](https://www.slippery-hill.com/) and [copyright page](https://www.slippery-hill.com/content/copyright-claims).
4. Google, [Generate structured data with JavaScript](https://developers.google.com/search/docs/guides/generate-structured-data-with-javascript),
   and schema.org's [MusicRecording](https://attic.schema.org/MusicRecording), which has a `recordingOf` field. Read through search summaries.
5. The nearest research is on learners controlling their own practice. A 2022 review found the benefit
   [too small to tell from zero](https://conferences.lnu.se/index.php/metapsychology/article/download/2803/3071) once it corrected for
   selective publishing. Read through a search summary.
6. WVU Libraries, [West Virginia Folk Music](https://folkmusic.lib.wvu.edu/). We couldn't open its terms or the Library of Congress's
   for Henry Reed, so both still need reading.
