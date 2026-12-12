"""The soundtrack of TikTok #12 („PRZENIEŚ SWOJE PACZKI”), composed and synthesised here from nothing (no samples, no
voices, no outside sounds): midtempo bass / breakbeat at 105.88 BPM in G minor – heavy chopped breaks (kick, a fat
snare on 2 and 4, ghost snares, open hats), a growling reese bass that wobbles on the eighths, metallic hits tuned to
the chord, a synthesised vinyl scratch on three cuts, wooden crate thuds and conveyor clicks as sound design. One beat
= 34 frames at 60 fps (0.567 s), one bar = 2.267 s, 11 bars = 24.93 s. A different world from #4/#7's drum & bass,
#5's phonk, #6's hardstyle, #8's jersey club and #9's bass house.

    python3 audio12.py [out.wav]        → work/audio/track12.wav (48 kHz stereo), about -14 LUFS, peak <= -1 dBTP

The timeline (frames) is the one of render/film12.js – change both. The building blocks (filters, drums, the mastering
chain) come from audio.py, audio5.py and audio6.py, which are only imported, not changed.
"""
import os
import sys

import numpy as np

import audio as A
from audio import SR, boom, click, crash, drive, expdec, fade, filt, hat, master, noise, note, place, reese, reverb, reverb_ir, reverse, riser, saw, smash, snare, sweep_filt, t_axis, whoosh, write_wav
from audio5 import blip, ping, thunk, widen, zipup
from audio6 import glock, pop, shaker

FPS = 60
BEAT = 34 / FPS
BAR = 4 * BEAT
S16 = BEAT / 4
BARS = 11
TOTAL = BARS * BAR
N = int(round(TOTAL * SR))
rng = A.rng


def fr(f):
    """Film frame → seconds."""
    return f / FPS


def at(bar, step=0.0):
    return bar * BAR + step * S16


# the film's timeline (frames) – the same numbers as render/film12.js
HIT1 = 34                                    # the crate bursts
NAMES = [51, 68, 85]                         # CURSEFORGE · PRISM LAUNCHER · MULTIMC (the doors flare)
HOOK_LINE = 102                              # PRZENIEŚ JE DO / HAMMER LAUNCHER
S = dict(find=136, pick=272, copy=408, orig=544, mmc=680, skrot=816, desk=918, dbl=952, mrpack=1020, recap=1088, build=1156, end=1224, loop=1466)
CLICK_OPEN = 170                             # „Z innego launchera” (the real click)
FOUND = 204                                  # SAM JE ZNAJDZIE
CLICK_PICK = 272                             # „Survival z ekipą” (the real click)
CHIPS = [289, 306, 323, 340, 357, 374, 391]  # what the launcher copies, one tick per eighth
CLICK_GO = 408                               # „Importuj” (the real click)
COPY_TXT = 442                               # KOPIUJE W TLE (the bar runs)
TOAST_IN = 459
DONE = 510                                   # GOTOWE
SPLIT = 578                                  # the hologram copy leaves the original
LAND = 612                                   # the copy lands
STAMP = 629                                  # NIETKNIĘTY
CLICK_FOLDER = 714                           # „Wybierz folder…” (the real click)
MMC_RING = 748                               # the MultiMC instance is there
CLICK_MORE = 833                             # „…” on the card (the real click)
CLICK_SKROT = 884                            # „Skrót na pulpicie” (the real click)
ICON_LAND = 935                              # the icon lands on the drawn desktop
DBL = [952, 959]                             # the double click
RECAP_FLARES = [1088, 1105, 1122]
RECAP_TXT = [1105, 1156]
END_LINES = [1258, 1292, 1326]

# G minor: the bass root of each bar (bar 0 … 10), the pad chord of each bar
G1, A1, BB1, C2, D2, EB2 = 31, 33, 34, 36, 38, 39
ROOTS = [G1, G1, EB2, D2, G1, BB1, EB2, D2, G1, G1, EB2]
CHORDS = {G1: [55, 58, 62], EB2: [55, 58, 63], D2: [54, 57, 62], BB1: [53, 58, 62]}
G5, BB5, C6, D6, EB6, F6, G6 = 79, 82, 84, 86, 87, 89, 91

# ───────────────────────────── instruments ─────────────────────────────


def bkick(punch=1.0):
    """The breakbeat kick: short and round, with a knock in the low mids (a chopped break, not a club kick)."""
    d = 0.34
    t = t_axis(d)
    f = 50 + 130 * np.exp(-t / 0.03) + 500 * np.exp(-t / 0.003)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.12)
    knock = np.sin(2 * np.pi * np.cumsum(120 + 200 * np.exp(-t / 0.01)) / SR) * np.exp(-t / 0.03) * 0.7
    c = filt(noise(0.01), 'hp', 2500) * expdec(0.01, 0.002) * 0.8
    x = body + knock
    x[: len(c)] += c * punch
    return fade(drive(x * 1.8, 2.6), 0.0003, 0.03)


def bsnare(bright=1.0, fat=1.0):
    """The break's snare: a fat body, a rattle of wires and a short room – dirtier than audio.snare."""
    d = 0.34
    t = t_axis(d)
    body = (np.sin(2 * np.pi * np.cumsum(180 + 70 * np.exp(-t / 0.01)) / SR) + 0.5 * np.sin(2 * np.pi * np.cumsum(310 + 40 * np.exp(-t / 0.01)) / SR)) * np.exp(-t / 0.06) * fat
    wires = filt(filt(noise(d), 'hp', 1600), 'lp', 9000 * bright) * (np.exp(-t / 0.11) * 0.9 + np.exp(-t / 0.018) * 0.7)
    crack = filt(noise(0.008), 'hp', 3000) * 1.0
    x = body + wires
    x[: len(crack)] += crack
    x = drive(x * 1.7, 2.6)
    return fade(x, 0.0003, 0.04)


def metal(midi, dur=0.9, bright=1.0):
    """A tuned metal hit: a struck steel bar (inharmonic partials over the note) with a hard strike in front."""
    t = t_axis(dur)
    f = note(midi)
    parts = ((1.0, 1.0, 0.5), (2.0, 0.45, 0.3), (2.76, 0.5 * bright, 0.22), (4.07, 0.3 * bright, 0.14), (5.4, 0.22 * bright, 0.09), (8.93, 0.12 * bright, 0.05))
    x = sum(a * np.sin(2 * np.pi * f * m * t + 1.3 * k) * np.exp(-t / d) for k, (m, a, d) in enumerate(parts))
    s = filt(noise(0.012), 'hp', 2500) * expdec(0.012, 0.003) * 1.2
    x[: len(s)] += s
    return fade(drive(x * 0.9, 1.4), 0.0003, 0.05)


def crate(pitch=1.0, size=1.0):
    """A wooden crate set down hard: a low knock, the box's ringing wooden modes and a dry slap."""
    d = 0.32
    t = t_axis(d)
    knock = np.sin(2 * np.pi * np.cumsum(pitch * (78 + 110 * np.exp(-t / 0.015))) / SR) * np.exp(-t / 0.07) * size
    modes = sum(a * np.sin(2 * np.pi * pitch * m * t + k) * np.exp(-t / dd) for k, (m, a, dd) in enumerate(((176, 0.6, 0.05), (311, 0.5, 0.035), (517, 0.35, 0.025), (743, 0.25, 0.018))))
    slap = filt(filt(noise(0.05), 'bp', 900 * pitch, 0.9), 'lp', 4000) * expdec(0.05, 0.01) * 1.4
    x = knock + modes * 0.7
    x[: len(slap)] += slap
    return fade(drive(x * 1.6, 2.0), 0.0003, 0.03)


def splinters(dur=0.9, n=70):
    """The crate bursts: a crack and many small wooden pieces clattering down for most of a second."""
    out = np.zeros((int(dur * SR), 2))
    place(out, filt(noise(0.04), 'hp', 1200) * expdec(0.04, 0.008) * 2.0, 0.0)
    for _ in range(n):
        t0 = min(dur - 0.12, rng.exponential(0.16) if rng.random() < 0.75 else rng.uniform(0.2, 0.75))
        f = rng.uniform(350, 1800)
        d = rng.uniform(0.015, 0.06)
        t = t_axis(d)
        g = (np.sin(2 * np.pi * f * t) + 0.4 * np.sin(2 * np.pi * f * 1.73 * t + 1)) * np.exp(-t / (d * 0.3))
        g += filt(noise(d), 'bp', f * 1.3, 1.2) * np.exp(-t / (d * 0.2)) * 0.6
        place(out, g, t0, gain=rng.uniform(0.08, 0.32) * (1.0 if t0 < 0.25 else 0.6), pan=rng.uniform(-0.85, 0.85))
    return out


def ratchet(pitch=1.0):
    """One tooth of a conveyor's ratchet: a dry plastic-and-metal click."""
    d = 0.035
    t = t_axis(d)
    x = filt(noise(d), 'bp', 2600 * pitch, 2.2) * np.exp(-t / 0.004) * 1.6
    x += np.sin(2 * np.pi * 1300 * pitch * t) * np.exp(-t / 0.006) * 0.5
    x += np.sin(2 * np.pi * np.cumsum(220 * pitch * (1 + np.exp(-t / 0.003))) / SR) * np.exp(-t / 0.01) * 0.4
    return fade(x, 0.0002, 0.005)


def vinyl_src(dur=0.6):
    """What the scratch scratches: a short, voice-like synth stab (saw through vowel-ish formants) – no real voice."""
    t = t_axis(dur)
    f = note(55) * (1 + 0.02 * np.sin(2 * np.pi * 5 * t))
    x = saw(f, dur) + 0.6 * saw(f * 1.5, dur, 0.3) + 0.5 * noise(dur) * 0.3
    y = sum(filt(x, 'bp', fc, 4.0) * g for fc, g in ((720, 1.0), (1150, 0.8), (2500, 0.45)))
    return y * np.minimum(1, t / 0.01)


def scratch(dur=0.42, moves=3, depth=0.14):
    """A vinyl scratch made in code: the record's play head goes back and forth over the stab (forward, back, forward …),
    so the pitch rises and falls with the hand's speed; the crossfader cuts the slow turns; a little crackle under it."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    src = vinyl_src(depth + 0.2)
    # the hand: a cosine back and forth, `moves` strokes, a bit faster each time
    u = t / dur
    ph = np.pi * moves * (u ** 0.85)
    pos = 0.05 + depth * (1 - np.cos(ph)) / 2
    speed = np.abs(np.gradient(pos) * SR)
    y = np.interp(pos * SR, np.arange(len(src)), src)
    gate = np.clip(speed / (speed.max() * 0.25 + 1e-9), 0, 1) ** 0.8
    y = y * gate
    y = filt(y, 'hp', 300)
    crackle = np.zeros(n)
    for _ in range(int(dur * 60)):
        i = rng.integers(0, n - 50)
        crackle[i:i + 30] += filt(noise(30 / SR), 'hp', 3000)[:30] * rng.uniform(0.1, 0.4)
    y = y + crackle + filt(noise(dur), 'bp', 4000, 0.7) * 0.04
    return fade(drive(y * 1.4, 1.6), 0.002, 0.02)


def pad(tones, dur, cut0=500, cut1=2400):
    """A dark, wide pad under the reese: detuned saws, slowly opening."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for k, m in enumerate(tones):
        for c, side in ((-9, 0), (7, 1), (0, k % 2)):
            out[:, side] += saw(note(m) * 2 ** (c / 1200), dur, phase=rng.random()) * 0.5
    fc = cut0 + (cut1 - cut0) * (t / dur) ** 1.2
    out = np.stack([sweep_filt(out[:, c], 'lp', fc, q=0.9) for c in (0, 1)], axis=1)
    env = np.minimum(1, t / 0.08) * np.clip((dur - t) / 0.06, 0, 1)
    return filt(out * env[:, None] / len(tones), 'hp', 200)


def lock(power=1.0):
    """A heavy latch: the stamp NIETKNIĘTY and the icon landing (a dull knock and a paper slap)."""
    d = 0.22
    t = t_axis(d)
    x = np.sin(2 * np.pi * np.cumsum(95 * (1 + 1.2 * np.exp(-t / 0.01))) / SR) * np.exp(-t / 0.05)
    slap = filt(noise(0.03), 'bp', 1400, 0.8) * expdec(0.03, 0.006) * 1.5
    x[: len(slap)] += slap
    return fade(drive(x * 2.0 * power, 2.2), 0.0002, 0.02)


def zap(dur=0.32):
    """The hologram copy splits off: a falling-then-rising digital zap."""
    t = t_axis(dur)
    f = 2400 * np.exp(-t / 0.05) + 300 + 1800 * (t / dur) ** 2
    x = np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) * 0.4 + np.sin(2 * np.pi * np.cumsum(f * 0.5) / SR) * 0.5
    x = sweep_filt(x, 'lp', 1200 + 6000 * (t / dur), q=1.4)
    return fade(x * np.exp(-t / 0.18), 0.001, 0.03)


# ───────────────────────────── the arrangement ─────────────────────────────
# the break (16ths): kick, snare, ghost snares, hats – a chopped two-step break, heavy and a little lazy
KICKS = [(0, 1.0), (6, 0.55), (10, 0.9)]
SNARES = [(4, 1.0), (12, 1.0)]
GHOSTS = [(7, 0.22), (9, 0.18), (14, 0.2), (15, 0.3)]
# the reese: long notes with eighth-note wobble, an octave jump in the middle, a pickup at the end
REESE = [(0, 6, 0, 'wob'), (6, 4, 0, 'close'), (10, 2, 12, 'pluck'), (12, 4, 0, 'wob')]
# the metal motif over each bar (16th steps, scale degrees as offsets from the chord's top note)
MOTIF = [(0, 0), (3, -2), (6, 0), (8, 3), (11, 0), (14, -2)]


def build():
    drums = np.zeros((N, 2))
    tops = np.zeros((N, 2))
    bass = np.zeros((N, 2))
    sub = np.zeros((N, 2))
    keys = np.zeros((N, 2))
    bells = np.zeros((N, 2))
    fx = np.zeros((N, 2))
    duck = np.ones(N)

    K = bkick()
    SN = bsnare()
    GH = bsnare(0.7, 0.5)
    HC, HO = hat(False), hat(True, 0.9)

    def kick_at(t, gain=1.0):
        place(drums, K, t, 0.85 * gain)
        i = int(t * SR)
        n = int(0.32 * SR)
        if 0 <= i < N:
            seg = duck[i:i + n]
            seg *= 1 - 0.5 * min(1, gain) * np.exp(-np.arange(len(seg)) / (0.1 * SR))

    def groove(bar, level=1.0, from_step=0, until=16, half=False, hats=True, ghosts=True, reese_on=True, wob_open=1.0):
        for s, g in KICKS:
            if from_step <= s < until:
                kick_at(at(bar, s), level * g)
        for s, g in ([(8, 1.0)] if half else SNARES):
            if from_step <= s < until:
                place(drums, SN, at(bar, s), 0.6 * level * g)
                place(drums, K, at(bar, s), 0.12 * level)
        if ghosts and not half:
            for s, g in GHOSTS:
                if from_step <= s < until:
                    place(drums, GH, at(bar, s), level * g * 0.9, -0.15)
        if hats:
            for s in range(from_step, until):
                if s % 4 == 2:
                    place(tops, HO, at(bar, s), 0.2 * level, 0.25)
                elif s % 2 == 0:
                    place(tops, HC, at(bar, s), 0.16 * level, -0.25)
                else:
                    place(tops, HC, at(bar, s) + 0.012, 0.07 * level, 0.35)
            for s in (3, 11):
                if from_step <= s < until:
                    place(tops, shaker(False), at(bar, s), 0.09 * level, 0.45)
        if reese_on:
            root = ROOTS[bar]
            for s, ln, up, shape in REESE:
                if from_step <= s < until:
                    dur = min(ln, until - s) * S16 * 0.96
                    if shape == 'wob':
                        mid, sb = reese(root + up, dur, 220, 1400 * wob_open, 'open', wob=1 / (BEAT / 2))
                    elif shape == 'close':
                        mid, sb = reese(root + up, dur, 240, 1900 * wob_open, 'close')
                    else:
                        mid, sb = reese(root + up, dur, 300, 2600 * wob_open, 'pluck', glide_from=root)
                    place(bass, mid, at(bar, s), 0.5 * level)
                    place(sub, sb, at(bar, s), 0.62 * level)

    def pads(bar, level=1.0, from_step=0, until=16):
        tones = CHORDS[ROOTS[bar]]
        d = (until - from_step) * S16
        place(keys, pad(tones, d), at(bar, from_step), 0.34 * level)

    def motif(bar, level=1.0, from_step=0, until=16):
        top = CHORDS[ROOTS[bar]][-1] + 12
        for s, off in MOTIF:
            if from_step <= s < until:
                place(bells, metal(top + off, 0.6, 0.8), at(bar, s), 0.13 * level, -0.3 if s % 2 else 0.3)

    def impact(t, power=1.0):
        place(fx, boom(1.7, 84, 33, 0.48), t, 0.8 * power)
        place(fx, smash(0.8), t, 0.5 * power)
        place(tops, crash(1.6), t, 0.4 * power, 0.1)
        kick_at(t, 1.0)

    def whip(f0, kind='h', gain=0.5, pan=0.0):
        d = 0.3 if kind == 'h' else 0.36
        place(fx, whoosh(d, 450 if kind == 'h' else 300, 6500, peak=0.85), fr(f0) - d * 0.85, gain, pan)

    def slam(f0, pitch=150, gain=0.5):
        place(fx, thunk(pitch), fr(f0) + 0.006, gain)

    def real_click(f0, gain=1.0):
        place(fx, click(), fr(f0), gain)
        place(fx, blip(900, 1250, 0.05), fr(f0) + 0.01, 0.18)

    # ── bar 0: the hook – the cover breathes, the crate comes at us and bursts ───────────────
    place(keys, pad(CHORDS[G1], fr(HIT1) + 0.05, 300, 3800), 0.0, 0.55)
    place(fx, riser(fr(HIT1), 500, 8000), 0.0, 0.35)
    mid, sb = reese(G1, fr(HIT1), 160, 1600, 'open')
    place(bass, mid, 0.0, 0.32)
    place(sub, sb, 0.0, 0.3)
    place(fx, reverse(crash(0.45)), fr(HIT1) - 0.45, 0.4)
    place(fx, whoosh(0.45, 260, 5000, peak=0.9), fr(HIT1) - 0.41, 0.9)
    t = fr(HIT1)
    impact(t, 1.15)
    place(fx, splinters(0.95), t, 0.8)
    place(fx, crate(0.8, 1.3), t, 0.7)
    place(bells, metal(G5, 1.3), t, 0.3, -0.1)
    groove(0, 0.95, from_step=4)
    for k, f0 in enumerate(NAMES):                                                  # the doors flare, the labels slap on
        place(bells, metal((G5, BB5, D6)[k], 0.9), fr(f0), 0.32, (-0.35, 0.0, 0.35)[k])
        place(fx, lock(0.8), fr(f0) + 0.004, 0.42)
    slam(HIT1 + 2, 170, 0.5)                                                        # MASZ MODY W:
    slam(HOOK_LINE, 160, 0.55)                                                      # PRZENIEŚ JE DO
    place(bells, metal(G6, 0.9), fr(HOOK_LINE + 4), 0.25, 0.2)                       # HAMMER LAUNCHER
    place(fx, whoosh(0.3, 600, 7000, peak=0.85), fr(HOOK_LINE + 4) - 0.2, 0.25)

    # ── bars 1–3: find, pick, copy ─────────────────────────────────────────────────────────
    place(fx, scratch(0.42, 3), fr(S['find']) - 0.1, 0.8)                            # the vinyl scratch into the launcher
    place(tops, crash(1.0), at(1), 0.26, -0.2)
    for bar in (1, 2, 3):
        groove(bar, 1.0)
        pads(bar, 0.8)
        motif(bar, 0.8 if bar > 1 else 0.6)
    slam(S['find'] + 6, 170, 0.45)                                                  # Z INNEGO
    slam(S['find'] + 10, 140, 0.5)                                                  # LAUNCHERA
    real_click(CLICK_OPEN)                                                          # „Z innego launchera”
    place(fx, whoosh(0.28, 700, 5000, peak=0.6), fr(CLICK_OPEN + 6), 0.16, 0.2)       # the window opens
    slam(FOUND, 150, 0.6)                                                           # SAM JE ZNAJDZIE
    for k in range(4):                                                               # the list fills in
        place(fx, blip(700 + 100 * k, 1000 + 140 * k, 0.05), fr(FOUND + 6) + k * S16 / 2, 0.16, -0.2 + 0.13 * k)
    whip(S['pick'], 'h', 0.45, -0.3)
    real_click(CLICK_PICK)                                                          # „Survival z ekipą”
    slam(S['pick'] + 1, 160, 0.5)                                                   # ZAZNACZ
    for k, f0 in enumerate(CHIPS):                                                   # the checklist ticks on the eighths
        place(fx, blip(620 + 70 * k, 930 + 105 * k, 0.06), fr(f0), 0.3, -0.3 + 0.1 * k)
        place(fx, ratchet(1.0 + 0.05 * k), fr(f0), 0.35, 0.2)
        place(fx, thunk(190 - 6 * k), fr(f0) + 0.006, 0.32)
    real_click(CLICK_GO)                                                            # „Importuj”
    slam(S['copy'] + 1, 150, 0.55)                                                  # IMPORTUJ
    slam(COPY_TXT, 160, 0.5)                                                        # KOPIUJE W TLE
    n = int(round((fr(DONE) - fr(CLICK_GO + 12)) / (S16 / 2)))                       # the conveyor: the bar runs
    for k in range(n):
        place(fx, ratchet(0.9 + 0.5 * k / n), fr(CLICK_GO + 12) + k * S16 / 2, 0.16 + 0.1 * k / n, 0.3 if k % 2 else -0.3)
    place(fx, blip(660, 990, 0.08), fr(TOAST_IN), 0.25, 0.3)                          # the launcher's note
    place(bells, ping(G6, 0.8), fr(DONE), 0.4, 0.1)                                   # GOTOWE
    place(bells, metal(D6, 0.8), fr(DONE), 0.2, -0.1)
    place(fx, pop(G6), fr(DONE), 0.4)

    # ── bar 4: the original stays untouched – the break goes half-time, the copy flies over ─
    place(fx, scratch(0.36, 2, 0.11), fr(S['orig']) - 0.1, 0.75)
    groove(4, 0.95, half=True)
    pads(4, 1.0)
    slam(S['orig'] + 1, 170, 0.45)                                                  # LAUNCHER ROBI KOPIĘ
    scan = filt(noise(fr(SPLIT - S['orig'] - 4)), 'bp', 3000, 1.5)                   # the scan beam
    place(fx, scan * np.sin(np.linspace(0, np.pi, len(scan))) * 0.25, fr(S['orig'] + 4), 0.5, -0.3)
    place(fx, zap(0.36), fr(SPLIT), 0.45, -0.2)
    place(fx, whoosh(0.5, 300, 4000, peak=0.6), fr(SPLIT), 0.3, 0.2)
    place(fx, crate(1.0, 1.1), fr(LAND), 0.75, 0.25)                                 # the copy lands
    place(fx, boom(0.8, 80, 40, 0.2), fr(LAND), 0.4)
    slam(LAND, 140, 0.5)                                                            # ORYGINAŁ ZOSTAJE
    place(fx, lock(1.1), fr(STAMP), 0.7, -0.25)                                      # NIETKNIĘTY
    place(bells, metal(BB5, 1.0), fr(STAMP), 0.28, -0.25)

    # ── bar 5: MultiMC ─────────────────────────────────────────────────────────────────────
    whip(S['mmc'], 'v', 0.5)
    place(tops, crash(1.0), at(5), 0.24, 0.2)
    groove(5, 1.0)
    pads(5, 0.85)
    motif(5, 0.8)
    slam(S['mmc'] + 1, 170, 0.5)                                                    # MULTIMC?
    real_click(CLICK_FOLDER)                                                        # „Wybierz folder…”
    slam(CLICK_FOLDER, 150, 0.45)                                                   # WSKAŻ FOLDER
    place(fx, pop(BB5 + 12), fr(MMC_RING), 0.45)                                     # the instance appears
    place(bells, glock(D6, 0.6), fr(MMC_RING), 0.22, 0.2)
    place(fx, lock(0.7), fr(MMC_RING + 4), 0.35, 0.2)                                # ZNALAZŁ!

    # ── bars 6–7: the desktop shortcut, the drawn desktop, .mrpack ─────────────────────────
    whip(S['skrot'], 'h', 0.45, 0.3)
    groove(6, 1.0)
    pads(6, 0.85)
    motif(6, 0.9)
    slam(S['skrot'] + 1, 170, 0.5)                                                  # SKRÓT
    slam(S['skrot'] + 6, 140, 0.5)                                                  # NA PULPICIE
    real_click(CLICK_MORE)                                                          # „…”
    place(fx, whoosh(0.2, 900, 5000, peak=0.6), fr(CLICK_MORE + 4), 0.14, 0.2)       # the menu opens
    real_click(CLICK_SKROT)                                                         # „Skrót na pulpicie”
    place(fx, blip(880, 1320, 0.09), fr(CLICK_SKROT + 6), 0.3, 0.2)                   # the note
    whip(S['desk'], 'v', 0.45)
    place(fx, whoosh(0.3, 1200, 300, peak=0.85), fr(ICON_LAND) - 0.26, 0.3)          # the icon falls
    place(fx, lock(1.0), fr(ICON_LAND), 0.55)
    place(fx, crate(1.4, 0.6), fr(ICON_LAND), 0.4)
    groove(7, 1.0, until=8)
    pads(7, 0.85, until=8)
    for f0 in DBL:                                                                   # DWUKLIK
        place(fx, click(), fr(f0), 1.0)
    slam(DBL[0], 170, 0.45)
    place(fx, riser(0.45, 800, 9000), fr(DBL[1]), 0.22)                               # I GRA STARTUJE
    place(fx, zipup(400, 2400, 0.3), fr(DBL[1] + 10), 0.18)
    slam(S['dbl'] + 17, 140, 0.5)
    place(fx, scratch(0.38, 3, 0.12), fr(S['mrpack']) - 0.1, 0.85)
    groove(7, 1.0, from_step=8)
    kick_at(at(7, 8), 0.8)                                                           # the break comes back under the scratch
    mid, sb = reese(ROOTS[7], 2 * S16 * 0.96, 240, 1900, 'close')
    place(bass, mid, at(7, 8), 0.45)
    place(sub, sb, at(7, 8), 0.55)
    pads(7, 0.85, from_step=8)
    slam(S['mrpack'] + 1, 160, 0.5)                                                 # MASZ .MRPACK?
    slam(S['mrpack'] + 34, 140, 0.5)                                                # TEŻ ZAIMPORTUJESZ
    place(bells, metal(D6, 0.7), fr(S['mrpack'] + 34), 0.2, 0.2)

    # ── bar 8: recap, then the build into the hit ──────────────────────────────────────────
    whip(S['recap'], 'v', 0.5)
    place(tops, crash(1.1), at(8), 0.3, -0.2)
    groove(8, 1.05, until=8, wob_open=1.2)
    pads(8, 1.0, until=8)
    for k, f0 in enumerate(RECAP_FLARES):                                            # the doors flare again
        place(bells, metal((G5, BB5, D6)[k], 0.7), fr(f0), 0.26, (-0.35, 0.0, 0.35)[k])
        place(fx, crate(1.0 + 0.15 * k, 0.6), fr(f0), 0.3, (-0.35, 0.0, 0.35)[k])
    slam(RECAP_TXT[0], 170, 0.5)                                                    # W KILKA
    slam(RECAP_TXT[0] + 5, 140, 0.5)                                                # KLIKNIĘĆ
    slam(RECAP_TXT[1], 150, 0.55)                                                   # BEZ PRZEPISYWANIA
    slam(RECAP_TXT[1] + 5, 130, 0.55)                                               # MODÓW
    # the build: kicks on the eighths then the sixteenths, a snare roll, the reese rising, a riser
    for s in (8, 10, 12, 13, 14, 15):
        kick_at(at(8, s), 0.7)
    for k in range(8):
        place(drums, bsnare(1.0, 0.7), at(8, 8 + k), 0.16 + 0.03 * k)
    for k in range(8):
        place(drums, bsnare(1.1, 0.6), at(8, 12) + k * S16 / 2, 0.22 + 0.035 * k)
    place(fx, riser(BAR / 2, 400, 10000), at(8, 8), 0.55)
    mid, sb = reese(D2, BAR / 2 * 0.96, 200, 3000, 'open', glide_from=G1)
    place(bass, mid, at(8, 8), 0.45)
    place(sub, sb, at(8, 8), 0.55)
    place(keys, pad(CHORDS[D2], BAR / 2, 400, 5000), at(8, 8), 0.4)
    n = 16                                                                            # the conveyor speeds up
    for k in range(n):
        place(fx, ratchet(1.0 + 0.6 * k / n), at(8, 8) + k * S16 / 2, 0.12 + 0.1 * k / n, 0.3 if k % 2 else -0.3)
    place(fx, reverse(crash(0.7)), at(9) - 0.7, 0.55)
    place(fx, whoosh(0.32, 300, 6000, peak=0.9), at(9) - 0.29, 0.75)

    # ── bars 9–10: the big hit and the end card ─────────────────────────────────────────────
    t = fr(S['end'])
    place(fx, boom(2.3, 92, 31, 0.62), t, 1.25)
    place(fx, smash(1.0), t, 0.95)
    place(fx, splinters(1.0, 80), t, 0.55)
    place(bells, metal(G5, 1.8), t, 0.38, -0.1)
    place(bells, metal(D6, 1.6), t + 0.004, 0.25, 0.2)
    place(tops, crash(1.9), t, 0.55, -0.2)
    place(tops, crash(1.6), t + 0.004, 0.45, 0.4)
    kick_at(t, 1.1)
    slam(S['end'] + 1, 190, 0.55)                                                   # PRZENIEŚ
    slam(S['end'] + 4, 140, 0.6)                                                    # SWOJE PACZKI
    groove(9, 1.0, from_step=0, wob_open=1.15)
    pads(9, 1.0)
    motif(9, 1.0)
    place(fx, lock(0.9), fr(END_LINES[0]), 0.45, -0.2)                               # the label
    place(fx, blip(620, 930, 0.09), fr(END_LINES[1]), 0.4, 0.2)                      # Instancje → Z innego launchera
    place(fx, pop(G6), fr(END_LINES[2]), 0.5)                                        # hammerclient.com
    place(bells, ping(D6 + 12, 0.8), fr(END_LINES[2]), 0.3, -0.1)
    groove(10, 0.95, until=14, wob_open=0.95)
    pads(10, 0.9, until=14)
    motif(10, 0.85, until=12)
    # the last half second winds back into the hook (frame 0 starts with the same dark pad, riser and reese)
    t = fr(S['loop'])
    place(fx, whoosh(0.5, 280, 5000, peak=0.92), t - 0.05, 0.5)
    place(fx, reverse(crash(0.4)), TOTAL - 0.4, 0.3)
    place(keys, pad(CHORDS[G1], TOTAL - t, 300, 900), t, 0.4)
    mid, sb = reese(G1, TOTAL - t, 140, 420, 'open')
    place(bass, mid, t, 0.25)
    place(sub, sb, t, 0.25)

    # ── the mix ─────────────────────────────────────────────────────────────────────
    room = reverb_ir(0.7, 0.12, 300, 8000, seed=12)
    hall = reverb_ir(1.5, 0.34, 400, 7000, seed=21)
    drums = reverb(drums, room, 0.09)
    tops = widen(reverb(tops, room, 0.14), 0.4)
    bells = widen(reverb(bells, hall, 0.3), 0.4)
    keys = widen(reverb(keys, hall, 0.22), 0.5)
    fx = reverb(fx, hall, 0.14)
    d = duck[:, None]
    sub_m = sub.mean(axis=1, keepdims=True) * np.ones((1, 2))
    build.stems = dict(drums=drums * 1.15, tops=tops * 1.6, bass=(bass * 1.1 + sub_m * 0.6) * d, keys=keys * 0.9 * d, bells=bells * 1.0 * d, fx=fx * 0.85)
    mix = sum(build.stems.values())
    tail = int(0.02 * SR)
    mix[-tail:] *= np.linspace(1, 0, tail)[:, None]
    return mix


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work', 'audio', 'track12.wav')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    final = master(build(), ceiling_db=-2.6)   # AAC adds about 0.9 dB of overshoot: the encoded film stays below -1 dBTP
    write_wav(out, final)
    print('wrote', out, f'{len(final) / SR:.3f} s')
