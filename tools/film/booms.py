"""Where something goes off in a clip: the biggest jumps between neighbouring frames (a small grey picture).   python3 booms.py <clip> …"""
import glob, sys
import numpy as np
from PIL import Image
for c in sys.argv[1:]:
    g = [np.asarray(Image.open(f).convert('L').resize((90, 170)), float) for f in sorted(glob.glob(f'takes/clips/{c}/*.jpg'))]
    d = [float(np.abs(a - b).mean()) for a, b in zip(g, g[1:])]
    top = sorted(range(len(d)), key=lambda i: -d[i])[:6]
    print(c, len(g), 'jumps', [(i + 1, round(d[i], 1)) for i in sorted(top)], 'brightest', int(np.argmax([x.mean() for x in g])))
