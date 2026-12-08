"""The soundtrack of TikTok #8 („GIVEAWAY: 10× HAMMER+ NA ZAWSZE”), composed and synthesised here from nothing (no
samples, no voices, no outside sounds): jersey club at 144 BPM in D minor – the bouncing kick pattern (X...X...X..X..X.),
claps on 2 and 4, a synthesised spring squeak on the offbeats, chopped „vowel” synth stabs (formant filters on a
supersaw – no voices), a clipped 808, and a winter wink of sleigh bells and a glockenspiel. One beat = 25 frames at
60 fps, one bar = 1.6667 s, 14 bars = 23.333 s. A different world from #4/#7's drum & bass (171.43 BPM), #5's phonk
(128.57 BPM) and #6's hardstyle (150 BPM).

    python3 audio8.py [out.wav]         → work/audio/track8.wav (48 kHz stereo), about -14 LUFS, peak <= -1 dBTP

The timeline (frames) is the one of render/film8.js – change both. The building blocks (filters, drums, the mastering
chain) come from audio.py, audio5.py and audio6.py, which are only imported, not changed.
"""
import os
import sys

import numpy as np

import audio as A
from audio import SR, anvil, boom, click, crash, drive, expdec, fade, filt, hat, master, noise, note, place, reverb, reverb_ir, reverse, riser, saw, smash, snare, supersaw, sweep_filt, t_axis, whoosh, write_wav
from audio5 import bass808, blip, clap, sleigh, thunk, widen, zipup
from audio6 import glock, pop, popper, shaker

FPS = 60
BEAT = 25 / FPS
BAR = 4 * BEAT
S16 = BEAT / 4
BARS = 14
TOTAL = BARS * BAR
N = int(round(TOTAL * SR))
rng = A.rng


def fr(f):
    """Film frame → seconds."""
    return f / FPS


def at(bar, step=0.0):
    return bar * BAR + step * S16


# the film's timeline (frames) – the same numbers as render/film8.js
HIT1 = 25
S = dict(winners=100, pets=200, more=300, but=400, goal1=500, goal2=600, both=700, invite=800, copy=900, days=1000, end=1100, loop=1370)
POPS16 = [0, 2, 4, 6, 8, 9, 10, 11, 12, 13]   # the ten crowns of „10 ZWYCIĘZCÓW” (16ths of bar 1)
LOCKS = [450, 475]                           # the two padlocks slam onto the gift (bar 4, beats 3 and 4)
CLICK_LAUNCHER = 850                         # „Mój link polecający” (the real click in the launcher take)
CLICK_SITE = 925                             # „Kopiuj” on the website (the real click)
FRIENDS = [975, 981, 988, 994]               # the friends who get the link (bar 9, beat 4, 16ths)
DAYS = [[1000], [1025, 1027, 1029, 1031], [1050, 1052, 1054, 1056, 1058]]   # 1, 5, 10 friends (bar 10)

# D minor
CHORDS = {
    'Dm': ([62, 65, 69], 38),
    'Bb': ([62, 65, 70], 34),
    'F': ([60, 65, 69], 29 + 12),
    'C': ([60, 64, 67], 36),
    'A': ([61, 64, 69], 33),
}
PROG = ['Dm', 'Bb', 'F', 'C', 'Dm', 'Dm', 'Bb', 'A', 'Dm', 'Bb', 'A', 'Dm', 'Bb', 'C']
D5, E5, F5, G5, A5, BB5, C6, CS6, D6, E6, F6, G6, A6 = 74, 76, 77, 79, 81, 82, 84, 85, 86, 88, 89, 91, 93

KICK_A = [0, 4, 8, 11, 14]                   # the jersey bounce
KICK_B = [0, 4, 8, 10, 12, 13, 14, 15]       # the fill at the end of a phrase

# ───────────────────────────── instruments ─────────────────────────────


def jkick(punch=1.0):
    """The jersey kick: a round, quick boom with a click on top and a knock that small speakers carry."""
    d = 0.24
    t = t_axis(d)
    f = 50 + 190 * np.exp(-t / 0.022) + 900 * np.exp(-t / 0.002)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.11)
    c = filt(noise(0.006), 'hp', 3000) * expdec(0.006, 0.0015) * 0.8
    body[: len(c)] += c * punch
    x = drive(body * 1.8, 2.6)
    x = x + 0.45 * filt(drive(filt(x, 'bp', 180, 0.8) * 3, 2.0), 'hp', 120)
    return fade(x, 0.0003, 0.02)


def squeak(up=True):
    """The spring squeak of the jersey groove, synthesised: two quick FM chirps, a little rasp."""
    d = 0.075
    t = t_axis(d)
    f0, f1 = (1350, 2350) if up else (2300, 1500)
    f = f0 * (f1 / f0) ** (t / d)
    mod = np.sin(2 * np.pi * f * 2.01 * t) * 1.6
    x = np.sin(2 * np.pi * np.cumsum(f) / SR + mod) * np.sin(np.pi * t / d) ** 0.7
    x += filt(noise(d), 'bp', 3200, 2.0) * 0.25 * np.sin(np.pi * t / d)
    return fade(x, 0.002, 0.008)


def chop(tones, dur=0.13, vowel='a', gain=1.0):
    """A chopped „vowel” stab: a supersaw chord through two formant band-passes (sounds sung, has no voice)."""
    F = {'a': (760, 1250), 'o': (520, 900), 'e': (520, 1850), 'i': (330, 2300)}[vowel]
    x = supersaw(tones, dur + 0.02, detune=16, decay=0.6, cut=9000, hp=200)
    n = len(x)
    t = np.arange(n) / SR
    y = filt(x, 'bp', F[0], 2.2) * 1.4 + filt(x, 'bp', F[1], 2.6) * 1.0 + filt(x, 'hp', 3000) * 0.25
    env = np.minimum(1, t / 0.004) * np.clip((dur - t) / 0.02, 0, 1) * (0.7 + 0.3 * np.exp(-t / 0.05))
    return y * env[:, None] * gain * 2.2


def pluck(midi, dur=0.22):
    """The lead of the drop: a bright plucked saw with a glassy top."""
    t = t_axis(dur)
    f = note(midi)
    x = (saw(f, dur) + saw(f * 1.004, dur, 0.3)) / 2
    x = sweep_filt(x, 'lp', 900 + 6500 * np.exp(-t / 0.05), q=1.2)
    x += 0.35 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.08)
    return fade(x * np.exp(-t / 0.12), 0.001, 0.02)


def pad(tones, dur, cut=900):
    """A dark held chord for the tension bars (low-passed supersaw, slow swell)."""
    x = supersaw(tones, dur, detune=24, decay=60, cut=cut, hp=150)
    t = np.arange(len(x)) / SR
    env = np.minimum(1, t / 0.25) * np.clip((dur - t) / 0.2, 0, 1)
    return x * env[:, None]


def chain(dur=0.55):
    """A chain rattling: many short inharmonic metal ticks, dense at first."""
    out = np.zeros(int(dur * SR))
    for _ in range(60):
        t0 = min(dur - 0.06, rng.exponential(0.09))
        f = rng.uniform(1500, 5200)
        d = rng.uniform(0.01, 0.05)
        t = t_axis(d)
        g = (np.sin(2 * np.pi * f * t) + 0.6 * np.sin(2 * np.pi * f * 1.73 * t + 1.0)) * np.exp(-t / (d * 0.3))
        i = int(t0 * SR)
        out[i:i + len(g)] += g * rng.uniform(0.1, 0.45)
    out += filt(noise(dur), 'hp', 4000) * expdec(dur, 0.06) * 0.2
    return fade(out, 0.0005, 0.03)


def clank():
    """A padlock snapping shut on a chain: a hard metal hit, a short ring and a rattle."""
    x = anvil(1.0) * 0.8
    c = chain(0.5)
    x[: len(c)] += c * 0.9
    k = filt(noise(0.02), 'hp', 1500) * expdec(0.02, 0.003) * 2.0
    x[: len(k)] += k
    return x


def powerdown(dur=0.42):
    """Everything winds down (the tape stops): a falling saw and a falling filter."""
    t = t_axis(dur)
    f = 420 * (30 / 420) ** (t / dur) ** 0.8
    x = saw(f, dur) * 0.7 + np.sin(2 * np.pi * np.cumsum(f * 0.5) / SR) * 0.6
    x = sweep_filt(x, 'lp', 3000 * (80 / 3000) ** (t / dur), q=1.4)
    return fade(drive(x * 1.6, 1.8) * (1 - t / dur) ** 0.5, 0.003, 0.02)


def shimmer(dur=0.5, base=D6):
    """The ∞ lighting up: a fast glockenspiel run upwards with a hiss of sparkle."""
    out = np.zeros(int(dur * SR) + int(0.8 * SR))
    for k, m in enumerate((base, base + 3, base + 7, base + 12, base + 15, base + 19)):
        g = glock(m, 0.7, 0.8 - 0.08 * k)
        i = int(k * dur / 6 * SR)
        out[i:i + len(g)] += g
    out[: int(dur * SR)] += filt(noise(dur), 'hp', 7000) * np.linspace(0, 1, int(dur * SR)) * 0.15
    return out


# ───────────────────────────── the arrangement ─────────────────────────────
# the chop rhythm (16ths) and its vowels: a call that answers itself every bar
CHOPS = [(0, 'a'), (3, 'o'), (6, 'a'), (8, 'e'), (11, 'o'), (14, 'i')]
# the lead of the drop: two-bar phrases over the chords (16th steps, MIDI)
LEAD = {
    'Dm': [(0, D6), (2, A5), (4, D6), (6, F6), (8, E6), (10, D6), (11, C6), (12, A5), (14, C6)],
    'Bb': [(0, D6), (2, BB5), (4, D6), (6, F6), (8, G6), (10, F6), (11, D6), (12, BB5), (14, C6)],
    'A': [(0, CS6), (2, A5), (4, CS6), (6, E6), (8, A6), (10, G6), (11, E6), (12, CS6), (14, E6)],
    'F': [(0, C6), (2, A5), (4, C6), (6, F6), (8, E6), (10, C6), (11, A5), (12, F5), (14, A5)],
    'C': [(0, C6), (2, G5), (4, C6), (6, E6), (8, G6), (10, E6), (11, D6), (12, C6), (14, D6)],
}


def build():
    drums = np.zeros((N, 2))         # kick, claps, snares: the middle
    tops = np.zeros((N, 2))          # hats, squeaks, shakers, cymbals: wide
    bass = np.zeros((N, 2))          # the 808 (body) – the sub is added mono
    sub = np.zeros((N, 2))
    bells = np.zeros((N, 2))         # glockenspiel, sleigh bells
    synth = np.zeros((N, 2))         # chops, lead, pads
    fx = np.zeros((N, 2))
    duck = np.ones(N)                # the music bows to the kick

    K = jkick()
    CL = clap(0.09)
    HC, HO = hat(False), hat(True)

    def kick_at(t, gain=1.0):
        place(drums, K, t, 0.8 * gain)
        i = int(t * SR)
        n = int(0.22 * SR)
        if 0 <= i < N:
            seg = duck[i:i + n]
            seg *= 1 - 0.5 * gain * np.exp(-np.arange(len(seg)) / (0.06 * SR))

    def b808(t, midi, dur, gain=1.0, glide_from=None):
        body, s = bass808(midi, dur, glide_from=glide_from, dist=4.0)
        place(bass, body, t, 0.55 * gain)
        place(sub, s, t, 0.85 * gain)

    def groove(bar, level=1.0, kicks=None, claps=True, hats=True, squeaks=True, bassline=True, from_step=0, until=16):
        chord = PROG[bar]
        root = CHORDS[chord][1]
        ks = [s for s in (kicks if kicks is not None else KICK_A) if from_step <= s < until]
        for k, s in enumerate(ks):
            kick_at(at(bar, s), level)
            if bassline:
                nxt = ks[k + 1] if k + 1 < len(ks) else until
                b808(at(bar, s), root, max(S16 * 1.5, (nxt - s) * S16 * 0.95), level, glide_from=root + 5 if s == 11 else None)
        if claps:
            for s in (4, 12):
                if from_step <= s < until:
                    place(drums, CL, at(bar, s), 0.75 * level)
                    place(drums, snare(1.15, 0.9), at(bar, s), 0.22 * level)
        if hats:
            for s in range(from_step, until):
                if s % 2:
                    place(tops, HC, at(bar, s), (0.28 if s % 4 == 3 else 0.17) * level, 0.35 if s % 4 == 1 else -0.35)
                elif s % 4 == 2:
                    place(tops, HO, at(bar, s), 0.3 * level, 0.15)
        if squeaks:
            for s, up in ((2, True), (6, False), (10, True)):
                if from_step <= s < until:
                    place(tops, squeak(up), at(bar, s), 0.17 * level, -0.5 if up else 0.5)

    def chops(bar, level=1.0, from_step=0, until=16, octave=0):
        tones = [m + 12 * octave for m in CHORDS[PROG[bar]][0]]
        for s, v in CHOPS:
            if from_step <= s < until:
                place(synth, chop(tones, S16 * (1.7 if s in (6, 14) else 1.2), v), at(bar, s), 0.42 * level)

    def lead(bar, level=1.0, kind='pluck'):
        notes = LEAD[PROG[bar]]
        for k, (s, m) in enumerate(notes):
            end = notes[k + 1][0] if k + 1 < len(notes) else 16
            if kind == 'pluck':
                place(synth, pluck(m, (end - s) * S16 * 0.95 + 0.06), at(bar, s), 0.3 * level, -0.2 if k % 2 else 0.2)
            else:
                place(bells, glock(m + 12 * (kind == 'glock8'), 0.5), at(bar, s), 0.28 * level, -0.3 if k % 2 else 0.3)

    def impact(t, power=1.0):
        place(fx, boom(1.6, 92, 36, 0.42), t, 0.75 * power)
        place(fx, smash(0.7), t, 0.6 * power)
        place(tops, crash(1.5), t, 0.45 * power, 0.1)
        kick_at(t, 1.0)

    # ── bar 0: the hook ─────────────────────────────────────────────────────────────
    place(bells, sleigh(0.5), 0.0, 0.32, 0.3)                                      # SPECJALNY GIVEAWAY!
    for k, m in enumerate((D5 + 12, F5 + 12, A5 + 12)):
        place(bells, glock(m, 0.5), k * S16 * 1.2, 0.36, -0.3 + 0.3 * k)
    place(fx, whoosh(0.4, 280, 5400, peak=0.9), fr(HIT1) - 0.37, 1.0)
    place(fx, reverse(crash(0.3)), fr(HIT1) - 0.3, 0.3)
    t = fr(HIT1)                                                                   # the gift bursts
    impact(t, 1.15)
    place(fx, anvil(1.2), t, 0.3, -0.1)
    place(fx, popper(), t + 0.01, 0.75, 0.15)
    place(bells, sleigh(0.8), t + 0.03, 0.4, -0.3)
    for k, m in enumerate((D6, F6, A6, D6 + 12, F6 + 12)):
        place(bells, glock(m, 0.7), t + 0.02 + k * 0.035, 0.28, -0.5 + 0.25 * k)
    b808(t, 38, BEAT * 0.9, 1.0, glide_from=50)
    groove(0, 0.95, from_step=4)
    chops(0, 0.7, from_step=8)
    place(fx, thunk(150), fr(2 * BEAT), 0.85)                                      # NA ZAWSZE
    place(bells, shimmer(0.45), fr(round(10 * S16)), 0.35, 0.1)                    # the ∞ lights up
    place(bells, sleigh(0.5), fr(3 * BEAT), 0.25, 0.3)
    place(fx, whoosh(0.3, 700, 7000, peak=0.8), at(1) - 0.27, 0.42)

    # ── bar 1: 10 ZWYCIĘZCÓW ──────────────────────────────────────────────────────────
    groove(1, kicks=KICK_A)
    chops(1, 0.6)
    place(tops, crash(1.0), at(1), 0.3, -0.2)
    scale = [D5, F5, A5, D6, F6, A6, D6 + 12, F6 + 12, A6 + 12 - 12, D6 + 12]
    scale = [D5 + 12, E5 + 12, F5 + 12, G5 + 12, A5 + 12, BB5 + 12, C6 + 12, D6 + 12, E6 + 12, F6 + 12]
    for k, s in enumerate(POPS16):
        t = at(1, s)
        place(bells, glock(scale[k] - 12, 0.45), t, 0.38, -0.4 + 0.08 * k)
        place(fx, pop(scale[k] - 12), t, 0.6)
        place(fx, click(), t, 0.3)
    t = at(1, 13)                                                                  # the tenth: ZWYCIĘZCÓW
    place(fx, thunk(140), t, 0.8)
    place(tops, crash(1.2), t, 0.35, 0.2)
    place(fx, popper(), t, 0.4, -0.2)
    place(fx, thunk(190), fr(S['winners'] + 2 * BEAT), 0.5)                       # the sticker BEZ LIMITU CZASU
    place(fx, whoosh(0.3, 700, 7000, peak=0.8), at(2) - 0.27, 0.45, 0.3)

    # ── bars 2–3: what Hammer+ is (pets, emotes, capes and wings, themes) ───────────
    for bar in (2, 3):
        groove(bar, kicks=KICK_A if bar == 2 else KICK_B[:5] + [12, 14], until=16 if bar == 2 else 14)
        chops(bar, 0.85, until=16 if bar == 2 else 14)
        place(tops, crash(0.9), at(bar), 0.26, 0.2 if bar % 2 else -0.2)
        for b in range(4):
            if b:
                place(fx, whoosh(0.22, 800, 7000, peak=0.8), at(bar, 4 * b) - 0.2, 0.32, 0.4 if b % 2 else -0.4)
            place(fx, thunk(170 + 10 * b), at(bar, 4 * b) + 0.01, 0.45)
    place(bells, glock(A6, 0.5), fr(S['pets']), 0.3)                               # LISEK
    place(bells, glock(D6 + 12, 0.5), fr(S['pets'] + 2 * BEAT), 0.3)               # SMOCZEK
    place(fx, blip(760, 1140, 0.07), fr(S['more'] + 6), 0.22, 0.2)                # „Taniec” picked on the emote wheel
    for k, d in enumerate((3, 13, 23)):                                            # cape, wings, halo clicked on (skorka8)
        place(fx, blip(700 + 60 * k, 1050 + 90 * k, 0.07), fr(S['more'] + 2 * BEAT + d), 0.28, -0.2 + 0.2 * k)
    for k, d in enumerate((1, 8)):                                                 # the launcher theme switches
        place(fx, blip(900 + 200 * k, 1500 + 200 * k, 0.05), fr(S['more'] + 3 * BEAT + d), 0.2, 0.3 - 0.6 * k)
    # the tape stops into „ALE NAJPIERW…”
    place(fx, powerdown(0.42), at(3, 14) - 0.02, 0.7)
    place(fx, reverse(crash(0.3)), at(4) - 0.3, 0.2)

    # ── bar 4: ALE NAJPIERW… – dark, half-time; the two padlocks ───────────────────
    t = at(4)
    place(fx, boom(1.4, 70, 32, 0.4), t, 0.85)
    place(fx, smash(0.4), t, 0.3)
    kick_at(t, 0.9)
    place(fx, thunk(120), t + 0.01, 0.6)
    place(synth, pad(CHORDS['Dm'][0], BAR * 2, cut=700), t, 0.55)
    b808(t, 38, BAR * 0.95, 0.8)
    kick_at(at(4, 8), 0.7)
    for s in range(0, 16, 2):
        place(tops, HC, at(4, s + 1), 0.08, 0.3 if s % 4 else -0.3)
    for k, f0 in enumerate(LOCKS):
        t = fr(f0)
        place(fx, clank(), t, 0.75, -0.35 if k == 0 else 0.35)
        place(fx, boom(0.9, 80, 40, 0.25), t, 0.5)
        kick_at(t, 0.8)
    place(fx, thunk(130), fr(LOCKS[0]) + 0.01, 0.6)                                 # 2 CELE
    place(fx, whoosh(0.3, 500, 5000, peak=0.85), at(5) - 0.27, 0.4)

    # ── bars 5–6: the goals, one padlock each – half-time groove, tension ───────────
    for bar in (5, 6):
        chord = PROG[bar]
        root = CHORDS[chord][1]
        t = at(bar)
        place(fx, clank(), t, 0.45, -0.2 if bar == 5 else 0.2)
        place(fx, boom(1.0, 80, 38, 0.3), t, 0.55)
        place(fx, thunk(150), t + 0.01, 0.6)                                       # CEL 1 / CEL 2
        place(fx, thunk(120), t + fr(4), 0.6)                                      # 100 OSÓB / 80 POBRAŃ
        for s in (0, 6, 10):
            kick_at(at(bar, s), 0.85)
        place(drums, CL, at(bar, 8), 0.8)
        place(drums, snare(1.0, 0.8), at(bar, 8), 0.3)
        for s in range(16):
            if s % 2 == 0:
                place(tops, HC, at(bar, s + 1), 0.11, 0.35 if s % 4 else -0.35)
        place(tops, squeak(True), at(bar, 14), 0.1, 0.5)
        b808(t, root, BAR * 0.55, 0.9)
        b808(at(bar, 10), root, BAR * 0.35, 0.8, glide_from=root + 7)
        place(synth, pad(CHORDS[chord][0], BAR, cut=1100 if bar == 5 else 1400), t, 0.5)
        for k, m in enumerate((D6, A5, D6, E6) if bar == 5 else (D6, BB5, D6, F6)):
            place(bells, glock(m, 0.6), at(bar, 4 * k), 0.24, -0.3 if k % 2 else 0.3)
        for b in (1, 3):                                                           # the padlock rattles on 2 and 4
            place(fx, chain(0.25), at(bar, 4 * b), 0.3, -0.3 if b == 1 else 0.3)
    place(fx, whoosh(0.3, 500, 5000, peak=0.85), at(6) - 0.27, 0.4, -0.3)
    place(fx, whoosh(0.3, 500, 5000, peak=0.85), at(7) - 0.27, 0.4, 0.3)

    # ── bar 7: OBA CELE = START GIVEAWAYA – the build ───────────────────────────────
    b = 7
    place(tops, crash(1.0), at(b), 0.3)
    place(fx, blip(660, 990, 0.08), fr(S['both']), 0.4, -0.2)                      # the checklist card
    place(fx, blip(740, 1110, 0.08), fr(S['both'] + 6), 0.4, 0.1)                  # ☐ 100 osób na Discordzie
    place(fx, blip(830, 1240, 0.08), fr(S['both'] + 13), 0.4, 0.2)                 # ☐ 80 pobrań launchera
    place(fx, thunk(160), fr(S['both'] + BEAT), 0.7)                               # OBA CELE
    place(fx, thunk(130), fr(S['both'] + 2 * BEAT), 0.85)                          # = START GIVEAWAYA!
    place(tops, crash(0.8), fr(S['both'] + 2 * BEAT), 0.25)
    place(fx, thunk(190), fr(S['both'] + 3 * BEAT), 0.7)                           # JAK POMÓC?
    for s in (0, 4, 8, 12):
        kick_at(at(b, s), 0.85)
    for k in range(4):
        place(drums, snare(1.0 + 0.03 * k), at(b, 4 * k + 2), 0.22 + 0.03 * k)
    for k in range(8):
        place(drums, snare(1.1 + 0.02 * k, 1.1), at(b, 8 + k), 0.24 + 0.03 * k)
    for k in range(6):
        place(drums, snare(1.3 + 0.03 * k, 1.2), at(b, 12) + k * S16 / 2, 0.3 + 0.04 * k)
    place(synth, pad(CHORDS['A'][0], BAR * 0.92, cut=2500), at(b), 0.45)
    b808(at(b), CHORDS['A'][1], BAR * 0.9, 0.8)
    place(fx, riser(BAR, 300, 9500), at(b), 0.6)
    place(fx, zipup(200, 2400, BAR * 0.9), at(b), 0.16)
    place(fx, reverse(crash(0.7)), at(8) - 0.7, 0.55)
    place(fx, whoosh(0.3, 600, 7000, peak=0.85), at(8) - 0.27, 0.5)

    # ── bars 8–10: the drop – ZAPRASZAJ ZNAJOMYCH, the link, +1 DZIEŃ ZA KAŻDĄ OSOBĘ ─
    impact(at(8), 1.05)
    place(fx, popper(), at(8) + 0.01, 0.55, -0.15)
    place(bells, sleigh(0.6), at(8) + 0.02, 0.3, 0.3)
    for bar in (8, 9, 10):
        last = bar == 10
        groove(bar, 1.0, kicks=KICK_B if last else KICK_A, until=12 if last else 16)
        chops(bar, 0.75, until=12 if last else 16)
        lead(bar, 0.9 if not last else 0.7)
        lead(bar, 0.5, kind='glock')
        if bar > 8:
            place(tops, crash(0.9), at(bar), 0.28, 0.2 if bar % 2 else -0.2)
    place(fx, thunk(200), fr(S['invite']) + 0.01, 0.6)                             # ZAPRASZAJ
    place(fx, thunk(160), fr(S['invite'] + 3), 0.6)                                # ZNAJOMYCH
    place(fx, blip(600, 900, 0.07), fr(S['invite'] + BEAT), 0.35)                  # Hammer+ → Mój link polecający
    place(fx, click(), fr(CLICK_LAUNCHER), 1.0)                                    # the real click in the launcher
    place(fx, blip(880, 1320, 0.09), fr(CLICK_LAUNCHER + 2), 0.35)
    place(fx, whoosh(0.4, 400, 7000, peak=0.85), fr(S['copy']) - 0.37, 0.55)      # into the website
    place(fx, thunk(190), fr(S['copy']) + 0.01, 0.55)                              # SKOPIUJ SWÓJ LINK
    place(fx, click(), fr(CLICK_SITE), 1.0)                                        # „Kopiuj” (the real click)
    place(fx, blip(880, 1320, 0.09), fr(CLICK_SITE + 3), 0.45, 0.2)                # the page's own toast
    place(fx, pop(D6 + 12), fr(S['copy'] + 2 * BEAT), 0.55)                        # the link jumps out
    place(bells, glock(A6, 0.6), fr(S['copy'] + 2 * BEAT), 0.35)
    place(fx, thunk(170), fr(S['copy'] + 2 * BEAT) + 0.01, 0.5)                    # I WYŚLIJ ZNAJOMYM
    place(fx, whoosh(0.35, 500, 6000, peak=0.85), fr(FRIENDS[0]) - 0.1, 0.45, 0.4)
    for k, f0 in enumerate(FRIENDS):
        place(fx, pop((D6, F6, A6, D6 + 12)[k]), fr(f0), 0.6, -0.3 + 0.2 * k)
        place(bells, glock((D6, F6, A6, D6 + 12)[k], 0.4), fr(f0), 0.3)
    place(fx, thunk(200), fr(S['days']) + 0.01, 0.6)                               # +1 DZIEŃ HAMMER+
    notes = [[A5], [D6, E6, F6, G6], [A6 - 12, BB5, C6 + 12 - 12, D6, E6]]
    for g, group in enumerate(DAYS):
        place(fx, thunk(150 + 20 * g), fr(group[0]) + 0.005, 0.55)                # 1 = 1 · 5 = 5 · 10 = 10
        for k, f0 in enumerate(group):
            m = (A5, D6, E6, F6, G6, A6, BB5 + 12, C6 + 12, D6 + 12, E6 + 12)[sum(len(x) for x in DAYS[:g]) + k]
            place(fx, pop(m), fr(f0), 0.5, -0.4 + 0.1 * k)
            place(bells, glock(m, 0.35), fr(f0), 0.26)
    place(fx, thunk(140), fr(S['days'] + round(10 * S16)), 0.7)                    # DNI SIĘ SUMUJĄ
    place(fx, popper(), fr(S['days'] + round(10 * S16)), 0.35, 0.2)
    # the last beat of bar 10: a snare roll and a riser into the big hit, the groove drops out
    for k in range(8):
        place(drums, snare(1.2 + 0.04 * k, 1.2), at(10, 12) + k * S16 / 2, 0.26 + 0.05 * k)
    place(fx, riser(BEAT * 1.2, 500, 9500), at(10, 11), 0.5)
    place(fx, reverse(crash(0.7)), fr(S['end']) - 0.7, 0.6)
    place(fx, whoosh(0.32, 300, 5000, peak=0.9), fr(S['end']) - 0.3, 0.9)

    # ── bars 11–13: the big hit and the end card – the groove stays, lighter ─────────
    t = fr(S['end'])
    place(fx, boom(2.2, 92, 31, 0.62), t, 1.25)
    place(fx, smash(1.0), t, 1.0)
    place(fx, anvil(1.9), t, 0.55, 0.1)
    place(tops, crash(1.9), t, 0.55, -0.2)
    place(tops, crash(1.6), t + 0.004, 0.45, 0.4)
    place(fx, popper(), t + 0.01, 0.6)
    place(bells, sleigh(1.0), t + 0.02, 0.4, 0.2)
    place(bells, shimmer(0.5), t + 0.05, 0.3, -0.1)
    kick_at(t, 1.1)
    place(fx, thunk(210), fr(S['end'] + 1), 0.6)                                   # 10× HAMMER+
    place(fx, thunk(160), fr(S['end'] + 4), 0.7)                                   # NA ZAWSZE
    place(fx, blip(660, 990, 0.1), fr(S['end'] + BEAT), 0.45, -0.2)               # the two goals
    place(fx, blip(520, 780, 0.1), fr(S['end'] + 2 * BEAT), 0.45, 0.2)            # Discord
    place(fx, blip(740, 1110, 0.1), fr(S['end'] + 3 * BEAT), 0.45, -0.1)          # hammerclient.com
    place(bells, glock(A6, 0.7), fr(S['end'] + BAR), 0.3)                          # the small line
    for bar in (11, 12, 13):
        last = bar == 13
        groove(bar, 0.78, until=12 if last else 16, hats=not last)
        lead(bar, 0.8, kind='glock')
        if not last:
            chops(bar, 0.35)
            lead(bar, 0.35)
        for s in range(0, 12 if last else 16, 2):
            place(bells, shaker(s % 4 == 2), at(bar, s), (0.22 if s % 4 == 2 else 0.12), 0.45 if s % 4 else -0.45)
    # the last half second empties out into the hook (the loop has no seam: frame 0 starts with the same sleigh)
    t = fr(S['loop'])
    place(bells, sleigh(0.4), t, 0.26, 0.3)
    place(fx, reverse(crash(0.4)), TOTAL - 0.4, 0.3)
    place(fx, whoosh(0.5, 280, 5000, peak=0.92), t, 0.65)
    for k, m in enumerate((A6, F6, D6)):
        place(bells, glock(m, 0.4), t + k * S16 * 1.2, 0.24, 0.3 - 0.3 * k)

    # ── the mix ─────────────────────────────────────────────────────────────────────
    room = reverb_ir(0.8, 0.14, 300, 8000, seed=8)
    hall = reverb_ir(1.7, 0.38, 400, 7000, seed=11)
    drums = reverb(drums, room, 0.05)
    tops = widen(reverb(tops, room, 0.14), 0.45)
    tops = tops + 0.3 * filt(tops, 'hp', 6000)
    bells = widen(reverb(bells, hall, 0.33), 0.4)
    synth = widen(reverb(synth, hall, 0.3), 0.35)
    fx = reverb(fx, hall, 0.16)
    d = duck[:, None]
    sub_m = sub.mean(axis=1, keepdims=True) * np.ones((1, 2))
    build.stems = dict(drums=drums * 1.1, tops=tops * 1.35, bass=(bass * 1.15 + sub_m * 0.7) * d, bells=bells * 1.1 * d, synth=synth * 1.0 * d, fx=fx * 0.8)
    mix = sum(build.stems.values())
    tail = int(0.02 * SR)
    mix[-tail:] *= np.linspace(1, 0, tail)[:, None]
    return mix


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work', 'audio', 'track8.wav')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    final = master(build(), ceiling_db=-2.6)   # AAC adds about 0.9 dB of overshoot: the encoded film stays below -1 dBTP
    write_wav(out, final)
    print('wrote', out, f'{len(final) / SR:.3f} s')
