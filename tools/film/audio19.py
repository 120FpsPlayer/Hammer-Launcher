"""The soundtracks of TikTok #19 („KIEDY NON PREMIUM?!”) and #20 („WŁASNY SERWER. ZA DARMO.”), made here like #18's (no samples, no
recorded voices): #19 a sneaky half-time beat at 140 BPM that turns major when the free things come, #20 a bright bouncing one at 128.
            python3 audio19.py 19|20 [out.wav]   → work/audio/track19.wav | track20.wav      (the clocks: render/timeline19.json, …20.json)
"""
import os
import sys

import numpy as np

import audio as A
from audio import SR, anvil, boom, click, crash, drive, fade, filt, glass, hat, kick, master, place, reverb, reverse, riser, smash, snare, whoosh, write_wav
from audio5 import bass808, blip, clap, thunk
from audio6 import glock, pop
from audio18 import IR_HALL, IR_ROOM, pluck, reed
import audiotalk as V

F = os.path.dirname(os.path.abspath(__file__))
FILM = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 19
T = V.timeline(FILM)
P, L = T['at'], T['lines']
fr = V.fr
N = int(round(fr(T['total']) * SR))
rng = A.rng
drums, bass, mus, voice, fx = (np.zeros((N, 2)) for _ in range(5))


def sweep(f0, g=0.5):
    place(fx, whoosh(0.34, 500, 7500, peak=0.55), fr(f0) - 0.17, gain=g, pan=(-0.4, 0.4)[f0 % 2])


def hit(f0, g=1.0, deep=78):
    place(fx, boom(1.4, deep, 32, 0.4), fr(f0), gain=0.9 * g)
    place(fx, crash(1.4), fr(f0), gain=0.24 * g)


def chime(f0, notes, g=0.32, step=0.05):
    for k, m in enumerate(notes):
        place(fx, glock(m, 0.7), fr(f0) + step * k, gain=g, pan=-0.3 + 0.6 * k / max(1, len(notes) - 1))


def cheer(f0, dur=3.4, g=0.13, n=110):
    x = np.zeros(int((dur + 0.6) * SR))
    for i in range(n):
        s = V.syllable('aeoy'[i % 4], rng.uniform(0.15, 0.4), rng.uniform(180, 460), rng.uniform(220, 520), robot=False)
        i0 = int(rng.uniform(0, dur) * SR)
        x[i0:i0 + len(s)] += s * rng.uniform(0.2, 0.6)
    place(voice, fade(x, 0.15, 0.7), fr(f0), gain=g)


def beat(bpm, start, line, lead, roots, bright, calm=(), swing=0.0):
    """The band: 808, clap, hats, a plucked line, a lead that comes and goes. bright(t) → 0..1 (glockenspiel and a higher lead)."""
    b4 = 60 / bpm
    bar, s16 = 4 * b4, b4 / 4
    k_, sn, cl = kick(1.2), snare(pitch=0.95, bright=1.0), clap()
    for b in range(int((N / SR - start) / bar) + 1):
        t0 = start + b * bar
        quiet = any(fr(a) - 0.05 <= t0 < fr(z) - 0.3 for a, z in calm)
        hi, r = bright(t0), roots[b % len(roots)]
        at = lambda s: t0 + s * s16 + (swing * s16 if s % 2 else 0)
        kicks = ((0, 6, 10), (0, 7, 10))[b % 2] if bpm > 135 else ((0, 4, 8, 12), (0, 4, 8, 12, 15))[b % 2]
        for s in kicks:
            if quiet and s:
                continue
            place(drums, drive(k_ * 1.2, 1.5), at(s), gain=0.52)
            if bpm > 135 or s % 8 == 0:
                body, sub = bass808(r, s16 * 3.4, dist=3.5)
                place(bass, body, at(s), gain=0.2)
                place(bass, sub, at(s), gain=0.5)
        for s in (8,) if bpm > 135 else (4, 12):
            place(drums, cl, at(s), gain=0.42)
            place(drums, sn, at(s), gain=0.22)
        for s in range(16):
            if quiet and s % 4:
                continue
            place(drums, hat(open_=s == 14 or (bpm < 135 and s % 4 == 2)), at(s), gain=0.19 if s % 2 == 0 else 0.1, pan=(-0.3, 0.35)[s % 2])
        for s, d in line[b % len(line)]:
            place(mus, pluck(r + 24 + d, 0.26, 1.0 + hi), at(s), gain=0.4, pan=(-0.45, 0.45)[s % 2])
        if not quiet and (b % 4 >= 1 or hi):
            for s, m in lead[b % len(lead)]:
                place(mus, reed(m + (12 if hi > 0.8 else 0), s16 * 1.7), at(s), gain=0.2 + 0.05 * hi, pan=0.2)
                if hi:
                    place(mus, glock(m + 12, 0.5), at(s), gain=0.2 * hi, pan=-0.35)


def film19():
    beat(140, fr(P['why']) - 60 / 140 * 4, [[(0, 0), (3, 3), (6, 7), (8, 0), (11, 8), (14, 7)], [(0, 0), (3, 3), (6, 12), (8, 10), (12, 7), (14, 3)]],
         [[(0, 67), (3, 70), (6, 72), (10, 67), (14, 66)], [(0, 67), (4, 63), (8, 65), (12, 62)], [(0, 67), (3, 72), (6, 75), (10, 74), (14, 72)], [(0, 70), (4, 67), (8, 65), (12, 63)]],
         [36, 36, 32, 34], lambda t: 1.0 if fr(P['l1']) - 0.4 < t < fr(P['fake']) - 0.5 or t > fr(P['end']) - 0.5 else 0.0, calm=((P['gone'], P['ale']), (P['fake'], P['real'])))
    n = int(fr(P['ok']) * SR)                                      # the shouting crowd: a drone that rises, then nothing
    t = np.arange(n) / SR
    drone = filt(2 * ((58 * t) % 1) - 1, 'lp', 520) * 0.25 + filt(2 * ((58.7 * t) % 1) - 1, 'lp', 700) * 0.25
    place(mus, fade(drone * np.linspace(0.4, 1.1, n), 0.02, 0.05), 0, gain=0.5)
    place(fx, riser(fr(P['plis']) - 0.1, 180, 5200), 0.05, gain=0.24)
    for f0 in (0, P['bez'], P['plis']):
        place(fx, boom(1.1, 74, 34, 0.3), fr(f0), gain=0.7)
    for f0 in (P['cover'] + 2, P['bez'] + 2, P['plis'] + 1):
        place(fx, pop(74), fr(f0), gain=0.5)
    for k in range(4):                                              # the bot walks up
        place(fx, thunk(95 + 8 * (k % 2)), fr(P['ok'] + 4 + 9 * k), gain=0.35)
    place(fx, whoosh(0.32, 300, 3800, peak=0.85), fr(P['bum']) - 0.3, gain=0.6)
    hit(P['bum'], 1.1)
    place(fx, anvil(1.4), fr(P['bum']), gain=0.4)
    place(fx, glass(1.0, 110), fr(P['bum']), gain=0.45)
    for k in range(9):                                              # the crowd faints, one after another
        place(fx, thunk(70 + 6 * (k % 3)), fr(P['bum'] + 26) + 0.055 * k, gain=0.34, pan=(-0.6, 0.6, 0)[k % 3])
    for k in range(5):
        place(fx, glock(88 + 3 * (k % 2), 0.4), fr(P['why'] + 14 + 34 * k), gain=0.2, pan=(-0.4, 0.4)[k % 2])
    f0 = P['dust'] + 42                                             # the sign falls to pieces
    place(fx, riser(fr(42), 120, 900), fr(P['dust']), gain=0.3)
    place(fx, smash(1.0), fr(f0), gain=0.5)
    place(fx, boom(1.8, 60, 26, 0.5), fr(f0), gain=0.9)
    for k, m in enumerate((67, 66, 65, 64)):                        # a sad little tune after it
        place(fx, reed(m, 0.2 if k < 3 else 0.5, 7), fr(f0 + 4) + 0.17 * k, gain=0.3)
    for k, f1 in enumerate((P['l1'], P['l2'], P['l3'], P['l4'])):
        hit(f1, 0.55)
        chime(f1 + 2, (72 + 2 * k, 76 + 2 * k, 79 + 2 * k), 0.3)
        place(fx, pop(78 + 2 * k), fr(f1), gain=0.5)
    place(fx, boom(1.6, 58, 30, 0.6), fr(P['fake']), gain=0.7)
    place(fx, glass(0.5, 40), fr(P['dont']), gain=0.3)
    hit(P['dont'], 0.6, 66)
    for k in range(4):
        place(fx, thunk(80), fr(P['real'] + 8 + 3 * k), gain=0.6, pan=(-0.6, -0.3, 0.3, 0.6)[k])
    chime(P['real'] + 34, (72, 76, 79, 84, 88), 0.34)
    for f1 in (P['why'], P['gone'], P['fake'], P['nie']):
        sweep(f1)
    cheer(P['l1'], 2.2, 0.09, 70)
    place(fx, thunk(150), fr(P['vs']), gain=0.6)


def film20():
    beat(128, fr(P['no'] + 16), [[(0, 0), (2, 7), (4, 12), (6, 7), (8, 4), (10, 7), (12, 12), (14, 16)], [(0, 0), (2, 7), (4, 12), (6, 14), (8, 16), (10, 14), (12, 12), (14, 7)]],
         [[(0, 72), (3, 76), (6, 79), (8, 76), (12, 74)], [(0, 71), (3, 74), (6, 79), (10, 76), (14, 74)], [(0, 72), (3, 77), (6, 81), (8, 79), (12, 77)], [(0, 74), (4, 76), (8, 79), (12, 83)]],
         [36, 31, 41, 43], lambda t: 1.0 if t > fr(P['inside']) - 0.3 else 0.35, calm=((P['addr'], P['join']),), swing=0.08)
    for k, m in enumerate((60, 64, 67, 64, 60, 64, 67, 72)):        # two friends talk: a plucked nothing, that stops at the price
        if fr(20) + 0.28 * k < fr(P['cost']) - 0.1:
            place(mus, pluck(m, 0.24), fr(P['cover']) + 0.28 * k, gain=0.4, pan=(-0.3, 0.3)[k % 2])
    place(fx, boom(0.9, 80, 36, 0.24), 0, gain=0.6)
    for k in range(4):
        place(fx, thunk(100), fr(P['cover'] + 2 + 7 * k), gain=0.3)
    for k, m in enumerate((67, 66, 65, 63)):                        # „kosztuje…”
        place(fx, reed(m, 0.2 if k < 3 else 0.55, 7), fr(P['cost'] + 26) + 0.17 * k, gain=0.3)
    for k in range(10):
        place(fx, glock(96 - 2 * k, 0.3), fr(P['cost'] + 14) + 0.07 * k, gain=0.17, pan=-0.5 + 0.1 * k)
    place(fx, whoosh(0.26, 300, 3800, peak=0.85), fr(P['no'] + 16) - 0.24, gain=0.6)
    hit(P['no'] + 16, 1.1)
    place(fx, anvil(1.3), fr(P['no'] + 16), gain=0.42)
    for k in range(6):                                              # the tower comes out of the ground
        place(fx, thunk(90 + 14 * k), fr(P['no'] + 18 + 3 * k), gain=0.5)
    for f1 in (P['make'] - 16, P['pick'] - 14):
        place(fx, click(), fr(f1), gain=0.8)
        place(fx, pop(80), fr(f1), gain=0.45)
    for w in [w for w in V.words(next(l for l in L if l['f'] == P['pick'])) if w[2].strip(',. ') in ('PLUGINY', 'MODY', 'CZYSTY')]:
        place(fx, click(), fr(w[0] + 14), gain=0.7)
        place(fx, blip(500, 1300, 0.09), fr(w[0] + 14), gain=0.35)
    hit(P['run'], 0.6)
    chime(P['run'] + 18, (72, 76, 79, 84, 88, 91), 0.34, 0.045)
    n = int(2.6 * SR)                                               # the gate hums
    t = np.arange(n) / SR
    hum = np.sin(2 * np.pi * 110 * t + 3 * np.sin(2 * np.pi * 0.7 * t)) * 0.4 + filt(2 * ((165 * t) % 1) - 1, 'bp', 900, q=0.6) * 0.3
    place(fx, fade(hum, 0.4, 0.8), fr(P['addr'] + 4), gain=0.24)
    chime(P['addr'] + 24, (79, 84, 88), 0.3)
    for i in range(6):
        place(fx, whoosh(0.3, 700, 5200, peak=0.5), fr(P['inside'] - 8 + 11 * i), gain=0.32, pan=(-0.4, 0.4)[i % 2])
        place(fx, pop(72 + 3 * i), fr(P['inside'] + 2 + 11 * i), gain=0.5)
    cheer(P['inside'] + 10, 1.6, 0.13, 70)
    chime(P['zero'] + 10, (76, 80, 83, 88), 0.36)
    for f1 in (P['ui'], P['addr'], P['join'], P['true'], P['end']):
        sweep(f1)
    hit(P['dzis'], 0.8)


(film19 if FILM == 19 else film20)()
# ── the end of both: cheers, fireworks, the name, the loop ──
for i in range(5):
    f0 = P['card'] - 20 + 34 * i
    if fr(f0) < N / SR - 0.5:
        place(fx, filt(A.noise(0.8), 'bp', 1400, q=0.5) * A.expdec(0.8, 0.16), fr(f0), gain=0.36, pan=(-0.6, 0.6, 0)[i % 3])
        place(fx, boom(0.6, 90, 44, 0.12), fr(f0), gain=0.3)
cheer(P['card'], 1.8)
hit(P['card'], 0.95)
hit(P['card'] + 8, 0.55)
place(fx, pop(84), fr(P['card'] + 24), gain=0.6)
place(fx, pop(88), fr(P['card'] + 44), gain=0.5)
place(fx, reverse(crash(0.5)), fr(P['loop']) - 0.4, gain=0.22)
place(fx, boom(0.4, 70, 34, 0.16), fr(P['loop'] + 6), gain=0.7)
for l in L:
    if l.get('who') == 'crowd':
        V.crowd(voice, l, gain=0.75)
    elif l.get('who') == 'friend':
        V.say(voice, l, base=235, robot=False, gain=0.62, pan=0.25)
    else:
        V.say(voice, l, gain=0.62)
d = V.duck_for([l for l in L if l.get('who') != 'crowd'], N)[:, None]
mix = reverb(drums, IR_ROOM, wet=0.08) * (0.35 + 0.65 * d) + bass * (0.3 + 0.7 * d) * 0.85 + reverb(mus, IR_ROOM, wet=0.22) * d * 0.95 + reverb(voice, IR_ROOM, wet=0.1) * 1.25 + reverb(fx, IR_HALL, wet=0.1) * 0.85
mix[-200:] *= np.linspace(1, 0.6, 200)[:, None]
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(F, 'work', 'audio', f'track{FILM}.wav')
os.makedirs(os.path.dirname(out), exist_ok=True)
y = master(mix, ceiling_db=-2.4)
write_wav(out, y)
print(f'{out}: {len(y) / SR:.3f} s')
