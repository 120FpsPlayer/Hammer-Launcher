#!/usr/bin/env python3
"""
The spray can of Graffiti, made in code: the ball rattles twice in the can, then the paint hisses in four sweeps – as long
as the picture sprays in (Sprays.SPRAY_MS). Our own sound, no recording.

Writes common/src/main/resources/assets/hammerclient/sounds/spray.ogg (mono – the game places it in the world) and
sounds.json, which tells the game about it. Needs numpy, scipy and ffmpeg (libvorbis).

    python3 tools/gen_spray_sound.py
"""
import json
import os
import subprocess

import numpy as np
from scipy.signal import butter, sosfilt

RATE = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '../common/src/main/resources/assets/hammerclient')


def band(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], 'band', fs=RATE, output='sos'), x)


def main():
    rnd = np.random.RandomState(7)
    n = int(RATE * 0.98)
    t = np.arange(n) / RATE
    out = np.zeros(n)
    # the ball in the can: short rings of thin metal
    for at, loud, tone in ((0.0, 0.5, 1.0), (0.055, 0.32, 1.13)):
        k = t - at
        on = k >= 0
        ring = sum(a * np.sin(2 * np.pi * f * tone * k + p) * np.exp(-k * d) for f, a, d, p in ((2350, 1, 95, 0), (3890, 0.7, 120, 1), (5630, 0.5, 150, 2), (980, 0.5, 80, 0.4)))
        click = band(rnd.randn(n), 2500, 9000) * np.exp(-np.maximum(k, 0) * 420)
        out += np.where(on, (ring * 0.5 + click * 0.8) * loud, 0)
    # the paint: noise through a small nozzle, louder in the middle of each of the four sweeps
    start, length = 0.075, 0.62
    k = (t - start) / length
    sweep = 0.78 + 0.22 * np.abs(np.sin(np.pi * np.clip(k, 0, 1) * 4))
    gate = np.clip(k / 0.03, 0, 1) * np.where(k < 1, 1, np.exp(-(k - 1) * 14))
    noise = rnd.randn(n)
    hiss = band(noise, 3200, 11000) * 0.9 + band(noise, 1200, 3000) * 0.28
    flutter = 1 + 0.1 * band(rnd.randn(n), 18, 60) / 0.05 * 0.2
    out += hiss * sweep * gate * flutter * 0.55
    out *= np.clip((t[-1] - t) / 0.05, 0, 1)
    out = np.tanh(out / np.abs(out).max() * 1.4) * 0.62
    path = os.path.join(ASSETS, 'sounds/spray.ogg')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact',
                    '-c:a', 'libvorbis', '-q:a', '4', path], input=(out * 32767).astype('<i2').tobytes(), check=True)
    with open(os.path.join(ASSETS, 'sounds.json'), 'w', encoding='utf-8') as f:
        json.dump({'spray': {'category': 'player', 'subtitle': 'subtitles.hammerclient.spray', 'sounds': ['hammerclient:spray']}}, f, indent=2)
        f.write('\n')
    print(f'spray.ogg: {os.path.getsize(path) // 1024} KB, {n / RATE:.2f} s')


if __name__ == '__main__':
    main()
