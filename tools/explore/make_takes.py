"""Make test takes with known notes: six fiddle tunes, played the ways a real person would play them.

Run from apps/ott-bp-api:  poetry run python ../../tools/explore/make_takes.py
Writes tools/explore/out/<tune>.<way>.wav and .truth.json (git-ignored). The sound is a synthesizer, so
a take that fails here will fail on a real fiddle; one that passes here still has to pass on a real one.
"""
import json
import os
import random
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
OPEN = {'D': [55, 62, 69, 76], 'A': [57, 64, 69, 76]}  # A tunes are played cross-tuned


def drone(notes, strings, kind):
    """The open strings an old-time player lets ring. Same bow stroke as the tune, so they start together."""
    pick = random.Random(7)
    held = None
    for i, (s, e, p) in enumerate(notes):
        below = [o for o in strings if p - 12 <= o < p]
        above = [o for o in strings if p < o <= p + 12]
        if kind == 'low' and below:
            yield s, e, below[-1], 62
        elif kind == 'high' and above:
            yield s, e, above[0], 62
        elif kind == 'mixed' and pick.random() < 0.5 and (below or above):  # as loud as the tune, now and then
            yield s, e, pick.choice(below[-1:] + above[:1]), 92
        elif kind == 'held' and i % 4 == 0 and below:  # one long bow under four notes
            held = below[-1]
            last = notes[min(i + 3, len(notes) - 1)]
            if all(p2 > held for _, _, p2 in notes[i:i + 4]):
                yield s, last[1], held, 62


def run(*cmd):
    subprocess.run([str(c) for c in cmd], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def melody(abc):
    with tempfile.TemporaryDirectory() as d:
        mid = Path(d) / 'a.mid'
        run('abc2midi', abc, '-o', mid, '-silent')
        notes = sorted((n for i in pretty_midi.PrettyMIDI(str(mid)).instruments for n in i.notes),
                       key=lambda n: n.start)
    return [(n.start, n.end, n.pitch) for n in notes]


def render(notes, wav, drones=()):
    pm = pretty_midi.PrettyMIDI()
    inst = pretty_midi.Instrument(program=40)
    for s, e, p in notes:
        inst.notes.append(pretty_midi.Note(95, p, s, e))
    inst.notes += [pretty_midi.Note(v, p, s, e) for s, e, p, v in drones]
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
    strings = OPEN[KEYS[t][0]]
    for kind in ['low', 'high', 'mixed', 'held']:
        render(slow, wav(f'drone-{kind}'), drone(slow, strings, kind))
        keep(t, f'drone-{kind}', slow, t)
    render(fast, wav('drone-jam'), drone(fast, strings, 'mixed'))
    keep(t, 'drone-jam', fast, t)
    # tuned to itself, not to a tuner: 30 cents sharp
    k = 2 ** (30 / 1200)
    run('ffmpeg', '-y', '-i', wav('slow'), '-af', f'asetrate={int(44100 * k)},aresample=44100', wav('sharp'))
    keep(t, 'sharp', [(s / k, e / k, p) for s, e, p in slow], t)
    # a kitchen: some echo and a steady noise
    run('ffmpeg', '-y', '-i', wav('slow'), '-f', 'lavfi', '-i', f'anoisesrc=c=pink:a=0.02:d={SECONDS + 2}',
        '-filter_complex', '[0]aecho=0.8:0.6:40|90:0.35|0.2[a];[a][1]amix=2:duration=first:normalize=0', wav('kitchen'))
    keep(t, 'kitchen', slow, t)
    # exactly what our own screen asks for: "Say its name, then play."
    i = sorted(KEYS).index(t)
    title = t.replace('-s-', "'s ").replace('-', ' ')
    speak(t, 'named', slow, VOICES[i % len(VOICES)], title)
    speak(t, 'chatty', slow, VOICES[(i + 1) % len(VOICES)], f'Okay. This is {title}, in {KEYS[t][0]}. I got it from my uncle.')


VOICES = ['Samantha', 'Daniel', 'Karen', 'Fred', 'Moira', 'Kathy']


def speak(t, way, slow, voice, words):
    said = OUT / f'{t}.{way}.aiff'
    run('say', '-v', voice, '-o', said, words)
    run('ffmpeg', '-y', '-i', said, '-i', OUT / f'{t}.slow.wav', '-filter_complex',
        '[0]aresample=44100,volume=1.5,apad=pad_dur=0.6[a];[1]aformat=channel_layouts=mono[b];[a][b]concat=n=2:v=0:a=1',
        OUT / f'{t}.{way}.wav')
    gap = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of',
                                         'csv=p=0', str(said)])) + 0.6
    said.unlink()
    keep(t, way, [(s + gap, e + gap, p) for s, e, p in slow], t)


if __name__ == '__main__':
    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir()
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(make, sorted(TUNES.glob('*.abc'))))
    print(len(list(OUT.glob('*.wav'))), 'takes in', OUT)
