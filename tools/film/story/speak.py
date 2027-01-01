"""The boy's lines as the film uses them: a little higher (a teenager), the silence cut off, evenly loud, and how far his mouth is open on each
of the 30 pictures a second.   python speak.py <folder of lines.py> → work/story/voice/<id>.wav + mouth.json"""
import sys, os, json
import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly, butter, sosfilt
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', 'work', 'story', 'voice'); os.makedirs(OUT, exist_ok=True); SR = 48000; src = sys.argv[1]; J = json.load(open(f'{src}/lines.json')); M = json.load(open(f'{OUT}/mouth.json')) if os.path.exists(f'{OUT}/mouth.json') else {}
for k in J:
    sr, x = wavfile.read(f'{src}/{k}.wav'); x = x.astype(float) / (32768 if x.dtype == np.int16 else 1); x = x if x.ndim == 1 else x.mean(1); assert sr == 44100; x = resample_poly(x, 160, 147) if J[k].get('who') == 'mum' else resample_poly(x, 8000, 7791)     # 44.1 → 48 kHz, the boy 4 – 6 % higher
    x = sosfilt(butter(2, 85, 'high', fs=SR, output='sos'), x); e = np.sqrt(np.convolve(x ** 2, np.ones(960) / 960, 'same')); on = np.where(e > e.max() * .035)[0]; x = x[max(0, on[0] - 700):on[-1] + 1800]; x = x * .9 / np.abs(x).max()
    # a gentle press: quiet syllables come up, loud ones stay
    e = np.sqrt(np.convolve(x ** 2, np.ones(1440) / 1440, 'same')) + 1e-4; g = np.minimum((.22 / e) ** .45, 2.6); x = x * np.convolve(g, np.ones(960) / 960, 'same'); x = np.tanh(x * 1.15) ; x = x * .92 / np.abs(x).max(); wavfile.write(f'{OUT}/{k}.wav', SR, (x * 32767).astype(np.int16))
    n = SR // 30; m = [float(np.sqrt(np.mean(x[i:i + n] ** 2))) for i in range(0, len(x), n)]; hi = np.percentile(m, 92); m = [min(1., (v / hi)) ** .8 for v in m]; M[k] = dict(sec=len(x) / SR, mouth=[round(0 if v < .12 else v, 2) for v in m])
json.dump(M, open(f'{OUT}/mouth.json', 'w')); print({k: round(v['sec'], 2) for k, v in M.items()})
