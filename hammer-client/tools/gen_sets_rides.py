"""What boats and horses got with launcher 3.0.1: a bathtub full of foam, an inventor's paddle steamer (its wheel turns), the harness of a
horse out of hell and one of brass with works on its flanks. Clay like the others (gen_big_boats, gen_big_horses – their head comments say
how the space of a boat and of a horse lies).
    python3 tools/gen_sets_rides.py out.png [id …]     look at them on a plain boat and a plain horse
"""
import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_big_boats as B  # noqa: E402
import gen_big_extras as E  # noqa: E402
import gen_big_horses as HO  # noqa: E402
import gen_big_pets as P  # noqa: E402
import season_kit as K  # noqa: E402
from gen_big_boats import FIRE, GOLD, IRON, STEEL, TEAK, WHITE, Ride, lamp, metal, noise, stuff, timber  # noqa: E402
from gen_big_horses import BASE, drapes, leather, place, saddle  # noqa: E402
from gen_big_pets import eye, gloss, shell  # noqa: E402
from season_kit import ramp  # noqa: E402

TAU = math.tau
BRASS = ramp('#241206', '#472809', '#754a12', '#a8751f', '#d2a13a', '#f0cd6c', '#fff0bc')
COPPER = ramp('#2a0c06', '#4c170a', '#7c2a10', '#ad451a', '#d66a2a', '#f29a4c', '#ffcf8e')
LAVA = ramp('#6a0c04', '#c02a06', '#ff5a0c', '#ff9320', '#ffcd48', '#fff3a8', '#ffffff')
BASALT = ramp('#0a0708', '#171112', '#271d1d', '#3b2c2b', '#543f3b', '#755a52', '#a3857a')
ASHEN = ramp('#060305', '#10080a', '#1e0e10', '#331518', '#4f1d1e', '#742a26', '#a04234')
FOAM = ramp('#8aa4c8', '#b4cae4', '#d8e6f6', '#f0f6fd', '#ffffff')
DUCK = ramp('#7a4204', '#b87406', '#eca610', '#ffcc2c', '#ffe46a', '#fff6b4', '#fffdf0')
BEAK = ramp('#6a2004', '#b03c06', '#ec6810', '#ff9434', '#ffc07a')
GLASSY = ramp('#3a7ac8', '#7ab8f0', '#b8e2ff', '#eef9ff', '#ffffff')
LAMPLIGHT = ramp('#7a3a04', '#d0780c', '#ffb428', '#ffe07a', '#fffbe0')


def cogs(r, teeth, step=1.0):
    """The blocks of a cog wheel in its own plane: [(u, v, du, dv), …] round its middle."""
    n = round(2 * r / step)
    c_ = (np.arange(n) + 0.5) * step - n * step / 2
    x, y = np.meshgrid(c_, c_)
    d, a = np.hypot(x, y), np.arctan2(y, x)
    cells = (d < r * 0.80) | (d < r * 1.02) & (np.cos(a * teeth) > 0.05)
    return [(u * step - r, v * step - r, w * step, h * step) for u, v, w, h in E.pieces(cells)]


def side_cog(c, at, r, teeth, deep, skin, rate, parent=-1, step=1.0):
    """A wheel at the side (its axle runs along x); it turns."""
    me = c.part(at, 'roll', parent, own=True, rate=rate)
    for u, v, du, dv in cogs(r, teeth, step):
        c.box(me, (-deep / 2, v, u), (deep / 2, v + dv, u + du), skin)
    return me


def works(mat, hub, r):
    """The face of such a wheel: a rim, a sunk ring, spokes, a hub."""
    def fn(c):
        q = c.q
        q.fill(q.all, mat, 0.58 + c.lit * 1.4 + (noise(c.y / 0.8, c.z / 0.8, 5) - 0.5) * 0.16, 0.3)
        if c.face in ('left', 'right'):
            d, a = np.hypot(c.y, c.z), np.arctan2(c.y, c.z)
            sunk = (d < r * 0.62) & (d > r * 0.34) & (np.abs(((a / TAU * 4) % 1) - 0.5) < 0.34)
            q.fill(sunk, mat, 0.26 + c.lit, 0.2)
            q.fill((np.abs(d - r * 0.64) < 0.16) | (np.abs(d - r * 0.33) < 0.14), mat, 0.20, 0.1)
            q.fill(d < r * 0.30, hub, 0.64 + c.lit - 0.08 * c.y, 0.2)
            q.fill(d < r * 0.10, hub, 0.24, 0)
        return c
    return fn


def puff(c, at, w, h, tex, phase, parent=-1, anim='flicker', **more):
    """Two crossed panes of light: a flame, a cloud of steam – its foot at `at`."""
    me = c.part(at, anim, parent, own=True, glow=True, phase=phase, **more)
    c.parts[me]['boxes'] = [{'origin': [-w / 2, -h, 0], 'size': [w, h, 0], 'tex': tex, 'inflate': 0.0, 'mirror': False, '_bake': False}, {'origin': [0, -h, -w / 2], 'size': [0, h, w], 'tex': tex + 'side', 'inflate': 0.0, 'mirror': False, '_bake': False}]
    return me


def paint_steam(s, tex='steam'):
    w, h, _ = s.size(tex)
    q = s.pic(w, h, seed=1184)
    d = np.hypot((q.x - w / 2) / (w * 0.44), (q.y - h * 0.48) / (h * 0.46))
    q.light(d < 1, ramp('#aab2c0', '#d8dee8', '#f4f7fb', '#ffffff'), 0.75 + 0.3 * (q.noise(1.6, 2, 3) - 0.5), alpha=np.clip(1 - d, 0, 1) ** 1.05 * 0.5)
    s.cross(tex, q)


def rolled(c, on, pts, w, skin):
    """A pipe from point to point: a beam for every piece, a ball at every bend."""
    for a, b in zip(pts, pts[1:]):
        c.beam(on, a, b, w, skin, over=w * 0.2)


# ───────────────────────────── Wanna ─────────────────────────────
def bathtub():
    c = Ride('boat')
    c.low = 4
    tub = c.part((0, 0, 0))
    c.soft(tub, (-10.0, -4.5, -20.5), (10.0, 5.5, -14.5), 'enamel', 2.0)
    c.soft(tub, (-10.0, -5.5, 14.5), (10.0, 5.5, 20.0), 'enamel', 2.0)
    c.both(tub, (9.75, -4.5, -15.5), (12.0, 4.5, 15.0), 'enamel')
    c.both(tub, (9.75, 4.0, -14.0), (11.0, 5.5, 13.5), 'enamel')
    # the rolled rim, a gold line under it
    c.both(tub, (10.0, -5.75, -17.0), (13.0, -4.25, 16.5), 'rim')
    c.box(tub, (-10.5, -5.75, -22.5), (10.5, -4.25, -19.5), 'rim')
    c.both(tub, (9.0, -5.75, -21.0), (12.0, -4.25, -16.0), 'rim')
    c.box(tub, (-10.5, -6.75, 18.5), (10.5, -5.25, 21.5), 'rim')
    c.both(tub, (9.0, -6.5, 15.5), (12.0, -5.0, 20.5), 'rim')
    c.both(tub, (11.75, -2.5, -14.5), (12.25, -1.75, 14.0), 'gilt')
    c.box(tub, (-8.5, -2.5, -20.9), (8.5, -1.75, -20.3), 'gilt')
    # four golden paws
    for q in (1, -1):
        for z in (-15.0, 14.0):
            me = c.part((q * 10.5, 4.0, z), rot=(0, 0, -12 * q), own=True)
            c.soft(me, (-1.5, 0.0, -1.5), (1.5, 2.5, 1.5), 'gold', 0.5)
            c.soft(me, (-2.0, 2.0, -2.5), (2.0, 4.0, 2.0), 'gold', 0.5)
            for x in (-1.5, 0.0, 1.5):
                c.box(me, (x - 0.5, 3.0, -3.25), (x + 0.5, 4.0, -2.25), 'gold')
    # taps on the bow: a pipe, a spout, a cross of porcelain red and blue
    tap = c.part((0, 0, 0))
    c.box(tap, (-1.0, -9.5, -20.0), (1.0, -5.5, -18.0), 'gold')
    c.box(tap, (-0.75, -9.5, -18.5), (0.75, -8.0, -14.5), 'gold')
    c.box(tap, (-0.75, -8.5, -15.5), (0.75, -6.75, -14.25), 'gold')
    c.box(tap, (-5.0, -8.5, -19.5), (5.0, -7.5, -18.5), 'gold')
    for q, skin in ((1, 'hot'), (-1, 'cold')):
        me = c.part((q * 5.0, -8.0, -19.0), rot=(0, 0, 20 * q), own=True)
        c.box(me, (-0.5, -1.5, -0.5), (0.5, 0.5, 0.5), 'gold')
        c.box(me, (-1.75, -2.25, -0.5), (1.75, -1.25, 0.5), skin)
        c.box(me, (-0.5, -2.25, -1.75), (0.5, -1.25, 1.75), skin)
    # foam over the rim in front and behind, a duck that swims in it
    r = np.random.RandomState(11)
    for x, z, k in ((-8.0, -17.5, 3.0), (-4.5, -18.0, 2.25), (7.5, -17.0, 3.25), (4.0, -18.5, 2.0), (9.8, -12.0, 2.0), (-9.8, -11.0, 2.25), (-7.0, 17.0, 3.25), (-2.5, 17.5, 2.75), (2.5, 17.0, 3.25), (7.0, 17.5, 2.75), (10.2, 11.0, 2.25), (-10.2, 9.5, 2.0), (10.6, 2.0, 1.5), (-10.6, -1.0, 1.5)):
        y = (-5.0 if z < 14 else -6.0) - 0.45 * k
        c.soft(tub, (x - k, y - k * 0.75, z - k * 0.9), (x + k, y + k, z + k * 0.9), 'foam', round(k * 0.3 * 2) / 2)
        if k > 2.5:
            dx, dz = r.uniform(-1.5, 1.5, 2)
            c.soft(tub, (x + dx - 1.5, y - k * 0.75 - 1.5, z + dz - 1.5), (x + dx + 1.5, y, z + dz + 1.5), 'foam', 0.5)
    d = c.part((-5.4, -7.6, -14.8), rot=(0, 28, 0), own=True)
    c.soft(d, (-1.75, -1.5, -2.25), (1.75, 1.0, 2.25), 'duck', 0.5)
    c.box(d, (-1.0, -2.0, 1.75), (1.0, -0.5, 3.25), 'duck')
    c.soft(d, (-1.25, -3.75, -2.5), (1.25, -1.25, -0.25), 'duck', 0.5)
    c.box(d, (-0.75, -2.5, -3.5), (0.75, -1.75, -2.25), 'beak')
    c.both(d, (1.0, -3.25, -2.0), (1.35, -2.5, -1.25), 'ink')
    # a shower over the second seat: its water falls in threads
    rolled(c, tub, ((0, -6.0, 19.0), (0, -27.0, 19.0), (0, -29.0, 16.0), (0, -29.0, 11.5)), 1.25, 'gold')
    head = c.part((0, -28.5, 10.5))
    c.box(head, (-1.0, -29.5, 9.5), (1.0, -27.5, 11.5), 'gold')
    c.soft(head, (-3.5, -28.0, 7.0), (3.5, -27.0, 14.0), 'gold', 1.0, ways='xz')
    for i, (x, z) in enumerate(((-2.0, 8.5), (0.5, 8.0), (2.25, 10.0), (-2.5, 11.0), (0.0, 10.75), (1.75, 12.75), (-1.0, 13.0))):
        me = c.part((x, -25.0 + 1.5 * (i % 3), z), 'float', -1, own=True, glow=True, phase=round(i * 1.7, 2), rate=2.0)
        c.box(me, (-0.15, -1.5, -0.15), (0.15, 1.5, 0.15), 'drop', bake=False)
    # soap bubbles that rise
    for i, (x, y, z, k) in enumerate(((7.0, -12.0, -16.0, 1.5), (-9.5, -13.0, -9.0, 1.0), (10.5, -10.5, 6.0, 1.25), (-8.0, -14.0, 15.0, 1.75), (5.5, -13.5, 19.0, 1.25), (-11.5, -9.5, 3.0, 0.75), (11.5, -14.5, 13.0, 1.0))):
        me = c.part((x, y, z), 'float', -1, own=True, glow=True, phase=round(i * 1.3, 2), rate=1.5, hide='eyes' if z < 0 else None)
        if c.parts[me]['hide'] is None:
            del c.parts[me]['hide']
        c.parts[me]['boxes'] = [{'origin': [-k, -k, 0], 'size': [2 * k, 2 * k, 0], 'tex': 'air', 'inflate': 0.0, 'mirror': False, '_bake': False}, {'origin': [0, -k, -k], 'size': [0, 2 * k, 2 * k], 'tex': 'airside', 'inflate': 0.0, 'mirror': False, '_bake': False}]
    return c


def paint_bathtub():
    def enamel(mat, v=0.62):
        def fn(c):
            q = c.q
            q.fill(q.all, mat, v + c.lit * 1.1 + {'top': 0.06, 'bottom': -0.2}.get(c.face, 0) - 0.012 * (c.Y + 3), 0.35)
            if c.face in ('left', 'right', 'front', 'back') and c.w > 5 and c.h > 4:
                g = (np.abs(q.y - 1.5 - 0.03 * q.x) < 0.32) & (q.x > c.w * 0.12) & (q.x < c.w * 0.66)
                q._over(g | q.ell(c.w * 0.76, 1.6, 0.6, 0.34), np.array([255, 255, 255.0]), 0.8)
            return c
        return fn

    def foam(c):
        q = c.q
        u, w = B.over(c)
        n = noise(u / 1.1, w / 1.1, 7)
        d = np.hypot((u / 1.3 + 50) % 1 - 0.5, (w / 1.3 + 50 + 0.5 * (np.floor(u / 1.3) % 2)) % 1 - 0.5)
        q.fill(q.all, FOAM, 0.66 + c.lit * 1.3 + 0.16 * (n - 0.5) - 0.10 * (np.abs(d - 0.40) < 0.07), 0.35)
        q.fill(d < 0.12, FOAM, 0.98, 0)
        return c

    def sheets(s, t):
        for key in [k_ for k_ in s.areas if k_.split('~')[0] in ('air', 'airside')]:
            w, h, dd = s.areas[key]['size']
            w = max(w, dd)
            p = s.pic(w, h, seed=5)
            r_, a = np.hypot(p.x - w / 2, p.y - h / 2) / (w / 2), np.arctan2(p.y - h / 2, p.x - w / 2)
            hue = (a / TAU + t) % 1
            for i, mat in enumerate((ramp('#ff9ad0', '#ffd8ee'), ramp('#9ad8ff', '#e4f6ff'), ramp('#b8ffb0', '#eefff0'))):
                p.light((r_ < 1) & (r_ > 0.70) & (np.floor(hue * 3).astype(int) == i), mat, 0.6, alpha=0.85)
            p.light(r_ <= 0.70, GLASSY, 0.6, alpha=0.13)
            p.light(np.hypot(p.x - w * 0.34, p.y - h * 0.32) < max(0.3, w * 0.10), WHITE, 0.99)
            K.paste(s.px, s.areas[key], s.k, {'front': p, 'back': p.flip()} if dd == 0 else {'left': p, 'right': p.flip()})
    return {'enamel': enamel(WHITE), 'rim': enamel(WHITE, 0.72), 'gilt': metal(GOLD, 0.60), 'gold': metal(GOLD, 0.56), 'hot': stuff(ramp('#5a0610', '#a01220', '#dc2e34', '#ff6a5c', '#ffb4a4'), 0.56), 'cold': stuff(ramp('#06225a', '#0e44a4', '#2a78e4', '#6ab0ff', '#b8dcff'), 0.56), 'foam': foam,
            'duck': enamel(DUCK, 0.60), 'beak': stuff(BEAK, 0.58), 'ink': gloss(ramp('#08080c', '#181822', '#34344a'), 0.3), 'drop': lamp(GLASSY, 0.66), '_sheets': sheets}


# ───────────────────────────── Parowiec ─────────────────────────────
def steamer():
    c = Ride('boat')
    c.low = 4
    hull = c.part((0, 0, 0))
    c.soft(hull, (-9.5, -4.5, -20.0), (9.5, 5.5, -14.5), 'planks', 1.0)
    c.soft(hull, (-7.0, -4.0, -24.0), (7.0, 4.5, -18.5), 'planks', 1.0)
    c.box(hull, (-4.0, -3.5, -27.0), (4.0, 3.5, -22.5), 'planks')
    c.both(hull, (9.75, -3.5, -16.0), (11.0, 5.0, 16.0), 'planks')
    c.soft(hull, (-9.5, -4.5, 14.0), (9.5, 5.5, 19.0), 'planks', 1.0)
    # brass along every edge, a ram at the bow
    c.both(hull, (9.5, -4.75, -18.0), (11.5, -3.25, 17.0), 'brass')
    c.box(hull, (-8.0, -5.0, -24.5), (8.0, -3.75, -17.5), 'brass')
    c.box(hull, (-1.0, -5.5, -29.0), (1.0, 4.5, -26.0), 'brass')
    c.box(hull, (-0.5, -1.5, -32.0), (0.5, 1.5, -28.5), 'brass')
    for z in (-12.0, 9.0):
        c.both(hull, (10.75, -4.0, z), (11.5, 5.25, z + 1.5), 'brass')
    # portholes with light in them
    for q in (1, -1):
        for z in (-15.2, 7.0, 12.5):
            me = c.part((q * 11.0, 0.6, z), own=True)
            c.box(me, (q * 0.0, -1.75, -1.0), (q * 0.9, 1.75, 1.0), 'copper')
            c.box(me, (q * 0.0, -1.0, -1.75), (q * 0.9, 1.0, 1.75), 'copper')
            c.box(me, (q * 0.25, -1.0, -1.0), (q * 1.1, 1.0, 1.0), 'light')
            c.shine(me, ('light',))
    # a searchlight on the bow
    eye_ = c.part((0, -6.6, -21.0), rot=(6, 0, 0), own=True)
    c.box(eye_, (-0.75, 0.5, -0.75), (0.75, 2.5, 0.75), 'brass')
    c.soft(eye_, (-2.25, -2.25, -2.0), (2.25, 1.75, 2.25), 'copper', 0.5)
    c.soft(eye_, (-2.5, -2.5, -2.75), (2.5, 2.0, -1.75), 'brass', 0.5, ways='xy')
    c.box(eye_, (-1.75, -1.75, -2.9), (1.75, 1.25, -2.4), 'light')
    c.shine(eye_, ('light',))
    # the boiler lies over the stern, a gauge in its end, two chimneys
    for a, b in (((-6.5, -9.5, 13.5), (6.5, -5.5, 19.0)), ((-6.5, -11.0, 15.0), (6.5, -4.0, 17.5)), ((-6.5, -10.5, 14.25), (6.5, -4.5, 18.25))):
        c.box(hull, a, b, 'boiler')
    for x in (-4.5, 0.0, 4.5):
        c.box(hull, (x - 0.5, -11.25, 14.0), (x + 0.5, -4.0, 18.5), 'brass')
        c.box(hull, (x - 0.5, -9.75, 13.25), (x + 0.5, -5.0, 19.25), 'brass')
    for q, top in ((1, -25.0), (-1, -21.5)):
        for w, d in ((1.75, 1.0), (1.0, 1.75), (1.5, 1.5)):
            c.box(hull, (q * 7.8 - w, top, 16.2 - d), (q * 7.8 + w, -4.5, 16.2 + d), 'stack')
        for w, d in ((2.5, 1.5), (1.5, 2.5), (2.0, 2.0)):
            c.box(hull, (q * 7.8 - w, top - 1.25, 16.2 - d), (q * 7.8 + w, top + 0.5, 16.2 + d), 'brass')
        for i in range(2):
            puff(c, (q * 7.8 + 0.6 * i, top - 1.5 - 4.5 * i, 16.2 + 0.8 * i), 6.0 - 1.5 * i, 7.0 - 1.5 * i, 'steam' if i == 0 else 'steam2', round(1.3 * i + (q > 0) * 2.1, 2))
    rolled(c, hull, ((4.0, -6.0, 13.4), (7.0, -5.0, 11.0), (10.3, -5.4, 8.0), (10.3, -5.4, -10.0)), 1.0, 'copper')
    rolled(c, hull, ((-4.0, -6.0, 13.4), (-7.0, -5.0, 11.0), (-10.3, -5.4, 8.0), (-10.3, -5.4, -10.0)), 1.0, 'copper')
    # the paddle wheel behind: two rims, eight boards, arms that carry its axle
    at = (0, -1.0, 27.5)
    wheel = c.part(at, 'roll', -1, own=True, rate=-1.3)
    for x in (-6.0, 6.0):
        n = 14
        c_ = np.arange(n) + 0.5 - n / 2
        xx, yy = np.meshgrid(c_, c_)
        dd = np.hypot(xx, yy)
        ring = (dd < 7.05) & (dd > 5.3) | (np.abs(xx) < 0.6) & (dd < 6) | (np.abs(yy) < 0.6) & (dd < 6)
        for u, v, w, h in E.pieces(ring):
            c.box(wheel, (x - 0.5, v - 7.0, u - 7.0), (x + 0.5, v + h - 7.0, u + w - 7.0), 'rimwood')
    c.box(wheel, (-8.0, -1.0, -1.0), (8.0, 1.0, 1.0), 'iron')
    for i in range(8):
        me = c.part(at, '', wheel, rot=(i * 45 + 22.5, 0, 0), own=True)
        c.box(me, (-6.5, -8.5, -0.4), (6.5, -5.0, 0.4), 'board')
    for q in (1, -1):
        c.beam(hull, (q * 8.4, -2.0, 17.5), (q * 8.4, -1.0, 28.5), 1.25, 'brass', 2.0)
        side_cog(c, (q * 9.5, -1.0, 27.5), 3.0, 9, 1.0, 'gear', -1.3, step=0.5)
        side_cog(c, (q * 9.5, -3.6, 22.9), 2.5, 7, 1.0, 'gear2', 1.3 * 9 / 7, step=0.5)
    return c


def paint_steamer():
    brass = metal(BRASS, 0.56)

    def boiler(c):
        q = c.q
        q.fill(q.all, COPPER, 0.54 + c.lit * 1.5 + (noise(c.X / 1.5, c.Y / 1.5, 9) - 0.5) * 0.2, 0.3)
        riv = (np.abs((c.X + 40.0) % 1.5 - 0.75) < 0.2) & (np.abs((c.Y if c.face in ('front', 'back') else c.Z) % 3.0 - 1.5) < 0.2)
        q.fill(np.broadcast_to(riv, q.a.shape), BRASS, 0.80, 0.1)
        return c

    def stack(c):
        q = c.q
        q.fill(q.all, IRON, 0.56 + c.lit * 1.5, 0.3)
        q._over(np.broadcast_to(np.abs((c.Y + 60.0) % 5.0 - 2.5) < 0.18, q.a.shape), IRON[0], 0.8)
        return c

    def sheets(s, t):
        paint_steam(s, 'steam')
        paint_steam(s, 'steam2')
    return {'planks': timber(TEAK, 0.54, 2.25), 'brass': brass, 'copper': metal(COPPER, 0.56), 'boiler': boiler, 'stack': stack, 'light': lamp(LAMPLIGHT, 0.74), 'rimwood': timber(TEAK, 0.56, 2.0, way='y'), 'board': timber(ramp('#3a0a08', '#6a1410', '#a0281c', '#cc4a34', '#ee8268'), 0.54, 1.75, way='x'), 'iron': metal(STEEL, 0.44),
            'gear': works(BRASS, COPPER, 3.0), 'gear2': works(COPPER, BRASS, 2.5), '_sheets': sheets}


# ───────────────────────────── Koń z piekieł ─────────────────────────────
def hellhorse():
    c = Ride('horse')
    drapes(c, 'rag', 18.0, 5.0)
    back = c.part((0, 0, 0))
    # slabs of basalt over the shoulders and the croup, broken, fire between them
    for i, (x, y, z, w, h, d, r) in enumerate(((0, 1.0, -11.5, 9.5, 2.0, 4.0, 0), (0, 0.6, -7.2, 8.5, 2.0, 3.5, 0), (0, 0.8, 7.4, 9.0, 2.0, 3.5, 0), (0, 1.4, 10.6, 8.0, 2.0, 3.0, 0))):
        me = c.part((x, y, z), rot=(-7, 3 * (-1) ** i, r), own=True)
        c.box(me, (-w / 2, 0, -d / 2), (w / 2, h, d / 2), 'rock')
        c.shine(me, ('rock',))
    for q in (1, -1):
        for y, z, w, h, tilt in ((3.0, -10.8, 4.5, 4.0, 10), (6.8, -9.4, 4.0, 3.5, 14), (3.2, 8.2, 5.0, 4.0, 10), (7.0, 9.2, 4.0, 3.5, 15)):
            me = c.part((q * 6.1, y, z), rot=(3 * (-1) ** int(y), 0, -tilt * q), own=True)
            c.box(me, (0, 0, -w / 2), (q * 1.5, h, w / 2), 'rock')
            c.shine(me, ('rock',))
        # a chain from the breast to the saddle: links that stand and lie by turns
        pts = [(q * (7.7 + 0.5 * math.sin(math.pi * i / 9)), 3.6 + 6.0 * math.sin(math.pi * i / 9), -12.0 + 9.5 * i / 9) for i in range(10)]
        for i, (u, v) in enumerate(zip(pts, pts[1:])):
            c.beam(back, u, v, 1.25 if i % 2 else 0.5, 'chain', deep=0.5 if i % 2 else 1.25, over=0.25)
    # a crest of horns along the back
    for z, ln in ((-12.4, 4.0), (-9.6, 5.5), (-6.9, 4.0), (6.6, 4.5), (8.8, 6.5), (11.2, 5.0)):
        for q in (1, -1):
            me = c.part((q * 1.9, 1.6, z), rot=(-24, 0, 16 * q), own=True)
            c.box(me, (-0.9, -ln * 0.45, -0.9), (0.9, 0.5, 0.9), 'horn')
            c.box(me, (-0.6, -ln * 0.8, -0.6), (0.6, -ln * 0.45, 0.6), 'horn')
            c.box(me, (-0.25, -ln, -0.25), (0.25, -ln * 0.8, 0.25), 'horn')
    # a burning skull on its breast
    f = c.part((0, 5.5, -13.2), rot=(7, 0, 0), own=True)
    c.soft(f, (-3.5, 0, -2.75), (3.5, 5.0, 0.0), 'skull', 0.5)
    c.box(f, (-2.25, 4.5, -3.0), (2.25, 7.5, -0.5), 'skull')
    c.both(f, (0.75, 1.75, -3.0), (2.5, 3.25, -2.5), 'gaze')
    c.shine(f, ('gaze',))
    for q in (1, -1):
        me = c.part((q * 3.0, 6.4, -14.2), rot=(-16, 0, 58 * q), own=True)
        for a, b, w in ((0.5, -2.5, 1.1), (-2.5, -4.5, 0.8), (-4.5, -6.5, 0.4)):
            c.box(me, (-w, b, -w), (w, a, w), 'horn')
    # flames over the withers, the croup and along the sides
    for i, (x, y, z, k) in enumerate(((0.0, 1.0, -9.8, 1.0), (-3.0, 1.4, -11.8, 0.8), (3.0, 1.4, -11.4, 0.85), (0.0, 0.8, 9.0, 1.15), (-3.0, 1.2, 7.4, 0.9), (3.0, 1.2, 10.6, 0.95), (0.0, 1.6, 12.4, 1.0), (7.4, 4.0, -7.0, 0.7), (-7.4, 4.0, -7.0, 0.7), (7.6, 4.0, 11.4, 0.75), (-7.6, 4.0, 11.4, 0.75))):
        puff(c, (x, y, z), 5.0, 7.0, 'flame', round(i * 1.37, 2), scale=k)
    saddle(c)
    return c


def paint_hellhorse():
    def rag(c):
        q = c.q
        where, u, y = place(c)
        fold = 0.10 * np.sin(u * 1.2 + 0.5 * np.sin(u * 0.5)) * (np.clip((y - 4) / 7, 0, 1) if where != 'top' else 0)
        q.fill(q.all, ASHEN, 0.52 + c.lit * 1.1 + fold + 0.18 * (noise(u / 1.3, y / 1.8, 4) - 0.5), 0.35)
        if where != 'top':
            # the hem has burnt away in tongues, its edge still glows
            n = noise(u / 1.9 + 7, y / 2.6, 31)
            line = 17.6 - 4.6 * noise(u / 2.1, np.full_like(u, 3.0), 13)
            edge_ = np.minimum(line - y, (0.66 - n) * 9 + np.clip((11 - y), 0, 9))
            run = 0.5 + 0.5 * np.sin(TAU * (c.t + noise(u / 4, y / 4, 3) * 2))
            q.light((edge_ < 0.9) & (edge_ > 0), LAVA, np.clip(0.95 - edge_ * 0.95 + 0.15 * run, 0.05, 0.95), alpha=np.clip(1.35 - edge_, 0, 1))
            q.a[edge_ <= 0] = 0
            q.g[edge_ <= 0] = 0
        elif c.face == 'bottom':
            q.a[:] = 0
        return c

    def rock(c):
        q = c.q
        e, own = P.stones(c, 2.3, 31)
        q.fill(q.all, BASALT, 0.48 + c.lit * 1.4 + (own - 0.5) * 0.24, 0.35)
        run = 0.5 + 0.5 * np.sin(TAU * (c.t + own * 2))
        q.light(e < 0.22, LAVA, np.clip(0.38 + 0.46 * run, 0, 0.95), halo=0.5)
        return c

    def skull(c):
        q = c.q
        q.fill(q.all, B.HORN, 0.52 + c.lit * 1.4, 0.3)
        if c.face == 'front':
            x = np.abs(c.x)
            q.put((x < 0.42 + 0.15 * (c.y - 3)) & (c.y > 3.4) & (c.y < 4.6), '#0a0406')
            q.put((np.hypot((x - 1.6) / 1.1, (c.y - 2.5) / 0.95) < 1), '#0a0406')
            for x0 in (-1.5, -0.5, 0.5, 1.5):
                q.put((np.abs(c.x - x0 - 0.5) < 0.12) & (c.y > 6.0), '#1a0c0a')
        return c

    def sheets(s, t):
        s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), FIRE, 17, t))
    return {**BASE, 'rag': rag, 'rock': rock, 'skull': skull, 'gaze': lamp(LAVA, 0.72), 'horn': shell(lambda c: [(None, BASALT, 0.10 - 0.05 * c.y), (np.abs((c.y + 20) % 1.0 - 0.5) < 0.16, BASALT, -0.14)], 0.46), 'chain': metal(STEEL, 0.44),
            'saddle': leather(ramp('#0a0608', '#1a0e10', '#2e181a', '#482626', '#683a36'), '#e0601c', 0.52), 'trim': metal(IRON, 0.58), '_sheets': sheets}


# ───────────────────────────── Mechaniczny rumak ─────────────────────────────
def steamhorse():
    c = Ride('horse')
    top = c.part((0, 0, 0))
    # plates of brass over the withers and the croup, riveted; copper flanks
    c.soft(top, (-5.75, 1.25, -13.0), (5.75, 4.0, -4.5), 'plate', 0.5)
    c.soft(top, (-5.75, 1.25, 5.5), (5.75, 4.0, 11.5), 'plate', 0.5)
    c.box(top, (-3.5, 0.25, 6.5), (3.5, 1.75, 11.0), 'copper')
    for q in (1, -1):
        for z0, z1, y1 in ((-12.5, -4.0, 12.0), (5.0, 11.0, 12.0)):
            me = c.part((q * 5.25, 3.0, 0), rot=(0, 0, -5 * q), own=True)
            c.box(me, (0, 0, z0), (q * 1.25, y1 - 3.0, z1), 'flank')
            c.box(me, (q * 0.25, y1 - 4.0, z0 - 0.5), (q * 1.75, y1 - 2.5, z1 + 0.5), 'copper')
        # the works: a great wheel on the shoulder, two on the haunch, a rod that joins them
        side_cog(c, (q * 7.9, 6.8, -8.6), 4.0, 10, 1.0, 'gear', 1.2, step=1.0)
        side_cog(c, (q * 7.8, 5.6, 7.0), 3.0, 8, 1.0, 'gear3', -1.5, step=0.5)
        side_cog(c, (q * 7.8, 9.2, 10.2), 2.5, 7, 1.0, 'gear2', 1.7, step=0.5)
        for y, z in ((6.8, -8.6), (5.6, 7.0), (9.2, 10.2)):
            c.box(top, (q * 8.2, y - 0.6, z - 0.6), (q * 9.0, y + 0.6, z + 0.6), 'copper')
        rolled(c, top, ((q * 6.9, 12.2, -11.0), (q * 7.2, 12.4, -4.5)), 1.0, 'copper')
        rolled(c, top, ((q * 6.9, 12.2, 5.6), (q * 7.0, 12.2, 11.0)), 1.0, 'copper')
    # the breast: a gauge as big as a shield, two lamps
    f = c.part((0, 5.0, -13.0), rot=(7, 0, 0), own=True)
    c.box(f, (-5.5, 0, -1.0), (5.5, 7.0, 0.5), 'plate')
    for a, b in ((3.0, 1.75), (1.75, 3.0), (2.5, 2.5)):
        c.box(f, (-a, 3.5 - b, -2.25), (a, 3.5 + b, -0.75), 'brass')
    c.box(f, (-2.25, 1.25, -2.5), (2.25, 5.75, -2.0), 'dial')
    c.shine(f, ('dial',))
    for q in (1, -1):
        c.soft(f, (q * 3.4, 0.25, -2.5), (q * 5.4, 2.25, -0.75), 'brass', 0.5, ways='xy')
        c.box(f, (q * 3.75, 0.6, -2.75), (q * 5.05, 1.9, -2.25), 'light')
    c.shine(f, ('light',))
    # a boiler behind the saddle, a chimney that smokes, a whistle
    for a, b in (((-3.0, -4.5, 7.0), (3.0, 1.0, 11.5)), ((-2.25, -5.25, 7.5), (2.25, 1.0, 11.0))):
        c.box(top, a, b, 'boiler')
    for z in (7.6, 10.2):
        c.box(top, (-3.25, -4.75, z), (3.25, 1.0, z + 0.75), 'brass')
    for w, d in ((1.25, 0.75), (0.75, 1.25), (1.0, 1.0)):
        c.box(top, (-w, -12.0, 9.5 - d), (w, -5.0, 9.5 + d), 'stack')
    for w, d in ((1.75, 1.0), (1.0, 1.75), (1.5, 1.5)):
        c.box(top, (-w, -12.75, 9.5 - d), (w, -11.5, 9.5 + d), 'brass')
    for i in range(3):
        puff(c, (0.3 * i, -13.0 - 3.6 * i, 9.5 + 1.1 * i), 5.0 - 0.9 * i, 6.0 - 0.9 * i, f'steam{i}', round(i * 1.4, 2))
    c.box(top, (2.25, -6.5, 8.6), (2.75, -4.5, 9.1), 'brass')
    # pipes from the boiler to both shoulders
    for q in (1, -1):
        rolled(c, top, ((q * 2.6, -2.0, 8.0), (q * 5.4, 0.4, 5.6), (q * 6.3, 2.0, 1.0), (q * 6.0, 1.6, -4.6)), 0.9, 'copper')
    saddle(c)
    return c


def paint_steamhorse():
    def plate(mat, v=0.54):
        def fn(c):
            q = c.q
            u, w = B.over(c)
            q.fill(q.all, mat, v + c.lit * 1.5 + 0.10 * np.sin((c.X + c.Y * 1.4 - c.Z) * 0.8) + (noise(u / 1.4, w / 1.4, 5) - 0.5) * 0.14, 0.3)
            if c.w > 3 and c.h > 2.4:
                edge_ = np.minimum(np.minimum(q.x, c.w - q.x), np.minimum(q.y, c.h - q.y))
                q._over(np.abs(edge_ - 1.0) < 0.12, mat[0], 0.6)
                riv = (np.abs(edge_ - 0.5) < 0.2) & (((np.floor(q.x / 0.25) % 6 < 1) & (np.minimum(q.y, c.h - q.y) < 1)) | ((np.floor(q.y / 0.25) % 6 < 1) & (np.minimum(q.x, c.w - q.x) < 1)))
                q.fill(riv, mat, 0.92, 0)
            return c
        return fn

    def dial(c):
        q = c.q
        if c.face != 'front':
            q.fill(q.all, BRASS, 0.4, 0.2)
            return c
        x, y = q.x - c.w / 2, q.y - c.h / 2
        d, a = np.hypot(x, y), np.arctan2(x, -y)
        q.light(d < 2.2, ramp('#c9a86a', '#f0dcae', '#fff6df', '#ffffff'), 0.66 - 0.08 * d)
        q.put((d < 2.1) & (d > 1.5) & (np.abs((a / (TAU * 0.75) * 8 + 40.5) % 1 - 0.5) < 0.10) & (np.abs(a) < 2.5), '#3a2008')
        q.light((d < 2.1) & (d > 1.7) & (a > 1.3) & (a < 2.3), ramp('#c01a1a', '#ff4a34'), 0.6)
        an = 0.5 + 0.7 * math.sin(TAU * c.t)
        q.put(q.line([(c.w / 2, c.h / 2), (c.w / 2 + 1.7 * math.sin(an), c.h / 2 - 1.7 * math.cos(an))], 0.28), '#a01414')
        q.put(d < 0.35, '#3a1c08')
        return c

    def sheets(s, t):
        for i in range(3):
            paint_steam(s, f'steam{i}')
    return {**BASE, 'plate': plate(BRASS), 'flank': plate(BRASS, 0.50), 'copper': metal(COPPER, 0.56), 'brass': metal(BRASS, 0.60), 'boiler': plate(COPPER, 0.54), 'stack': metal(IRON, 0.56), 'light': lamp(LAMPLIGHT, 0.76), 'dial': dial,
            'gear': works(BRASS, COPPER, 4.0), 'gear3': works(STEEL, BRASS, 3.0), 'gear2': works(COPPER, BRASS, 2.5), 'trim': metal(BRASS, 0.56), 'iron': metal(BRASS, 0.52), '_sheets': sheets}


MADE = {
    'boat_bathtub': (bathtub, paint_bathtub, dict(name='Wanna z pianą', name_en='Bubble bath', frames=6, fps=5)),
    'boat_steamer': (steamer, paint_steamer, dict(name='Parowiec', name_en='Paddle steamer')),
    'horse_hell': (hellhorse, paint_hellhorse, dict(name='Koń z piekieł', name_en='Horse out of hell', frames=6, fps=7)),
    'horse_steam': (steamhorse, paint_steamhorse, dict(name='Mechaniczny rumak', name_en='Clockwork steed', frames=6, fps=4)),
}
_clay = {}


def _paint(iid):
    def fn(s, t):
        _clay[iid].paint(s, MADE[iid][1](), t)
    return fn


PAINT = {iid: _paint(iid) for iid in MADE}


def items(season):
    out = {}
    for iid, (make, _, about) in MADE.items():
        _clay[iid] = make()
        out[iid] = _clay[iid].item(**about)
    return out


if __name__ == '__main__':
    ids = sys.argv[2:] or list(MADE)
    boats, horses = [i for i in ids if i.startswith('boat_')], [i for i in ids if i.startswith('horse_')]
    if boats:
        B.show(sys.argv[1], boats)
    if horses:
        B.show(sys.argv[1].replace('.png', '_h.png'), horses, (560, 520), (32, 150, 90), 10, 11.0, (0, 5, 0), HO.horse_quads)
