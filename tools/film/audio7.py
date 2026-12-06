"""TikTok #7 „KONIEC NUDY”: the soundtrack, composed and synthesised here from nothing (no samples, no outside
sounds). The drum & bass of TikTok #4 (its building blocks, unchanged) re-arranged for the longer timeline of
film7.js and moved up to G minor: 171.43 BPM (one beat = 21 frames at 60 fps), 14 bars = 19.6 s.

    python3 audio7.py [out.wav]         → work/audio/track7.wav (48 kHz stereo), about -14 LUFS, peak <= -1 dBTP

The grid is the one of render/film7.js: glass at beat 2 of bar 0, montage bars 1–6, recap bar 7 (a hit on every
half beat), build-up bar 8, title hit bar 9, end card bars 10–13, the loop from the last two beats. Change both.
"""
import os
import sys

import numpy as np
from scipy import signal

SR = 48000
BEAT = 0.35
BAR = 4 * BEAT
S16 = BEAT / 4
BARS = 14
TOTAL = BARS * BAR
N = int(round(TOTAL * SR))
rng = np.random.default_rng(707)
KEY = 2  # everything two semitones up from #4: G minor

HIT1 = 1 * BEAT          # the hammer breaks the glass
DROP = 1 * BAR           # the montage starts
BUILD = 8 * BAR          # the build-up bar
HIT2 = 9 * BAR           # the title hit
OUTRO = 10 * BAR          # the end card
LOOP_PREP = TOTAL - 2 * BEAT  # the cut back to the hook


def at(bar, step=0.0):
    return bar * BAR + step * S16


def note(n):
    """MIDI note number → Hz."""
    return 440.0 * 2 ** ((n + KEY - 69) / 12)


F1, G1, AB1, BB1, C2, DB2, EB2, F2 = 29, 31, 32, 34, 36, 37, 39, 41

# ───────────────────────────── building blocks ─────────────────────────────


def t_axis(dur):
    return np.arange(int(dur * SR)) / SR


def place(buf, x, t, gain=1.0, pan=0.0):
    """Adds the mono (or stereo) sound x into the stereo buffer at time t (seconds)."""
    i = int(round(t * SR))
    if i >= len(buf) or len(x) == 0:
        return
    if i < 0:
        x = x[-i:]
        i = 0
    x = x[: len(buf) - i]
    if x.ndim == 1:
        l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        buf[i:i + len(x), 0] += x * gain * l * 1.4142
        buf[i:i + len(x), 1] += x * gain * r * 1.4142
    else:
        buf[i:i + len(x)] += x * gain


def biquad(kind, f, q=0.707):
    w = 2 * np.pi * min(f, SR * 0.45) / SR
    a = np.sin(w) / (2 * q)
    c = np.cos(w)
    if kind == 'lp':
        b = [(1 - c) / 2, 1 - c, (1 - c) / 2]
    elif kind == 'hp':
        b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]
    else:  # bp
        b = [a, 0, -a]
    den = [1 + a, -2 * c, 1 - a]
    return np.array(b) / den[0], np.array(den) / den[0]


def filt(x, kind, f, q=0.707, order=1):
    b, a = biquad(kind, f, q)
    for _ in range(order):
        x = signal.lfilter(b, a, x, axis=0)
    return x


def sweep_filt(x, kind, freqs, q=0.9, block=48):
    """A filter whose cutoff moves: `freqs` is an array as long as x (Hz)."""
    out = np.empty_like(x)
    zi = np.zeros(2)
    for i in range(0, len(x), block):
        b, a = biquad(kind, float(freqs[min(i + block // 2, len(x) - 1)]), q)
        out[i:i + block], zi = signal.lfilter(b, a, x[i:i + block], zi=zi)
    return out


def saw(freq, dur, phase=0.0):
    """A band-limited saw (PolyBLEP); freq may be a number or an array (Hz)."""
    n = int(dur * SR)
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


def sine(freq, dur, phase=0.0):
    n = int(dur * SR)
    f = np.broadcast_to(np.asarray(freq, float), (n,))
    return np.sin(2 * np.pi * (np.cumsum(f) / SR) + phase)


def noise(dur):
    return rng.standard_normal(int(dur * SR))


def expdec(dur, tau):
    return np.exp(-t_axis(dur) / tau)


def fade(x, a=0.002, r=0.01):
    x = x.copy()
    na, nr = min(int(a * SR), len(x) // 2), min(int(r * SR), len(x) // 2)
    if na:
        x[:na] *= np.linspace(0, 1, na)
    if nr:
        x[-nr:] *= np.linspace(1, 0, nr)
    return x


def drive(x, amount):
    return np.tanh(x * amount) / np.tanh(amount)


def reverb_ir(dur, tau, lo=250, hi=7000, seed=1):
    r = np.random.default_rng(seed)
    n = int(dur * SR)
    ir = r.standard_normal((n, 2)) * np.exp(-np.arange(n) / (tau * SR))[:, None]
    ir = filt(filt(ir, 'hp', lo), 'lp', hi)
    ir[: int(0.004 * SR)] *= np.linspace(0, 1, int(0.004 * SR))[:, None]
    return ir / np.sqrt((ir ** 2).sum())


def reverb(x, ir, wet=0.3):
    """x stereo → x + wet * reverb (the tail may run past the end; it is cut to the length of x)."""
    out = np.stack([signal.fftconvolve(x[:, c], ir[:, c])[: len(x)] for c in range(2)], axis=1)
    return x + wet * out


# ───────────────────────────── drums ─────────────────────────────


def kick(punch=1.0):
    d = 0.32
    t = t_axis(d)
    f = 46 + 150 * np.exp(-t / 0.028) + 60 * np.exp(-t / 0.008)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.11)
    knock = np.sin(2 * np.pi * np.cumsum(95 + 240 * np.exp(-t / 0.012)) / SR) * np.exp(-t / 0.035) * 0.8
    click = filt(noise(0.014), 'hp', 2200) * expdec(0.014, 0.0035) * 0.9
    body = body * 0.8 + knock
    body[: len(click)] += click * punch
    return fade(drive(body * 1.6, 2.4), 0.0005, 0.03)


def snare(pitch=1.0, bright=1.0):
    d = 0.26
    t = t_axis(d)
    tone = (np.sin(2 * np.pi * np.cumsum(pitch * (196 + 90 * np.exp(-t / 0.012))) / SR) * 0.9 + np.sin(2 * np.pi * np.cumsum(pitch * (331 + 60 * np.exp(-t / 0.01))) / SR) * 0.45) * np.exp(-t / 0.055)
    nz = noise(d)
    nz = filt(filt(nz, 'hp', 1400), 'lp', 11000 * bright) * (np.exp(-t / 0.075) * 0.85 + np.exp(-t / 0.015) * 0.6)
    crack = filt(noise(0.006), 'hp', 3500) * 0.9
    out = tone + nz
    out[: len(crack)] += crack
    return fade(drive(out * 1.5, 2.2), 0.0003, 0.03)


def hat(open_=False, tone=1.0):
    d = 0.22 if open_ else 0.05
    t = t_axis(d)
    nz = noise(d)
    # a metallic colour: a few square-ish partials ring-modulating the noise
    metal = sum(np.sign(np.sin(2 * np.pi * f * tone * t)) for f in (3120, 4370, 5413, 6870, 8100)) / 5
    x = filt(nz * 0.6 + metal * 0.5 * nz, 'hp', 7200, order=2)
    return fade(x * np.exp(-t / (0.085 if open_ else 0.014)), 0.0003, 0.01)


def crash(dur=1.6):
    t = t_axis(dur)
    nz = noise(dur)
    metal = sum(np.sign(np.sin(2 * np.pi * f * t)) for f in (2630, 3470, 4390, 5870, 7310, 9150)) / 6
    x = filt(nz * 0.7 + metal * nz * 0.6, 'hp', 3800, order=2)
    return fade(x * (np.exp(-t / 0.42) * 0.8 + np.exp(-t / 0.05) * 0.5), 0.0005, 0.05)


def tom(f0=110):
    d = 0.3
    t = t_axis(d)
    x = np.sin(2 * np.pi * np.cumsum(f0 * (1 + 0.9 * np.exp(-t / 0.03))) / SR) * np.exp(-t / 0.11)
    return fade(drive(x * 1.4, 1.8), 0.0005, 0.03)


# ───────────────────────────── bass and synths ─────────────────────────────


def reese(midi, dur, cut0=260, cut1=1500, shape='open', wob=0.0, glide_from=None):
    """Detuned saws through a moving low-pass, driven hard: the growling bass. Returns (mid, sub)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = np.full(n, note(midi + 12))
    if glide_from is not None:
        g = np.minimum(1, t / 0.06)
        f = note(glide_from + 12) * (note(midi + 12) / note(glide_from + 12)) ** g
    voices = sum(saw(f * 2 ** (c / 1200), dur, phase=p) for c, p in ((-19, 0.0), (0, 0.31), (17, 0.67), (-7, 0.5)))
    x = voices / 4
    if shape == 'open':
        env = cut0 + (cut1 - cut0) * (t / dur) ** 1.4
    elif shape == 'close':
        env = cut1 + (cut0 - cut1) * (t / dur) ** 0.6
    else:  # pluck
        env = cut0 + (cut1 - cut0) * np.exp(-t / 0.07)
    if wob:
        env = env * (1 + 0.55 * np.sin(2 * np.pi * wob * t - np.pi / 2))
    x = sweep_filt(x, 'lp', np.maximum(80, env * 1.5), q=2.4)
    x = drive(x * 3.2, 3.0)
    x = x + 0.35 * drive(filt(x, 'bp', 900, 0.8) * 4, 2.0)
    x = filt(x, 'hp', 100)
    sub = np.sin(2 * np.pi * np.cumsum(f / 2) / SR)
    sub = drive(sub * 1.3, 1.4)
    return fade(x, 0.004, 0.02), fade(sub, 0.006, 0.02)


def supersaw(midis, dur, detune=14, decay=0.14, cut=6000, hp=260):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for m in midis:
        for k, c in enumerate((-detune, -detune * 0.55, -detune * 0.2, 0, detune * 0.25, detune * 0.6, detune)):
            v = saw(note(m) * 2 ** (c / 1200), dur, phase=rng.random())
            pan = (k / 6 - 0.5) * 1.4
            out[:, 0] += v * (0.5 - pan * 0.35)
            out[:, 1] += v * (0.5 + pan * 0.35)
    out /= len(midis) * 3.2
    out = filt(filt(out, 'lp', cut), 'hp', hp)
    return out * (np.exp(-t / decay))[:, None]


def lead(midi_from, midi, dur, vib=5.5):
    """A hard, bright lead with a quick slide into the note."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    g = np.minimum(1, t / 0.045)
    f = note(midi_from) * (note(midi) / note(midi_from)) ** g * (1 + 0.006 * np.sin(2 * np.pi * vib * t) * np.minimum(1, t / 0.25))
    x = (saw(f, dur) + saw(f * 1.006, dur, 0.4) + saw(f * 0.994, dur, 0.7)) / 3 + 0.35 * np.sign(sine(f * 0.5, dur))
    x = sweep_filt(x, 'lp', 1500 + 5200 * np.exp(-t / 0.25) + 900, q=1.3)
    x = drive(x * 1.6, 1.8)
    env = np.minimum(1, t / 0.006) * (0.75 + 0.25 * np.exp(-t / 0.12))
    return fade(x * env, 0.002, 0.03)


# ───────────────────────────── effects ─────────────────────────────


def whoosh(dur=0.42, f0=500, f1=6500, peak=0.6, q=1.4):
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = noise(dur)
    env = np.where(t < dur * peak, (t / (dur * peak)) ** 2.2, np.exp(-(t - dur * peak) / (dur * 0.12)))
    fr = f0 * (f1 / f0) ** np.minimum(1, t / (dur * peak))
    x = sweep_filt(x, 'bp', fr, q=q)
    return fade(x * env, 0.003, 0.02) * 3.0


def riser(dur, f0=300, f1=9000):
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = sweep_filt(noise(dur), 'bp', f0 * (f1 / f0) ** (t / dur), q=1.1) * 2.5
    tone = saw(note(53) * 2 ** (2 * (t / dur) ** 1.6), dur) * 0.22 + saw(note(53.12) * 2 ** (2 * (t / dur) ** 1.6), dur, 0.5) * 0.22
    tone = filt(tone, 'hp', 300)
    env = (t / dur) ** 1.7
    return fade((x + tone) * env, 0.01, 0.004)


def boom(dur=1.8, f_hi=72, f_lo=33, tau=0.5):
    t = t_axis(dur)
    f = f_lo + (f_hi - f_lo) * np.exp(-t / 0.09)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / tau)
    x = drive(x * 3.4, 3.2)  # harmonics, so small speakers still carry it
    x = x * 0.7 + 0.5 * filt(drive(x * 2, 2), 'hp', 110)
    thump = filt(noise(0.08), 'lp', 900) * expdec(0.08, 0.02) * 1.3
    x[: len(thump)] += thump
    return fade(x, 0.0005, 0.08)


def smash(dur=0.9):
    """The body of an impact: a burst of noise whose brightness falls quickly."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = sweep_filt(noise(dur), 'lp', 300 + 9000 * np.exp(-t / 0.07), q=0.8)
    return fade(x * (np.exp(-t / 0.16) + 0.25 * np.exp(-t / 0.5)), 0.0003, 0.05) * 1.6


def glass(dur=1.25, grains=150):
    """Breaking glass: a sharp crack, then many tiny ringing pieces falling for a second."""
    out = np.zeros((int(dur * SR), 2))
    crack = filt(noise(0.05), 'hp', 2200, order=2) * expdec(0.05, 0.011) * 2.4
    place(out, crack, 0.0)
    for _ in range(grains):
        t0 = min(dur - 0.2, rng.exponential(0.2) if rng.random() < 0.8 else rng.uniform(0.25, 0.95))
        f = rng.uniform(2300, 10500)
        d = rng.uniform(0.02, 0.17)
        t = t_axis(d)
        g = (np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * f * 1.51 * t + 1.0) + 0.3 * np.sin(2 * np.pi * f * 2.76 * t)) * np.exp(-t / (d * 0.3))
        g[: 24] *= np.linspace(0, 1, 24)
        place(out, g, t0, gain=rng.uniform(0.07, 0.3) * (1.0 if t0 < 0.3 else 0.55), pan=rng.uniform(-0.9, 0.9))
    hiss = filt(noise(0.5), 'hp', 5200, order=2) * expdec(0.5, 0.12) * 0.5
    place(out, hiss, 0.0)
    return out


def anvil(dur=1.8):
    """Hammer on metal: inharmonic partials that ring, with a hard strike in front."""
    t = t_axis(dur)
    parts = [(523, 1.0, 0.55), (1187, 0.8, 0.42), (1840, 0.55, 0.36), (2473, 0.5, 0.3), (2760, 0.45, 0.25), (3610, 0.35, 0.2), (4480, 0.3, 0.16), (5230, 0.22, 0.12), (6890, 0.15, 0.08)]
    x = sum(a * np.sin(2 * np.pi * f * t + rng.random() * 6) * np.exp(-t / d) for f, a, d in parts)
    strike = filt(noise(0.02), 'hp', 1800) * expdec(0.02, 0.004) * 2.2
    x[: len(strike)] += strike
    return fade(x, 0.0003, 0.1) * 0.5


def click():
    t = t_axis(0.03)
    return fade((np.sin(2 * np.pi * 2100 * t) * np.exp(-t / 0.004) + filt(noise(0.03), 'hp', 4000) * np.exp(-t / 0.002) * 0.6), 0.0002, 0.005)


def reverse(x):
    return x[::-1].copy()


# ───────────────────────────── the arrangement ─────────────────────────────


def build(clicks=()):
    drums = np.zeros((N, 2))
    bass_mid = np.zeros((N, 2))
    bass_sub = np.zeros((N, 2))
    synth = np.zeros((N, 2))
    fx = np.zeros((N, 2))
    duck = np.ones(N)  # side-chain: the kick pushes the bass and synths down for a moment

    K, SN, HC, HO, CR = kick(), snare(), hat(), hat(True), crash()

    def add_kick(t, g=1.0):
        place(drums, K, t, g)
        i = int(t * SR)
        n = int(0.16 * SR)
        if i < N:
            env = 1 - 0.75 * np.exp(-np.arange(n) / (0.05 * SR))
            duck[i:i + n] = np.minimum(duck[i:i + n], env[: max(0, min(n, N - i))])

    def dnb_bar(bar, fill=False, vary=0):
        add_kick(at(bar, 0))
        add_kick(at(bar, 10), 0.95)
        if vary == 1:
            add_kick(at(bar, 7), 0.7)
        if vary == 2:
            add_kick(at(bar, 3), 0.65)
        place(drums, SN, at(bar, 4), 0.95)
        place(drums, SN, at(bar, 12), 0.95)
        place(drums, snare(1.05, 0.8), at(bar, 7 if vary != 1 else 9), 0.22)
        place(drums, snare(1.05, 0.8), at(bar, 15), 0.3 if not fill else 0.6)
        if fill:
            place(drums, snare(1.1), at(bar, 14), 0.5)
            place(drums, snare(1.0), at(bar, 13), 0.35)
        for s in range(16):
            v = (0.5, 0.2, 0.36, 0.2)[s % 4] * rng.uniform(0.85, 1.1)
            if s in (6, 14):
                place(drums, HO, at(bar, s), 0.3, pan=0.25)
            else:
                place(drums, HC, at(bar, s), v, pan=0.25 if s % 2 else -0.15)

    def half_bar(bar):
        add_kick(at(bar, 0))
        add_kick(at(bar, 6), 0.8)
        add_kick(at(bar, 11), 0.75)
        place(drums, SN, at(bar, 8), 1.0)
        place(drums, snare(0.8, 0.7), at(bar, 8), 0.5)  # a lower layer: the heavy half-time back-beat
        for s in range(0, 16, 2):
            place(drums, HC, at(bar, s), 0.42 if s % 4 == 0 else 0.3, pan=0.2)
        place(drums, HO, at(bar, 14), 0.28, pan=-0.2)

    # ── bar 0: the swing, the glass, the echo, the pickup ──
    place(fx, whoosh(0.36, 300, 5200, peak=0.93, q=1.0), 0.0, 0.9, pan=-0.2)
    place(fx, reverse(crash(0.36)) * np.linspace(0, 1, int(0.36 * SR)) ** 2, 0.0, 0.35)
    place(fx, boom(1.9, 78, 34, 0.55), HIT1, 1.7)
    place(fx, smash(0.9), HIT1, 1.35)
    place(fx, glass(), HIT1, 1.5)
    place(drums, K, HIT1, 1.0)
    place(fx, anvil(0.9), HIT1, 0.22, pan=0.2)
    place(fx, reverse(crash(0.7)) * np.linspace(0, 1, int(0.7 * SR)) ** 2.5, DROP - 0.7, 0.55)
    for s, g, p in ((10, 0.45, 1.0), (12, 0.6, 1.0), (13, 0.5, 1.04), (14, 0.75, 1.08), (15, 0.9, 1.12)):
        place(drums, snare(p), at(0, s), g)
    place(drums, tom(98), at(0, 11), 0.5, pan=-0.3)
    m, s_ = reese(F1, BAR - HIT1 - 0.05, 200, 900, 'close')
    place(bass_mid, m, HIT1 + 0.02, 0.5)
    place(bass_sub, s_, HIT1 + 0.02, 0.35)

    # ── bars 1–6: the drop ──
    riff_a = [(0, 6, F1, 'open', 0), (6, 2, F1, 'pluck', 0), (10, 4, AB1, 'open', 0), (14, 2, G1, 'pluck', 0)]
    riff_b = [(0, 4, F1, 'pluck', 0), (4, 2, F1, 'pluck', 0), (6, 4, EB2, 'close', 0), (10, 6, C2, 'open', 11.43)]
    riff_c = [(0, 6, F1, 'open', 5.714), (6, 2, F2, 'pluck', 0), (8, 2, F1, 'pluck', 0), (10, 4, DB2, 'open', 0), (14, 2, EB2, 'pluck', 0)]
    riff_d = [(0, 3, F1, 'pluck', 0), (3, 3, F1, 'pluck', 0), (6, 4, AB1, 'close', 0), (10, 6, BB1, 'open', 11.43)]
    for bar, riff in zip(range(1, 8), (riff_a, riff_b, riff_c, riff_d, riff_a, riff_c, riff_d)):
        dnb_bar(bar, fill=bar in (2, 4, 6, 7), vary=(bar - 1) % 3)
        last = None
        for step, length, n, shape, wob in riff:
            m, s_ = reese(n, length * S16 * 0.97, 240, 1900 if shape != 'pluck' else 2600, shape, wob, glide_from=last)
            place(bass_mid, m, at(bar, step), 0.62)
            place(bass_sub, s_, at(bar, step), 0.5)
            last = n
        if bar % 2 == 1:
            place(drums, CR, at(bar), 0.32, pan=-0.15)
    # stabs: Fm | Db – Eb, short and wide, a little delay
    FM, DB, EB, AB = (53, 56, 60, 65), (49, 53, 56, 61), (51, 55, 58, 63), (56, 60, 63, 68)
    for bar in range(1, 8):
        if bar % 2 == 1:
            hits = [(0, FM, 0.5), (3, FM, 0.3), (6, FM, 0.38), (11, FM, 0.26)]
        else:
            hits = [(0, DB, 0.48), (3, DB, 0.28), (8, EB, 0.46), (11, EB, 0.3), (14, EB, 0.3)]
        for step, chord, g in hits:
            place(synth, supersaw(chord, 0.32, decay=0.085), at(bar, step), g)

    # ── bar 8: the build-up ──
    for beat in range(4):
        add_kick(at(8, beat * 4), 0.9)
    roll = [0, 2, 4, 6, 8, 9, 10, 11, 12, 12.5, 13, 13.5, 14, 14.5]
    for i, s in enumerate(roll):
        place(drums, snare(1.0 + 0.5 * i / len(roll), 0.8 + 0.2 * i / len(roll)), at(8, s), 0.35 + 0.5 * i / len(roll))
    place(fx, riser(BAR - S16), BUILD, 0.75)
    m, s_ = reese(F1, BAR - 2 * S16, 180, 3800, 'open', 22.86)
    place(bass_mid, m, BUILD, 0.5)
    place(bass_sub, s_, BUILD, 0.4)
    for i, step in enumerate((0, 4, 8, 10, 12, 13, 14)):
        place(synth, supersaw(FM if i % 2 == 0 else (56, 60, 65, 68), 0.25, decay=0.07), at(8, step), 0.3 + 0.03 * i)

    # ── bar 9: the title hit ──
    place(fx, boom(2.6, 86, 31, 0.8), HIT2, 2.0)
    place(fx, smash(1.2), HIT2, 1.6)
    place(fx, anvil(2.2), HIT2, 0.95)
    place(fx, anvil(1.5) * 0.6, HIT2 + 0.003, 0.3, pan=-0.5)
    place(drums, K, HIT2, 1.1)
    place(drums, crash(2.4), HIT2, 0.55)
    place(synth, supersaw((41, 53, 56, 60, 65, 72), 1.35, decay=0.5, cut=5200, hp=180), HIT2, 0.62)
    m, s_ = reese(F1, BAR - 0.05, 200, 1200, 'close')
    place(bass_mid, m, HIT2 + 0.03, 0.45)
    place(bass_sub, s_, HIT2 + 0.03, 0.4)
    for s, g, p in ((10, 0.4, 0.9), (12, 0.6, 1.0), (13, 0.55, 1.05), (14, 0.8, 1.1), (15, 0.95, 1.15)):
        place(drums, snare(p), at(9, s), g)
    place(drums, tom(120), at(9, 11), 0.5, pan=0.3)
    place(drums, tom(92), at(9, 13.5), 0.45, pan=-0.3)

    # ── bars 10–13: the end card – half-time first, then the full beat again; i – VI – III – VII ──
    prog = [(FM, F1), (DB, DB2 - 12 + 12), (AB, AB1), (EB, EB2)]
    melody = {10: [(0, 72, 6), (6, 68, 2), (8, 65, 4), (12, 63, 4)], 11: [(0, 65, 6), (6, 68, 2), (8, 72, 8)],
              12: [(0, 75, 6), (6, 72, 2), (8, 68, 4), (12, 70, 4)], 13: [(0, 72, 4), (4, 70, 2), (6, 68, 2)]}
    prev = 72
    for i, bar in enumerate(range(10, 14)):
        chord, root = prog[i]
        end_bar = bar == 13
        if bar < 12:
            half_bar(bar)
        elif not end_bar:
            dnb_bar(bar, fill=True, vary=1)
        else:  # the last bar stops after two beats: the film cuts back to the hook
            add_kick(at(bar, 0))
            place(drums, SN, at(bar, 4), 0.95)
            for s in range(8):
                place(drums, HC, at(bar, s), (0.5, 0.2, 0.36, 0.2)[s % 4], pan=0.2)
        place(drums, CR, at(bar), 0.3 if bar in (10, 12) else 0.0)
        length = 16 if not end_bar else 8
        pattern = [(0, 6), (6, 4), (10, 6)] if bar < 12 else [(0, 3), (3, 3), (6, 4), (10, 3), (13, 3)]
        for step, ln in pattern:
            if step >= length:
                continue
            ln = min(ln, length - step)
            m, s_ = reese(root, ln * S16 * 0.96, 230, 1500, 'open' if ln > 3 else 'pluck')
            place(bass_mid, m, at(bar, step), 0.5)
            place(bass_sub, s_, at(bar, step), 0.5)
        place(synth, supersaw(chord + (chord[0] + 12,), length * S16, decay=0.9, cut=4200, hp=220), at(bar), 0.4)
        for step in ((0, 6, 12) if not end_bar else (0, 6)):
            place(synth, supersaw(chord, 0.3, decay=0.09), at(bar, step), 0.3)
        for step, n, ln in melody[bar]:
            x = lead(prev, n, ln * S16 * 0.98)
            place(synth, x, at(bar, step), 0.33, pan=0.1)
            place(synth, x, at(bar, step) + 0.2625, 0.11, pan=-0.6)  # a dotted-eighth echo
            place(synth, x, at(bar, step) + 0.525, 0.05, pan=0.6)
            prev = n
    # the cut back to the hook: everything is sucked up into the first hit of the next loop
    place(fx, riser(2 * BEAT - 0.01, 500, 11000), LOOP_PREP, 0.6)
    place(fx, reverse(crash(0.7)) * np.linspace(0, 1, int(0.7 * SR)) ** 2, TOTAL - 0.7, 0.5)
    place(fx, whoosh(0.3, 400, 3000, peak=0.5), LOOP_PREP - 0.02, 0.5)

    # ── whooshes and hits on the cuts of the montage ──
    for i, bar in enumerate(range(1, 9)):
        place(fx, whoosh(0.34, 420, 7200, peak=0.8), at(bar) - 0.27, 0.42, pan=(-0.6, 0.6)[i % 2])
        place(fx, boom(0.7, 90, 45, 0.16), at(bar), 0.55)
    for bar in (1, 2):  # cuts in the middle of a bar
        place(fx, whoosh(0.26, 600, 8000, peak=0.8), at(bar, 8) - 0.2, 0.3, pan=0.4)
        place(fx, boom(0.5, 96, 52, 0.11), at(bar, 8), 0.5)
        place(drums, tom(132), at(bar, 8), 0.4, pan=0.25)
    for beat in range(1, 4):  # the theme changes on every beat of bar 6, the cosmetics on every beat of bar 5
        place(fx, whoosh(0.18, 900, 9000, peak=0.8), at(6, beat * 4) - 0.14, 0.22, pan=(-0.5, 0.5)[beat % 2])
        place(fx, whoosh(0.18, 900, 9000, peak=0.8), at(5, beat * 4) - 0.14, 0.2, pan=(0.5, -0.5)[beat % 2])
        place(fx, boom(0.4, 110, 60, 0.09), at(6, beat * 4), 0.38)
        place(fx, boom(0.4, 110, 60, 0.09), at(5, beat * 4), 0.32)
    place(fx, reverse(crash(0.5)) * np.linspace(0, 1, int(0.5 * SR)) ** 3, HIT2 - 0.5, 0.6)
    # the recap (bar 7): a cut and a word on every half beat – a whoosh into each, a short hit and a tom on it
    for i in range(1, 8):
        place(fx, whoosh(0.16, 900, 9500, peak=0.8), at(7, 2 * i) - 0.12, 0.24, pan=(-0.5, 0.5)[i % 2])
        place(fx, boom(0.4, 104, 56, 0.09), at(7, 2 * i), 0.42)
        place(drums, tom(110 + 8 * i), at(7, 2 * i), 0.3, pan=(0.3, -0.3)[i % 2])
    # the hook's words: KONIEC (frame 24) and NUDY. (frame 29) land with their own hits
    for fr, g in ((24, 0.5), (29, 0.7)):
        place(fx, boom(0.6, 92, 44, 0.14), fr / 60, g)
    for t in clicks:
        place(fx, click(), t, 0.3)

    # ── mixing ──
    d2 = duck[:, None]
    ir_room = reverb_ir(0.5, 0.11, 300, 9000, seed=2)
    ir_hall = reverb_ir(2.4, 0.55, 250, 6500, seed=3)
    drums = reverb(drums, ir_room, 0.14)
    synth = reverb(synth * d2, ir_hall, 0.3)
    fx = reverb(fx, ir_hall, 0.26)
    bass_sub_f = filt(bass_sub, 'lp', 130, order=2) * d2
    bass_mid_f = bass_mid * (0.35 + 0.65 * d2)
    # the mid bass is wide, the sub stays in the middle
    wide = np.stack([bass_mid_f[:, 0], np.roll(bass_mid_f[:, 1], int(0.0045 * SR))], axis=1)
    drums = drums + 0.5 * filt(drums, 'hp', 5000)  # air on the kit
    mix = drums * 1.0 + wide * 0.8 + bass_sub_f * 0.34 + synth * 0.86 + fx * 0.74
    return mix


def master(mix, target_lufs=-14.0, ceiling_db=-1.8):
    """High-pass, gentle saturation of the peaks, loudness to the target, then a look-ahead true-peak limiter."""
    from scipy.ndimage import minimum_filter1d, uniform_filter1d
    import pyloudnorm as pyln

    mix = filt(mix, 'hp', 27, order=2)
    ref = np.percentile(np.abs(mix), 99.9)
    mix = mix / ref * 0.85
    mix = np.tanh(mix * 1.15) / np.tanh(1.15)  # only the loudest moments are rounded off
    meter = pyln.Meter(SR)
    ceiling = 10 ** (ceiling_db / 20)
    for _ in range(3):  # limiting changes the loudness a little: repeat until both targets hold
        mix = mix * 10 ** ((target_lufs - meter.integrated_loudness(mix)) / 20)
        up = signal.resample_poly(mix, 4, 1, axis=0)
        peak = np.abs(up).max(axis=1)
        need = np.minimum(1.0, ceiling / np.maximum(peak, 1e-9))
        look = int(0.003 * SR * 4)
        g = minimum_filter1d(need, size=2 * look + 1)
        g = uniform_filter1d(g, size=look)
        g = minimum_filter1d(g, size=3)
        mix = signal.resample_poly(up * np.minimum(g, need)[:, None], 1, 4, axis=0)
    return np.clip(mix, -ceiling, ceiling)


def write_wav(path, x):
    import wave
    data = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work', 'audio', 'track7.wav')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    clicks = []
    cf = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work', 'clicks7.json')
    if os.path.exists(cf):
        import json
        clicks = json.load(open(cf))
    mix = build(clicks)
    # the loop: the tail of the last bar rings into the first bar of the next play
    final = master(mix)
    write_wav(out, final)
    print('wrote', out, f'{len(final) / SR:.3f} s')
