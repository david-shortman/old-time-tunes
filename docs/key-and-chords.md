# Key and chords

Status: first version, 2026-12-31. At `/chords`. Tested only on made-up tunes and six written-out ones, never on a real
fiddle or by a guitarist.

## How it works

All of it runs in the browser, on the notes the app already knows how to hear.

1. **Pulse** (`bars.ts`): an even step through the starts of notes, following the player as they push and drag.
2. **Bars and parts:** the first bar goes where long notes land on strong beats, parts come to rest, and the tune repeats
   itself best. A part that comes round early or late is taken as crooked.
3. **Key** (`modal-keys.ts`): all 48 majors, mixolydians, dorians and minors are scored on which notes get the time, how parts
   end, the bass if there is one, and how common the key is.
4. **Chords** (`chord-chart.ts`): only the few a backup player uses in that key. Changing costs something, and changing
   mid-bar costs more. Every time a part comes round adds evidence, and the part gets one chart.

A key given in the library wins over ours. Changes to a chart stay on the device: the account's rules turn away fields they
don't know, so syncing them means changing `firestore.rules` first.

## What it gets right and wrong

Through the real page, with sound (`tools/explore/chords.mjs`, five tunes each):

| | Key | Parts | Chords | Always playing the home chord |
|---|---|---|---|---|
| Fiddle alone | 5 of 5 | 5 of 5 | 76% | 62% |
| Jam speed | 5 of 5 | 5 of 5 | 78% | 61% |
| With drones | 5 of 5 | 5 of 5 | 74% | 52% |
| With a guitar | 4 of 5 | 3 of 5 | 93% | 52% |
| Crooked | 5 of 5 | 5 of 5 | 65% | 61% |
| Waltz | 5 of 5 | 5 of 5 | 63% | 55% |
| A quarter tone off pitch | 5 of 5 (was 0) | 5 of 5 | 72% (was 3%) | 51% |

- **About one chord in four is wrong on a bare fiddle.** The made-up tunes are woven around their chords, so expect worse.
- **Off-pitch recordings** used to fail every time. A finished recording's tuning is now measured, corrected, and listened to again
  (`off-pitch.ts`), which takes twice as long for those. Live listening doesn't do this yet, and one a whole semitone off still gets the wrong key.
- **No sixth or seventh in the tune** means major and mixolydian, or dorian and minor, can't be told apart. The page says so.
- **After the extra beats in a crooked part,** the bar lines are off until the next part.
- Relative keys (E minor and G major) are the usual mix-up.

The settings were chosen on tunes from the same generator that scores them, with different seeds. The six real tunes in
`apps/ott-bp-api/eval/tunes` are the only outside check. All six get the right key.

## Following along live

"Follow along live" on the Chords page listens through the microphone and shows the chord now and the next one. Nothing is
recorded.

- **Listening** (`libs/ts/transcribe/src/lib/live.ts`): about every second it goes back over the last four seconds and replaces
  what it thought it heard.
- **Thinking** (`use-live.ts`): then it works out the bars, key and chart again from everything so far. A new key has to win
  three times running before the screen changes. Five seconds of silence means a new tune.
- **Looking ahead** (`look-ahead.ts`): the pulse is carried on past what's been heard. In a part that has come round before,
  the chart says what's next. In a new one it goes by the usual pattern: A A B B, eight bars, the second four beginning like
  the first, home at the end. Yellow is a guess, white is from memory.

It keeps the last few minutes, so a long tune doesn't slow the phone down. `tools/explore/live.mjs` plays made-up tunes into the
microphone and scores the screen against them.

One run of it, 2026-12-31, share of the time the right chord was on the screen:

| | First A | Second A | First B | Second B | Second time through |
|---|---|---|---|---|---|
| Guitar and fiddle | 7% | 93% | 63% | 95% | 95% |
| Another, on a slowed browser | 34% | 39% | 70% | 78% | 88% |
| Fiddle alone | 24% | 51% | 54% | 53% | 66% |

The same take can differ by ten points or more from run to run. Crooked tunes do badly: in a simulation, under half right even the second time through.

### The song on the page

`song-so-far.ts` keeps every part on the screen and fills it in, instead of showing only the part being played. Three things
stop it rewriting itself: bar lines stay put unless somewhere else is plainly better, a chord in a part we know changes only when
the new one comes up twice running, and a rough match is enough for the part we expected next. In simulation, bars already filled
in were rewritten about 5 times a tune with a guitar (19 before) and 10 with a fiddle alone (19 before).

Bar lines half a bar off show up as chords changing in the middle of nearly every bar. When moving them puts that right, they
move (`findKey`). That helps saved charts too.

## A real jam

Big Sciota, 2:04, recorded on an iPhone at a jam, joined partway, 2026-12-31. One recording, so one data point.

- **Before:** the key was right and the chords plausible, but it found eight different parts, A to H.
- **Why:** parts were compared by a single melody line. With several instruments going there isn't one to follow.
- **Now:** they're compared by everything that sounded (`soundsAlike` in `bars.ts`), and it finds A A B B three times and most of
  two more As. The same part again scores 0.26 to 0.81 there, and a different part at most 0.25.
- **Live,** it had the key and most of the first part after 8 seconds, and A A B B after 29.
- **Joined partway,** it now looks for the starting point where repeats match and different parts differ the most. Which part gets
  called A is only the one heard first.
- **Still wrong:** cut into that recording at other points, and the parts can start about three bars from where they should.

Nobody has checked its chords for this tune against what was played.

### Two more, the same night

| | Before | Now |
|---|---|---|
| **Sail Away Ladies,** 0:53, partial | Bars 1.4 s long, no parts at all | Bars 0.98 s long, A A B B A A |
| **Unnamed,** 1:28, noise partway through | Everything after 45 s thrown away | All of it used, and parts that change where a player says they do, a bar or two late |

- **Tempo:** guessed from one melody line it was 40% out on the first and 5% out on the second, and 5% is several bars by the end.
  It's now checked against everyone's playing (`agreedStep` in `bars.ts`).
- **Talking:** `trimTalking` took a noisy stretch for speech and dropped it and all the music after it. It now only trims the ends,
  and never more than 15 seconds.

### Checked against a player's marks

David marked where parts end in two recordings he couldn't name.

| | He marked | Found |
|---|---|---|
| "Unknown", 1:28, noise partway through | 0:26, 0:43 | 27.9, 45.4 s |
| "Unknown 2", 1:36, joined partway | 0:08, 0:31, 0:55 | 8.2, 31.9, 55.5 s |

What got there was supposing the tune goes the usual way (`follow` in `bars.ts`): try every starting point with each turn of
A A B B and A B, let parts slide a little, and keep whichever separates the two parts best. It competes with the free search, with
a small head start, so other shapes still win when they fit clearly better. These two recordings were also what it was built on,
so they aren't a fair test of it. The next marked recording will be.

Following "Unknown 2" live, it still ends up with a third part that isn't there.

### A test that wasn't as good as it looked

A tune nobody had looked at, recorded live at a jam on 2026-12-31 while David tapped 53 "ones" and 6 part starts. The first run found
all six within half a second. **That was luck.** With the notes nudged by up to 2 ms, the same code got them in none of 20 tries: it
was a near tie between two starting points three seconds apart, held back by a margin meant to keep the live screen steady. Finished
recordings now use a smaller one, and it's right in 19 of 20. That was tuned on this tune, so it isn't a fair test any more.

**So: nudge the notes and run it 20 times before believing any one result.**

| Part starts, David | 16.0 | 34.7 | 54.0 | 72.2 | 91.0 | 109.9 |
|---|---|---|---|---|---|---|
| Found, now | 16.4 | 35.1 | 53.8 | 72.7 | 91.4 | 110.2 |

- **He counts 4/4:** a "one" every 2.34 s, where our bars were 1.17. The chart and the live screen now count his way (`countOf`).
- **The lines are about 0.4 s after his taps, all the way through.** That's either us being a beat late or the phone's recording
  starting later than its clock. Tapping the same tune on playback would tell which.

### The first live test, 3:45 AM

Listening on an iPhone while David tapped. The app had all five part changes in the right order, each about 1.25 s early, which is one
of our bars. How well the parts can be told apart hardly changes if they start early, because A and B often end alike, but it drops
soon after the true start. So now **a part starts as late as it can without losing its opening** (`asLateAsItCan`).

| Part changes within 0.8 s, 8 nudged runs | Before | Now |
|---|---|---|
| 3:45 AM | 0 of 40 | 40 of 40 |
| 3:34 AM | 48 of 48 | 48 of 48 |
| Unknown 2 | 18 of 24 | 18 of 24 |
| Unknown 1, marked to the second | 0 of 16 | 0 of 16, about 2 s late |
| Made up, joined anywhere | 72 of 72 | 67 of 72 |

These are the recordings it was tuned on. **Live it's still not good:** replaying 3:45, most changes come 0.5 to 1.5 s off, and the
chart rewrites itself more than it should.

Taps were less even while the phone was also listening (37 ms off a steady beat against 25, and one 350 ms late while the listener
loaded), so don't read much into differences smaller than that.

### 3:54 AM, a fair one

G major, five part changes. The version on the phone, from before `asLateAsItCan`, scored 5 of 5 live within 1.2 s, about 0.7 to 1 s early
(the first came before it could know there were two parts, so call it 4). Then the newer rule was tried on it without tuning:

| | Before the rule | With it |
|---|---|---|
| Live, replayed three times, once settled | mostly 0.8 to 1.3 s off | half within 0.2 s, the rest 0.5 to 0.7 |
| Finished recording, middle error | 0.37 s early | 0.77 s late |

So it helps live and overshoots a little on a finished recording.

### A crooked one, 4:01 AM

A tune with an extra beat after every two bars, tapped live. The finder supposed every phrase was 16 beats, so it named parts at random:
A to E.

Every straight recording from that night matches itself moved along by 64 running notes (one phrase) and 256 (once through). This one
matched at a little over 36 and 144: nine-beat phrases, four of them to a time through. So the phrase length is now measured instead of supposed
(`crookedPhrase` in `bars.ts`), and everything after it works as before.

| Part changes, David | 168.9 | 182.6 | 196.2 | 210.0 | 223.6 | 236.9 |
|---|---|---|---|---|---|---|
| Live replay, off by, three runs | 0.1 to 0.5 | 0.1 to 1.2 | 0.3 to 1.5, one missed | 0.7 to 1.0 | 0.7 | 0.5 |

It takes about 40 seconds to notice. It was built on this tune, so another crooked one is needed to test it. It can't help when only one
part is crooked, or when the extra beats aren't in every phrase. The live chart still rewrites itself a lot on this one.

### Spotted Pony, 4:15 AM: a failure

First taken for Snake River Reel. David put the right name to it the next day.

Followed live, it jumped between parts A to E and David saw no useful chords.

**Parts.** A rough repeat was too easily called a new part. A part past the second now has to earn its place (`ANOTHER_PART`). Replayed as
if live, against the parts found from the whole recording:

| | Before | Now |
|---|---|---|
| Showing the right part, after 45 s | 51% | 74% |
| Showing a C, D or E part | 38% | 0% |

The other recordings didn't change.

**Chords.** No better than playing D throughout. See the next section for what came of that.

(An earlier version of this page used charts from The Session. Its data [may not be processed with AI language
tools](https://github.com/adactio/TheSession-data/blob/main/LICENSE.md), which is how this page was written, so those numbers are gone.)

## What two small trained networks changed

Everything above works from rules. Two things rules couldn't do were tell where a part *begins* (a tune that goes round matches itself
equally well from any note) and know what chords people really put under a melody. Both are learned now, by two small networks
(`tune-sense.ts`, 148 KB together, run in the browser with no library).

**Learned from:** the [Nottingham Music Database](https://abc.sourceforge.net/NMD/), about 900 written folk tunes with chords, 1,730 parts of eight
bars. Not its Ashover set, whose rights are held separately. It is offered for download with no license stated, so ask before
selling anything built on it. The tunes themselves aren't in this repository. Each was roughened on the way in: notes missed, wrong notes, others playing along, a guitar
or none, half the part unheard. Versions of one tune were kept on the same side of every split.

**Chords, on tunes the network never saw, through the app's own code:**

| Half bars right | Rules | Now |
|---|---|---|
| Tune alone | 66% | 78% |
| With a quiet guitar | 76% | 90% |
| With a clear guitar | 79% | 92% |

The guitar is a simulated one, much like the one it trained with, so a real one will do worse. When the app says it's sure it is right 85 to 95% of the time.
Published results for chords from melody on this collection run from about 58 to 84%.

**Where parts begin, against David's taps** (never used in training; eight runs of each recording with the notes shaken by 2 ms):

| Of the changes David tapped | Rules, within 0.35 s | Now | Rules, within 0.8 s | Now |
|---|---|---|---|---|
| 3:34 | 33% | 83% | 100% | 100% |
| 3:45 | 80% | 100% | 100% | 100% |
| 3:54 | 0% | 100% | 80% | 100% |
| 4:01, crooked (the network isn't used) | 46% | 61% | 90% | 100% |
| Unknown 2 | 38% | 72% | 75% | 100% |
| Unknown 1 | 0% | 0% | 0% | 83% |
| **Average** | **33%** | **69%** | **74%** | **97%** |

"Now" includes listening nine times over, below. The network itself was chosen on written tunes, without these. But two later choices were made with them in view: how sure it must be before moving the bars
(anything from 0.7 to 5 gave the same average), and letting each time through a part vote as well as all of them together, which is what mended Unknown 1. **So the next
new recording is the real test.** The first version also looked better than it was: one training run in two put 3:34 a bar out, until the network was shown more of the tune on either side.

**One real tune's chords.** Spotted Pony, from the 4:15 AM recording, against the [Pegram Jam chart](http://www.pegramjam.com/documents/PegramJamChordCharts_v46.pdf), both parts:
89% of half bars right, averaged over three runs with the notes shaken. The rules got 51%, and playing D throughout gets 59%. Its A and B are the other way round, because the recording starts on the second part.

This was first scored against Snake River Reel's chart, the wrong tune, and reported as 98% for one part. The two tunes' chords happen to be alike there. Nothing was chosen using the right
chart, but one part was looked at often while this was being built.

**Live it still fails on this tune.** For the first minute and a half it invents a C part and changes its chords, and that's what a player sees.

**Steadier.** A finished recording is worked out nine times with its notes shaken by up to 6 ms, and the version most of them agree on is kept
(`settle.ts`). It takes two to four seconds on a fast computer, so longer on a phone.

**Live**, replaying the recordings as if they were happening, after the first 45 seconds:

| | Right part, before | Now | Switches now (real ones) |
|---|---|---|---|
| 3:34 | 95% | 99% | 4 (4) |
| 3:45 | 87% | 95% | 5 (4) |
| 3:54 | 93% | 99% | 3 (3) |
| 4:01, crooked | 80% | 83% | 19 (5) |

Changes on 3:45 and 3:54 used to show half a second to a second and a half early. Now it's 0.1 to 0.2 s, apart from one at 0.6 s. The gain in naming came from not guessing which part has begun until
four bars of it have been heard, or it plainly isn't the one expected. How firmly the bars stay put was chosen on these same recordings, so
new ones will do less well.

**Not better:** our made-up tunes. They're random notes that suit a chord, and don't begin and end the way tunes do. Chords there are about where they were, a little lower with a guitar.

## Tried next, not in the app

**Beat This!** (MIT), in place of our beat finding: worse as first plugged in. Within 0.8 s, 47% of tapped changes against 100% for ours, and 53% of Spotted Pony's chords against 89%. Its beats
are very steady on most of these, so how its beats were turned into running notes is the likelier fault. The small version, a tenth the size, did about the same.

**Listening for the bass separately.** A second listen, with what's struck taken out and everything under 260 Hz four times louder, used only for the bass notes: Spotted Pony's chords go from 77% to 90%.
(77% rather than 89% because the sound was brought in another way, so compare only these two.) Using that listen for everything was worse, 50%. One tune, and the best of five variants.

## Knowing a tune again

When a finished recording plainly matches a named one on the same device, the page says "Sounds like …" and links to it (`same-tune.ts`, `sounds-like.tsx`). It
compares beat by beat, in any key, allowing for beats dropped or added. Nothing leaves the phone.

Nine jam recordings were each cut in two, and the second half had to find its own first half (the tune's notes only) among those nine and sixty made-up tunes. The best match was right for
7 of 9. Speaking only when it's sure, it names 6 and is never wrong, though how sure is sure was set on these. The two halves are the same
players in the same minute, so **another night with other players will be harder, and hasn't been tried.** Through the real app
(`tools/explore/same-tune.mjs`): two jams named, both known again, two other tunes left alone.

A library of published tunes would do more, but none could be used here: The Session [forbids processing its data with AI language
tools](https://github.com/adactio/TheSession-data/blob/main/LICENSE.md), and the New Hampshire Country Dance collection's site turns away Anthropic's crawlers. Both are questions a person could put to them.

## Tapping along

On a tune's chart, **Tap along** plays it back with two zones: the top for the "one", the bottom for A, B or C starting. Taps beat
our own bars and parts (`marks.ts`). Each is moved by how late the person taps on the whole, then to the nearest running note, so
a steady delay of more than about 0.06 s at jam speed can't be told from the next note along. One tap can stand for A A.

**Copy marks** gives the raw times as text. They're the answer key for improving the parts: tune on some recordings, and keep
others aside. Taps stay on the device, like the rest of a chart.

## What this rests on

| Step | From |
|---|---|
| Hearing notes | Spotify's Basic Pitch model: Bittner et al., 2022, [A Lightweight Instrument-Agnostic Model for Polyphonic Note Transcription and Multipitch Estimation](https://arxiv.org/abs/2203.09893) |
| Following the pulse | Ellis, 2007, [Beat Tracking by Dynamic Programming](https://hajim.rochester.edu/ece/sites/zduan/teaching/ece472/reading/Ellis_2007.pdf). Ours works on notes, not on sound |
| The smoothest path through the chords | The hidden Markov model approach, as in [Sheh and Ellis, 2003](https://www.ee.columbia.edu/~dpwe/talks/ismir-2003-10.pdf). Our numbers are set by hand, not learned |
| Finding parts by repetition | One of the three families in Paulus, Mueller and Klapuri, 2010, [Audio-Based Music Structure Analysis](https://www.audiolabs-erlangen.com/content/05_fau/professor/00_mueller/03_publications/2010_PaulusMuellerKlapuri_STAR-MusicStructure_ISMIR.pdf) |
| Pooling every time a part comes round | Mauch, Noland and Dixon, 2009, [Using Musical Structure to Enhance Automatic Chord Transcription](https://ir.webis.de/anthology/2009.ismir_conference-2009.36). Known by title and reputation; we haven't read it through |

Ours, with no study behind it: the chords allowed in each mode and their costs, the A A B B and eight-bar expectations, the live
look-ahead, and every number in the code.
