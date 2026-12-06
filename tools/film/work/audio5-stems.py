"""Level of every stem of audio5.py per frequency band (bars 1–6): python3 work/audio5-stems.py"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import numpy as np
from scipy import signal
import audio5 as M
mix = M.build()
sr = M.SR
bands = {'sub': (30, 90), 'bass': (90, 250), 'mid': (250, 2000), 'high': (2000, 8000), 'air': (8000, 16000)}
a, e = int(1*M.BAR*sr), int(7*M.BAR*sr)
def lv(x):
    m = x.mean(axis=1)[a:e]
    out = []
    for lo, hi in bands.values():
        sos = signal.butter(4, [lo, hi], btype='band', fs=sr, output='sos')
        out.append(20*np.log10(np.sqrt((signal.sosfilt(sos, m)**2).mean())+1e-9))
    return out
print('%-7s' % 'stem', '  '.join('%6s' % k for k in bands))
print('%-7s' % 'MIX', '  '.join('%6.1f' % v for v in lv(mix)))
for k, v in M.build.stems.items():
    print('%-7s' % k, '  '.join('%6.1f' % x for x in lv(v)))
