"""The soundtrack of TikTok #5 („WŁĄCZ HAMMER CLIENT”), composed and synthesised here from nothing (no samples, no
outside sounds): Brazilian-phonk style at 128.57 BPM – a clipped 808 on the tresillo, a cowbell riff, hard claps.
One beat = 28 frames at 60 fps, one bar = 1.8667 s, 12 bars = 22.4 s. A different world from #4's drum & bass.

    python3 audio5.py [out.wav]         → work/audio/track5.wav (48 kHz stereo), about -14 LUFS, peak <= -1 dBTP

The timeline (frames) is the one of render/film5.js – change both. The building blocks (filters, drums, the
mastering chain) come from audio.py, which is only imported, not changed.
"""
import os
import sys

import numpy as np

import audio as A
from audio import SR, anvil, boom, click, crash, drive, expdec, fade, filt, hat, kick, lead, master, noise, note, place, reverb, reverb_ir, reverse, riser, saw, smash, snare, supersaw, sweep_filt, t_axis, tom, whoosh, write_wav

FPS = 60
BEAT = 28 / FPS
BAR = 4 * BEAT
S16 = BEAT / 4
BARS = 12
TOTAL = BARS * BAR
N = int(round(TOTAL * SR))
rng = A.rng


def fr(f):
    """Film frame → seconds."""
    return f / FPS


def at(bar, step=0.0):
    return bar * BAR + step * S16


# the film's timeline (frames)
HIT1 = 28
LAND = [35, 42, 49, 56, 63, 70, 77, 84]      # the HUD modules land
S = dict(fly=112, zoom=224, free=336, way=448, hud=560, mods=672, bright=784, time=840, title=896, end=1008, loop=1314)

# F minor with the flat second (the dark phonk colour)
F1, GB1, AB1, BB1, DB1, EB1 = 29, 30, 32, 34, 25, 27
F5, GB5, AB5, BB5, C6, DB6, EB6, F6, EB5, C5 = 77, 78, 80, 82, 84, 85, 87, 89, 75, 72

# ───────────────────────────── instruments ─────────────────────────────


def cowbell(midi, dur=0.26, bright=1.0):
    """The 808-style cowbell, playable as a melody: two squares a rough fifth apart through a band-pass, saturated."""
    f = note(midi)
    t = t_axis(dur)
    x = np.sign(np.sin(2 * np.pi * f * t)) + 0.85 * np.sign(np.sin(2 * np.pi * f * 1.4836 * t + 0.7))
    x = filt(filt(x, 'bp', min(f * 2.6, 6500) * bright, 1.1), 'hp', f * 0.8)
    env = np.minimum(1, t / 0.0008) * (0.62 * np.exp(-t / 0.022) + 0.38 * np.exp(-t / 0.11))
    return fade(drive(x * env * 2.6, 2.2), 0.0002, 0.02)


def bass808(midi, dur, glide_from=None, dist=5.0):
    """The clipped 808: a sine with a kick's pitch drop in front, driven until it is nearly square. Returns (body, sub)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f0 = note(midi)
    f = np.full(n, f0)
    if glide_from is not None:
        f = note(glide_from) * (f0 / note(glide_from)) ** np.minimum(1, t / 0.07)
    f = f * (1 + 3.2 * np.exp(-t / 0.016) + 1.2 * np.exp(-t / 0.05))
    ph = 2 * np.pi * np.cumsum(f) / SR
    env = np.minimum(1, t / 0.0015) * (0.55 + 0.45 * np.exp(-t / 0.16))
    sub = np.sin(ph) * env
    x = drive((np.sin(ph) + 0.5 * np.sin(2 * ph + 0.6)) * env * dist, dist)     # the octave on top: more body above 80 Hz
    x = x * 0.62 + 0.6 * filt(drive(filt(x, 'bp', 420, 0.7) * 3.5, 2.5), 'hp', 150) + 0.3 * filt(drive(filt(x, 'bp', 950, 0.8) * 4, 2.5), 'hp', 500)   # growl for small speakers
    x = filt(filt(x, 'lp', 5200), 'hp', 80, order=2)     # the fundamental comes from `sub`, at its own level
    return fade(x, 0.0008, 0.018), fade(sub, 0.002, 0.018)


def clap(tail=0.1):
    """A hard clap: three quick bursts and a short room."""
    d = 0.32
    t = t_axis(d)
    env = np.zeros(len(t))
    for off, g in ((0.0, 0.8), (0.010, 0.75), (0.021, 0.9)):
        m = t >= off
        env[m] += g * np.exp(-(t[m] - off) / 0.0045)
    m = t >= 0.03
    env[m] += 1.0 * np.exp(-(t[m] - 0.03) / tail)
    body = filt(filt(noise(d), 'bp', 1350, 0.8), 'hp', 600)
    air = filt(noise(d), 'hp', 4200) * 0.5
    return fade(drive((body * 2.4 + air) * env * 1.7, 2.6), 0.0002, 0.03)


def rim(pitch=1.0):
    """A dry, woody knock (the „cha” of the funk beat)."""
    d = 0.09
    t = t_axis(d)
    x = np.sin(2 * np.pi * 830 * pitch * t) * np.exp(-t / 0.011) + 0.6 * np.sin(2 * np.pi * 1740 * pitch * t) * np.exp(-t / 0.007)
    x[: int(0.004 * SR)] += filt(noise(0.004), 'hp', 3000) * 0.8
    return fade(drive(x * 1.6, 1.8), 0.0002, 0.01)


def blip(f0, f1, dur=0.07, gain=1.0):
    """A small interface sound: a sine that slides, with a click in front."""
    t = t_axis(dur)
    f = f0 * (f1 / f0) ** (t / dur)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / (dur * 0.45))
    c = click()
    x[: min(len(c), len(x))] += c[: min(len(c), len(x))] * 0.5
    return fade(x, 0.0005, 0.01) * gain


def thunk(f0=150):
    """Something heavy set down: a low knock and a click."""
    d = 0.16
    t = t_axis(d)
    x = np.sin(2 * np.pi * np.cumsum(f0 * (1 + 1.6 * np.exp(-t / 0.012))) / SR) * np.exp(-t / 0.045)
    c = click()
    x[: len(c)] += c * 0.9
    return fade(drive(x * 1.8, 2.0), 0.0003, 0.02)


def ping(midi, dur=0.7):
    """A soft radar ping (the waypoints)."""
    t = t_axis(dur)
    f = note(midi)
    x = (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(2 * np.pi * 2 * f * t)) * np.exp(-t / 0.16)
    return fade(x, 0.002, 0.05)


def sleigh(dur=0.9):
    """Sleigh bells: many tiny high rings, shaken twice (the Mikołajki tag)."""
    out = np.zeros(int(dur * SR))
    for shake in (0.0, 0.16, 0.32):
        for _ in range(26):
            f = rng.uniform(5200, 11500)
            d = rng.uniform(0.04, 0.16)
            t = t_axis(d)
            g = np.sin(2 * np.pi * f * t + rng.random() * 6) * np.exp(-t / (d * 0.3))
            i = int((shake + rng.uniform(0, 0.05)) * SR)
            if i + len(g) < len(out):
                out[i:i + len(g)] += g * rng.uniform(0.2, 0.6)
    return out


def widen(x, amt=0.4):
    """Stereo width for a stereo buffer: each side gets a short, quieter echo of the other."""
    out = x.copy()
    a, b = int(0.013 * SR), int(0.019 * SR)
    out[a:, 1] += amt * x[:-a, 0]
    out[b:, 0] += amt * x[:-b, 1]
    return out


def zipup(f0, f1, dur):
    t = t_axis(dur)
    f = f0 * (f1 / f0) ** ((t / dur) ** 1.5)
    x = saw(f, dur) * 0.6 + np.sin(2 * np.pi * np.cumsum(f * 2) / SR) * 0.4
    x = sweep_filt(x, 'lp', f * 4, q=1.5)
    return fade(x * (t / dur) ** 0.6, 0.004, 0.012)


# ───────────────────────────── the arrangement ─────────────────────────────
RIFF_A1 = [(0, F5), (2, F5), (4, AB5), (6, F5), (8, C6), (10, BB5), (12, AB5), (14, GB5)]
RIFF_A2 = [(0, F5), (2, F5), (4, AB5), (6, F5), (8, EB5), (10, F5), (12, AB5), (14, BB5)]
RIFF_B1 = [(0, C6), (2, C6), (4, EB6), (6, C6), (8, BB5), (10, AB5), (11, BB5), (12, AB5), (14, GB5)]
RIFF_B2 = [(0, C6), (2, C6), (4, EB6), (6, C6), (8, F6), (10, EB6), (12, C6), (13, BB5), (14, AB5)]
BASS_1 = [(0, F1), (3, F1), (6, F1), (8, AB1), (11, AB1), (14, GB1)]
BASS_2 = [(0, F1), (3, F1), (6, F1), (8, EB1), (11, EB1), (14, GB1)]
BASS_3 = [(0, DB1 + 12), (3, DB1 + 12), (6, DB1 + 12), (8, EB1 + 12), (11, EB1 + 12), (14, GB1)]


def build():
    drums = np.zeros((N, 2))         # kick, snare, clap: the middle
    tops = np.zeros((N, 2))          # hats, rims, cymbals: wide
    bass = np.zeros((N, 2))
    sub = np.zeros((N, 2))
    bells = np.zeros((N, 2))
    synth = np.zeros((N, 2))
    fx = np.zeros((N, 2))
    lofi = np.zeros((N, 2))          # the small, thin sound of „vanilla” (before the hit and in the loop's last beat)
    duck = np.ones(N)                # everything but the drums bows to the kick

    K, CL, HC, HO, RM = kick(1.0), clap(), hat(False), hat(True), rim()
    K2 = fade(filt(drive(K * 1.4, 1.6), 'hp', 55), 0.0005, 0.03)   # the punch; the weight under it is the 808

    def kick_at(t, gain=1.0):
        place(drums, K2, t, 0.7 * gain)
        i = int(t * SR)
        n = int(0.16 * SR)
        if 0 <= i < N:
            seg = duck[i:i + n]
            seg *= 1 - 0.5 * gain * np.exp(-np.arange(len(seg)) / (0.05 * SR))

    def groove(bar, level=1.0, hats=True, claps=True, rims=True, open_hat=True, kicks=(0, 8), ghost=True):
        for s in kicks:
            kick_at(at(bar, s), level)
        if ghost:
            for s in (3, 6, 11, 14):
                kick_at(at(bar, s), 0.4 * level)
        if claps:
            for s in (4, 12):
                place(drums, CL, at(bar, s), 0.95 * level)
                place(drums, snare(1.05, 1.1), at(bar, s), 0.4 * level)
        if rims:
            for s, pan in ((3, -0.45), (6, 0.45), (11, -0.45), (14, 0.45)):
                place(tops, RM, at(bar, s), 0.5 * level, pan)
        if hats:
            for s in range(16):
                place(tops, HC, at(bar, s), (0.5 if s % 2 == 0 else 0.22) * level, 0.5 if s % 2 else -0.35)
            if open_hat:
                for s in (2, 10):
                    place(tops, HO, at(bar, s), 0.34 * level, 0.25)

    def bassline(bar, notes, level=1.0, dist=5.0):
        for k, (s, m) in enumerate(notes):
            end = notes[k + 1][0] if k + 1 < len(notes) else 16
            body, sb = bass808(m, (end - s) * S16 * 0.98, dist=dist)
            place(bass, body, at(bar, s), 0.62 * level)
            place(sub, sb, at(bar, s), 0.6 * level)

    def riff(bar, notes, level=1.0, octave=0, bright=1.0, buf=None, pan_w=0.5):
        for k, (s, m) in enumerate(notes):
            accent = 1.0 if s % 4 == 0 else 0.78
            place(bells if buf is None else buf, cowbell(m + 12 * octave, bright=bright), at(bar, s), 0.6 * level * accent, pan_w * (1 if k % 2 else -1))

    def impact(t, power=1.0, bright=True):
        place(fx, boom(1.2, 96, 42, 0.3), t, 0.6 * power)
        if bright:
            place(tops, crash(1.3), t, 0.42 * power, 0.1)

    # ── bar 0: the hook ─────────────────────────────────────────────────────────────
    # beat 1: the thin „vanilla” sound – the riff from a tiny speaker – and the hammer coming down
    riff(0, [(0, F5), (2, F5), (3, AB5)], 0.9, buf=lofi)
    place(lofi, HC, at(0, 1), 0.3)
    place(lofi, HC, at(0, 3), 0.3)
    place(fx, whoosh(0.52, 300, 5200, peak=0.88), fr(HIT1) - 0.46, 1.0)
    # beat 2: the hit – the switch goes ON
    t = fr(HIT1)
    place(fx, smash(0.8), t, 1.0)
    place(fx, boom(1.7, 84, 36, 0.5), t, 1.0)
    place(fx, thunk(190), t, 1.0)
    place(fx, anvil(1.1), t, 0.34, -0.1)
    place(tops, crash(1.5), t, 0.5)
    kick_at(t, 1.0)
    place(fx, zipup(180, 1500, fr(84) - t), t + 0.02, 0.22)                       # the power coming up
    # the modules land on the 16ths: the cowbell climbs the scale, a snap under every one
    climb = [C5, EB5, F5, AB5, BB5, C6, EB6, F6]
    for k, (f, m) in enumerate(zip(LAND, climb)):
        tt = fr(f)
        place(bells, cowbell(m, 0.3), tt, 0.62 + 0.03 * k, -0.4 + 0.1 * k)
        place(fx, thunk(120 + 14 * k), tt, 0.5)
        place(tops, HC, tt, 0.4)
        if k % 2 == 1:
            kick_at(tt, 0.55)
    body, sb = bass808(F1, fr(84) - t - 0.02, dist=4.0)
    place(bass, body, t + 0.01, 0.42)
    place(sub, sb, t + 0.01, 0.5)
    # beat 4: everything is on – a fill into the drop
    place(drums, CL, fr(84), 1.0)
    for k, f in enumerate((84, 91, 98, 105)):
        place(drums, snare(1.0 + 0.05 * k, 1.1), fr(f), 0.5 + 0.14 * k)
    place(drums, snare(1.25), fr(108.5), 0.8)
    place(fx, reverse(crash(0.5)), fr(112) - 0.5, 0.5)
    place(fx, riser(fr(112 - 84), 500, 8000), fr(84), 0.4)

    # ── bars 1–6: the montage ───────────────────────────────────────────────────────
    plan = {1: (RIFF_A1, BASS_1), 2: (RIFF_A2, BASS_2), 3: (RIFF_A1, BASS_1), 4: (RIFF_A2, BASS_2), 5: (RIFF_B1, BASS_3), 6: (RIFF_B2, BASS_1)}
    for bar, (rf, bs) in plan.items():
        groove(bar)
        bassline(bar, bs)
        riff(bar, rf)
        if bar >= 3:
            riff(bar, rf, 0.3, octave=-1, bright=1.3)                              # an octave under it: fuller
        impact(at(bar), 0.85 if bar > 1 else 1.1)
        if bar % 2 == 0:                                                         # a hat roll and a pick-up at the end of every second bar
            for k in range(6):
                place(tops, HC, at(bar, 14) + k * S16 / 3, 0.22 + 0.06 * k, 0.3)
            place(drums, snare(1.2), at(bar, 15), 0.5)
        place(fx, whoosh(0.3, 700, 7000, peak=0.8), at(bar + 1) - 0.27, 0.42, 0.3 if bar % 2 else -0.3)   # into the cut
    # the rocket of the flight
    place(fx, whoosh(0.9, 400, 3000, peak=0.25, q=0.9), fr(S['fly']), 0.5)
    # ZOOM: C eases in, the wheel steps land on the 16ths of beat 2 and 3
    place(fx, zipup(300, 900, 0.2), fr(S['zoom'] + 13), 0.3)
    for k, f in enumerate((28, 35, 42, 49)):
        place(fx, blip(700 * 1.22 ** k, 1100 * 1.22 ** k, 0.08), fr(S['zoom'] + f), 0.5, 0.2)
        place(fx, zipup(500 * 1.2 ** k, 900 * 1.2 ** k, 0.1), fr(S['zoom'] + f), 0.2, -0.2)
    # SWOBODNA KAMERA: Alt – the camera swings out
    place(fx, whoosh(0.7, 350, 2600, peak=0.4, q=0.9), fr(S['free'] + 12), 0.55, -0.4)
    place(fx, blip(500, 950, 0.09), fr(S['free'] + 14), 0.45)
    # WAYPOINTY: four pings
    for k, (f, m) in enumerate(((2, C6), (16, F6), (30, AB5 + 12), (44, C6 + 12))):
        place(synth, ping(m), fr(S['way'] + f), 0.26, -0.5 + 0.33 * k)
    # WŁASNY HUD: grab, drag, drop (drops on beats 2, 3, 4)
    for k in range(3):
        place(fx, blip(900, 700, 0.05), fr(S['hud'] + 10 + 28 * k), 0.4)
        place(fx, whoosh(0.24, 900, 4200, peak=0.75), fr(S['hud'] + 12 + 28 * k), 0.26, -0.3 + 0.3 * k)
        place(fx, thunk(170 + 20 * k), fr(S['hud'] + 28 + 28 * k), 0.85)
    # 55 MODUŁÓW: four switches go on, then the list scrolls
    for k, f in enumerate((14, 28, 42, 56)):
        place(fx, blip(880 * 1.122 ** (2 * k), 1320 * 1.122 ** (2 * k), 0.09), fr(S['mods'] + f + 2), 0.6, 0.3 if k < 2 else -0.3)
        place(fx, click(), fr(S['mods'] + f + 2), 0.6)
    for k in range(10):
        place(fx, click(), fr(S['mods'] + 66 + 4 * k), 0.3, 0.1)
        place(tops, RM, fr(S['mods'] + 66 + 4 * k), 0.16, 0.1)

    # ── bar 7: dark → light → the build-up ──────────────────────────────────────────
    # beat 1: almost nothing – the cave („CIEMNO?”)
    impact(at(7), 0.9, bright=False)
    body, sb = bass808(F1, BEAT * 0.96, dist=3.0)
    place(bass, filt(body, 'lp', 500), at(7), 0.6)
    place(sub, sb, at(7), 0.6)
    place(fx, reverse(crash(0.36)), fr(812) - 0.36, 0.5)
    # beat 2: FULLBRIGHT – the light goes on
    t = fr(812)
    place(tops, crash(1.2), t, 0.5)
    place(drums, CL, t, 1.0)
    kick_at(t, 1.0)
    place(synth, supersaw([F5 - 12, AB5 - 12, C6 - 12, F5], 0.5, detune=18, decay=0.16, cut=9000), t, 0.5)
    for k, m in enumerate((F5, AB5, C6, F6)):
        place(bells, cowbell(m, 0.3), t + k * S16, 0.55, -0.3 + 0.2 * k)
    # beats 3–4: PORA DNIA – a hit on every change of the sky, faster and faster, into the title
    b = S['time']
    for k, f in enumerate((0, 14, 28, 42, 46, 50, 53)):
        tt = fr(b + f)
        place(drums, snare(1.0 + 0.04 * k, 1.15), tt, 0.62 + 0.05 * k)
        place(drums, CL, tt, 0.5 + 0.06 * k)
        if f < 42:
            kick_at(tt, 0.9)
            place(bells, cowbell((F5, AB5, C6)[k], 0.3), tt, 0.6)
            place(bells, cowbell((F5, AB5, C6)[k], 0.3), tt + S16 * 1, 0.4, 0.3)
    for k in range(8):                                                           # the roll
        place(drums, snare(1.3 + 0.03 * k, 1.2), fr(b + 28) + k * S16 / 2 + fr(14), 0.3 + 0.05 * k)
    place(fx, riser(fr(56), 300, 9500), fr(b), 0.62)
    place(fx, reverse(crash(0.8)), fr(S['title']) - 0.8, 0.6)
    place(fx, whoosh(0.3, 600, 6500, peak=0.85), fr(S['title']) - 0.27, 0.6)

    # ── bar 8: the title ────────────────────────────────────────────────────────────
    t = fr(S['title'])
    place(fx, boom(2.2, 90, 31, 0.62), t, 1.25)
    place(fx, smash(1.0), t, 1.0)
    place(fx, anvil(1.9), t, 0.6, 0.1)
    place(tops, crash(1.9), t, 0.6, -0.2)
    place(tops, crash(1.6), t + 0.004, 0.5, 0.4)
    groove(8, 1.0)
    bassline(8, BASS_1, 1.05, dist=6.0)
    riff(8, RIFF_A1, 1.0, octave=0)
    riff(8, RIFF_A1, 0.45, octave=1, bright=0.8)
    riff(8, RIFF_A1, 0.34, octave=-1, bright=1.3)
    for s, m in RIFF_A1:
        place(synth, lead(m - 12, m - 12, S16 * 1.7) * expdec(S16 * 1.7, 0.16)[: int(S16 * 1.7 * SR)], at(8, s), 0.2)
    for s in (0, 3, 6, 8, 11, 14):
        place(synth, supersaw([F5 - 24, C6 - 24, F5 - 12, AB5 - 12], 0.3, detune=20, decay=0.11, cut=7500), at(8, s), 0.3)
    place(fx, thunk(210), fr(S['title'] + 28), 0.8)                                # „w Hammer Launcher”
    place(fx, thunk(140), fr(S['title'] + 56), 1.0)                                # the sticker
    place(fx, smash(0.3), fr(S['title'] + 56), 0.4)

    # ── bars 9–11: the end card – the groove stays, lighter, so the words can be read ─
    for bar, (rf, bs) in {9: (RIFF_A1, BASS_1), 10: (RIFF_A2, BASS_2), 11: (RIFF_A1, BASS_1)}.items():
        last = bar == 11
        groove(bar, 0.8, rims=False, open_hat=False, ghost=False, kicks=(0, 8) if not last else (0,), claps=not last, hats=not last)
        if last:
            place(drums, CL, at(bar, 4), 0.75)
            for s in range(8):
                place(tops, HC, at(bar, s), (0.42 if s % 2 == 0 else 0.2))
        bassline(bar, bs if not last else bs[:3], 0.74, dist=4.0)
        riff(bar, rf if not last else rf[:5], 0.74)
    impact(fr(S['end']), 0.9)
    place(fx, thunk(160), fr(S['end'] + 5), 0.8)                                   # „6 GRUDNIA”
    place(fx, blip(520, 780, 0.1), fr(S['end'] + 56), 0.5, -0.2)                   # the Discord card
    place(fx, sleigh(), fr(S['end'] + 84), 0.3, 0.3)                               # the gift tag
    place(fx, blip(660, 990, 0.1), fr(S['end'] + 112), 0.5, 0.1)                   # hammerclient.com
    # the last bar empties out; its last beat is already the thin sound of the hook, so the loop has no seam
    place(fx, reverse(crash(0.7)), fr(S['loop']) - 0.7, 0.4)
    place(fx, whoosh(0.3, 600, 5200, peak=0.85), fr(S['loop']) - 0.27, 0.5)
    riff(11, [(12, F5), (14, AB5)], 0.9, buf=lofi)
    place(lofi, HC, at(11, 13), 0.3)
    place(lofi, HC, at(11, 15), 0.3)

    # ── the mix ─────────────────────────────────────────────────────────────────────
    room = reverb_ir(0.9, 0.16, 300, 8000, seed=5)
    hall = reverb_ir(1.6, 0.34, 400, 7000, seed=9)
    drums = reverb(drums, room, 0.1)
    tops = widen(reverb(tops, room, 0.12), 0.45)
    tops = tops + 0.4 * filt(tops, 'hp', 6000)                                     # air on the kit
    bells = widen(reverb(bells, room, 0.22), 0.4)
    bells = np.tanh(bells * 1.5) / np.tanh(1.5)
    synth = widen(reverb(synth, hall, 0.5), 0.3)
    fx = reverb(fx, hall, 0.2)
    lofi = filt(filt(lofi.mean(axis=1, keepdims=True).repeat(2, axis=1), 'hp', 700, order=2), 'lp', 2600, order=2) * 1.7
    sub_f = filt(sub, 'lp', 120)
    d = duck[:, None]
    build.stems = dict(drums=drums * 1.15, tops=tops * 1.3, bass=bass * 2.0 * d, sub=sub_f * 0.75 * d, bells=bells * 0.9 * d, synth=synth * 0.8 * d, fx=fx * 0.8, lofi=lofi)   # for audio5-stems check
    mix = drums * 1.15 + tops * 1.3 + (bass * 2.0 + sub_f * 0.75 + bells * 0.9 + synth * 0.8) * d + fx * 0.8 + lofi
    # the loop: what still rings at the very end comes back, softly, under the first beat
    tail = int(0.02 * SR)
    mix[-tail:] *= np.linspace(1, 0, tail)[:, None]
    return mix


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work', 'audio', 'track5.wav')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    final = master(build())
    write_wav(out, final)
    print('wrote', out, f'{len(final) / SR:.3f} s')
