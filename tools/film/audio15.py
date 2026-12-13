"""The soundtrack of TikTok #15 „GITARA W MINECRAFCIE?!” – pop-punk / garage rock at 171.43 BPM, made in code.

    python3 audio15.py            → work/audio/track15.wav   (16 bars of 1.4 s = 22.4 s, the grid of render/film15.js)

Instruments (nothing sampled): two distorted rhythm guitars, hard left and right – Karplus–Strong strings (root, fifth,
octave) strummed a few milliseconds apart, through a pre-emphasis, an asymmetric waveshaper and a cabinet-like filter;
a lead guitar in octaves; a picked bass (Karplus–Strong with a pick click, a little overdrive); a live-sounding kit
(kick, snare on 2 and 4, open hats, toms, crashes – the building blocks of audio.py with small timing and level
changes per hit); hand claps in the breakdown. Song: E major, E5 | B5 | C#5 | A5.
Sound effects in the same grid: a pick scrape into the first hit, glove thuds on „Boks”, a party popper on „Radość”,
a sparkle on „Taniec”, drops on „Płacz”, a robot blip, a chicken-like squeak made from a filtered saw, a chime on
„Hmm…”, key and wheel clicks, whooshes on the cuts, the riser of the build, the big hit and the wind-back of the loop.
The frame numbers below are the film's (60 fps): they must match render/film15.js.
"""
import os
import sys

import numpy as np
from scipy import signal

import audio as A
from audio import SR, biquad, crash, drive, expdec, fade, filt, hat, kick, master, noise, place, reverb, reverb_ir, sine, saw, snare, sweep_filt, t_axis, tom, whoosh, write_wav

FPS = 60
BEAT_F = 21                      # frames
BEAT = BEAT_F / FPS              # 0.35 s
E8 = BEAT / 2
S16 = BEAT / 4
BAR = 4 * BEAT
BARS = 16
TOTAL = BARS * BAR               # 22.4 s
N = int(round(TOTAL * SR))
rng = np.random.default_rng(15)
A.rng = rng

# the film's moments (frames) – render/film15.js has the same numbers
HOOK_HIT = 21
S = dict(hook=0, guitar=84, boxing=168, cheer=252, dance=336, cry=420, robot=462, chicken=504, think=546, run=588, wheel=672,
         free=840, plus=924, build=1008, end=1092, loop=1314)
WHEEL = dict(key=672, page=714, hover=756, pick=798)
END_LINES = [1113, 1134, 1155, 1176]


def sec(frame):
    return frame / FPS


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


# ───────────────────────────── strings ─────────────────────────────
def ks(freq, dur, decay=0.996, dark=0.35, pick=0.18, seed=0, level=1.0):
    """A plucked string (Karplus–Strong): a burst of noise going round a delay line with a gentle low-pass.
    decay: loop gain per round; dark 0–0.5: how fast the highs die; pick: where the string is picked (comb)."""
    r = np.random.default_rng(seed)
    n = int(dur * SR)
    period = SR / freq
    whole = int(np.floor(period - dark))
    frac = period - dark - whole
    lp = np.array([1 - dark, dark])
    fr = np.array([1 - frac, frac])
    taps = np.convolve(lp, fr) * decay
    a = np.zeros(whole + 3)
    a[0] = 1.0
    a[whole:whole + 3] -= taps
    burst = r.standard_normal(whole + 2)
    burst = signal.lfilter(*biquad('lp', 3800), burst)
    k = max(1, int(whole * pick))
    comb = burst.copy()
    comb[k:] -= burst[:-k]
    x = np.zeros(n)
    m = min(n, len(comb))
    x[:m] = comb[:m]
    y = signal.lfilter([1.0], a, x)
    return y * level / (np.abs(y).max() + 1e-9)


def amp(x, gain=9.0, bright=1.0):
    """The guitar amplifier: tighten the lows, push the mids, clip (a little uneven, like valves), then the cabinet."""
    x = filt(x, 'hp', 140)
    x = x + 0.9 * filt(x, 'bp', 900, 0.8)
    x = x / (np.abs(x).max() + 1e-9)
    y = np.tanh(x * gain) + 0.18 * np.tanh(x * gain * 0.5) ** 2
    y = y - y.mean()
    y = np.tanh(y * 1.6)
    y = filt(y, 'hp', 95)
    y = filt(y, 'lp', 4300 * bright, 0.9, order=2)
    y = y + 0.55 * filt(y, 'bp', 2300, 1.6) - 0.3 * filt(y, 'bp', 420, 1.2)
    return y


def chord_dry(root, dur, mute=False, seed=0, detune=0.0, up=False):
    """A power chord before the amplifier: root, fifth, octave – strummed a few milliseconds apart."""
    notes = [root, root + 7, root + 12]
    if up:
        notes = notes[::-1]
    out = np.zeros(int((dur + 0.03) * SR))
    for i, m in enumerate(notes):
        f = midi(m) * 2 ** (detune / 1200)
        s = ks(f, dur, decay=0.9 if mute else 0.9975, dark=0.48 if mute else 0.3, pick=0.13 + 0.03 * i, seed=seed * 7 + i, level=1.0 - 0.12 * i)
        d = int((0.004 + 0.002 * (seed % 3)) * i * SR)
        out[d:d + len(s)] += s[: len(out) - d]
    if mute:
        out *= np.exp(-np.arange(len(out)) / SR / 0.07)
    return out


def rhythm(events, seed, detune):
    """One rhythm guitar: events = [(time s, root midi, length s, 'open' | 'mute' | 'up', level)]. The strings are summed
    dry and go through the amplifier together (so chords growl against each other like on a real amp)."""
    dry = np.zeros(N + SR)
    for k, (t, root, dur, kind, level) in enumerate(events):
        c = chord_dry(root, dur, mute=kind == 'mute', seed=seed + k, detune=detune + rng.normal(0, 2.5), up=kind == 'up')
        c = fade(c, 0.0005, 0.012) * level
        i = int((t + rng.normal(0, 0.0025)) * SR)
        i = max(0, i)
        dry[i:i + len(c)] += c[: len(dry) - i]
    return amp(dry, gain=11.0)[:N]


def lead_line(events, seed):
    """The lead guitar: single notes doubled an octave up, a little vibrato from two strings a few cents apart."""
    dry = np.zeros(N + SR)
    for k, (t, m, dur, level) in enumerate(events):
        s = ks(midi(m), dur, decay=0.9985, dark=0.22, pick=0.2, seed=seed + k) + 0.7 * ks(midi(m + 12) * 1.003, dur, decay=0.998, dark=0.2, pick=0.24, seed=seed + 99 + k)
        s = fade(s, 0.0005, 0.02) * level
        i = int(t * SR)
        dry[i:i + len(s)] += s[: len(dry) - i]
    y = amp(dry, gain=14.0, bright=1.25)[:N]
    return filt(y, 'hp', 420)


def bass_line(events):
    """The picked bass: a darker string an octave down, a pick click, a little overdrive, the sub kept clean."""
    out = np.zeros(N + SR)
    for k, (t, m, dur, level) in enumerate(events):
        f = midi(m)
        s = ks(f, dur, decay=0.9988, dark=0.42, pick=0.22, seed=500 + k)
        sub = np.sin(2 * np.pi * f * t_axis(dur)) * np.exp(-t_axis(dur) / (dur * 0.9))
        click = filt(rng.standard_normal(int(0.006 * SR)), 'bp', 2400, 1.2) * 0.5
        s = s * 0.9 + 0.55 * sub[: len(s)]
        s[: len(click)] += click
        s = fade(s, 0.0008, 0.015) * level
        i = int(t * SR)
        out[i:i + len(s)] += s[: len(out) - i]
    y = np.tanh(out * 2.2) * 0.6 + out * 0.5
    y = filt(y, 'lp', 2600, order=2)
    return filt(y, 'hp', 38)[:N]


# ───────────────────────────── small sounds ─────────────────────────────
def clap():
    d = 0.22
    x = np.zeros(int(d * SR))
    for off in (0.0, 0.011, 0.021, 0.034):
        b = filt(filt(rng.standard_normal(int(0.03 * SR)), 'bp', 1300, 0.9), 'hp', 700) * expdec(0.03, 0.006)
        i = int(off * SR)
        x[i:i + len(b)] += b
    tail = filt(rng.standard_normal(len(x)), 'bp', 1500, 0.7) * np.exp(-t_axis(d) / 0.06) * 0.5
    return fade(drive((x + tail) * 2.0, 1.6), 0.0003, 0.02)


def thud():
    """A boxing glove on the bag: a short low thump and a soft leathery slap."""
    d = 0.24
    t = t_axis(d)
    body = np.sin(2 * np.pi * np.cumsum(70 + 120 * np.exp(-t / 0.02)) / SR) * np.exp(-t / 0.06)
    slap = filt(filt(rng.standard_normal(len(t)), 'bp', 900, 0.7), 'lp', 3200) * np.exp(-t / 0.022) * 0.9
    return fade(drive((body + slap) * 1.5, 1.8), 0.0004, 0.03)


def popper():
    """A party popper: the pop, a fizz of paper flying out and tiny glittery ticks falling."""
    d = 1.1
    t = t_axis(d)
    pop = np.sin(2 * np.pi * np.cumsum(180 + 900 * np.exp(-t / 0.006)) / SR) * np.exp(-t / 0.03) * 1.2
    crack = filt(rng.standard_normal(len(t)), 'hp', 1800) * np.exp(-t / 0.012)
    fizz = filt(rng.standard_normal(len(t)), 'bp', 5200, 0.6) * np.exp(-t / 0.18) * 0.5 * (t > 0.01)
    ticks = np.zeros(len(t))
    for _ in range(26):
        i = int(rng.uniform(0.08, 0.95) * SR)
        f = rng.uniform(4200, 9000)
        g = np.sin(2 * np.pi * f * t_axis(0.02)) * expdec(0.02, 0.004) * rng.uniform(0.15, 0.4) * (1 - i / len(t))
        ticks[i:i + len(g)] += g[: len(ticks) - i]
    return fade(pop + crack * 0.9 + fizz + ticks, 0.0003, 0.05)


def blip(freqs, each=0.055, shape='square'):
    """A robot's blip: a few stepped tones, square and a little ring-modulated."""
    out = []
    for f in freqs:
        t = t_axis(each)
        x = np.sign(np.sin(2 * np.pi * f * t)) if shape == 'square' else np.sin(2 * np.pi * f * t)
        x = x * (0.7 + 0.3 * np.sin(2 * np.pi * 61 * t))
        out.append(fade(x, 0.001, 0.004))
    return filt(np.concatenate(out), 'lp', 5200) * 0.5


def squeak(f0=520, f1=830, d=0.13):
    """A chicken-like „bok”: a saw swept up through a narrow, nasal band-pass that also moves (no animal recording)."""
    t = t_axis(d)
    f = f0 + (f1 - f0) * np.sin(np.pi * t / d) ** 0.6
    x = saw(f, d)
    x = sweep_filt(x, 'bp', 1100 + 1500 * np.sin(np.pi * t / d), q=3.0)
    x = x + 0.4 * filt(x, 'bp', 2900, 4.0)
    return fade(drive(x * 2.2, 1.4) * np.sin(np.pi * t / d) ** 0.5, 0.002, 0.012)


def drop_plink(f=1400):
    d = 0.16
    t = t_axis(d)
    x = np.sin(2 * np.pi * np.cumsum(f * (1 + 0.5 * np.exp(-t / 0.012))) / SR) * np.exp(-t / 0.035)
    return fade(x, 0.001, 0.02) * 0.8


def chime(notes, each=0.0, dur=0.7):
    out = np.zeros(int((dur + each * len(notes)) * SR))
    for i, m in enumerate(notes):
        t = t_axis(dur)
        f = midi(m)
        x = (np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t / 0.08) + 0.25 * np.sin(2 * np.pi * f * 5.4 * t) * np.exp(-t / 0.04)) * np.exp(-t / 0.22)
        k = int(i * each * SR)
        out[k:k + len(x)] += fade(x, 0.001, 0.05)
    return out * 0.5


def keyclack():
    d = 0.07
    t = t_axis(d)
    x = filt(rng.standard_normal(len(t)), 'bp', 2600, 1.0) * np.exp(-t / 0.008) + np.sin(2 * np.pi * 240 * t) * np.exp(-t / 0.02) * 0.7
    return fade(x, 0.0003, 0.01)


def tick(f=2100):
    d = 0.04
    t = t_axis(d)
    return fade(np.sin(2 * np.pi * f * t) * np.exp(-t / 0.007) + filt(rng.standard_normal(len(t)), 'hp', 5000) * np.exp(-t / 0.003) * 0.4, 0.0003, 0.008)


def scrape(d=0.36):
    """A pick dragged down a wound string: bright noise through a falling comb, through the amplifier."""
    t = t_axis(d)
    nz = rng.standard_normal(len(t))
    x = sweep_filt(nz, 'bp', 5200 * np.exp(-t / 0.22) + 700, q=5.0) + 0.5 * sweep_filt(nz, 'bp', 2600 * np.exp(-t / 0.25) + 420, q=4.0)
    x = x * (0.25 + 0.75 * t / d) ** 1.5
    return fade(amp(x, gain=7.0, bright=1.2), 0.004, 0.01)


def riser(d, f0=400, f1=9000):
    t = t_axis(d)
    x = sweep_filt(rng.standard_normal(len(t)), 'bp', f0 * (f1 / f0) ** (t / d), q=1.6)
    return fade(x * (t / d) ** 2.2, 0.01, 0.01)


def boom(d=1.4):
    t = t_axis(d)
    x = np.sin(2 * np.pi * np.cumsum(38 + 60 * np.exp(-t / 0.05)) / SR) * np.exp(-t / 0.34)
    return fade(drive(x * 1.8, 2.0), 0.001, 0.1)


# ───────────────────────────── the song ─────────────────────────────
E2, A2, B2, CS3 = 40, 45, 47, 49          # the roots of the power chords (E5, A5, B5, C#5)
PROG = [E2, B2, CS3, A2]
ROOT_BASS = {E2: 28, B2: 35, CS3: 37, A2: 33}   # the bass an octave below


def bar_t(bar, eighth=0.0):
    return bar * BAR + eighth * E8


def build():
    drums = np.zeros((N, 2))
    gtr = np.zeros((N, 2))
    low = np.zeros((N, 2))
    fx = np.zeros((N, 2))
    gl, gr, lead, bass = [], [], [], []

    def hit_drum(x, t, gain=1.0, pan=0.0):
        place(drums, x, t + rng.normal(0, 0.0018), gain * rng.uniform(0.93, 1.05), pan)

    def beat_bar(bar, kicks=(0, 3, 4), snares=(2, 6), hats='open', crash_at=(0,), level=1.0):
        for e in range(8):
            t = bar_t(bar, e)
            if e in kicks:
                hit_drum(kick(), t, 0.95 * level)
            if e in snares:
                hit_drum(snare(1.0 + rng.normal(0, 0.01)), t, 0.9 * level)
            if hats == 'open':
                hit_drum(hat(e % 2 == 0, 0.95), t, (0.3 if e % 2 == 0 else 0.2) * level, 0.25)
            elif hats == 'closed':
                hit_drum(hat(False, 1.05), t, (0.3 if e % 2 == 0 else 0.2) * level, 0.25)
            if e in crash_at:
                hit_drum(crash(1.5), t, 0.34 * level, -0.2)

    def chug(bar, root, pattern, level=1.0):
        """pattern: one letter per 8th – O open (rings to the next stroke), m palm mute, u up-stroke, . nothing."""
        for e, ch in enumerate(pattern):
            if ch == '.':
                continue
            t = bar_t(bar, e)
            nxt = next((k for k in range(e + 1, len(pattern)) if pattern[k] != '.'), len(pattern))
            dur = (nxt - e) * E8 * (0.98 if ch != 'm' else 0.8)
            kind = {'O': 'open', 'm': 'mute', 'u': 'up'}[ch]
            lv = level * (1.0 if ch == 'O' else 0.8)
            gl.append((t, root, dur, kind, lv))
            gr.append((t, root, dur, kind, lv))

    def bass_bar(bar, root, pattern='xxxxxxxx', level=1.0):
        for e, ch in enumerate(pattern):
            if ch == 'x':
                bass.append((bar_t(bar, e), ROOT_BASS[root], E8 * 0.95, level))
            elif ch == 'L':
                bass.append((bar_t(bar, e), ROOT_BASS[root], E8 * 3.6, level))

    # bar 0 – the hook: a pick scrape into the hit on beat 1 (frame 21), then the riff starts under the headline
    place(fx, scrape(0.34), 0.0, 0.5, -0.1)
    for k, t in enumerate((0.0, 0.175)):
        hit_drum(hat(False, 1.2), t, 0.3)
    hit_drum(kick(1.2), BEAT, 1.1)
    hit_drum(crash(1.8), BEAT, 0.5, 0.15)
    place(low, boom(1.0), BEAT, 0.5)
    chug(0, E2, '..O.OmOO', 1.0)
    bass_bar(0, E2, '..L.xxxx')
    hit_drum(snare(), bar_t(0, 4), 0.9)
    hit_drum(kick(), bar_t(0, 5), 0.9)
    for k, e in enumerate((6, 6.5, 7, 7.5)):          # the tom fill into the montage
        hit_drum(tom(165 - 22 * k), bar_t(0, e), 0.8, -0.4 + 0.27 * k)
    hit_drum(hat(True), bar_t(0, 2), 0.3, 0.25)
    hit_drum(hat(True), bar_t(0, 4), 0.3, 0.25)

    # bars 1–4 – the montage riff: E5 | B5 | C#5 | A5, down-strokes on the 8ths with open accents
    for i, bar in enumerate(range(1, 5)):
        root = PROG[i]
        chug(bar, root, 'OmOuOmOO' if i % 2 == 0 else 'OmOuOOmO')
        bass_bar(bar, root)
        beat_bar(bar, kicks=(0, 3, 4) if i % 2 == 0 else (0, 3, 4, 7), crash_at=(0,))
    # a little answer of the lead guitar at the end of every second bar
    for bar, notes in ((2, (71, 75)), (4, (73, 76))):
        for k, m in enumerate(notes):
            lead.append((bar_t(bar, 6 + k), m, E8 * 0.95, 0.75))

    # bars 5–6 – two emotes a bar: the band stops and hits on beat 1 and beat 3
    for i, bar in enumerate((5, 6)):
        root = (E2, B2)[i]
        chug(bar, root, 'O..mO..m' if i == 0 else 'O..mO.mm')
        bass_bar(bar, root, 'L..xL..x')
        beat_bar(bar, kicks=(0, 4), snares=(2, 6), hats='closed', crash_at=(0, 4), level=0.95)

    # bar 7 – the run: a stroke and a tom / snare on every 8th, climbing
    roots7 = [CS3, CS3, CS3, CS3, A2, A2, B2, B2]
    for e in range(8):
        t = bar_t(7, e)
        gl.append((t, roots7[e], E8 * 0.7, 'open', 0.95))
        gr.append((t, roots7[e], E8 * 0.7, 'open', 0.95))
        bass.append((t, ROOT_BASS[roots7[e]], E8 * 0.9, 1.0))
        hit_drum(snare(1.0 + 0.03 * e), t, 0.62 + 0.04 * e) if e % 2 else hit_drum(tom(110 + 14 * e), t, 0.85, -0.3 + 0.08 * e)
        hit_drum(kick(), t, 0.8) if e % 2 == 0 else None
    hit_drum(crash(1.2), bar_t(7, 0), 0.3, -0.2)

    # bars 8–9 – the breakdown under the emote wheel: palm mutes, the bass, claps on 2 and 4
    for bar in (8, 9):
        root = E2 if bar == 8 else A2
        for e in range(8):
            t = bar_t(bar, e)
            gl.append((t, root, E8 * 0.8, 'mute', 0.8 if e % 4 else 1.0))
        bass_bar(bar, root, 'x.xxx.xx', 0.9)
        beat_bar(bar, kicks=(0, 3, 4), snares=(), hats='closed', crash_at=(0,) if bar == 8 else (), level=0.85)
        for e in (2, 6):
            place(drums, clap(), bar_t(bar, e), 0.75, 0.0)
            place(drums, clap(), bar_t(bar, e) + 0.009, 0.4, 0.5)
    for k, e in enumerate((6, 7)):                   # the pick-up into the three free emotes
        hit_drum(tom(150 - 30 * k), bar_t(9, e), 0.8, -0.2 + 0.4 * k)
    gr.append((bar_t(9, 4), A2, E8 * 3.9, 'open', 0.95))   # the second guitar comes back when „Gitara” is picked

    # bar 10 – stop time: TAK / NIE / NIE WIEM on beats 1, 2, 3, then the fill on beat 4
    for k, root in enumerate((A2, B2, CS3)):
        t = bar_t(10, 2 * k)
        gl.append((t, root, E8 * 1.5, 'open', 1.0))
        gr.append((t, root, E8 * 1.5, 'open', 1.0))
        bass.append((t, ROOT_BASS[root], E8 * 1.5, 1.0))
        hit_drum(kick(1.1), t, 1.0)
        hit_drum(crash(0.9), t, 0.3, 0.2 - 0.2 * k)
        hit_drum(snare(), t + E8, 0.55)
    for k, e in enumerate((6, 6.5, 7, 7.5)):
        hit_drum(snare(1.0 + 0.04 * k), bar_t(10, e), 0.7 + 0.07 * k)
    gl.append((bar_t(10, 6), B2, E8 * 1.9, 'open', 0.9))
    gr.append((bar_t(10, 6), B2, E8 * 1.9, 'open', 0.9))
    bass.append((bar_t(10, 6), ROOT_BASS[B2], E8 * 1.9, 1.0))

    # bar 11 – „3 emotki za darmo”: the band is back on A5, an accent on beat 3 („reszta – Hammer+”)
    chug(11, A2, 'OmmuOmOu')
    bass_bar(11, A2)
    beat_bar(11, kicks=(0, 3, 4, 7), snares=(2, 6), hats='closed', crash_at=(0, 4), level=0.95)
    for k, m in enumerate((73, 76)):
        lead.append((bar_t(11, 6 + k), m, E8 * 0.95, 0.7))

    # bar 12 – the build: tremolo-picked B5, the snare from 8ths to 16ths, the riser
    for s in range(16):
        t = 12 * BAR + s * S16
        lv = 0.55 + 0.45 * s / 15
        (gl if s % 2 == 0 else gr).append((t, B2, S16 * 0.95, 'open', lv))
        if s % 2 == 0 or s >= 8:
            hit_drum(snare(1.0 + 0.012 * s), t, 0.45 + 0.035 * s)
        if s % 4 == 0:
            hit_drum(kick(), t, 0.9)
            bass.append((t, ROOT_BASS[B2], BEAT * 0.95, 1.0))
    place(fx, riser(BAR * 0.98), 12 * BAR, 0.34)

    # bars 13–15 – the last chorus with the lead guitar: E5 | C#5 | A5 → B5; the B rings out into the loop (back to E)
    LEAD = [[68, 71, 76, 71, 68, 71, 76, 76], [64, 68, 73, 68, 64, 68, 73, 76], [76, 73, 69, 73, 75]]
    for i, bar in enumerate(range(13, 16)):
        root = (E2, CS3, A2)[i]
        last = bar == 15
        if not last:
            chug(bar, root, 'OmOuOmOO')
            bass_bar(bar, root)
            beat_bar(bar, kicks=(0, 3, 4), snares=(2, 6), crash_at=(0,), level=1.0)
        else:
            for e, kind in enumerate(('open', 'mute', 'open', 'up')):
                gl.append((bar_t(bar, e), A2, E8 * 0.95, kind, 1.0))
                gr.append((bar_t(bar, e), A2, E8 * 0.95, kind, 1.0))
            gl.append((bar_t(bar, 4), B2, E8 * 3.9, 'open', 1.0))
            gr.append((bar_t(bar, 4), B2, E8 * 3.9, 'open', 1.0))
            bass_bar(bar, A2, 'xxxx....')
            bass.append((bar_t(bar, 4), ROOT_BASS[B2], E8 * 3.6, 1.0))
            beat_bar(bar, kicks=(0, 3, 4), snares=(2,), crash_at=(0, 4), level=1.0)
        for e, m in enumerate(LEAD[i]):
            lead.append((bar_t(bar, e), m, E8 * (0.95 if not (last and e == 4) else 3.8), 0.9))
    place(low, boom(1.5), 13 * BAR, 0.75)
    hit_drum(crash(2.2), 13 * BAR, 0.5, 0.2)
    hit_drum(kick(1.3), 13 * BAR, 0.6)

    # ── the guitars through their amplifiers
    left = rhythm(gl, seed=11, detune=-6)
    right = rhythm(gr, seed=57, detune=7)
    place(gtr, left, 0, 0.62, -0.82)
    place(gtr, right, 0, 0.62, 0.82)
    ld = lead_line(lead, seed=300)
    place(gtr, ld, 0, 0.36, 0.12)
    place(gtr, np.concatenate([np.zeros(int(0.016 * SR)), ld])[:N], 0, 0.14, -0.4)
    bs = bass_line(bass)
    place(low, bs, 0, 0.8)

    # ── sound effects on the picture
    cuts = [S['guitar'], S['boxing'], S['cheer'], S['dance'], S['cry'], S['chicken'], S['run'], S['wheel'], S['free'], S['build'], S['end'], S['loop']]
    for k, f in enumerate(cuts):
        w = whoosh(0.26, 700, 6200, peak=0.72)
        place(fx, w, sec(f) - 0.19, 0.2, -0.5 if k % 2 else 0.5)
    for b in range(4):                                # „Boks”: a punch lands on every beat
        place(fx, thud(), sec(S['boxing'] + b * BEAT_F), 0.85, -0.25 if b % 2 == 0 else 0.25)
    place(fx, popper(), sec(S['cheer']), 0.6)         # „Radość”: the burst over the head
    for k, m in enumerate((88, 92, 95, 100)):         # „Taniec”: disco sparkle on the off-beats
        place(fx, chime([m], dur=0.4), sec(S['dance']) + (2 * k + 1) * E8, 0.22, -0.5 + 0.33 * k)
    for k in range(3):                                # „Płacz”: tears
        place(fx, drop_plink(1500 - 180 * k), sec(S['cry']) + 0.06 + k * E8, 0.3, 0.3 - 0.3 * k)
    place(fx, blip([440, 880, 660, 1320, 990]), sec(S['robot']) + 0.01, 0.32, 0.2)   # „Robot”
    place(fx, blip([1320, 660], 0.05), sec(S['robot']) + BEAT, 0.26, -0.2)
    for k, t in enumerate((0.0, 0.5 * BEAT, BEAT)):   # „Kurczak”: bok, bok-bok
        place(fx, squeak(500 + 40 * k, 800 + 70 * k), sec(S['chicken']) + 0.02 + t, 0.5, -0.2 + 0.2 * k)
    place(fx, chime([76, 80, 83, 88], each=0.07, dur=0.6), sec(S['think']) + 0.02, 0.3, 0.1)   # „Hmm…”: letters of thought
    for e in range(8):                                # the run: a tick on every cut
        place(fx, tick(1700 + 120 * e), sec(S['run']) + e * E8, 0.22, -0.6 + 0.17 * e)
    place(fx, keyclack(), sec(WHEEL['key']), 0.6)     # the emote key goes down, the wheel opens
    place(fx, whoosh(0.3, 500, 4200, peak=0.6), sec(WHEEL['key']) + 0.01, 0.14)
    place(fx, tick(1500), sec(WHEEL['page']), 0.5)    # the next page
    place(fx, tick(2300), sec(WHEEL['hover']) + 0.16, 0.3)
    place(fx, keyclack(), sec(WHEEL['pick']), 0.55)   # the click on „Gitara”
    place(fx, chime([88, 95], each=0.05, dur=0.5), sec(WHEEL['pick']) + 0.01, 0.2)
    for k, f in enumerate(END_LINES):
        place(fx, tick(1900 + 150 * k), sec(f), 0.3, -0.3 + 0.2 * k)
    # the loop: a reversed crash and the pick scrape wind back into the first frame
    rc = crash(0.9)[::-1]
    place(fx, fade(rc, 0.05, 0.005), TOTAL - 0.9, 0.3, 0.1)
    place(fx, scrape(0.3)[::-1] * 0.8, TOTAL - 0.32, 0.26, 0.1)

    # ── the mix
    room = reverb_ir(0.9, 0.2, lo=350, hi=6500, seed=4)
    drums = reverb(drums, room, wet=0.16)
    drums = drums + 0.35 * filt(drums, 'hp', 6000)
    gtr = reverb(gtr, reverb_ir(0.7, 0.14, lo=500, hi=5000, seed=9), wet=0.1)
    fx = reverb(fx, reverb_ir(1.1, 0.26, lo=600, hi=8000, seed=6), wet=0.2)
    # the kick ducks the bass a little (a tight low end on a phone)
    mix = drums * 1.0 + gtr * 0.92 + low * 0.9 + fx * 0.9
    # a little air on top: small phone speakers lose the pick attack and the hats first
    mix = mix + 0.34 * filt(mix, 'hp', 5200)
    return mix


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work', 'audio', 'track15.wav')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    mix = build()
    # the loop: the tail of the last bar rings into the first bar of the next play
    final = master(mix, target_lufs=-14.0, ceiling_db=-2.6)
    write_wav(out, final)
    print('wrote', out, f'{len(final) / SR:.3f} s')
