"""The soundtrack of TikTok #11 („SMUGA ZA TOBĄ” – the Hammer+ trails), composed and synthesised here from nothing (no
samples, no voices, no outside sounds): future bass / hyperpop at 156.52 BPM in D major – sidechained supersaw chords
that pump on every kick, sparkly 16th arps, pitched-up vocal-like chops (a saw voice through vowel formants, no words),
glitch fills cut from the music itself, a big wobbly drop, and a sparkle shimmer on every trail change. One beat = 23
frames at 60 fps (0.3833 s), one bar = 92 frames (1.5333 s), 14 bars = 1288 frames = 21.47 s. A different world from
#4/#7 (drum & bass), #5 (phonk), #6 (hardstyle), #8 (jersey club), #9 (bass house) and the other three films of the
night (#10 epic trap, #12 breakbeat, #13 UK garage).

    python3 audio11.py [out.wav]        → work/audio/track11.wav (48 kHz stereo), about -14 LUFS, peak <= -1 dBTP after AAC

The timeline (frames) is the one of render/film11.js – change both. Building blocks (filters, drums, effects, the
mastering chain) come from audio.py, audio5.py and audio6.py, which are only imported, not changed.
"""
import os
import sys

import numpy as np

import audio as A
from audio import SR, boom, click, crash, drive, expdec, fade, filt, hat, master, noise, note, place, reverb, reverb_ir, reverse, riser, saw, smash, snare, sweep_filt, t_axis, whoosh, write_wav
from audio5 import blip, clap, widen
from audio6 import glock

FPS = 60
BEAT_F = 23
BAR_F = 4 * BEAT_F
BEAT = BEAT_F / FPS
BAR = 4 * BEAT
S16 = BEAT / 4
BARS = 14
TOTAL = BARS * BAR_F / FPS
N = int(round(TOTAL * SR))
rng = A.rng


def fr(f):
    """Film frame → seconds."""
    return f / FPS


def at(bar, step=0.0):
    return bar * BAR + step * S16


# ── the film's timeline (frames) – the same numbers as render/film11.js ─────────────────────────────────────────
HOOK_HIT = 23                                   # the headline flies apart, the trails start switching
SWITCH = [23, 35, 46, 58, 69]                   # Iskierki, Ogień, Serduszka, Śnieżynki, Tęcza (8ths)
TRAIL_BARS = [1, 2, 3, 4, 5]                    # one trail per bar
GLOW, GLINT, PICK, BUILD, DROP, END = 6, 7, 8, 9, 10, 12
GLINT_HITS = [GLINT * BAR_F, GLINT * BAR_F + 2 * BEAT_F, GLINT * BAR_F + 3 * BEAT_F]   # the sword's colours
CLICKS = [PICK * BAR_F, PICK * BAR_F + BEAT_F, PICK * BAR_F + 2 * BEAT_F, PICK * BAR_F + 3 * BEAT_F, BUILD * BAR_F]  # the launcher's real clicks
LOOP = BARS * BAR_F - 30                        # the last half second winds back into the cover

# ── D major: G – A – F#m – Bm ─────────────────────────────────────────────────────────────────────────────────
CH = {
    'G': ([55, 59, 62, 66, 71], 31),
    'A': ([57, 61, 64, 69, 73], 33),
    'F#m': ([54, 57, 61, 64, 69], 30),
    'Bm': ([59, 62, 66, 69, 74], 35),
}
PROG = ['G', 'A', 'F#m', 'Bm', 'G', 'A', 'F#m', 'Bm', 'G', 'A', 'G', 'A', 'F#m', 'Bm']
# the chops' line: (16th step, MIDI, vowel) – a call in the first half, an answer in the second
CHOP = {
    'G': [(0, 83, 'a'), (3, 81, 'o'), (6, 78, 'a'), (8, 79, 'e'), (10, 81, 'a'), (14, 83, 'i')],
    'A': [(0, 85, 'a'), (3, 83, 'o'), (6, 81, 'a'), (8, 80, 'e'), (10, 81, 'a'), (14, 76, 'o')],
    'F#m': [(0, 81, 'a'), (3, 80, 'o'), (6, 78, 'a'), (8, 76, 'e'), (10, 78, 'a'), (14, 81, 'i')],
    'Bm': [(0, 83, 'a'), (3, 85, 'o'), (6, 86, 'a'), (8, 85, 'e'), (10, 83, 'a'), (12, 81, 'o'), (14, 78, 'a')],
}
STABS = [(0, 2.6), (3, 2.6), (6, 3.6), (10, 1.6), (12, 3.4)]     # the chord rhythm of the groove (16ths, lengths)
FORMANTS = {'a': (800, 1150, 2900), 'o': (450, 800, 2830), 'e': (400, 2000, 2550), 'i': (310, 2300, 3000)}

# ───────────────────────────── instruments ─────────────────────────────


def fbkick(punch=1.0):
    """A tight future-bass kick: a fast pitch drop into a round sub, a click on top."""
    d = 0.34
    t = t_axis(d)
    f = 48 + 170 * np.exp(-t / 0.026) + 700 * np.exp(-t / 0.0025)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * (np.exp(-t / 0.13) * 0.92 + 0.08)
    c = filt(noise(0.007), 'hp', 3200) * expdec(0.007, 0.0016) * 0.9
    body[: len(c)] += c * punch
    x = drive(body * 1.9, 2.6)
    x = x + 0.3 * filt(drive(filt(x, 'bp', 190, 0.9) * 3, 2.0), 'hp', 120)
    return fade(x * np.minimum(1, (d - t) / 0.05), 0.0003, 0.01)


def fbsnare():
    """The snare of the drop: a bright snare and a clap together."""
    s = snare(1.18, 1.25)
    c = clap(0.13)
    out = np.zeros(max(len(s), len(c)))
    out[: len(s)] += s * 0.75
    out[: len(c)] += c * 0.85
    return out


def supersaw(tones, dur, detune=24, cut=5200, hp=180, scoop=0.0):
    """The future-bass chord: seven detuned saws per note, spread wide; `scoop` bends up into the chord (semitones)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    bend = 2 ** (-scoop * np.exp(-t / 0.045) / 12) if scoop else 1.0
    out = np.zeros((n, 2))
    for m in tones:
        for k, c in enumerate((-detune, -detune * 0.62, -detune * 0.25, 0, detune * 0.28, detune * 0.6, detune)):
            v = saw(note(m) * 2 ** (c / 1200) * bend, dur, phase=rng.random())
            pan = (k / 6 - 0.5) * 1.9
            out[:, 0] += v * (0.5 - pan * 0.38)
            out[:, 1] += v * (0.5 + pan * 0.38)
    out /= len(tones) * 3.4
    out = filt(filt(out, 'lp', cut), 'hp', hp)
    return out


def gate(n, hits, attack=0.004, tau=0.22, floor=0.0, release=0.03):
    """An amplitude envelope from hits [(start s, length s, level)]: quick attack, a decay to `floor`, a short release."""
    env = np.zeros(n)
    t = np.arange(n) / SR
    for s, ln, lv in hits:
        m = (t >= s) & (t < s + ln + release)
        u = t[m] - s
        e = np.minimum(1, u / attack) * (floor + (1 - floor) * np.exp(-u / tau))
        e *= np.clip((s + ln + release - t[m]) / release, 0, 1)
        env[m] = np.maximum(env[m], e * lv)
    return env


def chop(midi, dur, vowel='a', gain=1.0, shift=1.25):
    """A pitched-up vocal-like chop: a bright saw voice (scoops into the note, a little vibrato) through three vowel
    formants moved up (`shift`) – it sounds sung, but there is no voice and no word in it."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = note(midi) * 2 ** (-1.0 * np.exp(-t / 0.022) / 12) * (1 + 0.007 * np.sin(2 * np.pi * 6.2 * t) * np.minimum(1, t / 0.12))
    src = saw(f, dur) * 0.8 + saw(f * 1.003, dur, 0.4) * 0.4
    y = np.zeros(n)
    for fc, g, q in zip([v * shift for v in FORMANTS[vowel]], (1.4, 1.0, 0.55), (5.0, 7.0, 8.0)):
        y += filt(src, 'bp', fc, q) * g
    y += filt(noise(dur), 'bp', FORMANTS[vowel][1] * shift * 1.4, 2.0) * 0.06   # breath
    env = np.minimum(1, t / 0.006) * (0.8 + 0.2 * np.exp(-t / 0.05)) * np.clip((dur - t) / 0.025, 0, 1)
    return fade(drive(y * env * 2.2, 1.4) * gain, 0.002, 0.01)


def pluck(midi, dur=0.16):
    """The arp's bell-pluck: a saw and a sine an octave up, a bright filter that closes fast."""
    t = t_axis(dur)
    f = note(midi)
    x = saw(f, dur) * 0.5 + np.sin(2 * np.pi * 2 * f * t) * 0.5 + 0.25 * np.sin(2 * np.pi * 3.01 * f * t) * np.exp(-t / 0.04)
    x = sweep_filt(x, 'lp', 1200 + 9000 * np.exp(-t / 0.035), q=1.1)
    return fade(x * np.exp(-t / 0.07), 0.0008, 0.015)


def sub808(midi, dur, glide_from=None):
    """The 808 sub: a sine with a little drive, sliding from the last note."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = np.full(n, note(midi))
    if glide_from is not None:
        g = np.minimum(1, t / 0.07)
        f = note(glide_from) * (note(midi) / note(glide_from)) ** g
    x = np.sin(2 * np.pi * np.cumsum(f) / SR)
    x = drive(x * 1.5, 1.6)
    env = np.minimum(1, t / 0.004) * (0.75 + 0.25 * np.exp(-t / 0.2)) * np.clip((dur - t) / 0.02, 0, 1)
    return x * env


def bell(midi, dur=0.6, gain=1.0):
    """A small crystal bell (the sparkle's notes)."""
    t = t_axis(dur)
    f = note(midi)
    x = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.22) + 0.45 * np.sin(2 * np.pi * f * 2.76 * t + 1) * np.exp(-t / 0.07) + 0.2 * np.sin(2 * np.pi * f * 5.4 * t) * np.exp(-t / 0.025)
    return fade(x * gain, 0.0004, 0.03)


def sparkle(base=86, up=True, dur=0.34):
    """A trail changes: a fast run of crystal bells and a hiss of glitter that sweeps across the stereo field."""
    out = np.zeros((int((dur + 0.7) * SR), 2))
    steps = (0, 4, 7, 12, 16, 19) if up else (19, 16, 12, 7, 4, 0)
    for k, s in enumerate(steps):
        b = bell(base + s, 0.6, 0.9 - 0.08 * k)
        place(out, b, k * dur / 6, 0.5, -0.7 + 1.4 * k / 5)
    g = filt(noise(dur + 0.2), 'bp', 9000, 0.9) * np.sin(np.pi * np.minimum(1, t_axis(dur + 0.2) / (dur + 0.2))) ** 2 * 0.22
    place(out, g, 0.0, 1.0, 0.0)
    for _ in range(18):                                    # loose glitter
        b = bell(rng.integers(98, 110), 0.12, rng.uniform(0.1, 0.25))
        place(out, b, rng.uniform(0, dur + 0.15), 0.6, rng.uniform(-0.9, 0.9))
    return out


def shing(dur=0.7):
    """A blade catching the light: inharmonic metal partials that glide up, with a bright swish."""
    t = t_axis(dur)
    x = sum(a * np.sin(2 * np.pi * f * (1 + 0.06 * (1 - np.exp(-t / 0.08))) * t + k) * np.exp(-t / d)
            for k, (f, a, d) in enumerate(((2210, 0.8, 0.35), (3390, 0.6, 0.28), (4870, 0.5, 0.2), (6230, 0.4, 0.16), (7740, 0.3, 0.12))))
    sw = sweep_filt(noise(dur), 'bp', 3000 * (4.0 ** np.minimum(1, t / 0.12)), q=1.6) * np.exp(-t / 0.08) * 0.8
    return fade((x * 0.5 + sw) * np.minimum(1, t / 0.003), 0.0005, 0.05)


def pad(tones, dur, cut=1400):
    """The breakdown's soft chord: the supersaw, darker, swelling in."""
    x = supersaw(tones, dur, detune=18, cut=cut, hp=150)
    t = np.arange(len(x)) / SR
    return x * (np.minimum(1, t / 0.18) * np.clip((dur - t) / 0.12, 0, 1))[:, None]


def stutter(buf, t0, t1, slice_s, pitch_drop=0.0, crush=1):
    """A glitch fill made of the music itself: the slice at t0 repeated until t1 (each repeat a little lower and more
    crushed when asked), written over the buffer."""
    i0, i1, ns = int(t0 * SR), int(t1 * SR), int(slice_s * SR)
    sl = buf[i0:i0 + ns].copy()
    out = np.zeros((i1 - i0, 2))
    k = 0
    pos = 0
    while pos < len(out):
        rate = 2 ** (-pitch_drop * k / 12)
        idx = np.minimum((np.arange(ns) * rate).astype(int), ns - 1)
        piece = sl[idx]
        if crush > 1:
            piece = piece[(np.arange(ns) // crush) * crush]
        piece = piece * np.minimum(1, np.minimum(np.arange(ns), ns - 1 - np.arange(ns)) / 48)[:, None]
        m = min(ns, len(out) - pos)
        out[pos:pos + m] = piece[:m]
        pos += ns
        k += 1
    buf[i0:i1] = out


# ───────────────────────────── the arrangement ─────────────────────────────


def build():
    drums = np.zeros((N, 2))
    tops = np.zeros((N, 2))
    sub = np.zeros((N, 2))
    keys = np.zeros((N, 2))          # supersaw chords, pads
    chops = np.zeros((N, 2))
    arps = np.zeros((N, 2))
    fx = np.zeros((N, 2))
    duck = np.ones(N)                # the sidechain: the music bows to every kick

    K = fbkick()
    SN = fbsnare()
    HC, HO = hat(False), hat(True, 1.05)

    def kick_at(t, gain=1.0, depth=0.7):
        place(drums, K, t, 0.85 * gain)
        i = int(t * SR)
        n = int(0.32 * SR)
        if 0 <= i < N:
            seg = duck[i:i + n]
            u = np.arange(len(seg)) / SR
            seg *= 1 - depth * gain * np.exp(-u / 0.1) * np.minimum(1, u / 0.004 + 0.6)

    def groove(bar, level=1.0, kicks=True, snares=True, hats=True, rolls=True, from_step=0, until=16, half=True):
        """Halftime: kick on 1 and on the 2-and-a-half, snare on 3, 16th hats with a roll at the end."""
        ks = (0, 7, 10) if half else (0, 4, 8, 12)
        if kicks:
            for s in ks:
                if from_step <= s < until:
                    kick_at(at(bar, s), level)
        if snares:
            for s in ((8,) if half else (4, 12)):
                if from_step <= s < until:
                    place(drums, SN, at(bar, s), 0.62 * level)
        if hats:
            for s in range(from_step, until):
                v = (0.15 if s % 4 == 2 else 0.1 if s % 2 else 0.065) * level
                place(tops, HC, at(bar, s), v, 0.3 if s % 2 else -0.25)
            if from_step <= 14 < until:
                place(tops, HO, at(bar, 14), 0.16 * level, 0.15)
            if rolls and until >= 16:
                for k in range(6):                         # a 32nd-triplet roll into the next bar
                    place(tops, HC, at(bar, 13) + k * S16 / 1.5, (0.06 + 0.02 * k) * level, -0.4 + 0.16 * k)

    def chords(bar, level=1.0, wobble=False, cut=5200, scoop=0.0, from_step=0, until=16, tau=0.22):
        tones = CH[PROG[bar]][0]
        x = supersaw(tones, BAR + 0.1, cut=cut, scoop=scoop)
        if wobble:
            # the drop: the chord wobbles in 16th-triplets, its filter opening and closing with the volume
            t = np.arange(len(x)) / SR
            lfo = 0.5 + 0.5 * np.cos(2 * np.pi * t / (S16 * 4 / 3))
            lfo = lfo ** 1.6
            x = np.stack([sweep_filt(x[:, c], 'lp', 700 + 5200 * lfo, q=1.8) for c in (0, 1)], axis=1) * (0.35 + 0.65 * lfo)[:, None]
            env = gate(len(x), [(0.0, BAR, 1.0)], tau=9, floor=1.0)
        else:
            env = gate(len(x), [(s * S16, ln * S16, 1.0) for s, ln in STABS if from_step <= s < until], tau=tau, floor=0.25)
        place(keys, x * env[:, None], at(bar), 0.5 * level)

    def chopline(bar, level=1.0, from_step=0, until=16, octave=0):
        for s, m, v in CHOP[PROG[bar]]:
            if from_step <= s < until:
                nxt = [q for q, _, _ in CHOP[PROG[bar]] if q > s]
                ln = ((nxt[0] if nxt else 16) - s) * S16 * 0.82
                place(chops, chop(m + octave, min(ln, 0.5), v), at(bar, s), 0.32 * level, 0.12 if s % 2 else -0.12)

    def arp(bar, level=1.0, from_step=0, until=16):
        tones = CH[PROG[bar]][0]
        up = [m + 24 for m in tones[1:]] + [tones[1] + 36]
        seq = up + up[-2:0:-1]
        for s in range(from_step, until):
            m = seq[s % len(seq)]
            place(arps, pluck(m), at(bar, s), (0.2 if s % 4 == 0 else 0.13) * level, -0.5 if s % 2 else 0.5)

    def bassline(bar, level=1.0, from_step=0, until=16, prev=None):
        root = CH[PROG[bar]][1]
        hits = [(0, 7), (7, 3), (10, 6)]
        for s, ln in hits:
            if from_step <= s < until:
                g = prev if s == 0 and prev is not None else None
                place(sub, sub808(root + (12 if s == 10 else 0), ln * S16 * 0.95, g), at(bar, s), 0.7 * level)

    def impact(t, power=1.0):
        place(fx, boom(1.6, 92, 34, 0.42), t, 0.7 * power)
        place(fx, smash(0.7), t, 0.4 * power)
        place(tops, crash(1.6), t, 0.4 * power, 0.1)
        kick_at(t, 1.0)

    # ── bar 0: the hook – the cover's chord hits at once; the trails switch on the 8ths ─────────────────────
    impact(0.0, 0.85)
    place(keys, supersaw(CH['G'][0], BEAT * 1.05, cut=7000) * gate(int(BEAT * 1.05 * SR), [(0, BEAT, 1.0)], tau=0.16, floor=0.3)[:, None], 0.0, 0.55)
    place(chops, chop(83, 0.2, 'a'), 0.0, 0.34)
    place(chops, chop(81, 0.12, 'o'), at(0, 2), 0.26)
    place(fx, riser(BEAT, 900, 9000), 0.0, 0.25)
    place(fx, reverse(crash(0.35)), fr(HOOK_HIT) - 0.35, 0.35)
    place(fx, whoosh(0.3, 500, 7000, peak=0.85), fr(HOOK_HIT) - 0.26, 0.6)
    impact(fr(HOOK_HIT), 0.7)
    for k, f0 in enumerate(SWITCH):                                     # the trail switches: a sparkle each, rising
        place(fx, sparkle(86 + 2 * k, dur=0.18), fr(f0), 0.55, -0.4 + 0.2 * k)
        place(chops, chop((81, 83, 85, 86, 88)[k], 0.1, 'aoeai'[k]), fr(f0), 0.3, -0.3 + 0.15 * k)
    groove(0, 0.95, from_step=4)
    chords(0, 0.85, from_step=4)
    bassline(0, 0.9, from_step=4)
    arp(0, 0.6, from_step=8)

    # ── bars 1–5: the five trails, one per bar – the full groove, a sparkle on each downbeat ─────────────────
    for bar in TRAIL_BARS:
        groove(bar, 1.0)
        chords(bar, 1.0, scoop=1.5 if bar in (1, 3, 5) else 0.0)
        chopline(bar, 1.0 if bar != 1 else 0.85)
        arp(bar, 0.75)
        bassline(bar, 1.0, prev=CH[PROG[bar - 1]][1])
        place(fx, sparkle(86 + (bar % 3) * 2, dur=0.3), at(bar), 0.6, 0.0)
        place(tops, crash(1.2), at(bar), 0.24, -0.3 if bar % 2 else 0.3)
    # bar 5's last beat: a glitch fill, then the breakdown
    place(fx, whoosh(0.32, 7000, 400, peak=0.2), at(5, 12), 0.25)

    # ── bar 6: STOISZ – the breakdown: no kick, a soft pad, chops in the air, glitter ──────────────────────
    place(keys, pad(CH[PROG[GLOW]][0], BAR + 0.05, 1300), at(GLOW), 0.62)
    place(sub, sub808(CH[PROG[GLOW]][1], BAR * 0.95), at(GLOW), 0.42)
    chopline(GLOW, 0.7, octave=0)
    for s in range(0, 16, 2):
        place(fx, bell(98 + (s // 2) % 3 * 2, 0.4, 0.5), at(GLOW, s) + 0.01, 0.16, -0.5 + s / 16)
    for s in (4, 12):
        place(drums, clap(0.16), at(GLOW, s), 0.32)
    place(fx, reverse(crash(0.5)), at(GLINT) - 0.5, 0.3)

    # ── bar 7: KOLOR POŁYSKU – the sword: a shing on each colour, the groove comes back half-way ─────────────
    place(keys, pad(CH[PROG[GLINT]][0], BAR + 0.05, 2200), at(GLINT), 0.58)
    for k, f0 in enumerate(GLINT_HITS):
        place(fx, shing(0.7), fr(f0), 0.5, (-0.3, 0.3, 0.0)[k])
        place(fx, sparkle(90 + 3 * k, dur=0.16), fr(f0) + 0.02, 0.3, 0.0)
    groove(GLINT, 0.8, from_step=8, rolls=False)
    arp(GLINT, 0.6)
    place(sub, sub808(CH[PROG[GLINT]][1], BAR * 0.5), at(GLINT, 8), 0.5)

    # ── bar 8: W LAUNCHERZE – the real clicks on the beats, the groove light ─────────────────────────────────
    groove(PICK, 0.85, kicks=True, snares=True, rolls=False)
    chords(PICK, 0.7, cut=3600)
    arp(PICK, 0.65)
    bassline(PICK, 0.8, prev=CH[PROG[GLINT]][1])
    for k, f0 in enumerate(CLICKS):
        place(fx, click(), fr(f0), 0.9)
        place(fx, blip(900 + 120 * k, 1400 + 160 * k, 0.07), fr(f0 + 2), 0.32, 0.2)
        place(fx, bell(86 + (0, 4, 7, 11, 14)[k], 0.5, 0.6), fr(f0 + 2), 0.22, -0.2)

    # ── bar 9: INNI GRACZE TEŻ JĄ WIDZĄ – the build: snare roll, riser, the chords climb, a gap ────────────────
    chords(BUILD, 0.75, cut=2500, until=12)
    chopline(BUILD, 0.8, until=12)
    for k in range(12):                                               # 8ths, then 16ths, then 32nds
        s = k * 2 if k < 4 else 8 + (k - 4) if k < 8 else 12 + (k - 8) * 0.5
        place(drums, snare(1.15 + 0.03 * k, 1.1), at(BUILD, s), 0.16 + 0.03 * k)
    for k in range(8):
        place(drums, snare(1.5 + 0.03 * k, 1.3), at(BUILD, 14) + k * S16 / 4, 0.24 + 0.025 * k)
    kick_at(at(BUILD), 0.8)
    place(fx, riser(BAR * 0.9, 400, 11000), at(BUILD), 0.55)
    place(sub, sub808(CH[PROG[BUILD]][1], BAR * 0.7, None), at(BUILD), 0.55)
    for k, m in enumerate((81, 83, 85, 88)):                        # the chops climb into the drop
        place(chops, chop(m, 0.09, 'a'), at(BUILD, 12 + k), 0.3)
    place(fx, reverse(crash(0.7)), at(DROP) - 0.7, 0.5)
    place(fx, whoosh(0.3, 600, 8000, peak=0.88), at(DROP) - 0.27, 0.5)

    # ── bars 10–11: THE DROP – wobbling chords, the full kit, the chops' line an octave up ───────────────────────
    for bar in (DROP, DROP + 1):
        groove(bar, 1.1)
        chords(bar, 1.15, wobble=True, scoop=2.0)
        chopline(bar, 1.0, octave=0)
        arp(bar, 0.7)
        bassline(bar, 1.2, prev=CH[PROG[bar - 1]][1])
        for b in range(4):                                            # a montage cut on every beat
            place(fx, sparkle(88 + 2 * ((bar * 4 + b) % 4), dur=0.12), at(bar, 4 * b), 0.3, (-0.5, 0.5, -0.2, 0.2)[b])
    impact(at(DROP), 1.15)

    # ── bars 12–13: the end card – the big hit, the chords ring, glitter; the last half second loops back ────────
    impact(at(END), 1.25)
    place(fx, sparkle(86, dur=0.45), at(END), 0.7)
    for bar in (END, END + 1):
        last = bar == END + 1
        groove(bar, 0.85, until=12 if last else 16)
        chords(bar, 0.85, until=12 if last else 16, tau=0.4)
        chopline(bar, 0.75, until=10 if last else 16)
        arp(bar, 0.6)
        bassline(bar, 0.9, prev=CH[PROG[bar - 1]][1], until=12 if last else 16)
    for k, f0 in enumerate((END * BAR_F + BEAT_F, END * BAR_F + 2 * BEAT_F, END * BAR_F + 3 * BEAT_F)):
        place(fx, blip(700 + 150 * k, 1050 + 220 * k, 0.08), fr(f0), 0.3, -0.2 + 0.2 * k)
    t = fr(LOOP)
    place(keys, supersaw(CH['G'][0], TOTAL - t, cut=1200) * np.linspace(0, 1, int((TOTAL - t) * SR))[:, None] ** 2, t, 0.45)
    place(fx, riser(TOTAL - t, 600, 9000), t, 0.35)
    place(fx, reverse(crash(0.45)), TOTAL - 0.45, 0.35)

    # ── the glitch fills: the music itself, cut and repeated ───────────────────────────────────────────────────
    music = [keys, chops, arps]
    for buf in music + [drums, tops]:
        stutter(buf, at(0, 14), at(1), S16 / 2, pitch_drop=1.0, crush=2)        # end of the hook
        stutter(buf, at(5, 12), at(6), S16 / 2, pitch_drop=1.5, crush=3)        # into the breakdown
        stutter(buf, at(11, 14), at(12), S16 / 3, pitch_drop=0.0, crush=1)      # into the end card

    # ── the mix ─────────────────────────────────────────────────────────────────────
    room = reverb_ir(0.7, 0.12, 300, 8000, seed=21)
    hall = reverb_ir(2.0, 0.45, 350, 7500, seed=23)
    drums = reverb(drums, room, 0.08)
    tops = widen(reverb(tops, room, 0.16), 0.45)
    keys = widen(reverb(keys, hall, 0.22), 0.85)
    chops = reverb(chops, hall, 0.3)
    # a dotted-8th echo on the chops and the arps (the hyperpop sheen)
    for buf, amt in ((chops, 0.28), (arps, 0.34)):
        d = int(3 * S16 * SR)
        echo = np.zeros_like(buf)
        echo[d:, 0] = buf[:-d, 1] * amt
        echo[d:, 1] = buf[:-d, 0] * amt
        echo[2 * d:] += buf[:-2 * d] * amt * amt
        buf += filt(echo, 'hp', 500)
    arps = widen(reverb(arps, hall, 0.25), 0.7)
    fx = reverb(fx, hall, 0.14)
    d = duck[:, None]
    sub_m = sub.mean(axis=1, keepdims=True) * np.ones((1, 2))
    # a high shelf on the music (about +4 dB above 2.5 kHz): the sheen of future bass, against the heavy low end
    shelf = lambda x, a: x + a * filt(x, 'hp', 2500)
    keys, chops, arps, tops = shelf(keys, 0.7), shelf(chops, 0.6), shelf(arps, 0.5), shelf(tops, 0.5)
    build.stems = dict(drums=drums * 0.68, tops=tops * 1.6, sub=sub_m * 0.6 * d, keys=keys * 4.0 * d, chops=chops * 1.0 * d, arps=arps * 1.8 * d, fx=fx * 0.95)
    mix = sum(build.stems.values())
    tail = int(0.02 * SR)
    mix[-tail:] *= np.linspace(1, 0, tail)[:, None]
    return mix


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work', 'audio', 'track11.wav')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    final = master(build(), ceiling_db=-2.6)   # AAC adds about 0.9 dB of overshoot: the encoded film stays below -1 dBTP
    write_wav(out, final)
    print('wrote', out, f'{len(final) / SR:.3f} s')
