"""The soundtrack of TikTok #16 („WEJŚCIE Z EFEKTEM”), composed and synthesised here (no samples, no voices): dubstep in
half-time at 144 BPM in F minor – a kick on 1, a huge snare on 3, talking growl basses that answer each other, thunder on
the lightning; in the middle a breakdown with rising strings while the camera flies round the player, then the second drop.

One beat = 25 frames at 60 fps, one bar = 100 frames, 15 bars = 1500 frames = 25.0 s; the last bar swells into frame 0 (loop).
A different world from #4–#15 (drum & bass, phonk, hardstyle, jersey club, bass house, trap, future bass, breakbeat,
garage, techno, pop-punk).

    python3 audio16.py [out.wav]        → work/audio/track16.wav (48 kHz stereo), about −14 LUFS

The timeline (frames) is the one of render/film16.js – change both.
"""
import os
import sys

import numpy as np

import audio as A
from audio import SR, anvil, boom, click, crash, drive, expdec, fade, filt, glass, hat, kick, master, noise, note, place, reverb, reverb_ir, reverse, riser, saw, sine, smash, snare, sweep_filt, t_axis, whoosh, write_wav
from audio5 import blip, thunk
from audio6 import glock, popper

F = os.path.dirname(os.path.abspath(__file__))
FPS, BEAT_F = 60, 25
BEAT = BEAT_F / FPS
BAR, S16, BARS = 4 * BEAT, BEAT / 4, 15
TOTAL = BARS * BAR
N = int(round(TOTAL * SR))
rng = A.rng

# the film's timeline (frames) – the same numbers as render/film16.js
COVER_OUT, POP, RISE, DROP = 12, 40, 56, 100
SLOTS = [200 + 50 * k for k in range(10)]        # portal, fireworks, confetti, hammer, meteor, smoke, beam, blossom, ice, fire
GLITCH, FLIGHT, STRIKE = 700, 790, 900
TITLES = [1000 + round(12.5 * k) for k in range(8)]
CREW, SHOP, CLICKS, END = 1100, 1200, (1238, 1263), 1300
END_LINES = [1325, 1350, 1375]
LOOP = 1470


def fr(f):
    return f / FPS


def at(bar, step=0.0):
    return bar * BAR + step * S16


# harmony (one chord a bar): the root for the bass and the notes above it
FM, DB, EB, CM, AB = (29, [53, 56, 60, 65]), (25, [53, 56, 61, 65]), (27, [55, 58, 63, 67]), (24, [51, 55, 60, 67]), (32, [51, 56, 60, 63])
CHORDS = [FM, FM, FM, DB, EB, FM, DB, CM, DB, FM, FM, DB, EB, FM, DB]


# ───────────────────────────── instruments ─────────────────────────────
def growl(midi, dur, rate=4.0, vowel=(0.2, 1.0), dist=4.0, phase=0.0):
    """A talking bass: a stack of saws and a square through two moving formants, crushed and glued to a clean sub.
    rate: how many times the mouth opens and closes during the note; vowel: from … to of its opening."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = note(midi)
    x = saw(f, dur) + 0.7 * saw(f * 1.007, dur, 0.3) + 0.7 * saw(f * 0.993, dur, 0.6) + 0.5 * np.sign(sine(f * 2, dur))
    x += 0.8 * np.sin(2 * np.pi * f * 2 * t + 3.2 * np.sin(2 * np.pi * f * 3 * t))
    lfo = 0.5 - 0.5 * np.cos(2 * np.pi * (rate * t / dur + phase))
    m = vowel[0] + (vowel[1] - vowel[0]) * lfo
    a = sweep_filt(x, 'bp', 240 + 900 * m, q=2.6)
    b = sweep_filt(x, 'bp', 700 + 2300 * m ** 1.4, q=3.4)
    c = sweep_filt(x, 'lp', 260 + 3600 * m ** 2, q=1.1)
    y = drive((a * 1.5 + b * 1.1 + c * 0.35) * 0.8, dist)
    y = filt(y, 'hp', 110)
    y = filt(y, 'lp', 8200) * (0.45 + 0.55 * m)
    env = np.minimum(1, t / 0.004) * np.minimum(1, (dur - t) / 0.018)
    return y * env * 0.55


def sub(midi, dur, tau=None):
    t = t_axis(dur)
    x = sine(note(midi), dur) * np.minimum(1, t / 0.006) * np.minimum(1, (dur - t) / 0.03)
    return drive(x * (np.exp(-t / tau) if tau else 1) * 1.1, 1.4)


def screech(midi, dur, up=7):
    """The answer of the bass: a thin metallic yell that slides up."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = note(midi) * 2 ** (up / 12 * np.minimum(1, t / (dur * 0.5)) ** 0.6)
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.sin(ph + 2.6 * np.sin(ph * 1.5) * (0.4 + 0.6 * np.sin(2 * np.pi * 11 * t) ** 2))
    x = sweep_filt(drive(x, 3.0), 'bp', 1300 + 2600 * np.minimum(1, t / dur), q=1.6)
    return fade(x * np.exp(-t / (dur * 0.8)), 0.003, 0.03) * 0.7


def big_snare():
    """The snare on 3: body, crack, a long bright tail."""
    d = 0.85
    out = np.zeros((int(d * SR), 2))
    t = t_axis(d)
    body = np.sin(2 * np.pi * (185 * t + 9 * (1 - np.exp(-t / 0.02)))) * np.exp(-t / 0.09)
    place(out, drive(body * 1.5, 1.8), 0, gain=0.75)
    place(out, snare(pitch=0.9, bright=1.2), 0, gain=0.95)
    for pan in (-0.7, 0.7):
        place(out, filt(noise(d), 'hp', 1500) * np.exp(-t / 0.13), 0.002, gain=0.36, pan=pan)
    return out


def thunder(dur=3.0):
    """A close lightning strike: the crack, then the rolling low rumble."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    crack = filt(noise(0.16), 'hp', 1800) * expdec(0.16, 0.03)
    for k in range(9):
        place(out, crack, 0.012 * k * (1 + rng.random()), gain=0.8 * 0.8 ** k, pan=rng.uniform(-0.7, 0.7))
    roll = np.interp(t, np.linspace(0, dur, 26), np.abs(rng.normal(0.6, 0.35, 26)))
    for c in range(2):
        low = filt(filt(noise(dur), 'lp', 170), 'hp', 34)
        out[:, c] += low * roll * np.exp(-t / 1.0) * 4.2
    place(out, boom(dur=2.2, f_hi=88, f_lo=30, tau=0.6), 0, gain=0.9)
    return out


def strings(tones, dur, cut0=500, cut1=4200):
    """A wide string section that opens slowly (the flight)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for m in tones:
        for k, c in enumerate((-13, -6, 1, 7, 14)):
            v = saw(note(m) * 2 ** (c / 1200), dur, phase=rng.random()) * (1 + 0.12 * np.sin(2 * np.pi * (5.1 + 0.2 * k) * t + k))
            p = (k / 4 - 0.5) * 1.7
            out[:, 0] += v * (0.5 - p * 0.4)
            out[:, 1] += v * (0.5 + p * 0.4)
    out /= len(tones) * 2.3
    cut = cut0 * (cut1 / cut0) ** (t / dur)
    out = np.stack([sweep_filt(out[:, c], 'lp', cut, q=0.8) for c in range(2)], axis=1)
    return filt(out, 'hp', 190) * (np.minimum(1, t / 0.05) * np.minimum(1, (dur - t) / 0.12))[:, None]


def brass(tones, dur):
    """The end card's horns: saws with a slow brassy filter."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = sum(saw(note(m) * 2 ** (c / 1200), dur, rng.random()) for m in tones for c in (-6, 5)) / (len(tones) * 1.5)
    x = sweep_filt(x, 'lp', 500 + 3300 * np.minimum(1, t / 0.09) * np.exp(-t / 0.9), q=0.9)
    return fade(x * np.exp(-t / (dur * 0.7)), 0.008, 0.06)


def fire(dur=0.8):
    t = t_axis(dur)
    x = filt(noise(dur), 'bp', 700, q=0.6) * np.minimum(1, t / 0.05) * np.exp(-t / 0.3)
    pops = (rng.random(len(t)) > 0.9994) * rng.uniform(0.4, 1, len(t))
    return x * 1.4 + filt(np.convolve(pops, expdec(0.01, 0.002))[: len(t)], 'hp', 900) * 1.2


IR_HALL, IR_ROOM, IR_BIG = reverb_ir(2.4, 0.8, lo=300, hi=8000, seed=16), reverb_ir(0.8, 0.24, lo=300, hi=9000, seed=6), reverb_ir(1.5, 0.45, lo=400, hi=9000, seed=61)


def build():
    drums, bass, mus, fx = (np.zeros((N, 2)) for _ in range(4))
    small = np.zeros((N, 2))
    duck = np.ones(N)

    def push(t, depth=0.75, tau=0.09, hold=0.4):
        i, n = int(t * SR), int(hold * SR)
        if 0 <= i < N:
            j = min(N, i + n)
            duck[i:j] = np.minimum(duck[i:j], (1 - depth * np.exp(-np.arange(n) / (tau * SR)))[: j - i])

    k_, s_, hc, ho = kick(1.15), big_snare(), hat(False) * 2.4, hat(True) * 2.2

    def kick_at(t, g=1.0):
        place(drums, k_, t, gain=0.85 * g)
        push(t, 0.8 * g)

    def snare_at(t, g=1.0):
        place(drums, s_, t, gain=0.8 * g)
        push(t, 0.6 * g, 0.1)

    # ── drums: half-time through both drops, only a heartbeat under the flight ──
    for bar in [1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13]:
        soft = bar in (12, 13)
        if bar == 9:                                      # the second drop starts with the strike itself
            kick_at(at(9)); snare_at(at(9, 8)); kick_at(at(9, 11), 0.8); kick_at(at(9, 14), 0.8)
        else:
            kick_at(at(bar)); snare_at(at(bar, 8), 0.85 if soft else 1.0)
            for s in ((6,), (3, 6), (10,), (3, 11), (6, 14), (3, 6, 14))[bar % 6]:
                kick_at(at(bar, s), 0.78)
        for s in range(16):
            if s in (0, 8):
                continue
            g = (0.0, 0.07, 0.16, 0.08)[s % 4]
            place(drums, hc, at(bar, s), gain=g * (0.7 if soft else 1.0), pan=0.3 if s % 2 else -0.25)
        for s in (4, 12):
            place(drums, ho, at(bar, s), gain=0.13, pan=0.2)
    for k in range(6):                                   # bar 7: the roll into the flight
        place(drums, snare(pitch=1 + 0.05 * k), at(7, 1.0 * k + 0), gain=0.2 + 0.05 * k, pan=(-0.25, 0.25)[k % 2])
    kick_at(at(7)); kick_at(at(7, 6), 0.7)
    for s in (0, 1.6, 8, 9.6):                         # the heartbeat
        place(drums, boom(dur=0.5, f_hi=62, f_lo=42, tau=0.12), at(8, s), gain=0.5 if s in (0, 8) else 0.32)
    for k in range(8):
        place(drums, snare(pitch=0.95 + 0.05 * k), at(8, 8 + k), gain=0.07 + 0.045 * k, pan=(-0.3, 0.3)[k % 2])

    # ── the basses: question (growls on 1–2) and answer (screech or a fast growl on 3–4) ──
    PAT = [
        [(0, 3, 0, 1.0), (3, 3, 0, 2.0), (6, 2, 12, 1.0), (9, 3, 0, 3.0), (12, 2, 3, 1.0), (14, 2, 'S', 0)],
        [(0, 2, 0, 1.0), (2, 2, 0, 1.0), (4, 3, 7, 2.0), (9, 2, 0, 2.0), (11, 1, 12, 1.0), (12, 4, 0, 6.0)],
        [(0, 4, 0, 4.0), (4, 2, 3, 1.0), (6, 2, 0, 1.0), (9, 3, 'S', 0), (12, 2, 0, 2.0), (14, 2, 5, 2.0)],
        [(0, 3, 0, 2.0), (3, 1, 12, 1.0), (4, 4, 0, 3.0), (9, 1.5, 0, 1.0), (10.5, 1.5, 3, 1.0), (12, 4, 'S', 0)],
    ]
    for i, bar in enumerate([1, 2, 3, 4, 5, 6, 9, 10, 11]):
        root = CHORDS[bar][0]
        for s, d, up, rate in PAT[i % 4]:
            t, dur = at(bar, s), d * S16 * 0.94
            if up == 'S':
                place(bass, screech(root + 36, dur, up=(7, 5, 12)[i % 3]), t, gain=0.42, pan=(-0.3, 0.3)[i % 2])
                continue
            g = growl(root + 12 + up, dur, rate=rate, vowel=(0.12, 0.95) if i % 2 else (0.95, 0.15), dist=4.5, phase=0.0 if i % 2 else 0.1)
            place(bass, g, t, gain=0.62, pan=-0.22)
            place(bass, np.roll(g, 90), t, gain=0.62, pan=0.22)
            place(bass, sub(root + (12 if root < 27 else 0), dur), t, gain=0.5)
    for bar in (12, 13, 14):                             # the calm end: a long warm bass
        root = CHORDS[bar][0]
        for s, d in ((0, 6), (6, 4), (10, 6)):
            place(bass, sub(root + 12, d * S16 * 0.95), at(bar, s), gain=0.42 if bar < 14 else 0.3)

    # ── strings and the melody ──
    place(mus, strings(FM[1], fr(COVER_OUT) + 0.12, 2600, 1800), 0.0, gain=0.5)
    fl = [(790, 55, [53, 60, 65]), (845, 55, [56, 61, 65, 68])]
    for f0, d, ch in fl:
        place(mus, strings(ch + [ch[0] + 24], fr(d) + 0.05, 700 if f0 < 800 else 1500, 2600 if f0 < 800 else 7000), fr(f0), gain=0.62)
    for k in range(20):                                  # sixteenths that climb while the camera goes round
        ch = [65, 68, 72, 77, 80, 84]
        place(mus, glock(ch[k % 6] + (12 if k > 11 else 0), 0.5), fr(FLIGHT + 5 + 5 * k), gain=0.05 + 0.007 * k, pan=(-0.5, 0.5)[k % 2])
    for bar in (1, 2, 3, 4, 5, 6, 9, 10, 11):            # stabs that leave room for the bass
        ch = CHORDS[bar][1]
        for s in ((0, 8), (0, 6))[bar % 2]:
            place(mus, strings(ch, 0.24, 3500, 1500), at(bar, s), gain=0.34)
    MEL = [(0, 77), (3, 80), (6, 84), (8, 82), (11, 80), (14, 79)]
    for bar, up in ((10, 0), (11, -4), (12, 0), (13, 0), (14, -4)):
        for s, m in MEL[: 6 if bar != 14 else 4]:
            place(mus, glock(m + up, 1.1), at(bar, s), gain=0.26, pan=-0.25 if s % 4 else 0.25)
    for f0, ch in ((END, [41, 53, 60, 65, 68]), (END + 50, [37, 53, 61, 65, 68]), (1400, [37, 49, 56, 61, 65])):
        place(mus, brass(ch, 1.2), fr(f0), gain=0.5)

    # ── the plain entrance: a small tune from a small speaker, a sad little „pop” ──
    for k, m in enumerate((72, 76, 79, 76)):
        place(small, fade(np.sign(sine(note(m), 0.13)) * expdec(0.13, 0.05) * 0.5, 0.002, 0.02), fr(COVER_OUT + 2 + 7 * k), gain=0.16)
    small[:] = filt(filt(small, 'hp', 600, order=2), 'lp', 2400, order=2)
    place(fx, blip(330, 180, 0.09), fr(POP), gain=0.5)
    place(fx, thunk(120), fr(POP), gain=0.35)
    rd = fr(92 - RISE)
    place(fx, riser(rd, 240, 9000), fr(RISE), gain=0.42)
    rc = fade(filt(reverse(crash(rd)), 'hp', 800), 0.02, 0.003)
    place(fx, rc, fr(92) - len(rc) / SR, gain=0.34)
    # ── the strikes ──
    th = thunder()
    place(fx, th, 0.0, gain=0.62)
    for f0, g in ((DROP, 1.0), (STRIKE, 1.05)):
        place(fx, th, fr(f0), gain=g)
        place(fx, smash(1.0), fr(f0), gain=0.55)
        place(fx, crash(2.0), fr(f0), gain=0.34, pan=-0.2)
    # ── every entrance has its own sound on the cut ──
    por, fir, con, ham, met, smo, bea, blo, ice, pil = SLOTS
    for f0 in SLOTS + [GLITCH, CREW, SHOP, END]:
        w = whoosh(0.3, 500, 7000)
        place(fx, w, fr(f0) - 0.18, gain=0.26, pan=(-0.4, 0.4)[(f0 // 50) % 2])
    x = t_axis(0.8)
    place(fx, fade(np.sin(2 * np.pi * (120 * x + 90 * np.sin(2 * np.pi * 3 * x))) * np.exp(-x / 0.4), 0.02, 0.1), fr(por), gain=0.34)
    for k in range(4):
        place(fx, filt(smash(0.5), 'lp', 5200), fr(fir + 2 + 11 * k), gain=0.36, pan=(-0.5, 0.5, -0.2, 0.3)[k])
        place(fx, filt(noise(0.4), 'hp', 5200) * expdec(0.4, 0.12) * (rng.random(int(0.4 * SR)) > 0.6), fr(fir + 8 + 11 * k), gain=0.2, pan=(0.4, -0.4)[k % 2])
    place(fx, popper(), fr(con), gain=0.8)
    place(fx, popper(), fr(con + 13), gain=0.45, pan=0.4)
    place(fx, anvil(1.4), fr(ham + 5), gain=0.55)
    place(fx, boom(dur=1.2, f_hi=90, f_lo=34, tau=0.35), fr(ham + 5), gain=0.8)
    place(fx, fire(0.4), fr(met - 6), gain=0.5)
    place(fx, smash(1.0), fr(met + 8), gain=0.7)
    place(fx, boom(dur=1.3, f_hi=80, f_lo=32, tau=0.4), fr(met + 8), gain=0.7)
    for k in range(3):
        place(fx, filt(noise(0.12), 'bp', 5200, q=2.0) * expdec(0.12, 0.035), fr(smo + 4 + 12 * k), gain=0.7, pan=(-0.5, 0.5, 0)[k])
        place(fx, blip(2600, 4200, 0.05), fr(smo + 4 + 12 * k), gain=0.1)
    for k, m in enumerate((77, 84, 89)):
        place(fx, glock(m, 1.3), fr(bea + 3 * k), gain=0.3, pan=(-0.4, 0, 0.4)[k])
    for k, m in enumerate((84, 80, 77, 75, 72)):
        place(fx, glock(m, 0.7), fr(blo + 6 * k), gain=0.17, pan=(-0.5, 0.5)[k % 2])
    place(fx, glass(0.4), fr(ice), gain=0.25)
    place(fx, glass(1.0), fr(ice + 9), gain=0.75)
    place(fx, smash(0.6), fr(ice + 9), gain=0.3)
    place(fx, fire(0.8), fr(pil), gain=0.95)
    for k in range(10):                                  # the digital fault: chopped blips
        place(fx, blip(200 + 330 * (k * 7 % 9), 900 + 210 * (k * 5 % 8), 0.035), fr(GLITCH + 3.2 * k), gain=0.3, pan=(-0.6, 0.6)[k % 2])
    # the flight: a long air whoosh out and a faster one back in, right before the strike
    place(fx, whoosh(1.0, 240, 3200, peak=0.3), fr(FLIGHT), gain=0.5)
    place(fx, riser(fr(STRIKE - 4 - 830), 200, 9000), fr(830), gain=0.32)
    place(fx, whoosh(0.7, 500, 8000, peak=0.8), fr(STRIKE + 42), gain=0.4)
    for i, f0 in enumerate(TITLES):
        place(fx, glock((89, 92, 96, 92, 94, 97, 101, 104)[i], 0.5), fr(f0), gain=0.22, pan=(-0.4, 0.4)[i % 2])
        place(fx, thunk(190), fr(f0), gain=0.2)
    place(fx, thunder(1.6), fr(CREW), gain=0.4)
    place(fx, popper(), fr(CREW + 6), gain=0.4, pan=0.5)
    for f0 in CLICKS:
        place(fx, click(), fr(f0), gain=0.9)
        place(fx, blip(1500, 2300, 0.05), fr(f0) + 0.004, gain=0.22)
    place(fx, boom(dur=1.5, f_hi=80, f_lo=33, tau=0.45), fr(END), gain=0.7)
    place(fx, crash(1.8), fr(END), gain=0.26)
    place(fx, thunder(1.4), fr(END + 100), gain=0.42)
    for i, f0 in enumerate(END_LINES):
        place(fx, thunk(150 - 12 * i), fr(f0), gain=0.32)
    rc = fade(filt(reverse(crash(1.2)), 'hp', 800), 0.02, 0.003)
    place(fx, rc, TOTAL - len(rc) / SR, gain=0.4)
    place(fx, riser(fr(1500 - 1440), 240, 8000), fr(1440), gain=0.22)

    def wide(x, k):
        m, sd = (x[:, 0] + x[:, 1]) / 2, (x[:, 0] - x[:, 1]) / 2
        return np.stack([m + k * sd, m - k * sd], axis=1)
    mus, fx = wide(mus, 1.5), wide(fx, 1.7)
    top = filt(bass, 'hp', 420)                          # the growl's upper half opens to the sides, its sub stays in the middle
    ha = int(0.009 * SR)
    side = np.zeros_like(top)
    side[ha:, 0], side[:, 1] = top[:-ha, 0], top[:, 1]
    bass = bass - top + wide(side, 1.4)
    d = duck[:, None]
    bass = filt(bass, 'hp', 28) * d
    mix = reverb(drums, IR_ROOM, wet=0.07) + bass * 0.92 + reverb(mus, IR_HALL, wet=0.32) * (0.4 + 0.6 * d) * 1.15 + reverb(fx, IR_BIG, wet=0.14) * 0.9 + small * 1.8
    mix = mix + filt(mix, 'hp', 8000) * 0.35
    n = int(0.01 * SR)                                   # the silence before the first strike is a real one
    a, b = int(fr(92) * SR), int(fr(DROP) * SR)
    mix[a - n:a] *= np.linspace(1, 0, n)[:, None]
    mix[a:b] = 0
    mix[-200:] *= np.linspace(1, 0.6, 200)[:, None]
    return mix


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(F, 'work', 'audio', 'track16.wav')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    y = master(build(), ceiling_db=-2.4)
    write_wav(out, y)
    print(f'{out}: {len(y) / SR:.3f} s')
