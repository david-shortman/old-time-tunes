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
| A quarter tone off pitch | **0 of 5** | 2 of 5 | 3% | 51% |

- **About one chord in four is wrong on a bare fiddle.** The made-up tunes are woven around their chords, so expect worse.
- **Off-pitch recordings fail,** sometimes while saying "pretty sure". Nothing corrects for tuning yet.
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
