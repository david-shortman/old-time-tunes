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
