# Katie's recording loop

Status, 2026-12-23: phone flow approved by David. Step 1 (recording) is built at `/record` and works on
David's iPhone, through a screen lock too. The rest is a clickable prototype (private, sample data,
no real sound): https://claude.ai/artifact/7psTie3dgaijQKTNcaevK7

**Sharing (decided 2026-12-23):** Katie uses exactly what any other user will. Recordings start private,
and she can switch them to public. No special rules between accounts. The October Firestore rules already
work this way.

The goal is a loop Katie can run without help: record a tune, say what it is, and shape the catalog.
The phone and the computer are two different tools for two different moments, sharing one library.

## Where we start from

Measured on the current app at 375 by 812, with the sample recording loaded:

| What | Today |
|---|---|
| Record inside the app | Not possible. Only a file picker |
| Controls on the add page | 51 |
| How far down the title field is | 4.2 screens |
| How far down Save is | 5.2 screens |
| When a recording is safe | Only after transcribing, then naming, then Save |
| Phone to computer | No. Each browser has its own library |

## The moments

These are our guesses about how Katie works. Watch her do it before trusting them.

| Moment | Where | Her question | One action | Eye goes to |
|---|---|---|---|---|
| Fiddle in hand | Phone, propped up | Can I catch this now? | Record | The red button |
| Playing | Phone, a few feet away | Is it getting this? | Stop | The clock |
| Just finished | Phone | Was that the one? | Name it, or another take | The name box |
| Two spare minutes | Phone | What was this one? | Answer one question | The question |
| At a jam | Phone | What do we have in A? | Pick a tune | The key letters |
| Sitting down to it | Computer | Can I get through this pile? | Save, next one | The name box |
| Stepping back | Computer | What do we have, and what's it for? | Choose what people hear first | The key columns |

## Rules, and what they rest on

1. **Saved the moment it stops.** No Save button after recording. People drop a tool that asks for
   decisions at the moment of capture; one participant in a 27-person study avoided Outlook because it
   made them pick a type and category first [1].
2. **A name is the only thing a tune needs.** Everything else can wait or stay empty. The same study
   found that few captured notes are ever tidied up later [1], so an unfinished record has to be useful
   as it is. The pile will never be empty, and the design must not nag about it.
3. **Say its name, then play.** The spoken name stays on the recording, so an unnamed one can always be
   identified by listening. It needs no speech recognition. This is our idea, not from a study.
4. **Tap, don't type.** Phone typing averages about 36 words a minute, against about 51 on a keyboard
   in a similar study [2]. Six tunings cover 99.4% of the 7,128 tunes counted on Slippery Hill, and
   the keys G, D, A and C cover 92.8% [3].
5. **Carry over what doesn't change.** Tuning, player and instrument stay set until changed.
6. **Guesses look like guesses.** Yellow means the app worked it out. In a small form-filling study, 15
   of 18 people accepted at least one wrong suggestion [4]. So the app never fills in a name; it only
   offers names to tap.
7. **A tune holds many recordings.** Slippery Hill has 62 of Bonaparte's Retreat [3]. The catalog lists
   tunes. Recordings sit inside them, and one is marked as the one to hear first.
8. **Browse by key, then tuning.** That is how a jam runs and how players retune.
9. **One question at a time on the phone, all of them at once on the computer.** The computer adds
   what a phone is bad at: Return to save and move on, arrow keys, and filling in several together.
10. **Main buttons near the thumb.** In 1,300-odd observations, 49% of phone users held it in one hand [5].
11. **Red is only for recording, yellow is our guess.** Everything else is ink.
12. **Every tap can be taken back.** Undo after saving, Change beside an answer. No "are you sure?".

13. **Everything holds up zoomed in.** People zoom. Check every page at 322 by 560, which is a phone at 125%.

Transcribing, choosing an engine and the shortest-note setting leave this flow entirely. Transcription
runs by itself after a recording is saved. The note editor stays, behind "Tidy the notes", on the
computer.

## What an iPhone won't let a web app do

| Limit | What we do |
|---|---|
| Recording may stop if the screen locks or she switches apps [6] | Keep the screen awake, save in pieces every two seconds, keep what was captured, and say plainly when it stopped. **Tested on David's iPhone, 2026-12-23: a take kept recording through a screen lock.** Switching apps is still untested |
| Voice Memos can't share straight into a web app [7] | Share, Save to Files, then pick it. Two extra steps |
| The microphone can be on and send nothing (seen in the iOS 27.3 simulator) | After three seconds of pure silence, say so on the recording screen. Never save an empty take |
| Phone mics are tuned for speech | Turn off echo, noise and volume processing, then check what the phone applied. Needs a real iPhone and a real fiddle |
| Browser storage can be cleared [8] | Ask to keep it, use a Home Screen icon, and upload as soon as there is a connection |

If the lock-screen limit or the Voice Memos detour turns out to bother her, that is the case for a
native iPhone app. Not before.

## Data changes

Today's `TuneRecord` is one recording with the tune's name folded in.

- **Recording:** `tuneId` (empty until named), `status` (`toName` or `named`), `recordedAt`, `takeOf`,
  `key` and `tuning` each with `by: 'guess' | 'person'`, `learnedFrom`, player, instrument.
  Transcription becomes optional and arrives later.
- **Tune:** name, other names, `hearFirst` (a recording), lists, public or not.
- **List:** a name and an order.

Key detection only knows major and minor today. Slippery Hill marks 15.2% of its A tunes as modal [3],
so "A modal" has to be a choice she can make, and the guess needs work.

## Color and type

Decided 2026-12-23, and in the app: Varnish (Besley headings, Libre Franklin text, an italic *f* for the
f-hole) with Handbill's blue mixed in, on the "Color and type" page of the prototype: **red records, blue listens,
yellow is our guess.** Play buttons and the tune pages are blue; recording is red. Indigo and madder were
the most common natural dyes in American quilts and coverlets [9]. The rules:

- **Orange-red is the brand color, and it is the Record button.** Madder gave early red dyes in
  American quilts an orange-red hue [9], and red iron oxide and a red lake pigment were found in
  Stradivari's varnish [10]. Neither proves why it feels like old-time music, but the link is real.
- **Black or near-black does every other action,** so red keeps one meaning.
- **Not green or moss.** That is Maple & Spruce.
- Text is at least 4.5 to 1 against what is behind it, in every direction.

## Build order

1. **Record on the phone.** Record, stop, saved, play back, another take. Test on a real iPhone.
2. **Sign-in and sync.** Built 2026-12-23, see `docs/firebase-plan.md`. Without it, a phone recording never reaches the computer, and the only copy
   is in one browser.
3. **To name** on the phone, and the key view of tunes. Built 2026-12-23. The key guess is "same as last time" for
   now; "what we heard" waits for transcription to run by itself.
4. **The pile on the computer,** with keyboard and several-at-once.
5. **Shaping:** lists, hear-first, public or not.

Katie can start after step 3. Steps 4 and 5 should follow what she does with it.

## How we'll know

| Measure | Now | Aim |
|---|---|---|
| Taps from opening the app to recording | Not possible | 1 |
| Taps to put a named recording in the catalog, tune already known | Not measured | 3 after Stop, at most |
| Recordings lost | Not measured | 0 |
| Recordings named within a week | None yet | Watch, no target yet |
| Key guesses she changes | Unknown | Under 1 in 5 |

First test: hand Katie the phone and the fiddle, ask her to record three tunes and find the second
one again, and say nothing.

## Sources

1. Bernstein, Van Kleek, Karger, schraefel, 2008, [Information Scraps](https://people.csail.mit.edu/msbernst/papers/TOIS-final-with-refs.pdf). 27 knowledge workers, not musicians.
2. Palin et al., 2019, [How do people type on mobile devices?](https://userinterfaces.aalto.fi/typing37k) 37,370 people, skewed young. The keyboard figure is from [press coverage](https://www.technologyreview.com/2019/10/02/65245/the-fastest-texters-in-the-world-couldnt-care-less-about-texting/).
3. Franco, December 2025, [Slippery-Hill statistics](https://sdf5y.github.io/SH_EDA/slippery_hill_statistics_ada.html). Percentages for six tunings and four starting keys are our sums. It leaves out the site's 78s.
4. Aveni et al., 2023, [OmniFill](https://arxiv.org/pdf/2310.17826). Read through search summaries, not the full paper.
5. Hoober, 2013, [How do users really hold mobile devices?](https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php) Older, smaller phones.
6. Developer reports, not Apple documentation: [one](https://dev.to/grixhub/keeping-a-long-phone-recording-alive-in-a-pwa-screen-wake-lock-plus-chunked-uploads-1aj5), [two](https://github.com/fellowseb/marivo/issues/325). Test it ourselves.
7. [MDN, share_target](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/share_target).
8. [WebKit, Updates to Storage Policy](https://webkit.org/?p=14403). Whether Home Screen apps escape the 7-day limit is unclear.
9. The Met, [The Materials and Techniques of American Quilts and Coverlets](https://www.metmuseum.org/essays/the-materials-and-techniques-of-american-quilts-and-coverlets).
10. Echard et al., 2010, [The Nature of the Extraordinary Finish of Stradivari's Instruments](https://hal.archives-ouvertes.fr/hal-01665937). Read through summaries, not the full paper.

We found no research on how musicians organize their own practice recordings. Katie is the study.
