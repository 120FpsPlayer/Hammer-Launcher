"""The item skins of the seasons: a sword, a pickaxe, an axe and a bow of 64 × 64 pixels (the bow with its three steps of pulling), a
shield and a trident as 3D models – four pixels to a model pixel like everything a season gives. gen_itemskins.py takes them from
here (skins()) and writes them like its own.
    python3 tools/gen_season_items.py out.png     only to look at them"""
import math
import sys

import numpy as np
from PIL import Image

import gen_itemskins3d as solid
import season_kit as K
from season_kit import ramp, spline
from gen_season1 import FIRE, GOLD, LAVA, LEATHER, PLUME, RUBY, STEEL
from gen_season2 import AURORA, DEEP, FROST, ICE, NAVY, PINK, SILVER, VIOLET, snowflake
from gen_season3 import ABYSS, BIO, CORAL, MANTA, PEARL, SCALE, VIOL, scales, trident as sea_sign
from gen_season3 import GOLD as OLDGOLD

TAU = math.tau
THEMES = {
    'phoenix': {'season': 1, 'name': 'Feniks', 'nameEn': 'Phoenix', 'full': '{Slot} Feniksa', 'fullEn': 'Phoenix {slot}', 'frames': 6, 'frametime': 3, 'tint': (1.0, 1.35, 1.7)},
    'frostheart': {'season': 2, 'name': 'Lodowe Serce', 'nameEn': 'Frozen Heart', 'full': '{Slot} Lodowego Serca', 'fullEn': 'Frozen Heart {slot}', 'frames': 6, 'frametime': 4, 'tint': (1.5, 1.15, 0.9)},
    'abyss': {'season': 3, 'name': 'Głębiny', 'nameEn': 'Abyss', 'full': '{Slot} Głębin', 'fullEn': '{Slot} of the deep', 'frames': 6, 'frametime': 4, 'tint': (1.2, 1.08, 1.0)},
}
R = math.sqrt(0.5)


WARP = [0.0, 0.0, 1.0]   # a head drawn too far up: moved down, its ends bent back, narrower (so it stays in the picture)


def P(u, v=0.0):
    """A point of an item that lies across its picture: u – how far up from the lower left corner, v – to its right side."""
    u, v = u - WARP[0] - WARP[1] * v * v, v * WARP[2]
    return 0.9 + R * (u + v), 15.1 - R * (u - v)


def head_(shift=0.0, bend=0.0, narrow=1.0):
    WARP[:] = [shift, bend, narrow]


def L(*uv):
    return [P(u, v) for u, v in uv]


def mir(pts):
    return [(u, -v) for u, v in pts]


def pic(seed):
    return K.Pic(16, 16, 4, seed=seed)


def grip(p, u0, u1, w, mat, step=0.95, ring=None):
    """A wrapped handle from u0 to u1."""
    m = p.poly(L((u0, -w / 2), (u1, -w / 2), (u1, w / 2), (u0, w / 2)))
    U = (p.x - 0.9) * R - (p.y - 15.1) * R
    V = (p.x - 0.9) * R + (p.y - 15.1) * R
    p.relief(m, mat, 0.5, w * 0.4, line=0.65, tex=0.26 * np.sin(TAU * (U + V * 0.8) / step), drop=0.4)
    for u in ring or ():
        p.relief(p.poly(L((u - 0.32, -w * 0.66), (u + 0.32, -w * 0.66), (u + 0.32, w * 0.66), (u - 0.32, w * 0.66))), (ring_mat := GOLD if mat is LEATHER else SILVER if mat is NAVY else OLDGOLD), 0.62, 0.3, line=0.55)
    return U, V


# ───────────────────────────── Feniks ─────────────────────────────
def wing_guard(p, u, s, mat=PLUME, t=0.0, n=5, spread=(20, 96), lit=FIRE, back=0.0):
    """A pair of wings growing from the shaft at u: `s` long, their feathers fanned from up to down."""
    for side in (-1, 1):
        for i in range(n):
            f = i / (n - 1)
            a = math.radians(spread[1] + (spread[0] - spread[1]) * f)
            ln = s * (0.62 + 0.38 * f)
            b = (u - 0.5 + f * 0.7, side * 0.5)
            K.feather(p, P(*b), P(b[0] + math.cos(a) * ln - back, b[1] + side * math.sin(a) * ln), 1.35 * s / 5, mat, bend=0.10 * side, v0=0.95, v1=0.25, line=0.7, lit=lit, t=t, phase=f * 0.4, drop=0.5, barbs=0.1, tipglow=0.25 if lit is not None else None)


def ph_sword(p, t):
    grip(p, 2.4, 6.4, 1.15, LEATHER, ring=(2.7, 6.1))
    # the blade: black steel, its edges cut like flames, fire in the fuller
    half = [(6.8, 0.0), (6.8, 1.35), (8.3, 1.05), (9.0, 1.95), (10.0, 1.15), (11.4, 1.10), (12.2, 1.95), (13.2, 1.05), (14.6, 1.0), (15.4, 1.65), (16.3, 0.95), (17.8, 0.72), (19.7, 0.0)]
    m = p.poly(L(*half, *mir(half)[::-1]))
    V = (p.x - 0.9) * R + (p.y - 15.1) * R
    U = (p.x - 0.9) * R - (p.y - 15.1) * R
    p.relief(m, STEEL, 0.52, 0.8, amp=0.5, line=0.55, tex=np.where(V < 0, 0.12, -0.10) + (p.noise(0.8, 3, 2) - 0.5) * 0.12, drop=0)
    p.fill(p.edge(m) & (V < 0), STEEL, 0.98, 0)
    core = p.poly(L((7.2, 0.0), (7.6, 0.42), (13.5, 0.36), (18.0, 0.0), (13.5, -0.36), (7.6, -0.42)))
    p.light(core, LAVA, 0.42 + 0.5 * (0.5 + 0.5 * np.sin(TAU * (U / 9 - t))), halo=0.7)
    for u, side in ((9.0, 1), (9.0, -1), (12.2, 1), (12.2, -1), (15.4, 1), (15.4, -1)):   # the fire runs out into the teeth
        p.light(p.line(L((u - 1.0, side * 0.35), (u, side * 1.3)), 0.34, 0.2) & m, LAVA, 0.40 + 0.5 * math.sin(TAU * (t + u / 9)) ** 2, halo=0.4)
    wing_guard(p, 6.7, 5.0, t=t, spread=(38, 116))
    p.relief(p.poly(L((5.7, 0), (6.8, 1.25), (7.9, 0), (6.8, -1.25))), GOLD, 0.62, 0.5, line=0.55)
    K.gem_pic(p, p.ell(*P(6.8), 0.72), RUBY, 0.55, lit=True, halo=0.5)
    p.relief(p.ell(*P(1.6), 1.05), GOLD, 0.6, 0.6, line=0.55)
    p.light(p.ell(*P(1.6), 0.5), LAVA, 0.6 + 0.3 * math.sin(TAU * t), halo=0.6)


def shaft(p, mat, u0=0.8, u1=17.2, w=1.05, rings=(1.4, 5.2, 9.6)):
    m = p.poly(L((u0, -w / 2), (u1, -w / 2), (u1, w / 2), (u0, w / 2)))
    V = (p.x - 0.9) * R + (p.y - 15.1) * R
    U = (p.x - 0.9) * R - (p.y - 15.1) * R
    p.relief(m, mat, 0.5, w * 0.45, line=0.6, tex=(p.noise(0.7, 2, 2, sy=1) - 0.5) * 0.3, drop=0.4)
    trim = GOLD if mat is LEATHER else SILVER if mat is NAVY else OLDGOLD
    for u in rings:
        p.relief(p.poly(L((u - 0.4, -w * 0.72), (u + 0.4, -w * 0.72), (u + 0.4, w * 0.72), (u - 0.4, w * 0.72))), trim, 0.62, 0.3, line=0.5)
    wrap = m & (U > 1.9) & (U < 4.7)
    p.fill(wrap, mat, 0.45 + 0.3 * np.sin(TAU * (U + V * 0.9) / 0.95) - V * 0.2, 0.3)
    p.relief(p.ell(*P(0.9), 0.82), trim, 0.6, 0.5, line=0.5)
    return U, V


def ph_pickaxe(p, t):
    U, V = shaft(p, LEATHER, u1=15.0)
    head_(2.1, 0.03, 0.96)
    for side in (-1, 1):
        # a beak of steel on each side, feathers under it
        for i in range(5):
            f = i / 4
            b = (15.4 - 0.4 * f, side * (0.9 + f * 3.6))
            K.feather(p, P(*b), P(b[0] - 3.3 + 0.9 * f, b[1] + side * (0.6 + 1.0 * f)), 1.55, PLUME, bend=0.08 * side, v0=0.95, v1=0.22, line=0.65, lit=FIRE, t=t, phase=f * 0.4, tipglow=0.3)
        arm = [(17.3, side * 0.2), (17.5, side * 2.4), (16.9, side * 4.8), (15.4, side * 6.9), (12.8, side * 8.3), (14.2, side * 6.2), (15.1, side * 4.2), (15.4, side * 2.2), (15.4, side * 0.2)]
        m = p.poly(L(*spline(arm, n=6)))
        p.relief(m, STEEL, 0.54, 0.7, amp=0.5, line=0.55, tex=(p.noise(0.8, 3, 2) - 0.5) * 0.16)
        vein = p.line(L(*spline([(16.4, side * 0.8), (16.4, side * 3.0), (15.8, side * 5.0), (14.4, side * 6.9)], n=6)), 0.55, 0.22) & m
        p.light(vein, LAVA, 0.42 + 0.5 * (0.5 + 0.5 * np.sin(TAU * (np.abs(V) / 7 - t))), halo=0.6)
        for q in (2.0, 4.0):
            p.relief(p.poly(L((17.7, side * q), (17.6, side * (q + 0.55)), (15.0, side * (q + 0.4)), (15.1, side * (q - 0.15)))) & p.grow(m, 1), GOLD, 0.62, 0.25, line=0.45)
    p.relief(p.poly(L((14.4, 0), (16.4, 1.55), (18.6, 0), (16.4, -1.55))), GOLD, 0.6, 0.6, line=0.55)
    K.gem_pic(p, p.ell(*P(16.4), 0.85), RUBY, 0.55, lit=True, halo=0.6)


def ph_axe(p, t):
    U, V = shaft(p, LEATHER, u1=15.4)
    head_(1.7, 0.0, 0.88)
    # the blade: a wing of fire set in steel; behind it a spike
    blade_ = [(12.0, -0.6), (10.6, -2.6), (9.0, -4.6), (10.6, -5.0), (11.0, -6.6), (12.8, -6.2), (14.0, -7.6), (15.4, -6.2), (17.4, -6.5), (17.6, -4.6), (18.6, -3.0), (17.2, -1.6), (16.8, -0.6)]
    m = p.poly(L(*blade_))
    p.relief(m, STEEL, 0.52, 0.9, amp=0.5, line=0.55, tex=(p.noise(0.8, 3, 2) - 0.5) * 0.16)
    p.fill(p.edge(m, 1) & (V < -3.0), STEEL, 0.98, 0)
    for i in range(6):
        f = i / 5
        a = math.radians(-36 + f * 74)
        K.feather(p, P(14.3, -0.9), P(14.3 + math.sin(a) * 4.6, -0.9 - math.cos(a) * (4.2 + 0.7 * math.sin(f * math.pi))), 1.35, PLUME, v0=1.0, v1=0.3, line=0.65, lit=FIRE, t=t, phase=f * 0.4, tipglow=0.25)
    sp = p.poly(L((13.0, 0.6), (13.2, 2.4), (14.4, 5.0), (15.4, 2.4), (15.8, 0.6)))
    p.relief(sp, STEEL, 0.56, 0.7, amp=0.5, line=0.55)
    p.light(p.line(L((14.3, 1.0), (14.4, 3.4)), 0.42, 0.2), LAVA, 0.55 + 0.35 * math.sin(TAU * t), halo=0.5)
    p.relief(p.poly(L((12.2, 0), (14.3, 1.7), (16.6, 0), (14.3, -1.7))), GOLD, 0.6, 0.6, line=0.55)
    K.gem_pic(p, p.ell(*P(14.35), 0.95), RUBY, 0.55, lit=True, halo=0.6)
    p.relief(p.poly(L((17.0, -0.75), (17.0, 0.75), (18.4, 0))), GOLD, 0.66, 0.4, line=0.5)


# how far a bow is pulled: where the string is held (along the diagonal down to the right) and how far its ends come in
PULL = {'idle': (0.0, 0.0), 'pulling_0': (2.2, 0.25), 'pulling_1': (4.0, 0.55), 'pulling_2': (5.6, 0.95)}


def Q(a, b):
    """A bow's own frame: b along the string (−1 … 1, the upper end first), a – away from it towards the archer's target (up left)."""
    x0, y0 = 9.0 - a * R * 0.86, 9.0 - a * R * 0.86
    return x0 + b * 8.7 * R, y0 - b * 8.7 * R


def bow_line(bend):
    return spline([Q(0.2 - bend, 0.98), Q(2.1 - bend * 0.5, 0.80), Q(4.3, 0.48), Q(5.0, 0.16), Q(5.0, -0.16), Q(4.3, -0.48), Q(2.1 - bend * 0.5, -0.80), Q(0.2 - bend, -0.98)], n=8)


def string(p, state, mat, t):
    pull, bend = PULL[state]
    ends = [Q(0.3 - bend, 0.955), Q(0.3 - bend, -0.955)]
    nock = Q(-pull, 0.0)
    m = p.line([ends[0], nock, ends[1]], 0.26)
    p.light(m, mat, 0.72 + 0.2 * np.sin(TAU * ((p.x - p.y) / 9 - t)))
    return nock


def arrow(p, state, nock, head, fletch, mat, t):
    if state == 'idle':
        return
    tip = Q(PULL[state][0] * -1 + 12.4, 0)
    p.relief(p.line([nock, tip], 0.42), mat, 0.6, 0.2, line=0.5, drop=0.3)
    d = (-R, -R)
    n = (-R, R)
    pt = lambda a, b: (tip[0] + d[0] * a + n[0] * b, tip[1] + d[1] * a + n[1] * b)  # noqa: E731
    h = p.poly([pt(1.5, 0), pt(-0.7, 1.0), pt(-0.2, 0), pt(-0.7, -1.0)])
    p.light(h, head, 0.95 - np.hypot(p.x - pt(1.2, 0)[0], p.y - pt(1.2, 0)[1]) * 0.24, halo=0.5)
    b = lambda a, q: (nock[0] + d[0] * a + n[0] * q, nock[1] + d[1] * a + n[1] * q)  # noqa: E731
    for s_ in (-1, 1):
        p.relief(p.poly([b(0.4, 0.1 * s_), b(1.1, 0.85 * s_), b(2.7, 0.85 * s_), b(2.1, 0.1 * s_)]), fletch, 0.62, 0.3, line=0.55, drop=0.3)


def ph_bow(p, t, state):
    pull, bend = PULL[state]
    nock = string(p, state, FIRE, t)
    line_ = bow_line(bend)
    n = len(line_)
    for side in (1, -1):
        for i in range(7):       # each limb a wing: feathers on its outer side
            f = i / 6
            j = int((0.06 + 0.33 * (1 - f)) * n)
            j = j if side > 0 else n - 1 - j
            x, y = line_[j]
            away = (-R * 0.9 - side * 0.0, -R * 0.9)
            along_ = (side * R, -side * R)
            ln = 1.7 + 1.45 * math.sin((0.25 + 0.75 * (1 - f)) * math.pi * 0.62)
            tip = (x + away[0] * ln * 0.75 + along_[0] * ln * 0.75, y + away[1] * ln * 0.75 + along_[1] * ln * 0.75)
            K.feather(p, (x, y), tip, 1.45, PLUME, bend=0.1 * side, v0=0.98, v1=0.2, line=0.65, lit=FIRE, t=t, phase=f * 0.5, tipglow=0.3)
    limb = p.line(line_, 1.0)
    p.relief(limb, STEEL, 0.54, 0.45, amp=0.45, line=0.55)
    ids = p.line(line_, 0.3)
    p.light(ids & limb & (np.hypot(p.x - Q(5.0, 0)[0], p.y - Q(5.0, 0)[1]) > 2.0), LAVA, 0.42 + 0.5 * (0.5 + 0.5 * np.sin(TAU * ((p.x - p.y) / 12 - t))), halo=0.4)
    g0, g1 = Q(5.0, 0.21), Q(5.0, -0.21)
    p.relief(p.line([g0, g1], 1.45), LEATHER, 0.52, 0.6, line=0.6, tex=0.24 * np.sin(TAU * (p.x - p.y) / 1.1))
    for e in (Q(4.85, 0.25), Q(4.85, -0.25)):
        p.relief(p.ell(*e, 0.92), GOLD, 0.62, 0.5, line=0.55)
        K.gem_pic(p, p.ell(*e, 0.46), RUBY, 0.55, lit=True, halo=0.4)
    for e in (line_[0], line_[-1]):
        p.relief(p.ell(*e, 0.72), GOLD, 0.66, 0.45, line=0.55)
    arrow(p, state, nock, LAVA, PLUME, STEEL, t)


# ───────────────────────────── Lodowe Serce ─────────────────────────────
def crystal(p, base, tip, w, mat=ICE, v=0.52, bulge=0.4, core=None, t=0.0, ph=0.0, drop=0.45):
    """A cut crystal between two points of the diagonal frame; a light runs in it."""
    bx, by = P(*base)
    tx, ty = P(*tip)
    ln = math.hypot(tx - bx, ty - by)
    ux, uy = (tx - bx) / ln, (ty - by) / ln
    at = lambda f, o: (bx + ux * ln * f - uy * o, by + uy * ln * f + ux * o)  # noqa: E731
    pts = [at(0, -w * 0.32), at(bulge, -w * 0.5), at(0.82, -w * 0.36), at(1, 0), at(0.82, w * 0.36), at(bulge, w * 0.5), at(0, w * 0.32)]
    m = K.shard(p, pts, mat, ((bx, by), (tx, ty)), v=v, line=0.6, drop=drop)
    if core is not None:
        s, d, _ = K.along(p, m, [(bx, by), (tx, ty)])
        run = np.clip(np.sin(TAU * (s * 0.8 - t + ph)), 0, 1)
        c = m & (np.abs(d) < w * 0.17) & (s > 0.06) & (s < 0.88)
        p.light(c, core, 0.38 + 0.58 * run)
    return m


def heart_gem(p, u, v, s, rim=True):
    x, y = P(u, v)
    pts = K.turn(K.heart_pts(x, y, s), 45, x, y)
    m = p.poly(pts)
    if rim:
        p.relief(p.grow(m, 2), SILVER, 0.62, 0.3, line=0.55)
    K.gem_pic(p, m, PINK, 0.52, lit=True, halo=0.6)
    hx, hy = x - s * 0.12, y - s * 0.26
    p.light(p.ell(hx, hy, s * 0.11, s * 0.08), ramp('#ffffff', '#ffffff'), 0.9)


def fr_sword(p, t):
    grip(p, 2.6, 6.4, 1.15, NAVY, ring=(2.9, 6.0))
    for side in (-1, 1):   # smaller crystals at the foot of the blade
        crystal(p, (7.2, side * 0.8), (11.8, side * 2.7), 1.5, K.blend(DEEP, VIOLET, 0.5), 0.5, core=VIOLET, t=t, ph=0.2)
        crystal(p, (7.0, side * 0.9), (9.4, side * 3.2), 1.2, ICE, 0.56)
    crystal(p, (6.8, 0), (19.8, 0), 3.3, K.blend(ICE, DEEP, 0.18), 0.52, 0.34, core=AURORA, t=t)
    for u, side, ln in ((11.2, 1, 1.5), (13.4, -1, 1.3), (15.2, 1, 1.0)):
        crystal(p, (u, side * 1.0), (u + ln * 1.3, side * (1.4 + ln * 0.55)), 0.85, ICE, 0.6)
    # the guard: silver, curled like frost, a heart in it
    for side in (-1, 1):
        arm = spline([(6.4, side * 0.4), (6.5, side * 2.2), (7.2, side * 3.8), (8.6, side * 4.4), (8.9, side * 3.6), (8.2, side * 3.3)], n=8)
        p.relief(p.line(L(*arm), 1.05, 0.5), SILVER, 0.6, 0.45, amp=0.45, line=0.55)
        crystal(p, (6.3, side * 2.7), (5.0, side * 4.5), 0.95, ICE, 0.6)
    heart_gem(p, 6.7, 0, 3.0)
    p.relief(p.ell(*P(1.7), 1.0), SILVER, 0.6, 0.6, line=0.55)
    K.gem_pic(p, p.ell(*P(1.7), 0.52), PINK, 0.55, lit=True, halo=0.4)


def fr_pickaxe(p, t):
    shaft(p, NAVY, u1=15.0)
    head_(2.1, 0.03, 0.96)
    for side in (-1, 1):
        crystal(p, (15.6, side * 1.0), (12.0, side * 4.0), 1.6, K.blend(DEEP, VIOLET, 0.5), 0.5, core=VIOLET, t=t, ph=0.3)
        crystal(p, (17.0, side * 1.6), (19.0, side * 4.0), 1.2, ICE, 0.58)
        # the arm in two crystals, bending down
        crystal(p, (16.6, side * 0.6), (15.9, side * 6.0), 2.6, K.blend(ICE, DEEP, 0.2), 0.54, 0.5, core=AURORA, t=t)
        crystal(p, (16.2, side * 4.3), (12.4, side * 8.6), 2.0, ICE, 0.54, 0.35, core=AURORA, t=t, ph=-0.3)
        p.relief(p.line(L((17.4, side * 4.3), (14.9, side * 4.7)), 0.75), SILVER, 0.64, 0.35, line=0.5)
    heart_gem(p, 16.4, 0, 3.7)


def fr_axe(p, t):
    shaft(p, NAVY, u1=15.4)
    head_(1.7, 0.0, 0.88)
    # a crescent of ice, a snowflake of light in it
    outer = spline([(9.4, -4.4), (10.6, -6.0), (12.6, -7.1), (14.6, -7.3), (16.6, -6.7), (18.4, -5.0)], n=8)
    inner = spline([(18.4, -5.0), (17.2, -3.0), (16.8, -0.7), (12.2, -0.7), (11.6, -2.6), (9.4, -4.4)], n=6)
    m = p.poly(L(*outer, *inner))
    U = (p.x - 0.9) * R - (p.y - 15.1) * R
    V = (p.x - 0.9) * R + (p.y - 15.1) * R
    ids, e, own = p.cells(38, 5, 1, 1.2)
    p.relief(m, K.blend(ICE, DEEP, 0.2), 0.50, 0.8, amp=0.4, line=0.6, tex=(own - 0.5) * 0.44)
    p.fill(m & (e < 0.12), ICE, 0.9, 0)
    edge = p.poly(L(*outer, *[(u + (0.0), v + 0.95) for u, v in outer[::-1]])) & m
    p.fill(edge, ICE, 0.86 + 0.1 * np.sin(U * 2.4), 0.2)
    fl = snowflake(p, *P(14.4, -3.7), 2.3, 0.36, a0=math.pi / 4)
    p.light(fl & m, FROST, 0.62 + 0.33 * np.sin(TAU * (t - np.hypot(p.x - P(14.4, -3.7)[0], p.y - P(14.4, -3.7)[1]) / 4)), halo=0.5)
    for u, v, a, b, w in ((13.2, 0.8, 11.8, 4.2, 1.3), (14.4, 0.8, 14.8, 5.4, 1.8), (15.6, 0.8, 17.4, 4.0, 1.3)):
        crystal(p, (u, v), (a, b), w, K.blend(DEEP, VIOLET, 0.4) if w < 1.5 else ICE, 0.54, core=VIOLET if w < 1.5 else AURORA, t=t)
    crystal(p, (16.8, 0), (19.7, 0), 1.4, ICE, 0.6)
    heart_gem(p, 14.4, 0, 3.1)


def fr_bow(p, t, state):
    pull, bend = PULL[state]
    nock = string(p, state, AURORA, t)
    line_ = bow_line(bend)
    n = len(line_)

    def cr(a, b, w, mat, v=0.54, core=None, ph=0.0):
        """A crystal between two points of the picture."""
        inv = lambda q: ((q[0] - 0.9) * R - (q[1] - 15.1) * R, (q[0] - 0.9) * R + (q[1] - 15.1) * R)  # noqa: E731
        crystal(p, inv(a), inv(b), w, mat, v, 0.45, core, t, ph)
    for side in (1, -1):
        for f, ln, w, mat in ((0.12, 2.6, 1.1, ICE), (0.21, 3.3, 1.3, K.blend(DEEP, VIOLET, 0.5)), (0.30, 2.7, 1.1, ICE), (0.375, 2.0, 0.95, K.blend(DEEP, VIOLET, 0.5))):
            j = int(f * n) if side > 0 else n - 1 - int(f * n)
            x, y = line_[j]
            cr((x, y), (x - R * ln * 0.95 + side * R * ln * 0.45, y - R * ln * 0.95 - side * R * ln * 0.45), w, mat, 0.55)
        a, b, c, d = (line_[int(q * (n - 1))] if side > 0 else line_[n - 1 - int(q * (n - 1))] for q in (0.0, 0.17, 0.33, 0.45))
        cr(d, b, 1.9, K.blend(ICE, DEEP, 0.2), 0.54, AURORA, 0.2)
        cr(c, a, 1.45, ICE, 0.56, AURORA, 0.0)
        p.relief(p.ell(*b, 0.55), SILVER, 0.66, 0.4, line=0.5)
    g0, g1 = Q(5.0, 0.20), Q(5.0, -0.20)
    p.relief(p.line([g0, g1], 1.45), NAVY, 0.55, 0.6, line=0.6, tex=0.24 * np.sin(TAU * (p.x - p.y) / 1.1))
    for e in (Q(4.9, 0.25), Q(4.9, -0.25)):
        p.relief(p.ell(*e, 0.86), SILVER, 0.62, 0.5, line=0.55)
    x, y = Q(5.3, 0)
    m = p.poly(K.turn(K.heart_pts(x, y, 2.5), -45, x, y))
    p.relief(p.grow(m, 1), SILVER, 0.62, 0.3, line=0.55)
    K.gem_pic(p, m, PINK, 0.52, lit=True, halo=0.6)
    arrow(p, state, nock, FROST, PINK, SILVER, t)


# ───────────────────────────── Głębiny ─────────────────────────────
def pearl(p, x, y, r):
    m = p.ell(x, y, r)
    p.relief(m, PEARL, 0.60, r, amp=0.5, line=0.6)
    p.light(p.ell(x - r * 0.35, y - r * 0.38, r * 0.26), ramp('#ffffff', '#ffffff'), 0.9)
    q = m & (np.hypot(p.x - x - r * 0.3, p.y - y - r * 0.35) < r * 0.5)
    p._over(q, np.array([255, 180, 214.]), 0.25)


def fan(p, u, v, s, a0, a1, n=7, flip=1):
    """A scallop fanned out from (u, v) of the diagonal frame, between two angles (0 = up along the shaft)."""
    for i in range(n):
        f = i / (n - 1)
        a = math.radians(a0 + (a1 - a0) * f)
        ln = s * (0.84 + 0.16 * math.sin(f * math.pi))
        tip = (u + math.cos(a) * ln, v + math.sin(a) * ln)
        m = p.line([P(u, v), P(*tip)], 0.34, s * 2.1 / n)
        dd = np.hypot(p.x - P(u, v)[0], p.y - P(u, v)[1]) / ln
        p.relief(m, K.blend(CORAL, PEARL, 0.18), 0.52, 0.4, amp=0.42, line=0.55, tex=0.26 * (dd - 0.5) - np.where((dd * 5 % 1) < 0.22, 0.10, 0), drop=0.3)
        p.fill(m & (dd > 0.92), PEARL, 0.62, 0.2)


def coral_twig(p, u, v, a, s, mat=CORAL):
    """A little coral growing at (u, v) in the direction a."""
    def go(u, v, a, s, w, deep):
        e = (u + math.cos(a) * s, v + math.sin(a) * s)
        p.relief(p.line([P(u, v), P(*e)], w, w * 0.8), mat, 0.56, 0.3, line=0.55, drop=0.35)
        p.fill(p.ell(*P(*e), w * 0.5), mat, 0.92, 0)
        if deep:
            go(*e, a + 0.55, s * 0.72, w * 0.8, deep - 1)
            go(u + math.cos(a) * s * 0.6, v + math.sin(a) * s * 0.6, a - 0.75, s * 0.7, w * 0.8, deep - 1)
    go(u, v, a, s, 0.6, 2)


def ab_sword(p, t):
    grip(p, 2.6, 6.2, 1.15, SCALE, ring=(2.9, 5.8))
    U = (p.x - 0.9) * R - (p.y - 15.1) * R
    V = (p.x - 0.9) * R + (p.y - 15.1) * R
    # a blade that runs like a wave, scales along its heart, gold on its edge
    mid = lambda u: 0.62 * math.sin((u - 7.0) * 0.86) * min(1, (19.8 - u) / 5)  # noqa: E731
    wid = lambda u: 1.65 * min(1, (19.9 - u) / 4.2) ** 0.8 if u > 8 else 1.65  # noqa: E731
    us = np.linspace(6.6, 19.8, 34)
    m = p.poly(L(*[(u, mid(u) + wid(u)) for u in us], *[(u, mid(u) - wid(u)) for u in us[::-1]]))
    p.relief(m, OLDGOLD, 0.62, 0.35, line=0.6, drop=0)
    core = p.poly(L(*[(u, mid(u) + wid(u) * 0.62) for u in us[:-2]], *[(u, mid(u) - wid(u) * 0.62) for u in us[:-2][::-1]]))
    scales(p, core, 1.5, 0.52, 4, turn_=np.clip((U - 8) / 12, 0, 1))
    p._over(p.edge(core), SCALE[0] * 0.7, 0.7)
    vein = p.line(L(*[(u, mid(u)) for u in us[1:-3]]), 0.5, 0.3)
    p.light(vein, BIO, 0.32 + 0.62 * (0.5 + 0.5 * np.sin(TAU * (U / 8 - t))), halo=0.7)
    for side in (-1, 1):
        coral_twig(p, 7.4, side * 1.6, side * 0.75, 1.5, CORAL if side > 0 else K.blend(VIOL, CORAL, 0.4))
        arm = spline([(6.3, side * 0.4), (6.0, side * 2.2), (6.9, side * 3.9), (8.3, side * 4.0)], n=8)
        p.relief(p.line(L(*arm), 1.0, 0.6), OLDGOLD, 0.62, 0.45, amp=0.45, line=0.55)
        pearl(p, *P(8.4, side * 3.95), 0.72)
    fan(p, 5.5, 0, 3.6, -66, 66)
    pearl(p, *P(6.2), 1.05)
    pearl(p, *P(1.6), 1.0)


def ab_pickaxe(p, t):
    U, V = shaft(p, SCALE, u1=15.0)
    head_(2.1, 0.03, 0.96)
    for side in (-1, 1):
        # a horn in a spiral on each side, coral growing on it
        coral_twig(p, 17.3, side * 3.2, side * 0.35, 1.5, CORAL if side > 0 else K.blend(VIOL, CORAL, 0.4))
        coral_twig(p, 14.9, side * 2.6, side * 2.5, 1.1, K.blend(VIOL, CORAL, 0.4) if side > 0 else CORAL)
        path = spline([(16.4, side * 0.6), (16.7, side * 3.2), (15.8, side * 5.8), (14.0, side * 7.6), (12.3, side * 8.6)], n=8)
        m = p.line(L(*path), 2.2, 0.35)
        s, d, ln = K.along(p, m, L(*path))
        tw = np.sin(TAU * (s * 5.5 + d * 0.34 * side))
        p.relief(m, K.blend(PEARL, OLDGOLD, 0.25), 0.52, 0.7, amp=0.45, line=0.6, tex=0.16 * tw)
        p.light(m & (tw < -0.86) & (s > 0.12) & (s < 0.93), BIO, 0.40 + 0.5 * (0.5 + 0.5 * np.sin(TAU * (s - t))))
        p.relief(p.line(L((17.8, side * 1.9), (15.2, side * 1.9)), 0.8), OLDGOLD, 0.62, 0.35, line=0.55)
    fan(p, 14.6, 0, 4.4, -44, 44)
    pearl(p, *P(15.4), 1.25)


def ab_axe(p, t):
    U, V = shaft(p, SCALE, u1=15.0)
    head_(2.3, 0.0, 0.88)
    # the blade is a manta's wing, lights along it
    front_ = spline([(17.0, -0.5), (18.7, -2.4), (18.9, -4.6), (17.4, -6.6), (14.6, -8.0)], n=8)
    hind = spline([(14.6, -8.0), (13.6, -6.0), (12.0, -5.2), (9.6, -5.4), (8.6, -4.6), (10.6, -3.0), (12.2, -0.5)], n=8)
    m = p.poly(L(*front_, *hind))
    dd = p.inside(m)
    p.fill(m, MANTA, 0.46 + 0.16 * np.sin(U * 1.1 + V * 0.7) + (p.noise(1.4, 3, 2) - 0.5) * 0.3 - 0.2 * np.clip(1 - dd / 0.8, 0, 1), 0.35)
    p.relief(m & ~p.shrink(m, 3), OLDGOLD, 0.6, 0.3, line=0.55, drop=0)
    p.light(p.edge(m) & (V < -3.2), BIO, 0.62 + 0.3 * np.sin(TAU * (U / 8 - t)))
    for i, (u, v, r) in enumerate(((15.6, -2.2, 0.62), (15.9, -3.8, 0.52), (15.6, -5.3, 0.42), (14.0, -3.0, 0.5), (13.8, -4.5, 0.42), (12.4, -3.4, 0.38), (12.0, -4.3, 0.3))):
        x, y = P(u, v)
        p.put(p.ell(x, y, r + 0.3) & m, '#061226', 0.7)
        p.light(p.ell(x, y, r), BIO, 0.35 + 0.55 * (0.5 + 0.5 * math.sin(TAU * (t + v / 7))), halo=0.6)
    for a, s_, mat in ((0.9, 1.9, CORAL), (1.8, 1.7, K.blend(VIOL, CORAL, 0.4)), (2.5, 1.4, CORAL)):
        coral_twig(p, 14.4, 0.8, a, s_, mat)
    p.relief(p.poly(L((12.2, 0), (14.4, 1.6), (16.8, 0), (14.4, -1.6))), OLDGOLD, 0.6, 0.6, line=0.55)
    pearl(p, *P(14.45), 1.05)
    p.relief(p.poly(L((17.0, -0.7), (17.0, 0.7), (19.2, 0))), OLDGOLD, 0.68, 0.4, line=0.5)


def ab_bow(p, t, state):
    pull, bend = PULL[state]
    nock = string(p, state, BIO, t)
    line_ = bow_line(bend)
    # one arm of a kraken, its suckers outside, coiled at both ends
    n = len(line_)
    half = n // 2
    for side in (1, -1):
        part_ = line_[half::-1] if side > 0 else line_[half:]
        e0, e1 = part_[-2], part_[-1]
        ang = math.atan2(e1[1] - e0[1], e1[0] - e0[0])
        x, y = e1
        coil = []
        for i in range(9):
            ang += side * -0.62
            x, y = x + math.cos(ang) * 0.62 * (1 - i * 0.05), y + math.sin(ang) * 0.62 * (1 - i * 0.05)
            coil.append((x, y))
        path = part_ + coil
        m = p.line(path, 2.1, 0.42)
        s, d, ln = K.along(p, m, path)
        w = (2.1 + (0.42 - 2.1) * s) / 2
        f = d / np.maximum(w, 0.05) * side
        p.relief(m, K.blend(VIOL, SCALE, 0.25), 0.52, 0.6, amp=0.4, line=0.6, tex=0.10 * np.sin(s * ln * 5) - 0.12 * f)
        belly = m & (f < -0.25)
        p.fill(belly, K.blend(CORAL, PEARL, 0.35), 0.56 + 0.2 * f + 0.2, 0.25)
        k = s * ln / 0.92
        sk = m & (np.hypot((k % 1 - 0.5) * 0.92, (f + 0.62) * w) < np.minimum(0.36, w * 0.42))
        p.fill(sk, PEARL, 0.68, 0.2)
        p.light(m & (np.hypot((k % 1 - 0.5) * 0.92, (f + 0.62) * w) < np.minimum(0.17, w * 0.2)), BIO, 0.42 + 0.5 * (0.5 + 0.5 * np.sin(TAU * (s - t))))
    g0, g1 = Q(5.0, 0.21), Q(5.0, -0.21)
    p.relief(p.line([g0, g1], 1.7), SCALE, 0.5, 0.6, line=0.6, tex=0.24 * np.sin(TAU * (p.x - p.y) / 1.1))
    for e in (Q(4.9, 0.26), Q(4.9, -0.26)):
        p.relief(p.ell(*e, 1.0), OLDGOLD, 0.62, 0.5, line=0.55)
        pearl(p, *e, 0.6)
    arrow(p, state, nock, BIO, CORAL, OLDGOLD, t)


FLAT = {'phoenix': (ph_sword, ph_pickaxe, ph_axe, ph_bow), 'frostheart': (fr_sword, fr_pickaxe, fr_axe, fr_bow), 'abyss': (ab_sword, ab_pickaxe, ab_axe, ab_bow)}


def flat(theme, slot):
    """The textures of a flat skin: { name's ending: [frame, …] }."""
    t = THEMES[theme]
    K.Pic.tint = t['tint']
    fn = FLAT[theme][('sword', 'pickaxe', 'axe', 'bow').index(slot)]
    out = {}
    for state in (PULL if slot == 'bow' else ('',)):
        frames = []
        for f in range(t['frames']):
            p = pic(t['season'] * 100 + len(slot))
            head_()
            fn(p, f / t['frames'], *([state] if slot == 'bow' else []))
            head_()
            a = p.array()
            a[..., 3] = np.where(a[..., 3] > 110, 255, 0)
            frames.append(a)
        solid_ = np.max([a[..., 3] for a in frames], 0)
        for a in frames:       # one outline in every frame, so the item keeps its shape in the hand
            a[..., 3] = np.where((a[..., 3] == 0) & (solid_ > 0), 0, a[..., 3])
            if (a[..., 3] != solid_).any():
                raise ValueError(f'{slot}_{theme}: the outline changes between frames')
        out['' if state in ('', 'idle') else '_' + state] = [Image.fromarray(a, 'RGBA') for a in frames]
    return out


# ───────────────────────────── the shield and the trident ─────────────────────────────
class fine:
    """gen_itemskins3d at four texels a pixel (its own things have two)."""

    def __enter__(self):
        self.old = solid.D, solid.SHEET
        solid.D, solid.SHEET = 4, 128

    def __exit__(self, *_):
        solid.D, solid.SHEET = self.old


def as_art(p, glow=False):
    a = solid.Art(p.W, p.H)
    a.a = p.glow_array() if glow else p.array()
    a.a[..., 3] = np.where(a.a[..., 3] > 100, 255, 0)
    return a


def rim_(p, mat, w=1.0, corner=2.4):
    e = ~p.rect(w, w, p.w - w, p.h - w)
    p.shade(np.clip(K.ndi.gaussian_filter(e.astype(float), 3) * 1.3, 0, 1) * ~e, 0.55)
    p.relief(e, mat, 0.56, 0.45, line=0.55, drop=0)
    for sx in (0, 1):
        for sy in (0, 1):
            pts = [(x if sx == 0 else p.w - x, y if sy == 0 else p.h - y) for x, y in ((0, 0), (corner, 0), (corner * 0.86, corner * 0.44), (corner * 0.44, corner * 0.86), (0, corner))]
            p.relief(p.poly(pts), mat, 0.64, 0.5, line=0.5)
            c = (corner * 0.36 if sx == 0 else p.w - corner * 0.36, corner * 0.36 if sy == 0 else p.h - corner * 0.36)
            p.relief(p.ell(*c, 0.42), mat, 0.8, 0.4, line=0.5)
    for sx in (0, 1):
        x = 0 if sx == 0 else p.w - 1.5
        p.relief(p.rect(x - 0.1, p.h / 2 - 1.6, x + 1.6, p.h / 2 + 1.6), mat, 0.66, 0.45, line=0.5)


def ph_front(t):
    p = K.Pic(12, 22, 4, seed=131)
    ids, e, own = p.cells(22, 3, 1, 1.2)
    p.relief(p.all, STEEL, 0.40, 0.5, tex=(own - 0.5) * 0.26 + (p.noise(1.0, 3, 2) - 0.5) * 0.14, drop=0)
    K.cracks(p, p.all, 22, 3, LAVA, t, 0.2, halo=0.55, dark='#0b0708', sx=1, sy=1.2)
    p.light(p.ell(6, 10.2, 4.6, 6.4) & ~p.ell(6, 10.2, 4.2, 6.0), LAVA, 0.55 + 0.25 * np.sin(TAU * (np.arctan2(p.y - 10.2, p.x - 6) / TAU - t)), halo=0.6)
    r = np.hypot((p.x - 6) / 4.2, (p.y - 10.2) / 6.0)
    p.fill(r < 1, ramp('#1a0608', '#360a0a', '#5a120c', '#8a2210'), 0.75 - r * 0.7, 0.3)
    # the bird over the whole face, its tail in the flames below
    from gen_season_capes import great_phoenix
    great_phoenix(p, 6.0, 9.2, 10.6, t)
    rim_(p, GOLD)
    for x, y in ((6, 1.9), (6, 20.1)):
        p.relief(p.poly([(x - 1.5, y), (x, y - 1.0), (x + 1.5, y), (x, y + 1.0)]), GOLD, 0.66, 0.5, line=0.5)
        K.gem_pic(p, p.ell(x, y, 0.62, 0.5), RUBY, 0.55, lit=True, halo=0.4)
    return p, [(2, 5, 10, 14, 2.45), (3.6, 6, 8.4, 11.6, 2.85)]


def fr_front(t):
    p = K.Pic(12, 22, 4, seed=231)
    ids, e, own = p.cells(30, 4, 1, 1.5)
    p.relief(p.all, K.blend(DEEP, ICE, 0.35), 0.44, 0.5, tex=(own - 0.5) * 0.5 - 0.1 * (p.y / 22 - 0.5), drop=0)
    p.fill(e < 0.13, ICE, 0.88, 0)
    run = np.clip(np.sin(TAU * (p.y / 22 * 1.0 + p.x / 24 - t)), 0, 1) ** 2
    p.light((e < 0.13) & (own > 0.3), AURORA, 0.35 + 0.6 * run)
    # crystals behind the heart like rays, the heart itself in silver
    for a, ln, w in ((-90, 8.2, 2.3), (-58, 6.4, 1.9), (-122, 6.4, 1.9), (-28, 5.0, 1.6), (-152, 5.0, 1.6), (4, 4.6, 1.4), (176, 4.6, 1.4), (38, 5.4, 1.5), (142, 5.4, 1.5), (66, 6.8, 1.7), (114, 6.8, 1.7), (90, 8.0, 2.0)):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        b, e_ = (6 + c * 1.6, 11 + s * 1.6), (6 + c * ln, 11 + s * ln)
        nx, ny = -s * w / 2, c * w / 2
        K.shard(p, [(b[0] - nx * 0.6, b[1] - ny * 0.6), (b[0] + (e_[0] - b[0]) * 0.5 - nx, b[1] + (e_[1] - b[1]) * 0.5 - ny), e_, (b[0] + (e_[0] - b[0]) * 0.5 + nx, b[1] + (e_[1] - b[1]) * 0.5 + ny), (b[0] + nx * 0.6, b[1] + ny * 0.6)],
                ICE if abs(a) % 64 != 58 else K.blend(DEEP, VIOLET, 0.5), (b, e_), v=0.56, line=0.55, drop=0.5)
    h = p.poly(K.heart_pts(6, 11.1, 6.6))
    p.relief(p.grow(h, 3), SILVER, 0.62, 0.6, line=0.55, drop=0.6)
    K.gem_pic(p, h, PINK, 0.50 + 0.05 * math.sin(TAU * t), lit=True, halo=0.6)
    K.star_pic(p, 4.6, 9.6, 1.1, ramp('#ffd8ea', '#ffffff'), thin=0.14)
    rim_(p, SILVER)
    for i, x in enumerate(np.arange(2.8, 9.6, 0.92)):   # icicles under the rim
        ln = (1.6, 2.6, 1.3, 3.2, 1.9, 2.3)[i % 6]
        K.shard(p, [(x - 0.42, 1.0), (x + 0.42, 1.0), (x, 1.0 + ln)], ICE, ((x, 1.0), (x, 1.0 + ln)), v=0.7, line=0.4)
    return p, [(2.5, 7.2, 9.5, 15.2, 2.45), (3.6, 8.2, 8.4, 13.4, 2.85)]


def ab_front(t):
    p = K.Pic(12, 22, 4, seed=331)
    scales(p, p.all, 2.4, 0.42, 5, turn_=np.clip(p.y / 22, 0, 1))
    # a great scallop with a pearl, Poseidon's sign over it
    cx, cy = 6.0, 16.6
    for i in range(9):
        a = math.radians(-90 + (i - 4) * 21)
        ln = 8.6 - 0.16 * abs(i - 4) ** 2 * 0.55
        m = p.line([(cx, cy), (cx + math.cos(a) * ln, cy + math.sin(a) * ln)], 0.7, 2.7)
        dd = np.hypot(p.x - cx, p.y - cy) / ln
        p.relief(m, K.blend(CORAL, PEARL, 0.15), 0.50, 0.7, amp=0.4, line=0.55, tex=0.30 * (dd - 0.5) - np.where((dd * 6 % 1) < 0.2, 0.10, 0), drop=0.4)
        p.fill(m & (dd > 0.90), PEARL, 0.74, 0.2)
        p.fill(m & (np.abs(dd - 0.62) < 0.05), VIOL, 0.72, 0.2)
    p.relief(p.poly([(3.0, 16.0), (9.0, 16.0), (8.0, 18.6), (4.0, 18.6)]), OLDGOLD, 0.6, 0.6, line=0.55)
    q = np.hypot(p.x - cx, p.y - 13.4) / 4.4
    glow = 0.5 + 0.2 * math.sin(TAU * t)
    p.rgb = 255 - (255 - p.rgb) * (1 - np.clip(1 - q, 0, 1)[..., None] ** 1.4 * glow * np.array([140, 246, 255.]) / 255)
    m = p.ell(cx, 13.4, 2.0)
    p.relief(p.ell(cx, 13.4, 2.35), OLDGOLD, 0.58, 0.4, line=0.55, drop=0.6)
    p.relief(m, PEARL, 0.62, 1.9, amp=0.5, line=0.5, drop=0)
    p.light(m & ~p.ell(cx + 0.35, 13.75, 1.75), ramp('#d8f8ff', '#ffffff'), 0.7)
    p.light(p.ell(cx - 0.7, 12.7, 0.42, 0.3, -40), ramp('#ffffff', '#ffffff'), 0.9)
    sea_sign(p, 6.0, 5.4, 6.4, OLDGOLD, line=0.55)
    for i in range(9):   # bubbles rising in it
        r = np.random.RandomState(70 + i)
        x, y, rad = r.uniform(1.8, 10.2), r.uniform(2.6, 19.6), r.uniform(0.26, 0.5)
        d = np.hypot(p.x - x, p.y - y) / rad
        p.light((d < 1) & (d > 0.56), BIO, 0.45 + 0.4 * math.sin(TAU * (t + i / 9)) ** 2)
    rim_(p, OLDGOLD)
    for x, y in ((0.95, 0.95), (11.05, 0.95), (0.95, 21.05), (11.05, 21.05)):
        pearl(p, x, y, 0.62)
    return p, [(2.4, 9.4, 9.6, 17.6, 2.45), (3.6, 11.0, 8.4, 15.8, 2.85)]


BACK = {'phoenix': (LEATHER, STEEL, GOLD), 'frostheart': (NAVY, DEEP, SILVER), 'abyss': (SCALE, ABYSS, OLDGOLD)}


def back_side(theme):
    """The side towards its bearer: boards, two straps, the rim round them."""
    mat, plate_, trim = BACK[theme]
    p = K.Pic(12, 22, 4, seed=41)
    for i in range(5):
        x = 0.8 + i * 2.1
        p.relief(p.rect(x, -1, x + 2.05, 23), plate_, 0.40 + 0.05 * (i % 2), 0.3, line=0.5, tex=(p.noise(0.6, i, 3, sy=6) - 0.5) * 0.3, drop=0)
    for y in (4.6, 15.6):
        K.hide(p, p.rect(0.8, y, 11.2, y + 1.9), mat, 0.52, 3)
        K.rivets(p, [(2.0, y + 0.95), (10.0, y + 0.95)], trim, 0.42)
    e = ~p.rect(0.9, 0.9, 11.1, 21.1)
    p.relief(e, trim, 0.54, 0.4, line=0.5)
    return p


def shield(theme):
    t = THEMES[theme]
    K.Pic.tint = t['tint']
    fronts, glows, raised = [], [], None
    for f in range(t['frames']):
        p, raised = {'phoenix': ph_front, 'frostheart': fr_front, 'abyss': ab_front}[theme](f / t['frames'])
        fronts.append(as_art(p))
        glows.append(p)
    keep = np.min([g.g[..., 3] for g in glows], 0) > 90       # what shines keeps one outline in every frame
    arts = []
    for g in glows:
        a = solid.Art(g.W, g.H)
        a.a[keep] = np.dstack([np.clip(g.rgb, 0, 255), np.full(g.a.shape, 255.0)])[keep].round().astype(np.uint8)
        arts.append(a)
    s = solid.Skin(t['frames'])
    fw, fh = 48, 88
    s.paste('main', fronts, 0, 0)
    s.paste('main', as_art(back_side(theme)), fw, 0)
    g = K.Pic(6, 6, 4, seed=43)
    K.hide(g, g.all, BACK[theme][0], 0.5, 4, drop=0)
    g.fill(g.all, BACK[theme][0], 0.46 + 0.28 * np.sin(TAU * (g.x + g.y) / 1.5), 0.3)
    s.paste('main', as_art(g), 0, fh)
    s.paste('glow', arts, 0, 0)

    def at(x0, y0, x1, y1, z, sheet='main'):
        """A piece of the front (model pixels from its upper left corner), standing out to z."""
        return [x0 - 6, 11 - y1, 2 if sheet == 'main' else z], [x1 - 6, 11 - y0, z], (sheet, x0 * 4, y0 * 4, x1 * 4, y1 * 4)
    s.box([-6, -11, 1], [6, 11, 2], {'south': (0, 0, fw, fh), 'north': (fw, 0, 2 * fw, fh), 'west': (0, 0, 2, fh), 'east': (fw - 2, 0, fw, fh), 'up': (0, 0, fw, 2), 'down': (0, fh - 2, fw, fh)})
    rims = [(0, 0, 12, 1, 2.35), (0, 21, 12, 22, 2.35), (0, 1, 1, 21, 2.35), (11, 1, 12, 21, 2.35)]
    for x0, y0, x1, y1, z in rims + raised:
        a, b, uv = at(x0, y0, x1, y1, z)
        _, u0, v0, u1, v1 = uv
        s.box(a, b, {'south': uv[1:], 'west': (u0, v0, u0 + 1, v1), 'east': (u1 - 1, v0, u1, v1), 'up': (u0, v0, u1, v0 + 1), 'down': (u0, v1 - 1, u1, v1)})
    for x0, y0, x1, y1, z in [(1, 1, 11, 21, 2.0)] + rims + raised:
        if keep[round(y0 * 4):round(y1 * 4), round(x0 * 4):round(x1 * 4)].any():
            a, b, uv = at(x0, y0, x1, y1, z + 0.02, 'glow')
            s.box(a, b, {'south': uv}, glow=True)
    side = (0, fh, 24, fh + 24)
    s.box([-1, -3, -5], [1, 3, 1], {'west': side, 'east': side, 'north': (0, fh, 8, fh + 24), 'up': (0, fh, 8, fh + 24), 'down': (0, fh, 8, fh + 24)})
    return s


def trident(theme):
    t = THEMES[theme]
    K.Pic.tint = t['tint']
    b = solid.Bench(t['frames'])

    def mat(m, v=0.5, bevel=0.35, tex=0.10, line=0.4, then=None, glow=None):
        """A face of the model painted by season_kit; glow: a light in it (material)."""
        def paint(a, time, side):
            p = K.Pic(a.w / 4, a.h / 4, 4, seed=a.w * 7 + a.h)
            face = {'front': 'front', 'side': 'left', 'end': 'top'}[side]
            if glow is not None:
                r = np.hypot((p.x / p.w - 0.5) * 1.5, (p.y / p.h - 0.5) * 1.2)
                p.fill(p.all, glow, 0.92 - 0.42 * r + 0.16 * np.sin(TAU * (time - p.y / 4)), 0.3)
            else:
                p = K.plate(m, bevel, v, tex, seed=a.w + a.h, line=line)(a.w / 4, a.h / 4, face)
            if then:
                then(p, side, time)
            a.a[:] = p.array()[:a.h, :a.w]
            a.a[..., 3] = 255
        return paint

    leather, metal_, trim, stone, blade_ = {
        'phoenix': (LEATHER, STEEL, GOLD, LAVA, STEEL), 'frostheart': (NAVY, SILVER, SILVER, PINK, ICE), 'abyss': (SCALE, OLDGOLD, OLDGOLD, BIO, OLDGOLD)}[theme]

    def wrapped(p, side, time):
        p.fill(p.all, leather, 0.48 + 0.30 * np.sin(TAU * (p.y + p.x * 0.8) / 0.95), 0.3)

    def vein(p, side, time):
        if side != 'end' and p.h > 1.5:
            lit_ = {'phoenix': LAVA, 'frostheart': AURORA, 'abyss': BIO}[theme]
            p.fill(np.abs(p.x - p.w / 2) < 0.16, lit_, 0.45 + 0.45 * np.sin(TAU * (p.y / 5 + time)) ** 2, 0.2)
    b.part(-0.5, -26, -0.5, 0.5, -17, 0.5, mat(metal_ if theme != 'abyss' else SCALE, 0.46, then=vein))
    b.part(-0.5, -10, -0.5, 0.5, -3.6, 0.5, mat(metal_ if theme != 'abyss' else SCALE, 0.46, then=vein))
    b.part(-0.68, -17, -0.68, 0.68, -10, 0.68, mat(leather, then=wrapped))
    for y in (-17.7, -10.05, -5.4):
        b.part(-0.95, y, -0.95, 0.95, y + 0.8, 0.95, mat(trim, 0.58))
    b.part(-0.85, -26.3, -0.85, 0.85, -24.9, 0.85, mat(trim, 0.56))
    b.part(-0.55, -27, -0.55, 0.55, -26.2, 0.55, mat(None, glow=stone), glow=True)
    b.part(-1.1, -4.0, -1.0, 1.1, -2.0, 1.0, mat(trim, 0.56))
    b.part(-0.85, -2.45, -1.35, 0.85, -0.75, 1.35, mat(None, glow=stone), glow=True, turn=45)
    hot = {'phoenix': LAVA, 'frostheart': AURORA, 'abyss': BIO}[theme]
    edge = mat(blade_, 0.56, then=vein)
    if theme == 'phoenix':
        # a phoenix with its wings up: three points of steel, feathers of gold and fire between them
        feather = lambda v: mat(PLUME, v, 0.4, 0.14)  # noqa: E731
        b.part(-3.0, -2.1, -0.75, 3.0, -0.9, 0.75, mat(GOLD, 0.56))
        b.part(1.75, -1.0, -0.5, 2.75, 2.8, 0.5, edge, mirror=True)
        b.part(1.95, 2.8, -0.35, 2.55, 4.2, 0.35, mat(STEEL, 0.72), mirror=True)
        b.part(-0.6, -0.9, -0.55, 0.6, 3.5, 0.55, edge)
        b.part(-0.35, 3.5, -0.35, 0.35, 5, 0.35, mat(STEEL, 0.74))
        for x0, y0, ln, tn, v in ((2.9, -2.4, 3.6, -22.5, 0.62), (3.4, -2.6, 2.6, -45, 0.44), (2.5, -3.6, 2.0, -45, 0.34)):
            b.part(x0, y0, -0.28, x0 + 0.9, y0 + ln, 0.28, feather(v), turn=tn, mirror=True)
        b.part(0.95, -0.6, -0.3, 1.5, 1.9, 0.3, feather(0.66), glow=False, turn=-22.5, mirror=True)
        b.part(-1.0, -7.4, 0.45, -0.3, -5.0, 0.9, feather(0.5), turn=22.5, mirror=True)
        b.part(2.05, 0.2, -0.56, 2.45, 2.4, 0.56, mat(None, glow=hot), glow=True, mirror=True)
        b.part(-0.2, 0.0, -0.62, 0.2, 3.2, 0.62, mat(None, glow=hot), glow=True)
    elif theme == 'frostheart':
        cr = lambda m, v: mat(m, v, 0.3, 0.2, line=0.25)  # noqa: E731
        b.part(-2.7, -2.1, -0.7, 2.7, -0.95, 0.7, mat(SILVER, 0.58))
        b.part(1.55, -1.0, -0.6, 2.75, 1.8, 0.6, cr(K.blend(ICE, DEEP, 0.3), 0.5), mirror=True)
        b.part(1.75, 1.8, -0.42, 2.55, 3.5, 0.42, cr(ICE, 0.62), mirror=True)
        b.part(1.95, 3.5, -0.25, 2.35, 4.6, 0.25, cr(ICE, 0.82), mirror=True)
        b.part(-0.75, -0.9, -0.65, 0.75, 2.4, 0.65, cr(K.blend(ICE, DEEP, 0.3), 0.5))
        b.part(-0.5, 2.4, -0.45, 0.5, 4.1, 0.45, cr(ICE, 0.64))
        b.part(-0.25, 4.1, -0.25, 0.25, 5, 0.25, cr(ICE, 0.86))
        for x0, y0, w, ln, tn, m in ((2.8, -2.2, 0.8, 3.0, -22.5, K.blend(DEEP, VIOLET, 0.5)), (3.0, -2.8, 0.7, 2.2, -45, ICE), (0.85, -1.0, 0.55, 2.4, -22.5, K.blend(DEEP, VIOLET, 0.5))):
            b.part(x0, y0, -w / 2, x0 + w, y0 + ln, w / 2, cr(m, 0.56), turn=tn, mirror=True)
        b.part(0.5, -7.6, -0.75, 1.05, -5.4, -0.2, cr(ICE, 0.6), turn=-22.5)
        b.part(-1.05, -9.2, 0.2, -0.5, -6.8, 0.75, cr(K.blend(DEEP, VIOLET, 0.5), 0.56), turn=22.5)
        b.part(1.95, -0.6, -0.66, 2.35, 1.6, 0.66, mat(None, glow=hot), glow=True, mirror=True)
        b.part(-0.25, -0.2, -0.72, 0.25, 2.2, 0.72, mat(None, glow=hot), glow=True)
    else:
        gold = lambda v: mat(OLDGOLD, v, 0.4, 0.10)  # noqa: E731
        cor = lambda m, v: mat(m, v, 0.35, 0.18)  # noqa: E731
        b.part(-2.6, -2.2, -0.7, 2.6, -1.0, 0.7, gold(0.56))
        b.part(2.3, -1.7, -0.55, 3.2, 0.2, 0.55, gold(0.6), turn=-22.5, mirror=True)
        b.part(2.55, -0.2, -0.45, 3.35, 2.8, 0.45, edge, mirror=True)
        b.part(2.7, 2.8, -0.35, 3.2, 4.2, 0.35, gold(0.76), mirror=True)
        b.part(3.05, 2.2, -0.3, 3.75, 2.9, 0.3, gold(0.66), turn=45, mirror=True)
        b.part(-0.6, -1.0, -0.55, 0.6, 3.4, 0.55, edge)
        b.part(-0.35, 3.4, -0.35, 0.35, 5, 0.35, gold(0.78))
        b.part(0.45, 2.7, -0.3, 1.15, 3.4, 0.3, gold(0.66), turn=45, mirror=True)
        # coral and a shell grown on the fork, pearls
        b.part(1.0, -1.1, -0.35, 1.65, 1.5, 0.35, cor(CORAL, 0.55), turn=-22.5, mirror=True)
        b.part(1.35, 0.9, -0.3, 1.9, 2.1, 0.3, cor(CORAL, 0.75), turn=22.5, mirror=True)
        b.part(-1.15, -7.8, 0.35, -0.6, -5.6, 0.9, cor(K.blend(VIOL, CORAL, 0.4), 0.55), turn=22.5)
        b.part(0.6, -9.2, -0.9, 1.15, -7.2, -0.35, cor(CORAL, 0.55), turn=-22.5)
        pl = mat(PEARL, 0.66, 0.5, 0.04, 0.3)
        b.part(-0.9, -3.4, 0.7, 0.9, -1.6, 1.75, pl)
        b.part(2.75, -2.4, -0.75, 3.95, -1.2, 0.75, pl, turn=45, mirror=True)
        b.part(2.75, 0.2, -0.52, 3.15, 2.5, 0.52, mat(None, glow=hot), glow=True, mirror=True)
        b.part(-0.2, -0.2, -0.62, 0.2, 3.0, 0.62, mat(None, glow=hot), glow=True)
    return b.skin


def skins(slots):
    """Every skin of the seasons in the shape of gen_itemskins.build()."""
    import gen_itemskins as G
    out = []
    for slot in slots:
        if slot['id'] == 'rod': # (the seasons' things are older than the fishing rod's place)
            continue
        for theme, th in THEMES.items():
            sid = f"{slot['id']}_{theme}"
            made = None
            if slot.get('model'):
                with fine():
                    made = {'shield': shield, 'trident': trident}[slot['model']](theme)
                textures = {sid: [Image.fromarray(a.a) for a in made.sheets['main']]}
                if made.glows():
                    textures[sid + '_glow'] = [Image.fromarray(a.a) for a in made.sheets['glow']]
            else:
                textures = {sid + end: frames for end, frames in flat(theme, slot['id']).items()}
            out.append({'id': sid, 'slot': slot['id'], 'theme': theme, 'parent': slot.get('parent'), 'kind': slot.get('model'), 'made': made, 'season': th['season'], 'name': th['name'], 'nameEn': th['nameEn'],
                        'full': G.full_name(th['full'], slot['name']), 'fullEn': G.full_name(th['fullEn'], slot['nameEn']), 'frametime': th['frametime'], 'textures': textures})
    return out


def main():
    import gen_itemskins as G
    import json
    data = json.load(open(G.DATA, encoding='utf-8'))
    only = sys.argv[2:]
    slots = [s for s in data['slots'] if not only or s['id'] in only]
    all_ = skins(slots)
    cells = []
    for s in all_:
        if s['made']:
            with fine():
                cells.append(solid.pictures(s['kind'], s['made'], 256)[0])
        else:
            cells += [f[0].resize((256, 256), Image.NEAREST) for f in s['textures'].values()]
    cols = 6
    im = Image.new('RGB', (cols * 266, -(-len(cells) // cols) * 266), (58, 62, 74))
    for i, c in enumerate(cells):
        im.paste(c, (i % cols * 266 + 5, i // cols * 266 + 5), c)
    im.save(sys.argv[1])


if __name__ == '__main__':
    main()
