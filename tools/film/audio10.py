"""The soundtrack of TikTok #10 („MAPA ŚWIATA POD M”), composed and synthesised here from nothing (no samples, no
voices, no outside sounds): EPIC TRAP in D minor at 138.46 BPM in halftime – taiko and big toms, a sliding 808,
pizzicato strings (Karplus–Strong plucks), a low string pad, short brass stabs on the title hits, trap hats with
rolls, risers into the drop; and the sounds of a map: a page turning when the map opens, a pin knocked in for every
waypoint, a pen scratching along the travel path, key presses for M / B / J. One beat = 26 frames at 60 fps
(0.4333 s), one bar = 1.7333 s, 13 bars = 22.53 s. A different world from #4/#7's drum & bass, #5's phonk, #6's
hardstyle, #8's jersey club and #9's bass house.

    python3 audio10.py [out.wav]        → work/audio/track10.wav (48 kHz stereo), about -14 LUFS, peak <= -1 dBTP

The timeline (frames) is the one of render/film10.js (T = …) – change both. The building blocks (filters, drums,
mastering) come from audio.py, audio5.py, audio6.py, which are only imported, not changed.
"""
import json
import os
import sys

import numpy as np
from scipy import signal

import audio as A
from audio import SR, boom, click, crash, drive, expdec, fade, filt, hat, master, noise, note, place, reverb, reverb_ir, reverse, riser, saw, smash, snare, sweep_filt, t_axis, tom, whoosh, write_wav
from audio5 import bass808, blip, clap, rim, thunk, widen
from audio6 import glock

F = os.path.dirname(os.path.abspath(__file__))
FPS = 60
BEAT = 26 / FPS
BAR = 4 * BEAT
S16 = BEAT / 4
BARS = 13
TOTAL = BARS * BAR
N = int(round(TOTAL * SR))
rng = np.random.default_rng(1010)
T = json.load(open(os.path.join(F, 'render', 'timeline10.json')))   # the film's moments (frames), shared with film10.js


def fr(f):
    return f / FPS


def at(bar, step=0.0):
    return bar * BAR + step * S16


# D minor: i – VI – III – VII (Dm – B♭ – F – C), the epic loop
D1, F1, G1, A1, BB1, C2, D2 = 26, 29, 31, 33, 34, 36, 38
CH = {'Dm': ([62, 65, 69], D1 + 12), 'Bb': ([62, 65, 70], BB1), 'F': ([60, 65, 69], F1 + 12), 'C': ([60, 64, 67], C2), 'A': ([61, 64, 69], A1 + 12), 'Gm': ([62, 67, 70], G1 + 12)}
PROG = ['Dm', 'Dm', 'Bb', 'F', 'C', 'Dm', 'Bb', 'F', 'A', 'Dm', 'Dm', 'Bb', 'Dm']

# ───────────────────────────── instruments ─────────────────────────────


def taiko(f0=58, dur=1.3, skin=1.0):
    """A big taiko: a low body whose pitch falls, the slap of the skin and a long boom of the barrel."""
    t = t_axis(dur)
    f = f0 * (1 + 0.75 * np.exp(-t / 0.018) + 0.12 * np.exp(-t / 0.12))
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * (0.75 * np.exp(-t / 0.28) + 0.25 * np.exp(-t / 0.7))
    over = np.sin(2 * np.pi * np.cumsum(f * 1.58) / SR) * np.exp(-t / 0.09) * 0.35
    sk = filt(filt(noise(dur), 'bp', 420, 0.9), 'lp', 2400) * np.exp(-t / 0.035) * 0.9 * skin
    slap = filt(noise(0.012), 'hp', 1800) * expdec(0.012, 0.003) * 0.7 * skin
    x = body + over + sk
    x[: len(slap)] += slap
    x = drive(x * 1.6, 1.7)
    return fade(x + 0.25 * filt(drive(filt(x, 'bp', 160, 0.8) * 3, 2.0), 'hp', 120), 0.0004, 0.1)


def bigtom(f0=95):
    t = t_axis(0.55)
    x = np.sin(2 * np.pi * np.cumsum(f0 * (1 + 0.8 * np.exp(-t / 0.025))) / SR) * np.exp(-t / 0.2)
    x += filt(noise(0.55), 'bp', 900, 1.0) * np.exp(-t / 0.02) * 0.4
    return fade(drive(x * 1.5, 1.8), 0.0004, 0.05)


def pizz(midi, dur=0.36, bright=1.0):
    """A pizzicato string: a Karplus–Strong pluck (noise in a tuned feedback loop), damped quickly, through a small
    wooden body."""
    f = note(midi)
    Li = max(2, int(round(SR / f - 0.5)))   # the loop's two-tap average adds half a sample of delay
    n = int(dur * SR)
    exc = np.zeros(n)
    burst = filt(rng.standard_normal(Li + 1), 'lp', 2200 * bright + f * 2)
    exc[: len(burst)] = burst
    g = 0.996 if midi < 60 else 0.993
    a = np.zeros(Li + 2)
    a[0] = 1
    a[Li] = -g * 0.5
    a[Li + 1] = -g * 0.5
    y = signal.lfilter([1.0], a, exc)
    body = filt(y, 'bp', 280, 1.2) * 0.8 + filt(y, 'bp', 1100, 1.4) * 0.35 + y * 0.6
    env = np.exp(-np.arange(n) / SR / 0.16)
    return fade(body * env / (np.abs(body).max() + 1e-9), 0.0005, 0.03)


def pad(tones, dur, cut=1300):
    """The low string pad: a section of detuned saws, slow bow, dark."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for k, m in enumerate(tones):
        for j, c in enumerate((-9, -3, 4, 10)):
            v = saw(note(m) * 2 ** (c / 1200) * (1 + 0.002 * np.sin(2 * np.pi * (4.7 + j) * t)), dur, phase=rng.random())
            pan = (j / 3 - 0.5) * 1.2
            out[:, 0] += v * (0.5 - pan * 0.35)
            out[:, 1] += v * (0.5 + pan * 0.35)
    out = filt(filt(out, 'lp', cut), 'hp', 120) / (len(tones) * 3)
    env = np.minimum(1, t / 0.18) * np.clip((dur - t) / 0.12, 0, 1)
    return out * env[:, None]


def brass(tones, dur=0.42, power=1.0):
    """A short brass stab: stacked saws, a quick filter swell („bwah”), a little growl; with the low octave."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for k, m in enumerate(tones):
        f = note(m) * (1 - 0.012 * np.exp(-t / 0.03))
        v = (saw(f, dur) + saw(f * 1.004, dur, 0.33) + saw(f * 0.996, dur, 0.66)) / 3
        pan = (k / max(1, len(tones) - 1) - 0.5) * 0.8
        out[:, 0] += v * (0.5 - pan * 0.4)
        out[:, 1] += v * (0.5 + pan * 0.4)
    cut = 500 + 3800 * power * (1 - np.exp(-t / 0.025)) * (0.55 + 0.45 * np.exp(-t / 0.12))
    out = np.stack([sweep_filt(out[:, c], 'lp', cut, q=1.4) for c in (0, 1)], axis=1)
    out = drive(out * 2.2 / len(tones), 1.8)
    env = np.minimum(1, t / 0.012) * (0.6 + 0.4 * np.exp(-t / 0.1)) * np.clip((dur - t) / 0.1, 0, 1)
    return out * env[:, None]


def page(dur=0.55):
    """A page of a paper map turning: a soft air swoosh and the crinkle of paper."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    sw = sweep_filt(noise(dur), 'bp', 600 * (3500 / 600) ** (t / dur), q=0.7) * np.sin(np.pi * np.minimum(1, t / dur)) ** 1.5 * 1.6
    cr = np.zeros(n)
    for _ in range(70):
        i = int(rng.uniform(0.05, 0.9) * n)
        g = filt(noise(0.004), 'bp', rng.uniform(2500, 7000), 1.5) * rng.uniform(0.2, 0.9)
        cr[i:i + len(g)] += g[: n - i]
    cr *= np.sin(np.pi * np.minimum(1, t / dur)) ** 0.7
    flap = filt(noise(0.06), 'lp', 900) * expdec(0.06, 0.015) * 1.2
    x = sw + cr * 0.9
    j = int(dur * 0.78 * SR)
    x[j:j + len(flap)] += flap[: n - j]
    return fade(x, 0.01, 0.05)


def pin():
    """A pin knocked into the map: a dry woody tick, a low knock under it and a little bell (the new point)."""
    x = np.zeros(int(0.9 * SR))
    r = rim(1.25)
    x[: len(r)] += r * 0.9
    th = thunk(120)
    x[: len(th)] += th * 0.8
    g = glock(86, 0.8, 0.55)
    i = int(0.012 * SR)
    x[i:i + len(g)] += g[: len(x) - i]
    return x


def key():
    """A key of a keyboard pressed hard: the click and the „thock” of the key cap."""
    x = np.zeros(int(0.12 * SR))
    c = click()
    x[: len(c)] += c * 0.8
    th = thunk(310)
    x[: len(th)] += th[: len(x)] * 0.6
    return x


def scribble(dur):
    """A pen running over paper: filtered noise in short strokes."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = filt(filt(noise(dur), 'bp', 3200, 1.2), 'hp', 1500)
    strokes = 0.35 + 0.65 * np.abs(np.sin(2 * np.pi * 7.5 * t)) ** 3
    return fade(x * strokes * 0.7, 0.01, 0.03)


def shimmer(dur=0.5, base=86):
    out = np.zeros(int(dur * SR) + int(0.8 * SR))
    for k, m in enumerate((base, base + 3, base + 7, base + 12, base + 15)):
        g = glock(m, 0.7, 0.8 - 0.1 * k)
        i = int(k * dur / 5 * SR)
        out[i:i + len(g)] += g
    out[: int(dur * SR)] += filt(noise(dur), 'hp', 7000) * np.linspace(0, 1, int(dur * SR)) * 0.15
    return out


def horn(midi, dur, glide_from=None):
    """The horn lead of the montage: three detuned saws, a slow swell, a late vibrato, dark and round."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = np.full(n, note(midi))
    if glide_from is not None:
        f = note(midi) * 2 ** ((glide_from - midi) / 12 * np.exp(-t / 0.05))
    f = f * (1 + 0.007 * np.sin(2 * np.pi * 5.3 * t) * np.clip((t - 0.15) / 0.25, 0, 1))
    v = (saw(f, dur) + saw(f * 1.005, dur, 0.4) + saw(f * 0.995, dur, 0.7)) / 3
    cut = 700 + 1900 * (1 - np.exp(-t / 0.09)) * (0.75 + 0.25 * np.sin(2 * np.pi * 0.8 * t))
    v = sweep_filt(v, 'lp', cut, q=1.1)
    env = np.minimum(1, t / 0.045) * (0.8 + 0.2 * np.exp(-t / 0.2)) * np.clip((dur - t) / 0.08, 0, 1)
    return drive(v * env * 1.4, 1.3)


def pingpong(x, delay, fb=0.4, mix=0.3, taps=5):
    """A stereo echo that bounces left – right (the width of the strings and the horn)."""
    out = x.copy()
    d = int(delay * SR)
    for k in range(1, taps + 1):
        g = mix * fb ** (k - 1)
        src = x[:-k * d].mean(axis=1) if k * d < len(x) else None
        if src is None:
            break
        out[k * d:, k % 2] += g * src
    return out


# ───────────────────────────── the arrangement ─────────────────────────────
# halftime trap: kick on 1 (+ pickups), snare + clap on beat 3 (step 8)
KICKS = [0, 7, 10]
PIZZ = [0, 2, 3, 4, 6, 8, 10, 11, 12, 14]          # the ostinato rhythm (16ths)


# the horn melody of the montage and the title: (bar, 16th step, length in 16ths, MIDI note)
MELODY = [
    (2, 0, 6, 74), (2, 6, 2, 77), (2, 8, 4, 74), (2, 12, 4, 72),
    (3, 0, 8, 69), (3, 8, 4, 72), (3, 12, 2, 69), (3, 14, 2, 67),
    (4, 0, 6, 67), (4, 6, 2, 76), (4, 8, 8, 74),
    (5, 0, 6, 69), (5, 6, 2, 74), (5, 8, 4, 77), (5, 12, 4, 76),
    (6, 0, 6, 77), (6, 6, 2, 74), (6, 8, 8, 70),
    (7, 0, 6, 69), (7, 6, 2, 72), (7, 8, 4, 77), (7, 12, 2, 76), (7, 14, 2, 74),
    (8, 0, 6, 73), (8, 6, 2, 76), (8, 8, 4, 81),
    (10, 0, 8, 74), (10, 8, 8, 81),
    (11, 0, 6, 77), (11, 6, 2, 74), (11, 8, 4, 76), (11, 12, 4, 73),
]


def build():
    drums = np.zeros((N, 2))
    tops = np.zeros((N, 2))
    bass = np.zeros((N, 2))
    sub = np.zeros((N, 2))
    strings = np.zeros((N, 2))
    brs = np.zeros((N, 2))
    fx = np.zeros((N, 2))
    lead = np.zeros((N, 2))
    duck = np.ones(N)
    K = A.kick(1.1)
    CL = clap(0.14)
    HC = hat(False)

    def kick_at(t, gain=1.0):
        place(drums, K, t, 0.75 * gain)
        i = int(t * SR)
        if 0 <= i < N:
            seg = duck[i:i + int(0.28 * SR)]
            seg *= 1 - 0.5 * gain * np.exp(-np.arange(len(seg)) / (0.1 * SR))

    def snare_at(t, gain=1.0):
        place(drums, snare(0.95, 0.9), t, 0.42 * gain)
        place(drums, CL, t + 0.004, 0.5 * gain)

    def hats(bar, level=1.0, roll=True, until=16):
        for s in range(0, until, 2):
            place(tops, HC, at(bar, s), (0.16 if s % 4 == 0 else 0.11) * level, 0.25)
        if roll and until >= 16:
            # the trap roll at the end of the bar: 16th triplets, then 32nds
            for k in range(6):
                place(tops, HC, at(bar, 12) + k * S16 * 2 / 3, (0.07 + 0.015 * k) * level, -0.25)
            for k in range(4):
                place(tops, HC, at(bar, 14) + k * S16 / 2, (0.09 + 0.02 * k) * level, 0.3)

    def beat(bar, level=1.0, until=16, slide=True):
        chord = PROG[bar]
        root = CH[chord][1]
        for s in KICKS:
            if s < until:
                kick_at(at(bar, s), level)
        if 8 < until:
            snare_at(at(bar, 8), level)
        # the 808: long on 1, a slide up into the pickup, back down
        pts = [(0, 7, root, None), (7, 3, root, None), (10, 6 if until >= 16 else max(1, until - 10), root + 12 if slide else root, root if slide else None)]
        for s, ln, m, g in pts:
            if s < until:
                body, sb = bass808(m, ln * S16 * 0.95, glide_from=g, dist=4.0)
                place(bass, body, at(bar, s), 0.42 * level)
                place(sub, sb, at(bar, s), 0.75 * level)
        hats(bar, level, until=until)

    def ostinato(bar, level=1.0, until=16, octave=0):
        tones = CH[PROG[bar]][0]
        seq = [tones[0], tones[2], tones[1], tones[2], tones[0] + 12, tones[2], tones[1], tones[2], tones[0], tones[2]]
        for k, s in enumerate(PIZZ):
            if s < until:
                place(strings, pizz(seq[k % len(seq)] + octave, 0.3), at(bar, s), 0.32 * level, -0.35 if k % 2 else 0.35)

    def padbar(bar, level=1.0, dur=None):
        tones = [m - 12 for m in CH[PROG[bar]][0]]
        place(strings, pad(tones, dur or BAR + 0.05), at(bar), 0.36 * level)

    def stab(t, chord='Dm', power=1.0, dur=0.45):
        tones = CH[chord][0]
        place(brs, brass([tones[0] - 24, tones[0] - 12, tones[1] - 12, tones[2] - 12, tones[0]], dur, power), t, 0.55 * power)

    def impact(t, power=1.0):
        place(fx, boom(1.8, 80, 32, 0.5), t, 0.8 * power)
        place(fx, smash(0.6), t, 0.35 * power)
        place(drums, taiko(52, 1.6), t, 0.9 * power)
        place(tops, crash(1.6), t, 0.38 * power, 0.1)
        kick_at(t, 1.0)

    def cut_whoosh(f0, gain=0.4, pan=0.0):
        d = 0.32
        place(fx, whoosh(d, 400, 6000, peak=0.85), fr(f0) - d * 0.85, gain, pan)

    # ── bar 0: the cover hit, the dive into the map, lost in the forest, M ─────────────────
    t0 = 0.0
    place(drums, taiko(54, 1.6), t0, 0.8)                        # frame 0: the headline punches
    place(strings, glock(86, 0.9, 0.5), t0 + 0.01, 0.2, -0.4)
    place(strings, glock(81, 0.9, 0.5), t0 + 0.02, 0.18, 0.4)
    place(brs, brass([38, 50, 53, 57, 62], 0.5, 0.9), t0, 0.5)
    place(fx, boom(1.2, 80, 40, 0.35), t0, 0.38)
    place(fx, whoosh(0.34, 300, 5200, peak=0.6), fr(T['dive']), 0.55)   # into the map
    place(fx, page(0.4), fr(T['dive']) + 0.05, 0.35, 0.2)
    padbar(0, 0.7, dur=fr(T['mkey']) + 0.05)
    for f0, f1 in ((T['lost'], 70), (T['lost'] + 26, 66)):        # the forest: two taiko strokes, a heartbeat of pizz
        place(drums, taiko(f1, 1.2, 0.8), fr(f0), 0.75)
    for s in (8, 9, 14, 15):
        place(strings, pizz(50 if s % 2 == 0 else 53, 0.28), at(0, s), 0.3)
    place(fx, riser(fr(T['mkey']), 300, 4000), 0.0, 0.16)
    place(fx, reverse(crash(0.5)), fr(T['mkey']) - 0.5, 0.35)
    # M: the key slams, the map opens like a page
    t = fr(T['mkey'])
    place(fx, key(), t, 1.0)
    place(drums, taiko(56, 1.4), t, 0.9)
    place(drums, bigtom(80), t + S16, 0.5)
    place(drums, bigtom(70), t + 2 * S16, 0.6)
    stab(t, 'Dm', 0.8, 0.3)
    place(fx, page(0.55), t + 0.03, 0.55, -0.1)
    place(fx, riser(BEAT, 500, 9000), t, 0.4)
    place(fx, reverse(crash(0.4)), fr(T['drop']) - 0.4, 0.45)

    # ── bar 1: THE DROP – the map zooms out over everything you have seen ─────────────────
    impact(fr(T['drop']), 1.1)
    stab(fr(T['drop']), 'Dm', 1.1, 0.6)
    stab(fr(T['drop2']), 'Dm', 0.9, 0.3)
    place(fx, thunk(150), fr(T['drop2']) + 0.01, 0.5)
    beat(1)
    ostinato(1)
    padbar(1, 0.8)
    place(fx, scribble(fr(T['path1'] - T['path0'])), fr(T['path0']), 0.32, 0.2)   # the travel path draws itself

    # ── bars 2–8: the montage ─────────────────────────────────────────────────────────────
    for bar in range(2, 9):
        last = bar == 8
        beat(bar, 1.0, until=12 if last else 16)
        ostinato(bar, 1.1 if bar < 6 else 1.2, until=12 if last else 16, octave=12 if bar in (6, 7) else 0)
        padbar(bar, 0.95)
        place(drums, taiko(60, 1.0, 0.9), at(bar), 0.55)           # every cut lands on a taiko
        if not last:
            place(drums, bigtom(88), at(bar, 14), 0.32)
            place(drums, bigtom(74), at(bar, 15), 0.38)
    for bar, s0, ln, m in MELODY:
        place(lead, horn(m, ln * S16 * 0.98), at(bar, s0), 0.3 if bar < 10 else 0.36)
    for name in ('drag', 'ppm', 'list', 'chat', 'mini', 'chunks', 'death'):
        cut_whoosh(T[name], 0.42, 0.2 if T[name] % 208 else -0.2)
        place(tops, crash(0.9), fr(T[name]), 0.16, -0.2)
    for f0 in T['words']:                                          # every word that slams in
        place(fx, thunk(150 + (f0 % 3) * 25), fr(f0) + 0.01, 0.42)
    for f0 in T['pins']:                                           # every new waypoint
        place(fx, pin(), fr(f0), 0.7)
    for f0 in T['clicks']:                                         # the real mouse clicks
        place(fx, click(), fr(f0), 0.8)
    for f0 in T['keys']:                                           # B, J … pressed
        place(fx, key(), fr(f0), 0.8)
    for f0 in T['typing']:                                         # typing the name
        place(fx, click(), fr(f0), 0.25, 0.3)
    for f0 in T['blips']:
        place(fx, blip(700, 1050, 0.08), fr(f0), 0.32, 0.2)
    if 'chunkon' in T:
        place(fx, shimmer(0.45, 86), fr(T['chunkon']), 0.4, 0.1)
    if 'deathhit' in T:
        place(fx, boom(0.9, 70, 38, 0.25), fr(T['deathhit']), 0.6)
        place(fx, reverse(crash(0.35)), fr(T['deathhit']) - 0.35, 0.3)
    # bar 8, beat 4: the groove stops, a taiko run and a riser into the recap
    for k in range(6):
        place(drums, taiko(64 + 4 * k, 0.6, 0.9), at(8, 12) + k * S16 * 2 / 3, 0.35 + 0.08 * k)
    place(fx, riser(BEAT, 500, 9000), at(8, 12), 0.45)

    # ── bar 9: the recap – four words, four pins ──────────────────────────────────────────
    for k, f0 in enumerate(T['recap']):
        place(drums, taiko(60 - 3 * k, 1.0), fr(f0), 0.7)
        place(fx, pin(), fr(f0), 0.55, (-0.3, -0.1, 0.1, 0.3)[k])
        stab(fr(f0), ('Dm', 'Bb', 'F', 'C')[k], 0.6, 0.22)
    ostinato(9, 1.0, octave=12)
    beat(9, 0.9, until=12)
    padbar(9, 0.8)
    for k in range(8):                                             # build into the title
        place(drums, snare(1.2 + 0.04 * k, 1.1), at(9, 12) + k * S16 / 2, 0.18 + 0.035 * k)
    place(fx, riser(BEAT, 400, 10000), at(9, 12), 0.6)
    place(fx, reverse(crash(0.6)), fr(T['title']) - 0.6, 0.55)

    # ── bars 10–12: the title hit and the end card ────────────────────────────────────────
    t = fr(T['title'])
    impact(t, 1.3)
    stab(t, 'Dm', 1.25, 0.9)
    place(tops, crash(1.8), t + 0.003, 0.4, -0.3)
    place(fx, thunk(140), fr(T['title2']) + 0.01, 0.6)
    stab(fr(T['title2']), 'Dm', 0.9, 0.35)
    for bar in (10, 11, 12):
        last = bar == 12
        beat(bar, 0.9, until=12 if last else 16)
        ostinato(bar, 0.85, until=12 if last else 16, octave=12 if bar == 11 else 0)
        padbar(bar, 0.75)
    for f0 in T['endlines']:
        place(fx, blip(620, 930, 0.1), fr(f0), 0.4)
        place(strings, pizz(74, 0.4), fr(f0), 0.3)
    # the loop: back into the cover (frame 0 starts with the taiko and the brass)
    t = fr(T['loop'])
    place(fx, page(0.5), t, 0.45)
    place(fx, whoosh(0.45, 300, 5500, peak=0.92), TOTAL - 0.45, 0.6)
    place(fx, reverse(crash(0.45)), TOTAL - 0.45, 0.35)

    # ── the mix ───────────────────────────────────────────────────────────────────────────
    room = reverb_ir(0.9, 0.16, 250, 8000, seed=10)
    hall = reverb_ir(2.2, 0.55, 200, 6500, seed=12)
    drums = reverb(drums, hall, 0.13)
    tops = widen(reverb(tops, room, 0.12), 0.45)
    strings = widen(pingpong(reverb(strings, hall, 0.3), 3 * S16 / 2, 0.35, 0.22), 0.6)
    brs = widen(reverb(brs, hall, 0.32), 0.45)
    lead = widen(pingpong(reverb(lead, hall, 0.4), 3 * S16, 0.4, 0.3), 0.5)
    fx = widen(reverb(fx, hall, 0.14), 0.25)
    d = duck[:, None]
    sub_m = sub.mean(axis=1, keepdims=True) * np.ones((1, 2))
    build.stems = dict(drums=drums * 1.05, tops=tops * 1.2, bass=(bass * 1.1 + sub_m * 0.6) * d, strings=strings * 1.1 * d, brass=brs * 1.0, lead=lead * 0.9 * d, fx=fx * 0.85)
    mix = sum(build.stems.values())
    tail = int(0.02 * SR)
    mix[-tail:] *= np.linspace(1, 0, tail)[:, None]
    return mix


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(F, 'work', 'audio', 'track10.wav')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    final = master(build(), ceiling_db=-2.6)   # AAC adds about 0.9 dB of overshoot: the encoded film stays below -1 dBTP
    write_wav(out, final)
    print('wrote', out, f'{len(final) / SR:.3f} s')
