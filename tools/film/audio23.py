"""The soundtrack of TikTok #23 („SEZON 1 – KUŹNIA FENIKSA”), made here (no samples, no voices): a trailer in the forge at 128.6 BPM – anvils on the
beat, low brass, a choir of saws, taiko; it lifts by three semitones for „tylko w styczniu”.  python3 audio23.py [out.wav] → work/audio/track23.wav
One beat = 28 frames, a bar = 112, 14 bars = 1568 frames; the grid is the one of render/film23.js – change both. The last beat runs into frame 0."""
import os, sys
import numpy as np
import audio as A
from audio import SR, anvil, boom, click, crash, drive, expdec, fade, filt, hat, kick, master, noise, place, reese, reverb, reverb_ir, reverse, riser, smash, snare, supersaw, tom, whoosh, write_wav
from audio5 import bass808, blip, clap, thunk
from audio6 import glock, pop
F = os.path.dirname(os.path.abspath(__file__)); FPS, BF, BARS = 60, 28, 14; S16 = BF / FPS / 4; N = int(round(BARS * 4 * BF / FPS * SR)); rng = A.rng
fr = lambda f: f / FPS
at = lambda bar, s=0.0: (bar * 16 + s) * S16
# Dm – Bb – Gm – A: the old way of saying „something wakes up”
CH = [(26, [50, 57, 62, 65]), (34, [50, 58, 62, 65]), (31, [50, 55, 62, 67]), (33, [49, 57, 61, 64])]
MEL = [[(0, 74), (4, 77), (6, 76), (8, 74), (12, 81)], [(0, 82), (4, 81), (6, 77), (8, 74), (12, 77)], [(0, 79), (4, 82), (6, 81), (8, 79), (12, 86)], [(0, 85), (4, 81), (8, 88), (12, 85)]]
IR_ROOM, IR_HALL = reverb_ir(.7, .2, lo=250, hi=8000, seed=23), reverb_ir(3.2, .95, lo=200, hi=7500, seed=5)
def fire(dur): x = filt(noise(dur), 'bp', 700, q=.5); return fade(x * np.repeat(rng.uniform(.3, 1., int(dur * 60) + 2), SR // 60)[:len(x)], .3, .6)
def wide(x, k): m, sd = (x[:, 0] + x[:, 1]) / 2, (x[:, 0] - x[:, 1]) / 2; return np.stack([m + k * sd, m - k * sd], axis=1)
def build():
    drums, low, mus, lead, fx = (np.zeros((N, 2)) for _ in range(5)); duck = np.ones(N); P = lambda x, f, g=1.0, pan=0.0: place(fx, x, fr(f), gain=g, pan=pan)
    def push(t, depth=.7, tau=.1, hold=.32):
        i, n = int(t * SR), int(hold * SR); j = min(N, i + n)
        if 0 <= i < N: duck[i:j] = np.minimum(duck[i:j], (1 - depth * np.exp(-np.arange(n) / (tau * SR)))[:j - i])
    k_, sn, cl = kick(1.4), snare(pitch=.86, bright=1.0), clap(); up = lambda b: 3 if b >= 11 else 0
    def chord(b, s, d, g, cut=5200): r, ch = CH[b % 4]; place(mus, supersaw([m + 12 + up(b) for m in ch], S16 * d, detune=17, decay=.5, cut=cut, hp=200), at(b, s), gain=g)
    def beat(b, s0=0, s1=16, full=True):
        r, ch = CH[b % 4]; r += up(b)
        for s in (0, 6, 8, 10) if b % 2 == 0 else (0, 6, 8, 11, 14):
            if s0 <= s < s1: place(drums, drive(k_ * 1.25, 1.7), at(b, s), gain=.64); push(at(b, s))
        for s in (4, 12):
            if s0 <= s < s1: place(drums, sn, at(b, s), gain=.42); place(drums, cl, at(b, s), gain=.4); place(fx, anvil(.7), at(b, s), gain=.2)
        for s in range(s0, s1):
            place(drums, hat(open_=s % 4 == 2), at(b, s), gain=.17 if s % 4 == 2 else .09, pan=(-.25, .25)[s % 2])
            if s in (2, 3, 7, 13, 14, 15): place(drums, tom(82 + 14 * (s % 3)), at(b, s), gain=.26, pan=(-.4, .4)[s % 2])
        for s, d in ((0, 5.4), (6, 1.8), (8, 3.6), (12, 3.6)):
            if s0 <= s < s1: body, sub = bass808(r + 12, S16 * d, dist=4.5); place(low, body, at(b, s), gain=.32); place(low, sub, at(b, s), gain=.55)
        if full:
            for s, d in ((0, 5.6), (6, 2.0), (8, 7.4)):
                if s0 <= s < s1: chord(b, s, d, .34)
        for s, m in MEL[b % 4]:
            if s0 <= s < s1: place(lead, supersaw([m + up(b), m - 12 + up(b)], S16 * 3.6, detune=11, decay=.42, cut=7600, hp=320), at(b, s), gain=.27); place(lead, glock(m + 12 + up(b), .8), at(b, s), gain=.16, pan=(-.25, .25)[s % 2])
    # ── the hook: it rises out of the ash ──
    P(boom(1.7, 78, 30, .5), 0, .9); P(crash(1.6), 0, .28); P(smash(.6), 0, .25); P(fire(2.0), 0, .34)
    chord(0, 0, 14, .3, 2400); place(mus, supersaw([38, 45, 50, 57], fr(104), detune=12, decay=5, cut=1500, hp=70), fr(6), gain=.34)
    for i, f in enumerate((28, 56)): P(boom(1.0, 74, 34, .3), f, .6); P(anvil(1.2), f, .42); P(tom(90), f, .5)
    P(riser(fr(58), 200, 9500), 52, .34); [place(drums, sn, fr(84 + 3.5 * k), gain=.06 + .035 * k) for k in range(8)]
    # ── the hammer: up – silence – down ──
    P(whoosh(.45, 250, 3800), 116, .5); S = 112 + 34; P(boom(2.0, 84, 28, .6), S, 1.2); P(anvil(2.2), S, .9); P(crash(2.0), S, .36); P(smash(.8), S, .4); P(filt(noise(1.0), 'hp', 3200) * expdec(1.0, .2), S, .26)
    P(boom(1.0, 74, 34, .3), S + 8, .5); P(anvil(1.1), S + 8, .35); chord(1, 6, 8, .32, 3600); P(riser(fr(44), 300, 10000), 178, .32); [place(drums, sn, at(1, 12 + .5 * k), gain=.07 + .04 * k) for k in range(8)]
    # ── the season ──
    for b in range(2, 8): beat(b)
    for f in (224, 896): P(boom(1.7, 80, 31, .48), f, .95); P(crash(1.8), f, .32); P(anvil(1.3), f, .34)
    for i, f in enumerate((336, 448, 504, 560, 616, 672, 728, 784, 1120)): P(whoosh(.26, 600, 7500, peak=.6), f - 11, .4, (-.4, .4)[i % 2]); P(thunk(120), f, .42); P(anvil(.8), f, .3)
    for f in (448, 504, 560, 616): P(filt(noise(.3), 'hp', 5000) * expdec(.3, .06), f + 16, .3); P(whoosh(.22, 1800, 9500), f + 10, .34)        # a blade
    P(fire(1.6), 728, .4); P(whoosh(1.0, 300, 4000), 726, .4); [P(anvil(.9), 784 + f, .4) for f in (24, 52, 80)]
    # ── the launcher: lighter, then the rewards ──
    beat(8, full=False); beat(9); [P(blip(700 + 90 * i, 900 + 90 * i, .05), 896 + 42 + 5 * i, .2, (-.3, .3)[i % 2]) for i in range(8)]
    P(click(), 896 + 96, 1.2); [P(glock(86 + (0, 3, 7, 10)[i], 1.0), 1008 + 12 * i, .42, (-.3, .3)[i % 2]) for i in range(4)]; P(filt(noise(.9), 'hp', 6000) * expdec(.9, .2), 1008, .16)
    # ── two paths ──
    beat(10, 0, 12, full=False); chord(10, 0, 12, .24, 2600)
    for f, m in ((1132, 74), (1160, 81)): P(thunk(130), f + 6, .5); P(glock(m, 1.0), f + 6, .4); P(whoosh(.3, 500, 6000), f - 6, .34)
    P(riser(fr(58), 260, 10500), 1174, .34); [place(drums, sn, at(10, 12 + .5 * k), gain=.07 + .045 * k) for k in range(8)]
    # ── only in January, and the end ──
    beat(11); beat(12); beat(13, 0, 12); [P(whoosh(.2, 1000, 9000), 1232 + 28 * i - 8, .34, (-.5, .5)[i % 2]) or P(anvil(.7), 1232 + 28 * i, .3) for i in range(4)]
    for f, g in ((1232, 1.0), (1344, .9)): P(boom(1.7, 82, 31, .48), f, g); P(crash(1.8), f, .34); P(smash(.5), f, .25)
    P(anvil(1.6), 1356, .5); P(pop(86), 1374, .6); P(reverse(crash(.8)), 1568 - 48, .3); P(riser(fr(40), 300, 8000), 1528, .22)
    d = duck[:, None]; ha = int(.013 * SR); mus2 = mus.copy(); mus2[ha:, 1] = mus[:-ha, 0] * .94; echo = np.zeros_like(lead); q = int(3 * S16 * SR); echo[q:, 0] += lead[:-q, 1] * .34; echo[2 * q:, 1] += lead[:-2 * q, 0] * .2
    m = reverb(drums, IR_ROOM, wet=.12) + low * (.25 + .75 * d) * .82 + reverb(wide(mus2, 1.6), IR_HALL, wet=.24) * (.22 + .78 * d) + reverb(lead + wide(echo, 1.6), IR_HALL, wet=.26) * .95 + reverb(fx, IR_HALL, wet=.12)
    n = int(.008 * SR)
    for f in (S, 224): a, b = int(fr(f - 5) * SR), int(fr(f) * SR); m[a - n:a] *= np.linspace(1, 0, n)[:, None]; m[a:b] = 0
    m[-200:] *= np.linspace(1, .6, 200)[:, None]; return m
if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(F, 'work', 'audio', 'track23.wav'); os.makedirs(os.path.dirname(out), exist_ok=True); y = master(build(), ceiling_db=-2.4); write_wav(out, y); print(f'{out}: {len(y) / SR:.3f} s')
