"""The soundtrack of TikTok #22 („LINK W BIO”): sounds and music made here (no samples), and the boy's lines (story/lines.py → story/speak.py).
150 BPM; the first drop is frame 984, so the bars are counted from there.  python3 audio22.py [out.wav] → work/audio/track22.wav
The timeline (frames) is the one of render/film22.js – change both."""
import json, os, re, sys
import numpy as np
from scipy.io import wavfile
import audio as A
from audio import SR, anvil, boom, click, crash, drive, expdec, fade, filt, glass, hat, kick, master, noise, place, reverb, reverb_ir, reverse, riser, sine, smash, snare, supersaw, whoosh, write_wav
from audio5 import bass808, blip, clap, thunk
from audio6 import glock, pop
F = os.path.dirname(os.path.abspath(__file__)); FPS, BF, TOTAL, D1 = 60, 24, 2424, 984; S16 = BF / FPS / 4; N = int(round(TOTAL / FPS * SR)); rng = A.rng
js = open(os.path.join(F, 'render', 'film22.js')).read(); T = {k: int(v) for k, v in re.findall(r'(\w+): (\d+)', re.search(r'const T = \{(.*?)\}', js).group(1))}; VOICE = {k: int(v) for k, v in re.findall(r'(\w+): (\d+)', re.search(r'VOICE = \{(.*?)\}', js).group(1))}
fr = lambda f: f / FPS
at = lambda bar, s=0.0: fr(D1) + bar * 16 * S16 + s * S16                       # bars count from the first drop
CH = [(33, [57, 60, 64, 67]), (29, [57, 60, 65, 69]), (36, [55, 60, 64, 67]), (31, [55, 59, 62, 69])]
MEL = [[(0, 81), (3, 84), (6, 88), (8, 86), (11, 84), (14, 86)], [(0, 81), (3, 84), (6, 89), (8, 88), (11, 84), (14, 81)], [(0, 79), (3, 84), (6, 88), (8, 91), (11, 88), (14, 86)], [(0, 86), (3, 83), (6, 79), (8, 83), (11, 86), (14, 88)]]
IR_ROOM, IR_HALL = reverb_ir(0.45, 0.12, lo=300, hi=8500, seed=22), reverb_ir(2.2, 0.6, lo=300, hi=8500, seed=9)
def fd(x, a, r):
    """Fades a stereo sound in and out."""
    n = len(x); i, o = int(a * SR), int(r * SR); g = np.ones(n); g[:i] = np.linspace(0, 1, i); g[-o:] *= np.linspace(1, 0, o); return x * (g[:, None] if x.ndim == 2 else g)
def hum(dur, f0, f1):
    """Fans that start to turn."""
    t = np.arange(int(dur * SR)) / SR; f = f0 + (f1 - f0) * (1 - np.exp(-t / .5)); s = np.sin(2 * np.pi * np.cumsum(f) / SR) * .4 + np.sin(4 * np.pi * np.cumsum(f) / SR) * .2; return fade((s + filt(noise(dur), 'bp', 700, q=.5)[:len(t)] * .7) * (1 - np.exp(-t / .35)), .02, .4)
def wide(x, k): m, sd = (x[:, 0] + x[:, 1]) / 2, (x[:, 0] - x[:, 1]) / 2; return np.stack([m + k * sd, m - k * sd], axis=1)
def build():
    drums, bass, mus, lead, fx, vox = (np.zeros((N, 2)) for _ in range(6)); duck = np.ones(N)
    def push(t, depth=.75, tau=.09, hold=.3):
        i, n = int(t * SR), int(hold * SR); j = min(N, i + n)
        if 0 <= i < N: duck[i:j] = np.minimum(duck[i:j], (1 - depth * np.exp(-np.arange(n) / (tau * SR)))[:j - i])
    k_, sn, cl = kick(1.35), snare(pitch=1.0, bright=1.1), clap(); P = lambda x, f, g=1.0, pan=0.0: place(fx, x, fr(f), gain=g, pan=pan)
    # ── the room: the button, the fans, the lights ──
    P(boom(.9, 80, 38, .3), 0, .7); P(crash(.8), 0, .16); P(supersaw([57, 64, 69, 72], .16, detune=12, decay=.2, cut=7000, hp=300), 0, .3)
    P(click(), 14, 1.3); P(thunk(190), 14, .5); P(hum(3.0, 40, 128), 16, .22); P(riser(.5, 200, 3000), 20, .1)
    for f, m in ((44, 64), (52, 69), (60, 76)): P(glock(m + 12, .9), f, .22, (-.3, .3, 0)[(f // 8) % 3]); P(blip(180, 90, .05), f, .3)
    pad = supersaw([45, 57, 60, 64, 71], fr(260), detune=9, decay=9, cut=1100, hp=140); n = len(pad); pad *= np.minimum(1, np.minimum(np.arange(n) / (1.2 * SR), (n - np.arange(n)) / (.6 * SR)))[:, None]; place(mus, pad, fr(44), gain=.34)
    for f in (100, 107): P(thunk(95), f, .3, -.3)                                 # two steps, the chair, a turn
    P(thunk(70), 116, .85); P(filt(noise(.3), 'bp', 420, q=1.2) * expdec(.3, .08), 116, .5); P(whoosh(.5, 300, 2600), 128, .3); P(whoosh(.35, 250, 1800), 97, .25)
    for f, m in ((160, 76), (166, 83)): P(glock(m, .8), f, .34)
    # ── bored: a sleepy beat, a dull note per clip ──
    for b in range(7):
        f = 168 + 24 * b
        place(drums, filt(k_, 'lp', 900), fr(f), gain=.34 if b % 2 == 0 else 0); place(drums, filt(sn, 'lp', 2600), fr(f), gain=.17 if b % 2 else 0); place(drums, hat(), fr(f + 12), gain=.05)
    for i, (f, m) in enumerate(((276, 60), (303, 58), (327, 56))): place(mus, filt(supersaw([m, m + 3], .5, detune=8, decay=.3, cut=1200, hp=150), 'lp', 1300), fr(f), gain=.4); P(whoosh(.2, 500, 3500), f - 4, .3, (-.3, .3)[i % 2]); P(pop(72 - 2 * i), f, .4)
    P(whoosh(.35, 300, 5200), 224, .28); P(whoosh(.5, 250, 6000), 256, .4)
    # ── the advert ──
    P(reverse(crash(.55)), 372 - 33, .26); P(whoosh(.3, 500, 8000), 348, .5); P(boom(1.4, 82, 34, .42), 376, 1.0); P(anvil(1.5), 376, .5); P(crash(1.5), 376, .3); P(smash(.5), 376, .28)
    def ad(f0, beats, g):
        for b in range(beats):
            t = fr(f0 + 24 * b); place(drums, drive(k_ * 1.2, 1.5), t, gain=.62 * g); push(t); place(drums, hat(open_=True), t + 2 * S16, gain=.16 * g)
            if b % 2: place(drums, cl, t, gain=.42 * g); place(drums, sn, t, gain=.3 * g)
            r, ch = CH[(b // 2) % 4]
            for s in (0, 1.5, 3): place(mus, supersaw([m + 12 for m in ch], S16 * 1.3, detune=15, decay=.22, cut=6500, hp=260), t + s * S16, gain=.3 * g)
            body, sub = bass808(r + 12, S16 * 3.4, dist=4.0); place(bass, body, t, gain=.28 * g); place(bass, sub, t, gain=.5 * g)
    ad(372, 3, 1.0); ad(564, 2, .85)
    for f in (396, 420, 588): P(whoosh(.22, 800, 7000), f - 9, .34)
    # ── what is that? – everything goes down but the heart ──
    P(whoosh(.4, 5000, 400), 444, .4); place(mus, fd(filt(supersaw([45, 57, 60, 64], 2.2, detune=10, decay=4, cut=900, hp=120), 'lp', 900), .2, .5), fr(444), gain=.3)
    P(pop(84), 474, .7); P(blip(500, 1300, .1), 474, .5)
    for f in (456, 480, 504, 528, 552): P(boom(.3, 60, 40, .08), f, .5)
    P(riser(.9, 300, 7000), 510, .16)
    for b in range(4): t = fr(612 + 24 * b); place(drums, k_, t, gain=.4); place(drums, hat(), t + 2 * S16, gain=.1); place(mus, supersaw([m + 12 for m in CH[(b // 2) % 4][1]], S16 * 1.2, detune=12, decay=.14, cut=2600, hp=300), t + 2 * S16, gain=.2)
    # ── the clicks and the way to the website: every beat a little higher ──
    for f in (697, 720, 786, 846): P(click(), f, 1.25); P(blip(800, 1500, .08), f, .45)
    P(whoosh(.4, 400, 6000), 726, .42, .3); P(whoosh(.45, 400, 7000), 796, .45); P(pop(76), 852, .7)
    for b in range(12):
        f = 696 + 24 * b; t = fr(f); up = b / 11
        if f < 960: place(drums, drive(k_, 1.2), t, gain=.42 + .12 * up)
        r, ch = CH[(b // 4) % 4]
        for s in (0, 2): place(mus, supersaw([m + 12 for m in ch], S16 * 1.3, detune=13, decay=.13, cut=1500 + 5200 * up, hp=300), t + s * S16, gain=.2 + .08 * up)
        if b % 2: place(drums, cl, t, gain=.2 + .1 * up)
    for i in range(20): P(blip(500 + 45 * i, 560 + 45 * i, .03), 858 + 2 * i, .16, (-.3, .3)[i % 2])      # the bar fills
    P(glock(88, .8), 896, .5); P(glock(95, .9), 899, .4); P(boom(.8, 76, 38, .25), 900, .6); P(riser(fr(118), 220, 10500), 862, .34)
    for k in range(20): place(drums, sn, fr(912 + 3.4 * k), gain=.05 + .017 * k)
    # ── the drops ──
    for f, g in ((T['home'], 1.0), (T['stand'], 1.05), (T['end'], .85)): P(boom(1.7, 80, 31, .48), f, .95 * g); P(crash(1.8), f, .32 * g); P(anvil(1.3), f, .3 * g); P(filt(noise(.8), 'hp', 3500) * expdec(.8, .18), f, .2 * g)
    def bar(b, up=0, s0=0, s1=16, thin=False):
        r, ch = CH[b % 4]; r += up; ch = [m + up for m in ch]
        for s in (0, 3, 6, 8, 11, 14) if b % 2 else (0, 4, 8, 11, 14):
            if s0 <= s < s1: place(drums, drive(k_ * 1.25, 1.6), at(b, s), gain=.62); push(at(b, s))
        for s in (4, 12):
            if s0 <= s < s1: place(drums, sn, at(b, s), gain=.36); place(drums, cl, at(b, s), gain=.42)
        for s in range(s0, s1): place(drums, hat(open_=s % 4 == 2), at(b, s), gain=.19 if s % 4 == 2 else .1 + .03 * (s % 2), pan=(-.25, .25)[s % 2])
        for s, d in ((0, 3.6), (4, 3.4), (8, 2.6), (11, 2.6), (14, 1.8)):
            if s0 <= s < s1: body, sub = bass808(r + 12 if r < 34 else r, S16 * d, dist=4.0); place(bass, body, at(b, s), gain=.3); place(bass, sub, at(b, s), gain=.55)
        for s, d in ((0, 2.6), (3, 2.6), (6, 4.0), (10, 2.0), (12, 3.6)):
            if s0 <= s < s1: place(mus, supersaw([m + 12 for m in ch], S16 * d, detune=16, decay=.3, cut=7400, hp=240), at(b, s), gain=.33)
        for s, m in MEL[b % 4]:
            if s0 <= s < s1: place(lead, glock(m + up, .7), at(b, s), gain=.34, pan=(-.2, .2)[s % 2]); place(lead, supersaw([m + up], S16 * 2.2, detune=9, decay=.2, cut=8200, hp=600), at(b, s), gain=.2)
    for b in range(4): bar(b)
    bar(4, 0, 0, 8)
    for s in range(8): place(drums, sn, at(4, 8 + s), gain=.07 + .035 * s); place(mus, supersaw([m + 12 for m in CH[0][1]], S16 * .9, detune=13, decay=.12, cut=1500 + 800 * s, hp=300), at(4, 8 + s), gain=.16 + .014 * s)
    P(riser(fr(46), 350, 10000), T['menu'], .3); P(click(), T['graj'] + 26, 1.3); P(blip(700, 1600, .1), T['graj'] + 26, .5); P(whoosh(.4, 300, 7000), T['menu'] - 14, .5)
    for b in range(5, 11): bar(b, 3) if b != 9 else (bar(b, 3, 0, 2), bar(b, 3, 4, 16))
    # the cuts: air, then weight
    for i, f in enumerate([T[k] for k in ('kurde', 'wings', 'cape', 'season', 'reforge', 'fps', 'graj', 'panel', 'kuznia', 'tnt', 'dance', 'fly')] + [T['wings'] + 24, T['wings'] + 48]): P(whoosh(.24, 700, 7500, peak=.6), f - 10, .36, (-.4, .4)[i % 2]); P(thunk(140), f, .36)
    for i in range(6): f = T['skies'] + 24 * i; P(whoosh(.2, 1200, 9000), f - 8, .3, (-.5, .5)[i % 2]); P(glock((88, 91, 95, 93, 96, 100)[i] , 1.0), f, .3, (.4, -.4)[i % 2])
    for f in (T['kuznia'] + 20, T['kuznia'] + 42, T['kuznia'] + 62): P(click(), f, .8); P(anvil(.6), f, .22)
    for k in range(5): P(blip(1400 + 160 * k, 1400 + 160 * k, .03), T['tnt'] + 6 + 11 * k, .34)            # the fuse
    x = T['tnt'] + 60; P(boom(1.6, 70, 28, .5), x, 1.1); P(smash(1.0), x, .55); P(filt(noise(1.2), 'lp', 900) * expdec(1.2, .3), x, .7)
    P(glass(.9), T['enter'], .3); P(filt(noise(.5), 'hp', 2500) * expdec(.5, .05), T['enter'] + 6, .5); P(boom(1.2, 74, 32, .35), T['enter'] + 6, .7); P(whoosh(1.1, 300, 4200), T['fly'] - 6, .4)
    # ── „za darmo?!” ── a tape stops, a held chord, a light beat while he talks to us
    t = np.arange(int(.45 * SR)) / SR; P(fade(drive(np.sin(2 * np.pi * np.cumsum(420 * (1 - t / .45) ** 2 + 20) / SR), 3) * (1 - t / .45) ** .5, .002, .02), T['wow'], .34); P(pop(86), T['wow'] + 4, .5)
    for b, f in enumerate(range(T['wow'], T['end'], 96)): c = supersaw([m + 3 for m in CH[b % 4][1]] + [CH[b % 4][0] + 15], fr(96), detune=11, decay=3, cut=2100, hp=160); place(mus, fd(c, .05, .2), fr(f), gain=.26)
    P(whoosh(.5, 300, 5000), T['turn'] + 6, .45); P(thunk(80), T['turn'] + 46, .5)
    for b in range(8): t0 = T['turn'] + 24 * b; place(drums, k_, fr(t0), gain=.42); push(fr(t0), .5); place(drums, hat(open_=True), fr(t0 + 12), gain=.12); (b % 2) and place(drums, cl, fr(t0), gain=.26)
    for s, m in MEL[0] + [(16 + a, b) for a, b in MEL[1]]: place(lead, glock(m + 3, .7), fr(T['turn'] + 6 * s), gain=.2, pan=(-.2, .2)[s % 2])
    P(riser(fr(60), 300, 9000), T['end'] - 60, .26); [P(pop(84 + 4 * i), T['turn'] + 104 + 16 * i, .5) for i in range(3)]
    # ── the end card ──
    b = supersaw([m + 15 for m in CH[0][1]], fr(90), detune=16, decay=1.2, cut=7000, hp=200); place(mus, fd(b, .003, .5), fr(T['end']), gain=.42); body, sub = bass808(48, fr(80), dist=4); place(bass, sub, fr(T['end']), gain=.7); place(bass, body, fr(T['end']), gain=.3)
    P(anvil(1.7), T['end'] + 12, .55); P(pop(88), T['end'] + 28, .6); [place(lead, glock(m + 3, 1.0), fr(T['end'] + 6 * s), gain=.34) for s, m in MEL[2]]; place(drums, cl, fr(T['end'] + 24), gain=.3); place(drums, k_, fr(T['end'] + 48), gain=.5)
    # ── his voice: in front, in a small room; the music steps back while he talks ──
    talk = np.zeros(N)
    for k, f in VOICE.items():
        sr, v = wavfile.read(os.path.join(F, 'work', 'story', 'voice', f'{k}.wav')); assert sr == SR; v = v.astype(float) / 32768; v = v + .35 * filt(v, 'bp', 3200, q=.8); place(vox, v, fr(f), gain=1.0); i = int(fr(f) * SR); talk[max(0, i - int(.05 * SR)):i + len(v)] = 1
    w = int(.07 * SR); talk = np.convolve(talk, np.hanning(w) / np.hanning(w).sum(), 'same')[:, None]; d = duck[:, None]
    ha = int(.012 * SR); mus2 = mus.copy(); mus2[ha:, 1] = mus[:-ha, 0] * .94; echo = np.zeros_like(lead); q = int(3 * S16 * SR); echo[q:, 0] += lead[:-q, 1] * .36; echo[2 * q:, 1] += lead[:-2 * q, 0] * .22
    m = reverb(drums, IR_ROOM, wet=.07) * (1 - .35 * talk) + bass * (.25 + .75 * d) * .8 * (1 - .3 * talk) + reverb(wide(mus2, 1.6), IR_HALL, wet=.14) * (.2 + .8 * d) * .95 * (1 - .68 * talk) + reverb(lead + wide(echo, 1.6), IR_HALL, wet=.2) * .95 * (1 - .7 * talk) + reverb(fx, IR_ROOM, wet=.1) * (1 - .25 * talk)
    n = int(.008 * SR)
    for f in (T['home'], T['stand']): a, b = int(fr(f - 5) * SR), int(fr(f) * SR); m[a - n:a] *= np.linspace(1, 0, n)[:, None]; m[a:b] = 0
    m[-int(.12 * SR):] *= np.linspace(1, 0, int(.12 * SR))[:, None]
    return m + reverb(vox, IR_ROOM, wet=.09) * 1.6
if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(F, 'work', 'audio', 'track22.wav'); os.makedirs(os.path.dirname(out), exist_ok=True); y = master(build(), ceiling_db=-2.4); write_wav(out, y); print(f'{out}: {len(y) / SR:.3f} s')
