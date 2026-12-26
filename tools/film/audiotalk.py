"""The voice of Hammer Bot and the common bed of the talking films (#18 – #20), synthesised here: no samples, no recorded or cloned
voices. The bot speaks in syllables of a machine: every vowel of the real word becomes a short buzz through that vowel's two
formants, so the ear hears the rhythm and the melody of the sentence while the words stand on the picture.

The clock of the words is render/talk.js' (wordLen): change both.
"""
import json
import os
import re

import numpy as np

import audio as A
from audio import SR, expdec, fade, filt, noise, place

F = os.path.dirname(os.path.abspath(__file__))
FPS = 60
VOWELS = 'aąeęioóuy'
FORMANTS = {'a': (820, 1250), 'ą': (620, 980), 'e': (560, 1850), 'ę': (560, 1700), 'i': (310, 2350), 'o': (520, 900), 'ó': (360, 760), 'u': (360, 760), 'y': (400, 1650)}
rng = np.random.default_rng(1820)


def fr(f):
    return f / FPS


def vowels(word):
    w = re.sub(r'i(?=[aąeęioóuy])', '', word.lower())
    return [c for c in w if c in VOWELS] or ['e']


def syllables(word):
    """As talk.js counts them (its pattern keeps the letter i when no vowel follows)."""
    return max(1, len([c for c in re.sub(r'i(?=[aąeęioóuy])', '', word, flags=re.I).lower() if c in VOWELS]))


def word_len(word):
    return 6 + 5 * syllables(word) + (5 if re.search(r'[.,!?…]$', word) else 0)


def timeline(n):
    return json.load(open(os.path.join(F, 'render', f'timeline{n}.json'), encoding='utf8'))


def words(line):
    f = line['f']
    out = []
    for raw in line['t'].split(' '):
        text = raw.replace('*', '')
        n = word_len(text)
        out.append((f, f + n, text, '*' in raw))
        f += n
    return out


def syllable(v, dur, f0, f1, robot=True, buzz=0.3):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = np.linspace(f0, f1, n)
    ph = np.cumsum(f) / SR
    saw = 2 * (ph % 1) - 1
    sq = np.where(ph % 1 < 0.42, 1.0, -1.0)
    x = saw * 0.6 + sq * 0.4
    a, b = FORMANTS[v]
    y = filt(x, 'bp', a, q=5.0) * 1.0 + filt(x, 'bp', b, q=7.0) * 0.8 + filt(x, 'lp', 420) * 0.3
    if robot:
        y = y * (1 - buzz + buzz * np.sign(np.sin(2 * np.pi * 62 * t))) + 0.12 * filt(np.sin(2 * np.pi * 2 * f[0] * t) * np.abs(y), 'hp', 900)
    env = np.minimum(1, t / 0.008) * np.minimum(1, (dur - t) / 0.03) * (0.75 + 0.25 * np.exp(-t / 0.05))
    return y * np.clip(env, 0, 1)


def consonant(c):
    if c in 'sśzźżcćčf':
        d = 0.045
        return filt(noise(d), 'hp', 4200) * expdec(d, 0.018) * 0.5
    if c in 'ptkbdg':
        d = 0.02
        return filt(noise(d), 'bp', 1800, q=0.8) * expdec(d, 0.006) * 0.7
    d = 0.03
    return filt(noise(d), 'lp', 900) * expdec(d, 0.012) * 0.25


def say(buf, line, base=165, robot=True, gain=0.55, pan=0.0):
    ws = words(line)
    for k, (f0, f1, text, mark) in enumerate(ws):
        vs = vowels(text)
        last = k == len(ws) - 1
        span = (f1 - f0 - (5 if re.search(r'[.,!?…]$', text) else 0)) / FPS
        step = span / len(vs)
        for i, v in enumerate(vs):
            lift = 1.0 + (0.22 if mark else 0.0) + 0.07 * np.sin(k * 1.7 + i * 0.9)
            end = 1.0
            if last and i == len(vs) - 1:
                end = 1.45 if '?' in text else 0.72
            t = fr(f0) + i * step
            place(buf, consonant(text.lower()[min(len(text) - 1, i * 2)]), t, gain=gain * 0.5, pan=pan)
            place(buf, syllable(v, step * 0.86, base * lift, base * lift * (end if end != 1.0 else 0.94), robot), t + 0.012, gain=gain * (1.15 if mark else 1.0), pan=pan)


def crowd(buf, line, gain=0.4, n=7):
    for i in range(n):
        shifted = dict(line, f=line['f'] + rng.uniform(-1, 4))
        say(buf, shifted, base=rng.uniform(120, 330), robot=False, gain=gain * rng.uniform(0.6, 1.0) / 1.6, pan=rng.uniform(-0.8, 0.8))


def duck_for(lines, N, depth=0.42):
    """1 … (1 − depth): the music steps back while somebody talks."""
    d = np.zeros(N)
    for l in lines:
        w = words(l)
        a, b = int(fr(w[0][0]) * SR), int(fr(w[-1][1]) * SR)
        d[max(0, a):min(N, b)] = 1
    k = int(0.07 * SR)
    d = np.convolve(d, np.ones(k) / k, mode='same')
    return 1 - depth * d
