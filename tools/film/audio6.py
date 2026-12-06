"""The soundtrack of TikTok #6 („+1 DZIEŃ HAMMER+ ZA ZNAJOMEGO”), composed and synthesised here from nothing (no
samples, no outside sounds): hardstyle at 150 BPM in G minor – a distorted, pitched kick on every beat, the reversed
kick tail on the offbeats, claps on 2 and 4, a euphoric supersaw lead in the drop – with a thin layer of synthesised
sleigh bells and a glockenspiel for the winter. One beat = 24 frames at 60 fps, one bar = 1.6 s, 13 bars = 20.8 s.
A different world from #4's drum & bass (171.43 BPM) and #5's phonk (128.57 BPM).

    python3 audio6.py [out.wav]         → work/audio/track6.wav (48 kHz stereo), about -14 LUFS, peak <= -1 dBTP

The timeline (frames) is the one of render/film6.js – change both. The building blocks (filters, drums, the mastering
chain) come from audio.py and audio5.py, which are only imported, not changed.
"""
import os
import sys

import numpy as np

import audio as A
from audio import SR, anvil, boom, click, crash, drive, expdec, fade, filt, hat, master, noise, note, place, reverb, reverb_ir, reverse, riser, saw, smash, snare, supersaw, sweep_filt, t_axis, whoosh, write_wav
from audio5 import blip, clap, sleigh, thunk, widen, zipup

FPS = 60
BEAT = 24 / FPS
BAR = 4 * BEAT
S16 = BEAT / 4
BARS = 13
TOTAL = BARS * BAR
N = int(round(TOTAL * SR))
rng = A.rng


def fr(f):
    """Film frame → seconds."""
    return f / FPS


def at(bar, step=0.0):
    return bar * BAR + step * S16


# the film's timeline (frames) – the same numbers as render/film6.js
HIT1 = 24
S = dict(step1=96, step2=192, step3=288, multi=384, build=480, sum=576, skins=672, themes=768, end=864, loop=1218)
POPS = [0, 24, 48, 72, 96, 120, 144, 156, 168, 180]   # the friends pop in (local frames of the multiplier)

# G minor
G1, BB1, C2, D2, EB1, F1 = 31, 34, 36, 38, 27, 29
G5, A5, BB5, C6, D6, EB6, F6, G6 = 79, 81, 82, 84, 86, 87, 89, 91
CHORDS = {'Gm': ([67, 70, 74], G1), 'Eb': ([63, 67, 70], EB1), 'Bb': ([62, 65, 70], BB1), 'F': ([65, 69, 72], F1)}
# one chord a bar (the hook's bar is G minor)
PROG = ['Gm', 'Gm', 'Eb', 'F', 'Gm', 'Eb', 'Gm', 'Eb', 'Bb', 'Gm', 'Eb', 'Bb', 'F']

# ───────────────────────────── instruments ─────────────────────────────


def hkick(root, dur=0.385, hard=1.0):
    """The hardstyle kick: a click, a fast pitch drop and a long distorted tail tuned to the root of the chord."""
    t = t_axis(dur)
    f0 = note(root)
    f = f0 * (1 + 0.04 * np.exp(-t / 0.12)) + 240 * np.exp(-t / 0.016) + 1500 * np.exp(-t / 0.0022)
    ph = 2 * np.pi * np.cumsum(f) / SR
    env = np.minimum(1, t / 0.0004) * (0.45 + 0.55 * np.exp(-t / 0.2))
    env *= np.clip((dur - t) / 0.02, 0, 1)                                  # stops just before the next beat
    x = drive(np.sin(ph) * env * 5.5 * hard, 5.0)                            # nearly square: the hard tail
    tex = filt(drive(filt(x, 'bp', 520, 0.6) * 4.2, 3.0), 'hp', 230)         # the rasp that small speakers carry
    body = filt(drive(filt(x, 'bp', 160, 0.9) * 3.0, 2.2), 'hp', 110)        # the „tok” above the sub
    x = x * 0.6 + (0.62 * tex + 0.55 * body) * np.minimum(1, t / 0.025)
    c = filt(noise(0.004), 'hp', 2600) * 0.9
    x[: len(c)] += c
    return fade(filt(x, 'lp', 9000), 0.0002, 0.012)


def revbass(root, dur=0.19):
    """The offbeat: a piece of the kick's tail, played backwards (it swells into the next kick)."""
    k = hkick(root, 0.40, 0.8)
    seg = k[int(0.035 * SR): int(0.035 * SR) + int(dur * SR)]
    seg = reverse(seg) * np.linspace(0.3, 1, len(seg)) ** 1.4
    return fade(filt(seg, 'lp', 2400), 0.004, 0.006)


def glock(midi, dur=0.9, gain=1.0):
    """A glockenspiel: a bright struck bar (its overtones are not harmonic)."""
    t = t_axis(dur)
    f = note(midi)
    x = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.35) + 0.38 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t / 0.09) + 0.16 * np.sin(2 * np.pi * f * 5.4 * t) * np.exp(-t / 0.03)
    x[: int(0.002 * SR)] += filt(noise(0.002), 'hp', 4000) * 0.4
    return fade(x * gain, 0.0005, 0.04)


def shaker(open_=False):
    """One shake of the sleigh-bell stick: a few tiny high rings (a groove instrument, softer than audio5.sleigh)."""
    d = 0.16 if open_ else 0.09
    out = np.zeros(int(d * SR))
    for _ in range(14 if open_ else 8):
        fq = rng.uniform(5600, 11000)
        dd = rng.uniform(0.03, 0.09)
        t = t_axis(dd)
        g = np.sin(2 * np.pi * fq * t + rng.random() * 6) * np.exp(-t / (dd * 0.3))
        i = int(rng.uniform(0, 0.02) * SR)
        if i + len(g) < len(out):
            out[i:i + len(g)] += g * rng.uniform(0.2, 0.5)
    out += filt(noise(d), 'hp', 7000) * expdec(d, 0.02) * 0.4
    return fade(out, 0.0005, 0.01)


def popper():
    """A party popper: a sharp burst, then paper and crackle."""
    d = 0.5
    t = t_axis(d)
    x = filt(noise(d), 'bp', 1800, 0.7) * np.exp(-t / 0.012) * 2.0
    for _ in range(40):
        i = int(rng.uniform(0.01, 0.4) * SR)
        c = filt(noise(0.003), 'hp', 3000) * rng.uniform(0.1, 0.4)
        x[i:i + len(c)] += c
    return fade(drive(x, 1.6), 0.0002, 0.04)


def pop(midi):
    """A friend pops in: a round bubble pop under a glockenspiel note."""
    d = 0.12
    t = t_axis(d)
    f = note(midi - 24) * (1 + 1.8 * np.exp(-t / 0.012))
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.03)
    return fade(x, 0.0003, 0.01)


def screech(midi, dur):
    """A hardstyle screech: a driven saw stack through a band-pass that sweeps like a mouth opening."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = note(midi) * (1 + 0.012 * np.sin(2 * np.pi * 7 * t))
    x = (saw(f, dur) + saw(f * 1.01, dur, 0.3) + saw(f * 2.0, dur, 0.6) * 0.5) / 2.5
    x = sweep_filt(x, 'bp', 900 + 2600 * (0.5 + 0.5 * np.sin(2 * np.pi * 5 * t)), q=3.0)
    x = drive(x * 3.0, 3.0)
    env = np.minimum(1, t / 0.01) * np.clip((dur - t) / 0.03, 0, 1)
    return fade(filt(x, 'hp', 300) * env, 0.002, 0.02)


# ───────────────────────────── the arrangement ─────────────────────────────
MEL = {
    'Gm': [(0, D6), (3, BB5), (6, G5), (8, D6), (10, C6), (12, BB5), (14, A5)],
    'Eb': [(0, EB6), (3, C6), (6, G5), (8, EB6), (10, D6), (12, C6), (14, BB5)],
    'Bb': [(0, D6), (3, BB5), (6, F6 - 12), (8, D6), (10, C6), (12, BB5), (14, C6)],
    'F': [(0, C6), (3, A5), (6, F6 - 12), (8, C6), (10, D6), (12, F6), (14, D6)],
}


def build():
    drums = np.zeros((N, 2))         # kick, clap, snare: the middle
    tops = np.zeros((N, 2))          # hats, shaker, cymbals: wide
    bass = np.zeros((N, 2))          # the reverse bass
    bells = np.zeros((N, 2))         # glockenspiel, sleigh bells
    synth = np.zeros((N, 2))         # the lead, chords
    fx = np.zeros((N, 2))
    duck = np.ones(N)                # everything but the drums bows to the kick

    CL, HC, HO = clap(0.12), hat(False), hat(True)
    kicks = {name: hkick(root) for name, (_, root) in CHORDS.items()}
    revs = {name: revbass(root) for name, (_, root) in CHORDS.items()}

    def kick_at(t, chord, gain=1.0):
        place(drums, kicks[chord], t, 0.78 * gain)
        i = int(t * SR)
        n = int(0.3 * SR)
        if 0 <= i < N:
            seg = duck[i:i + n]
            seg *= 1 - 0.55 * gain * np.exp(-np.arange(len(seg)) / (0.09 * SR))

    def groove(bar, level=1.0, beats=(0, 1, 2, 3), claps=True, hats=True, rev=True, shake=True):
        chord = PROG[bar]
        for b in beats:
            kick_at(at(bar, 4 * b), chord, level)
            if rev:
                place(bass, revs[chord], at(bar, 4 * b + 2) + 0.004, 0.62 * level)
        if claps:
            for b in (1, 3):
                place(drums, CL, at(bar, 4 * b), 0.8 * level)
        if hats:
            for b in range(4):
                place(tops, HO, at(bar, 4 * b + 2), 0.36 * level, 0.2)
                place(tops, HC, at(bar, 4 * b + 1), 0.16 * level, -0.4)
                place(tops, HC, at(bar, 4 * b + 3), 0.16 * level, 0.4)
        if shake:
            for s in range(0, 16, 2):
                place(bells, shaker(s % 4 == 2), at(bar, s), (0.3 if s % 4 == 2 else 0.18) * level, 0.45 if s % 4 else -0.45)

    def melody(bar, level=1.0, octave=0, kind='saw'):
        notes = MEL[PROG[bar]]
        for k, (s, m) in enumerate(notes):
            end = notes[k + 1][0] if k + 1 < len(notes) else 16
            d = (end - s) * S16 * 0.92
            if kind == 'saw':
                place(synth, supersaw([m + 12 * octave, m + 12 * octave - 12], d + 0.05, detune=22, decay=0.5, cut=9500, hp=300), at(bar, s), 0.55 * level)
            elif kind == 'glock':
                place(bells, glock(m + 12 * octave, 0.6), at(bar, s), 0.34 * level, -0.25 if k % 2 else 0.25)

    def chords(bar, level=1.0, steps=(0, 3, 6, 8, 11, 14)):
        tones = CHORDS[PROG[bar]][0]
        for s in steps:
            place(synth, supersaw(tones, 0.26, detune=18, decay=0.09, cut=7000), at(bar, s), 0.36 * level)

    def impact(t, power=1.0, chord='Gm'):
        place(fx, boom(1.6, 90, 38, 0.42), t, 0.7 * power)
        place(fx, smash(0.7), t, 0.6 * power)
        place(tops, crash(1.5), t, 0.45 * power, 0.1)
        kick_at(t, chord, 1.0)

    # ── bar 0: the hook ─────────────────────────────────────────────────────────────
    # beat 1: the question – a sleigh shake, three glockenspiel notes, the hammer coming down
    place(bells, sleigh(0.5), 0.0, 0.32, 0.3)
    for k, m in enumerate((G5, BB5, D6)):
        place(bells, glock(m + 12, 0.5), k * S16 * 1.33, 0.36, -0.3 + 0.3 * k)
    place(fx, whoosh(0.4, 280, 5400, peak=0.9), fr(HIT1) - 0.37, 1.0)
    place(fx, reverse(crash(0.3)), fr(HIT1) - 0.3, 0.3)
    # beat 2: the gift bursts
    t = fr(HIT1)
    impact(t, 1.15)
    place(fx, anvil(1.2), t, 0.3, -0.1)
    place(fx, popper(), t + 0.01, 0.75, 0.15)
    place(bells, sleigh(0.8), t + 0.03, 0.4, -0.3)
    for k, m in enumerate((G5, BB5, D6, G6, BB5 + 12, D6 + 12)):                  # the sparkle out of the gift
        place(bells, glock(m, 0.7), t + 0.02 + k * 0.035, 0.3, -0.5 + 0.2 * k)
    place(fx, thunk(200), fr(HIT1 + BEAT), 0.7)                                    # ZAPROŚ ZNAJOMEGO
    place(fx, thunk(160), fr(HIT1 + BEAT + 3), 0.5)                                # =
    place(fx, thunk(140), fr(HIT1 + 2 * BEAT), 0.9)                                # the sticker OD DZIŚ
    place(fx, smash(0.3), fr(HIT1 + 2 * BEAT), 0.35)
    groove(0, 0.95, beats=(2, 3))
    chords(0, 0.7, steps=(8, 11, 14))
    for k in range(4):
        place(drums, snare(1.1 + 0.05 * k), at(0, 12) + k * S16, 0.25 + 0.1 * k)
    place(fx, whoosh(0.3, 700, 7000, peak=0.8), at(1) - 0.27, 0.42)

    # ── bars 1–3: how it works ──────────────────────────────────────────────────────
    for bar in (1, 2, 3):
        groove(bar)
        melody(bar, 0.9, kind='glock')
        chords(bar, 0.55)
        place(tops, crash(1.0), at(bar), 0.28, -0.2 if bar % 2 else 0.2)
        place(fx, whoosh(0.3, 700, 7000, peak=0.8), at(bar + 1) - 0.27, 0.4, 0.3 if bar % 2 else -0.3)
    # step 1: the link is copied, jumps out and flies to the friend
    s1 = S['step1']
    place(fx, blip(600, 900, 0.06), fr(s1), 0.4)                                   # the badge „1”
    place(fx, thunk(190), fr(s1 + 2), 0.6)                                         # WYŚLIJ LINK
    place(fx, click(), fr(s1 + 24), 0.9)                                           # „Kopiuj” (the real click)
    place(fx, blip(880, 1320, 0.09), fr(s1 + 26), 0.5, 0.2)                         # SKOPIOWANO
    place(fx, pop(D6 + 12), fr(s1 + 48), 0.6)                                       # the link jumps out
    place(bells, glock(G6, 0.6), fr(s1 + 48), 0.4)
    place(fx, whoosh(0.4, 500, 6000, peak=0.85), fr(s1 + 72), 0.5, 0.5)             # … and flies off
    # step 2: the friend gets it, downloads, signs in
    s2 = S['step2']
    place(fx, blip(600, 900, 0.06), fr(s2), 0.4)
    place(fx, thunk(190), fr(s2 + 2), 0.6)
    place(fx, pop(G5 + 12), fr(s2 + 5), 0.6, -0.3)                                 # the link lands
    place(fx, zipup(300, 1400, fr(17)), fr(s2 + 4), 0.25)                         # the download bar
    place(fx, blip(1000, 1500, 0.08), fr(s2 + 21), 0.45)
    place(fx, thunk(170), fr(s2 + BEAT), 0.6)                                      # I SIĘ LOGUJE
    place(fx, whoosh(0.3, 400, 4000, peak=0.7), fr(s2 + BEAT - 4), 0.4, 0.2)       # the launcher comes in
    place(fx, click(), fr(s2 + 2 * BEAT), 0.9)                                     # „Zaloguj się” (the real click)
    place(fx, blip(880, 1320, 0.09), fr(s2 + 2 * BEAT + 3), 0.5, -0.2)              # ZALOGOWANY
    # step 3: the reward arrives, Hammer+ goes on
    s3 = S['step3']
    place(fx, blip(600, 900, 0.06), fr(s3), 0.4)
    place(fx, thunk(190), fr(s3 + 2), 0.6)
    place(bells, glock(D6 + 12, 0.8), fr(s3 + 2), 0.5, 0.2)                        # the notification: ding-dong
    place(bells, glock(G6, 0.9), fr(s3 + 2) + 0.11, 0.5, -0.2)
    place(fx, whoosh(0.3, 400, 4000, peak=0.7), fr(s3 + BEAT - 4), 0.4, -0.2)
    t = fr(s3 + 2 * BEAT)                                                          # Hammer+ AKTYWNY
    place(fx, reverse(crash(0.35)), t - 0.35, 0.35)
    place(tops, crash(1.2), t, 0.4)
    place(bells, sleigh(0.6), t, 0.35)
    for k, m in enumerate((G5, BB5, D6, G6)):
        place(bells, glock(m + 12, 0.6), t + k * S16 * 0.5, 0.32, -0.3 + 0.2 * k)

    # ── bars 4–5: the multiplier and the build ──────────────────────────────────────
    groove(4)
    chords(4, 0.5, steps=(0, 8))
    place(tops, crash(1.2), at(4), 0.35)
    scale = [G5, BB5, C6, D6, F6, G6, BB5 + 12, C6 + 12, D6 + 12, F6 + 12]
    for k, lf in enumerate(POPS):
        t = fr(S['multi'] + lf)
        place(bells, glock(scale[k], 0.5), t, 0.42, -0.4 + 0.08 * k)
        place(fx, pop(scale[k]), t, 0.7)
        place(fx, click(), t, 0.4)
    # bar 5: the build – the kick doubles, a snare roll speeds up, everything rises; the last beat drops out
    b = 5
    for s in (0, 4, 8, 10, 12):
        kick_at(at(b, s), PROG[b], 0.9)
    for s in (0, 4, 8):
        place(bass, revs[PROG[b]], at(b, s + 2) + 0.004, 0.5)
    for k in range(8):
        place(drums, snare(1.0 + 0.03 * k), at(b, 2 * k), 0.24 + 0.03 * k)
    for k in range(16):
        place(drums, snare(1.3 + 0.02 * k, 1.2), at(b, 8) + k * S16 / 2, 0.22 + 0.03 * k)
    place(fx, riser(BAR, 300, 9500), at(b), 0.6)
    place(fx, zipup(200, 2400, BAR * 0.9), at(b), 0.18)
    place(fx, reverse(crash(0.8)), at(6) - 0.8, 0.6)
    place(fx, whoosh(0.3, 600, 7000, peak=0.85), at(6) - 0.27, 0.5)

    # ── bars 6–8: the drop (10 ZNAJOMYCH = 10 DNI, then what Hammer+ gives) ─────────
    impact(at(6), 1.0)
    place(fx, popper(), at(6) + 0.01, 0.7, -0.15)
    place(fx, anvil(1.4), at(6), 0.3, 0.1)
    place(fx, thunk(150), fr(S['sum'] + 2 * BEAT), 0.8)                            # DNI SIĘ SUMUJĄ
    place(fx, popper(), fr(S['sum'] + 2 * BEAT), 0.5, 0.2)
    for bar in (6, 7, 8):
        groove(bar, 1.0)
        melody(bar, 1.0)
        melody(bar, 0.55, octave=0, kind='glock')
        chords(bar, 0.45, steps=(0, 8))
    for k, s in enumerate((0, 6, 12)):
        place(synth, screech(D6 if k < 2 else C6, S16 * 1.6), at(6, s), 0.2, 0.3 if k % 2 else -0.3)
    for b2 in range(4):                                                            # the skins: a word a beat
        place(fx, thunk(180 + 12 * b2), fr(S['skins'] + b2 * BEAT + 1), 0.5)
    place(fx, whoosh(0.3, 700, 7000, peak=0.8), at(7) - 0.27, 0.4)
    place(fx, whoosh(0.3, 700, 7000, peak=0.8), at(8) - 0.27, 0.4, -0.3)
    place(fx, thunk(190), fr(S['themes']), 0.5)
    place(fx, thunk(170), fr(S['themes'] + 6), 0.5)
    # bar 8, second half: the perks on the eighths, then the hammer swings in
    for k, lf in enumerate((48, 60, 72, 84)):
        t = fr(S['themes'] + lf)
        place(fx, thunk(160 + 20 * k), t, 0.7)
        place(drums, snare(1.1 + 0.05 * k), t, 0.4)
        place(bells, glock((G6, BB5 + 12, D6 + 12, G6 + 12)[k], 0.4), t, 0.3)
    place(fx, riser(BEAT * 2, 400, 9000), at(8, 8), 0.45)
    place(fx, reverse(crash(0.7)), fr(S['end']) - 0.7, 0.6)
    place(fx, whoosh(0.32, 300, 5000, peak=0.9), fr(S['end']) - 0.3, 0.9)

    # ── bars 9–12: the big hit and the end card – the groove stays, lighter ─────────
    t = fr(S['end'])
    place(fx, boom(2.2, 92, 31, 0.62), t, 1.25)
    place(fx, smash(1.0), t, 1.0)
    place(fx, anvil(1.9), t, 0.55, 0.1)
    place(tops, crash(1.9), t, 0.55, -0.2)
    place(tops, crash(1.6), t + 0.004, 0.45, 0.4)
    place(fx, popper(), t + 0.01, 0.6)
    place(bells, sleigh(1.0), t + 0.02, 0.4, 0.2)
    kick_at(t, 'Gm', 1.1)
    place(fx, thunk(210), fr(S['end'] + 1), 0.6)                                   # ZAPROŚ
    place(fx, thunk(160), fr(S['end'] + 4), 0.7)                                   # ZNAJOMYCH
    place(fx, blip(660, 990, 0.1), fr(S['end'] + BEAT), 0.45, -0.2)               # = +1 DZIEŃ HAMMER+ za każdego
    place(fx, blip(740, 1110, 0.1), fr(S['end'] + 2 * BEAT), 0.45, 0.2)           # hammerclient.com/polecaj
    place(fx, blip(520, 780, 0.1), fr(S['end'] + 3 * BEAT), 0.45, -0.1)           # Discord
    place(bells, glock(G6, 0.7), fr(S['end'] + BAR), 0.3)                          # the small print
    for bar in (9, 10, 11, 12):
        last = bar == 12
        groove(bar, 0.78, beats=(0, 1, 2) if last else (0, 1, 2, 3), hats=not last, claps=True)
        melody(bar, 0.8, kind='glock')
        if not last:
            melody(bar, 0.38)
        chords(bar, 0.32, steps=(0, 8))
    # the last beat empties out into the question of the hook (the loop has no seam)
    t = fr(S['loop'])
    place(bells, sleigh(0.5), t, 0.3, 0.3)
    place(fx, reverse(crash(0.4)), fr(TOTAL * FPS) - 0.4, 0.3)
    place(fx, whoosh(0.5, 280, 5000, peak=0.92), t, 0.7)
    for k, m in enumerate((D6, BB5, G5)):
        place(bells, glock(m + 12, 0.4), t + k * S16 * 1.33, 0.25, 0.3 - 0.3 * k)

    # ── the mix ─────────────────────────────────────────────────────────────────────
    room = reverb_ir(0.9, 0.16, 300, 8000, seed=5)
    hall = reverb_ir(1.8, 0.4, 400, 7000, seed=9)
    drums = reverb(drums, room, 0.06)
    tops = widen(reverb(tops, room, 0.14), 0.45)
    tops = tops + 0.35 * filt(tops, 'hp', 6000)
    bells = widen(reverb(bells, hall, 0.35), 0.4)
    synth = widen(reverb(synth, hall, 0.4), 0.3)
    fx = reverb(fx, hall, 0.18)
    d = duck[:, None]
    build.stems = dict(drums=drums * 1.2, tops=tops * 1.1, bass=bass * 1.4 * d, bells=bells * 1.0 * d, synth=synth * 0.85 * d, fx=fx * 0.8)
    mix = drums * 1.2 + tops * 1.1 + (bass * 1.4 + bells * 1.0 + synth * 0.85) * d + fx * 0.8
    tail = int(0.02 * SR)
    mix[-tail:] *= np.linspace(1, 0, tail)[:, None]
    return mix


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work', 'audio', 'track6.wav')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    final = master(build())
    write_wav(out, final)
    print('wrote', out, f'{len(final) / SR:.3f} s')
