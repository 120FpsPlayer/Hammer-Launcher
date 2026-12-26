"""The soundtrack of TikTok #21 („JAK TY TO MASZ?!”), composed and synthesised here (no samples, no voices): club music at
150 BPM. A quiet night, a held breath, then a broken club kick under wide chords; it stops dead when the friend asks, the
two clicks build it up again, violet lifts it by three semitones.

One beat = 24 frames at 60 fps, one bar = 96 frames, 13 bars = 1248 frames = 20.8 s; the last bar runs into frame 0.
            python3 audio21.py [out.wav]   → work/audio/track21.wav

The timeline (frames) is the one of render/film21.js – change both.
"""
import os
import sys

import numpy as np

import audio as A
from audio import SR, boom, click, crash, drive, expdec, fade, filt, hat, kick, master, noise, note, place, reverb, reverb_ir, reverse, riser, sine, snare, supersaw, whoosh, write_wav
from audio5 import bass808, blip, clap, thunk
from audio6 import glock, pop

F = os.path.dirname(os.path.abspath(__file__))
FPS, BEAT_F = 60, 24
BEAT = BEAT_F / FPS
BAR, S16, BARS = 4 * BEAT, BEAT / 4, 13
N = int(round(BARS * BAR * SR))
rng = A.rng

COVER_OUT, UP, DROP, RUN, STOP, REPLY, PANEL, CLICK1, CLICK2, THERE, VIOLET, CLICK3, PROSZE, SWAP, SHOTS, END, LOOP = 10, 96, 192, 288, 384, 444, 480, 504, 552, 576, 672, 696, 720, 768, (864, 900, 930), 960, 1222


def fr(f):
    return f / FPS


def at(bar, step=0.0):
    return bar * BAR + step * S16


# Fm – Db – Ab – Eb, and three semitones up once it is violet
CH = [(29, [53, 56, 60, 63]), (25, [53, 56, 61, 65]), (32, [51, 56, 60, 63]), (27, [51, 55, 58, 65])]
MELODY = [[(0, 77), (3, 80), (6, 84), (10, 82), (12, 80)], [(0, 77), (3, 80), (6, 85), (10, 84), (12, 80)], [(0, 75), (3, 80), (6, 84), (10, 87), (12, 84)], [(0, 82), (3, 79), (6, 77), (8, 79), (12, 75)]]
CLUB = (0, 4, 8, 11, 14)                                  # the broken kick of the clubs
IR_ROOM, IR_HALL = reverb_ir(0.6, 0.18, lo=350, hi=9500, seed=21), reverb_ir(2.4, 0.7, lo=300, hi=8500, seed=12)


def shutter():
    a = filt(noise(0.05), 'bp', 3200, q=1.1) * expdec(0.05, 0.012)
    b = filt(noise(0.07), 'bp', 2100, q=1.0) * expdec(0.07, 0.018)
    out = np.zeros(int(0.22 * SR))
    out[:len(a)] += a * 1.6
    out[int(0.075 * SR):int(0.075 * SR) + len(b)] += b * 1.8
    return out


def stop_tape(dur=0.5):
    t = np.arange(int(dur * SR)) / SR
    f = 420 * (1 - t / dur) ** 2 + 20
    return fade(drive(np.sin(2 * np.pi * np.cumsum(f) / SR), 3.0) * (1 - t / dur) ** 0.5, 0.002, 0.02)


def build():
    drums, bass, mus, lead, fx = (np.zeros((N, 2)) for _ in range(5))
    duck = np.ones(N)

    def push(t, depth=0.75, tau=0.09, hold=0.3):
        i, n = int(t * SR), int(hold * SR)
        if 0 <= i < N:
            j = min(N, i + n)
            duck[i:j] = np.minimum(duck[i:j], (1 - depth * np.exp(-np.arange(n) / (tau * SR)))[: j - i])

    k_, sn, cl = kick(1.35), snare(pitch=1.0, bright=1.1), clap()
    loud = [2, 3, 6, 7, 8, 9, 10, 11, 12]
    up = lambda bar: 3 if bar in (8, 9) else 0

    for bar in loud:
        half = bar == 7                                    # half a bar of build, then violet
        for s in CLUB:
            if half and s < 8:
                continue
            place(drums, drive(k_ * 1.25, 1.6), at(bar, s), gain=0.66 if bar < 10 else 0.58)
            push(at(bar, s))
        for s in (4, 12):
            if half and s < 8:
                continue
            place(drums, sn, at(bar, s), gain=0.36)
            place(drums, cl, at(bar, s), gain=0.42)
        for s in range(16):
            if half and s < 8:
                continue
            place(drums, hat(open_=s % 4 == 2), at(bar, s), gain=0.2 if s % 4 == 2 else 0.1 + 0.03 * (s % 2), pan=(-0.25, 0.25)[s % 2])
        if bar in (3, 9):                                  # a roll into what comes
            for k in range(8):
                place(drums, sn, at(bar, 14 + k / 4), gain=0.08 + 0.035 * k)
    # ── bass and chords ──
    for bar in loud:
        root, ch = CH[(bar - 2) % 4]
        root, ch = root + up(bar), [m + up(bar) for m in ch]
        first = 8 if bar == 7 else 0
        if bar == 7:
            root, ch = root + 3, [m + 3 for m in ch]
        for s, d in ((0, 3.6), (4, 3.4), (8, 2.6), (11, 2.6), (14, 1.8)):
            if s < first:
                continue
            body, sub = bass808(root + 12, S16 * d, dist=4.0)
            place(bass, body, at(bar, s), gain=0.3)
            place(bass, sub, at(bar, s), gain=0.55)
        for s, d in ((0, 2.6), (3, 2.6), (6, 4.0), (10, 2.0), (12, 3.6)):
            if s < first:
                continue
            x = supersaw([m + 12 for m in ch], S16 * d, detune=16, decay=0.3, cut=7200, hp=240)
            place(mus, x, at(bar, s), gain=0.34)
        if bar < 12 or True:
            for s, m in MELODY[(bar - 2) % 4]:
                if s < first or (bar == 12 and s > 10):
                    continue
                g = glock(m + up(bar) + (3 if bar == 7 else 0), 0.7)
                place(lead, g, at(bar, s), gain=0.34, pan=(-0.2, 0.2)[s % 2])
                place(lead, supersaw([m + up(bar) + (3 if bar == 7 else 0)], S16 * 2.2, detune=9, decay=0.2, cut=8200, hp=600), at(bar, s), gain=0.2)

    # ── bar 0: the cover's bang, then a night ──
    place(fx, boom(1.0, 80, 36, 0.3), 0.0, gain=0.7)
    place(fx, crash(0.9), 0.0, gain=0.16)
    pad = supersaw([53, 60, 63, 68], 3.0, detune=10, decay=3.0, cut=1300, hp=180)
    pad[: int(0.3 * SR)] *= np.linspace(0, 1, int(0.3 * SR))[:, None]
    pad[-int(0.6 * SR):] *= np.linspace(1, 0, int(0.6 * SR))[:, None]
    place(mus, pad, fr(COVER_OUT), gain=0.42)
    for k in range(15):                                    # crickets
        t = fr(COVER_OUT + 8) + k * 0.105
        place(fx, fade(np.sin(2 * np.pi * 4300 * np.arange(int(0.035 * SR)) / SR), 0.004, 0.02) * (0.4 + 0.6 * (k % 5 < 3)), t, gain=0.05, pan=0.5 if k % 2 else -0.4)
    for f0 in (COVER_OUT + 2, 48, UP + 6, UP + 48):
        place(fx, pop(79 if f0 < 90 else 84), fr(f0), gain=0.42)
    # ── bar 1: the breath ──
    for k in range(4):
        t = fr(UP + 24 * k)
        place(fx, boom(0.35, 62, 40, 0.09), t, gain=0.5 + 0.08 * k)
        place(fx, boom(0.3, 58, 38, 0.07), t + 0.14, gain=0.32 + 0.06 * k)
    place(fx, riser(fr(84), 260, 9500), fr(UP + 10), gain=0.32)
    for k in range(12):
        place(drums, sn, fr(DROP - 48 + 4 * k), gain=0.05 + 0.02 * k)
    # ── the drops ──
    for f0, g in ((DROP, 1.0), (THERE, 0.85), (PROSZE, 0.9), (END, 0.8)):
        place(fx, boom(1.6, 78, 32, 0.45), fr(f0), gain=0.9 * g)
        place(fx, crash(1.7), fr(f0), gain=0.3 * g)
        place(fx, filt(noise(0.7), 'hp', 3500) * expdec(0.7, 0.16), fr(f0), gain=0.18 * g)
    for f0 in (DROP + 24, DROP + 48, DROP + 72, RUN, RUN + 36, RUN + 60, THERE + 48):   # a cut: air, then weight
        place(fx, whoosh(0.26, 700, 7000, peak=0.6), fr(f0) - 0.16, gain=0.42, pan=(-0.4, 0.4)[(f0 // 24) % 2])
        place(fx, thunk(140), fr(f0), gain=0.42)
    fire = filt(noise(1.5), 'bp', 900, q=0.6) * np.repeat(rng.uniform(0.3, 1.0, 150), int(0.01 * SR))[: int(1.5 * SR)]
    place(fx, fade(fire, 0.2, 0.5), fr(RUN), gain=0.3)
    # ── everything stops ──
    place(fx, stop_tape(), fr(STOP), gain=0.4)
    place(fx, thunk(90), fr(STOP), gain=0.6)
    for f0, m in ((STOP + 12, 72), (STOP + 34, 76)):
        place(fx, pop(m), fr(f0), gain=0.8, pan=-0.25)
    place(fx, pop(84), fr(REPLY), gain=0.9, pan=0.25)
    place(fx, glock(91, 0.8), fr(REPLY) + 0.03, gain=0.3, pan=0.25)
    # ── the clicks ──
    place(fx, whoosh(0.4, 400, 5000), fr(PANEL) - 0.12, gain=0.36)
    root, ch = CH[3]
    for s in range(0, 16, 2):
        place(mus, supersaw([m + 12 for m in ch], S16 * 1.3, detune=12, decay=0.12, cut=1200 + 420 * s, hp=300), at(5, s), gain=0.2 + 0.012 * s)
    for s in range(8, 16):
        place(drums, sn, at(5, s), gain=0.06 + 0.03 * (s - 8))
    for s in range(4):
        place(drums, drive(k_, 1.3), at(5, 4 * s), gain=0.36)
        place(mus, supersaw([m + 15 for m in CH[1][1]], S16 * 1.3, detune=12, decay=0.12, cut=1800 + 900 * s, hp=300), at(7, 2 * s), gain=0.24)
        place(drums, sn, at(7, 4 + s), gain=0.1 + 0.05 * s)
    place(fx, riser(fr(70), 300, 9000), fr(THERE - 72), gain=0.26)
    place(fx, riser(fr(44), 400, 9500), fr(PROSZE - 45), gain=0.24)
    for f0 in (CLICK1, CLICK2, CLICK3):
        place(fx, click(), fr(f0), gain=1.0)
        place(fx, blip(900, 1500, 0.08), fr(f0), gain=0.5)
    # ── orange, violet, orange, violet ──
    for k in range(8):
        place(fx, blip((620, 930)[k % 2], (930, 620)[k % 2], 0.06), fr(SWAP + 12 * k), gain=0.34, pan=(-0.5, 0.5)[k % 2])
        place(fx, whoosh(0.13, 1500, 8000), fr(SWAP + 12 * k) - 0.06, gain=0.2, pan=(0.5, -0.5)[k % 2])
    for f0 in SHOTS:
        place(fx, shutter(), fr(f0), gain=1.0)
        place(fx, filt(noise(0.5), 'hp', 6000) * expdec(0.5, 0.12), fr(f0), gain=0.1)
    # ── the end card ──
    anv = A.anvil(1.6)
    place(fx, anv, fr(END + 48), gain=0.34)
    place(fx, thunk(150), fr(END + 24), gain=0.5)
    place(fx, pop(88), fr(END + 72), gain=0.7)
    place(fx, reverse(crash(0.7)), fr(LOOP + 8) - 0.7, gain=0.2)
    place(fx, shutter(), fr(LOOP + 8), gain=0.7)

    d = duck[:, None]

    def wide(x, k):
        m, sd = (x[:, 0] + x[:, 1]) / 2, (x[:, 0] - x[:, 1]) / 2
        return np.stack([m + k * sd, m - k * sd], axis=1)
    ha = int(0.012 * SR)
    mus2 = mus.copy()
    mus2[ha:, 1] = mus[:-ha, 0] * 0.94                     # the chords open to the sides
    echo = np.zeros_like(lead)
    q = int(3 * S16 * SR)
    echo[q:, 0] += lead[:-q, 1] * 0.36
    echo[2 * q:, 1] += lead[:-2 * q, 0] * 0.22
    mix = reverb(drums, IR_ROOM, wet=0.07) + bass * (0.25 + 0.75 * d) * 0.8 + reverb(wide(mus2, 1.35), IR_HALL, wet=0.14) * (0.2 + 0.8 * d) * 0.95 + reverb(lead + wide(echo, 1.5), IR_HALL, wet=0.2) * 0.95 + reverb(wide(fx, 1.5), IR_ROOM, wet=0.12)
    # silence before the first drop, and the world without music while the friend writes
    n = int(0.008 * SR)
    a, b = int(fr(DROP - 5) * SR), int(fr(DROP) * SR)
    mix[a - n:a] *= np.linspace(1, 0, n)[:, None]
    mix[a:b] *= 0
    mix[-200:] *= np.linspace(1, 0.6, 200)[:, None]
    return mix


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(F, 'work', 'audio', 'track21.wav')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    y = master(build(), ceiling_db=-2.4)
    write_wav(out, y)
    print(f'{out}: {len(y) / SR:.3f} s')
