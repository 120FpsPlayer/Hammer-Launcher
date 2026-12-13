"""Scouting: places with an open, low skyline toward a yaw (a low sun must stay visible) and terrain framing it."""
import sys, math, numpy as np
import os; sys.argv = [sys.argv[0], os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work/probe/heights-0_-900_1200_300.npy')] + sys.argv[1:]
from horizon14 import skyline, ground
yaw0 = float(sys.argv[2]); up = float(sys.argv[3]) if len(sys.argv) > 3 else 3
res = []
for x in range(120, 1090, 20):
    for z in range(-780, 190, 20):
        g = ground(x, z)
        if g is None or g < 64: continue
        ey = g + up
        mid = skyline(x, z, ey, [yaw0 - 8, yaw0, yaw0 + 8], maxd=320)
        mel = max(e for _, e, _ in mid); md = min(d for _, _, d in mid)
        if not (-7 <= mel <= 1.8): continue
        if md < 50: continue
        side = skyline(x, z, ey, [yaw0 - 30, yaw0 - 20, yaw0 + 20, yaw0 + 30], maxd=320)
        sel = max(e for _, e, _ in side)
        near = skyline(x, z, ey, [yaw0], maxd=40)[0][1]
        res.append((sel - abs(mel + 2) * 0.5, x, z, g, round(mel, 1), md, round(sel, 1), round(near, 1)))
res.sort(reverse=True)
for r in res[:14]: print(r)
