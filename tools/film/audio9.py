"""The soundtrack of TikTok #9 („TWÓJ SERWER. WSZĘDZIE.”), composed and synthesised here from nothing (no samples, no
voices, no outside sounds): bass house with a UK-garage swing at 133.33 BPM in F minor – four-on-the-floor kick, claps
on 2 and 4, shuffled 16th hats with open hats on the off-beats, a growling „yoy” bass that answers on the off-beats,
organ-like stabs (drawbar sines), risers, and a proper drop when the three places lock together. One beat = 27 frames
at 60 fps (0.45 s), one bar = 1.8 s, 13 bars = 23.4 s. A different world from #4/#7's drum & bass (171.43 BPM), #5's
phonk (128.57), #6's hardstyle (150) and #8's jersey club (144).

    python3 audio9.py [out.wav]         → work/audio/track9.wav (48 kHz stereo), about -14 LUFS, peak <= -1 dBTP

The timeline (frames) is the one of render/film9.js – change both. The building blocks (filters, drums, the mastering
chain) come from audio.py, audio5.py and audio6.py, which are only imported, not changed.
"""
import os
import sys

import numpy as np

import audio as A
from audio import SR, anvil, boom, click, crash, drive, expdec, fade, filt, glass, hat, master, noise, note, place, reverb, reverb_ir, reverse, riser, saw, smash, snare, sweep_filt, t_axis, whoosh, write_wav
from audio5 import blip, clap, ping, sleigh, thunk, widen, zipup
from audio6 import glock, pop, shaker

FPS = 60
BEAT = 27 / FPS
BAR = 4 * BEAT
S16 = BEAT / 4
BARS = 13
TOTAL = BARS * BAR
N = int(round(TOTAL * SR))
rng = A.rng
SWING = 0.28 * S16   # the garage shuffle: every second 16th comes late


def fr(f):
    """Film frame → seconds."""
    return f / FPS


def at(bar, step=0.0):
    return bar * BAR + step * S16


# the film's timeline (frames) – the same numbers as render/film9.js
HIT1 = 27
S = dict(launcher=108, serwery=270, discord=432, announce=648, site=756, phone=810, recap=972, build=1053, end=1080, loop=1374)
ROWS = [34, 41, 47]                          # W LAUNCHERZE · NA DISCORDZIE · I NA STRONIE
CLICK_GRAJ = 216                             # „Graj” on the home screen's strip (the real click)
CLICK_DODAJ = 351                            # „Dodaj” on the Serwery page (the real click)
NEW_CH = 459                                 # the partner's channel appears
CARD = [486, 493, 500, 506, 513]             # the card builds up (16ths)
BUTTON = 594                                 # „Dołącz do serwera”
ANN = [652, 659, 666, 672, 679]              # the announcement builds up
ROLE = 702                                   # RANGA 🤝 PARTNER
URL_HIT = 783                                # hammerclient.com/partnerzy
CLICK_COPY = 864                             # „Kopiuj IP” → „Skopiowano!” (the real click)
LOCKS = [972, 999, 1026]                     # launcher, Discord, website lock together
END_LINES = [1107, 1134, 1161]               # the three places, the Discord box, the website box

# F minor
F1, AB1, BB1, C2, DB2, EB2, F2, G2, AB2 = 29, 32, 34, 36, 37, 39, 41, 43, 44
CHORDS = {
    'Fm': ([65, 68, 72], F2),
    'Db': ([65, 68, 73], DB2),
    'Ab': ([63, 68, 72], AB1 + 12),
    'Eb': ([63, 67, 70], EB2),
    'C': ([64, 67, 72], C2),
}
PROG = ['Fm', 'Fm', 'Db', 'Eb', 'Fm', 'Db', 'Ab', 'Fm', 'Eb', 'Fm', 'Fm', 'Db', 'Eb']
C6, EB6, F6, G6, AB6, BB6, C7 = 84, 87, 89, 91, 92, 94, 96

# ───────────────────────────── instruments ─────────────────────────────


def hkick(punch=1.0):
    """The house kick: a round boom with a long-ish tail, a click on top, a knock that small speakers carry."""
    d = 0.42
    t = t_axis(d)
    f = 47 + 125 * np.exp(-t / 0.032) + 600 * np.exp(-t / 0.0035)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * (np.exp(-t / 0.15) * 0.9 + 0.1 * np.exp(-t / 0.35))
    c = filt(noise(0.008), 'hp', 2600) * expdec(0.008, 0.002) * 0.7
    body[: len(c)] += c * punch
    x = drive(body * 1.7, 2.3)
    x = x + 0.32 * filt(drive(filt(x, 'bp', 165, 0.9) * 3, 2.0), 'hp', 110)
    return fade(x, 0.0003, 0.04)


def organ(tones, dur, bright=1.0):
    """The house organ stab: drawbar sines (1, 2, 3, 4, 6, 8 × the note), a key click, quick decay with a little body."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    bars = ((1, 1.0), (2, 0.75), (3, 0.5), (4, 0.32 * bright), (6, 0.2 * bright), (8, 0.13 * bright))
    for k, m in enumerate(tones):
        f = note(m)
        # each side a few cents apart: the chorus of a rotary speaker, wide on headphones, whole in mono
        xl = sum(a * np.sin(2 * np.pi * f * 0.9972 * h * t + 0.7 * h) for h, a in bars)
        xr = sum(a * np.sin(2 * np.pi * f * 1.0028 * h * t + 1.9 * h) for h, a in bars)
        pan = (k - (len(tones) - 1) / 2) * 0.35
        out[:, 0] += xl * (0.5 - pan * 0.6)
        out[:, 1] += xr * (0.5 + pan * 0.6)
    env = np.minimum(1, t / 0.003) * (0.55 * np.exp(-t / 0.08) + 0.45 * np.exp(-t / 0.45)) * np.clip((dur - t) / 0.02, 0, 1)
    out = np.tanh(out * env[:, None] * 0.9 / len(tones) * 2.2)
    kc = filt(noise(0.004), 'hp', 3000) * expdec(0.004, 0.001) * 0.25
    out[: len(kc)] += kc[:, None]
    return filt(out, 'hp', 180)


def growl(midi, dur, open_=1.0):
    """The bass-house growl: saws and a sub-octave square through a band-pass that opens and closes like a mouth („yoy”)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = note(midi)
    x = saw(f, dur) * 0.6 + saw(f * 1.008, dur, 0.37) * 0.6 + 0.5 * np.sign(np.sin(2 * np.pi * f * 0.5 * t))
    u = np.minimum(1, t / max(dur, 1e-3))
    fc = 240 + 1500 * open_ * np.sin(np.pi * np.minimum(1, u * 1.15)) ** 1.4
    y = sweep_filt(x, 'bp', fc, q=3.2) * 2.2 + sweep_filt(x, 'lp', fc * 1.4, q=1.2) * 0.8
    y = drive(y * 2.6, 3.2)
    y = y + 0.3 * filt(drive(filt(y, 'bp', 1100, 1.2) * 3, 2.2), 'hp', 700)
    y = filt(y, 'hp', 95)
    env = np.minimum(1, t / 0.004) * np.clip((dur - t) / 0.015, 0, 1)
    sub = np.sin(2 * np.pi * f * 0.5 * t) * env
    return fade(y * env, 0.002, 0.01), fade(sub, 0.003, 0.01)


def clank():
    """A lock snapping shut: a hard metal hit, a short ring and a heavy knock under it."""
    x = anvil(0.9) * 0.9
    k = filt(noise(0.02), 'hp', 1500) * expdec(0.02, 0.003) * 2.0
    x[: len(k)] += k
    th = thunk(110)
    x[: len(th)] += th * 0.9
    return x


def swell(tones, dur):
    """The hook's tension: the organ chord held and opening up from dark to bright."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for k, m in enumerate(tones):
        f = note(m)
        x = sum(a * np.sin(2 * np.pi * f * h * t + 0.7 * h) for h, a in ((1, 1), (2, 0.7), (3, 0.5), (4, 0.3), (6, 0.2)))
        x += 0.3 * saw(f * 1.003, dur, 0.2 * k)
        out[:, k % 2] += x * 0.6
        out[:, 1 - k % 2] += x * 0.4
    fr = 300 * (5000 / 300) ** ((t / dur) ** 1.5)
    out = np.stack([sweep_filt(out[:, c], 'lp', fr, q=1.1) for c in (0, 1)], axis=1)
    return out * (np.minimum(1, t / 0.05) * (0.3 + 0.7 * (t / dur) ** 1.2))[:, None] / len(tones)


def shimmer(dur=0.5, base=F6):
    """The role lighting up: a quick glockenspiel run upwards with a hiss of sparkle."""
    out = np.zeros(int(dur * SR) + int(0.8 * SR))
    for k, m in enumerate((base, base + 3, base + 7, base + 12, base + 15)):
        g = glock(m, 0.7, 0.8 - 0.1 * k)
        i = int(k * dur / 5 * SR)
        out[i:i + len(g)] += g
    out[: int(dur * SR)] += filt(noise(dur), 'hp', 7000) * np.linspace(0, 1, int(dur * SR)) * 0.15
    return out


# ───────────────────────────── the arrangement ─────────────────────────────
# the organ's syncopated stab rhythm (16ths): the classic house „push” before the bar line
STABS = [(0, 1.6), (3, 1.2), (6, 1.6), (10, 1.2), (14, 1.6)]
# the growl on the off-beats, with a pickup now and then
GROWL = [(2, 2), (6, 2), (10, 2), (13, 1), (14, 2)]
TOP = {'Fm': [(0, C7), (3, AB6), (6, G6), (10, F6), (14, AB6)], 'Db': [(0, AB6), (3, F6), (6, EB6), (10, F6), (14, AB6)],
       'Ab': [(0, C7), (3, AB6), (6, EB6), (10, AB6), (14, C7)], 'Eb': [(0, BB6), (3, G6), (6, EB6), (10, G6), (14, BB6)], 'C': [(0, C7), (3, G6), (6, EB6 + 1), (10, G6), (14, C7)]}


def build():
    drums = np.zeros((N, 2))         # kick, claps, snares: the middle
    tops = np.zeros((N, 2))          # hats, shakers, cymbals: wide
    bass = np.zeros((N, 2))          # the growl (body) – the sub is added mono
    sub = np.zeros((N, 2))
    keys = np.zeros((N, 2))          # organ stabs, swells
    bells = np.zeros((N, 2))         # glockenspiel, sleigh bells
    fx = np.zeros((N, 2))
    duck = np.ones(N)                # the music bows to the kick (the house pump)

    K = hkick()
    CL = clap(0.11)
    HC, HO = hat(False), hat(True, 0.95)

    def kick_at(t, gain=1.0):
        place(drums, K, t, 0.8 * gain)
        i = int(t * SR)
        n = int(0.3 * SR)
        if 0 <= i < N:
            seg = duck[i:i + n]
            seg *= 1 - 0.55 * gain * np.exp(-np.arange(len(seg)) / (0.09 * SR))

    def swing(bar, s):
        return at(bar, s) + (SWING if s % 2 else 0.0)

    def groove(bar, level=1.0, kicks=True, claps=True, hats=True, bassline=True, from_step=0, until=16, growl_open=1.0):
        chord = PROG[bar]
        root = CHORDS[chord][1]
        if kicks:
            for s in (0, 4, 8, 12):
                if from_step <= s < until:
                    kick_at(at(bar, s), level)
        if claps:
            for s in (4, 12):
                if from_step <= s < until:
                    place(drums, CL, at(bar, s), 0.62 * level)
                    place(drums, snare(1.2, 0.9), at(bar, s), 0.16 * level)
        if hats:
            for s in range(from_step, until):
                if s % 4 == 2:
                    place(tops, HO, swing(bar, s), 0.26 * level, 0.2)
                elif s % 2:
                    place(tops, HC, swing(bar, s), (0.2 if s % 4 == 3 else 0.13) * level, 0.35 if s % 4 == 1 else -0.35)
                else:
                    place(tops, HC, at(bar, s), 0.08 * level, -0.2)
            for s in (7, 15):
                if from_step <= s < until:
                    place(tops, shaker(False), swing(bar, s), 0.1 * level, 0.45)
        if bassline:
            for s, ln in GROWL:
                if from_step <= s < until:
                    m = root + (12 if s == 13 else 0)
                    body, sb = growl(m, ln * S16 * 0.92, growl_open)
                    place(bass, body, swing(bar, s), 0.5 * level)
                    place(sub, sb, swing(bar, s), 0.75 * level)

    def stabs(bar, level=1.0, from_step=0, until=16, bright=1.0, top=False):
        tones = CHORDS[PROG[bar]][0]
        for s, ln in STABS:
            if from_step <= s < until:
                place(keys, organ(tones, ln * S16, bright), swing(bar, s), 0.4 * level)
        if top:
            for s, m in TOP[PROG[bar]]:
                if from_step <= s < until:
                    place(bells, glock(m - 12, 0.5), swing(bar, s), 0.22 * level, -0.3 if s % 2 else 0.3)

    def impact(t, power=1.0):
        place(fx, boom(1.6, 90, 34, 0.42), t, 0.75 * power)
        place(fx, smash(0.7), t, 0.55 * power)
        place(tops, crash(1.5), t, 0.42 * power, 0.1)
        kick_at(t, 1.0)

    def whip(f0, kind='h', gain=0.5, pan=0.0):
        """The whoosh of a whip cut: it peaks on the cut frame."""
        d = 0.3 if kind == 'h' else 0.36
        place(fx, whoosh(d, 450 if kind == 'h' else 300, 6500, peak=0.85), fr(f0) - d * 0.85, gain, pan)

    # ── bar 0: the hook – the tension, the glass, the three places ─────────────────────────
    place(keys, swell(CHORDS['Fm'][0], fr(HIT1) + 0.02), 0.0, 0.5)
    place(fx, riser(fr(HIT1), 600, 7000), 0.0, 0.35)
    place(bells, sleigh(0.4), 0.0, 0.2, 0.3)
    place(fx, whoosh(0.4, 280, 5400, peak=0.9), fr(HIT1) - 0.37, 1.0)            # the hammer's swing
    place(fx, reverse(crash(0.3)), fr(HIT1) - 0.3, 0.3)
    t = fr(HIT1)                                                                   # the glass breaks
    impact(t, 1.15)
    place(fx, glass(1.25), t, 0.75)
    place(fx, anvil(1.2), t, 0.28, -0.1)
    body, sb = growl(F2, BEAT * 0.9, 0.8)
    place(bass, body, t, 0.6)
    place(sub, sb, t, 0.85)
    place(fx, thunk(170), fr(29), 0.55)                                            # ROBIMY PARTNERSTWA 🤝
    place(fx, thunk(140), fr(31), 0.65)                                            # TWÓJ SERWER
    for k, f0 in enumerate(ROWS):                                                  # the three places pop in
        place(fx, pop((C6, EB6, F6)[k]), fr(f0), 0.6, -0.3 + 0.3 * k)
        place(bells, glock((C6, EB6, F6)[k], 0.5), fr(f0), 0.3, -0.3 + 0.3 * k)
        place(fx, thunk(160 + 20 * k), fr(f0) + 0.004, 0.4)
    groove(0, 0.9, from_step=4, claps=True)
    stabs(0, 0.55, from_step=8)
    whip(S['launcher'], 'v', 0.5)

    # ── bars 1–3: 1 · W LAUNCHERZE ───────────────────────────────────────────────────────────
    place(tops, crash(1.0), at(1), 0.3, -0.2)
    for bar in (1, 2, 3):
        groove(bar, 0.95)
        stabs(bar, 0.75 if bar == 1 else 0.85)
    place(fx, thunk(190), fr(S['launcher']) + 0.01, 0.5)                           # ① W LAUNCHERZE
    place(fx, thunk(150), fr(S['launcher'] + 27) + 0.01, 0.55)                     # POLECANE SERWERY
    place(fx, thunk(200), fr(S['launcher'] + 54) + 0.01, 0.45)                     # the sticker TWÓJ SERWER
    place(fx, zipup(500, 2600, 0.14), fr(S['launcher'] + 57), 0.12)                # the arrow draws itself
    place(fx, click(), fr(CLICK_GRAJ), 1.0)                                        # „Graj” (the real click)
    place(fx, blip(700, 1050, 0.08), fr(CLICK_GRAJ + 2), 0.3)
    place(fx, whoosh(0.25, 900, 5000, peak=0.6), fr(CLICK_GRAJ + 12), 0.18, 0.2)   # the invitation opens
    place(fx, thunk(170), fr(CLICK_GRAJ + 27) + 0.01, 0.55)                        # GRACZE DODAJĄ GO
    place(fx, thunk(140), fr(CLICK_GRAJ + 34) + 0.01, 0.55)                        # W DWA KLIKNIĘCIA
    whip(S['serwery'], 'h', 0.48, -0.3)
    place(fx, thunk(180), fr(S['serwery']) + 0.01, 0.5)                            # TAK BĘDZIE WYGLĄDAŁ
    place(fx, thunk(140), fr(S['serwery'] + 7) + 0.01, 0.6)                        # TWÓJ SERWER
    place(fx, thunk(210), fr(S['serwery'] + 27) + 0.01, 0.4)                       # TWOJA NAZWA I OPIS
    place(fx, zipup(500, 2600, 0.14), fr(S['serwery'] + 30), 0.12)
    place(fx, click(), fr(CLICK_DODAJ), 1.0)                                       # „Dodaj” (the real click)
    place(fx, blip(880, 1320, 0.09), fr(CLICK_DODAJ + 3), 0.4, 0.2)                # „Na liście” and the toast
    whip(S['discord'], 'v', 0.5)

    # ── bars 4–6: 2 · NA DISCORDZIE ──────────────────────────────────────────────────────────
    place(tops, crash(1.0), at(4), 0.3, 0.2)
    for bar in (4, 5, 6):
        groove(bar, 0.95, growl_open=1.15 if bar == 6 else 1.0)
        stabs(bar, 0.8, top=bar >= 5)
    place(fx, thunk(190), fr(S['discord']) + 0.01, 0.5)                            # ② NA DISCORDZIE
    place(fx, pop(F6), fr(NEW_CH), 0.65)                                           # the channel appears
    place(bells, ping(F6, 0.6), fr(NEW_CH), 0.3, -0.2)
    place(fx, thunk(150), fr(NEW_CH) + 0.01, 0.6)                                  # WŁASNY KANAŁ
    for k, f0 in enumerate(CARD):                                                  # the card builds up
        place(fx, blip(620 + 90 * k, 930 + 135 * k, 0.06), fr(f0), 0.28, -0.3 + 0.15 * k)
    place(fx, thunk(150), fr(5 * 108) + 0.01, 0.55)                                # Z TWOJĄ KARTĄ
    place(fx, blip(740, 1110, 0.1), fr(BUTTON), 0.42)                              # „Dołącz do serwera”
    place(bells, glock(AB6, 0.5), fr(BUTTON), 0.25)
    whip(S['announce'], 'h', 0.5, 0.3)
    place(tops, crash(1.1), fr(S['announce']), 0.3, -0.2)
    place(fx, thunk(160), fr(S['announce']) + 0.01, 0.6)                           # OGŁOSZENIE NA #📢
    for k, f0 in enumerate(ANN):
        place(fx, blip(660 + 80 * k, 990 + 120 * k, 0.05), fr(f0), 0.22, 0.3 - 0.15 * k)
    place(fx, thunk(140), fr(ROLE) + 0.01, 0.65)                                   # RANGA 🤝 PARTNER
    place(bells, shimmer(0.4, F6), fr(ROLE + 3), 0.3, 0.1)
    place(fx, pop(C6 + 12), fr(ROLE + 3), 0.5)
    whip(S['site'], 'h', 0.5, -0.3)

    # ── bars 7–8: 3 · NA STRONIE, the build into the drop ───────────────────────────────────
    place(tops, crash(1.0), at(7), 0.28, -0.2)
    groove(7, 0.95)
    stabs(7, 0.85)
    groove(8, 0.9, until=8)
    stabs(8, 0.8, until=8)
    place(fx, thunk(190), fr(S['site']) + 0.01, 0.5)                               # ③ NA STRONIE
    place(fx, thunk(150), fr(URL_HIT) + 0.01, 0.55)                                # hammerclient.com/partnerzy
    whip(S['phone'], 'v', 0.42, 0.2)
    place(fx, click(), fr(CLICK_COPY), 1.0)                                        # „Kopiuj IP” (the real click)
    place(fx, blip(880, 1320, 0.09), fr(CLICK_COPY + 2), 0.42, 0.2)                # „Skopiowano!”
    place(fx, thunk(170), fr(CLICK_COPY) + 0.012, 0.5)                             # GRACZE KOPIUJĄ IP
    place(fx, thunk(140), fr(CLICK_COPY + 27) + 0.01, 0.55)                        # I WBIJAJĄ NA SERWER
    # the second half of bar 8: kick on quarters then eighths, a snare roll, the filter opens – into the drop
    for s in (8, 10, 12, 13, 14, 15):
        kick_at(at(8, s), 0.75)
    for k in range(8):
        place(drums, snare(1.05 + 0.03 * k, 1.0), at(8, 8 + k), 0.16 + 0.025 * k)
    for k in range(8):
        place(drums, snare(1.3 + 0.03 * k, 1.2), at(8, 12) + k * S16 / 2, 0.24 + 0.03 * k)
    place(keys, swell(CHORDS['Eb'][0], BAR / 2), at(8, 8), 0.5)
    place(fx, riser(BAR / 2, 400, 9500), at(8, 8), 0.55)
    body, sb = growl(EB2, BAR / 2 * 0.95, 0.6)
    place(bass, body, at(8, 8), 0.35)
    place(sub, sb, at(8, 8), 0.6)
    place(fx, reverse(crash(0.7)), at(9) - 0.7, 0.55)
    place(fx, whoosh(0.3, 600, 7000, peak=0.85), at(9) - 0.26, 0.45)

    # ── bar 9: THE DROP – the three places lock together; beat 4 builds into the big hit ─────
    impact(at(9), 1.05)
    groove(9, 1.05, until=12, growl_open=1.25)
    stabs(9, 1.0, until=12, bright=1.3, top=True)
    for k, f0 in enumerate(LOCKS):
        t = fr(f0)
        place(fx, clank(), t, 0.7, (-0.3, 0.0, 0.3)[k])
        place(fx, boom(0.8, 84, 40, 0.22), t, 0.45)
        place(bells, glock((C6, EB6, F6)[k], 0.6), t, 0.3, (-0.3, 0.0, 0.3)[k])
    place(fx, thunk(170), fr(S['recap']) + 0.01, 0.45)                             # JEDNO PARTNERSTWO
    place(fx, thunk(140), fr(LOCKS[1]) + 0.012, 0.5)                               # TRZY MIEJSCA
    # beat 4: the groove drops out, a snare roll and a riser, the hammer swings in
    for k in range(12):
        place(drums, snare(1.25 + 0.035 * k, 1.2), fr(S['build']) + k * S16 / 3, 0.22 + 0.04 * k)
    place(fx, riser(BEAT, 500, 10000), fr(S['build']), 0.6)
    place(keys, swell(CHORDS['C'][0], BEAT), fr(S['build']), 0.45)
    place(fx, thunk(150), fr(S['build'] + 8) + 0.01, 0.45)                          # TWÓJ SERWER…
    place(fx, reverse(crash(0.6)), fr(S['end']) - 0.6, 0.55)
    place(fx, whoosh(0.32, 300, 5000, peak=0.9), fr(S['end']) - 0.29, 0.9)          # the hammer comes down

    # ── bars 10–12: the big hit and the end card – the groove stays, a little lighter ────────
    t = fr(S['end'])
    place(fx, boom(2.2, 92, 31, 0.62), t, 1.25)
    place(fx, smash(1.0), t, 1.0)
    place(fx, anvil(1.9), t, 0.55, 0.1)
    place(tops, crash(1.9), t, 0.55, -0.2)
    place(tops, crash(1.6), t + 0.004, 0.45, 0.4)
    place(bells, sleigh(0.8), t + 0.02, 0.32, 0.2)
    kick_at(t, 1.1)
    place(fx, thunk(210), fr(S['end'] + 1), 0.6)                                   # TWÓJ SERWER.
    place(fx, thunk(150), fr(S['end'] + 4), 0.7)                                   # WSZĘDZIE.
    for k in range(3):                                                             # the three places again
        place(fx, pop((C6, EB6, F6)[k]), fr(END_LINES[0] + 4 * k), 0.45, -0.3 + 0.3 * k)
    place(fx, blip(520, 780, 0.1), fr(END_LINES[1]), 0.45, 0.2)                   # Discord: ticket 🤝 Partnerstwo
    place(fx, blip(740, 1110, 0.1), fr(END_LINES[2]), 0.45, -0.1)                 # hammerclient.com
    for bar in (10, 11, 12):
        last = bar == 12
        until = 12 if last else 16
        groove(bar, 0.92, until=until, hats=True, growl_open=0.95)
        stabs(bar, 0.72, until=until, top=True)
        for s in range(0, until, 2):
            place(bells, shaker(s % 4 == 2), swing(bar, s), (0.16 if s % 4 == 2 else 0.08), 0.45 if s % 4 else -0.45)
    # the last half second winds back into the hook (frame 0 starts with the same rising organ)
    t = fr(S['loop'])
    place(keys, swell(CHORDS['Fm'][0], TOTAL - t), t, 0.4)
    place(fx, whoosh(0.5, 280, 5000, peak=0.92), t - 0.05, 0.6)
    place(fx, reverse(crash(0.4)), TOTAL - 0.4, 0.3)
    place(bells, sleigh(0.4), t, 0.18, 0.3)

    # ── the mix ─────────────────────────────────────────────────────────────────────
    room = reverb_ir(0.8, 0.14, 300, 8000, seed=8)
    hall = reverb_ir(1.6, 0.36, 400, 7000, seed=11)
    drums = reverb(drums, room, 0.05)
    tops = widen(reverb(tops, room, 0.14), 0.45)
    tops = tops + 0.25 * filt(tops, 'hp', 6000)
    bells = widen(reverb(bells, hall, 0.33), 0.4)
    keys = widen(reverb(keys, hall, 0.24), 0.5)
    fx = reverb(fx, hall, 0.16)
    d = duck[:, None]
    sub_m = sub.mean(axis=1, keepdims=True) * np.ones((1, 2))
    build.stems = dict(drums=drums * 1.1, tops=tops * 1.3, bass=(bass * 1.15 + sub_m * 0.55) * d, keys=keys * 1.15 * d, bells=bells * 1.0 * d, fx=fx * 0.8)
    mix = sum(build.stems.values())
    tail = int(0.02 * SR)
    mix[-tail:] *= np.linspace(1, 0, tail)[:, None]
    return mix


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work', 'audio', 'track9.wav')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    final = master(build(), ceiling_db=-2.6)   # AAC adds about 0.9 dB of overshoot: the encoded film stays below -1 dBTP
    write_wav(out, final)
    print('wrote', out, f'{len(final) / SR:.3f} s')
