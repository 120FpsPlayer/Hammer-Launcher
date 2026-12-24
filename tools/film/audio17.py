"""The soundtrack of TikTok #17 („KAŻDY KILL = EFEKT”), composed and synthesised here (no samples, no voices): an arcade
machine at 163.6 BPM – pulse-wave arpeggios, a triangle bass, a four-on-the-floor kick with off-beat bass (happy hardcore
played by an old game console), noise snares, a lead that sings the hook; every kill has a sound of its own.

One beat = 22 frames at 60 fps, one bar = 88 frames, 16 bars = 1408 frames = 23.467 s; the last bar runs into frame 0.
A different world from #4–#16.          python3 audio17.py [out.wav]   → work/audio/track17.wav

The timeline (frames) is the one of render/film17.js – change both.
"""
import os
import sys

import numpy as np

import audio as A
from audio import SR, boom, click, crash, drive, expdec, fade, filt, glass, hat, kick, master, noise, note, place, reverb, reverb_ir, reverse, riser, sine, smash, snare, t_axis, whoosh, write_wav
from audio5 import blip, clap, thunk
from audio6 import glock, popper

F = os.path.dirname(os.path.abspath(__file__))
FPS, BEAT_F = 60, 22
BEAT = BEAT_F / FPS
BAR, S16, BARS = 4 * BEAT, BEAT / 4, 16
TOTAL = BARS * BAR
N = int(round(TOTAL * SR))
rng = A.rng

COVER_OUT, PLAIN_HIT, COIN = 12, 44, 66
KILLS = [88 + 44 * k for k in range(8)]          # bolt cards hearts party soul shock pixels coins
COMBO = [440 + 11 * k for k in range(8)]
HITS = [528 + 11 * k for k in range(8)]
TRAILS = [616 + 22 * k for k in range(4)]
MORE = [704, 726, 748]
MOODS = [814 + 22 * k for k in range(10)]
BACK, FREE, CLICKS, END, LOOP = 1034, 1056, (1078, 1100, 1122), 1144, 1378
END_LINES = [1166, 1188, 1210]


def fr(f):
    return f / FPS


def at(bar, step=0.0):
    return bar * BAR + step * S16


AM, FM, CM, GM, EM, DM = (45, [57, 60, 64, 69]), (41, [53, 57, 60, 65]), (48, [55, 60, 64, 67]), (43, [55, 59, 62, 67]), (40, [52, 56, 59, 64]), (38, [53, 57, 62, 65])
CHORDS = [AM, AM, FM, CM, GM, AM, FM, CM, GM, AM, FM, DM, EM, FM, GM, AM]


def pulse(f, dur, duty=0.25, vib=0.0):
    """A console's pulse wave (band-limited enough: a gentle low-pass follows in the mix)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    fr_ = f * (1 + vib * np.sin(2 * np.pi * 6.2 * t) * np.minimum(1, t / 0.18)) if vib else f
    ph = np.cumsum(np.full(n, 1.0) * fr_) / SR % 1
    return np.where(ph < duty, 1.0, -1.0) - (2 * duty - 1)


def tri(f, dur):
    """The console's triangle: 16 steps, the bass of every old game."""
    ph = (np.arange(int(dur * SR)) * f / SR) % 1
    return np.round((4 * np.abs(ph - 0.5) - 1) * 7.5) / 7.5


def chip(midi, dur, duty=0.25, tau=0.12, vib=0.0, gain=1.0):
    x = pulse(note(midi), dur, duty, vib)
    t = np.arange(len(x)) / SR
    env = np.floor(np.exp(-t / tau) * 15) / 15            # the volume falls in the chip's 15 steps
    return fade(x * env, 0.001, 0.004) * 0.4 * gain


def arp(notes, dur, step=1 / 60, duty=0.125, tau=0.3):
    """A chord the way a console plays it: its notes one after another, sixty a second."""
    n = int(dur * SR)
    k = (np.arange(n) / SR / step).astype(int) % len(notes)
    f = np.array([note(m) for m in notes])[k]
    ph = np.cumsum(f) / SR % 1
    x = np.where(ph < duty, 1.0, -1.0) - (2 * duty - 1)
    return fade(x * np.exp(-np.arange(n) / SR / tau), 0.001, 0.005) * 0.32


def nz(dur, tau, rate=1, hp=1500):
    """The noise channel: held samples (rate) – hats, snares, explosions."""
    n = int(dur * SR)
    x = np.repeat(rng.uniform(-1, 1, n // rate + 1), rate)[:n]
    return fade(filt(x, 'hp', hp) * np.exp(-np.arange(n) / SR / tau), 0.0005, 0.004)


def slide(f0, f1, dur, duty=0.5, tau=None, curve=1.0):
    n = int(dur * SR)
    t = np.arange(n) / n
    ph = np.cumsum(f0 * (f1 / f0) ** (t ** curve)) / SR % 1
    x = np.where(ph < duty, 1.0, -1.0)
    return fade(x * (np.exp(-np.arange(n) / SR / tau) if tau else 1), 0.001, 0.006) * 0.35


def boomchip(dur=0.7, tau=0.2, rate=9):
    return nz(dur, tau, rate=rate, hp=60) * 0.9 + fade(tri(60, dur) * np.exp(-np.arange(int(dur * SR)) / SR / 0.12), 0.001, 0.01) * 0.6


def jingle(notes, step=0.055, duty=0.25, tau=0.1):
    out = np.zeros(int((len(notes) * step + 0.35) * SR))
    for k, m in enumerate(notes):
        x = chip(m, 0.3, duty, tau)
        i = int(k * step * SR)
        out[i:i + len(x)] += x[: len(out) - i]
    return out


def coin():
    return np.concatenate([chip(83, 0.07, 0.5, 0.2), chip(88, 0.5, 0.5, 0.22)])


IR_ROOM, IR_HALL = reverb_ir(0.7, 0.2, lo=400, hi=9500, seed=17), reverb_ir(1.8, 0.55, lo=400, hi=9000, seed=71)


def build():
    drums, bass, mus, lead, fx = (np.zeros((N, 2)) for _ in range(5))
    duck = np.ones(N)

    def push(t, depth=0.6, tau=0.06, hold=0.25):
        i, n = int(t * SR), int(hold * SR)
        if 0 <= i < N:
            j = min(N, i + n)
            duck[i:j] = np.minimum(duck[i:j], (1 - depth * np.exp(-np.arange(n) / (tau * SR)))[: j - i])

    k_, sn, cl = kick(1.25), snare(pitch=1.05, bright=1.1), clap()

    def kick_at(t, g=1.0):
        place(drums, drive(k_ * 1.3, 1.5), t, gain=0.62 * g)
        push(t, 0.65 * g)

    # ── drums ──
    for bar in range(1, 16):
        calm = bar in (12,)
        for beat in range(4):
            t = at(bar, beat * 4)
            if not calm or beat in (0, 2):
                kick_at(t, 0.85 if bar >= 13 else 1.0)
            if beat in (1, 3) and not calm:
                place(drums, sn, t, gain=0.42)
                place(drums, cl, t, gain=0.3)
                place(drums, nz(0.12, 0.035, rate=3), t, gain=0.22)
            for s in range(4):
                if s == 0:
                    continue
                place(drums, nz(0.05, 0.012 if s != 2 else 0.035, rate=1, hp=6000), t + s * S16, gain=(0, 0.12, 0.26, 0.12)[s], pan=(0, 0.3, -0.1, -0.3)[s])
        if bar in (4, 8, 11, 15):                          # fills into the next part
            for k in range(6):
                place(drums, nz(0.09, 0.03, rate=2 + k), at(bar, 10 + k), gain=0.16 + 0.05 * k, pan=(-0.3, 0.3)[k % 2])
                place(drums, sn, at(bar, 10 + k), gain=0.1 + 0.03 * k)
    # ── the off-beat bass (triangle + a pulse an octave up) ──
    for bar in range(1, 16):
        root = CHORDS[bar][0]
        for s in range(16):
            if s % 4 == 0 or (bar == 12 and s % 4 != 2):
                continue
            m = root + (12 if s % 4 == 2 else 0) - (12 if root > 46 else 0)
            x = tri(note(m), S16 * 0.92)
            place(bass, fade(x, 0.002, 0.008), at(bar, s), gain=0.52 if s % 4 == 2 else 0.34)
            if s % 4 == 2:
                place(bass, chip(m + 12, S16 * 1.4, 0.5, 0.08), at(bar, s), gain=0.3)
    # ── chords as console arpeggios ──
    for bar in range(1, 16):
        ch = CHORDS[bar][1]
        for s in ((0, 3, 6, 8, 11, 14), (0, 3, 6, 10, 12))[bar % 2]:
            a = arp([m + 12 for m in ch], S16 * 2.4, tau=0.16 if bar != 12 else 0.4)
            place(mus, a, at(bar, s), gain=0.34, pan=-0.35)
            place(mus, np.roll(a, 180), at(bar, s), gain=0.34, pan=0.35)
    # ── the hook melody ──
    HOOK = {0: [(0, 81), (2, 84), (4, 88), (7, 86), (8, 84), (11, 81), (12, 83), (14, 84)], 1: [(0, 81), (3, 77), (6, 81), (8, 84), (10, 83), (12, 81), (14, 77)],
            2: [(0, 79), (2, 84), (4, 88), (7, 91), (8, 88), (11, 84), (12, 86), (14, 88)], 3: [(0, 86), (3, 83), (6, 79), (8, 86), (10, 88), (12, 91), (14, 95)]}
    for bar in list(range(1, 12)) + [13, 14, 15]:
        up = 0 if bar < 9 else 0
        for s, m in HOOK[(bar - 1) % 4]:
            if bar == 15 and s > 7:
                continue
            place(lead, chip(m + up, S16 * 2.3, 0.25, 0.14, vib=0.006), at(bar, s), gain=0.42, pan=0.0)
            place(lead, chip(m + up - 12, S16 * 2.0, 0.5, 0.1), at(bar, s), gain=0.14, pan=0.25)
    for k, m in enumerate((69, 72, 76, 81, 76, 72, 69, 64)):            # bar 12 breathes: a slow line
        place(lead, chip(m + 12, S16 * 3, 0.5, 0.2, vib=0.008), at(12, 2 * k), gain=0.3, pan=(-0.2, 0.2)[k % 2])

    # ── bar 0: the cover's bang, the ordinary kill, the coin ──
    place(fx, boomchip(0.9, 0.25), 0.0, gain=0.8)
    place(fx, crash(1.0), 0.0, gain=0.22)
    place(fx, jingle([81, 88, 93], 0.05), 0.0, gain=0.5)
    for k, m in enumerate((57, 57, 56, 56)):                            # a tired little walk
        place(mus, chip(m, 0.12, 0.5, 0.05), fr(COVER_OUT + 6 + 11 * k), gain=0.35)
    place(fx, thunk(130), fr(PLAIN_HIT), gain=0.6)
    place(fx, slide(300, 90, 0.22, tau=0.1), fr(PLAIN_HIT + 3), gain=0.4)
    place(fx, coin(), fr(COIN), gain=0.95)
    place(fx, riser(fr(84 - COIN), 400, 9000), fr(COIN), gain=0.26)

    # ── a sword cut into every kill, then its own sound ──
    cut = filt(noise(0.09), 'bp', 4200, q=1.2) * expdec(0.09, 0.03)
    for f0 in KILLS + COMBO + HITS + TRAILS:
        place(fx, cut, fr(f0) - 0.03, gain=0.55, pan=(-0.25, 0.25)[(f0 // 11) % 2])

    def zap():
        x = np.concatenate([slide(rng.uniform(900, 3200), rng.uniform(200, 900), 0.03) for _ in range(9)])
        return x + nz(len(x) / SR, 0.12, rate=2, hp=2000)[: len(x)] * 0.7
    SOUND = [lambda: zap(), lambda: sum_pad([nz(0.03, 0.01, 1, 3000)] * 9, 0.028), lambda: jingle([76, 79, 84, 88], 0.045, 0.5, 0.16), lambda: jingle([72, 76, 79, 84, 88, 91], 0.035, 0.125),
             lambda: slide(220, 880, 0.55, duty=0.125, tau=0.35), lambda: slide(700, 45, 0.5, tau=0.25, curve=0.6), lambda: sum_pad([slide(rng.uniform(500, 2400), rng.uniform(300, 2600), 0.03) for _ in range(12)], 0.026),
             lambda: sum_pad([coin()[: int(0.2 * SR)]] * 5, 0.07)]
    for i, f0 in enumerate(KILLS):
        place(fx, boomchip(0.6, 0.14, rate=(6, 4, 3, 5, 12, 16, 8, 3)[i]), fr(f0), gain=0.5)
        place(fx, SOUND[i](), fr(f0) + 0.01, gain=0.78, pan=(-0.2, 0.2)[i % 2])
        place(fx, filt(noise(0.5), 'hp', 5000) * expdec(0.5, 0.1), fr(f0), gain=0.14)
    scale = (69, 71, 72, 74, 76, 79, 81, 84)
    for i, f0 in enumerate(COMBO):
        place(fx, jingle([scale[i], scale[i] + 12], 0.03, 0.5, 0.12), fr(f0), gain=0.7)
        place(fx, boomchip(0.25, 0.06, rate=4), fr(f0), gain=0.4)
    for i, f0 in enumerate(HITS):
        place(fx, chip((88, 91, 86, 84, 93, 95, 98, 81)[i], 0.16, 0.125, 0.06), fr(f0), gain=0.6, pan=(-0.4, 0.4)[i % 2])
        place(fx, thunk(210), fr(f0), gain=0.4)
    for i, f0 in enumerate(TRAILS):
        place(fx, whoosh(0.24, 900, 7500, peak=0.4), fr(f0) - 0.05, gain=0.5, pan=(-0.5, 0.5)[i % 2])
        place(fx, slide((500, 300, 1400, 200)[i], (1800, 1200, 3600, 2600)[i], 0.16, duty=0.125, tau=0.1), fr(f0), gain=0.34)
    for i, f0 in enumerate(MORE):
        place(fx, slide(260 * (i + 1), 900 * (i + 1), 0.3, duty=0.25, tau=0.2), fr(f0), gain=0.36)
        place(fx, whoosh(0.3, 500, 6000), fr(f0) - 0.15, gain=0.26)
    for i, f0 in enumerate(MOODS):
        place(fx, jingle([(76, 79, 72, 84, 88, 83, 86, 74, 81, 91)[i], (83, 86, 79, 91, 95, 90, 93, 81, 88, 98)[i]], 0.04, 0.125, 0.15), fr(f0), gain=0.42, pan=(-0.35, 0.35)[i % 2])
        place(fx, filt(noise(0.25), 'hp', 3000) * expdec(0.25, 0.05), fr(f0), gain=0.2)
    place(fx, slide(1600, 200, 0.3, tau=0.2), fr(BACK), gain=0.4)
    for i, f0 in enumerate(CLICKS):
        place(fx, click(), fr(f0), gain=0.8)
        place(fx, coin(), fr(f0), gain=0.4, pan=(-0.3, 0, 0.3)[i])
    place(fx, jingle([69, 72, 76, 81, 84, 88, 93], 0.045, 0.25, 0.2), fr(END), gain=0.7)      # „level up”
    place(fx, boomchip(1.0, 0.3), fr(END), gain=0.7)
    place(fx, crash(1.4), fr(END), gain=0.24)
    for i, f0 in enumerate(END_LINES):
        place(fx, chip(76 + 4 * i, 0.2, 0.5, 0.1), fr(f0), gain=0.5)
        place(fx, thunk(150), fr(f0), gain=0.3)
    place(fx, riser(fr(1408 - LOOP + 20), 300, 9000), fr(LOOP - 20), gain=0.24)

    d = duck[:, None]
    mus, lead = filt(mus, 'lp', 7800), filt(lead, 'lp', 8600)
    echo = np.zeros_like(lead)                            # the lead answers itself, a dotted eighth later
    q = int(3 * S16 * SR)
    echo[q:, 0] += lead[:-q, 1] * 0.34
    echo[2 * q:, 1] += lead[:-2 * q, 0] * 0.2
    # width: the chords, the echo and the effects open to the sides, the drums and the bass stay in the middle
    def wide(x, k):
        m, sd = (x[:, 0] + x[:, 1]) / 2, (x[:, 0] - x[:, 1]) / 2
        return np.stack([m + k * sd, m - k * sd], axis=1)
    ha = int(0.011 * SR)
    mus2 = mus.copy()
    mus2[ha:, 1] = mus[:-ha, 0] * 0.95
    mus, echo, fx = wide(mus2, 1.5), wide(echo, 1.6), wide(fx, 1.7)
    mix = reverb(drums, IR_ROOM, wet=0.06) + bass * d * 0.85 + reverb(mus, IR_ROOM, wet=0.2) * (0.45 + 0.55 * d) * 0.8 + reverb(lead + echo, IR_HALL, wet=0.16) * 1.15 + reverb(fx, IR_ROOM, wet=0.1) * 0.95
    mix = mix + filt(mix, 'lp', 120) * 0.35
    n = int(0.006 * SR)                                   # a breath before the first kill
    a, b = int(fr(84) * SR), int(fr(88) * SR)
    mix[a - n:a] *= np.linspace(1, 0, n)[:, None]
    mix[a:b] *= 0
    mix[-200:] *= np.linspace(1, 0.6, 200)[:, None]
    return mix


def sum_pad(parts, step):
    out = np.zeros(int(step * len(parts) * SR) + max(len(p) for p in parts))
    for k, p in enumerate(parts):
        i = int(k * step * SR)
        out[i:i + len(p)] += p
    return out


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(F, 'work', 'audio', 'track17.wav')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    y = master(build(), ceiling_db=-2.4)
    write_wav(out, y)
    print(f'{out}: {len(y) / SR:.3f} s')
