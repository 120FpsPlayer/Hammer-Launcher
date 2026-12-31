"""„Montaż” – three short loops of our own music to lay under a clip, composed and synthesised here from nothing (no samples, no recordings,
nothing downloaded; the voices of gen-sounds.py):

    kuznia.ogg   „Kuźnia”: hard and heavy – 140 BPM in half time, a sliding 808, dark stabs, an anvil on the third beat (8 bars)
    neon.ogg     „Neon”: synthwave – 112 BPM, a galloping bass, an arpeggio, a wide snare (8 bars)
    luz.ogg      „Luz”: calm – 84 BPM, soft pads and a music box over a slow, dusty beat (4 bars)

    python3 scripts/gen-loops.py [name …]   → src/renderer/assets/audio/clips/*.ogg (needs numpy, scipy, pyloudnorm, ffmpeg)

Each goes round without a seam: what rings past the end lies over the start. Their lengths in seconds stand in js/clipsound.js (LOOP_SECONDS).
"""
import importlib.util
import os
import subprocess
import sys
import tempfile
import wave

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('sounds', os.path.join(HERE, 'gen-sounds.py'))
S = importlib.util.module_from_spec(spec)
spec.loader.exec_module(S)
SR, note, filt, saw, place, pad, musicbox, bell = S.SR, S.note, S.filt, S.saw, S.place, S.pad, S.musicbox, S.bell
OUT = os.path.join(HERE, '..', 'src', 'renderer', 'assets', 'audio', 'clips')
rng = np.random.default_rng(2112)
TAIL = 4.0


def t_axis(d):
    return np.arange(int(round(d * SR))) / SR


def kick(punch=1.0, low=46):
    t = t_axis(0.42)
    f = low + 150 * np.exp(-t / 0.028)
    return np.tanh(1.8 * punch * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.16)) + 0.25 * filt(rng.standard_normal(len(t)), 'hp', 3000) * np.exp(-t / 0.004)


def snare(wide=0.5, tone=190, tail=0.13):
    t = t_axis(0.5)
    n = filt(filt(rng.standard_normal((len(t), 2)), 'hp', 900), 'lp', 9000) * np.exp(-t / tail)[:, None]
    body = np.sin(2 * np.pi * (tone + 60 * np.exp(-t / 0.02)) * t) * np.exp(-t / 0.07)
    mid = n.mean(axis=1, keepdims=True)
    return 0.55 * (mid + (n - mid) * wide * 2) + 0.6 * body[:, None]


def hat(d=0.035, level=1.0):
    t = t_axis(d * 6)
    return filt(rng.standard_normal(len(t)), 'hp', 7500, order=2) * np.exp(-t / d) * level


def eight08(m, dur, to=None):
    t = t_axis(dur)
    f = np.full(len(t), note(m))
    if to is not None:  # the slide into the next note
        k = np.clip((t - dur * 0.62) / (dur * 0.25), 0, 1)
        f = note(m) * (note(to) / note(m)) ** (k * k * (3 - 2 * k))
    x = np.sin(2 * np.pi * np.cumsum(f * (1 + 1.6 * np.exp(-t / 0.018))) / SR)
    x = np.tanh(2.6 * x * np.exp(-t / 0.9)) * np.minimum(1, t / 0.003) * np.clip((dur - t) / 0.05, 0, 1)
    return filt(x, 'lp', 1500)


def stab(tones, dur, cut=1900, slow=0.01):
    t = t_axis(dur)
    out = np.zeros((len(t), 2))
    for m in tones:
        for side, cents in ((0, -8), (1, 8)):
            out[:, side] += saw(note(m) * 2 ** (cents / 1200), dur, rng.random()) + 0.6 * saw(note(m - 12) * 2 ** (-cents / 1500), dur, rng.random())
    env = np.minimum(1, t / slow) * np.exp(-t / (dur * 0.42)) * np.clip((dur - t) / 0.03, 0, 1)
    return np.stack([S.sweep_lp(out[:, c], 260 + cut * np.exp(-t / (dur * 0.3)), q=1.1) for c in (0, 1)], axis=1) * env[:, None] / len(tones)


def anvil():
    t = t_axis(1.6)
    parts = ((1, 1, 0.5), (1.51, .7, .4), (2.32, .6, .3), (3.87, .5, .16), (5.13, .35, .1), (7.9, .2, .05))
    return sum(a * np.sin(2 * np.pi * 760 * p * t) * np.exp(-t / d) for p, a, d in parts) * np.minimum(1, t / 0.001) + 0.8 * filt(rng.standard_normal(len(t)), 'hp', 4000) * np.exp(-t / 0.006)


def kuznia():
    beat = 60 / 140
    bars = 8
    n = int((bars * 4 * beat + TAIL) * SR)
    dry, wet = np.zeros((n, 2)), np.zeros((n, 2))
    roots = [26, 26, 22, 24, 26, 26, 29, 25]  # D  D  Bb C  D  D  F  C#
    for b, r in enumerate(roots):
        at = b * 4 * beat
        nxt = roots[(b + 1) % bars]
        for step, dur, slide in ((0, 1.4, None), (1.5, 0.9, None), (2.75, 1.2, nxt)):
            place(dry, eight08(r + 12, dur * beat, slide and slide + 12), at + step * beat, 0.62)
        for step in (0, 1.5, 2.75) + ((3.5,) if b % 2 else ()):
            place(dry, kick(1.2), at + step * beat, 0.7)
        place(dry, snare(0.6, 180), at + 2 * beat, 0.75)
        place(wet, snare(0.6, 180), at + 2 * beat, 0.3)
        if b % 2 == 0:
            place(wet, anvil(), at + 2 * beat, 0.16, 0.25)
            place(dry, anvil(), at + 2 * beat, 0.07, 0.25)
        for h in range(16):
            roll = b in (3, 7) and h >= 12
            for k in range(3 if roll else 1):
                place(dry, hat(0.02 if h % 4 else 0.03, 0.9 if h % 2 == 0 else 0.55), at + (h / 4 + k / 12) * beat, 0.16, -0.25 + 0.5 * (h % 2))
        minor = [r + 24, r + 24 + (4 if r in (22, 24, 29) else 3), r + 31, r + 36]
        for step, d in ((0, 1.6), (1.5, 0.7), (2.25, 0.6)):
            x = stab(minor, d * beat, 2100)
            place(dry, x, at + step * beat, 0.34)
            place(wet, x, at + step * beat, 0.3)
        for i, m in enumerate((12, 7, 3, 7) if r not in (22, 24, 29) else (12, 7, 4, 7)):
            x = bell(r + 36 + m, 1.6)
            place(dry, x, at + (2.5 + i * 0.375) * beat, 0.07, -0.4 + i * 0.27)
            place(wet, x, at + (2.5 + i * 0.375) * beat, 0.12, 0.4 - i * 0.27)
    return dry + S.convolve(wet, S.reverb_ir(2.6, 0.6, lo=300)) * 0.55, bars * 4 * beat


def neon():
    beat = 60 / 112
    bars = 8
    n = int((bars * 4 * beat + TAIL) * SR)
    dry, wet, bass = np.zeros((n, 2)), np.zeros((n, 2)), np.zeros((n, 2))
    chords = [(33, (57, 60, 64, 69)), (33, (57, 60, 64, 71)), (29, (53, 57, 60, 69)), (29, (53, 57, 60, 67)), (36, (55, 60, 64, 67)), (36, (55, 60, 64, 72)), (31, (55, 59, 62, 67)), (31, (55, 59, 62, 74))]
    duck = np.ones(n)
    for b, (r, tones) in enumerate(chords):
        at = b * 4 * beat
        for q in range(4):
            place(dry, kick(1.0, 50), at + q * beat, 0.62)
            i = int((at + q * beat) * SR)
            m = int(0.3 * SR)
            duck[i:i + m] = np.minimum(duck[i:i + m], 0.25 + 0.75 * np.linspace(0, 1, m) ** 0.8)
            if q % 2:
                place(dry, snare(0.9, 200, 0.16), at + q * beat, 0.6)
                place(wet, snare(0.9, 200, 0.16), at + q * beat, 0.5)
            for k in (0.25, 0.5, 0.75):
                place(dry, hat(0.022, 1 if k == 0.5 else 0.6), at + (q + k) * beat, 0.14, 0.2)
                place(bass, S.sweep_lp(saw(note(r + 12), beat * 0.24, rng.random()), np.full(int(round(beat * 0.24 * SR)), 620.0), q=1.2) * np.clip(np.linspace(6, 0, int(round(beat * 0.24 * SR))), 0, 1), at + (q + k) * beat, 0.42)
            place(bass, S.sub(r + 12, beat * 0.9), at + q * beat, 0.3)
        p = pad(tones, 4 * beat + 0.5, 1.2)
        place(bass, p, at, 0.4)
        place(wet, p, at, 0.2)
        for s in range(16):
            m = tones[[0, 2, 1, 3, 2, 3, 1, 2][s % 8]] + 12
            x = stab([m], beat * 0.4, 3400, 0.003)
            place(dry, x, at + s * beat / 4, 0.2 + 0.05 * (s % 4 == 0))
            place(wet, x, at + s * beat / 4, 0.22)
    return dry + bass * duck[:, None] + S.convolve(wet, S.reverb_ir(2.4, 0.7, lo=250, hi=8000)) * 0.6, bars * 4 * beat


def luz():
    beat = 60 / 84
    bars = 4
    n = int((bars * 4 * beat + TAIL) * SR)
    dry, wet = np.zeros((n, 2)), np.zeros((n, 2))
    chords = [(41, (60, 64, 67, 72)), (40, (59, 64, 67, 71)), (38, (57, 60, 65, 69)), (43, (59, 62, 65, 71))]
    swing = 0.09 * beat
    for b, (r, tones) in enumerate(chords):
        at = b * 4 * beat
        p = pad(tones, 4 * beat + 1.2, 0.7)
        place(dry, p, at, 0.5)
        place(wet, p, at, 0.3)
        place(dry, S.sub(r, 1.8 * beat), at, 0.34)
        place(dry, S.sub(r + 7 if b % 2 else r, 1.3 * beat), at + 2.5 * beat + swing, 0.28)
        for s in (0, 2.5 + swing / beat):
            place(dry, filt(kick(0.7, 44), 'lp', 2500), at + s * beat, 0.55)
        for s in (1, 3):
            place(dry, filt(snare(0.4, 210, 0.08), 'lp', 5200), at + s * beat + 0.012, 0.42)
            place(wet, snare(0.4, 210, 0.08), at + s * beat, 0.12)
        for h in range(8):
            place(dry, hat(0.02, 0.8 if h % 2 else 0.5), max(0, at + h * beat / 2 + (swing if h % 2 else 0) + rng.uniform(-0.006, 0.006)), 0.1, 0.3)
        tune = [(0, 3), (0.75, 2), (1.5, 1), (2, 2), (3, 3), (3.5, 1)] if b % 2 == 0 else [(0.5, 2), (1, 3), (2.25, 1), (3, 0)]
        for step, i in tune:
            x = musicbox(tones[i] + 12, 2.0, rng.uniform(0.8, 1))
            place(dry, x, max(0, at + step * beat + rng.uniform(-0.01, 0.01)), 0.24, -0.3 + 0.2 * i)
            place(wet, x, at + step * beat, 0.3, 0.3 - 0.2 * i)
    dust = filt(filt(rng.standard_normal((n, 2)), 'hp', 1500), 'lp', 6000) * 0.006
    return filt(dry, 'lp', 9000) + dust + S.convolve(wet, S.reverb_ir(3, 0.9)) * 0.6, bars * 4 * beat


def master(x, lufs, ceiling_db=-1.5):
    import pyloudnorm as pyln
    lead = int(2 * SR)
    x = filt(np.concatenate([x[-lead:], x]), 'hp', 32, order=2)[lead:]
    meter = pyln.Meter(SR)
    top = 10 ** (ceiling_db / 20)
    for _ in range(4):
        x = x * 10 ** ((lufs - meter.integrated_loudness(np.concatenate([x, x]))) / 20)
        a = np.abs(x)
        knee = top * 0.7
        x = np.where(a > knee, np.sign(x) * (knee + (top - knee) * np.tanh((a - knee) / (top - knee))), x)
    return x


def write(name, make):
    x, length = make()
    n = int(round(length * SR))
    out = x[:n].copy()
    tail = x[n:n + n]
    out[:len(tail)] += tail
    out = master(out, -15)
    os.makedirs(OUT, exist_ok=True)
    with tempfile.TemporaryDirectory() as d:
        f = os.path.join(d, 'x.wav')
        with wave.open(f, 'wb') as w:
            w.setnchannels(2)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes((np.clip(out, -1, 1) * 32767).astype('<i2').tobytes())
        target = os.path.join(OUT, f'{name}.ogg')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f, '-c:a', 'libvorbis', '-q:a', '4', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-map_metadata', '-1', target], check=True)
    print(name, f'{n / SR:.6f} s', os.path.getsize(target) // 1024, 'KB', 'peak', round(float(np.abs(out).max()), 3), 'seam', round(float(np.abs(out[0] - out[-1]).max()), 4))


if __name__ == '__main__':
    for key in sys.argv[1:] or ['kuznia', 'neon', 'luz']:
        write(key, {'kuznia': kuznia, 'neon': neon, 'luz': luz}[key])
