"""Muzyka w launcherze – the launcher's own music and button sounds, composed and synthesised here from nothing (no
samples, no recordings, nothing downloaded), like the trailers' soundtracks in tools/film/audio*.py:

    ambient.ogg  a calm, warm loop for the launcher window: D major at 76 BPM, 24 bars (≈ 76 s) – soft pads of
                 detuned saws through a slow low-pass, a round sub bass, a music-box arpeggio, a bell now and then
                 and a quiet crackle of embers (the forge of the hammer). Made to loop without a seam: the reverb's
                 tail that runs past the end is laid over the start.
    click.ogg    a soft wooden tick for a click
    hover.ogg    an even quieter, higher tick for pointing at the big buttons
    notify.ogg   a short, bright two-note chime for the note over the game („Znajomy wszedł do gry”, overlaynote.js)

    python3 scripts/gen-sounds.py            → src/renderer/assets/audio/*.ogg (needs numpy, scipy, pyloudnorm, ffmpeg)
    python3 scripts/gen-sounds.py notify     → only notify.ogg (the others stay as they are)

The same seed always gives the same sounds. The music is mastered quiet (about -18 LUFS, peak below -3 dBTP): the
launcher plays it at a low volume under everything else.
"""
import os
import shutil
import subprocess
import sys
import tempfile
import wave

import numpy as np
from scipy import signal

SR = 48000
BPM = 76
BEAT = 60 / BPM
BAR = 4 * BEAT
BARS = 24
LOOP = BARS * BAR
TAIL = 6.0  # rendered past the loop's end and laid over its start
rng = np.random.default_rng(1204)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'renderer', 'assets', 'audio')


def note(n):
    return 440.0 * 2 ** ((n - 69) / 12)


def t_axis(dur):
    return np.arange(int(round(dur * SR))) / SR


def biquad(kind, f, q=0.707):
    w = 2 * np.pi * min(f, SR * 0.45) / SR
    a = np.sin(w) / (2 * q)
    c = np.cos(w)
    if kind == 'lp':
        b = [(1 - c) / 2, 1 - c, (1 - c) / 2]
    elif kind == 'hp':
        b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]
    else:
        b = [a, 0, -a]
    den = [1 + a, -2 * c, 1 - a]
    return np.array(b) / den[0], np.array(den) / den[0]


def filt(x, kind, f, q=0.707, order=1):
    b, a = biquad(kind, f, q)
    for _ in range(order):
        x = signal.lfilter(b, a, x, axis=0)
    return x


def sweep_lp(x, freqs, q=0.8, block=64):
    """A low-pass whose cutoff moves (freqs: Hz per sample)."""
    out = np.empty_like(x)
    zi = np.zeros(2)
    for i in range(0, len(x), block):
        b, a = biquad('lp', float(freqs[min(i + block // 2, len(x) - 1)]), q)
        out[i:i + block], zi = signal.lfilter(b, a, x[i:i + block], zi=zi)
    return out


def saw(freq, dur, phase=0.0):
    """A band-limited saw (PolyBLEP)."""
    n = int(round(dur * SR))
    f = np.broadcast_to(np.asarray(freq, float), (n,))
    dt = f / SR
    ph = (phase + np.cumsum(dt)) % 1.0
    y = 2 * ph - 1
    m = ph < dt
    tt = ph[m] / dt[m]
    y[m] -= tt + tt - tt * tt - 1
    m = ph > 1 - dt
    tt = (ph[m] - 1) / dt[m]
    y[m] -= tt * tt + tt + tt + 1
    return y


def place(buf, x, t, gain=1.0, pan=0.0):
    i = int(round(t * SR))
    if i >= len(buf) or len(x) == 0:
        return
    x = x[: len(buf) - i]
    if x.ndim == 1:
        l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        buf[i:i + len(x), 0] += x * gain * l * 1.4142
        buf[i:i + len(x), 1] += x * gain * r * 1.4142
    else:
        buf[i:i + len(x)] += x * gain


def reverb_ir(dur, tau, lo=200, hi=6000, seed=3):
    r = np.random.default_rng(seed)
    n = int(dur * SR)
    ir = r.standard_normal((n, 2)) * np.exp(-np.arange(n) / (tau * SR))[:, None]
    ir = filt(filt(ir, 'hp', lo), 'lp', hi)
    ir[: int(0.01 * SR)] *= np.linspace(0, 1, int(0.01 * SR))[:, None]
    return ir / np.sqrt((ir ** 2).sum())


def convolve(x, ir):
    return np.stack([signal.fftconvolve(x[:, c], ir[:, c])[: len(x)] for c in range(2)], axis=1)


# ───────────────────────────── voices ─────────────────────────────


def pad(tones, dur, bright=1.0):
    """A warm analog pad: three detuned saws per note, slow attack and release, a low-pass that breathes."""
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for k, m in enumerate(tones):
        f = note(m)
        for side, cents in ((0, (-9, 2)), (1, (-2, 9))):
            x = sum(saw(f * 2 ** (c / 1200), dur, rng.random()) for c in cents) / len(cents)
            out[:, side] += x
    wob = 0.5 + 0.5 * np.sin(2 * np.pi * t / (dur * 1.0) - np.pi / 2)
    cut = (650 + 900 * bright * wob)
    out = np.stack([sweep_lp(out[:, c], cut, q=0.7) for c in (0, 1)], axis=1)
    env = np.minimum(1, t / 1.6) * np.clip((dur - t) / 1.8, 0, 1)
    return filt(out * env[:, None] / len(tones), 'hp', 90)


def sub(midi, dur):
    t = t_axis(dur)
    f = note(midi)
    x = np.sin(2 * np.pi * f * t) + 0.18 * np.sin(4 * np.pi * f * t)
    return x * np.minimum(1, t / 0.4) * np.clip((dur - t) / 0.6, 0, 1)


def musicbox(midi, dur=2.4, level=1.0):
    """A soft music-box / kalimba pluck: a sine with a few inharmonic partials and a felt-soft attack."""
    t = t_axis(dur)
    f = note(midi)
    x = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.9)
    x += 0.35 * np.sin(2 * np.pi * f * 2.01 * t) * np.exp(-t / 0.35)
    x += 0.12 * np.sin(2 * np.pi * f * 4.17 * t) * np.exp(-t / 0.12)
    x *= np.minimum(1, t / 0.006)
    return filt(x * level, 'lp', 5200)


def bell(midi, dur=4.5):
    """A distant warm bell (a few inharmonic partials, long decay) – the anvil heard from far away."""
    t = t_axis(dur)
    f = note(midi)
    parts = ((1, 1.0, 2.2), (2.0, 0.45, 1.4), (2.76, 0.3, 0.9), (5.4, 0.12, 0.4), (8.9, 0.05, 0.2))
    x = sum(a * np.sin(2 * np.pi * f * p * t) * np.exp(-t / d) for p, a, d in parts)
    return filt(x * np.minimum(1, t / 0.004), 'lp', 6000)


def embers(dur):
    """The quiet crackle of a forge: sparse little pops and a breath of warm noise."""
    n = int(round(dur * SR))
    out = np.zeros((n, 2))
    breath = filt(filt(rng.standard_normal((n, 2)), 'lp', 900), 'hp', 120) * 0.05
    out += breath * (0.6 + 0.4 * np.sin(2 * np.pi * np.arange(n)[:, None] / SR / 9.0))
    count = int(dur * 2.2)
    for _ in range(count):
        i = rng.integers(0, max(1, n - 2000))
        ln = int(rng.uniform(0.002, 0.009) * SR)
        pop = filt(rng.standard_normal(ln), 'bp', rng.uniform(1800, 5200), 1.2) * np.exp(-np.arange(ln) / (ln / 4))
        pan = rng.uniform(-0.8, 0.8)
        g = rng.uniform(0.05, 0.22)
        out[i:i + ln, 0] += pop * g * (1 - pan) / 2
        out[i:i + ln, 1] += pop * g * (1 + pan) / 2
    return out


# ───────────────────────────── the piece ─────────────────────────────
# D major: Dmaj9 – Bm9 – Gmaj7(#11 colour) – Asus2/A, two bars each; three rounds, the arpeggio grows and settles.
D2, A2, B1, G1, A1 = 38, 45, 35, 31, 33
CHORDS = [
    (D2, [62, 66, 69, 73, 76]),   # Dmaj9: D F# A C# E
    (B1, [59, 62, 66, 69, 73]),   # Bm9:   B D F# A C#
    (G1, [55, 59, 62, 66, 69]),   # Gmaj9: G B D F# A
    (A1, [57, 61, 64, 69, 71]),   # Asus2/A6: A C# E A B
]
# the arpeggio per two bars (eighth notes): indexes into the chord, None = rest
ARP = {
    'soft': [0, None, 2, None, 4, None, 3, None, 1, None, 2, None, None, None, None, None],
    'full': [0, 2, 4, 2, 3, 4, 1, 2, 0, 2, 4, 3, 2, None, 1, None],
    'calm': [4, None, None, 2, None, None, 3, None, None, 1, None, None, 0, None, None, None],
}
ROUNDS = ['soft', 'full', 'calm']


PRE = 1.0  # rendered before the loop's start (the first pad fades in early) and laid over its end


def build():
    total = PRE + LOOP + TAIL
    n = int(round(total * SR))
    dry = np.zeros((n, 2))
    wet_send = np.zeros((n, 2))
    for r, style in enumerate(ROUNDS):
        for c, (root, tones) in enumerate(CHORDS):
            start = PRE + (r * 8 + c * 2) * BAR
            # the pad overlaps the next chord a little (its release), the next one fades in under it
            p = pad(tones[:4], 2 * BAR + 1.6, bright=0.8 + 0.25 * (style == 'full'))
            place(dry, p, start - 0.4, 0.55)
            place(wet_send, p, start - 0.4, 0.35)
            place(dry, filt(sub(root, 2 * BAR + 0.4), 'hp', 40), start, 0.16)
            for step, idx in enumerate(ARP[style]):
                if idx is None:
                    continue
                m = tones[idx] + 12
                hum = rng.uniform(-0.012, 0.012)  # a human hand: never exactly on the grid
                level = 0.3 if style != 'calm' else 0.25
                pan = (idx - 2) * 0.22
                x = musicbox(m, 2.2, level * rng.uniform(0.82, 1.0))
                place(dry, x, start + step * BEAT / 2 + hum, 1.0, pan)
                place(wet_send, x, start + step * BEAT / 2 + hum, 0.9, pan)
            if c == 0:
                b = bell(tones[0] + 12 if r != 1 else tones[2] + 12)
                place(wet_send, b, start + 0.02, 0.10, -0.3 + 0.3 * r)
                place(dry, b, start + 0.02, 0.05, -0.3 + 0.3 * r)
    dry += embers(total) * 0.9
    room = convolve(wet_send, reverb_ir(5.0, 1.4))
    mix = dry + room * 0.9
    # the loop, folded like a circle: what runs past the end goes over the start, what came before the start over the end
    a = int(round(PRE * SR))
    b = a + int(round(LOOP * SR))
    out = mix[a:b].copy()
    tail = mix[b:]
    out[: len(tail)] += tail
    out[len(out) - a:] += mix[:a]
    return out


def master(mix, target_lufs, ceiling_db, breath=True):
    import pyloudnorm as pyln

    # the high-pass runs round the circle: started on the loop's last seconds, so its first samples continue the end
    lead = int(2 * SR)
    mix = filt(np.concatenate([mix[-lead:], mix]), 'hp', 30, order=2)[lead:]
    if breath:
        # A breath at the loop point: the music thins out in its last second and a half and comes back over the first
        # second. The browser's own loop may leave a few milliseconds of silence there – heard as nothing at this level.
        t = np.arange(len(mix)) / SR
        env = np.minimum(1, t / 1.0) ** 2 * np.minimum(1, (len(mix) / SR - t) / 1.5) ** 2
        mix = mix * (0.03 + 0.97 * env)[:, None]
    meter = pyln.Meter(SR)
    ceiling = 10 ** (ceiling_db / 20)
    for _ in range(4):
        mix = mix * 10 ** ((target_lufs - meter.integrated_loudness(mix)) / 20)
        peak = np.abs(signal.resample_poly(mix, 4, 1, axis=0)).max()
        if peak > ceiling:
            mix = np.tanh(mix / ceiling * 0.9) * ceiling / np.tanh(0.9) * 0.98
    return np.clip(mix, -ceiling, ceiling)


def click_sound():
    """A soft wooden tick: a short felt-damped knock and a small high glint."""
    t = t_axis(0.07)
    body = np.sin(2 * np.pi * (520 + 380 * np.exp(-t / 0.004)) * t) * np.exp(-t / 0.012)
    glint = np.sin(2 * np.pi * 2350 * t) * np.exp(-t / 0.006) * 0.35
    nz = filt(rng.standard_normal(len(t)), 'bp', 3200, 1.4) * np.exp(-t / 0.0025) * 0.5
    x = (body + glint + nz) * np.minimum(1, t / 0.0008)
    x = filt(x, 'hp', 160)
    return np.stack([x, x], axis=1)


def hover_sound():
    """An even softer, higher tick for pointing at a button."""
    t = t_axis(0.045)
    x = np.sin(2 * np.pi * (1500 + 500 * np.exp(-t / 0.003)) * t) * np.exp(-t / 0.007) * 0.8
    x += filt(rng.standard_normal(len(t)), 'bp', 5200, 1.5) * np.exp(-t / 0.0018) * 0.25
    x = filt(x * np.minimum(1, t / 0.001), 'hp', 400)
    return np.stack([x * 0.95, x], axis=1)


def notify_sound():
    """Two music-box notes going up (B5 → E6) with a little bell under the second: friendly, short, heard over a game."""
    out = np.zeros((int(SR * 1.3), 2))
    place(out, musicbox(83, 1.0, 0.9), 0.0, 1.0, -0.15)
    place(out, musicbox(88, 1.1, 1.0), 0.13, 1.0, 0.15)
    place(out, bell(88, 1.1) * 0.25, 0.13, 1.0, 0.0)
    fade = np.clip((len(out) - np.arange(len(out))) / (SR * 0.25), 0, 1)
    return out * fade[:, None]


def normalize_peak(x, db):
    return x / np.abs(x).max() * 10 ** (db / 20)


def write_wav(file, x):
    data = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with wave.open(file, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


def to_ogg(wav, ogg, quality, mono=False):
    args = ['ffmpeg', '-v', 'error', '-y', '-i', wav, '-map_metadata', '-1', '-c:a', 'libvorbis', '-q:a', str(quality)]
    if mono:
        args += ['-ac', '1']
    subprocess.run(args + ['-fflags', '+bitexact', '-flags:a', '+bitexact', ogg], check=True)


def write_notify(tmp):
    write_wav(os.path.join(tmp, 'notify.wav'), normalize_peak(notify_sound(), -8))
    to_ogg(os.path.join(tmp, 'notify.wav'), os.path.join(OUT, 'notify.ogg'), 4)


def main():
    if not shutil.which('ffmpeg'):
        sys.exit('ffmpeg is needed to write the OGG files')
    os.makedirs(OUT, exist_ok=True)
    if sys.argv[1:] == ['notify']:
        with tempfile.TemporaryDirectory() as tmp:
            write_notify(tmp)
        print(f"notify.ogg: {os.path.getsize(os.path.join(OUT, 'notify.ogg')) / 1024:.0f} KB")
        return
    with tempfile.TemporaryDirectory() as tmp:
        write_notify(tmp)
        music = master(build(), -18.0, -3.0)
        write_wav(os.path.join(tmp, 'ambient.wav'), music)
        to_ogg(os.path.join(tmp, 'ambient.wav'), os.path.join(OUT, 'ambient.ogg'), 1)
        write_wav(os.path.join(tmp, 'click.wav'), normalize_peak(click_sound(), -6))
        to_ogg(os.path.join(tmp, 'click.wav'), os.path.join(OUT, 'click.ogg'), 4, mono=True)
        write_wav(os.path.join(tmp, 'hover.wav'), normalize_peak(hover_sound(), -12))
        to_ogg(os.path.join(tmp, 'hover.wav'), os.path.join(OUT, 'hover.ogg'), 4, mono=True)
    total = 0
    for name in ('ambient.ogg', 'click.ogg', 'hover.ogg', 'notify.ogg'):
        size = os.path.getsize(os.path.join(OUT, name))
        total += size
        print(f'{name}: {size / 1024:.0f} KB')
    print(f'together {total / 1024:.0f} KB, loop {LOOP:.1f} s')


if __name__ == '__main__':
    main()
