"""Plans a flight along waypoints: simulates the game's flying physics tick by tick and steers towards a point ahead
on the path, so the yaw schedule can be replayed open-loop with the mouse.   plan(points, fly_speed) -> dict"""
import math

import numpy as np


def plan(points, fly_speed=0.15, sprint=True, lookahead=22.0, preroll_ticks=30, max_turn=4.0, ticks=120):
    """points: [(x, z), ...] centre line. Returns start (x, z, yaw) for the pre-roll and per-tick yaw / position lists.
    Yaw is Minecraft's: 0 = south (+z), -90 = east (+x)."""
    pts = np.array(points, float)
    seg = np.diff(pts, axis=0)
    seglen = np.hypot(seg[:, 0], seg[:, 1])
    cum = np.concatenate([[0], np.cumsum(seglen)])

    def at(s):
        s = max(0.0, s)
        if s >= cum[-1]:
            d = seg[-1] / seglen[-1]
            return pts[-1] + d * (s - cum[-1])
        i = int(np.searchsorted(cum, s, side='right') - 1)
        return pts[i] + seg[i] * ((s - cum[i]) / seglen[i])

    def nearest_s(p, s0):
        best, bs = 1e9, s0
        for s in np.arange(max(0, s0 - 5), s0 + 40, 0.5):
            q = at(s)
            d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2
            if d < best:
                best, bs = d, s
        return bs

    a = fly_speed * (2 if sprint else 1) * 0.98
    vmax = a / 0.09
    yaw0 = math.degrees(math.atan2(-seg[0][0], seg[0][1]))
    d0 = seg[0] / seglen[0]
    # distance covered during the pre-roll (acceleration from rest)
    v, dist = 0.0, 0.0
    for _ in range(preroll_ticks):
        v += a
        dist += v
        v *= 0.91
    start = pts[0] - d0 * dist
    pos = start.copy()
    vel = np.zeros(2)
    yaw = yaw0
    s = -dist
    out = {'start': (float(start[0]), float(start[1]), yaw0), 'vmax': vmax * 20, 'yaw': [], 'pos': [], 'preroll': preroll_ticks}
    for t in range(preroll_ticks + ticks):
        if t >= preroll_ticks:
            s = nearest_s(pos, max(s, 0))
            tgt = at(s + lookahead)
            want = math.degrees(math.atan2(-(tgt[0] - pos[0]), tgt[1] - pos[1]))
            dy = (want - yaw + 180) % 360 - 180
            yaw += max(-max_turn, min(max_turn, dy * 0.35))
        r = math.radians(yaw)
        vel += a * np.array([-math.sin(r), math.cos(r)])
        pos = pos + vel
        vel *= 0.91
        out['yaw'].append(yaw)
        out['pos'].append((float(pos[0]), float(pos[1])))
    return out
