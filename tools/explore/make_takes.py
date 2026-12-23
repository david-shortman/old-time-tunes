"""Make test takes with known notes: six fiddle tunes, played the ways a real person would play them.

Run from apps/ott-bp-api:  poetry run python ../../tools/explore/make_takes.py
Writes tools/explore/out/<tune>.<way>.wav and .truth.json (git-ignored). The sound is a synthesizer, so
a take that fails here will fail on a real fiddle; one that passes here still has to pass on a real one.
"""
import json
import os
import shutil
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pretty_midi

ROOT = Path(__file__).resolve().parents[2]
TUNES = ROOT / 'apps/ott-bp-api/eval/tunes'
OUT = Path(__file__).resolve().parent / 'out'
FONT = os.path.join(os.path.dirname(pretty_midi.__file__), 'TimGM6mb.sf2')
SECONDS = 24  # enough for both parts of most tunes, short enough to run them all
KEYS = {  # what a player would say
    'angeline-the-baker': 'D major', 'boil-the-cabbage-down': 'D major', 'cripple-creek': 'A major',
    'old-joe-clark': 'A modal', 'shady-grove': 'A modal', 'soldier-s-joy': 'D major',
}
OPEN = [55, 62, 69, 76]


def run(*cmd):
    subprocess.run([str(c) for c in cmd], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def melody(abc):
    with tempfile.TemporaryDirectory() as d:
        mid = Path(d) / 'a.mid'
        run('abc2midi', abc, '-o', mid, '-silent')
        notes = sorted((n for i in pretty_midi.PrettyMIDI(str(mid)).instruments for n in i.notes),
                       key=lambda n: n.start)
    return [(n.start, n.end, n.pitch) for n in notes]


def render(notes, wav, drones=False):
    """drones: the next open string rings along quietly, as old-time players do."""
    pm = pretty_midi.PrettyMIDI()
    inst = pretty_midi.Instrument(program=40)
    for s, e, p in notes:
        inst.notes.append(pretty_midi.Note(95, p, s, e))
        if drones:
            below = [o for o in OPEN if p - 12 <= o < p]
            if below:
                inst.notes.append(pretty_midi.Note(62, below[-1], s, e))
    pm.instruments.append(inst)
    with tempfile.TemporaryDirectory() as d:
        mid = Path(d) / 'a.mid'
        pm.write(str(mid))
        run('fluidsynth', '-ni', '-g', '0.8', '-r', '44100', '-F', wav, FONT, mid)


def keep(name, way, notes, tune):
    (OUT / f'{name}.{way}.truth.json').write_text(json.dumps({
        'tune': tune, 'way': way, 'key': KEYS[tune],
        'notes': [{'start': round(s, 4), 'end': round(e, 4), 'pitch': p} for s, e, p in notes]}))


def make(abc):
    t = abc.stem
    slow = [(s, e, p) for s, e, p in melody(abc) if e <= SECONDS]
    wav = lambda way: OUT / f'{t}.{way}.wav'
    render(slow, wav('slow'))
    keep(t, 'slow', slow, t)
    # the corpus is at a teaching pace; a jam is about twice that
    fast = [(s / 2.1, e / 2.1, p) for s, e, p in melody(abc) if e <= SECONDS * 2.1]
    render(fast, wav('jam'))
    keep(t, 'jam', fast, t)
    render(slow, wav('drones'), drones=True)
    keep(t, 'drones', slow, t)
    # tuned to itself, not to a tuner: 30 cents sharp
    k = 2 ** (30 / 1200)
    run('ffmpeg', '-y', '-i', wav('slow'), '-af', f'asetrate={int(44100 * k)},aresample=44100', wav('sharp'))
    keep(t, 'sharp', [(s / k, e / k, p) for s, e, p in slow], t)
    # a kitchen: some echo and a steady noise
    run('ffmpeg', '-y', '-i', wav('slow'), '-f', 'lavfi', '-i', f'anoisesrc=c=pink:a=0.02:d={SECONDS + 2}',
        '-filter_complex', '[0]aecho=0.8:0.6:40|90:0.35|0.2[a];[a][1]amix=2:duration=first:normalize=0', wav('kitchen'))
    keep(t, 'kitchen', slow, t)
    # exactly what our own screen asks for: "Say its name, then play."
    said = OUT / f'{t}.said.aiff'
    run('say', '-o', said, t.replace('-s-', "'s ").replace('-', ' '))
    run('ffmpeg', '-y', '-i', said, '-i', wav('slow'), '-filter_complex',
        '[0]aresample=44100,apad=pad_dur=0.8[a];[1]aformat=channel_layouts=mono[b];[a][b]concat=n=2:v=0:a=1', wav('named'))
    gap = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of',
                                         'csv=p=0', str(said)])) + 0.8
    said.unlink()
    keep(t, 'named', [(s + gap, e + gap, p) for s, e, p in slow], t)


if __name__ == '__main__':
    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir()
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(make, sorted(TUNES.glob('*.abc'))))
    print(len(list(OUT.glob('*.wav'))), 'takes in', OUT)
