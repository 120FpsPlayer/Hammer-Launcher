"""The soundtrack of TikTok #18 („ODPOWIADAM HEJTEROM”), composed and synthesised here (no samples, no recorded voices): a cheeky trap
beat at 150 BPM (half-time) with a plucked bass line and a clarinet-like lead; the crowd and Hammer Bot talk through audiotalk.py.
            python3 audio18.py [out.wav]   → work/audio/track18.wav          (the clock: render/timeline18.json)
"""
import os
import sys

import numpy as np

import audio as A
from audio import SR, anvil, boom, click, crash, drive, expdec, fade, filt, glass, hat, kick, master, noise, note, place, reverb, reverb_ir, reverse, riser, smash, snare, whoosh, write_wav
from audio5 import bass808, blip, clap, thunk
from audio6 import glock, pop
import audiotalk as V

F = os.path.dirname(os.path.abspath(__file__))
T = V.timeline(18)
P, L = T['at'], T['lines']
fr = V.fr
BEAT = 24 / 60
BAR, S16 = 4 * BEAT, BEAT / 4
N = int(round(fr(T['total']) * SR))
rng = A.rng
IR_ROOM, IR_HALL = reverb_ir(0.6, 0.18, lo=350, hi=9500, seed=18), reverb_ir(1.9, 0.5, lo=300, hi=8500, seed=81)


def pluck(m, dur=0.22, bright=1.0):
    f = note(m)
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = np.sin(2 * np.pi * f * t) + 0.5 * np.sin(4 * np.pi * f * t) * np.exp(-t / 0.05) + 0.3 * bright * np.sin(6 * np.pi * f * t) * np.exp(-t / 0.03)
    return fade(x * np.exp(-t / 0.09), 0.001, 0.01) * 0.5


def reed(m, dur, vib=5.5):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = note(m) * (1 + 0.006 * np.sin(2 * np.pi * vib * t) * np.minimum(1, t / 0.12))
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.sin(ph) + 0.42 * np.sin(3 * ph) + 0.2 * np.sin(5 * ph) + 0.08 * np.sin(7 * ph)
    return fade(x * np.minimum(1, t / 0.015), 0.004, 0.03) * 0.3


def build():
    drums, bass, mus, voice, fx = (np.zeros((N, 2)) for _ in range(5))
    k_, sn, cl = kick(1.2), snare(pitch=0.95, bright=1.0), clap()
    start = fr(P['c1'])
    bars = int((N / SR - start) / BAR) + 1
    ROOT = [33, 33, 36, 31]                                # A – A – C – G
    LINE = [[(0, 0), (3, 7), (6, 12), (8, 0), (11, 10), (14, 7)], [(0, 0), (3, 7), (6, 12), (8, 15), (10, 12), (12, 10), (14, 7)]]
    LEAD = [[(0, 69), (2, 72), (4, 71), (6, 69), (10, 64), (12, 65), (14, 64)], [(2, 69), (4, 72), (6, 76), (8, 74), (12, 72), (14, 71)], [(0, 72), (3, 76), (6, 79), (8, 77), (10, 76), (14, 72)], [(0, 71), (3, 74), (6, 71), (8, 67), (12, 68), (14, 69)]]
    for b in range(bars):
        t0 = start + b * BAR
        calm = t0 >= fr(P['end']) - 0.3 and t0 < fr(P['card']) - 0.2
        big = t0 >= fr(P['card']) - 0.2
        r = ROOT[b % 4]
        for s in (0, 6, 10) if b % 2 else (0, 7, 10):
            if not calm or s == 0:
                place(drums, drive(k_ * 1.2, 1.5), t0 + s * S16, gain=0.55)
                body, sub = bass808(r, S16 * 3.4, dist=3.5)
                place(bass, body, t0 + s * S16, gain=0.2)
                place(bass, sub, t0 + s * S16, gain=0.5)
        place(drums, cl, t0 + 8 * S16, gain=0.44)
        place(drums, sn, t0 + 8 * S16, gain=0.24)
        for s in range(16):
            if calm and s % 4:
                continue
            place(drums, hat(open_=s == 14), t0 + s * S16, gain=0.2 if s % 2 == 0 else 0.11, pan=(-0.2, 0.25)[s % 2])
            if s in (11, 15) and b % 2:
                place(drums, hat(), t0 + (s + 0.5) * S16, gain=0.1)
        for s, d in LINE[b % 2]:
            place(mus, pluck(r + 24 + d, 0.26), t0 + s * S16, gain=0.4, pan=(-0.25, 0.25)[s % 2])
        if b % 8 >= 2 or big:
            for s, m in LEAD[b % 4]:
                place(mus, reed(m + (12 if big else 0), S16 * 1.7), t0 + s * S16, gain=0.2 if not big else 0.26, pan=0.15)
                if big:
                    place(mus, glock(m + 12, 0.5), t0 + s * S16, gain=0.2, pan=-0.2)

    # ── the crowd: a drone that rises, a hit under every comment ──
    n = int(fr(P['dobra']) * SR)
    t = np.arange(n) / SR
    drone = filt(2 * ((55 * t) % 1) - 1, 'lp', 500) * 0.25 + filt(2 * ((55.6 * t) % 1) - 1, 'lp', 700) * 0.25
    place(mus, fade(drone * np.linspace(0.4, 1.2, n), 0.02, 0.05), 0, gain=0.5)
    place(fx, riser(fr(P['dobra']) - 0.2, 180, 6000), 0.1, gain=0.26)
    for f0 in (0, P['zlo'], P['che']):
        place(fx, boom(1.1, 74, 34, 0.3), fr(f0), gain=0.75)
        place(fx, smash(0.5), fr(f0), gain=0.24)
    murmur = np.zeros(int(fr(P['dobra']) * SR) + SR)
    for i in range(46):
        x = V.syllable('aeoiuy'[i % 6], rng.uniform(0.07, 0.16), rng.uniform(110, 300), rng.uniform(110, 300), robot=False)
        i0 = int(rng.uniform(0, fr(P['dobra']) - 0.2) * SR)
        murmur[i0:i0 + len(x)] += x * rng.uniform(0.2, 0.7)
    place(voice, murmur[: int(fr(P['dobra']) * SR)], 0, gain=0.24)
    # ── every comment lands, every stamp, every cut ──
    for f0 in (P['cover'] + 2, P['zlo'] + 2, P['che'] + 2, P['c1'] + 4, P['c2'] + 4, P['c3'] + 4, P['c4'] + 4, P['c5'] + 4):
        place(fx, pop(74), fr(f0), gain=0.5)
    for f0 in (P['c1'] + 28, P['c2'] + 28, P['no1'], P['c4'] + 42, P['c5'] + 28):
        place(fx, thunk(105), fr(f0), gain=0.9)
        place(fx, filt(noise(0.09), 'bp', 1500, q=0.7) * expdec(0.09, 0.02), fr(f0), gain=0.7)
    for f0 in (P['c1'], P['c2'], P['c3'], P['c4'], P['c5'], P['end']):
        place(fx, whoosh(0.34, 500, 7500, peak=0.55), fr(f0) - 0.17, gain=0.5, pan=(-0.4, 0.4)[f0 % 2])
    # ── the hammer ──
    place(fx, whoosh(0.3, 300, 3800, peak=0.85), fr(P['slam']) - 0.28, gain=0.6)
    place(fx, boom(1.6, 80, 30, 0.45), fr(P['slam']), gain=1.0)
    place(fx, anvil(1.4), fr(P['slam']), gain=0.4)
    place(fx, crash(1.3), fr(P['slam']), gain=0.24)
    for f0 in (P['no1'], P['no2'], P['no3']):
        place(fx, whoosh(0.2, 400, 5000, peak=0.85), fr(f0) - 0.18, gain=0.5)
        place(fx, boom(0.9, 82, 36, 0.24), fr(f0), gain=0.8)
        place(fx, glass(0.9, 90), fr(f0), gain=0.42)
        place(fx, smash(0.6), fr(f0), gain=0.3)
    # ── small things: the check, the key, the coin, the crown, the keys of the code ──
    for k, m in enumerate((79, 84, 91)):
        place(fx, glock(m, 0.6), fr(P['c1b'] + 14) + 0.05 * k, gain=0.42)
        place(fx, glock(m + 2, 0.6), fr(P['c5b'] + 6) + 0.05 * k, gain=0.24)
    for k in range(4):
        place(fx, glock(88 + 3 * (k % 2), 0.4), fr(P['c2c'] + 16) + 0.07 * k, gain=0.24, pan=-0.4 + 0.27 * k)
    place(fx, blip(420, 1700, 0.16), fr(P['c4'] + 40), gain=0.6)
    place(fx, thunk(190), fr(P['c4'] + 40), gain=0.6)
    place(fx, thunk(140), fr(P['c4b'] + 14), gain=0.7)
    for k, m in enumerate((72, 76, 79, 84)):
        place(fx, glock(m, 0.7), fr(P['c4b'] + 14) + 0.04 * k, gain=0.32)
    for k in range(26):
        place(fx, click(), fr(P['c5'] + 12) + k * 0.075 + rng.uniform(0, 0.02), gain=0.14, pan=rng.uniform(-0.5, 0.5))
    # ── the end: cheers, fireworks, the hit of the name ──
    for i in range(7):
        f0 = P['end'] + 20 + 34 * i
        if fr(f0) < N / SR - 0.4:
            place(fx, filt(noise(0.8), 'bp', 1400, q=0.5) * expdec(0.8, 0.16), fr(f0), gain=0.4, pan=(-0.6, 0.6, 0)[i % 3])
            place(fx, boom(0.6, 90, 44, 0.12), fr(f0), gain=0.35)
    cheer = np.zeros(int(3.6 * SR))
    for i in range(120):
        x = V.syllable('aeoy'[i % 4], rng.uniform(0.15, 0.4), rng.uniform(180, 460), rng.uniform(220, 520), robot=False)
        i0 = int(rng.uniform(0, 3.0) * SR)
        cheer[i0:i0 + len(x)] += x * rng.uniform(0.2, 0.6)
    place(voice, fade(cheer, 0.3, 0.8), fr(P['card']), gain=0.13)
    for f0, g in ((P['card'], 1.0), (P['card'] + 8, 0.6)):
        place(fx, boom(1.3, 78, 34, 0.36), fr(f0), gain=0.85 * g)
        place(fx, crash(1.6), fr(f0), gain=0.26 * g)
    place(fx, pop(84), fr(P['card'] + 24), gain=0.6)
    place(fx, pop(88), fr(P['card'] + 44), gain=0.5)
    place(fx, reverse(crash(0.6)), fr(P['loop']) - 0.45, gain=0.22)
    place(fx, boom(0.9, 70, 34, 0.25), fr(P['loop'] + 6), gain=0.7)
    # ── who says what ──
    for l in L:
        if l.get('who') == 'crowd':
            V.crowd(voice, l, gain=0.75)
        else:
            V.say(voice, l, gain=0.62)

    d = V.duck_for([l for l in L if l.get('who') != 'crowd'], N)[:, None]
    mix = reverb(drums, IR_ROOM, wet=0.06) * (0.35 + 0.65 * d) + bass * (0.3 + 0.7 * d) * 0.85 + reverb(mus, IR_ROOM, wet=0.16) * d * 0.95 + reverb(voice, IR_ROOM, wet=0.1) * 1.25 + reverb(fx, IR_HALL, wet=0.08) * 0.85
    a = int(fr(P['dobra'] - 5) * SR)                       # a breath before the bot speaks
    b = int(fr(P['dobra']) * SR)
    mix[a:b] *= np.linspace(1, 0.05, b - a)[:, None]
    mix[-200:] *= np.linspace(1, 0.6, 200)[:, None]
    return mix


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(F, 'work', 'audio', 'track18.wav')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    y = master(build(), ceiling_db=-2.4)
    write_wav(out, y)
    print(f'{out}: {len(y) / SR:.3f} s')
