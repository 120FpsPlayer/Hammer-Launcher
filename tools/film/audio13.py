"""The soundtrack of TikTok #13 („ZNAJOMY WSZEDŁ DO GRY”), composed and synthesised here (no samples, no voices): UK
garage / 2-step at 133.33 BPM in C# minor – the broken 2-step kick (beat 1 and the „and” of 3), a tight snare and clap
on 2 and 4, heavily shuffled 16th hats and woody rims, a bouncy sub bass that slides between notes and jumps octaves,
warm minor-9 chord stabs (a garage organ with an electric-piano tine) on the off-beats, and vocal-like synth chops
(formant filters on a pulse wave with a scoop into each note – sounds sung, has no voice and no words).

Two sounds are the launcher's own, untouched: the chime of the note above the game (assets/audio/notify.ogg – it rings
at frame 0, when the note slides in at frame 216 and on the end card at frame 972; its two notes, B5 → E6, sit in
every chord under them) and the launcher's button click (assets/audio/click.ogg) on the clicks inside the launcher.

One beat = 27 frames at 60 fps (0.45 s), one bar = 1.8 s, 11 bars = 19.8 s. A different world from #4/#7 (drum & bass
171.43), #5 (phonk 128.57), #6 (hardstyle 150), #8 (jersey club 144) and #9 (four-on-the-floor bass house in F minor
with a growl bass – same tempo, but here no straight kick, no growl: a 2-step groove with a sine sub and chops).

    python3 audio13.py [out.wav]        → work/audio/track13.wav (48 kHz stereo), about -14 LUFS, peak <= -1 dBTP

The timeline (frames) is the one of render/film13.js – change both. The building blocks (filters, drums, the mastering
chain) come from audio.py, audio5.py and audio6.py, which are only imported, not changed.
"""
import os
import sys
import wave

import numpy as np

import audio as A
from audio import SR, boom, click, crash, drive, expdec, fade, filt, hat, master, noise, note, place, reverb, reverb_ir, reverse, riser, saw, smash, snare, sweep_filt, t_axis, whoosh, write_wav
from audio5 import blip, clap, rim, thunk, widen
from audio6 import glock, pop, shaker

F = os.path.dirname(os.path.abspath(__file__))
FPS = 60
BEAT = 27 / FPS
BAR = 4 * BEAT
S16 = BEAT / 4
BARS = 11
TOTAL = BARS * BAR
N = int(round(TOTAL * SR))
rng = A.rng
SWING = 0.32 * S16   # the garage shuffle: every second 16th comes late (about 66 %)


def fr(f):
    """Film frame → seconds."""
    return f / FPS


def at(bar, step=0.0):
    return bar * BAR + step * S16


def sw(bar, s):
    """A 16th on the shuffled grid."""
    return at(bar, s) + (SWING if int(s) % 2 else 0.0)


# the film's timeline (frames) – the same numbers as render/film13.js
PUNCH = 27                       # the headline punches
ZOOM = 54                        # the headline flies off, the camera dives into the note
STICK = 61                       # NAWET NAD GRĄ NA PEŁNYM EKRANIE
GAME = 108                       # the other game, full screen
GAME_HITS = [108, 135, 162]      # targets hit on the beats
MONITOR = 189                    # whip: the game is a screen, seen from outside
NOTE_IN = 216                    # THE NOTE slides in (its real chime)
GAME_HIT2 = 243                  # the game goes on (the note never takes the mouse)
ESC = 324                        # Esc: the game pauses, a pointer appears
CLICK_NOTE = 378                 # the click on the note
MODAL = 405                      # the launcher in front, the invitation opens (take zaproszenie13 frame 6)
CLICK_DODAJ = 486                # „Dodaj serwer” (the real click)
CLICK_GRAJ = 540                 # „Graj” (the real click)
TOGETHER = 567                   # I GRACIE RAZEM – the drawn heads
HEADS = [581, 588]
ZNAJOMI = 648                    # the Znajomi page (take znajomi13 frame 0)
STATUS = [675, 682, 689, 695]    # the four statuses light up (16ths)
PRIVACY = 756                    # Prywatność
CLICK_OFF = 783                  # „Pokazuj serwer…” off (the real click)
CLICK_ON = 810                   # … and on again
NOTIFY = 837                     # „Powiadamiaj, gdy znajomy zacznie grać”
RECAP = [864, 891, 918]          # the three points
BUILD = 945                      # the build into the end card
END = 972                        # the big hit, the end card
END_LINES = [999, 1026, 1053]
LOOP = 1158                      # the last half second winds back into frame 0

# C# minor: minor/major 9 chords (voicing, bass root)
CHORDS = {
    'C#m9': ([56, 59, 63, 64], 37),      # G#3 B3 D#4 E4   / C#2
    'Amaj9': ([56, 59, 61, 64], 33),     # G#3 B3 C#4 E4   / A1
    'F#m9': ([57, 61, 64, 68], 42),      # A3 C#4 E4 G#4   / F#2
    'Emaj9': ([56, 59, 63, 66], 40),     # G#3 B3 D#4 F#4  / E2
    'G#7': ([56, 60, 63, 66], 44),       # G#3 B#3 D#4 F#4 / G#2 (the build only)
}
PROG = ['C#m9', 'Amaj9', 'C#m9', 'F#m9', 'Amaj9', 'Emaj9', 'C#m9', 'Amaj9', 'F#m9', 'C#m9', 'Amaj9', 'F#m9']
CS5, E5, FS5, GS5, B5, CS6, E6 = 73, 76, 78, 80, 83, 85, 88

# ───────────────────────────── the launcher's own sounds ─────────────────────────────


def load(path, stereo=True):
    w = wave.open(path)
    x = np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(np.float64) / 32768
    x = x.reshape(-1, w.getnchannels())
    return x if stereo else x.mean(axis=1)


CHIME = load(os.path.join(F, 'work', 'audio', 'notify.wav'))          # assets/audio/notify.ogg of the launcher
UICLICK = load(os.path.join(F, 'work', 'audio', 'uiclick.wav'), False)  # assets/audio/click.ogg of the launcher

# ───────────────────────────── instruments ─────────────────────────────


def gkick(punch=1.0):
    """The garage kick: short and round, a knock on top – it must leave room for the bouncing sub."""
    d = 0.3
    t = t_axis(d)
    f = 52 + 140 * np.exp(-t / 0.025) + 700 * np.exp(-t / 0.003)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.085)
    c = filt(noise(0.006), 'hp', 3000) * expdec(0.006, 0.0015) * 0.8
    body[: len(c)] += c * punch
    x = drive(body * 1.8, 2.2)
    x = x + 0.25 * filt(drive(filt(x, 'bp', 180, 0.9) * 3, 2.0), 'hp', 120)
    return fade(x, 0.0003, 0.03)


def gsnare():
    """The 2-step snare: a tight crack with a little ring, layered with a short clap."""
    d = 0.22
    t = t_axis(d)
    tone = np.sin(2 * np.pi * 205 * t) * np.exp(-t / 0.03) * 0.7 + np.sin(2 * np.pi * 330 * t) * np.exp(-t / 0.02) * 0.3
    nz = filt(filt(noise(d), 'hp', 1500), 'lp', 9000) * np.exp(-t / 0.05)
    x = drive((tone + nz * 1.1) * 1.5, 1.8)
    c = clap(0.05)
    x[: min(len(x), len(c))] += c[: min(len(x), len(c))] * 0.55
    return fade(x, 0.0002, 0.02)


def woodrim(pitch=1.0):
    """A woody rimshot / clave for the syncopations."""
    d = 0.07
    t = t_axis(d)
    x = np.sin(2 * np.pi * 1180 * pitch * t) * np.exp(-t / 0.012) + 0.4 * np.sin(2 * np.pi * 2550 * pitch * t) * np.exp(-t / 0.006)
    x[: int(0.003 * SR)] += filt(noise(0.003), 'hp', 3500) * 0.7
    return fade(x, 0.0002, 0.01)


def sub_line(events, dur_total, glide=0.028):
    """The bouncy sub: one sine that slides between the notes (portamento) and is gated per note.
    events: [(t, midi, length)] in seconds, relative to the start of the buffer."""
    n = int(dur_total * SR)
    freq = np.zeros(n)
    amp = np.zeros(n)
    last = None
    for t0, m, ln in events:
        i0 = int(t0 * SR)
        i1 = min(n, int((t0 + ln) * SR))
        if i0 >= n:
            continue
        f1 = note(m)
        f0 = note(last) if last is not None else f1
        k = np.arange(i1 - i0) / SR
        freq[i0:i1] = f1 + (f0 - f1) * np.exp(-k / glide)
        a = np.minimum(1, k / 0.004) * np.clip((ln - k) / 0.02, 0, 1) * (0.82 + 0.18 * np.exp(-k / 0.08))
        amp[i0:i1] = a
        last = m
    # hold the pitch through the gaps (no clicks when the next note slides in)
    idx = np.where(freq > 0, np.arange(n), 0)
    np.maximum.accumulate(idx, out=idx)
    freq = freq[idx]
    if freq[0] == 0:
        freq[freq == 0] = 50.0
    ph = 2 * np.pi * np.cumsum(freq) / SR
    x = np.sin(ph) + 0.22 * np.sin(2 * ph) + 0.08 * np.sin(3 * ph)
    return drive(x * amp * 1.4, 1.6)


def organ(tones, dur, bright=1.0):
    """The warm garage stab: an organ (drawbar sines with a percussive 3rd harmonic) and an electric-piano tine (FM)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for k, m in enumerate(tones):
        f = note(m)
        perc = np.exp(-t / 0.05)
        org = np.sin(2 * np.pi * f * t) + 0.55 * np.sin(4 * np.pi * f * t) + 0.45 * perc * bright * np.sin(6 * np.pi * f * t) + 0.12 * np.sin(8 * np.pi * f * t)
        idx = 1.6 * np.exp(-t / 0.09) + 0.25
        ep = np.sin(2 * np.pi * f * t + idx * np.sin(2 * np.pi * f * t)) + 0.25 * bright * np.sin(2 * np.pi * f * 7.02 * t) * np.exp(-t / 0.03)
        x = org * 0.55 + ep * 0.6
        pan = (k - (len(tones) - 1) / 2) * 0.3
        detune = 1 + 0.0025 * (k % 2 * 2 - 1)
        xr = np.sin(2 * np.pi * f * detune * t) * 0.5 + ep * 0.6
        out[:, 0] += x * (0.5 - pan * 0.5)
        out[:, 1] += xr * (0.5 + pan * 0.5)
    env = np.minimum(1, t / 0.003) * (0.5 * np.exp(-t / 0.07) + 0.5 * np.exp(-t / 0.5)) * np.clip((dur - t) / 0.025, 0, 1)
    out = np.tanh(out * env[:, None] * 1.6 / len(tones) * 1.8)
    return filt(filt(out, 'hp', 170), 'lp', 7000)


def epad(tones, dur, cut=2200):
    """A soft electric-piano bed with tremolo (held chords: the hook, the breaks)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    trem = 0.75 + 0.25 * np.sin(2 * np.pi * 4.4 * t)
    for k, m in enumerate(tones):
        f = note(m)
        idx = 1.2 * np.exp(-t / 0.2) + 0.15
        x = np.sin(2 * np.pi * f * t + idx * np.sin(2 * np.pi * f * t)) * np.exp(-t / 2.5)
        out[:, 0] += x * trem * (0.6 if k % 2 else 0.4)
        out[:, 1] += x * (1.5 - trem) * (0.4 if k % 2 else 0.6)
    env = np.minimum(1, t / 0.02) * np.clip((dur - t) / 0.15, 0, 1)
    return filt(filt(out * env[:, None] / len(tones) * 1.4, 'lp', cut), 'hp', 150)


VOWELS = {'a': (800, 1200, 2600), 'o': (500, 850, 2500), 'e': (480, 1800, 2600), 'u': (330, 800, 2300), 'i': (300, 2200, 3000)}


def chop(midi, dur, vowel='a', scoop=3.0, gain=1.0):
    """A vocal-like chop: a pulse wave scooping up into the note, through three formant band-passes (sounds sung, has
    no voice and no words), a breath at the start, vibrato on the long ones. Stereo (two slightly detuned copies)."""
    n = int((dur + 0.03) * SR)
    t = np.arange(n) / SR
    f = note(midi) * 2 ** ((-scoop * np.exp(-t / 0.03)) / 12) * (1 + 0.006 * np.sin(2 * np.pi * 5.6 * t) * np.clip((t - 0.12) / 0.1, 0, 1))
    out = np.zeros((n, 2))
    F1, F2, F3 = VOWELS[vowel]
    for c, det in ((0, 0.997), (1, 1.003)):
        ph = np.cumsum(f * det) / SR % 1.0
        sw_ = saw(f * det, (n + 0.5) / SR, 0.3 * c)[:n]
        src = np.where(ph < 0.32, 1.0, -0.47) + 0.4 * sw_
        src = src - src.mean()
        breath = filt(noise((n + 0.5) / SR)[:n], 'hp', 1200) * np.exp(-t / 0.025) * 0.6
        s = src + breath
        y = filt(s, 'bp', F1, 3.0) * 1.3 + filt(s, 'bp', F2, 4.0) * 0.9 + filt(s, 'bp', F3, 5.0) * 0.35
        out[:, c] = y
    env = np.minimum(1, t / 0.008) * np.clip((dur - t) / 0.03, 0, 1) * (0.75 + 0.25 * np.exp(-t / 0.06))
    return filt(out * env[:, None] * gain * 2.2, 'hp', 220)


def zap():
    """A target hit in the drawn game: a laser-tag zap sliding down, a crunchy tick and a low thump (no gunshot)."""
    d = 0.22
    t = t_axis(d)
    f = 300 + 2100 * np.exp(-t / 0.03)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.06) * 0.8
    crunch = filt(noise(0.05), 'bp', 2400, 1.2) * expdec(0.05, 0.012) * 1.4
    x[: len(crunch)] += crunch
    th = np.sin(2 * np.pi * np.cumsum(90 + 120 * np.exp(-t / 0.015)) / SR) * np.exp(-t / 0.05)
    x += th * 0.8
    tick = np.sin(2 * np.pi * 3400 * t) * np.exp(-t / 0.008) * 0.5
    return fade(drive((x + tick) * 1.4, 1.8), 0.0002, 0.02)


def burst():
    """The target bursting into voxels: a short shatter of small dry knocks."""
    out = np.zeros(int(0.35 * SR))
    for _ in range(18):
        i = int(rng.exponential(0.06) * SR)
        d = rng.uniform(0.01, 0.03)
        tt = t_axis(d)
        g = np.sin(2 * np.pi * rng.uniform(900, 2600) * tt) * np.exp(-tt / (d * 0.3))
        if i + len(g) < len(out):
            out[i:i + len(g)] += g * rng.uniform(0.1, 0.35)
    return out


def keyclack():
    """A keyboard key pressed (Esc): two clicks – the key going down and the plastic hitting the bottom."""
    out = np.zeros(int(0.12 * SR))
    for t0, f0, g in ((0.0, 3200, 0.9), (0.018, 1500, 0.7)):
        d = 0.03
        tt = t_axis(d)
        x = filt(noise(d), 'bp', f0, 1.6) * np.exp(-tt / 0.004) + np.sin(2 * np.pi * f0 * 0.3 * tt) * np.exp(-tt / 0.006) * 0.4
        i = int(t0 * SR)
        out[i:i + len(x)] += x * g
    return fade(out, 0.0002, 0.01)


def sparkle(dur=0.4, base=CS6):
    """A quick glockenspiel run upwards (C# minor pentatonic)."""
    out = np.zeros(int(dur * SR) + int(0.8 * SR))
    for k, m in enumerate((base, base + 3, base + 5, base + 7, base + 10)):
        g = glock(m, 0.7, 0.8 - 0.1 * k)
        i = int(k * dur / 5 * SR)
        out[i:i + len(g)] += g
    return out


# ───────────────────────────── the arrangement ─────────────────────────────
KICKS = {'A': [0, 10], 'B': [0, 7, 10], 'C': [0, 10, 13]}
STABS = [(2, 1.3), (5, 1.0), (8, 2.2), (11, 1.0), (14, 1.6)]
BASS = [(0, 0, 2.6), (3, 12, 0.9), (6, 0, 1.8), (10, 0, 2.3), (13, 7, 0.9), (14, 12, 1.5)]
RIMS = [3, 6, 11, 14]
# the chop hook (two bars): (step, midi, vowel, length in 16ths)
HOOK_A = [(0, GS5, 'o', 2), (3, B5, 'a', 1), (6, GS5, 'e', 1), (8, FS5, 'o', 2), (11, E5, 'a', 1), (14, FS5, 'u', 2)]
HOOK_B = [(0, CS6, 'a', 1.5), (3, B5, 'o', 1), (5, GS5, 'a', 1), (8, GS5, 'e', 2), (11, FS5, 'o', 1), (13, E5, 'a', 1), (14, GS5, 'o', 2)]


def build():
    drums = np.zeros((N, 2))
    tops = np.zeros((N, 2))
    sub = np.zeros((N, 2))
    keys = np.zeros((N, 2))
    chops = np.zeros((N, 2))
    bells = np.zeros((N, 2))
    fx = np.zeros((N, 2))
    duck = np.ones(N)

    K = gkick()
    SN = gsnare()
    HC, HO = hat(False, 1.08), hat(True, 1.0)
    bass_events = []

    def kick_at(t, gain=1.0):
        place(drums, K, t, 0.85 * gain)
        i = int(t * SR)
        if 0 <= i < N:
            seg = duck[i:i + int(0.25 * SR)]
            seg *= 1 - 0.4 * gain * np.exp(-np.arange(len(seg)) / (0.07 * SR))

    def groove(bar, level=1.0, kicks='A', snares=True, hats=True, rims=True, bass=True, frm=0, until=16):
        if kicks:
            for s in KICKS[kicks]:
                if frm <= s < until:
                    kick_at(sw(bar, s), level)
        if snares:
            for s in (4, 12):
                if frm <= s < until:
                    place(drums, SN, at(bar, s), 0.55 * level)
        if hats:
            for s in range(max(frm, 0), until):
                if s % 4 == 2:
                    place(tops, HO, sw(bar, s), 0.2 * level, 0.45)
                else:
                    place(tops, HC, sw(bar, s), (0.17 if s % 2 else 0.11) * level, -0.45 if s % 2 else 0.2)
                if s % 2:
                    place(tops, shaker(False), sw(bar, s), 0.08 * level, 0.65 if s % 4 == 1 else -0.6)
        if rims:
            for s in RIMS:
                if frm <= s < until:
                    place(drums, woodrim(1.0 if s % 4 else 1.12), sw(bar, s), 0.2 * level, 0.3 if s > 8 else -0.3)
        if bass:
            root = CHORDS[PROG[bar]][1]
            for s, off, ln in BASS:
                if frm <= s < until:
                    bass_events.append((sw(bar, s), root + off, ln * S16 * 0.95, level))

    def stabs(bar, level=1.0, frm=0, until=16, bright=1.0, chord=None):
        tones = CHORDS[chord or PROG[bar]][0]
        for s, ln in STABS:
            if frm <= s < until:
                place(keys, organ(tones, ln * S16, bright), sw(bar, s), 0.42 * level)

    def hook(bar, which, level=1.0, frm=0, until=16):
        for s, m, v, ln in (HOOK_A if which == 'A' else HOOK_B):
            if frm <= s < until:
                place(chops, chop(m, ln * S16 * 0.92, v), sw(bar, s), 0.3 * level)

    def whip(f0, gain=0.5, pan=0.0, d=0.3):
        place(fx, whoosh(d, 400, 6800, peak=0.85), fr(f0) - d * 0.85, gain, pan)

    def chime(f0, gain=1.0):
        place(fx, CHIME, fr(f0), gain)

    def uiclick(f0, gain=1.0):
        place(fx, UICLICK, fr(f0), gain)

    # ── bar 0: the hook – the chime first, then the punch, the dive into the note ───────────────────
    chime(0, 1.15)
    place(keys, epad(CHORDS['C#m9'][0], BAR * 0.98, cut=1600), 0.0, 0.55)
    bass_events.append((0.0, 37, BEAT * 0.9, 0.9))
    place(chops, chop(GS5, 0.42, 'o', scoop=4), fr(4), 0.18, )
    place(fx, thunk(150), fr(PUNCH), 0.6)                                          # the headline punches
    kick_at(fr(PUNCH), 1.0)
    place(drums, SN, fr(PUNCH) + 0.002, 0.25)
    groove(0, 0.7, kicks=None, snares=False, rims=False, bass=False, frm=5, until=8)
    whip(ZOOM, 0.55, 0.0, 0.36)                                                    # the dive into the note
    place(fx, boom(0.9, 80, 40, 0.25), fr(ZOOM), 0.5)
    place(tops, crash(1.0), fr(ZOOM), 0.3, 0.2)
    kick_at(fr(ZOOM), 0.9)
    place(fx, thunk(190), fr(STICK), 0.55)                                         # NAWET NAD GRĄ …
    place(fx, blip(640, 980, 0.07), fr(81), 0.25, 0.2)                              # „np. gdy grasz w inną grę”
    hook(0, 'A', 0.85, frm=8, until=12)
    groove(0, 0.75, kicks='A', snares=True, rims=True, bass=True, frm=8)
    for k in range(4):                                                             # a rim fill into the game
        place(drums, woodrim(1.25 + 0.1 * k), at(0, 12 + k), 0.25 + 0.05 * k, -0.3 + 0.2 * k)
    whip(GAME, 0.5, 0.0)

    # ── bar 1: the other game – the full 2-step groove, targets hit on the beats ────────────────────
    place(tops, crash(1.1), at(1), 0.26, -0.2)
    groove(1, 1.0, kicks='A')
    stabs(1, 0.9)
    hook(1, 'A', 0.8, until=8)
    for k, f0 in enumerate(GAME_HITS):
        place(fx, zap(), fr(f0), 0.55, (-0.25, 0.25, 0.0)[k])
        place(fx, burst(), fr(f0) + 0.02, 0.5, (-0.25, 0.25, 0.0)[k])
    place(fx, thunk(180), fr(GAME + 2), 0.45)                                      # GRASZ W INNĄ GRĘ
    place(fx, thunk(140), fr(162 + 2), 0.5)                                        # …A ZIOMEK ODPALA MINECRAFTA
    whip(MONITOR, 0.45, 0.2)
    place(fx, thunk(160), fr(MONITOR + 2), 0.4)                                    # GRASZ DALEJ…
    place(drums, SN, sw(1, 13), 0.3)
    place(drums, SN, sw(1, 15), 0.38)

    # ── bar 2: THE NOTE – the groove stops, the real chime rings, the game goes on ───────────────────
    chime(NOTE_IN, 1.25)
    place(keys, epad(CHORDS['C#m9'][0], BEAT * 2.1, cut=2600), fr(NOTE_IN), 0.6)
    bass_events.append((fr(NOTE_IN), 37, BEAT * 1.9, 0.85))
    place(fx, boom(0.7, 70, 38, 0.2), fr(NOTE_IN), 0.3)
    place(bells, glock(E6, 0.9), fr(NOTE_IN) + 0.32, 0.12, 0.4)                    # an answer to the chime, far away
    place(fx, zap(), fr(GAME_HIT2), 0.5, 0.3)                                      # the game keeps the mouse
    place(fx, burst(), fr(GAME_HIT2) + 0.02, 0.4, 0.3)
    groove(2, 0.85, kicks='A', snares=True, rims=True, bass=True, frm=4, until=8)
    groove(2, 1.0, kicks='C', frm=8)
    stabs(2, 0.85, frm=8)
    hook(2, 'B', 0.75, frm=8)
    place(fx, thunk(170), fr(NOTE_IN + 2), 0.45)
    place(fx, thunk(150), fr(GAME_HIT2 + 2), 0.4)
    for k, f0 in enumerate((270, 277)):                                            # the two pills: NIE ZABIERA MYSZKI, CICHY DŹWIĘK
        place(fx, blip(700 + 180 * k, 1050 + 260 * k, 0.07), fr(f0), 0.3, -0.2 + 0.4 * k)

    # ── bar 3: Esc – the game pauses (the music sinks under a low-pass), a click on the note ──────────
    place(fx, keyclack(), fr(ESC), 0.9)
    groove(3, 0.95, kicks='B')
    stabs(3, 0.85)
    place(fx, whoosh(0.35, 700, 3000, peak=0.7), fr(351), 0.12, 0.3)               # the pointer travels
    place(fx, click(), fr(CLICK_NOTE), 0.9)                                        # the click on the note
    place(fx, blip(760, 1140, 0.09), fr(CLICK_NOTE + 1), 0.35)
    place(fx, riser(fr(MODAL - CLICK_NOTE), 500, 7000), fr(CLICK_NOTE), 0.32)
    whip(MODAL, 0.5, -0.1)
    place(fx, thunk(160), fr(MODAL), 0.45)
    place(fx, thunk(170), fr(ESC + 2), 0.35)                                       # CHCESZ DO NIEGO?

    # ── bars 4–5: the invitation – „Dodaj serwer”, „Graj”, and you play together ────────────────────
    place(tops, crash(1.0), at(4), 0.24, 0.2)
    for bar in (4, 5):
        groove(bar, 1.0, kicks='A' if bar == 4 else 'C')
        stabs(bar, 0.95)
    hook(4, 'A', 0.7, until=8)
    place(fx, thunk(180), fr(432 + 2), 0.45)                                       # PROSTO DO JEGO ŚWIATA
    place(fx, thunk(150), fr(459 + 2), 0.45)                                       # BEZ SERWERA
    uiclick(CLICK_DODAJ, 1.0)                                                      # „Dodaj serwer” (the launcher's click)
    place(fx, blip(880, 1320, 0.09), fr(CLICK_DODAJ + 3), 0.32, 0.2)
    uiclick(CLICK_GRAJ, 1.0)                                                       # „Graj”
    place(bells, sparkle(0.35, CS6), fr(CLICK_GRAJ + 2), 0.22, 0.1)
    whip(TOGETHER, 0.45, 0.2)
    place(fx, thunk(170), fr(TOGETHER + 2), 0.5)                                   # I GRACIE RAZEM
    hook(5, 'B', 1.0, frm=4)
    place(fx, thunk(190), fr(621), 0.45)                                           # 3 KLIKNIĘCIA
    for k, f0 in enumerate(HEADS):
        place(fx, pop((CS6, GS5 + 12)[k]), fr(f0), 0.55, (-0.3, 0.3)[k])
        place(bells, glock((CS6, E6)[k], 0.6), fr(f0), 0.2, (-0.3, 0.3)[k])

    # ── bars 6–7: Znajomi – who plays and where, the privacy switches ───────────────────────────────
    whip(ZNAJOMI, 0.5, -0.2)
    place(tops, crash(1.0), fr(ZNAJOMI), 0.22, -0.2)
    for bar in (6, 7):
        groove(bar, 1.0, kicks='A' if bar == 6 else 'B')
        stabs(bar, 0.85)
    place(fx, thunk(180), fr(ZNAJOMI + 2), 0.45)                                   # ZAKŁADKA ZNAJOMI
    for k, f0 in enumerate(STATUS):
        place(fx, blip(620 + 110 * k, 930 + 165 * k, 0.06), fr(f0), 0.26, -0.3 + 0.2 * k)
    place(fx, thunk(150), fr(702 + 2), 0.42)                                       # WIDZISZ, KTO GRA I GDZIE
    place(fx, blip(820, 1230, 0.07), fr(729), 0.25, 0.3)                            # „Dołącz” → zaproszenie
    place(fx, thunk(140), fr(949), 0.4)                                            # EKIPA WCHODZI…
    whip(PRIVACY, 0.35, 0.2, 0.26)
    place(fx, thunk(180), fr(PRIVACY + 2), 0.45)                                   # TY DECYDUJESZ, CO WIDAĆ
    uiclick(CLICK_OFF, 0.95)
    place(fx, blip(900, 600, 0.08), fr(CLICK_OFF + 2), 0.3, 0.2)
    uiclick(CLICK_ON, 0.95)
    place(fx, blip(600, 900, 0.08), fr(CLICK_ON + 2), 0.3, 0.2)
    place(bells, glock(GS5 + 12, 0.7), fr(NOTIFY), 0.2, -0.2)
    hook(7, 'A', 0.7, frm=8)

    # ── bar 8: the three points, then the build ─────────────────────────────────────────────────────
    groove(8, 1.0, kicks='C', until=12)
    stabs(8, 1.0, until=12, bright=1.2)
    for k, f0 in enumerate(RECAP):
        place(fx, thunk(190 - 20 * k), fr(f0) + 0.004, 0.5)
        place(bells, glock((GS5, B5, CS6)[k] + 12, 0.6), fr(f0), 0.2, (-0.3, 0.0, 0.3)[k])
        place(chops, chop((GS5, B5, CS6)[k], BEAT * 0.4, ('o', 'a', 'e')[k]), fr(f0), 0.28)
    # beat 4: the groove drops out, a snare roll and a riser, the chord turns to G#7
    for k in range(12):
        place(drums, SN, fr(BUILD) + k * S16 / 3, 0.12 + 0.035 * k)
    place(fx, riser(BEAT, 500, 10000), fr(BUILD), 0.55)
    place(keys, epad(CHORDS['G#7'][0], BEAT, cut=3000), fr(BUILD), 0.6)
    bass_events.append((fr(BUILD), 44, BEAT * 0.95, 0.9))
    place(fx, reverse(crash(0.6)), fr(END) - 0.6, 0.5)
    place(fx, whoosh(0.32, 300, 5000, peak=0.9), fr(END) - 0.29, 0.7)

    # ── bars 9–10: the big hit, the end card – the chime once more, the full groove and the hook ─────
    t = fr(END)
    place(fx, boom(2.0, 88, 33, 0.55), t, 1.1)
    place(fx, smash(0.8), t, 0.45)
    place(tops, crash(1.9), t, 0.5, -0.2)
    place(tops, crash(1.6), t + 0.004, 0.4, 0.4)
    kick_at(t, 1.1)
    chime(END + 2, 1.0)
    for k, f0 in enumerate(END_LINES):
        place(fx, pop((CS6, E6, GS5 + 12)[k]), fr(f0), 0.4, -0.3 + 0.3 * k)
        place(fx, thunk(170 - 15 * k), fr(f0) + 0.004, 0.35)
    for bar in (9, 10):
        last = bar == 10
        until = 12 if last else 16
        groove(bar, 1.0, kicks='A' if bar != 10 else 'C', until=until, frm=0 if bar != 9 else 0)
        stabs(bar, 0.85, until=until, bright=1.15)
        hook(bar, 'A' if bar % 2 else 'B', 0.95, until=until)
    # the last half second winds back into the hook (frame 0 starts with the chime)
    t = fr(LOOP)
    place(keys, epad(CHORDS['C#m9'][0], TOTAL - t, cut=1400), t, 0.4)
    place(fx, whoosh(0.5, 280, 5000, peak=0.95), TOTAL - 0.5, 0.5)
    place(fx, reverse(crash(0.45)), TOTAL - 0.45, 0.28)

    # ── the bass: one sliding sine through the whole film ──────────────────────────────────────────
    bass_events.sort()
    ev = [(t0, m, ln) for t0, m, ln, _ in bass_events]
    lv = np.zeros(N)
    for t0, m, ln, g in bass_events:
        i0, i1 = int(t0 * SR), min(N, int((t0 + ln) * SR))
        lv[i0:i1] = g
    line = sub_line(ev, TOTAL) * lv
    # a growl-free mid layer of the same line, so phone speakers (nothing under ~150 Hz) still hear the bounce
    mid = filt(filt(drive(line * 2.5, 3.0), 'hp', 160, order=2), 'lp', 900) * 0.55
    sub[:, 0] += line + mid
    sub[:, 1] += line + mid

    # ── the pause: from Esc to the click, the music sinks under a low-pass (the game's menu) ─────────
    music = drums * 1.0 + tops * 1.45 + widen(keys, 0.45) * 1.05 * duck[:, None] + widen(chops, 0.3) * 0.95 * duck[:, None] + sub * 0.52 * duck[:, None]
    cut = np.full(N, 18000.0)
    tt = np.arange(N) / SR
    a, b, c = fr(ESC), fr(CLICK_NOTE), fr(MODAL)
    m1 = (tt >= a) & (tt < b)
    cut[m1] = 18000 * (650 / 18000) ** np.minimum(1, (tt[m1] - a) / 0.12)
    m2 = (tt >= b) & (tt < c)
    cut[m2] = 650 * (18000 / 650) ** (((tt[m2] - b) / (c - b)) ** 1.6)
    seg = slice(int((a - 0.05) * SR), int((c + 0.05) * SR))
    for ch in (0, 1):
        music[seg, ch] = sweep_filt(music[seg, ch], 'lp', cut[seg], q=0.9)

    # ── the mix ─────────────────────────────────────────────────────────────────────────────
    room = reverb_ir(0.7, 0.12, 300, 8000, seed=13)
    hall = reverb_ir(1.8, 0.4, 400, 7000, seed=17)
    plate = reverb_ir(1.2, 0.28, 600, 9000, seed=19)
    music = reverb(music, room, 0.06)
    chops_wet = widen(reverb(chops * duck[:, None], plate, 0.35), 0.35) - chops * duck[:, None]   # (the dry chops are in `music`)
    bells = widen(reverb(bells, hall, 0.35), 0.4)
    fx = reverb(fx, hall, 0.12)
    keys_wet = widen(reverb(keys * duck[:, None], hall, 0.22), 0.4) - keys * duck[:, None]
    build.stems = dict(music=music, chops_wet=chops_wet * 0.9, keys_wet=keys_wet * 0.9, bells=bells, fx=fx * 0.85)
    mix = sum(build.stems.values())
    tail = int(0.02 * SR)
    mix[-tail:] *= np.linspace(1, 0, tail)[:, None]
    return mix


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(F, 'work', 'audio', 'track13.wav')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    final = master(build(), ceiling_db=-2.6)   # AAC adds about 0.9 dB of overshoot: the encoded film stays below -1 dBTP
    write_wav(out, final)
    print('wrote', out, f'{len(final) / SR:.3f} s')
