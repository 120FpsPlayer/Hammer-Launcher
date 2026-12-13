"""The soundtrack of TikTok #14 („ZMIEŃ NIEBO”), composed and synthesised here (no samples, no voices): melodic
techno / synthwave at 124.14 BPM in A minor – a rolling 16th analog bass that jumps octaves under a slowly opening
filter, wide shimmering saw pads with a slow attack, a four-on-the-floor kick, a gated-reverb snare on 2 and 4, a
plucked lead with a dotted-eighth ping-pong echo, and glassy twinkle ticks on every sky switch. Before each big sky
(the black hole of the hook at frame 58 and the hero shot at frame 696): a riser, a short silence, then a deep sub hit
with a reversed cymbal sucked into it.

One beat = 29 frames at 60 fps (0.4833 s), one bar = 116 frames (1.9333 s), 12 bars = 1392 frames = 23.2 s; the last
bar swells back into the hit of frame 0 (the film loops). A different world from #4/#7 (drum & bass), #5 (phonk),
#6 (hardstyle), #8 (jersey club), #9 (bass house), #10 (trap), #11 (future bass), #12 (breakbeat) and #13 (UK garage):
straight kick, no growl, no chops – arpeggios, pads and a pluck.

    python3 audio14.py [out.wav]        → work/audio/track14.wav (48 kHz stereo), about -14 LUFS, peak <= -1 dBTP

The timeline (frames) is the one of render/film14.js – change both. The building blocks (filters, drums, the mastering
chain) come from audio.py, audio5.py and audio6.py, which are only imported, not changed.
"""
import os
import sys

import numpy as np

import audio as A
from audio import SR, boom, click, crash, drive, expdec, fade, filt, hat, kick, master, noise, note, place, reverb, reverb_ir, reverse, riser, saw, sine, smash, snare, sweep_filt, t_axis, whoosh, write_wav
from audio5 import blip, thunk
from audio6 import glock

F = os.path.dirname(os.path.abspath(__file__))
FPS = 60
BEAT_F = 29
BEAT = BEAT_F / FPS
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


# the film's timeline (frames) – the same numbers as render/film14.js
COVER_OUT = 12                                        # the headline of the cover whips away: the game's own sky
HIT = 58                                              # the black hole (beat 2 of bar 0)
RUN = [116, 145, 174, 203]                            # bar 1: the sky switches on the beats, the same camera move
FREE = [232, 290, 319, 348, 406, 435]                 # bars 2–3: the six free skies (2-1-1 beats, twice)
PLUS = [464, 493, 522, 551, 580, 609, 638, 667]       # bars 4–5: eight Hammer+ skies, one per beat
HERO = 696                                            # bar 6: the black hole, the slow bar
FX = [812, 870, 899]                                  # bar 7: the rainbow (2 beats), the meteor shower, the aurora
PANEL = 928                                           # bar 8: the panel in the game
CLICKS = [957, 986, 1015]                             # its real clicks on beats 2, 3 and 4
ONLY = [1044 + round(k * 14.5) for k in range(8)]     # bar 9: eight skies on the 8ths
END = 1160                                            # bars 10–11: the end card
END_LINES = [1189, 1218, 1247]
LOOP = 1362                                           # the last half second winds back into frame 0

# harmony: one chord per bar (bar 9: two) – (bass root, pad notes)
AM = (33, [57, 60, 64, 71])
FM = (29, [53, 57, 60, 64])
GM = (31, [55, 59, 62, 69])
EM = (28, [52, 55, 59, 62])
CHORDS = [AM, AM, FM, GM, AM, EM, FM, GM, AM, None, AM, AM]


def chord_at(bar, step):
    if bar == 9:
        return FM if step < 8 else GM
    return CHORDS[bar]


# ───────────────────────────── instruments ─────────────────────────────
def bass_note(midi, dur, cut=1400.0, acc=1.0):
    """One note of the rolling bass: saw + square + sine sub through a plucked, resonant low-pass."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = note(midi)
    x = saw(f, dur) * 0.6 + np.sign(sine(f, dur)) * 0.22 + sine(f if midi < 40 else f / 2, dur) * 0.3
    x = sweep_filt(x, 'lp', 160 + 1.4 * cut * acc * np.exp(-t / 0.06), q=2.0)
    env = np.minimum(1, t / 0.004) * np.exp(-t / (dur * 0.95))
    return fade(drive(x * env * 1.4, 1.7), 0.001, 0.012)


def pad(midis, dur, cut0=900.0, cut1=3200.0, attack=0.2, release=0.4):
    """A wide saw pad: five detuned voices per note across the stereo field, the filter opening slowly."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for m in midis:
        for k, c in enumerate((-11, -5, 0, 6, 12)):
            v = saw(note(m) * 2 ** (c / 1200), dur, phase=rng.random())
            pan = (k / 4 - 0.5) * 1.6
            out[:, 0] += v * (0.5 - pan * 0.4)
            out[:, 1] += v * (0.5 + pan * 0.4)
    out /= len(midis) * 2.4
    cut = cut0 + (cut1 - cut0) * np.minimum(1, t / dur)
    out = np.stack([sweep_filt(out[:, c], 'lp', cut, q=0.8) for c in range(2)], axis=1)
    out = filt(out, 'hp', 230)
    env = np.minimum(1, t / attack) * np.minimum(1, (dur - t) / release)
    return out * env[:, None]


def pluck(midi, dur=0.34, bright=1.0):
    """The plucked lead: two saws a few cents apart, a quick filter pluck."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = note(midi)
    x = saw(f, dur) * 0.5 + saw(f * 1.006, dur, 0.37) * 0.5 + 0.25 * sine(f * 2, dur)
    x = sweep_filt(x, 'lp', 700 + 5600 * bright * np.exp(-t / 0.075), q=1.5)
    env = np.minimum(1, t / 0.003) * np.exp(-t / 0.115)
    return fade(x * env, 0.001, 0.02)


def bell(midi, dur=1.6):
    """A soft FM bell for the slow bar and the end card."""
    t = t_axis(dur)
    f = note(midi)
    mod = np.sin(2 * np.pi * f * 3.5 * t) * 1.8 * np.exp(-t / 0.25)
    x = np.sin(2 * np.pi * f * t + mod) * np.exp(-t / 0.55) + 0.3 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t / 0.3)
    return fade(x, 0.002, 0.08)


IR_GATE = reverb_ir(1.2, 0.55, lo=320, hi=8500, seed=14)
IR_HALL = reverb_ir(2.6, 0.9, lo=350, hi=7500, seed=41)
IR_ROOM = reverb_ir(0.9, 0.28, lo=300, hi=9000, seed=5)


def gated_snare(gate=0.21, pitch=0.92):
    """The 80s snare: a big reverb that is cut off after a fifth of a second."""
    s = snare(pitch=pitch, bright=1.0)
    n = int((gate + 0.06) * SR)
    x = np.zeros((n, 2))
    place(x, s, 0)
    wet = reverb(x, IR_GATE, wet=1.0) - x
    g = np.ones(n)
    g0, g1 = int(gate * SR), int((gate + 0.03) * SR)
    g[g0:g1] = np.linspace(1, 0, g1 - g0)
    g[g1:] = 0
    return x * 0.9 + wet * 2.6 * g[:, None]


def twinkle(midi=100, gain=1.0):
    """A glassy tick with a tiny shimmer: the sound of a sky switching."""
    d = 0.75
    out = np.zeros((int(d * SR), 2))
    a = glock(midi, 0.7) * 0.5
    for m, dd, g in ((midi + 7, 0.5, 0.3), (midi + 12, 0.35, 0.22)):
        b = glock(m, dd) * g
        a[: len(b)] += b
    tick = filt(noise(0.012), 'hp', 6500, order=2) * expdec(0.012, 0.003) * 0.5
    a[: len(tick)] += tick
    place(out, a, 0.0, gain=gain, pan=-0.45)
    place(out, a, 0.013, gain=gain * 0.8, pan=0.5)
    return out


def sub_hit():
    """The black hole: a deep sub that falls, an impact, a dark cymbal."""
    d = 2.4
    out = np.zeros((int(d * SR), 2))
    place(out, boom(dur=2.3, f_hi=96, f_lo=31, tau=0.75), 0.0, gain=1.0)
    place(out, smash(1.0), 0.0, gain=0.5)
    place(out, filt(crash(2.0), 'lp', 7000), 0.0, gain=0.34, pan=-0.2)
    place(out, filt(crash(1.7), 'hp', 5000), 0.012, gain=0.2, pan=0.3)
    return out


def rev_cymbal(dur=1.1):
    c = reverse(crash(dur))
    return fade(filt(c, 'hp', 900), 0.02, 0.003)


def pingpong(bus, delay, fb=0.42, taps=4, lp=5200):
    """A ping-pong echo: every repeat on the other side, darker and quieter."""
    out = bus.copy()
    d = int(delay * SR)
    cur = bus
    for k in range(1, taps + 1):
        cur = filt(cur[:, ::-1], 'lp', lp) * fb
        sh = np.zeros_like(bus)
        if d * k < len(bus):
            sh[d * k:] = cur[: len(bus) - d * k]
        out += sh
    return out


# ───────────────────────────── the arrangement ─────────────────────────────
def build():
    drums = np.zeros((N, 2))
    bass = np.zeros((N, 2))
    pads = np.zeros((N, 2))
    lead = np.zeros((N, 2))
    bells = np.zeros((N, 2))
    fx = np.zeros((N, 2))
    duck = np.ones(N)

    def kick_at(t, gain=1.0):
        place(drums, kick(), t, gain=0.7 * gain)
        i = int(t * SR)
        n = int(0.24 * SR)
        if i < N:
            env = 1 - 0.68 * gain * np.exp(-np.arange(n) / (0.075 * SR))
            j = min(N, i + n)
            duck[i:j] = np.minimum(duck[i:j], env[: j - i])

    k_, s_ = kick(), gated_snare()
    hat_c, hat_o = hat(False) * 2.6, hat(True) * 2.4

    # ── drums ──
    for bar in range(BARS):
        for beat in range(4):
            t = at(bar, beat * 4)
            f = round(t * FPS)
            full = (bar == 0 and beat >= 2) or 1 <= bar <= 5 or 7 <= bar <= 10
            if bar == 5 and beat == 3:
                full = False                         # the riser and the silence before the black hole
            if bar == 6:
                full = False
            if full:
                kick_at(t, 1.0 if bar != 7 else 0.85)
            if bar == 11 and beat < 3:
                kick_at(t, 0.85 - 0.1 * beat)            # the last bar keeps walking, then lets go into the loop
                for s in (0, 2, 3):
                    place(drums, hat_o if s == 2 else hat_c, t + s * S16, gain=(0.13, 0, 0.12, 0.08)[s], pan=0.2 if s % 2 else -0.2)
            # the gated snare on 2 and 4
            if beat in (1, 3) and (1 <= bar <= 4 or bar in (8, 9) or (bar == 5 and beat == 1)):
                place(drums, s_, t, gain=0.62 if bar < 4 else 0.7)
            if beat in (1, 3) and bar == 7:
                place(drums, s_, t, gain=0.4)
            # hats: 16ths, the off-beat 8th open
            if (bar == 0 and beat >= 2) or 1 <= bar <= 5 or 7 <= bar <= 10:
                if bar == 5 and beat == 3:
                    continue
                for s in range(4):
                    g = (0.2, 0.1, 0.0, 0.12)[s] * (1.25 if bar in (4, 5, 9) else 1.0) * (0.7 if bar in (7, 10) else 1.0)
                    if g:
                        place(drums, hat_c, t + s * S16, gain=g, pan=0.25 if s % 2 else -0.2)
                place(drums, hat_o, t + 2 * S16, gain=0.17 * (1.3 if bar in (4, 5, 9) else 1.0) * (0.75 if bar in (7, 10) else 1.0), pan=0.15)
    # the slow bar: the boom carries beat 1, one huge snare on beat 3, a kick pickup into the next bar
    place(drums, gated_snare(gate=0.42, pitch=0.8), at(6, 8), gain=0.85)
    kick_at(at(6, 14), 0.8)
    # snare rolls: into the black hole (bar 5, beat 3 → the silence) and into bar 9
    for k in range(4):
        place(drums, snare(pitch=1.0 + 0.04 * k), at(5, 8 + k), gain=0.25 + 0.07 * k)
    for k in range(8):
        place(drums, snare(pitch=1.0 + 0.03 * k), at(8, 8 + k), gain=0.16 + 0.05 * k, pan=(-0.2, 0.2)[k % 2])
    # the cover's hit and the end card's
    kick_at(0.0, 1.0)
    for f0 in (0, END):
        place(fx, boom(dur=1.5, f_hi=84, f_lo=36, tau=0.42), fr(f0), gain=0.62)
        place(fx, filt(crash(1.6), 'hp', 2500), fr(f0), gain=0.3, pan=0.1)

    # ── the rolling bass ──
    ROLL = [0, 0, 12, 0, 0, 12, 0, 12, 0, 0, 12, 0, 0, 12, 7, 12]
    for bar in range(BARS):
        for s in range(16):
            t = at(bar, s)
            f = t * FPS
            if bar == 0 and f < HIT:
                continue
            if bar == 5 and s >= 12:
                continue
            if bar == 6:
                continue
            if bar == 11 and s >= 12:
                continue
            root = chord_at(bar, s)[0]
            # the filter opens through the montage and closes for the calmer bars
            lfo = 0.5 + 0.5 * np.sin((bar * 16 + s) / 32 * np.pi * 2 - 1.2)
            cut = {1: 900, 2: 1150, 3: 1400, 4: 1700, 5: 2000, 7: 950, 8: 1300, 9: 2300, 10: 1500, 11: 1000}.get(bar, 1200) * (0.75 + 0.5 * lfo)
            acc = 1.25 if s % 4 == 2 else 1.0
            place(bass, bass_note(root + ROLL[s] + 12, S16 * 1.02, cut=cut, acc=acc), t, gain=0.5 if ROLL[s] else 0.58, pan=0.0)
    # the slow bar: one long sub note under the black hole (after the hit's own sub has fallen)
    sub = sine(note(29), BAR * 0.8) * np.minimum(1, t_axis(BAR * 0.8) / 0.35) * np.minimum(1, (BAR * 0.8 - t_axis(BAR * 0.8)) / 0.3)
    place(bass, drive(sub * 1.2, 1.5), at(6, 2), gain=0.34)

    # ── pads ──
    for bar in range(BARS):
        if bar == 9:
            for half, ch in ((0, FM), (1, GM)):
                place(pads, pad(ch[1], BAR / 2 + 0.12, cut0=1600, cut1=4200, attack=0.05), at(9, half * 8), gain=0.5)
            continue
        ch = CHORDS[bar]
        if bar == 0:
            # the cover's chord rings for a third of a second, then the thin „ordinary” bit; the pad returns on the hit
            place(pads, pad(ch[1], fr(COVER_OUT) + 0.08, cut0=3800, cut1=2400, attack=0.01, release=0.08), 0.0, gain=0.55)
            place(pads, pad(ch[1], fr(116 - HIT) + 0.15, cut0=1500, cut1=3600, attack=0.02), fr(HIT), gain=0.52)
            continue
        cut0, cut1 = {1: (1000, 2600), 2: (1400, 3400), 3: (1700, 4000), 4: (1500, 3600), 5: (1800, 4600), 6: (700, 5200), 7: (1200, 3000), 8: (1300, 3800),
                      10: (2600, 3600), 11: (3000, 900)}[bar]
        dur = BAR + 0.15 if bar != 5 else fr(688 - 580)
        g = {6: 0.72, 10: 0.62, 11: 0.5, 7: 0.44}.get(bar, 0.5)
        place(pads, pad(ch[1] + ([ch[1][0] + 24] if bar in (6, 10) else []), dur, cut0=cut0, cut1=cut1, attack=0.03 if bar in (6, 10) else 0.16, release=0.12 if bar == 5 else 0.4), at(bar), gain=g)

    # ── the plucked lead ──
    MEL = {
        0: [(8, 76), (11, 81), (14, 76)],
        1: [(0, 76), (3, 81), (6, 76), (8, 84), (11, 83), (14, 81)],
        2: [(0, 84), (3, 81), (6, 77), (8, 81), (11, 84), (14, 88)],
        3: [(0, 86), (3, 83), (6, 79), (8, 83), (11, 86), (14, 88)],
        4: [(0, 88), (2, 88), (4, 84), (6, 81), (8, 88), (10, 84), (12, 81), (14, 83)],
        5: [(0, 83), (2, 83), (4, 79), (6, 76), (8, 83), (10, 79)],
        7: [(0, 86), (4, 83), (8, 79), (10, 83), (12, 86), (14, 91)],
        8: [(0, 88), (3, 84), (6, 81), (8, 88), (11, 84), (14, 81)],
        9: [(0, 77), (2, 81), (4, 84), (6, 89), (8, 79), (10, 83), (12, 86), (14, 91)],
        10: [(0, 81), (0, 88), (4, 84), (8, 88), (12, 93)],
        11: [(0, 88), (3, 84), (6, 81), (8, 76)],
    }
    for bar, notes in MEL.items():
        for s, m in notes:
            bright = {4: 1.15, 5: 1.2, 9: 1.3}.get(bar, 1.0)
            place(lead, pluck(m, bright=bright), at(bar, s), gain=0.34, pan=-0.25 if (s // 2) % 2 else 0.25)
            if bar in (4, 5, 9):
                place(lead, pluck(m + 12, dur=0.22, bright=0.8), at(bar, s), gain=0.1, pan=0.0)
    lead[:] = pingpong(lead, 3 * S16, fb=0.4, taps=4)
    # the slow bar and the end card: bells
    for s, m in ((0, 81), (6, 84), (10, 88), (14, 91)):
        place(bells, bell(m, 2.0), at(6, s), gain=0.3, pan=(-0.3, 0.3)[(s // 2) % 2])
    for s, m in ((0, 93), (8, 88), (16, 84), (24, 81)):
        place(bells, bell(m, 2.2), at(10, s), gain=0.2, pan=(-0.3, 0.3)[(s // 8) % 2])

    # ── the „ordinary sky”: a thin, plain little tune as if from a small speaker, then the riser and the silence ──
    thin = np.zeros((N, 2))
    for k, m in enumerate((72, 76, 79, 76, 72, 76)):
        t = fr(COVER_OUT + 2) + k * S16 * 1.0
        x = np.sign(sine(note(m), 0.1)) * expdec(0.1, 0.05) * 0.5
        place(thin, fade(x, 0.002, 0.02), t, gain=0.16)
    thin[:] = filt(filt(thin, 'hp', 700, order=2), 'lp', 2600, order=2)
    place(fx, whoosh(0.3, 700, 5200, peak=0.35), fr(COVER_OUT - 6), gain=0.22, pan=-0.2)
    for hit_f, rise_f in ((HIT, 22), (HERO, 640)):
        gap = hit_f - 8                                   # eight frames of silence before the hit
        rd = fr(gap - rise_f)
        place(fx, riser(rd, 260, 8200), fr(rise_f), gain=0.34)
        rc = rev_cymbal(min(1.2, rd))
        place(fx, rc, fr(gap) - len(rc) / SR, gain=0.3, pan=0.2)
        place(fx, sub_hit(), fr(hit_f), gain=0.95)

    # ── twinkles on the sky switches, whooshes on the section changes, the panel's clicks ──
    TW = [100, 105, 103, 107]
    for i, f0 in enumerate(RUN):
        place(fx, twinkle(TW[i % 4]), fr(f0), gain=0.3)
    for i, f0 in enumerate(FREE):
        place(fx, twinkle(TW[(i + 1) % 4] - (12 if i in (0, 3) else 0)), fr(f0), gain=0.26)
    for i, f0 in enumerate(PLUS):
        place(fx, twinkle(TW[i % 4] + (0 if i < 4 else 2)), fr(f0), gain=0.26)
    for i, f0 in enumerate(FX):
        place(fx, twinkle((96, 103, 108)[i]), fr(f0), gain=0.3)
    for i, f0 in enumerate(ONLY):
        place(fx, twinkle((93, 96, 100, 105, 95, 98, 103, 107)[i]), fr(f0), gain=0.24)
    for f0, g in ((FREE[0], 0.24), (PLUS[0], 0.26), (FX[0], 0.24), (PANEL, 0.24), (ONLY[0], 0.26), (END, 0.2)):
        w = whoosh(0.4, 450, 6800)
        place(fx, w, fr(f0) - 0.4 * 0.6, gain=g, pan=-0.3)
    c_ = click()
    for f0 in CLICKS:
        place(fx, c_, fr(f0), gain=0.85)
        place(fx, blip(1500, 2300, 0.05), fr(f0) + 0.004, gain=0.22)
        place(fx, thunk(170), fr(f0), gain=0.22)
    for i, f0 in enumerate(END_LINES):
        place(fx, thunk(150 - 12 * i), fr(f0), gain=0.3)
        place(fx, twinkle(105 - 5 * i), fr(f0), gain=0.14)
    # the loop: a reversed cymbal and a soft riser into the hit of frame 0
    rc = rev_cymbal(1.3)
    place(fx, rc, TOTAL - len(rc) / SR, gain=0.34)
    place(fx, riser(fr(TOTAL * FPS - 1300), 300, 7000), fr(1300), gain=0.16)

    # ── the mix ──
    d3 = duck[:, None]
    bass *= d3
    pads *= 0.35 + 0.65 * d3
    lead_wet = reverb(lead, IR_ROOM, wet=0.22)
    bells_wet = reverb(bells, IR_HALL, wet=0.6)
    pads_wet = reverb(pads, IR_HALL, wet=0.28)
    fx_wet = reverb(fx, IR_ROOM, wet=0.12)
    drums_wet = reverb(drums, IR_ROOM, wet=0.05)
    mix = drums_wet * 1.0 + bass * 0.62 + pads_wet * 1.75 + lead_wet * 2.4 + bells_wet * 1.9 + fx_wet * 1.0 + thin * 1.8
    mix = mix + filt(mix, 'hp', 8500) * 0.55  # air: the hats, the bells and the twinkles a little brighter
    # the two silences are real silences (reverb tails cut), and the loop point is clean
    for hit_f in (HIT, HERO):
        a, b = int(fr(hit_f - 8) * SR), int(fr(hit_f) * SR)
        n = int(0.012 * SR)
        mix[a - n:a] *= np.linspace(1, 0, n)[:, None]
        mix[a:b] = 0
    n = int(0.004 * SR)
    mix[-n:] *= np.linspace(1, 0.6, n)[:, None]
    return mix


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(F, 'work', 'audio', 'track14.wav')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    y = master(build(), ceiling_db=-2.4)   # AAC overshoots: the encoded peak stays under -1 dBTP
    write_wav(out, y)
    print(f'{out}: {len(y) / SR:.3f} s')
