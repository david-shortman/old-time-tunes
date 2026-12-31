# Who else does this, and what we can use

Looked up on 31 December 2026. Much of this comes from search results rather than reading each project through, so check a license at its source before relying on it.

## Where we stand

| Job | Best we found | Us |
|---|---|---|
| Name a tune from a recording | [FolkFriend](https://github.com/TomWyllie/folkfriend) (GPL-3.0, runs on the phone, searches The Session), Tunepal, JigRipper, Tune Companion. [One of their makers](https://tunecompanion.com/guides/best-tune-finder-apps) puts them at 30 to 94% on their own test | Only against your own recordings. Theirs know thousands of tunes |
| Chords from a recording | Large trained models such as [ChordFormer](https://arxiv.org/html/2502.11840v1), taught mostly on pop | A small network taught on folk tunes: 78% from the tune alone, on tunes it never saw |
| Chords from a written folk melody | Published results on the same Nottingham tunes run from [about 58](https://archives.ismir.net/ismir2016/paper/000097.pdf) to [84%](https://arxiv.org/pdf/2405.05240), measured in different ways | 78% |
| Finding the beat | [Beat This!](https://github.com/CPJKU/beat_this) (MIT), and a [live version](https://arxiv.org/abs/2611.34277) | Our own rules. Theirs, as first plugged in, did worse |
| Notes from sound | Basic Pitch (Apache-2.0), which we use. [MT3](https://github.com/magenta/mt3) (Apache-2.0) and YourMT3 (GPL-3.0) are much heavier | The same |
| A live chart that finds an unknown tune's parts, bars and chords as it's played | We found none. Others show chords without the tune's shape, or follow a chart you give them | This is what's ours |

Strum Machine has over 1,400 songs with charts, but we found nothing saying it listens.

## Data

| Source | Terms | So |
|---|---|---|
| [Nottingham Music Database](https://abc.sourceforge.net/NMD/), 900 folk tunes with chords | Offered for download, no license stated. Its Ashover set belongs to someone else | Trained on, without Ashover. Not copied here. Ask before selling |
| [The Session](https://github.com/adactio/TheSession-data) | Open, but **no processing with AI language tools**, accessibility aside | Not used. Someone could write and ask |
| New Hampshire Country Dance, 400 tunes with chords | Site turns away Anthropic's crawlers by name | Not used. Same |
| [Henry Reed Collection](https://www.loc.gov/collections/henry-reed-fiddle-tunes/), Library of Congress: 184 recordings, 69 written out | Rights not checked | The best old-time lead |
| [Tap & Fiddle](https://zenodo.org/records/4308731), fiddle tunes with foot taps, and [Hardanger fiddle](https://transactions.ismir.net/articles/10.5334/tismir.139) with every beat marked | Not checked | Could teach a beat finder what a fiddle does |

**Already in this repository:** the six tunes in `apps/ott-bp-api/eval/tunes` came from The Session in October 2026, and tests use them. Whether that fits its terms is
worth deciding.

## Ideas taken

- Matching tunes the way DNA is matched, allowing for gaps (Smith and Waterman, 1981).
- Training on written music that has been roughened, since there's no big set of marked jam recordings.
- Asking several slightly different listens and keeping what they agree on.

## Next, in order

1. **More tapped recordings.** Six is few, and most of tonight's choices were checked against the same ones. Ten new ones would say how good this really is.
2. **Hearing the bass by itself,** which helped on the one tune tried. See key-and-chords.md.
3. **A real library**, by asking The Session or New Hampshire Country Dance, or by collecting jam tunes ourselves.
4. **Beat This!** again, turning its beats into running notes more carefully.
5. **Learning from taps.** Once there are a few dozen tapped recordings, they can train the networks directly.
