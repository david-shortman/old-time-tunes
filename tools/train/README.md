# Training the two small networks

They say where a part of a tune begins, and which chords belong under it. The app runs them from
`libs/react/playback/src/lib/tune-sense-weights.ts`. What they changed, and how they were tested, is in
[docs/key-and-chords.md](../../docs/key-and-chords.md).

The tunes aren't in this repository. They're the [Nottingham Music Database](https://abc.sourceforge.net/NMD/): save each list there, except
the Ashover collection (someone else holds its rights), as an `.abc` file in one folder.

```sh
python3 -m venv v && v/bin/pip install torch numpy
export TUNES=/path/to/that/folder
v/bin/python chords.py 0      # score on a fifth of the tunes it wasn't shown; also 1 to 4
v/bin/python starts.py 0
v/bin/python chords.py 20     # the real thing, on all of them: a few minutes each
v/bin/python starts.py 11
v/bin/python pack.py && npx prettier --write ../../libs/react/playback/src/lib/tune-sense-weights.ts
```

After training again, run the specs and `tools/explore/chords.mjs`: the scores here are on written tunes, and it's recordings that count.
