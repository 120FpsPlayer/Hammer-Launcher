"""The three moving capes of the seasons – pictures 10 × 16 model pixels big, painted sixteen texture pixels to one and scaled down
to eight, 24 frames that close a loop. gen_season.py puts them where the others are.
    python3 tools/gen_season_capes.py out.png [frames]      only to look at them"""
import math
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

import season_kit as K
from season_kit import ramp, smooth, spline
from gen_season1 import EMBER_SKY, FIRE, GOLD, LAVA, PLUME, STEEL
from gen_season2 import AURORA, DEEP, FROST, ICE, PINK, SILVER, SNOW, VIOLET, snowflake
from gen_season3 import ABYSS, BIO, CORAL, JELLY, MANTA, PEARL, VIOL
from gen_season3 import GOLD as OLDGOLD

W, H, FINE, S, FRAMES, FPS = 10, 16, 16, 8, 24, 12
TAU = math.tau


def canvas(seed):
    return K.Pic(W, H, FINE, seed=seed)


def add(p, field, col, k=1.0):
    """Light laid over what is there."""
    c = np.asarray(K.hexc(col) if isinstance(col, str) else col, float)
    p.rgb = 255 - (255 - p.rgb) * (1 - np.clip(field, 0, 1)[..., None] * k * c / 255)


def sky(p, *stops):
    t = p.y / p.h
    p.rgb = np.stack([np.interp(t, [s[0] for s in stops], [K.hexc(s[1])[c] for s in stops]) for c in range(3)], -1)
    p.a[:] = 1


def cloud(p, cell, seed, dx=0.0, dy=0.0, oct_=4, sx=1.0, sy=1.0):
    """Smooth noise (not in steps) that closes a loop when dx / dy run over whole periods."""
    out, amp, tot = 0, 1.0, 0.0
    for o in range(oct_):
        c = cell / 2 ** o
        n = 16
        r = np.random.RandomState(seed * 37 + o).uniform(0, 1, (n, n))
        fx, fy = p.x / (c * sx) + dx * n, p.y / (c * sy) + dy * n
        ix, iy = np.floor(fx).astype(int), np.floor(fy).astype(int)
        tx, ty = smooth(fx - ix), smooth(fy - iy)
        v = lambda j, i: r[(iy + j) % n, (ix + i) % n]  # noqa: E731, B023
        out = out + amp * ((v(0, 0) * (1 - tx) + v(0, 1) * tx) * (1 - ty) + (v(1, 0) * (1 - tx) + v(1, 1) * tx) * ty)
        tot += amp
        amp *= 0.5
    return out / tot


def soft(m, r):
    return ndi.gaussian_filter(np.asarray(m, float), r * FINE)


def border(p, mat, line, corner, w=0.42):
    """A raised edge with a piece in every corner."""
    edge = ~p.rect(w, w, W - w, H - w)
    p.shade(np.clip(soft(edge, 0.35) * 1.4, 0, 1) * ~edge, 0.5)
    p.relief(edge, mat, 0.58, 0.2, line=0.4, drop=0)
    p.relief(p.rect(w + 0.18, w + 0.18, W - w - 0.18, H - w - 0.18) & ~p.rect(w + 0.30, w + 0.30, W - w - 0.30, H - w - 0.30), mat, 0.7, 0.06, drop=0)
    for sx in (0, 1):
        for sy in (0, 1):
            pts = [(x if sx == 0 else W - x, y if sy == 0 else H - y) for x, y in corner]
            p.relief(p.poly(pts), mat, 0.62, 0.18, line=line, drop=0.5)


# ───────────────────────────── Sezon 1: Peleryna Feniksa ─────────────────────────────
def great_phoenix(p, cx, cy, s, t):
    """A phoenix seen from the front, its wings beating slowly, its feathers burning."""
    flap = math.sin(TAU * t)
    for side in (-1, 1):
        # the arm of the wing: shoulder, elbow, wrist, point – the whole of it goes up and down
        lift = 1 + 0.10 * flap
        arm = spline([(0.03, -0.05), (0.13, -0.19 * lift), (0.25, -0.33 * lift), (0.36, -0.42 * lift), (0.45, -0.44 * lift)], n=12)
        at = lambda f: arm[int(round(f * (len(arm) - 1)))]  # noqa: E731, B023
        for row, (n, ln0, ln1, wd, v0, v1, off) in enumerate(((11, 0.30, 0.56, 0.105, 0.84, 0.08, 0.02), (10, 0.20, 0.34, 0.098, 0.95, 0.40, 0.0), (10, 0.12, 0.18, 0.088, 1.0, 0.68, -0.012))):
            for i in range(n):          # from the point inwards: the inner ones lie on top
                f = 1 - i / (n - 1)     # 1 = the point of the wing
                ax, ay = at(f)
                ang = math.radians(94 - 134 * f ** 1.3 - 10 * flap * f)
                L = ln0 + (ln1 - ln0) * math.sin(min(1, f * 1.15) * math.pi / 2)
                bx, by = cx + side * ax * s, cy + (ay + off) * s
                tx, ty = bx + side * math.cos(ang) * L * s, by + math.sin(ang) * L * s
                K.feather(p, (bx, by), (tx, ty), wd * s, PLUME, bend=0.10 * side, v0=v0, v1=v1, line=0.6, lit=FIRE if row < 2 else None, shaft='#ffe9a8', t=t, phase=f * 0.8 + row * 0.2, drop=0.45, barbs=0.09, blunt=0.5 if row == 2 else 0.0)
        m = p.line([(cx + side * x * s, cy + y * s) for x, y in arm], 0.085 * s, 0.045 * s)
        p.relief(m, GOLD, 0.62, 0.3, line=0.5)
        for f in (0.30, 0.62):
            x, y = at(f)
            p.relief(p.ell(cx + side * x * s, cy + y * s, 0.036 * s), GOLD, 0.8, 0.3, line=0.5)
    # the tail: five long plumes with an eye on every end
    for dx, ln in ((-0.40, 0.66), (0.40, 0.66), (-0.21, 0.80), (0.21, 0.80), (0, 0.92)):
        sway = 0.035 * math.sin(TAU * (t + dx))
        tip = (cx + (dx + sway) * s, cy + (0.12 + ln) * s)
        K.feather(p, (cx + dx * 0.12 * s, cy + 0.12 * s), tip, 0.13 * s, PLUME, bend=-dx * 0.32, v0=0.95, v1=0.26, line=0.6, lit=FIRE, t=t, phase=abs(dx), drop=0.5)
        e = (tip[0] - dx * 0.03 * s, tip[1] - 0.10 * s)
        p.relief(p.ell(*e, 0.056 * s, 0.08 * s), GOLD, 0.55, 0.2, line=0.6)
        p.put(p.ell(*e, 0.036 * s, 0.054 * s), '#5a0c0c')
        p.light(p.ell(*e, 0.020 * s, 0.032 * s), FIRE, 0.8, halo=0.5)
    body = p.poly([(cx + x * s, cy + y * s) for x, y in spline([(0, -0.26), (0.10, -0.12), (0.115, 0.06), (0.05, 0.22), (0, 0.27), (-0.05, 0.22), (-0.115, 0.06), (-0.10, -0.12)], closed=True, n=6)])
    p.relief(body, PLUME, 0.72, 0.5, line=0.5, tex=(p.noise(0.4, 3, 2) - 0.5) * 0.18)
    for r in range(5):
        for q in range(-1, 2):
            x, y = cx + (q + (0.5 if r % 2 else 0)) * 0.06 * s, cy + (-0.10 + r * 0.065) * s
            K.feather(p, (x, y - 0.02 * s), (x, y + 0.075 * s), 0.07 * s, PLUME, v0=1.0, v1=0.72, line=0.4, blunt=0.8, barbs=0.03, drop=0.35)
    neck = p.poly([(cx + x * s, cy + y * s) for x, y in spline([(-0.085, -0.10), (-0.06, -0.20), (-0.05, -0.30), (0.05, -0.30), (0.06, -0.20), (0.085, -0.10), (0, -0.02)], closed=True, n=6)])
    p.relief(neck, PLUME, 0.80, 0.4, line=0.4)
    for r in range(4):
        for q in (-1, 0, 1):
            K.feather(p, (cx + (q * 0.045 + (0.02 if r % 2 else 0)) * s, cy + (-0.27 + r * 0.05) * s), (cx + (q * 0.05 + (0.02 if r % 2 else 0)) * s, cy + (-0.19 + r * 0.05) * s), 0.06 * s, PLUME, v0=1.0, v1=0.74, line=0.4, blunt=0.8, barbs=0.03, drop=0.35)
    head = p.poly([(cx + x * s, cy + y * s) for x, y in spline([(-0.055, -0.25), (-0.075, -0.33), (-0.03, -0.41), (0.05, -0.40), (0.085, -0.33), (0.05, -0.22)], closed=True, n=6)])
    p.relief(head, PLUME, 0.86, 0.4, line=0.5)
    p.relief(p.poly([(cx + x * s, cy + y * s) for x, y in ((0.06, -0.365), (0.185, -0.325), (0.15, -0.295), (0.06, -0.30))]), GOLD, 0.72, 0.2, line=0.5)
    p.light(p.ell(cx + 0.035 * s, cy - 0.35 * s, 0.018 * s), ramp('#ffffff', '#ffffff'), 0.9, halo=0.8, halo_col='#ffd27a')
    for i, (dx, dy) in enumerate(((-0.10, -0.20), (-0.04, -0.235), (0.03, -0.215))):
        K.feather(p, (cx - 0.01 * s, cy - 0.385 * s), (cx + (dx - 0.03 * flap) * s, cy + (-0.385 + dy) * s), 0.05 * s, PLUME, v0=0.9, v1=1.0, line=0.4, lit=FIRE, t=t, phase=i * 0.2, barbs=0.03)
    hot = p.ell(cx, cy + 0.0 * s, 0.045 * s, 0.075 * s)
    p.light(hot, FIRE, 0.95, halo=0.9)
    add(p, soft(hot, 0.5) * 2.2, '#ffb040', 0.6 + 0.2 * math.sin(TAU * 2 * t))


def phoenix(t):
    K.Pic.tint = (1.0, 1.35, 1.7)
    p = canvas(601)
    sky(p, (0, '#140a12'), (0.42, '#3a0f12'), (0.72, '#7a1f0c'), (1, '#d8520e'))
    smoke = cloud(p, 3.2, 3, dy=t / 1.0 * 1.0 / 1, oct_=4)
    p.rgb *= (0.55 + 0.75 * smoke)[..., None]
    r = np.hypot((p.x - 5) / 5.4, (p.y - 5.6) / 6.0)
    add(p, np.clip(1 - r, 0, 1) ** 1.6 * (0.55 + 0.12 * math.sin(TAU * t)), '#ff7a1c')
    # rays behind the bird
    a = np.arctan2(p.y - 5.6, p.x - 5)
    rays = np.clip(np.sin(a * 11 + TAU * t) * 0.5 + np.sin(a * 7 - TAU * t) * 0.5, 0, 1)
    add(p, rays * np.clip(1.15 - r, 0, 1) * np.clip(r * 2, 0, 1) * 0.35, '#ffb84a')
    great_phoenix(p, 5.0, 6.1, 7.7, t)
    # the forge's fire at the hem: tongues that climb, in steps like the game's own fire
    n = cloud(p, 1.7, 9, dy=t, oct_=3, sy=1.7) * 0.72 + cloud(p, 0.9, 10, dy=2 * t % 1 + 0.0, oct_=2, sy=1.5) * 0.28
    tongue = 0.5 + 0.5 * np.sin(p.x * 2.9 + 0.8 * np.sin(TAU * t) + 1.2)
    heat = (p.y - 11.2) / 4.8 * 1.05 + (n - 0.5) * 1.5 + tongue * 0.26 - 0.18
    m = heat > 0.16
    p.light(m, FIRE, np.clip((heat - 0.16) * 0.95, 0, 0.999), alpha=np.clip((heat - 0.16) * 6, 0, 1), dither=0.2)
    add(p, soft(m, 0.8) * 0.5, '#ff8a2a', 0.6)
    for i in range(26):   # embers
        rr = np.random.RandomState(700 + i)
        ph, x0, sp, sz = rr.uniform(), rr.uniform(0.6, 9.4), 1 + rr.randint(2), rr.uniform(0.05, 0.12)
        q = (ph + t * sp) % 1
        x, y = x0 + 0.5 * math.sin(TAU * (q * 1.5 + ph)), 15.4 - q * 14.6
        v = math.sin(q * math.pi)
        e = p.ell(x, y, sz * (0.5 + v), sz * (0.7 + 1.2 * v))
        p.light(e, FIRE, 0.45 + 0.5 * v, alpha=0.9 * v + 0.1)
        add(p, soft(e, 0.16) * 1.6 * v, '#ff9a30', 0.8)
    border(p, GOLD, 0.45, [(0, 0), (2.5, 0), (1.9, 0.55), (1.25, 0.62), (0.95, 0.95), (0.62, 1.25), (0.55, 1.9), (0, 2.5)])
    for sx in (0.62, 9.38):
        for sy in (0.62, 15.38):
            p.light(p.ell(sx, sy, 0.24), LAVA, 0.75, halo=0.6)
    return p


# ───────────────────────────── Sezon 2: Peleryna Zorzy ─────────────────────────────
def aurora(t):
    K.Pic.tint = (1.5, 1.15, 0.9)
    p = canvas(611)
    sky(p, (0, '#050a26'), (0.40, '#0c1a4a'), (0.70, '#1e2f78'), (0.84, '#4a4aa4'), (1, '#8a6ec4'))
    rr = np.random.RandomState(5)
    for i in range(70):
        x, y, ph, sz = rr.uniform(0.3, 9.7), rr.uniform(0.3, 9.5), rr.uniform(), rr.uniform(0.03, 0.07)
        v = 0.45 + 0.55 * math.sin(TAU * (t * (1 + i % 2) + ph)) ** 2
        p.light(p.ell(x, y, sz), ramp('#8fb4ff', '#ffffff'), v, alpha=v)
        if i % 14 == 0:
            K.star_pic(p, x, y, 0.42 * (0.5 + 0.5 * v), ramp('#8fc8ff', '#ffffff'), thin=0.12)
    # three curtains of light, one behind the other
    for j, (base, amp, lo, hi, ph, al) in enumerate(((3.6, 0.9, '#5a2cff', '#c08aff', 0.0, 0.75), (2.4, 0.8, '#ff4aa0', '#ffb0da', 0.4, 0.55), (5.2, 1.0, '#10e08c', '#a8ffdc', 0.75, 1.0))):
        crest = base + amp * np.sin(TAU * (p.x / 10 * 1.0 + t + ph)) + 0.42 * np.sin(TAU * (p.x / 10 * 2.6 - t + ph * 2))
        d = p.y - crest
        fold = 0.52 + 0.48 * np.sin(p.x * 3.4 + 1.9 * np.sin(TAU * (p.x / 10 + t + ph)) + j)
        fine = 0.75 + 0.25 * np.sin(p.x * 13 + 3 * np.sin(TAU * (t + p.x / 7)))
        up = np.where(d > 0, np.exp(-d * 1.5), np.exp(d * (0.42 + 0.18 * fold)))   # sharp below, rays rising far above
        f = up * (0.30 + 0.70 * fold) * fine * al
        add(p, f * 0.95, lo)
        add(p, np.clip(f - 0.36, 0, 1) * 1.25, hi)
    # mountains of ice; the lights lie on them
    for j, (y0, amp, col, seed) in enumerate(((11.6, 1.7, ('#1c2c70', '#2c4692', '#5a7ac8', '#a8c8f4'), 3), (13.0, 1.5, ('#0c1840', '#16285e', '#2c4a8e', '#7ab0e6'), 8))):
        r = np.random.RandomState(seed)
        xs = np.linspace(-0.6, 10.6, 9)
        ys = [y0 + amp * (0.55 if i % 2 else -0.75) * r.uniform(0.6, 1.2) for i in range(9)]
        m = p.poly([(-1, 17), *zip(xs, ys), (11, 17)])
        up = np.interp(p.x, xs, ys)
        way = np.interp(p.x, xs, np.gradient(ys, xs))
        facet = np.where(np.sin(p.x * 5.2 + p.y * 3.1) * np.cos(p.x * 2.4 - p.y * 4.4) > 0.1, 0.1, -0.08)
        mat = ramp(*col)
        p.fill(m, mat, 0.42 + np.where(way < 0, 0.24, -0.12) + facet - (p.y - up) * 0.08, 0.2)
        p.fill(m & (p.y - up < 0.34 + 0.16 * np.sin(p.x * 9)), SNOW, 0.75 + np.where(way < 0, 0.2, -0.15), 0.2)
        add(p, m * np.clip(1 - (p.y - up) / 1.6, 0, 1) * 0.35, '#5affc0', 0.7)
    # the heart in the ice
    beat = 1 + 0.07 * max(0, math.sin(TAU * 2 * t)) ** 2
    cx, cy = 5.0, 12.0
    glow = np.clip(1 - np.hypot((p.x - cx) / 3.6, (p.y - cy) / 3.4), 0, 1) ** 1.7
    add(p, glow * (0.7 * beat), '#ff5fae')
    for i, (a, ln, w) in enumerate(((-90, 3.1, 0.95), (-55, 2.7, 0.8), (-125, 2.7, 0.8), (-24, 2.4, 0.72), (-156, 2.4, 0.72), (18, 2.0, 0.6), (162, 2.0, 0.6), (54, 1.8, 0.55), (126, 1.8, 0.55), (90, 2.0, 0.6))):
        b = (cx + math.cos(math.radians(a)) * 0.9, cy + math.sin(math.radians(a)) * 0.9)
        e = (cx + math.cos(math.radians(a)) * ln, cy + math.sin(math.radians(a)) * ln)
        dx, dy = (e[0] - b[0]) / 1, (e[1] - b[1]) / 1
        L = math.hypot(dx, dy)
        nx, ny = -dy / L * w / 2, dx / L * w / 2
        K.shard(p, [(b[0] - nx * 0.7, b[1] - ny * 0.7), (b[0] + dx * 0.55 - nx, b[1] + dy * 0.55 - ny), e, (b[0] + dx * 0.55 + nx, b[1] + dy * 0.55 + ny), (b[0] + nx * 0.7, b[1] + ny * 0.7)], K.blend(ICE, VIOLET, 0.25 if i % 2 else 0.0), (b, e), v=0.56, line=0.5, drop=0.4)
    h = p.poly(K.heart_pts(cx, cy + 0.05, 2.9 * beat))
    p.relief(p.grow(h, 3), SILVER, 0.62, 0.2, line=0.5, drop=0.6)
    K.gem_pic(p, h, PINK, 0.52, lit=True)
    K.star_pic(p, cx - 0.62, cy - 0.62, 0.62, ramp('#ffd8ea', '#ffffff'), thin=0.12)
    add(p, soft(h, 0.6) * 1.1, '#ff7ac0', 0.55 * beat)
    for i in range(34):   # snow
        r2 = np.random.RandomState(900 + i)
        ph, x0, sz = r2.uniform(), r2.uniform(0.4, 9.6), r2.uniform(0.05, 0.13)
        q = (ph + t * (1 + i % 2)) % 1
        x, y = x0 + 0.35 * math.sin(TAU * (q * 2 + ph)), -0.3 + q * 16.6
        if i % 9 == 0:
            p.light(snowflake(p, x, y, 0.42, 0.09, twigs=1), ramp('#dff4ff', '#ffffff'), 0.9)
        else:
            p.light(p.ell(x, y, sz), ramp('#cfe8ff', '#ffffff'), 0.9, alpha=0.9)
    border(p, SILVER, 0.45, [(0, 0), (2.6, 0), (2.0, 0.5), (1.5, 0.5), (1.15, 1.15), (0.5, 1.5), (0.5, 2.0), (0, 2.6)])
    for i, x in enumerate(np.arange(1.1, 9.4, 0.56)):   # icicles under the upper edge
        ln = (0.5, 0.95, 0.65, 1.25, 0.6, 0.85)[i % 6]
        K.shard(p, [(x - 0.17, 0.36), (x + 0.17, 0.36), (x, 0.42 + ln)], ICE, ((x, 0.36), (x, 0.42 + ln)), v=0.72, line=0.3, drop=0.4)
    for sx in (0.62, 9.38):
        for sy in (0.62, 15.38):
            K.gem_pic(p, p.ell(sx, sy, 0.27), PINK, 0.6, lit=True, halo=0.4)
    return p


# ───────────────────────────── Sezon 3: Peleryna Otchłani ─────────────────────────────
def tentacle(p, pts, w0, w1, t, ph, side):
    """An arm of the kraken: dark violet, its suckers pale and faintly lit."""
    pts = [(x + 0.16 * math.sin(TAU * (t + ph) + i * 0.9) * i / len(pts) * 1.6, y + 0.10 * math.cos(TAU * (t + ph) + i * 0.8)) for i, (x, y) in enumerate(pts)]
    path = spline(pts, n=10)
    m = p.line(path, w0, w1)
    p.shade(np.clip(soft(p.shift(m, 3, 4), 0.12), 0, 1) * ~m, 0.5)
    s, d, ln = K.along(p, m, path)
    half = (w0 + (w1 - w0) * s) / 2
    f = d / np.maximum(half, 0.05) * side
    val = 0.50 - 0.30 * f + 0.10 * np.sin(s * ln * 6)
    p.fill(m, K.blend(VIOL, ABYSS, 0.25), val, 0.25)
    p.fill(m & (f > 0.35), K.blend(CORAL, VIOL, 0.45), 0.62 - 0.2 * f, 0.2)
    k = s * ln / 0.46
    suck = m & (np.hypot((k % 1 - 0.5) * 0.46, (f - 0.62) * half) < np.minimum(0.15, half * 0.36))
    p.fill(suck, PEARL, 0.62, 0.2)
    p.light(m & (np.hypot((k % 1 - 0.5) * 0.46, (f - 0.62) * half) < np.minimum(0.06, half * 0.16)), BIO, 0.6)
    rim = m & (f < -0.72)
    p.light(rim, BIO, 0.35 + 0.3 * np.sin(TAU * (s - t)), alpha=0.55)


def abyss(t):
    K.Pic.tint = (1.2, 1.08, 1.0)
    p = canvas(621)
    sky(p, (0, '#2a9cc0'), (0.16, '#14689c'), (0.42, '#0a3468'), (0.72, '#06163c'), (1, '#03081e'))
    # light falling in from above, playing
    a = (p.x - 5.6) / (p.y + 3.4)
    beam = np.clip(np.sin(a * 21 + 1.3 * math.sin(TAU * t)) * 0.6 + np.sin(a * 34 - TAU * t) * 0.4, 0, 1)
    add(p, beam * np.clip(1 - p.y / 10.5, 0, 1) ** 1.3 * 0.62, '#9af0ff')
    ca = np.abs(np.sin(cloud(p, 2.2, 4, oct_=2) * 9 + TAU * t) * np.cos(cloud(p, 2.6, 6, oct_=2) * 9 - TAU * t))
    add(p, (ca < 0.09) * np.clip(1 - p.y / 4.2, 0, 1) * 0.7, '#d8fbff')
    p.rgb *= (0.82 + 0.36 * cloud(p, 3.4, 8, dx=t, oct_=3))[..., None]
    # a shoal far off
    for i in range(16):
        r = np.random.RandomState(40 + i)
        x = (r.uniform(0, 12) + 12 * t * (1 if i % 2 else 1)) % 12 - 1
        y = 2.0 + r.uniform(0, 2.0) + 0.12 * math.sin(TAU * (2 * t + r.uniform()))
        p.put(p.ell(x, y, 0.20, 0.075) | p.poly([(x - 0.17, y), (x - 0.33, y - 0.09), (x - 0.33, y + 0.09)]), '#0c4a74', 0.85)
    # the eyes in the dark, that open and look
    op = 0.62 + 0.38 * smooth(0.5 + 0.9 * math.sin(TAU * t))
    dark = np.clip(1 - np.hypot((p.x - 5) / 4.9, (p.y - 13.6) / 4.6), 0, 1)
    head = p.poly(spline([(2.2, 16.5), (2.0, 13.4), (2.9, 11.0), (5.0, 9.9), (7.1, 11.0), (8.0, 13.4), (7.8, 16.5)], n=8))
    p.fill(head, K.blend(VIOL, ABYSS, 0.35), 0.30 + 0.28 * np.clip(1 - np.hypot(p.x - 3.9, p.y - 11.2) / 3.4, 0, 1) + (cloud(p, 0.9, 12, oct_=3) - 0.5) * 0.34, 0.25)
    p.light(p.edge(head, 2) & (p.y < 13.5), BIO, 0.36, alpha=0.6)
    for i, (x, y, r) in enumerate(((3.3, 11.4, 0.2), (4.1, 10.7, 0.15), (6.4, 11.0, 0.18), (5.2, 10.5, 0.12), (7.0, 12.0, 0.14), (3.0, 12.5, 0.13))):
        p.light(p.ell(x, y, r), BIO, 0.35 + 0.35 * math.sin(TAU * (t + i * 0.17)), halo=0.5)
    for sx in (-1, 1):
        cx, cy = 5 + sx * 1.35, 12.7
        lid = p.ell(cx, cy, 0.92, 0.62 * op, sx * 14)
        p.shade(np.clip(soft(lid, 0.4) * 1.5, 0, 1), 0.4)
        p.light(lid, ramp('#8a2a04', '#e0700c', '#ffb42a', '#ffe68a'), 0.95 - np.hypot(p.x - cx, p.y - cy) * 0.8)
        px_ = cx + 0.16 * math.sin(TAU * t)
        p.put(p.ell(px_, cy, 0.17, 0.52 * op) & lid, '#120404')
        p.light(p.ell(px_ - 0.22, cy - 0.2 * op, 0.09), ramp('#ffffff', '#ffffff'), 0.9)
        add(p, soft(lid, 0.55) * 1.2, '#ffa030', 0.7)
    # its arms, rising on both sides and curling over
    tentacle(p, [(1.8, 16.6), (0.9, 14.2), (1.5, 11.6), (0.9, 9.0), (1.7, 7.4), (2.7, 7.9), (2.4, 8.8)], 1.5, 0.24, t, 0.0, 1)
    tentacle(p, [(8.2, 16.6), (9.2, 14.4), (8.5, 12.0), (9.2, 9.6), (8.5, 8.1), (7.5, 8.6), (7.9, 9.5)], 1.5, 0.24, t, 0.45, -1)
    tentacle(p, [(3.2, 17.0), (2.7, 15.2), (3.6, 14.3), (4.5, 14.7), (4.3, 15.4)], 1.05, 0.22, t, 0.7, 1)
    tentacle(p, [(6.8, 17.0), (7.4, 15.3), (6.5, 14.5), (5.6, 14.9), (5.8, 15.6)], 1.05, 0.22, t, 0.2, -1)
    # a manta gliding through the light
    mx, my, up = 5.0 + 0.45 * math.sin(TAU * t), 5.5 + 0.25 * math.cos(TAU * t), math.sin(TAU * 2 * t)
    body = []
    for sx in (1, -1):
        w = [(0.0, -0.95), (0.8, -0.75), (1.7, -0.35 - 0.3 * up), (2.9, 0.15 - 0.55 * up), (2.0, 0.35 - 0.2 * up), (1.0, 0.75), (0.0, 1.05)]
        body.append([(mx + sx * x, my + y) for x, y in spline(w, n=6)])
    m = p.poly(body[0], body[1])
    p.shade(np.clip(soft(p.shift(m, 0, 14), 0.3), 0, 1) * ~m, 0.62)
    p.fill(m, MANTA, 0.52 - 0.16 * np.abs(p.x - mx) / 2.9 + 0.13 * np.sin((p.x - mx) * 4 + (p.y - my) * 3), 0.25)
    for sx in (-1, 1):
        p.relief(p.line([(mx + sx * 0.35, my - 0.85), (mx + sx * 0.5, my - 1.25)], 0.2, 0.12), MANTA, 0.55, 0.1, line=0.3, drop=0)
        for i in range(5):
            x, y = mx + sx * (0.45 + i * 0.44), my + 0.05 - 0.10 * i * (0.4 + up * 0.6) * 0.8
            p.light(p.ell(x, y, 0.13 - 0.013 * i), BIO, 0.5 + 0.45 * math.sin(TAU * (t - i * 0.12)), halo=0.6)
    p.light(p.edge(m, 1) & (p.y > my - 0.2), BIO, 0.5, alpha=0.85)
    tail = p.line(spline([(mx, my + 0.9), (mx + 0.15 * math.sin(TAU * t), my + 1.9), (mx + 0.35 * math.sin(TAU * t + 1), my + 3.0)], n=6), 0.16, 0.05)
    p.fill(tail, MANTA, 0.5)
    # two small jellies, bubbles
    for i, (x0, y0, sz) in enumerate(((1.7, 5.0, 0.62), (8.3, 6.6, 0.5))):
        y = y0 + 0.25 * math.sin(TAU * (t + i * 0.5))
        b = p.poly([(x0 + math.cos(a_) * sz, y + (math.sin(a_) * sz * (1.0 if math.sin(a_) < 0 else 0.3))) for a_ in np.linspace(0, TAU, 40)])
        for q in range(5):
            x = x0 + (q - 2) * sz * 0.36
            p.light(p.line([(x, y), (x + 0.12 * math.sin(TAU * t + q), y + sz * 1.2), (x + 0.16 * math.sin(TAU * t + q + 1), y + sz * 2.3)], 0.09, 0.04), JELLY, 0.6, alpha=0.8)
        p.light(b, JELLY, 0.85 - (p.y - y + sz) / sz * 0.35, alpha=0.88)
        add(p, soft(b, 0.4) * 1.0, '#a884f0', 0.8)
    for i in range(24):
        r = np.random.RandomState(1200 + i)
        ph, x0, rad = r.uniform(), r.uniform(0.7, 9.3), r.uniform(0.08, 0.24)
        q = (ph + t) % 1
        x, y = x0 + 0.25 * math.sin(TAU * (2 * q + ph)), 16.2 - q * 16.4
        d = np.hypot(p.x - x, p.y - y) / rad
        p.light((d < 1) & (d > 0.70), BIO, 0.72, alpha=0.85)
        p.light(p.ell(x - rad * 0.35, y - rad * 0.4, rad * 0.24), ramp('#ffffff', '#ffffff'), 0.9)
    border(p, OLDGOLD, 0.45, [(0, 0), (2.6, 0), (2.3, 0.5), (1.7, 0.42), (1.35, 0.85), (1.05, 1.05), (0.85, 1.35), (0.42, 1.7), (0.5, 2.3), (0, 2.6)])
    for sx in (0.66, 9.34):
        for sy in (0.66, 15.34):
            p.relief(p.ell(sx, sy, 0.34), PEARL, 0.72, 0.34, line=0.4)
    return p


# id: (Polish name, English name, painter, trim, older clients show, season)
CAPES = {
    's1phoenix': ('Peleryna Feniksa', 'Phoenix cape', phoenix, (226, 160, 52), 'ember', 1),
    's2aurora': ('Peleryna Zorzy', 'Aurora cape', aurora, (196, 214, 244), 'frost', 2),
    's3tide': ('Peleryna Otchłani', 'Cape of the abyss', abyss, (214, 176, 72), 'frost', 3),
}


def face(cid, t):
    p = CAPES[cid][2](t)
    return Image.fromarray(np.clip(p.rgb, 0, 255).round().astype(np.uint8), 'RGB').resize((W * S, H * S), Image.LANCZOS).convert('RGBA')


def strip(cid):
    """FRAMES cape layouts of 512 × 256, one under the other."""
    import gen_capes2
    out = Image.new('RGBA', (64 * S, 32 * S * FRAMES), (0, 0, 0, 0))
    for f in range(FRAMES):
        out.paste(gen_capes2.layout(face(cid, f / FRAMES), CAPES[cid][3], S, 1), (0, 32 * S * f))
    return out


if __name__ == '__main__':
    n = int(sys.argv[2]) if len(sys.argv) > 2 else 4
    ids = sys.argv[3:] or list(CAPES)
    im = Image.new('RGB', (n * 330, len(ids) * 522), (40, 40, 44))
    for j, c in enumerate(ids):
        for i in range(n):
            im.paste(face(c, i / n).convert('RGB').resize((320, 512), Image.NEAREST), (i * 330 + 5, j * 522 + 5))
    im.save(sys.argv[1])
