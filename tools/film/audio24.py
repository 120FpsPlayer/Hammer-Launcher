"""The soundtracks of TikToks #24 – #29, all made here (no samples; the voices are the program's own, story/speak.py).
    python3 audio24.py 24|25|…|29 → work/audio/track<n>.wav           150 BPM: a beat = 24 frames, a bar = 96; the grids are the ones of render/film<n>.js"""
import json, os, sys
import numpy as np
from scipy.io import wavfile
import audio as A
from audio import SR, anvil, boom, click, crash, drive, expdec, fade, filt, glass, hat, kick, master, noise, place, reese, reverb, reverb_ir, reverse, riser, smash, snare, supersaw, sweep_filt, tom, whoosh, write_wav
from audio5 import bass808, blip, clap, cowbell, thunk
from audio6 import glock, pop
from audio12 import scratch, metal
from audio15 import amp, chord_dry, ks, lead_line, midi as hz
from audio16 import brass, strings, thunder
F = os.path.dirname(os.path.abspath(__file__)); FPS, BF = 60, 24; S16 = BF / FPS / 4; fr = lambda f: f / FPS; rng = np.random.default_rng(7)
IR_ROOM, IR_HALL = reverb_ir(.6, .18, lo=250, hi=8000, seed=23), reverb_ir(2.8, .85, lo=200, hi=7500, seed=5)
growl = lambda *a: (lambda x, y: x + np.stack([y, y], 1)[:len(x)] * .6 if x.ndim == 2 else x + y * .6)(*reese(*a))
def wide(x, k): m, sd = (x[:, 0] + x[:, 1]) / 2, (x[:, 0] - x[:, 1]) / 2; return np.stack([m + k * sd, m - k * sd], axis=1)
def fd(x, a, r): n = len(x); i, o = max(1, min(n, int(a * SR))), max(1, min(n, int(r * SR))); g = np.ones(n); g[:i] *= np.linspace(0, 1, i); g[-o:] *= np.linspace(1, 0, o); return x * (g[:, None] if x.ndim == 2 else g)
def crackle(dur, k=1.): x = filt(noise(dur), 'bp', 900, q=.4) * .25; n = len(x); [x.__setitem__(slice(i, i + 200), x[i:i + 200] + k * rng.uniform(.3, 1) * np.exp(-np.arange(min(200, n - i)) / 26) * rng.choice([-1, 1])) for i in rng.integers(0, max(1, n - 220), int(dur * 26))]; return fd(x, .3, .5)
def splash(dur=.9): return fd(filt(noise(dur), 'bp', 1500, q=.5) * expdec(dur, .22) + filt(noise(dur), 'hp', 4200) * expdec(dur, .1) * .6, .012, .2)
def fans(dur, f0, f1): t = np.arange(int(dur * SR)) / SR; f = f0 + (f1 - f0) * (t / dur) ** 1.3; p = 2 * np.pi * np.cumsum(f) / SR; return fd(np.tanh(1.6 * (np.sin(p) * .5 + np.sin(2.01 * p) * .32 + np.sin(5.03 * p) * .15)) * .6 + filt(noise(dur), 'bp', 1400, q=.5)[:len(t)] * (.35 + .5 * t / dur), .05, .25)
def tape(dur, up=False): t = np.arange(int(dur * SR)) / SR; u = t / dur; f = 60 + 900 * (u if up else 1 - u) ** 2; return fd(drive(np.sin(2 * np.pi * np.cumsum(f) / SR) + .5 * np.sin(4 * np.pi * np.cumsum(f) / SR), 3) * (.4 + .6 * (u if up else 1 - u)), .004, .03)
def horn(ms, dur): x = filt(brass(ms, dur), 'lp', 1900); return x
class Song:
    def __init__(s, frames): s.N = int(round(frames / FPS * SR)); s.b = {k: np.zeros((s.N, 2)) for k in ('drums', 'low', 'mus', 'lead', 'fx', 'vox')}; s.duck = np.ones(s.N); s.say_ = np.ones(s.N); s.mutes = []; s.k, s.sn, s.cl = kick(1.35), snare(pitch=.95, bright=1.05), clap()
    def put(s, bus, x, t, g=1., pan=0.): place(s.b[bus], x, t, gain=g, pan=pan)
    def P(s, x, f, g=1., pan=0.): s.put('fx', x, fr(f), g, pan)
    def push(s, t, depth=.7, tau=.09, hold=.3):
        i, n = int(t * SR), int(hold * SR); j = min(s.N, i + n)
        if 0 <= i < s.N: s.duck[i:j] = np.minimum(s.duck[i:j], (1 - depth * np.exp(-np.arange(n) / (tau * SR)))[:j - i])
    def at(s, bar, step=0.): return (bar * 16 + step) * S16
    def drums(s, b, kicks=(0, 4, 8, 12), snares=(4, 12), hats=1, s0=0, s1=16, g=1., heavy=1.6):
        for q in kicks: (s0 <= q < s1) and (s.put('drums', drive(s.k * 1.25, heavy), s.at(b, q), .62 * g), s.push(s.at(b, q)))
        for q in snares: (s0 <= q < s1) and (s.put('drums', s.sn, s.at(b, q), .36 * g), s.put('drums', s.cl, s.at(b, q), .4 * g))
        if hats: [s.put('drums', hat(open_=q % 4 == 2), s.at(b, q), (.17 if q % 4 == 2 else .09) * g, (-.25, .25)[q % 2]) for q in range(s0, s1, 1 if hats > 1 else 2)]
    def bass(s, b, r, pat=((0, 3.6), (4, 3.4), (8, 3.4), (12, 3.4)), s0=0, s1=16, g=1., dist=4.):
        for q, d in pat:
            if s0 <= q < s1: x, y = bass808(r + 12 if r < 34 else r, S16 * d, dist=dist); s.put('low', x, s.at(b, q), .28 * g); s.put('low', y, s.at(b, q), .52 * g)
    def chords(s, b, ch, pat=((0, 2.6), (3, 2.6), (6, 4.), (10, 2.), (12, 3.6)), s0=0, s1=16, g=1., cut=7000, decay=.3, up=12):
        for q, d in pat: (s0 <= q < s1) and s.put('mus', supersaw([m + up for m in ch], S16 * d, detune=15, decay=decay, cut=cut, hp=220), s.at(b, q), .32 * g)
    def tune(s, b, mel, s0=0, s1=16, g=1., up=0, saw=True, bell=True):
        for q, m in mel:
            if s0 <= q < s1: bell and s.put('lead', glock(m + up, .7), s.at(b, q), .3 * g, (-.2, .2)[int(q) % 2]); saw and s.put('lead', supersaw([m + up], S16 * 2.4, detune=9, decay=.24, cut=8200, hp=500), s.at(b, q), .22 * g)
    def hit(s, f, g=1.): s.P(boom(1.7, 80, 31, .48), f, .95 * g); s.P(crash(1.8), f, .32 * g); s.P(anvil(1.3), f, .28 * g); s.P(filt(noise(.8), 'hp', 3500) * expdec(.8, .18), f, .2 * g)
    def cut(s, f, i=0, g=1.): s.P(whoosh(.24, 700, 7500, peak=.6), f - 10, .36 * g, (-.4, .4)[i % 2]); s.P(thunk(140), f, .36 * g)
    def roll(s, f0, f1, g=1.): n = 10; [s.put('drums', s.sn, fr(f0 + (f1 - f0) * (i / n) ** .8), (.06 + .035 * i) * g) for i in range(n)]
    def voice(s, k, f, g=1., pan=0., low=None, wet=0., duck=.5):
        sr, x = wavfile.read(f'{F}/work/story/voice/{k}.wav'); x = x.astype(float) / (32768 if x.dtype == np.int16 else 1); x = x if x.ndim == 1 else x.mean(1); assert sr == SR
        if low: x = filt(x, 'lp', low, order=2)
        y = np.stack([x, x], 1); y = reverb(np.vstack([y, np.zeros((int(.6 * SR), 2))]), IR_ROOM, wet=wet) if wet else y; s.put('vox', y, fr(f), g, pan); i, j = int(fr(f - 4) * SR), min(s.N, int(fr(f) * SR) + len(x)); i = max(0, i); e = np.full(j - i, duck); r = int(.05 * SR); e[:r] = np.linspace(1, duck, r); e[-r:] = np.linspace(duck, 1, r); s.say_[i:j] = np.minimum(s.say_[i:j], e)
    def mute(s, f0, f1): s.mutes.append((f0, f1))
    def done(s, wet=.2, loop=False):
        B = s.b; d = s.duck[:, None]; v = s.say_[:, None]; ha = int(.013 * SR); mus = B['mus'].copy(); mus[ha:, 1] = B['mus'][:-ha, 0] * .94; lead = B['lead']; echo = np.zeros_like(lead); q = int(3 * S16 * SR); echo[q:, 0] += lead[:-q, 1] * .3; echo[2 * q:, 1] += lead[:-2 * q, 0] * .18
        m = (reverb(B['drums'], IR_ROOM, wet=.1) * (.35 + .65 * v) + B['low'] * (.25 + .75 * d) * .68 * (.5 + .5 * v) + reverb(wide(mus, 1.5), IR_HALL, wet=wet) * (.25 + .75 * d) * 2.1 * v + reverb(lead + wide(echo, 1.6), IR_HALL, wet=.24) * 2.2 * v + reverb(B['fx'], IR_HALL, wet=.1) * (.3 + .7 * v))[:s.N]
        n = int(.006 * SR)
        for f0, f1 in s.mutes: a, b = int(fr(f0) * SR), min(s.N, int(fr(f1) * SR)); m[max(0, a - n):a] *= np.linspace(1, 0, a - max(0, a - n))[:, None]; m[a:b] = 0
        m = m + B['vox'] * 1.15; m[-300:] *= np.linspace(1, .5, 300)[:, None]; return m
tl = lambda n: json.load(open(f'{F}/render/timeline{n}.json'))

def t24():
    """The band: guitar – drums – trumpet – the DJ – everybody; then the camp fire."""
    s = Song(15 * 96); CH = [(40, [52, 59, 64, 67]), (36, [48, 55, 60, 64]), (43, [55, 59, 62, 67]), (38, [50, 57, 62, 66])]; MEL = [[(0, 76), (3, 79), (6, 83), (8, 81), (11, 79), (14, 78)], [(0, 76), (4, 79), (6, 76), (8, 72), (12, 74)], [(0, 74), (3, 79), (6, 83), (8, 86), (12, 83)], [(0, 81), (4, 78), (8, 74), (10, 76), (12, 78)]]
    gt = lambda r, d, mute, sd: amp(chord_dry(r, d, mute=mute, seed=sd), 8)
    def guitar(b, g=1., s0=0, s1=16):
        r = CH[b % 4][0]; r = r if r >= 40 else r + 12
        for q, d, m in ((0, 3.6, 0), (4, .9, 1), (5, .9, 1), (6, 2.6, 0), (9, .9, 1), (10, 1.8, 0), (12, .9, 1), (13, .9, 1), (14, 1.8, 0)):
            if s0 <= q < s1: [s.put('mus', gt(r, S16 * d, bool(m), b * 16 + q + k), s.at(b, q), .17 * g, p) for k, p in ((0, -.75), (5, .75))]
    def solo(b, g=1.): [s.put('lead', np.stack([y, y], 1), s.at(b, q), .24 * g) for q, m in MEL[b % 4] for y in [amp(ks(hz(m), S16 * 3, .9975, .25, .14, seed=q), 10)]]
    def trumpet(b, g=1.): [s.put('lead', brass([m - 12, m], S16 * 2.6), s.at(b, q), .34 * g) for q, m in MEL[b % 4]]
    s.P(crash(1.8), 0, .34); s.P(boom(1.4, 80, 34, .4), 0, .8); guitar(0, 1.5); solo(0, 1.1); guitar(1, 1.5); solo(1, 1.1)
    for b in (0, 1): [s.put('drums', hat(), s.at(b, q), .1) for q in range(0, 16, 4)]; s.put('drums', s.k, s.at(b, 0), .5)
    [s.put('drums', tom(150 - 16 * i), s.at(1, 12 + i), .42, (-.4, -.1, .2, .5)[i]) for i in range(4)]; s.hit(192, .9)
    s.drums(2, kicks=(0, 3, 6, 10), hats=2, g=1.25); guitar(2, .8); s.bass(2, CH[2][0], g=.9); [s.put('drums', tom(170 - 12 * i), s.at(2, 12 + i), .36, (-.5, -.2, .2, .5)[i]) for i in range(4)]
    s.cut(288); s.drums(3, kicks=(0, 3, 6, 10), hats=2); guitar(3, .7); trumpet(3, 1.3); s.bass(3, CH[3][0])
    s.cut(384, 1); s.drums(4, kicks=(0, 3, 6, 10), hats=2, s1=12); s.chords(4, CH[0][1], g=1.1); s.P(scratch(.4), 386, .5, -.3); s.P(scratch(.3, 2), 432, .45, .3); s.bass(4, CH[0][0], s1=12); s.P(riser(fr(46), 300, 10000), 432, .34); s.roll(444, 479)
    s.hit(480, 1.15)
    for b in range(5, 8): s.drums(b, kicks=(0, 3, 6, 8, 11, 14), hats=2, g=1.1); guitar(b, .95); s.chords(b, CH[b % 4][1], g=.7); trumpet(b, 1.); solo(b, .8); s.bass(b, CH[b % 4][0], g=1.05)
    s.P(crash(1.6), 624, .3); s.roll(744, 767)
    for b in range(8, 11): s.drums(b, kicks=(0, 3, 6, 8, 11, 14), hats=2); guitar(b, .9); s.chords(b, CH[b % 4][1], g=.8); s.tune(b, MEL[b % 4], g=.9); s.bass(b, CH[b % 4][0])
    for i in range(6): s.cut(768 + 48 * i, i, 1.1)
    s.P(glock(91, 1.), 770, .5); s.P(boom(1.6, 70, 28, .5), 818, 1.); s.P(smash(.9), 818, .5); s.P(whoosh(.35, 300, 4000), 868, .5); s.P(boom(1.2, 80, 32, .3), 888, .9); s.P(anvil(1.4), 888, .6); [s.P(glock(88 + 3 * i, .7), 914 + 5 * i, .35, (-.4, .4)[i % 2]) for i in range(6)]; s.P(crash(1.5), 962, .3); [s.P(pop(84 + 2 * i), 962 + 7 * i, .4) for i in range(4)]; s.P(scratch(.35), 1012, .5)
    # the camp fire: one wooden guitar, the fire, the night
    s.P(whoosh(.7, 3000, 300), 1050, .3); s.P(crackle(3.4, .8), 1056, .5)
    for b in (11, 12):
        r, ch = CH[(b - 11) * 2 % 4]
        for i, q in enumerate((0, 2, 4, 6, 8, 10, 12, 14)): x = ks(hz(([r + 12] + ch + [ch[1] + 12, ch[2] + 12, ch[1] + 12])[i]), 1.5, .9985, .4, .2, seed=i); s.put('lead', np.stack([x, x], 1), s.at(b, q), .34, (-.3, .3)[i % 2])
        [s.put('lead', glock(m - 12, 1.2), s.at(b, q), .2) for q, m in ((0, 83), (6, 81), (8, 79), (14, 78))]; s.put('mus', strings([m for m in ch], 1.7, 300, 1200), s.at(b, 0), .2)
    s.P(riser(fr(40), 300, 9000), 1208, .26); s.roll(1216, 1247); s.hit(1248, .8); s.drums(13, kicks=(0, 4, 8, 11, 14), hats=2, s1=12); guitar(13, .9, 0, 12); s.bass(13, CH[1][0], s1=12); s.P(click(), 1272, 1.3); s.P(thunk(120), 1272, .9); s.P(pop(86), 1274, .6); s.roll(1320, 1343)
    s.hit(1344, 1.); guitar(14, 1.1); s.drums(14, kicks=(0, 8), snares=(4,), hats=0); trumpet(0 + 14, .8); s.P(anvil(1.5), 1356, .5); s.P(pop(88), 1372, .6); return s.done()

def t25():
    """The fight – the key – the tape runs back – the same blow slowly, from every side – clip – end."""
    s = Song(15 * 96); CH = [(30, [54, 57, 61, 64]), (38, [50, 57, 62, 66]), (33, [57, 61, 64, 69]), (40, [52, 56, 59, 64])]; COW = [(0, 78), (3, 78), (6, 81), (8, 76), (11, 78), (14, 73)]
    def ph(b, g=1., cows=True, **k): s.drums(b, kicks=(0, 3, 6, 8, 11, 14), hats=2, g=g, **k); s.bass(b, CH[b % 4][0], g=1.1 * g, dist=6, pat=((0, 2.6), (3, 2.6), (6, 2.), (8, 2.6), (11, 2.6), (14, 1.8))); cows and [s.put('lead', cowbell(m - 12 * (b % 2) + (0, -3, 3, 0)[b % 4]), s.at(b, q), .3 * g, (-.2, .2)[q % 2]) for q, m in COW]; s.chords(b, CH[b % 4][1], g=.5 * g, cut=2600)
    s.P(crash(1.6), 0, .3); ph(0, 1.); ph(1, 1., s1=10); [s.P(anvil(.5), f, .5) or s.P(whoosh(.18, 1200, 8000), f - 7, .4) or s.P(thunk(95), f, .7) for f in (84, 106)]; s.P(whoosh(.3, 900, 8000), 20, .6)
    s.P(thunder(1.5), 145, .9); s.P(boom(2., 84, 28, .6), 108, 1.2); s.P(smash(.9), 108, .5); s.P(crash(2.), 108, .3); s.mute(168, 190)
    s.P(click(), 192, 1.4); s.P(thunk(80), 192, 1.); s.P(boom(.8, 74, 36, .2), 192, .7); s.P(tape(1.2, True), 200, .34); s.P(reverse(crash(1.3)), 206, .4); [s.P(blip(1800 - 120 * i, 600, .04), 204 + 8 * i, .26, (-.5, .5)[i % 2]) for i in range(9)]; s.P(scratch(.7, 5), 222, .4); s.P(riser(fr(40), 9000, 300), 244, .2)
    # slow: half the speed, a heart, air
    s.hit(288, .8)
    for b in range(3, 9):
        r, ch = CH[(b - 3) % 4]; s.put('mus', fd(strings([r + 12, *ch], fr(104), 300, 1500 + 350 * (b - 3)), .1, .25), s.at(b, 0), .42); s.bass(b, r, pat=((0, 7.), (8, 7.)), g=.9); [s.put('drums', s.k, s.at(b, q), .42 * (1 if q == 0 else .7)) for q in (0, 1.5)]; s.put('drums', s.sn, s.at(b, 8), .34); s.put('drums', s.cl, s.at(b, 8), .3); [s.put('drums', hat(), s.at(b, q), .05) for q in (4, 12)]; s.push(s.at(b, 0)); [s.put('lead', glock(m, 1.4), s.at(b, q), .22, (-.4, .4)[i % 2]) for i, (q, m) in enumerate(((0, 85), (6, 81), (12, 78)))]
    [s.P(whoosh(1.1, 200, 2600), f, .34, (-.5, .5)[i % 2]) for i, f in enumerate((300, 400, 500, 620, 720))]; s.P(whoosh(.5, 600, 6000), 524, .5); s.P(anvil(2.2), 546, .6); s.P(boom(2., 70, 27, .7), 546, .9); s.cut(576, 0, 1.2); s.P(anvil(1.6), 650, .45); s.P(boom(1.4, 70, 30, .5), 650, .6); s.P(whoosh(.5, 600, 6000), 776, .5); s.P(anvil(2.2), 798, .6); s.P(boom(2., 70, 27, .7), 798, .9); s.P(riser(fr(50), 300, 9500), 812, .3); s.roll(828, 863)
    # one's own end, too
    s.hit(864, .9); ph(9, .9); s.P(filt(noise(.5), 'lp', 500) * expdec(.5, .1), 864, .8); s.P(click(), 930, 1.2); ph(10, 1., s1=12); s.P(riser(fr(36), 300, 9500), 1012, .28); s.roll(1020, 1055)
    s.hit(1056, 1.05)
    for b in (11, 12, 13): ph(b, 1.05); s.tune(b, [(q, m + 12) for q, m in COW[::2]], g=.5, saw=False)
    for i, f in enumerate((1056, 1104, 1152, 1184, 1248, 1288)): s.cut(f, i)
    [s.P(click(), 1194 + 4 * i, .7, (-.2, .2)[i % 2]) for i in range(10)]
    s.P(click(), 1076, 1.3); s.P(blip(700, 1600, .1), 1078, .5); s.P(click(), 1128, 1.); s.P(click(), 1176, 1.); s.P(pop(84), 1224, .6)
    s.hit(1344, 1.); ph(14, .9, s1=6); s.P(anvil(1.5), 1356, .5); s.P(pop(88), 1372, .6); return s.done()

def t26():
    """Summer: a rubber duck, a horse with wings, the sky."""
    s = Song(15 * 96); CH = [(36, [60, 64, 67, 72]), (43, [59, 62, 67, 71]), (33, [57, 60, 64, 69]), (41, [57, 60, 65, 69])]; MEL = [[(0, 84), (2, 83), (4, 84), (6, 88), (8, 91), (11, 88), (14, 86)], [(0, 83), (3, 86), (6, 91), (8, 90), (12, 86)], [(0, 84), (2, 84), (4, 88), (6, 84), (8, 81), (12, 79)], [(0, 81), (3, 84), (6, 88), (8, 89), (11, 88), (14, 86)]]
    def go(b, g=1., s0=0, s1=16, up=0, lead=True): r, ch = CH[b % 4]; s.drums(b, hats=2, g=g, s0=s0, s1=s1); s.bass(b, r + up, pat=((2, 1.7), (6, 1.7), (10, 1.7), (14, 1.7)), g=1.1 * g, s0=s0, s1=s1); s.chords(b, [m + up for m in ch], g=.95 * g, s0=s0, s1=s1, up=0, pat=((0, 1.6), (3, 1.6), (6, 1.6), (8, 1.6), (11, 1.6), (14, 1.4)), decay=.2); lead and s.tune(b, MEL[b % 4], g=g, up=up, s0=s0, s1=s1)
    s.P(crash(1.5), 0, .26); s.P(splash(1.2), 2, .7); s.P(pop(70), 6, .8); s.P(blip(900, 500, .16), 30, .7); s.P(blip(900, 480, .18), 42, .7)       # quack, more or less
    for b in range(0, 4): go(b, 1. if b else .9)
    for i, f in enumerate((96, 144, 192, 240, 288, 336)): s.cut(f, i); s.P(splash(), f, .5, (-.3, .3)[i % 2])
    s.P(growl(33, .7, 200, 900), 100, .3); s.P(anvil(.9), 144, .5); s.P(pop(80), 194, .7); s.P(glass(.8), 242, .4); s.P(fans(.8, 90, 320), 288, .4); s.P(tom(80), 336, .8)
    s.P(riser(fr(40), 300, 9500), 344, .3); s.hit(384, 1.)
    for b in range(4, 7): go(b, 1.05, up=2)
    [s.P(thunk(150 if i % 3 else 110), 384 + 8 * i, .3, (-.25, .25)[i % 2]) for i in range(34)]                                                       # hooves
    s.P(whoosh(1., 300, 4500), 410, .5); [s.cut(f, i) for i, f in enumerate((480, 528, 576, 624))]; s.P(anvil(1.1), 528, .5); s.P(filt(noise(.4), 'bp', 2500) * expdec(.4, .1), 576, .5); s.P(glock(96, 1.2), 624, .5); s.P(riser(fr(44), 300, 10000), 628, .32); s.roll(640, 671)
    s.hit(672, 1.1); s.P(whoosh(1.6, 250, 5200), 668, .55)
    for b in range(7, 11): go(b, 1.05, up=5)
    for i, f in enumerate((768, 816, 864, 912, 960)): s.cut(f, i); s.P(whoosh(.7, 300, 5000), f - 4, .3, (-.5, .5)[i % 2])
    s.P(crackle(.8, 1.), 816, .6); s.P(fans(.6, 200, 700), 960, .3); s.cut(1008, 1); s.P(whoosh(.3, 900, 5000), 1010, .4); s.P(splash(.7), 1026, .7)
    s.hit(1056, .8); go(11, .8, up=5, lead=False); go(12, .9, up=5); s.P(click(), 1100, 1.2); s.P(click(), 1150, 1.2); s.P(click(), 1200, 1.2); s.P(riser(fr(44), 300, 10000), 1204, .3); s.roll(1216, 1247)
    go(13, 1.1, up=7); [s.cut(1248 + 24 * i, i, 1.2) for i in range(4)]; s.P(crash(1.6), 1248, .3); s.P(crash(1.4), 1320, .25)
    s.hit(1344, 1.); go(14, 1., s1=8, up=7); s.P(anvil(1.5), 1356, .5); s.P(pop(88), 1372, .6); s.P(splash(1.), 1432 - 12, .3); return s.done()

ANTHEM = ([(33, [57, 60, 64, 69]), (41, [53, 57, 60, 65]), (36, [55, 60, 64, 67]), (43, [55, 59, 62, 67])], [[(0, 76), (4, 81), (8, 83), (10, 84), (14, 83)], [(0, 81), (4, 77), (8, 84), (12, 81)], [(0, 79), (4, 84), (8, 88), (10, 86), (14, 84)], [(0, 83), (4, 79), (8, 86), (12, 83)]])
def anthem(s, f0, bars, g=1., up=0, last=None, lead=True):
    """The big tune of the three stories, starting at any frame: f0 on the beat."""
    CH, MEL = ANTHEM; b0 = f0 / 96
    for i in range(bars):
        b = b0 + i; r, ch = CH[i % 4]; s1 = last if (last and i == bars - 1) else 16; s.drums(b, kicks=(0, 4, 8, 11, 14) if i % 2 else (0, 3, 8, 11), hats=2, g=g, s1=s1); s.bass(b, r + up, g=g, s1=s1); s.chords(b, [m + up for m in ch], g=g, s1=s1); lead and s.tune(b, MEL[i % 4], g=g, up=up, s1=s1)
def muzak(s, f0, f1, g=1.):
    """Waiting-room music: a soft organ, a bell, a shaker."""
    L = [(48, [64, 67, 71]), (45, [60, 64, 67]), (50, [60, 65, 69]), (43, [59, 65, 67])]
    for i in range(int((f1 - f0) / 48 + .99)):
        r, ch = L[i % 4]; f = f0 + 48 * i; d = min(48, f1 - f); s.put('mus', fd(supersaw(ch, fr(d), detune=4, decay=3, cut=900, hp=200), .02, .06), fr(f), .2 * g); x, y = bass808(r, fr(20), dist=1.2); s.put('low', y, fr(f), .3 * g); [s.put('drums', hat(), fr(f + 12 * k), .05 * g) for k in range(4) if f + 12 * k < f1]; [s.put('lead', glock(ch[k % 3] + 12, .5), fr(f + 12 * k + 6), .15 * g) for k in range(3) if f + 12 * k + 6 < f1]
def wah(s, f, g=1.):
    for i, (m, d) in enumerate(((62, .22), (61, .22), (60, .22), (59, .75))): x = horn([m - 12, m], d); n = len(x); t = np.arange(n) / SR; x = x * ((1 + .25 * np.sin(2 * np.pi * 5.5 * t)) if i == 3 else 1)[:, None] if x.ndim == 2 else x; s.put('lead', fd(x, .01, .05), fr(f + 14 * i), .42 * g)

def t27():
    X = tl(27); T, V = X['T'], X['VOICE']; s = Song(X['total']); s.voice('wciaga', V['wciaga0'], 1.35, wet=.05, duck=.42)
    s.P(fans(1.25, 120, 620), 0, .5); s.P(whoosh(1.1, 200, 5200), 2, .5); [s.put('drums', drive(s.k, 1.5), fr(24 * i), .5) or s.put('drums', s.cl, fr(24 * i + 12), .2) for i in range(3)]; s.put('mus', fd(strings([45, 57, 58, 64], 1.2, 600, 5200), .02, .05), 0, .5); s.P(riser(1.15, 400, 9000), 2, .3); s.P(crash(.9), 0, .2)
    s.mute(T['card'] - 2, T['card'] + 1); s.P(tape(.34), T['card'] + 1, .55); s.P(scratch(.3, 2), T['card'] + 2, .6); s.P(thunk(100), T['card'] + 20, .8); s.P(pop(70), T['card'] + 34, .5)
    muzak(s, T['calm'], T['glow'], 1.1); s.voice('wgra', V['wgra'], 1.05); s.P(click(), T['play'] + 26, 1.4); s.P(blip(700, 1600, .1), T['play'] + 26, .5); s.P(whoosh(.5, 300, 5000), T['play'] + 22, .4)
    # the glow
    G = T['glow']; s.P(fans(3.6, 50, 560), G, .55); s.put('mus', fd(strings([45, 51, 57, 60], fr(210), 250, 4200), .4, .1), fr(G), .5); [s.put('drums', s.k, fr(G + f), .4 + .002 * f) for f in (0, 24, 48, 66, 84, 96)]; s.voice('wcojest', V['wcojest'], 1.1); s.P(blip(300, 1200, .2), G + 10, .3); s.P(riser(fr(196), 200, 11000), G + 10, .34)
    D = T['drag']; [s.put('drums', drive(s.k, 1.6), fr(D + 12 * i), .46 + .02 * i) for i in range(9)]; [s.put('drums', s.sn, fr(D + 12 * i + 6), .10 + .03 * i) for i in range(9)]; s.voice('wciaga', V['wciaga'], 1.4, wet=.05, duck=.42); [s.P(whoosh(.3, 500, 6000), D + f, .36, (-.5, .5)[i % 2]) for i, f in enumerate((6, 30, 54, 74))]; s.P(pop(60), D + 108, 1.); s.P(tape(.25, True), D + 92, .4)
    U = T['tunnel']; s.hit(U, 1.); s.P(whoosh(.9, 6000, 300), U, .6); [s.P(whoosh(.2, 900, 8000), U + 8 * i, .3, (-.6, .6)[i % 2]) for i in range(6)]; s.put('mus', fd(growl(33, .8, 300, 2600), .01, .1), fr(U), .3); [s.P(glock(81 + 3 * i, .5), U + 6 * i, .26, (-.5, .5)[i % 2]) for i in range(8)]
    # our world
    L = T['land']; s.P(whoosh(.36, 5000, 300), L, .5); s.P(boom(1.6, 76, 30, .4), L + 22, 1.1); s.P(thunk(70), L + 22, 1.); s.P(filt(noise(.6), 'lp', 900) * expdec(.6, .14), L + 22, .8); [s.P(thunk(150 + 30 * i), L + 34 + 9 * i, .3) for i in range(4)]
    for i, ch in enumerate(([57, 64, 69, 72], [53, 60, 65, 69])): s.put('mus', fd(strings(ch, 1.7, 300, 1700), .3, .5), fr(L + 40 + 72 * i), .42)
    [s.put('lead', glock(m, 1.3), fr(L + 44 + 12 * i), .26, (-.4, .4)[i % 2]) for i, m in enumerate((88, 84, 81, 88, 91, 84, 89, 86, 84, 81))]; [s.P(blip(2600 + 300 * (i % 3), 3300, .05), L + 60 + 17 * i, .07, (.6, -.6)[i % 2]) for i in range(6)]; s.P(whoosh(.3, 400, 2600), L + 64, .4); s.voice('wgdzie', V['wgdzie'], 1.05)
    W = T['wings']; s.P(reverse(crash(.4)), W - 6, .3); s.hit(W + 18, 1.); s.P(whoosh(.5, 300, 6000), W + 12, .7); s.put('lead', horn([57, 64, 69], .9), fr(W + 20), .34); s.voice('wskrzydla', V['wskrzydla'], 1.1); [s.P(whoosh(.35, 250, 2200), W + 50 + 20 * i, .3, (-.4, .4)[i % 2]) for i in range(4)]; s.roll(W + 84, W + 119); s.P(riser(fr(50), 300, 10000), W + 70, .3)
    P = T['leap']; anthem(s, P, 4, 1.05); s.hit(P, .9); [s.P(thunk(120), P + 5 * i, .26, (-.2, .2)[i % 2]) for i in range(8)]; s.P(whoosh(1.2, 250, 5600), P + 38, .6); s.voice('wjazda', V['wjazda'], 1.6, duck=.42); s.P(whoosh(.6, 700, 7000), P + 92, .5)
    R = T['real']; [s.cut(R + f, i) for i, f in enumerate((0, 48, 72, 96, 120, 168, 216))]; s.P(crash(1.6), R, .28)
    H = T['home']; s.mute(H - 3, H + 2); s.P(tape(.3), H + 2, .3); muzak(s, H + 8, T['end'], 1.); s.voice('wmamo', V['wmamo'], 1.1, low=3600, wet=.12); s.P(thunk(90), H + 130, .5)
    E = T['end']; s.hit(E, 1.); anthem(s, E, 1, .9, last=8); s.P(anvil(1.5), E + 12, .5); s.P(pop(88), E + 28, .6); return s.done()

def t28():
    X = tl(28); T, V = X['T'], X['VOICE']; s = Song(X['total'])
    pz = lambda m, f, g=.34, p=0.: s.put('lead', (lambda x: np.stack([x, x], 1))(ks(hz(m), .5, .985, .42, .3, seed=int(f) % 97)), fr(f), g, p)
    LINE = (50, 53, 57, 56, 50, 53, 58, 57)
    def sneak(f0, f1, g=1.):
        for i, f in enumerate(range(f0, f1, 12)): pz(LINE[i % 8] + (0 if (i // 8) % 2 == 0 else 2), f, .4 * g, (-.25, .25)[i % 2]); (i % 4 == 2) and pz(LINE[i % 8] + 24, f + 6, .2 * g)
        for i, f in enumerate(range(f0, f1, 24)): s.P(blip((1900, 1500)[i % 2], 900, .018), f, .3 * g, .3)                    # a clock
    sneak(0, T['door'], 1.05); s.put('mus', fd(strings([38, 50, 57], fr(200), 180, 700), .2, .4), 0, .3); s.voice('pjeden', V['pjeden'], 1., duck=.7); [s.P(click(), T['level'] + f, .7) for f in (8, 30, 48)]; [s.P(blip(500 + 40 * i, 560 + 40 * i, .03), T['level'] + 18 + 3 * i, .15) for i in range(14)]
    # the door
    D = T['door']; s.mute(D - 1, D + 1); cr = np.arange(int(.62 * SR)) / SR; s.P(fd(filt(np.sign(np.sin(2 * np.pi * np.cumsum(150 + 170 * cr / .62 + 24 * np.sin(2 * np.pi * 9 * cr)) / SR)) * (rng.random(len(cr)) > .35), 'bp', 950, q=2.2), .03, .08), D + 8, .5, .4); s.P(boom(.7, 66, 34, .2), D + 22, .8); s.voice('mspisz', V['mspisz'], 1.2, pan=.15, wet=.28, low=6500); s.put('lead', horn([50, 51], .5), fr(D + 62), .3); [s.P(boom(.3, 58, 40, .07), D + 56 + f, .7) for f in (0, 8, 20, 28)]
    K = T['fake']; s.P(whoosh(.25, 700, 5000), K - 4, .5); s.P(thunk(85), K + 8, 1.); s.P(thunk(130), K + 12, .5); s.voice('pspie', V['pspie'], 1.15)
    sn = lambda d: (lambda t: fd(filt(np.tanh(3 * np.sin(2 * np.pi * np.cumsum(62 + 10 * np.sin(2 * np.pi * 22 * t)) / SR)) + .5 * noise(d)[:len(t)], 'bp', 420, q=1.1) * np.sin(np.pi * t / d) ** .7, .05, .1))(np.arange(int(d * SR)) / SR); s.P(sn(.5), K + 52, .55); s.voice('mnapewno', V['mnapewno'], 1.1, pan=.2, wet=.3, low=5200); s.P(sn(.42), K + 92, .6); s.P(thunk(75), K + 112, .9, .4); s.P(click(), K + 114, .8, .4); s.P(pop(82), K + 118, .6); s.P(pop(86), K + 134, .7); [pz(m, K + 126 + 8 * i, .4) for i, m in enumerate((62, 65, 69))]
    C = T['claim']; s.P(riser(fr(66), 250, 10500), C + 4, .34); [s.P(blip(600 + 60 * i, 660 + 60 * i, .03), C + 4 + 2 * i, .2, (-.3, .3)[i % 2]) for i in range(16)]; s.roll(C + 24, C + 71); s.P(click(), C + 20, 1.2); [s.put('drums', s.k, fr(C + 12 * i), .3 + .05 * i) for i in range(6)]
    B = T['boom']; s.hit(B + 12, 1.2); anthem(s, B + 12, 1, 1.15, last=16); s.P(whoosh(.6, 300, 7000), B + 6, .7); s.put('lead', horn([57, 64, 69, 76], 1.1), fr(B + 14), .36); s.voice('pjest', V['pjest'], 1.6, duck=.45); [s.P(glock(84 + (0, 4, 7, 12)[i % 4], .7), B + 16 + 7 * i, .24, (-.5, .5)[i % 2]) for i in range(10)]
    M = V['mslysze']; s.mute(M - 8, M - 2); s.voice('mslysze', M, 1.5, pan=.1, wet=.34, low=5600, duck=.15); s.P(boom(1.2, 62, 30, .3), M, .9); [s.P(blip(1900, 1500, .02), M + 48 + 10 * i, .3, (-.4, .4)[i % 2]) for i in range(3)]; s.voice('pups', V['pups'], 1.15)
    R = T['real']; s.P(reverse(crash(.5)), R - 30, .3); s.hit(R, 1.1); anthem(s, R, 2, 1.1, up=3); [s.cut(R + f, i) for i, f in enumerate((48, 96, 144))]
    E = T['end']; s.hit(E, 1.); anthem(s, E, 1, .95, up=3, last=10); s.P(anvil(1.5), E + 12, .5); s.P(pop(88), E + 28, .6); return s.done()

def t29():
    X = tl(29); T, V = X['T'], X['VOICE']; s = Song(X['total'])
    s.P(fans(2.1, 110, 300), 0, .62); s.P(crash(1.1), 0, .2); [s.put('drums', drive(s.k, 2.), fr(24 * i), .5) for i in range(5)]; [s.P(metal(38, .3), 24 * i + 12, .3, (-.4, .4)[i % 2]) for i in range(5)]; s.put('mus', fd(growl(28, 2., 200, 900), .02, .1), 0, .32); [s.P(blip(980, 980, .07), 10 + 24 * i, .2) for i in range(5)]; s.P(crackle(1.9, 1.3), 0, .4)
    # everything stutters
    L = T['lag']; seg = np.zeros((int(fr(8) * SR), 2)); 
    for i in range(12): f = L + 8 * i; (i % 3 != 2) and s.put('drums', drive(s.k, 1.6)[:int(.07 * SR)], fr(f), .5); s.put('mus', supersaw([52, 55, 59], .05, detune=14, decay=.1, cut=3000, hp=250), fr(f), .34 if i % 3 else .5)
    s.P(fans(2.4, 260, 380), L, .36); s.voice('krusz', V['krusz'], 1.35, duck=.35); [s.P(click(), L + f, .9) for f in (6, 18, 24, 30, 66, 70, 74, 78)]
    Q = T['slides']; [s.P(thunk(120), Q + 12 * i, .7) or s.put('mus', supersaw([50 - i, 53 - i, 57 - i], .12, detune=12, decay=.2, cut=2000, hp=200), fr(Q + 12 * i), .4) for i in range(4)]; s.P(tape(.5), Q + 18, .3)
    # lift-off
    R = T['rocket']; s.P(fans(3.3, 300, 1150), R - 6, .62); s.P(filt(noise(3.1), 'lp', 420) * np.linspace(.3, 1, int(3.1 * SR))[:len(noise(3.1))], R, .6); [s.put('drums', drive(s.k, 1.7), fr(R + 12 * i), .42) for i in range(15)]; [s.put('drums', s.sn, fr(R + 24 * i + 12), .3) for i in range(7)]; s.put('mus', fd(strings([40, 52, 53, 59], 3.1, 400, 5600), .1, .1), fr(R), .5); s.put('lead', horn([52, 58], .7), fr(R + 24), .3); s.voice('konie', V['konie'], 1.4, duck=.5); s.P(whoosh(.6, 300, 4000), R + 40, .5); s.P(thunk(90), R + 66, .8); s.voice('kwracaj', V['kwracaj'], 1.7, duck=.35); s.P(riser(3., 200, 9000), R + 4, .3)
    # one click
    P = T['page']; s.mute(P - 3, P); s.P(fans(2.4, 1000, 1000), P, .16); s.voice('kklik', V['kklik'], 1.1); [s.P(boom(.3, 60, 40, .07), P + f, .6) for f in (0, 24, 48)]
    C = T['foot']; s.P(fans(.55, 1000, 1000), C, .2); s.P(whoosh(.35, 400, 2500), C + 4, .4); s.mute(C + 29, C + 32); s.P(click(), C + 32, 1.7); s.P(thunk(110), C + 32, .7); s.P(glock(88, 1.2), C + 34, .5); s.P(glock(93, 1.2), C + 40, .5); s.P(fans(.9, 1000, 160), C + 36, .4)
    D = T['down']; s.P(whoosh(.35, 3500, 300), D, .5); s.P(boom(1.1, 74, 32, .3), D + 22, 1.); s.P(thunk(75), D + 22, 1.); s.P(thunk(110), D + 36, .5); s.P(fans(1.3, 240, 60), D + 20, .3); s.P(fd(filt(noise(.8), 'bp', 900, q=.6), .06, .5), D + 46, .5)
    for i, ch in enumerate(([57, 64, 69, 72], [53, 60, 65, 69])): s.put('mus', fd(strings(ch, 1.2, 400, 2200), .15, .4), fr(D + 30 + 48 * i), .4)
    [s.put('lead', glock(m, 1.), fr(D + 36 + 8 * i), .26, (-.4, .4)[i % 2]) for i, m in enumerate((81, 84, 88, 93, 91, 88, 96))]; s.roll(D + 90, D + 119, .8)
    W = T['wow']; anthem(s, W, 5, .8); s.hit(W, .7); s.voice('kplynnie', V['kplynnie'], 1.55, duck=.38); G = T['real']; s.hit(G, .9); [s.cut(G + 48 * i, i) for i in range(4)]; [s.P(whoosh(.8, 300, 4800), G + 48 * i, .3, (-.5, .5)[i % 2]) for i in range(4)]
    U = T['turn']; s.P(whoosh(.5, 300, 5000), U + 2, .45); muz = T['end']; anthem(s, U + 24, 2, .5, lead=False, last=16); s.voice('klink', V['klink'], 1.3, duck=.5); [s.P(pop(84 + 4 * i), U + 160 + 16 * i, .5) for i in range(3)]; s.P(riser(fr(44), 300, 9500), muz - 46, .26); s.roll(muz - 30, muz - 1)
    E = T['end']; s.hit(E, 1.); anthem(s, E, 1, 1., last=10); s.P(anvil(1.5), E + 12, .5); s.P(pop(88), E + 28, .6); return s.done()

if __name__ == '__main__':
    for n in sys.argv[1:]: out = f'{F}/work/audio/track{n}.wav'; os.makedirs(os.path.dirname(out), exist_ok=True); y = master(globals()[f't{n}'](), ceiling_db={'28': -4.4, '29': -3.6}.get(n, -2.4)); write_wav(out, y); print(f'{out}: {len(y) / SR:.3f} s', flush=True)
