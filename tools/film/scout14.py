"""Scouting only: a top view of the generated world from the region files (map colours shaded by height, a grid every
100 blocks with coordinates) and its height map (work/probe/heights-*.npy) – to pick the camera places of TikTok #14.
    python3 scout14.py <x0> <z0> <x1> <z1> [scale]"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scout10

F = os.path.dirname(os.path.abspath(__file__))
x0, z0, x1, z1 = map(int, sys.argv[1:5])
scale = int(sys.argv[5]) if len(sys.argv) > 5 else 1
res = scout10.area(os.path.join(F, 'work', 'server14', 'world'), x0, z0, x1, z1)
rgb, hgt, known = res
np.save(os.path.join(F, 'work', 'probe', f'heights-{x0}_{z0}_{x1}_{z1}.npy'), hgt)
r = ((rgb >> 16) & 255).astype(float); g = ((rgb >> 8) & 255).astype(float); b = (rgb & 255).astype(float)
# shade: height (brighter = higher) and a slope light from the north-west
h = hgt.astype(float)
k = 0.55 + (np.clip(h, 50, 230) - 50) / 180 * 0.75
dz = np.zeros_like(h); dz[1:, :] = h[1:, :] - h[:-1, :]
dx = np.zeros_like(h); dx[:, 1:] = h[:, 1:] - h[:, :-1]
k *= np.clip(1 + (dz + dx) * 0.08, 0.6, 1.4)
img = np.stack([np.clip(r * k, 0, 255), np.clip(g * k, 0, 255), np.clip(b * k, 0, 255)], -1).astype(np.uint8)
img[~known] = (20, 0, 30)
im = Image.fromarray(img).resize(((x1 - x0) * scale, (z1 - z0) * scale), Image.NEAREST)
d = ImageDraw.Draw(im)
for x in range((x0 // 100) * 100, x1, 100):
    if x >= x0:
        d.line([((x - x0) * scale, 0), ((x - x0) * scale, im.height)], fill=(255, 255, 255, 60), width=1)
        d.text(((x - x0) * scale + 2, 2), str(x), fill=(255, 255, 0))
for z in range((z0 // 100) * 100, z1, 100):
    if z >= z0:
        d.line([(0, (z - z0) * scale), (im.width, (z - z0) * scale)], fill=(255, 255, 255, 60), width=1)
        d.text((2, (z - z0) * scale + 2), str(z), fill=(255, 255, 0))
out = os.path.join(F, 'work', 'probe', f'top-{x0}_{z0}_{x1}_{z1}.png')
im.save(out)
print(out, 'max height', int(hgt.max()), 'known', float(known.mean()))
