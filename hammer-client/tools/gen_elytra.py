#!/usr/bin/env python3
"""The looks of the elytra („Elytra” – a place of its own beside the cape, Hammer Client 3.0.6): what the game draws on the elytra a
player wears. Only the picture is another one – the wings fold, open and fly as the game moves them, and the item stays the elytra it is.

    python3 tools/gen_elytra.py [id,id …]       paints them (all, or these) and writes the lists of the mod and the launcher
    python3 tools/gen_elytra.py --pictures      only the launcher's pictures, from what the mod has
    python3 tools/gen_elytra.py --sheet out.png [id …]     only to look at them: outside, inside, folded and open

The game's elytra is a box of 10 × 20 × 2 on each side, the right one the mirror of the left, both with one and the same texture:
its unfolded picture lies at (22, 0) of 64 × 32. Here everything is painted eight texels to a pixel; what is kept is only that piece –
CUT, 24 × 22 pixels = 192 × 176 – and a moving one as a strip of them, one under the other. The mod puts each onto a picture of
512 × 256 (FabricPlatform.elytra).

A painter gets one side of the left wing as it lies when it is spread, seen from outside:  x 0 the edge that cuts the air … 10 the
trailing one, y 0 the shoulder … 20 the tip. `inside`: the side towards the player (seen from below in flight) – painted the same way round
and mirrored here, so what is a hole outside is one inside too. What both sides leave empty is cut out by the game.
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import season_kit as K  # noqa: E402
from season_kit import bez, feather, ramp, spline  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MOD = os.path.join(ROOT, 'common/src/main/resources/assets/hammerclient')
LAUNCHER = os.path.join(ROOT, '..', 'hammer-launcher', 'src', 'renderer', 'assets', 'elytra')
D = 8                      # texels a pixel
CUT = (22, 0, 24, 22)      # the piece of the texture that is kept: x, y, width, height in pixels
TAU = math.tau

STEEL = ramp('#0b0d12', '#171b23', '#272d38', '#3d4553', '#5d687b', '#8c98ae', '#c6d0e2', '#ffffff')
GOLD = ramp('#3a1a06', '#6a340a', '#a05a12', '#d08a22', '#f2b73e', '#ffd973', '#fff6c8')
LAVA = ramp('#5a1004', '#a62406', '#e24a0a', '#ff7d14', '#ffb02e', '#ffdd6a', '#fffad0')


def wave(x, t):
    return 0.5 + 0.5 * np.sin(TAU * (x - t))


def lumps(x, y, seed=0, octaves=2):
    """Soft noise 0…1 at any place, one lump a unit."""
    out, amp, total = np.zeros_like(x, float), 1.0, 0.0
    for o in range(octaves):
        r = np.random.RandomState(seed * 131 + o * 17 + 5).uniform(0, 1, (64, 64))
        fx, fy = x * 2 ** o + 100, y * 2 ** o + 100
        ix, iy = np.floor(fx).astype(int), np.floor(fy).astype(int)
        tx, ty = K.smooth(fx - ix), K.smooth(fy - iy)
        g = lambda j, i: r[(iy + j) % 64, (ix + i) % 64]  # noqa: E731, B023
        out += amp * ((g(0, 0) * (1 - tx) + g(0, 1) * tx) * (1 - ty) + (g(1, 0) * (1 - tx) + g(1, 1) * tx) * ty)
        total += amp
        amp *= 0.5
    return np.clip((out / total - 0.5) * 1.5 + 0.5, 0, 1)


def drift(x, y, t, dx, dy, seed=0, octaves=2):
    """The same noise carried away by (dx, dy) while t runs once round – its end meets its beginning."""
    a, b = lumps(x - dx * t, y - dy * t, seed, octaves), lumps(x - dx * (t - 1), y - dy * (t - 1), seed, octaves)
    return np.clip(0.5 + ((a - 0.5) * (1 - t) + (b - 0.5) * t) / math.hypot(t, 1 - t), 0, 1)


def rod(p, pts, w0, w1, mat, v=0.6, bevel=None, tex=0.0, line=0.6, drop=0.55, amp=0.5):
    """Something round along a line: a bone, a lath, a pipe."""
    m = p.line(pts, w0, w1)
    p.relief(m, mat, v, bevel or w0 * 0.5, amp=amp, tex=tex, line=line, drop=drop)
    return m


def ball(p, x, y, r, mat, v=0.6, line=0.55, drop=0.5):
    m = p.ell(x, y, r)
    p.relief(m, mat, v, r * 0.8, amp=0.55, line=line, drop=drop)
    return m


def spark(p, x, y, r, mat, t, ph=0.0, only=None):
    """A star that opens and is gone."""
    k = max(0.0, math.cos(TAU * (t - ph))) ** 2
    if k < 0.08:
        return
    dx, dy = np.abs(p.x - x), np.abs(p.y - y)
    s = r * (0.3 + 0.7 * k)
    q = ((dx < 0.07) & (dy < s)) | ((dy < 0.07) & (dx < s)) | (dx + dy < s * 0.42)
    q &= p.a > 0.5
    if only is not None:
        q &= only
    p.light(q, mat, np.clip(1.05 - (dx + dy) / max(s, 0.01) * 0.5, 0.3, 0.99), halo=0.5 * k)


# ───────────────────────────── a bird's wing: how its feathers lie ─────────────────────────────
WRIST = (1.0, 8.4)


def plumage(p, inside, kinds, arm=True, t=0.0, tips=None, wide=2.35):
    """Flight feathers in two groups – seven long ones fan out from the wrist to the tip, seven from the arm to the trailing edge – and
    two rows of short ones over them (outside), or one (inside). kinds(row, i, n) → the arguments of season_kit.feather."""
    def row(name, feathers):
        n = len(feathers)
        for i, (a, b, w) in enumerate(feathers):
            feather(p, a, b, w, **kinds(name, i, n))
    f = lambda i, n: i / max(1, n - 1)  # noqa: E731
    n = 8
    first = tips or [(1.4 + 7.9 * f(i, n) ** 1.05, 19.75 - 0.4 * f(i, n) - 4.0 * f(i, n) ** 2.3) for i in range(n)]
    row('primary', [((1.0 + 0.7 * f(i, n), 9.0 - 1.2 * f(i, n)), first[i], wide - 0.15 * f(i, n)) for i in range(n)])
    n = 8
    row('second', [((1.5, 7.9 - 6.4 * f(i, n)), (9.85 - 0.5 * (i == n - 1), 14.4 - 9.6 * f(i, n)), wide + 0.05) for i in range(n)])
    if not inside:
        n = 9
        row('cover', [((1.1, 11.0 - 9.9 * f(i, n)), (2.9 + 3.1 * math.sin(math.pi * (0.22 + 0.62 * f(i, n))), 16.0 - 11.6 * f(i, n)), 1.75) for i in range(n)])
    n = 11
    row('small', [((0.8, 11.6 - 10.9 * f(i, n)), (2.0 + 1.6 * math.sin(math.pi * (0.2 + 0.6 * f(i, n))), 14.2 - 11.4 * f(i, n)), 1.3) for i in range(n)])


# ───────────────────────────── Anielska: white and gold, light runs along the shafts ─────────────────────────────
WHITE = ramp('#6f7ca6', '#93a1c6', '#b9c5e0', '#dbe4f4', '#f3f7ff', '#ffffff')
CREAM = ramp('#8a7458', '#b59a72', '#dcc698', '#f6e6c0', '#fff8e2', '#ffffff')


def angel(p, inside, t):
    def kinds(row, i, n):
        glow = {'lit': GOLD[2:], 't': t, 'phase': i / n + (0.4 if row == 'second' else 0)}
        if inside:
            return {'mat': K.blend(WHITE, CREAM, 0.35), 'bend': 0.05, 'v0': 0.52, 'v1': 0.80, 'line': 0.55, 'shaft': GOLD[4], 'barbs': 0.07}
        return {'primary': {'mat': WHITE, 'bend': 0.06, 'v0': 0.66, 'v1': 0.86, 'line': 0.6, 'barbs': 0.08, 'tipglow': 0.30, **glow}, 'second': {'mat': WHITE, 'bend': 0.05, 'v0': 0.60, 'v1': 0.84, 'line': 0.6, 'barbs': 0.08, 'tipglow': 0.25, **glow},
                'cover': {'mat': K.blend(WHITE, CREAM, 0.25), 'bend': 0.05, 'v0': 0.70, 'v1': 0.92, 'line': 0.6, 'shaft': GOLD[4], 'barbs': 0.07}, 'small': {'mat': CREAM, 'bend': 0.05, 'v0': 0.66, 'v1': 0.95, 'line': 0.6, 'barbs': 0.06}}[row]
    plumage(p, inside, kinds, t=t)
    # the arm: worked gold with little stones
    arm = spline([(1.5, 0.35), (0.95, 3.2), (0.72, 6.0), (0.95, 9.0), (1.35, 12.0)], n=10)
    s = (p.y * 1.1) % 1
    rod(p, arm, 1.25, 0.55, GOLD if not inside else CREAM, 0.60, tex=np.where(np.abs(s - 0.5) < 0.16, -0.16, 0.04))
    if not inside:
        for i, (x, y, r) in enumerate(((1.22, 1.9, 0.52), (0.82, 4.8, 0.50), (0.86, 7.7, 0.62))):
            ball(p, x, y, r + 0.22, GOLD, 0.66)
            K.gem_pic(p, p.ell(x, y, r), ramp('#123a8a', '#2a6ae0', '#6ab4ff', '#c8ecff', '#ffffff'), 0.5 + 0.08 * math.sin(TAU * (t + i / 3)), lit=True, halo=0.4)
        for x, y, r, ph in ((3.0, 17.4, 0.9, 0.1), (6.8, 13.0, 1.0, 0.45), (8.8, 8.4, 0.8, 0.8), (4.6, 6.2, 0.7, 0.62)):
            spark(p, x, y, r, ramp('#ffe9a0', '#fff8dc', '#ffffff'), t, ph)


# ───────────────────────────── Smocza: skin between long fingers of bone, veins of ember ─────────────────────────────
SKIN = ramp('#14030a', '#2a0712', '#470c1a', '#6c1420', '#962326', '#c23f2c', '#e6703a')
BONES = ramp('#1a0d12', '#33191f', '#55302f', '#7f5246', '#ae8063', '#dcb58c', '#fbe6c0')
SCALE = ramp('#0c0408', '#1e0a12', '#3a1220', '#5c1c2a', '#862c34', '#b84c40', '#ec8a56')


def dragon(p, inside, t):
    wrist, root = (0.95, 7.2), (1.6, 0.4)
    tips = [(1.7, 19.7), (5.2, 19.4), (8.3, 17.2), (9.95, 12.6), (9.9, 7.2)]
    ends = tips + [(6.4, 2.0)]
    whole = np.zeros((p.H, p.W), bool)
    for i, (a, b) in enumerate(zip(ends, ends[1:])):
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        hem = bez(a, (mx + (wrist[0] - mx) * 0.34, my + (wrist[1] - my) * 0.34), b, n=18)
        m = p.poly([wrist] + hem + ([root] if i == len(tips) - 1 else []))
        da, db = math.atan2(a[1] - wrist[1], a[0] - wrist[0]), math.atan2(b[1] - wrist[1], b[0] - wrist[0])
        way = (db - da + math.pi) % TAU - math.pi
        f = np.clip(((np.arctan2(p.y - wrist[1], p.x - wrist[0]) - da + math.pi) % TAU - math.pi) / way, 0, 1)
        far = np.hypot(p.x - wrist[0], p.y - wrist[1])
        folds = 0.11 * np.sin(f * TAU * 2.5 + far * 0.35 + i) * np.clip(far / 5, 0, 1)
        if i == len(tips) - 1:      # the panel by the body hangs from the arm: its folds run across it
            g = np.clip((p.y - 0.8) / 6.6, 0, 1)
            folds = 0.17 * np.sin(p.x * 1.5 + g * 2.2 + 0.6) * np.clip((p.x - 1.4) / 2, 0, 1) - 0.10 * np.clip((p.x - 5) / 4, 0, 1)
        v = (0.60 if inside else 0.46) + 0.17 * np.cos(f * TAU) + folds + 0.14 * (lumps(p.x / 1.1, p.y / 1.6, 3 + i, 3) - 0.5) - 0.014 * far * (0.4 if inside else 1)
        p.fill(m, SKIN, v, 0.35)
        whole |= m
        # veins: each panel has one that branches like a tree
        mid = da + way * 0.5
        long = min(math.hypot(a[0] - wrist[0], a[1] - wrist[1]), math.hypot(b[0] - wrist[0], b[1] - wrist[1])) * 0.72
        stem = [(wrist[0] + math.cos(mid + 0.10 * math.sin(k * 5 + i)) * long * k, wrist[1] + math.sin(mid + 0.10 * math.sin(k * 5 + i)) * long * k) for k in np.linspace(0.16, 1, 9)]
        veins = p.line(stem, 0.20, 0.10)
        for k in (2, 3, 4, 5, 6):
            for s in (-1, 1):
                x, y = stem[k]
                an = mid + s * (0.52 + 0.05 * k)
                ln = 0.30 * long * (1 - k / 11)
                veins |= p.line([(x, y), (x + math.cos(an) * ln * 0.6, y + math.sin(an) * ln * 0.6), (x + math.cos(an - s * 0.3) * ln, y + math.sin(an - s * 0.3) * ln)], 0.12, 0.08)
        run = wave(far / 7 + 0.1 * i, t)
        p.light(veins & m, LAVA, 0.16 + (0.52 if inside else 0.44) * run, halo=0.12, halo_col='#ff5a1a')
    # the torn, darker hem
    e = whole & (p.inside(whole) < 0.42)
    p.shade(e & (p.x > 1.2), 0.62)
    p._over(p.edge(whole), SKIN[0], 0.8)
    # fingers: bones with joints, thinner to the claw at their ends
    for i, b in enumerate(tips):
        a = wrist
        ln = math.hypot(b[0] - a[0], b[1] - a[1])
        nx, ny = -(b[1] - a[1]) / ln, (b[0] - a[0]) / ln
        bow = 0.35 if i < 4 else 0.2
        line_ = bez(a, ((a[0] + b[0]) / 2 + nx * bow, (a[1] + b[1]) / 2 + ny * bow), b, n=20)
        s = (np.hypot(p.x - a[0], p.y - a[1]) * 0.9) % 1
        rod(p, line_, 0.86 - 0.06 * i, 0.30, BONES, 0.50 if inside else 0.58, tex=np.where(s < 0.14, -0.12, 0.02))
        for k in (0.40, 0.70):
            x, y = line_[int(k * 20)]
            ball(p, x, y, 0.50 - 0.2 * k, BONES, 0.66)
        x, y = line_[17]
        rod(p, [(x, y), b], 0.36, 0.10, BONES, 0.88, drop=0.3)
    # the arm in scales, a claw on the wrist
    arm = spline([root, (1.15, 2.4), (0.85, 4.8), wrist], n=10)
    m = p.line(arm, 1.7, 1.25)
    row = np.floor(p.y / 0.62)
    u = np.abs(((p.x + 0.36 * (row % 2)) / 0.72) % 1 - 0.5) * 2
    d = (p.y / 0.62) % 1
    p.relief(m, SCALE, 0.50 if inside else 0.56, 0.7, amp=0.5, tex=np.where(d > 1 - 0.55 * (1 - u ** 1.6), -0.22, 0.16 * (1 - d)), line=0.65, drop=0.6)
    ball(p, *wrist, 0.98, SCALE, 0.62)
    if not inside:
        for x, y, tx, ty, w in ((0.9, 7.0, 0.35, 9.6, 0.8), (1.2, 3.0, 0.5, 0.9, 0.55), (0.95, 5.0, 0.35, 3.0, 0.5)):
            p.relief(p.poly([(x - w / 2, y), (tx, ty), (x + w / 2, y + 0.2)]), BONES, 0.80, 0.3, amp=0.5, line=0.6, drop=0.45)
    K.embers(p, whole & (p.inside(whole) > 0.8), 16, 5, LAVA, t, 0.5)


# ───────────────────────────── Husarska: a lath under red velvet, bound in brass, eagle's feathers set into it ─────────────────────────────
EAGLE = ramp('#160f0b', '#2a1d14', '#45301f', '#664a30', '#8d6b48', '#b8956a', '#e0c59c')
PALE = ramp('#5a5148', '#8a7f70', '#b8ad9a', '#ddd4c2', '#f5efe2', '#ffffff')
VELVET = ramp('#22040a', '#42070f', '#6c0c16', '#9a1620', '#c62a2e', '#ea5a4c')
WOOD = ramp('#1c0f08', '#38200f', '#5c3818', '#875628', '#b47c40', '#dcae6c')


def hussar(p, inside, t):
    lath = spline([(3.0, 0.5), (1.5, 1.4), (0.85, 4.0), (0.8, 8.0), (0.9, 12.0), (1.1, 16.0), (1.5, 19.2)], n=10)
    n = 15
    for i in range(n - 1, -1, -1):
        f = i / (n - 1)
        x, y = lath[int((0.10 + 0.86 * f) * (len(lath) - 1))]
        long = 8.6 * (1 - 0.42 * max(0, f - 0.62) / 0.38) * (0.86 + 0.14 * math.sin(math.pi * min(1, f * 1.6)))
        way = math.radians(14 + 26 * f)
        tip = (min(9.85, x + math.cos(way) * long), min(19.8, y + math.sin(way) * long))
        mat = PALE if i % 3 == 1 else EAGLE
        pts, spine = K.feather_shape((x, y), tip, 2.2, 0.07, 0.25)
        m = p.poly(pts)
        p.shade((p.shift(m, 2, 3) | p.shift(m, 1, 1)) & ~m & (p.a > 0), 0.48)
        s, d, ln = K.along(p, m, spine)
        bars = np.abs(((s * ln + 0.45 * np.abs(d)) / 2.5) % 1 - 0.5) < (0.13 if mat is EAGLE else 0.10)
        v = (0.44 if inside else 0.52) + 0.24 * s + np.where(d > 0, -0.08, 0.05) - 0.05 * np.where(((s * ln * 2.1 + np.abs(d) * 1.8) % 1) < 0.4, 1, -0.5)
        p.fill(m, mat, v, 0.4)
        light = m & bars & (s > 0.30) & (s < 0.86)
        p.fill(light, PALE if mat is EAGLE else EAGLE, (0.50 if inside else 0.62) + 0.18 * s + np.where(d > 0, -0.08, 0.05), 0.4)
        if mat is EAGLE:
            p.fill(m & (s > 0.90), PALE, 0.8, 0.3)
        p._over(p.edge(m), mat[0] * 0.8, 0.8)
        p.put(m & (np.abs(d) < 0.09) & (s < 0.92), PALE[4] if mat is EAGLE else EAGLE[3], 0.85)
    # the lath
    if inside:
        rod(p, lath, 1.35, 0.95, WOOD, 0.56, tex=(lumps(p.x / 0.4, p.y / 3.0, 5) - 0.5) * 0.3)
        for i in range(12):
            x, y = lath[int((0.08 + 0.88 * i / 11) * (len(lath) - 1))]
            p.relief(p.line([(x - 0.75, y - 0.15), (x + 0.75, y + 0.15)], 0.26), PALE, 0.5, 0.15, line=0.5)
        return
    rod(p, lath, 1.55, 1.05, VELVET, 0.56, tex=(lumps(p.x / 0.35, p.y / 0.35, 5) - 0.5) * 0.12)
    edge_ = p.line(lath, 1.55, 1.05) & ~p.line(lath, 1.12, 0.66)
    p.relief(edge_, GOLD, 0.60, 0.2, amp=0.5, line=0.5, drop=0)
    for i in range(16):
        x, y = lath[int((0.05 + 0.92 * i / 15) * (len(lath) - 1))]
        ball(p, x, y, 0.24, GOLD, 0.82, 0.6, 0.6)
    for f, w in ((0.03, 1.35), (0.34, 1.15), (0.66, 1.0), (0.985, 0.85)):       # fittings of brass
        k = int(f * (len(lath) - 1))
        x, y = lath[k]
        a, b = lath[max(0, k - 2)], lath[min(len(lath) - 1, k + 2)]
        ln = math.hypot(b[0] - a[0], b[1] - a[1])
        ux, uy = (b[0] - a[0]) / ln, (b[1] - a[1]) / ln
        q = p.poly([(x - ux * 0.55 - uy * w, y - uy * 0.55 + ux * w), (x + ux * 0.55 - uy * w, y + uy * 0.55 + ux * w), (x + ux * 0.8, y + uy * 0.8), (x + ux * 0.55 + uy * w, y + uy * 0.55 - ux * w), (x - ux * 0.55 + uy * w, y - uy * 0.55 - ux * w), (x - ux * 0.8, y - uy * 0.8)])
        p.relief(q, GOLD, 0.64, 0.35, amp=0.55, line=0.65, drop=0.6)
        ball(p, x, y, 0.36, GOLD, 0.80, 0.55)
    p.fill(edge_ & (np.abs(((p.y + p.x * 0.3) / 20 - t * 1.4 + 0.2)) < 0.03), GOLD, 0.99, 0)      # a gleam runs down the brass


# ───────────────────────────── Motyla: a great blue one – cells between black veins, its blue turns with the light ─────────────────────────────
MORPHO = ramp('#04103a', '#082a7a', '#0c52c4', '#1a86f0', '#4cbcff', '#9ae6ff', '#e6fbff')
SOOT = ramp('#040308', '#0c0a14', '#181524', '#2a2538', '#443e58', '#6e668a')
UNDER = ramp('#1a0f0a', '#38241a', '#5e4230', '#8a684c', '#b8966e', '#e2c79c', '#fbeed0')


def butterfly(p, inside, t):
    fore = spline([(2.0, 0.6), (0.6, 3.6), (0.35, 8.6), (0.7, 14.0), (1.7, 18.6), (3.2, 19.8), (5.2, 19.2), (6.6, 17.0), (6.9, 14.2), (6.0, 11.0), (6.2, 8.6)], n=8)
    hind = spline([(3.4, 1.4), (6.4, 1.6), (9.0, 3.6), (9.95, 6.8), (9.8, 10.0), (9.2, 12.4), (9.9, 14.8), (9.0, 15.6), (7.9, 13.6), (6.4, 12.2), (4.6, 9.4), (2.6, 5.0)], n=8)
    centre = (2.0, 2.4)
    for shape, seed, ways in ((hind, 3, np.linspace(0.18, 1.12, 7)), (fore, 5, np.linspace(1.10, 1.72, 7))):
        m = p.poly(shape)
        p.shade((p.shift(m, 2, 3) | p.shift(m, 1, 1)) & ~m & (p.a > 0), 0.4)
        deep = p.inside(m)
        far, an = np.hypot(p.x - centre[0], p.y - centre[1]), np.arctan2(p.y - centre[1], p.x - centre[0])
        grain = np.where((np.floor(p.x * D).astype(int) + np.floor(p.y * D * 1).astype(int) * 2) % 5 < 2, 0.03, -0.02)
        if inside:
            v = 0.52 + 0.20 * np.sin(far * 1.35 + 0.5 * np.sin(an * 7)) + grain
            p.fill(m, UNDER, v, 0.35)
        else:
            sheen = 0.5 + 0.5 * np.cos(TAU * (far / 15 + an * 0.55 - t))
            v = 0.40 + 0.34 * sheen + 0.10 * np.clip(far / 12, 0, 1) + grain * 1.5
            p.fill(m, MORPHO, v, 0.4)
        rim = m & (deep < 1.05 + 0.22 * np.sin(an * 24))
        p.fill(rim, SOOT if not inside else UNDER, 0.34 + 0.2 * lumps(p.x / 0.5, p.y / 0.5, seed) if not inside else 0.16, 0.3)
        # veins out of the wing's root
        for a in ways:
            ln = 22
            pts = [(centre[0] + math.cos(a + 0.05 * math.sin(k * 6)) * ln * k, centre[1] + math.sin(a + 0.05 * math.sin(k * 6)) * ln * k) for k in np.linspace(0.05, 1, 16)]
            q = p.line(pts, 0.30, 0.20) & m
            p._over(q, (SOOT if not inside else UNDER)[1], 0.95)
            p._over(p.shift(q, -1, -1) & m & ~q, (MORPHO if not inside else UNDER)[5], 0.35)
        # white spots in the black rim, two rows
        hem = shape
        for k in range(0, len(hem), 3):
            x, y = hem[k]
            cx, cy = x + (4.2 - x) * 0.085, y + (8.5 - y) * 0.055
            q = p.ell(cx, cy, 0.23 + 0.09 * (k % 2)) & rim
            p.light(q, ramp('#9ab8e0', '#e8f4ff', '#ffffff') if not inside else UNDER[3:], 0.8)
        p._over(p.edge(m), SOOT[0], 0.9)
    # eyes on the hind wing
    for x, y, r in ((7.6, 9.4, 1.15), (7.2, 5.4, 0.8)) + (((3.2, 15.4, 0.95),) if inside else ()):
        p.put(p.ell(x, y, r * 1.18), SOOT[0])
        p.fill(p.ell(x, y, r), ramp('#c86a10', '#f4a828', '#ffe07a'), 0.6 - 0.4 * (p.y - y) / r, 0.3)
        p.put(p.ell(x, y, r * 0.66), SOOT[0])
        p.light(p.ell(x - r * 0.08, y - r * 0.08, r * 0.42), MORPHO, 0.60 + 0.25 * math.sin(TAU * t))
        p.light(p.ell(x - r * 0.24, y - r * 0.26, r * 0.15), MORPHO, 0.99)
    # the edge that cuts the air is strong and dark
    rod(p, spline([(2.2, 0.5), (0.85, 3.6), (0.62, 8.6), (0.95, 14.0), (1.9, 18.4)], n=8), 0.9, 0.4, SOOT, 0.55)
    if not inside:
        for x, y, ph in ((2.6, 8.0, 0.0), (4.4, 13.0, 0.35), (6.0, 4.4, 0.6), (3.0, 16.8, 0.8)):
            spark(p, x, y, 0.8, ramp('#9ae6ff', '#e6fbff', '#ffffff'), t, ph)


# ───────────────────────────── Galaktyczna: a window into the night, a spiral that turns, silver along its edges ─────────────────────────────
SPACE = ramp('#03021a', '#0a0630', '#170d56', '#2a1886', '#4a2cb8', '#7a52e0', '#b68cff', '#eedcff')
ROSE = ramp('#340a4c', '#701a82', '#b835b2', '#fb66ce', '#ffb0ea', '#fff0fb')
SILVER = ramp('#17182f', '#31345a', '#575c88', '#8890b8', '#bcc4e4', '#eaeeff', '#ffffff')
STARLIGHT = ramp('#4a7ae0', '#86b8ff', '#c8e4ff', '#ffffff')


def galaxy(p, inside, t):
    shape = spline([(3.6, 0.4), (1.2, 1.4), (0.45, 5.0), (0.4, 10.0), (0.9, 15.0), (2.4, 19.7)], n=8) + spline([(2.4, 19.7), (4.6, 17.9), (5.6, 18.9), (7.2, 15.6), (8.4, 16.4), (8.9, 12.6), (9.9, 12.8), (9.4, 8.6), (9.9, 7.4), (8.4, 3.4), (6.2, 1.2), (3.6, 0.4)], n=6)[1:]
    m = p.poly(shape)
    cx, cy = 5.0, 9.4
    x, y = (p.x - cx), (p.y - cy)
    c, s = math.cos(0.9), math.sin(0.9)
    u, v = x * c + y * s, (-x * s + y * c) / 0.56
    r, an = np.hypot(u, v), np.arctan2(v, u)
    arms = 0.5 + 0.5 * np.cos(2 * an + 2.1 * np.log(r + 0.35) * 2.0 - TAU * t * (1 if not inside else -1))
    n = lumps(p.x / 1.2, p.y / 1.2, 7, 4)
    core = np.exp(-(r / 1.5) ** 2)
    glow = np.exp(-(r / 6.6) ** 2)
    val = 0.06 + 0.22 * n + glow * (0.10 + 0.74 * arms ** 1.6 * (0.55 + 0.7 * n)) + 0.55 * core + 0.12 * lumps(p.x / 3, p.y / 3, 9)
    p.light(m, SPACE, np.clip(val * (0.86 if inside else 1), 0.0, 0.98), dither=0.4)
    rose = glow * arms ** 1.3 * (0.35 + 0.8 * n)
    p.light(m & (rose > 0.36), ROSE, np.clip((rose - 0.30) * 1.9 + 0.3 * core, 0.1, 0.98), dither=0.4)
    p.light(m & (r < 0.95 + 0.12 * math.sin(TAU * t)), ramp('#ffb0ea', '#fff0fb', '#ffffff'), 1.05 - r * 0.75)
    # stars, each breathing at its own time
    rnd = np.random.RandomState(11 + inside)
    ys, xs = np.nonzero(p.shrink(m, 5))
    for i in range(120):
        j, when, big = rnd.randint(len(ys)), rnd.uniform(), rnd.uniform()
        k = 0.5 + 0.5 * math.cos(TAU * (t - when))
        q = np.zeros_like(m)
        q[ys[j], xs[j]] = True
        if big > 0.72:
            q[ys[j], min(p.W - 1, xs[j] + 1)] = q[min(p.H - 1, ys[j] + 1), xs[j]] = q[min(p.H - 1, ys[j] + 1), min(p.W - 1, xs[j] + 1)] = True
        p.light(q & m, STARLIGHT, 0.30 + 0.68 * k, halo=0.35 * k if big > 0.72 else 0)
    if not inside:
        for x, y, r_, ph in ((2.6, 4.2, 1.1, 0.1), (7.6, 5.0, 0.9, 0.5), (2.4, 14.6, 1.2, 0.75), (7.2, 12.8, 1.0, 0.3)):
            spark(p, x, y, r_, STARLIGHT, t, ph)
    # silver round it, a constellation of rivets along the arm
    e = p.inside(m)
    p.relief(m & (e < 0.34), SILVER, 0.60, 0.16, amp=0.55, line=0.5, drop=0)
    arm = spline([(3.4, 0.7), (1.5, 1.7), (0.9, 5.0), (0.85, 10.0), (1.3, 15.0), (2.5, 19.0)], n=8)
    rod(p, arm, 0.95, 0.4, SILVER, 0.60 if not inside else 0.5)
    for f in (0.1, 0.3, 0.5, 0.7):
        x, y = arm[int(f * (len(arm) - 1))]
        q = p.poly(K.star_pts(x, y, 0.95 - 0.3 * f, 0.36, 4))
        p.relief(q, SILVER, 0.80, 0.3, amp=0.5, line=0.55)
        p.light(p.ell(x, y, 0.2), ROSE, 0.7 + 0.25 * math.sin(TAU * (t + f)), halo=0.5)


# ───────────────────────────── Płonąca: a phoenix's feathers – embers at the root, white fire at the tips ─────────────────────────────
FLAME = ramp('#3e0703', '#7c1205', '#bf2a07', '#ee520b', '#ff841a', '#ffb636', '#ffe27a', '#fffbe4')
CHAR = ramp('#0a0706', '#18100e', '#2c1712', '#4a2418', '#74361c', '#a65426', '#dc8a3c')


def fire(p, inside, t):
    def kinds(row, i, n_):
        lit = {'lit': FLAME[3:], 't': t, 'phase': i / n_ + (0.5 if row == 'second' else 0)}
        base = {'mat': CHAR if inside else FLAME, 'bend': 0.07, 'line': 0.55, 'barbs': 0.10}
        if inside:
            return {**base, 'v0': 0.25, 'v1': 0.95, 'tipglow': 0.45, **lit}
        return {**base, **{'primary': {'v0': 0.22, 'v1': 0.80, 'tipglow': 0.45, **lit}, 'second': {'v0': 0.20, 'v1': 0.76, 'tipglow': 0.42, **lit}, 'cover': {'v0': 0.16, 'v1': 0.62, 'tipglow': 0.3, **lit}, 'small': {'mat': CHAR, 'v0': 0.22, 'v1': 0.78, 'shaft': LAVA[3]}}[row]}
    k = 8
    tips = [(1.7 + 7.0 * (i / 7) ** 1.05, 18.6 - 0.3 * i / 7 - 4.2 * (i / 7) ** 2.2) for i in range(k)]
    plumage(p, inside, kinds, t=t, tips=tips, wide=2.1)
    # round the feathers the fire itself, licking past them the way the air runs
    wing = p.a > 0.5
    away = ndi.distance_transform_edt(~wing) / D
    n = drift((p.x * 0.8 - p.y * 0.6) / 0.62, (p.x * 0.6 + p.y * 0.8) / 1.5, t, 0.0, 3.0, 5, 3)
    reach = 1.75 * np.clip((p.y - 1.0) / 5, 0.15, 1)
    body = 1 - away / reach + 0.95 * (n - 0.5)
    m = ~wing & (body > 0.42) & (p.x > 0.3)
    p.light(m, FLAME, np.clip((body - 0.42) * 1.5 + 0.12, 0.02, 0.98), dither=0.3)
    arm = spline([(1.7, 0.4), (1.05, 3.0), (0.85, 6.0), (1.0, 9.0), (1.4, 12.0)], n=10)
    a = rod(p, arm, 1.35, 0.6, CHAR, 0.50, tex=(lumps(p.x / 0.5, p.y / 0.7, 4) - 0.5) * 0.4)
    ids, e, own = p.cells(110, 6)
    p.light(p.shrink(a, 1) & (e < 0.10), LAVA, 0.36 + 0.5 * wave(p.y / 7, t), halo=0.6)
    K.embers(p, p.a > 0.9, 34, 8, FLAME[4:], t, 0.6)


# ───────────────────────────── Lodowa: crystals grown out of a frosted arm, light runs through them ─────────────────────────────
ICE = ramp('#0e2857', '#1a4a90', '#3079c6', '#5aa9e6', '#94d6f8', '#cdf0ff', '#ffffff')
DEEP = ramp('#081434', '#0f2656', '#19417e', '#2a66ac', '#4a96d4', '#86c8f0', '#d2f2ff')
SNOW = ramp('#7f98c8', '#a5bce0', '#c8daf1', '#e4effb', '#f7fbff', '#ffffff')


def ice(p, inside, t):
    def crystal(a, b, w, mat, v, ph):
        (bx, by), (tx, ty) = a, b
        ln = math.hypot(tx - bx, ty - by)
        ux, uy = (tx - bx) / ln, (ty - by) / ln
        at = lambda f, o: (bx + ux * ln * f - uy * o, by + uy * ln * f + ux * o)  # noqa: E731
        m = K.shard(p, [at(0, -w * 0.30), at(0.45, -w * 0.5), at(0.84, -w * 0.38), at(1, 0.05), at(0.84, w * 0.38), at(0.45, w * 0.5), at(0, w * 0.30)], mat, (a, b), v=v, line=0.7, drop=0.5)
        s, d, _ = K.along(p, m, [a, b])
        # inner faces, a bubble or two, the light that runs from the root to the tip
        f2 = m & (np.abs(d - w * 0.22) < 0.07) & (s > 0.1) & (s < 0.86)
        p.fill(f2, mat, 0.86, 0)
        f3 = m & (np.abs(d + w * 0.20) < 0.06) & (s > 0.14) & (s < 0.80)
        p.fill(f3, mat, 0.30, 0)
        run = np.clip(1 - np.abs(((s - t + ph) % 1) - 0.5) * 5.5, 0, 1)
        q = m & (run > 0.12) & (s < 0.97)
        p.rgb = np.where(q[..., None], p.rgb + (255 - p.rgb) * (run * (0.38 if inside else 0.58))[..., None], p.rgb)
        for k in (0.25, 0.55):       # cracks across
            x, y = at(k, -w * 0.4)
            x2, y2 = at(k + 0.10, w * 0.05)
            p._over(p.line([(x, y), (x2, y2)], 0.11) & m, mat[-2], 0.55)
        return m
    mats = (DEEP, ICE)
    n = 9
    for i in range(n):       # the long ones: from the wrist to the tip
        f = i / (n - 1)
        crystal((1.2 + 0.4 * f, 8.6 - 1.4 * f), (1.5 + 7.9 * f, 19.7 - 0.8 * (i % 2) - 5.4 * f ** 1.9), 2.1, mats[i % 2] if not inside else DEEP, 0.50 + 0.05 * (i % 3), i / n)
    n = 8
    for i in range(n):
        f = i / (n - 1)
        crystal((1.5, 7.6 - 6.2 * f), (9.8 - 0.9 * (i % 2) - 0.6 * f, 13.0 - 8.9 * f), 2.0, mats[(i + 1) % 2] if not inside else DEEP, 0.52 + 0.05 * (i % 3), i / n + 0.4)
    if not inside:
        n = 9
        for i in range(n):
            f = i / (n - 1)
            crystal((1.1, 10.8 - 9.4 * f), (4.6 + 0.9 * math.sin(i * 2.2), 15.4 - 11.6 * f), 1.35, ICE, 0.62, i / n + 0.7)
    arm = spline([(1.7, 0.4), (1.05, 3.0), (0.85, 6.0), (1.0, 9.0), (1.4, 12.2)], n=10)
    a = rod(p, arm, 1.5, 0.7, DEEP, 0.55, tex=(lumps(p.x / 0.5, p.y / 0.9, 4) - 0.5) * 0.3)
    if not inside:
        # snow on the arm, a snowflake on the shoulder and one at the wrist
        cap = a & (p.x - np.interp(p.y, [q[1] for q in arm], [q[0] for q in arm]) < 0.12 + 0.34 * (lumps(p.x / 0.6, p.y / 0.8, 8) - 0.4))
        p.relief(cap, SNOW, 0.72, 0.3, amp=0.42, line=0.0, drop=0.3, tex=(lumps(p.x / 0.3, p.y / 0.3, 9) - 0.5) * 0.14)
        for cx, cy, r in ((1.9, 2.6, 1.5), (1.75, 8.6, 1.25)):
            f = p.ell(cx, cy, r * 0.22)
            for i in range(6):
                an = i * TAU / 6 + 0.26
                ex, ey = cx + math.cos(an) * r, cy + math.sin(an) * r
                f |= p.line([(cx, cy), (ex, ey)], 0.24, 0.18)
                for k in (0.5, 0.78):
                    for s in (-1, 1):
                        bx, by = cx + math.cos(an) * r * k, cy + math.sin(an) * r * k
                        f |= p.line([(bx, by), (bx + math.cos(an + s * 0.95) * r * 0.27, by + math.sin(an + s * 0.95) * r * 0.27)], 0.18, 0.13)
            p._over(p.grow(f, 2) & ~f & (p.a > 0), DEEP[0], 0.8)
            p.light(f, SNOW, 0.80 + 0.18 * np.sin(TAU * (t - np.hypot(p.x - cx, p.y - cy) / 3)))
        for x, y, r, ph in ((3.2, 17.0, 1.0, 0.15), (7.4, 14.2, 1.1, 0.5), (8.4, 7.0, 0.9, 0.8), (5.0, 9.6, 0.8, 0.33)):
            spark(p, x, y, r, ramp('#cdf0ff', '#ffffff', '#ffffff'), t, ph)


# ───────────────────────────── Neonowa: black glass in panels, tubes of light, a field of hexagons between them ─────────────────────────────
GLASS = ramp('#05040c', '#0d0a1c', '#191433', '#281f4e', '#3d3072', '#5f4ea6', '#9a89dc')
CYAN = ramp('#04425e', '#0880a8', '#12c4ec', '#66ecff', '#c8fbff', '#ffffff')
MAGENTA = ramp('#560848', '#a00f8a', '#ee22c6', '#ff74e2', '#ffc8f4', '#ffffff')


def neon(p, inside, t):
    def tube(pts, mat, w=0.24, runs=1.0, ph=0.0):
        q = p.line(pts, w)
        p._over(p.grow(q, 2) & ~q & (p.a > 0), GLASS[0], 0.75)
        s, d, ln = K.along(p, q, pts)
        run = np.clip(1 - np.abs(((s * runs - t + ph) % 1) - 0.5) * 4.0, 0, 1)
        p.light(q, mat, 0.44 + 0.54 * run, halo=0.6)

    def panel(pts, v=0.52):
        m = p.poly(pts)
        g = ((p.x + p.y * 0.5) % 3.1) < 0.55
        p.relief(m, GLASS, v, 0.35, amp=0.6, line=0.7, tex=np.where(g, 0.10, -0.02), drop=0.5)
        return m
    blades = [([(1.0, 9.6), (0.9, 14.0), (1.9, 19.8), (3.4, 18.2), (3.3, 13.0), (2.4, 9.0)], CYAN), ([(2.7, 8.6), (3.7, 13.0), (4.2, 18.9), (5.9, 16.8), (5.5, 11.8), (3.9, 7.8)], MAGENTA),
              ([(4.2, 7.6), (5.9, 11.8), (6.6, 17.0), (8.2, 14.6), (7.4, 9.8), (5.4, 6.4)], CYAN), ([(5.7, 6.2), (7.8, 9.6), (8.7, 14.0), (9.9, 11.6), (9.2, 7.0), (6.8, 4.6)], MAGENTA), ([(7.0, 4.3), (9.3, 6.4), (9.9, 9.4), (9.9, 4.4), (8.0, 2.2), (6.4, 2.4)], CYAN)]
    # the field that holds the blades together
    field = p.poly([(1.6, 1.6), (7.8, 2.6), (9.2, 6.6), (8.6, 12.4), (6.4, 15.0), (4.2, 16.6), (2.0, 17.2), (1.2, 10.0)])
    size = 0.92
    qx, qy = p.x / size, p.y / (size * 0.866)
    row = np.floor(qy)
    best = np.full(p.x.shape, 9.0)
    for dr in (-1, 0, 1):
        r = row + dr
        for dc in (-1, 0, 1):
            c = np.floor(qx - 0.5 * (r % 2)) + dc
            hx, hy = (c + 0.5 + 0.5 * (r % 2)) * size, (r + 0.5) * size * 0.866
            dx, dy = np.abs(p.x - hx), np.abs(p.y - hy)
            best = np.minimum(best, np.maximum(dx, dx * 0.5 + dy * 0.866))
    seam = best > size * 0.5 - 0.085
    pulse = wave(np.hypot(p.x - 1, p.y - 7) / 9, t)
    p.light(field, K.blend(GLASS, CYAN, 0.35), np.clip(0.12 + 0.30 * pulse, 0, 0.9), dither=0.3)
    p.light(field & seam, CYAN, 0.20 + 0.70 * pulse)
    for i, (pts, mat) in enumerate(blades):
        m = panel(pts, 0.50 if inside else 0.56)
        if inside:
            p.light(p.edge(m), mat, 0.55 + 0.3 * wave(p.y / 9, t))
            continue
        cx, cy = sum(q[0] for q in pts) / len(pts), sum(q[1] for q in pts) / len(pts)
        shrink = [(cx + (x - cx) * 0.80, cy + (y - cy) * 0.86) for x, y in pts]
        tube(shrink[:3], mat, 0.24, 1.0, i * 0.17)
        tube([shrink[3], shrink[4], shrink[5]], mat, 0.16, 1.0, i * 0.17 + 0.5)
        x, y = shrink[2]
        p.light(p.ell(x, y, 0.32), mat, 0.97, halo=0.7)
        # small print of a machine: lines, no letters
        for k in range(3):
            fx, fy = cx - 0.4 + k * 0.1, cy - 1.2 + k * 0.42
            p.fill(p.rect(fx, fy, fx + 0.9 - 0.2 * k, fy + 0.13), GLASS, 0.86, 0)
    # the arm: three segments, a reactor at the shoulder
    arm = [[(2.6, 0.4), (4.2, 0.9), (2.6, 4.6), (0.7, 5.0), (0.8, 2.4)], [(0.65, 5.2), (2.5, 4.9), (2.3, 9.0), (0.45, 9.4)], [(0.45, 9.6), (2.2, 9.3), (1.9, 13.2), (0.9, 14.4)]]
    for i, pts in enumerate(arm):
        m = panel(pts, 0.60)
        if not inside:
            tube([((pts[0][0] + pts[-1][0]) / 2, pts[0][1] + 0.6), ((pts[1][0] + pts[-1][0]) / 2 - 0.1, (pts[1][1] + pts[-1][1]) / 2), ((pts[2][0] + pts[-2][0]) / 2, pts[2][1] - 0.6)], (MAGENTA, CYAN, MAGENTA)[i], 0.22, 1.0, i * 0.33)
    if not inside:
        x, y = 2.2, 2.7
        for r, mat, v in ((1.35, GLASS, 0.62), (1.05, GLASS, 0.3)):
            p.relief(p.ell(x, y, r), mat, v, 0.3, amp=0.6, line=0.7)
        an = np.arctan2(p.y - y, p.x - x) / TAU
        d = np.hypot(p.x - x, p.y - y)
        seg = np.floor(an * 10) % 10
        p.light((d < 0.98) & (d > 0.68) & (np.abs((an * 10) % 1 - 0.5) < 0.36), MAGENTA, 0.34 + 0.62 * np.clip(np.cos(TAU * (seg / 10 - t)), 0, 1))
        p.light(d < 0.48, CYAN, 0.99 - d * 0.7 + 0.08 * math.sin(TAU * t), halo=0.8)


# ───────────────────────────── Mechaniczna: brass ribs, plates of copper like feathers, wheels that turn at the shoulder ─────────────────────────────
BRASS = ramp('#241204', '#4a280a', '#7a4a14', '#ac7424', '#d8a442', '#f4d078', '#fff4c4')
COPPER = ramp('#1e0a06', '#42180e', '#70301a', '#a0502a', '#cc7a44', '#eeaa72', '#ffdcb0')
VERDI = ramp('#0a2622', '#16463e', '#28705e', '#48a088', '#84ceb2', '#c8f2de')
IRON = ramp('#0c0c10', '#1c1c22', '#303038', '#4a4a56', '#6e6e7e', '#a0a0b0', '#dcdce8')


def cog(p, x, y, r, teeth, turn_, mat, v=0.6, hole=0.32, spokes=4):
    pts = []
    for i in range(teeth * 4):
        a = turn_ + (i + 0.5) * TAU / (teeth * 4)
        rr = r if i % 4 in (0, 1) else r * 0.80
        pts.append((x + math.cos(a) * rr, y + math.sin(a) * rr))
    m = p.poly(pts)
    d, an = np.hypot(p.x - x, p.y - y), (np.arctan2(p.y - y, p.x - x) - turn_) / TAU * spokes
    gaps = (d < r * 0.60) & (d > r * (hole + 0.06)) & (np.abs(an % 1 - 0.5) < 0.27) & (r > 1.2)
    m &= ~gaps
    p.shade(p.ell(x, y, r * 1.02) & ~m & (p.a > 0), 0.35)
    p.relief(m, mat, v, 0.22, amp=0.55, line=0.65, drop=0.6)
    ball(p, x, y, r * hole * 0.85, mat, v + 0.18, 0.5, 0.4)
    return m


def mech(p, inside, t):
    def plate(a, b, w, mat, v, blunt=0.75):
        pts, spine = K.feather_shape(a, b, w, 0.04, blunt)
        m = p.poly(pts)
        p.shade((p.shift(m, 2, 3) | p.shift(m, 1, 1)) & ~m & (p.a > 0), 0.42)
        s, d, ln = K.along(p, m, spine)
        rust = lumps(p.x / 0.9, p.y / 0.9, 13, 3)
        p.relief(m, mat, v - 0.05 * s + np.where(d > 0, -0.07, 0.06), 0.32, amp=0.55, line=0.7, tex=(lumps(p.x / 0.25, p.y / 2.0, 3) - 0.5) * 0.10, drop=0)
        old = m & (rust > 0.76) & (s > 0.35)
        p.fill(old, VERDI, 0.46 + 0.4 * (rust - 0.7) * 2, 0.4, 0.45)
        p.relief(m & (np.abs(d) < 0.15) & (s < 0.92), BRASS, 0.70, 0.12, amp=0.5, line=0.5, drop=0.4)
        for k in (0.12, 0.90):
            x, y = spine[int(k * 20)]
            for o in (-0.32, 0.32) if k < 0.5 else (0,):
                q = spine[min(20, int(k * 20) + 1)]
                l2 = math.hypot(q[0] - x, q[1] - y) or 1
                ball(p, x - (q[1] - y) / l2 * o * w * 0.6, y + (q[0] - x) / l2 * o * w * 0.6, 0.17, BRASS, 0.82, 0.7, 0.5)
        return m
    f = lambda i, n: i / (n - 1)  # noqa: E731
    n = 7
    for i in range(n):
        plate((1.2 + 0.7 * f(i, n), 9.0 - 1.4 * f(i, n)), (1.6 + 7.7 * f(i, n), 19.7 - 0.3 * f(i, n) - 4.4 * f(i, n) ** 2.1), 2.35, COPPER if i % 2 == 0 else BRASS, 0.46 if inside else 0.58)
    for i in range(n):
        plate((1.6, 7.6 - 5.8 * f(i, n)), (9.8, 13.8 - 9.0 * f(i, n)), 2.35, BRASS if i % 2 == 0 else COPPER, 0.46 if inside else 0.58)
    if inside:
        # struts under the plates, rods that pull them
        for a, b in (((1.2, 8.6), (3.2, 17.6)), ((1.2, 8.6), (6.4, 15.6)), ((1.3, 8.0), (8.4, 12.0)), ((1.5, 5.0), (8.6, 8.0)), ((1.6, 2.6), (7.6, 4.8))):
            rod(p, [a, b], 0.5, 0.34, IRON, 0.62)
            ball(p, *b, 0.36, IRON, 0.74)
        rod(p, spline([(3.4, 4.0), (5.0, 8.6), (3.6, 13.6)], n=8), 0.34, 0.34, BRASS, 0.7)
    else:
        n = 7
        for i in range(n):
            plate((1.1, 10.4 - 8.6 * f(i, n)), (4.6 + 0.8 * math.sin(math.pi * f(i, n)), 14.6 - 10.4 * f(i, n)), 1.7, COPPER if i % 2 else BRASS, 0.66)
    arm = spline([(1.9, 0.4), (1.2, 3.0), (0.95, 6.0), (1.05, 9.0), (1.35, 12.4)], n=10)
    rod(p, arm, 1.5, 0.75, IRON, 0.56)
    rod(p, [(x + 0.05, y) for x, y in arm], 0.45, 0.3, BRASS, 0.70, drop=0.4)
    for k in (0.02, 0.30, 0.62, 0.97):
        x, y = arm[int(k * (len(arm) - 1))]
        p.relief(p.poly([(x - 0.95 + k * 0.4, y - 0.34), (x + 0.95 - k * 0.4, y - 0.30), (x + 0.95 - k * 0.4, y + 0.34), (x - 0.95 + k * 0.4, y + 0.30)]), BRASS, 0.64, 0.25, amp=0.5, line=0.65)
    if not inside:
        # clockwork: three wheels, the small ones run the other way
        a = TAU * t
        # (three teeth a round of the film, so teeth mesh and spokes meet themselves again)
        cog(p, 3.05, 4.5, 1.95, 12, a / 4, BRASS, 0.62)
        cog(p, 5.35, 2.95, 1.10, 7, -a * 3 / 7 + 0.22, COPPER, 0.62)
        cog(p, 2.05, 7.75, 1.40, 9, -a / 3 + 0.1, IRON, 0.62, spokes=3)
        cog(p, 3.05, 4.5, 0.95, 8, -a / 4, COPPER, 0.70, 0.4)
        # a gauge at the wrist
        x, y = 1.55, 11.0
        ball(p, x, y, 1.0, BRASS, 0.62)
        p.fill(p.ell(x, y, 0.72), ramp('#b0a488', '#e8dfc4', '#fffaea'), 0.8 - 0.3 * (p.y - y), 0.2)
        an = -2.3 + 1.6 * (0.5 + 0.5 * math.sin(TAU * t))
        p.put(p.line([(x, y), (x + math.cos(an) * 0.6, y + math.sin(an) * 0.6)], 0.14), '#a01810')
        ball(p, x, y, 0.15, IRON, 0.7)
        p.light(p.ell(3.05, 4.5, 0.30), LAVA, 0.72 + 0.25 * math.sin(TAU * t), halo=0.6)


# ───────────────────────────── Sakura: silk painted with a branch in bloom, petals that fall across it ─────────────────────────────
SILK = ramp('#5a1c40', '#8e3a66', '#c0668e', '#e494b2', '#f8c2d4', '#ffe4ec', '#fffafc')
PETAL = ramp('#7c1c4a', '#b83c74', '#ea6c9e', '#ff9ec2', '#ffc8dc', '#ffe8f0', '#ffffff')
BARK = ramp('#160b0d', '#2a1719', '#432728', '#613d39', '#83584e', '#ac8272')
ROSEGOLD = ramp('#4a1a18', '#803a2a', '#ba6c42', '#e4a066', '#f8d09a', '#ffeed0', '#ffffff')
STAMEN = ramp('#c8681c', '#ffb43c', '#ffe48a', '#fffbe0')


def petal(x, y, r, deg, wide=0.62):
    c, q = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    at = lambda *pts: [(x + a * r * c - b * r * q, y + a * r * q + b * r * c) for a, b in pts]  # noqa: E731
    return spline(at((0, 0), (0.40, wide * 0.62), (0.82, wide * 0.62), (1.0, wide * 0.24)), n=5) + at((0.86, 0.0)) + spline(at((1.0, -wide * 0.24), (0.82, -wide * 0.62), (0.40, -wide * 0.62), (0, 0)), n=5)


def blossom(p, x, y, r, deg=0.0, v=0.62):
    d = np.hypot(p.x - x, p.y - y)
    ring = p.ell(x, y, r)
    p.shade(p.shift(ring, 2, 3) & (p.a > 0), 0.66)
    for i in range(5):
        a = deg + i * 72
        m = p.poly(petal(x, y, r, a))
        side = -(p.x - x) * math.sin(math.radians(a)) + (p.y - y) * math.cos(math.radians(a))
        lit = -0.5 * math.cos(math.radians(a)) * 0.55 - 0.5 * math.sin(math.radians(a)) * 0.84
        p.shade(p.shift(m, 1, 1) & ~m & (p.a > 0), 0.7)
        p.fill(m, PETAL, np.clip(v - 0.34 + 0.58 * np.clip(d / r, 0, 1) + lit * 0.24 + np.where(side > 0, -0.05, 0.05), 0.12, 0.98), 0.35)
        p._over(p.edge(m), PETAL[1], 0.6)
    for i in range(10):
        a = math.radians(deg + 18 + i * 36)
        p.put(p.line([(x, y), (x + math.cos(a) * r * 0.40, y + math.sin(a) * r * 0.40)], 0.10), PETAL[1], 0.7)
        p.light(p.ell(x + math.cos(a) * r * 0.42, y + math.sin(a) * r * 0.42, 0.11), STAMEN, 0.72)
    p.light(p.ell(x, y, r * 0.15), STAMEN, 0.55)


def sakura(p, inside, t):
    # petals as long as feathers: silk in folds, each with a vein and a paler hem
    def leaf(a, b, w, v):
        pts, spine = K.feather_shape(a, b, w, 0.06, 0.55)
        m = p.poly(pts)
        p.shade((p.shift(m, 2, 3) | p.shift(m, 1, 1)) & ~m & (p.a > 0), 0.60)
        s, d, ln = K.along(p, m, spine)
        fold = 0.06 * np.cos(d * TAU / 0.62 + s * 2)
        p.fill(m, SILK, v + 0.30 * s + fold + np.where(d > 0, -0.05, 0.04) - 0.10 * (np.abs(d) / (w / 2)) ** 2, 0.4)
        p.fill(p.edge(m, 2) & (s > 0.35), SILK, 0.95, 0.2)
        p._over(p.edge(m), SILK[1], 0.7)
        p.put(m & (np.abs(d) < 0.08) & (s < 0.9), SILK[2], 0.6)
        run = np.clip(1 - np.abs(((s * 0.8 - t + a[1] * 0.07) % 1) - 0.5) * 6, 0, 1)
        if not inside:
            p.rgb = np.where(m[..., None], p.rgb + (255 - p.rgb) * (run * 0.34)[..., None], p.rgb)
    f = lambda i, n: i / (n - 1)  # noqa: E731
    v = 0.34 if inside else 0.44
    n = 7
    for i in range(n):
        leaf((1.2 + 0.6 * f(i, n), 9.0 - 1.2 * f(i, n)), (1.7 + 7.7 * f(i, n), 19.7 - 0.3 * f(i, n) - 4.4 * f(i, n) ** 2.1), 2.6, v + 0.03 * (i % 2))
    for i in range(n):
        leaf((1.6, 7.8 - 6.0 * f(i, n)), (9.85, 14.2 - 9.4 * f(i, n)), 2.6, v + 0.03 * (i % 2))
    if inside:
        rod(p, spline([(1.8, 0.4), (1.05, 3.0), (0.85, 6.0), (1.0, 9.0), (1.5, 12.6)], n=10), 1.2, 0.5, BARK, 0.56, tex=(lumps(p.x / 0.4, p.y / 1.0, 4) - 0.5) * 0.4)
        for x, y, r, a in ((3.4, 5.4, 1.1, 10), (4.4, 12.6, 1.2, 40)):
            blossom(p, x, y, r, a, 0.52)
        return
    n = 8
    for i in range(n):
        leaf((1.1, 10.6 - 9.0 * f(i, n)), (4.3 + 1.0 * math.sin(math.pi * f(i, n)), 14.8 - 10.8 * f(i, n)), 1.9, 0.58)
    # the branch is the arm; twigs of it lie over the silk
    bark = lambda: (lumps(p.x / 0.35, p.y / 0.8, 4, 3) - 0.5) * 0.5  # noqa: E731
    for pts, w0, w1 in (([(1.0, 5.4), (2.8, 6.6), (4.6, 6.4), (6.6, 7.4)], 0.6, 0.18), ([(1.1, 9.6), (2.6, 11.6), (4.4, 12.6), (5.4, 14.8)], 0.6, 0.18), ([(1.4, 12.0), (1.9, 14.4), (2.6, 16.6)], 0.5, 0.18), ([(1.3, 2.4), (3.2, 2.6), (5.0, 1.9)], 0.5, 0.18), ([(4.0, 6.5), (5.0, 5.2), (5.6, 4.2)], 0.34, 0.14), ([(3.6, 12.2), (5.4, 11.6), (7.0, 11.9)], 0.34, 0.14)):
        rod(p, spline(pts, n=8), w0, w1, BARK, 0.56, tex=bark(), line=0.7)
    rod(p, spline([(1.8, 0.4), (1.05, 3.0), (0.85, 6.0), (1.0, 9.0), (1.5, 12.6)], n=10), 1.5, 0.6, BARK, 0.54, tex=bark(), line=0.7)
    for x, y in ((6.7, 7.5), (5.7, 4.0), (7.2, 11.9), (5.5, 15.0), (2.7, 16.9), (5.2, 1.8), (2.2, 14.6), (6.0, 6.9)):
        ball(p, x, y, 0.30, PETAL, 0.52, 0.5)
    for x, y, r, a in ((4.6, 6.3, 1.45, 8), (2.4, 11.0, 1.55, 30), (4.6, 12.9, 1.25, 55), (1.9, 3.2, 1.70, 20), (3.4, 2.4, 1.0, 50), (2.0, 7.4, 1.25, 64), (6.0, 11.7, 0.95, 12)):
        blossom(p, x, y, r, a)
    # petals drift across
    for i in range(9):
        r = np.random.RandomState(20 + i).uniform(0, 1, 4)
        k = (r[0] + t) % 1
        x, y = 2.4 + 6.8 * r[1] + 0.8 * math.sin(TAU * (k + r[2])), 1.0 + 18 * k
        m = p.poly(petal(x, y, 0.72, 360 * r[2] + 200 * k, 0.8)) & (p.a > 0.5)
        p.fill(m, PETAL, 0.82, 0.2)
        p._over(p.edge(m), PETAL[2], 0.6)


# ───────────────────────────── Demoniczna: black bones, and a skin that is burning away ─────────────────────────────
CHAR = ramp('#060305', '#10080a', '#1e0e10', '#331518', '#4f1d1e', '#742a26', '#a04234')
JETBONE = ramp('#06070b', '#0e1017', '#191d27', '#282f3d', '#3b4558', '#56647c', '#8492aa')


def webbed(p, wrist, root, ends, paint, deep=0.34):
    """Skin or cloth between the fingers of a wing: each panel hangs in a bow between two ends. paint(mask, i, f: across it, far: from the wrist)."""
    whole = np.zeros((p.H, p.W), bool)
    for i, (a, b) in enumerate(zip(ends, ends[1:])):
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        hem = bez(a, (mx + (wrist[0] - mx) * deep, my + (wrist[1] - my) * deep), b, n=18)
        m = p.poly([wrist] + hem + ([root] if i == len(ends) - 2 else []))
        da, db = math.atan2(a[1] - wrist[1], a[0] - wrist[0]), math.atan2(b[1] - wrist[1], b[0] - wrist[0])
        way = (db - da + math.pi) % TAU - math.pi
        f = np.clip(((np.arctan2(p.y - wrist[1], p.x - wrist[0]) - da + math.pi) % TAU - math.pi) / way, 0, 1)
        paint(m, i, f, np.hypot(p.x - wrist[0], p.y - wrist[1]))
        whole |= m
    return whole


def demon(p, inside, t):
    wrist, root = (0.95, 6.4), (1.6, 0.4)
    tips = [(1.7, 19.7), (4.6, 19.6), (7.6, 18.0), (9.8, 13.8), (9.9, 7.6)]

    def skin(m, i, f, far):
        folds = 0.13 * np.sin(f * TAU * 2.5 + far * 0.35 + i) * np.clip(far / 5, 0, 1)
        p.fill(m, CHAR, (0.60 if inside else 0.46) + 0.15 * np.cos(f * TAU) + folds + 0.2 * (lumps(p.x / 1.1, p.y / 1.6, 23 + i, 3) - 0.5), 0.35)
    whole = webbed(p, wrist, root, tips + [(6.6, 1.8)], skin, 0.38)
    bones = np.zeros(whole.shape, bool)
    for b in tips:
        bones |= p.line([wrist, b], 1.1, 0.6)
    bones |= p.line([root, wrist], 2.0, 1.6)
    # holes with glowing rims, more of them towards the hem (the same on both sides: one sees through)
    far = np.hypot(p.x - wrist[0], p.y - wrist[1])
    n = lumps(p.x / 2.1, p.y / 2.5, 41, 3) + 0.018 * far - 0.10
    hole = whole & ~bones & (n > 0.70)
    f = np.clip((n - 0.57) / 0.13, 0, 1)
    run = wave(lumps(p.x / 3, p.y / 3, 6) * 2 + far / 9, t)
    p.light(whole & ~hole & ~bones & (n > 0.57), LAVA, np.clip(0.06 + 0.66 * f ** 1.4 + 0.24 * run * f, 0, 0.98), alpha=np.clip(f * 1.6, 0, 1), halo=0.35)
    p.cut(hole)
    hem = whole & ~hole & ~bones & (p.inside(whole) < 0.36) & (far > 4)
    p.light(hem, LAVA, 0.30 + 0.58 * run, halo=0.5)
    for i, b in enumerate(tips):
        ln = math.hypot(b[0] - wrist[0], b[1] - wrist[1])
        nx, ny = -(b[1] - wrist[1]) / ln, (b[0] - wrist[0]) / ln
        way = bez(wrist, ((wrist[0] + b[0]) / 2 + nx * 0.32, (wrist[1] + b[1]) / 2 + ny * 0.32), b, n=20)
        s_ = (np.hypot(p.x - wrist[0], p.y - wrist[1]) * 0.8) % 1
        rod(p, way, 0.92 - 0.06 * i, 0.30, JETBONE, 0.56 if inside else 0.64, tex=np.where(s_ < 0.16, -0.14, 0.03))
        for k_ in (0.36, 0.68):
            ball(p, *way[int(k_ * 20)], 0.52 - 0.2 * k_, JETBONE, 0.72)
    arm = spline([root, (1.15, 2.2), (0.85, 4.4), wrist], n=10)
    rod(p, arm, 1.8, 1.35, JETBONE, 0.50 if inside else 0.56, tex=(lumps(p.x / 0.5, p.y / 0.5, 9) - 0.5) * 0.4)
    ball(p, *wrist, 1.02, JETBONE, 0.62)
    if not inside:
        for x, y, tx, ty, w in ((0.95, 6.2, 0.3, 9.4, 0.9), (1.25, 2.9, 0.45, 0.6, 0.6), (1.0, 4.7, 0.3, 2.6, 0.55)):
            p.relief(p.poly([(x - w / 2, y), (tx, ty), (x + w / 2, y + 0.2)]), JETBONE, 0.86, 0.3, amp=0.5, line=0.6, drop=0.45)
        p.light(p.ell(*wrist, 0.42), LAVA, 0.66 + 0.28 * math.sin(TAU * t), halo=0.7)
        crack = p.line(spline([(1.5, 0.9), (1.0, 2.0), (1.35, 3.2), (0.8, 4.4), (1.1, 5.4)], n=6), 0.18)
        p.light(crack, LAVA, 0.5 + 0.3 * math.sin(TAU * t), halo=0.4)
    K.embers(p, whole & ~hole & (p.inside(whole) > 0.8), 18, 5, LAVA, t, 0.5)


# ───────────────────────────── Izydy: rows of inlaid stone set in gold ─────────────────────────────
LAPIS = ramp('#050b34', '#0a1a66', '#14349c', '#2a5ad0', '#5a8cf0', '#a8c8ff', '#eaf3ff')
TURQ = ramp('#02343a', '#06606a', '#0f949c', '#35c6c4', '#84ecdf', '#dcfff6')
CARNEL = ramp('#3c0a04', '#7a1a0a', '#bb3412', '#e85e2a', '#ff9a62', '#ffd8b4')


def isis(p, inside, t):
    from gen_sets import quill
    dim = (lambda m: [c * 0.78 for c in m]) if inside else (lambda m: m)
    lapis, turq, carnel = (np.array(dim(m)) for m in (LAPIS, TURQ, CARNEL))
    f = lambda i, n: i / max(1, n - 1)  # noqa: E731
    n = 8
    for i in range(n):
        g = f(i, n)
        quill(p, (1.0 + 0.7 * g, 9.0 - 1.2 * g), (1.5 + 7.7 * g ** 1.05, 19.7 - 0.4 * g - 4.0 * g ** 2.3), 2.15, (lapis, turq)[i % 2], carnel, t, i * 0.12, None if inside else TURQ)
    for i in range(n):
        g = f(i, n)
        quill(p, (1.5, 7.9 - 6.4 * g), (9.8 - 0.5 * (i == n - 1), 14.2 - 9.4 * g), 2.2, (turq, lapis)[i % 2], carnel, t, i * 0.12 + 0.4, None if inside else TURQ)
    if not inside:
        n = 9
        for i in range(n):
            g = f(i, n)
            quill(p, (1.1, 11.0 - 9.9 * g), (3.0 + 3.0 * math.sin(math.pi * (0.22 + 0.62 * g)), 15.6 - 11.2 * g), 1.6, (carnel, lapis)[i % 2], turq, t, 0)
        n = 11
        for i in range(n):
            g = f(i, n)
            quill(p, (0.8, 11.6 - 10.9 * g), (2.0 + 1.3 * math.sin(math.pi * (0.2 + 0.6 * g)), 13.8 - 11.2 * g), 1.2, (turq, carnel)[i % 2], GOLD, t, 0)
    arm = spline([(1.5, 0.35), (0.95, 3.2), (0.72, 6.0), (0.95, 9.0), (1.35, 12.0)], n=10)
    rod(p, arm, 1.35, 0.6, GOLD, 0.52 if inside else 0.62)
    if not inside:
        for k_ in (0.06, 0.24, 0.42, 0.62, 0.82):
            x, y = arm[int(k_ * (len(arm) - 1))]
            p.relief(p.rect(x - 0.72 + 0.2 * k_, y - 0.28, x + 0.72 - 0.2 * k_, y + 0.28), lapis if int(k_ * 50) % 2 else carnel, 0.58, 0.2, amp=0.5, line=0.6)
        # the sun at the wrist
        ball(p, 1.3, 7.4, 1.15, GOLD, 0.66)
        p.light(p.ell(1.3, 7.4, 0.72), CARNEL, 0.56 + 0.18 * math.sin(TAU * t), halo=0.6)
        for x, y, r, ph in ((3.2, 17.0, 0.8, 0.1), (7.0, 12.4, 0.9, 0.45), (8.6, 7.8, 0.7, 0.8)):
            spark(p, x, y, r, ramp('#ffe9a0', '#fff8dc', '#ffffff'), t, ph)


# ───────────────────────────── Wynalazcy: canvas on laths, patched and drawn upon by the man who built it ─────────────────────────────
CANVAS = ramp('#4a3824', '#76603e', '#a48a5e', '#cbb284', '#e6d3a8', '#f6e9c8', '#fffaea')
TIMBER = ramp('#1c0e06', '#3a1e0c', '#5c3314', '#824d20', '#aa6c34', '#cf9454', '#edc088')
MESSING = ramp('#241206', '#472809', '#754a12', '#a8751f', '#d2a13a', '#f0cd6c', '#fff0bc')


def canvas(p, inside, t):
    wrist, root = (1.0, 5.6), (1.7, 0.5)
    tips = [(1.9, 19.6), (5.0, 19.2), (7.9, 16.6), (9.8, 11.8), (9.8, 6.0)]
    weave = np.where((np.floor(p.x * D).astype(int) + np.floor(p.y * D).astype(int)) % 2 == 0, 0.03, -0.03)

    def cloth(m, i, f, far):
        billow = 0.14 * np.sin(f * math.pi) + 0.05 * np.sin(f * TAU * 2 + far * 0.5 + TAU * t) * np.clip(far / 8, 0, 1)
        p.fill(m, CANVAS, (0.48 if inside else 0.56) + billow + weave + 0.14 * (lumps(p.x / 1.8, p.y / 1.8, 31 + i, 3) - 0.5), 0.25)
    whole = webbed(p, wrist, root, tips + [(6.4, 1.6)], cloth, 0.24)
    p._over(p.edge(whole), CANVAS[1], 0.9)
    for a in tips:       # seams beside every lath
        ln = math.hypot(a[0] - wrist[0], a[1] - wrist[1])
        nx, ny = -(a[1] - wrist[1]) / ln, (a[0] - wrist[0]) / ln
        for q in (-0.62, 0.62):
            for k_ in np.arange(0.14, 0.97, 0.045):
                x, y = wrist[0] + (a[0] - wrist[0]) * k_ + nx * q, wrist[1] + (a[1] - wrist[1]) * k_ + ny * q
                p._over(p.line([(x, y), (x + (a[0] - wrist[0]) / ln * 0.3, y + (a[1] - wrist[1]) / ln * 0.3)], 0.13) & whole, CANVAS[0], 0.75)
    if not inside:
        # brown ink: a compass rose, circles, a bird's wing and the lines that measure it
        ink = np.zeros(whole.shape, bool)
        cx, cy = 4.9, 11.2
        d = np.hypot(p.x - cx, p.y - cy)
        ink |= (np.abs(d - 2.1) < 0.07) | (np.abs(d - 1.35) < 0.06)
        for i in range(4):
            a = i * math.pi / 4 + TAU * t / 8
            ink |= p.line([(cx - 2.5 * math.cos(a), cy - 2.5 * math.sin(a)), (cx + 2.5 * math.cos(a), cy + 2.5 * math.sin(a))], 0.12)
        for a, b in (((6.6, 4.2), (9.0, 7.6)), ((6.4, 5.4), (8.4, 8.6)), ((2.6, 15.0), (4.4, 18.0))):
            ink |= p.line([a, b], 0.1)
            for k_ in np.linspace(0, 1, 6):
                x, y = a[0] + (b[0] - a[0]) * k_, a[1] + (b[1] - a[1]) * k_
                ink |= p.line([(x - 0.18, y + 0.12), (x + 0.18, y - 0.12)], 0.1)
        ink |= p.line(spline([(3.4, 7.6), (4.6, 6.2), (6.2, 6.4), (7.4, 7.6)], n=8), 0.11)
        p._over(ink & whole, np.array([106, 68, 32.]), 0.6)
        for x, y, w_, h_, mat, deg in ((2.6, 13.4, 1.5, 1.7, ramp('#1c0e07', '#35200f', '#54341a', '#784d28', '#9c6a3a', '#c18d56'), 6), (7.0, 9.4, 1.4, 1.3, ramp('#3a2a1a', '#6e5436', '#a07c4e', '#c9a46c', '#e6c894'), -9)):
            q = p.poly(K.turn([(x, y), (x + w_, y), (x + w_, y + h_), (x, y + h_)], deg, x + w_ / 2, y + h_ / 2)) & whole
            p.relief(q, mat, 0.60, 0.16, amp=0.35, line=0.6, drop=0.45, tex=(lumps(p.x / 0.5, p.y / 0.5, 8) - 0.5) * 0.2)
            rim_ = q & ~p.shrink(q, 2) & ((np.floor((p.x + p.y) * 3.2) % 2) == 0)
            p._over(rim_, CANVAS[5], 0.7)
    for i, b in enumerate(tips):
        rod(p, [wrist, b], 0.66, 0.42, TIMBER, 0.52 if inside else 0.60, tex=(lumps(p.x / 0.3, p.y / 1.8, 5) - 0.5) * 0.3)
        ball(p, *b, 0.42, MESSING, 0.72)
        x, y = wrist[0] + (b[0] - wrist[0]) * 0.16, wrist[1] + (b[1] - wrist[1]) * 0.16
        ball(p, x, y, 0.34, MESSING, 0.76)
    arm = spline([root, (1.25, 2.0), (1.0, 3.8), wrist], n=10)
    rod(p, arm, 1.5, 1.2, TIMBER, 0.56, tex=(lumps(p.x / 0.3, p.y / 2.2, 6) - 0.5) * 0.3)
    for y in (1.0, 2.6, 4.2):
        p.relief(p.rect(0.3, y - 0.2, 2.0, y + 0.2) & p.line(arm, 1.9, 1.6), MESSING, 0.64, 0.2, amp=0.5, line=0.6)
    if not inside:
        a = TAU * t
        cog(p, 1.15, 5.7, 1.5, 10, a / 5, MESSING, 0.64)
        cog(p, 2.9, 4.1, 0.95, 6, -a / 3 + 0.2, ramp('#2a0c06', '#4c170a', '#7c2a10', '#ad451a', '#d66a2a', '#f29a4c', '#ffcf8e'), 0.62)
    else:
        rod(p, spline([(3.0, 3.4), (5.0, 7.6), (4.2, 13.6)], n=8), 0.16, 0.16, CANVAS, 0.7)


# ───────────────────────────── Witrażowa: coloured glass in lead, the sun goes round behind it ─────────────────────────────
LEAD = ramp('#050608', '#101318', '#1f242c', '#353c48', '#555f70', '#8390a4', '#c0cad8')
PANES = (ramp('#5a2a02', '#b06408', '#f0a020', '#ffcc50', '#ffeaa0', '#fffbe0'), ramp('#4a0410', '#960a1c', '#dc2030', '#ff5a50', '#ffa48c', '#ffe4d8'), ramp('#3a0a4a', '#701a94', '#ae3ad8', '#dc74ff', '#f4b8ff', '#fdecff'), ramp('#060f5a', '#1030b0', '#2468ee', '#5aa4ff', '#a8d8ff', '#ecf8ff'), ramp('#02403c', '#06807a', '#12c0ac', '#58ecd0', '#b4fff0', '#f0fffc'), ramp('#0c3a0a', '#1e7a1c', '#44b834', '#88e860', '#ccffa0', '#f4ffe4'))


def glass(p, inside, t):
    shape = spline([(1.5, 0.35), (0.55, 4.0), (0.4, 9.0), (0.9, 15.0), (1.9, 19.6), (4.4, 19.7), (5.2, 17.7), (7.2, 18.2), (7.9, 15.4), (9.4, 15.2), (9.2, 12.0), (9.9, 10.0), (9.1, 6.9), (9.6, 4.4), (7.6, 1.9), (4.6, 0.6)], n=6)
    m = p.poly(shape)
    cx, cy, R = 4.0, 5.8, 2.9
    x, y = p.x - cx, p.y - cy
    d, a = np.hypot(x, y), np.arctan2(y, x)
    sun = (0.5 + 0.5 * np.cos(a - TAU * t)) * np.clip(d / 9, 0, 1) + 0.4 * np.clip(1 - d / 3, 0, 1)
    ripple = 0.10 * (lumps(p.x / 0.5, p.y / 0.9, 51, 2) - 0.5)
    ids, e, own = p.cells(44, 7, 1.0, 1.35)
    lead = (e < 0.15) | (p.inside(m) < 0.24)
    # gold by the shoulder, red, violet, blue and green towards the tip – a piece here and there from its neighbour's colour
    place = np.clip((p.y * 0.8 + p.x * 0.35) / 19, 0, 0.999)
    mean = np.zeros(ids.max() + 1)
    for i in np.unique(ids):
        q = ids == i
        mean[i] = place[q].mean()
    col = np.clip(np.floor(mean[ids] * 6 + (own - 0.5) * 1.3), 0, 5).astype(int)
    rose = d < R
    seg_ = np.floor((a + math.pi) / TAU * 12).astype(int)
    ring = np.digitize(d, (0.7, 1.75, R))
    k_ = np.where(ring == 0, 0, np.where(ring == 1, 1 + seg_ // 2 % 2 * 2, np.where(seg_ % 2 == 0, 4, 0)))
    col = np.where(rose, k_, col)
    u = ((a + math.pi) / TAU * 12) % 1
    spoke = np.where(ring == 1, np.minimum(u + seg_ % 2, 2 - u - seg_ % 2), np.minimum(u, 1 - u)) * d * TAU / 12 < 0.08
    lead = np.where(rose, (np.abs(d - 0.7) < 0.10) | (np.abs(d - 1.75) < 0.10) | (spoke & (ring > 0)), lead) | (np.abs(d - R) < 0.16)
    lead &= m
    for c in range(6):
        q = m & ~lead & (col == c)
        v = (0.36 if inside else 0.44) + 0.16 * (own - 0.5) + 0.40 * sun + ripple - 0.10 * np.clip(0.4 - e, 0, 0.4) * 2
        p.light(q, PANES[c], np.clip(v, 0.08, 0.97))
    p.relief(lead, LEAD, 0.46 if inside else 0.58, 0.16, amp=0.6, line=0.3, drop=0)
    gl = m & ~lead & (np.abs((p.x * 0.8 + p.y * 0.5) - 20 * ((t + 0.1) % 1)) < 0.35)
    p.light(gl, ramp('#ffffff', '#ffffff'), 0.5, alpha=0.5)
    rod(p, spline([(1.6, 0.4), (0.78, 4.0), (0.62, 9.0), (1.1, 15.0), (2.0, 19.2)], n=8), 0.85, 0.45, LEAD, 0.62)
    if not inside:
        for x_, y_ in ((0.95, 2.4), (0.66, 6.6), (0.78, 11.0), (1.35, 15.8)):
            ball(p, x_, y_, 0.34, GOLD, 0.72)
        for x_, y_, r, ph in ((4.0, 5.8, 1.0, 0.0), (6.6, 12.6, 0.8, 0.3), (3.0, 16.4, 0.8, 0.6), (8.4, 8.4, 0.7, 0.8)):
            spark(p, x_, y_, r, ramp('#fff4c8', '#ffffff'), t, ph)


LOOKS = {
    # id → (painter, Polish, English, frames, pictures a second)
    'elytra_dragon': (dragon, 'Smocza elytra', 'Dragon elytra', 12, 8),
    'elytra_angel': (angel, 'Anielska elytra', 'Angel elytra', 12, 8),
    'elytra_hussar': (hussar, 'Husarska elytra', 'Winged hussar elytra', 12, 8),
    'elytra_butterfly': (butterfly, 'Motyla elytra', 'Butterfly elytra', 12, 8),
    'elytra_galaxy': (galaxy, 'Galaktyczna elytra', 'Galaxy elytra', 16, 8),
    'elytra_fire': (fire, 'Płonąca elytra', 'Burning elytra', 12, 12),
    'elytra_ice': (ice, 'Lodowa elytra', 'Ice elytra', 12, 8),
    'elytra_neon': (neon, 'Neonowa elytra', 'Neon elytra', 12, 10),
    'elytra_mech': (mech, 'Mechaniczna elytra', 'Clockwork elytra', 12, 8),
    'elytra_sakura': (sakura, 'Elytra Sakura', 'Sakura elytra', 12, 8),
    # with launcher 3.0.1
    'elytra_demon': (demon, 'Demoniczna elytra', 'Demonic elytra', 12, 9),
    'elytra_isis': (isis, 'Elytra Izydy', 'Elytra of Isis', 12, 8),
    'elytra_canvas': (canvas, 'Elytra wynalazcy', 'Inventor’s elytra', 12, 7),
    'elytra_glass': (glass, 'Witrażowa elytra', 'Stained glass elytra', 16, 8),
}


# ───────────────────────────── from the two sides to the game's texture ─────────────────────────────
def sides(iid, t):
    """The outside and the inside as pictures of 80 × 160, both with the leading edge on the left."""
    out = []
    for inside in (0, 1):
        K.Pic.tint = (1.05, 1.15, 1.0)
        p = K.Pic(10, 20, D, seed=sum(map(ord, iid)))
        LOOKS[iid][0](p, inside, t)
        a = p.array()
        a[..., 3] = np.where(a[..., 3] > 110, 255, 0)
        a[a[..., 3] == 0] = 0
        out.append(a)
    return out


def edge(side, deep=6, under=3):
    """The colours along one edge of a picture (its first column), a row each: taken a little under the dark outline of whatever
    comes within `deep` texels of the edge."""
    near = side[:, :deep, 3] > 0
    first = np.where(near.any(1), near.argmax(1), 0)
    out = side[np.arange(len(side)), np.minimum(first + under, side.shape[1] - 1)].astype(float)
    out[:, 3] = np.where(near.any(1) & (out[:, 3] > 0), 255, 0)
    return out


def runs(here, least=2 * D, gap=D // 2):
    """Only long pieces: the narrow side of a single feather's tip would hang in the air as a line of its own."""
    out, start, last = np.zeros(len(here), bool), None, None
    for i, on in enumerate([*here, *[False] * (gap + 1)]):
        if on:
            start, last = i if start is None else start, i
        elif start is not None and i - last > gap:
            if last - start + 1 >= least:
                out[start:last + 1] = True
            start = None
    return out


def rim(sides_, dark=0.72):
    """The narrow side of the box between the two pictures: the colours of the two edges, from one to the other, darker in the middle.
    sides_: (one side, the other) – each turned so that the edge is its first column."""
    a, b = (edge(e) for e in sides_)
    w = 2 * D
    f = (np.arange(w) + 0.5) / w
    here = runs((a[:, 3] > 0) & (b[:, 3] > 0))
    for e in (a, b):                                                                             # (a gap that is bridged takes the colour before it)
        for i in range(1, len(e)):
            if here[i] and e[i, 3] == 0:
                e[i] = e[i - 1]
        soft = np.array([e[max(0, i - 3):i + 4][e[max(0, i - 3):i + 4, 3] > 0].mean(0) if here[i] else e[i] for i in range(len(e))])
        e[:, :3] = soft[:, :3]
    out = np.zeros((len(a), w, 4))
    shade = (dark + (1 - dark) * (np.abs(f - 0.5) * 2) ** 2)[None, :, None]
    out[..., :3] = (a[:, None, :3] * (1 - f)[None, :, None] + b[:, None, :3] * f[None, :, None]) * shade
    out[..., 3] = here[:, None] * 255
    return out.round().astype(np.uint8)


def unfolded(iid, t):
    """The piece of the texture the game reads: 192 × 176 (CUT). The boxes' faces – top (2…12, 0), bottom (12…22, 0), right (0…2, 2),
    front (2…12, 2), left (12…14, 2), back (14…24, 2) in pixels; the back of the box is the outside, its x = 0 the leading edge."""
    outer, inner = sides(iid, t)
    s = np.zeros((22 * D, 24 * D, 4), np.uint8)
    s[2 * D:, 14 * D:24 * D] = outer
    s[2 * D:, 2 * D:12 * D] = inner[:, ::-1]      # (seen from the other side)
    s[2 * D:, 12 * D:14 * D] = rim((inner, outer))                                                # the leading edge: from the inside to the outside
    s[2 * D:, 0:2 * D] = rim((outer[:, ::-1], inner[:, ::-1]))                                    # the trailing one
    top = rim((outer.transpose(1, 0, 2), inner.transpose(1, 0, 2)))                               # the shoulder
    s[0:2 * D, 2 * D:12 * D] = top.transpose(1, 0, 2)[:, ::-1]
    tip = rim((outer[::-1].transpose(1, 0, 2), inner[::-1].transpose(1, 0, 2)))
    s[0:2 * D, 12 * D:22 * D] = tip.transpose(1, 0, 2)[:, ::-1]
    return s


def game_texture(cut):
    """The whole 512 × 256 picture as the game gets it."""
    out = np.zeros((32 * D, 64 * D, 4), np.uint8)
    x, y, w, h = (v * D for v in CUT)
    out[y:y + h, x:x + w] = cut
    return out


def strip(iid):
    _, _, _, frames, _ = LOOKS[iid]
    return [unfolded(iid, f / frames) for f in range(frames)]


# ───────────────────────────── pictures to look at (and for the launcher's tiles) ─────────────────────────────
def pair(cut, open_=1.0, size=256, bg=None):
    """Both wings from behind: open (as in flight, seen from above) or folded on the back (open_ 0)."""
    outer = Image.fromarray(cut[2 * D:, 14 * D:24 * D], 'RGBA')
    k = 4
    w, h = outer.size
    # (seen from behind the player's left is on the left; the leading edge is then the outer one)
    im = Image.new('RGBA', (size * k, size * k), (0, 0, 0, 0))
    unit = size * k / (49 if open_ > 0.5 else 27)      # texels of the result a pixel of the model
    wing = outer.resize((round(10 * unit), round(20 * unit)), Image.LANCZOS)
    deg = 68 * open_ + 13 * (1 - open_)
    for left in (True, False):
        piece = wing if left else wing.transpose(Image.FLIP_LEFT_RIGHT)
        pad = Image.new('RGBA', (round(48 * unit), round(48 * unit)), (0, 0, 0, 0))
        c = pad.width // 2
        # the pivot: the top corner of the leading edge
        pad.paste(piece, (c, c) if left else (c - piece.width, c))
        pad = pad.rotate(-deg if left else deg, Image.BICUBIC, center=(c, c))
        ox = size * k / 2 + (-5 if left else 5) * unit * (1 if open_ < 0.5 else 0.45)
        oy = size * k * (0.12 if open_ < 0.5 else 0.30)
        b = pad.getbbox()
        im.alpha_composite(pad.crop(b), (max(0, round(ox - c + b[0])), max(0, round(oy - c + b[1]))))
    im = im.resize((size, size), Image.LANCZOS)
    if bg:
        b = Image.new('RGBA', im.size, bg)
        b.alpha_composite(im)
        return b
    return im


def fitted(im, size, fill=0.94):
    k = size * fill / max(im.size)
    im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.paste(im, ((size - im.width) // 2, (size - im.height) // 2))
    return out


def film(iid, frames):
    """The launcher's pictures: both wings half open, from behind – <id>.webp one frame, <id>-film.webp every frame beside the last."""
    cells = [pair(f, 0.62, 512) for f in frames]
    box = tuple(fn(c.getbbox()[i] for c in cells) for i, fn in enumerate((min, min, max, max)))      # (one frame for the whole film)
    cells = [fitted(c.crop(box), 256) for c in cells]
    out = Image.new('RGBA', (256 * len(cells), 256), (0, 0, 0, 0))
    for i, c in enumerate(cells):
        out.paste(c, (256 * i, 0))
    out.save(os.path.join(LAUNCHER, iid + '-film.webp'), quality=88, method=6, alpha_quality=92)
    cells[0].save(os.path.join(LAUNCHER, iid + '.webp'), quality=90, method=6, alpha_quality=95)


def kept(iid):
    """The frames as the mod has them."""
    a = np.asarray(Image.open(os.path.join(MOD, 'textures', 'elytra', iid + '.png')).convert('RGBA'))
    return [a[i:i + 22 * D] for i in range(0, len(a), 22 * D)]


def write(ids):
    folder = os.path.join(MOD, 'textures', 'elytra')
    os.makedirs(folder, exist_ok=True)
    os.makedirs(LAUNCHER, exist_ok=True)
    for iid in ids:
        frames = strip(iid)
        # (forty-eight steps of every colour are plenty at this size and a third of the bytes)
        whole = Image.fromarray(np.concatenate(frames), 'RGBA')
        few(whole).save(os.path.join(folder, iid + '.png'), optimize=True)
        film(iid, frames)
        print(iid, os.path.getsize(os.path.join(folder, iid + '.png')) // 1024, 'KB', os.path.getsize(os.path.join(LAUNCHER, iid + '.webp')) // 1024, 'KB')
    entries = [{'id': iid, 'frames': n, 'fps': fps} for iid, (_, _, _, n, fps) in LOOKS.items()]
    with open(os.path.join(MOD, 'elytra.json'), 'w', encoding='utf-8') as f:
        json.dump({'elytra': entries}, f, indent=1)
        f.write('\n')
    # (the launcher has one list of everything that is worn)
    file = os.path.join(LAUNCHER, '..', 'cosmetics', 'cosmetics.json')
    with open(file, encoding='utf-8') as f:
        ui = json.load(f)
    text = json.dumps(listed(ui), ensure_ascii=False, indent=2)
    with open(file, 'w', encoding='utf-8') as f:
        f.write(text + '\n')


def listed(ui):
    """The launcher's list (cosmetics.json) with the elytras in it: after the clothes, before what stands round a boat (gen_cosmetics.py asks too)."""
    ui = [e for e in ui if e['slot'] != 'elytra']
    at = next((i for i, e in enumerate(ui) if e['slot'] in ('boat', 'horse')), len(ui))
    return ui[:at] + [{'id': iid, 'slot': 'elytra', 'name': pl, 'nameEn': en, 'frames': n, 'frameMs': round(1000 / fps)} for iid, (_, pl, en, n, fps) in LOOKS.items()] + ui[at:]


def few(im):
    """At most 256 colours – with a hard edge."""
    a = np.asarray(im)
    q = im.convert('RGB').quantize(255, Image.MEDIANCUT, dither=Image.NONE)
    lut = np.array(q.getpalette()[:255 * 3], np.uint8).reshape(-1, 3)
    out = np.dstack([lut[np.minimum(np.asarray(q), len(lut) - 1)], a[..., 3]])
    out[a[..., 3] == 0] = 0
    idx = np.where(a[..., 3] == 0, 255, np.minimum(np.asarray(q), 254)).astype(np.uint8)
    p = Image.fromarray(idx, 'P')
    pal = np.zeros((256, 3), np.uint8)
    pal[:len(lut)] = lut
    p.putpalette(pal.tobytes())
    p.info['transparency'] = 255
    return p


def main():
    args = sys.argv[1:]
    if '--sheet' in args:
        out = args[args.index('--sheet') + 1]
        ids = [a if a.startswith('elytra_') else 'elytra_' + a for a in args if a != '--sheet' and a != out] or list(LOOKS)
        k = 3
        im = Image.new('RGB', ((80 * k + 10) * 2 + 2 * 480 + 40, len(ids) * (160 * k + 12)), (58, 62, 74))
        for i, iid in enumerate(ids):
            a, b = sides(iid, 0.15)
            y = i * (160 * k + 12) + 6
            for j, q in enumerate((a, b)):
                q = Image.fromarray(q, 'RGBA').resize((80 * k, 160 * k), Image.NEAREST)
                im.paste(q, (10 + j * (80 * k + 10), y), q)
            cut = unfolded(iid, 0.15)
            for j, o in enumerate((1.0, 0.0)):
                q = pair(cut, o, 480)
                im.paste(q, (20 + 2 * (80 * k + 10) + j * 480, y), q)
        im.save(out)
        return
    if '--pictures' in args:
        for iid in LOOKS:
            film(iid, kept(iid))
        return
    ids = [i if i.startswith('elytra_') else 'elytra_' + i for a in args for i in a.split(',')] or list(LOOKS)
    write(ids)


if __name__ == '__main__':
    main()
