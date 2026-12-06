"""Listening with numbers: loudness, true peak, the level of every bar, the balance of low / mid / high, and pictures
(work/audio/spectrum.png, work/audio/wave.png).   python3 audio-check.py [file.wav] [seconds per bar, default 1.4]
TikTok #5:  python3 audio-check.py work/audio/track5.wav 1.866667   (pictures: spectrum5.png, wave5.png)
TikTok #6:  python3 audio-check.py work/audio/track6.wav 1.6        (pictures: spectrum6.png, wave6.png)"""
import os
import subprocess
import sys
import wave

import numpy as np
from scipy import signal

F = os.path.dirname(os.path.abspath(__file__))
path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(F, 'work', 'audio', 'track.wav')
w = wave.open(path)
sr = w.getframerate()
x = np.frombuffer(w.readframes(w.getnframes()), '<i2').reshape(-1, w.getnchannels()).astype(np.float64) / 32768
mono = x.mean(axis=1)
print(f'{len(x) / sr:.3f} s, {sr} Hz, sample peak {20 * np.log10(np.abs(x).max()):.2f} dBFS, clipped samples: {(np.abs(x) > 0.999).sum()}')
out = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
for line in out.splitlines()[-12:]:
    if any(k in line for k in ('I:', 'LRA:', 'Peak:')):
        print(' ', line.strip())
BAR = float(sys.argv[2]) if len(sys.argv) > 2 else 1.4
def band(sig, lo, hi):
    sos = signal.butter(4, [lo, hi], btype='band', fs=sr, output='sos')
    return signal.sosfilt(sos, sig)
bands = {'sub 30-90': (30, 90), 'bass 90-250': (90, 250), 'mid 250-2k': (250, 2000), 'high 2k-8k': (2000, 8000), 'air 8k-16k': (8000, 16000)}
bx = {k: band(mono, *v) for k, v in bands.items()}
print('bar   RMS dB   ' + '  '.join(f'{k:>12}' for k in bands))
for b in range(int(len(x) / sr / BAR + 0.01)):
    a, e = int(b * BAR * sr), int((b + 1) * BAR * sr)
    rms = 20 * np.log10(np.sqrt((mono[a:e] ** 2).mean()) + 1e-9)
    print(f'{b:>3}  {rms:7.1f}   ' + '  '.join(f'{20 * np.log10(np.sqrt((v[a:e] ** 2).mean()) + 1e-9):12.1f}' for v in bx.values()))
side = (x[:, 0] - x[:, 1]) / 2
print(f'stereo: side/mid = {20 * np.log10(np.sqrt((side ** 2).mean()) / np.sqrt((mono ** 2).mean())):.1f} dB, L/R correlation {np.corrcoef(x[:, 0], x[:, 1])[0, 1]:.2f}')
d = os.path.dirname(path)
num = ''.join(c for c in os.path.splitext(os.path.basename(path))[0] if c.isdigit())   # track5.wav → 5, track.wav → ''
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', path, '-lavfi', 'showspectrumpic=s=1820x512:legend=0:scale=log:fscale=log:drange=80', os.path.join(d, f'spectrum{num}.png')])
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', path, '-lavfi', 'showwavespic=s=1820x300:split_channels=0:colors=orange', os.path.join(d, f'wave{num}.png')])
