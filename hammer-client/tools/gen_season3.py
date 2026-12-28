"""Season 3, March: „Królestwo Głębin” – Poseidon's court at the bottom of the sea: scales that turn from teal to violet, old gold,
coral and pearls, and the lights the creatures of the deep carry themselves. (gen_season.py puts these where they belong.)"""
import math

import numpy as np

import gen_season1 as S1
import season_kit as K
from season_kit import hexc, ramp, smooth, spline

box = part = lit = flames = glint = spike = Wing = None  # from gen_season, see _bind()

ABYSS = ramp('#030a1c', '#071936', '#0d2d52', '#15486f', '#22698c', '#4297ae', '#8edadb')
SCALE = ramp('#04222e', '#083b48', '#0c5c66', '#168884', '#30c0a4', '#80ecc8', '#e2fff2')
VIOL = ramp('#150b36', '#2a195c', '#482b88', '#6e4aba', '#a07ee2', '#d6c0ff')
GOLD = ramp('#33220a', '#604310', '#94701e', '#c69c38', '#ebcd62', '#fdeb9c', '#fffde4')
PEARL = ramp('#746e9c', '#a29cc2', '#cec6e0', '#eee6f4', '#fffaf6', '#ffffff')
CORAL = ramp('#4a0c28', '#8a1a38', '#cc3a4a', '#ff6a5c', '#ff9c82', '#ffd2b4')
BRASS = ramp('#2e150a', '#5a2d10', '#90501e', '#c4803a', '#ebb058', '#ffde98')
MANTA = ramp('#050d20', '#0b1c3a', '#132f5a', '#1d4778', '#2e669c', '#4c90be', '#92cfe6')
BELLY = ramp('#4a6a88', '#6a8ca6', '#8fb0c2', '#b4d2da', '#d6ecee', '#f4ffff')
BIO = ramp('#0a5a9a', '#0a9ed6', '#24e0f4', '#92f8ff', '#ecffff')
RUBBER = ramp('#060a12', '#0e1622', '#1a2636', '#2c3e52', '#4a627a')
FOAM = ramp('#0c4a80', '#1a86b8', '#4cc6e0', '#a4f0f4', '#ffffff')

WING_EDGES = (0, 6, 12, 18, 24.5, 31)
GROUND = S1.GROUND
sides, _w, _g = S1.sides, S1._w, S1._g


def _bind():
    global box, part, lit, flames, glint, spike, Wing
    box, part, lit, flames, glint, spike, Wing = S1.box, S1.part, S1.lit, S1.flames, S1.glint, S1.spike, S1.Wing


# ───────────────────────────── drawings used more than once ─────────────────────────────
def scales(p, m, size=1.5, v=0.5, seed=0, a=SCALE, b=VIOL, turn_=None, glow=0.0, t=0.0):
    """Overlapping scales, each with a dark edge and a bright one; the colour turns from a to b where `turn_` (0…1) says."""
    w = size * p.k
    n = max(1, round(p.W / w)) if p.wrap else int(p.W / w) + 2
    w = p.W / n if p.wrap else w
    h = max(2, round(w * 0.62))
    X, Y = np.meshgrid(np.arange(p.W) + 0.5, np.arange(p.H) + 0.5)
    val, own = np.full((p.H, p.W), 0.05), np.zeros((p.H, p.W))
    r = np.random.RandomState(seed * 7 + 3)
    if turn_ is None:
        turn_ = p.noise(5.0, seed + 3, 2)
    rows_ = int(p.H / h) + 3
    for j in range(rows_, -2, -1):       # from below upwards: every row hangs over the one under it
        top = j * h - h
        for i in range(-1, n + 1):
            cx = (i + (0.5 if j % 2 else 0.0)) * w
            dx = X - cx
            if p.wrap:
                dx = (dx + p.W / 2) % p.W - p.W / 2
            dy = Y - top
            e = (dx / (w / 2)) ** 2 + (np.maximum(0, dy - h) / (h * 1.05)) ** 2
            here = (e <= 1.0) & (dy >= 0)
            if not here.any():
                continue
            u = r.uniform()
            rim = e > 0.62
            val = np.where(here, v - 0.10 + 0.10 * np.clip(dy / (2 * h), 0, 1) - 0.10 * dx / w + (u - 0.5) * 0.12, val)
            val = np.where(here & rim & (dy > h * 0.8), v + 0.17 - 0.22 * dx / w, val)
            val = np.where(here & (e > 0.86), v - 0.34, val)
            own = np.where(here, u, own)
    th = np.clip(turn_ + (own - 0.5) * 0.22, 0, 1)[..., None]
    p._over(m, p.colours(a, val, 0.2) * (1 - th) + p.colours(b, val, 0.2) * th, 1.0)
    p.g[m, 3] = 0
    if glow:
        p.light(m & (own > 1 - glow) & (val > v - 0.1) & (val < v + 0.14), BIO, 0.5 + 0.35 * np.sin(math.tau * (t + own * 9)), halo=0.3)


def arches(p, y, high, per=1.6, mat=GOLD, v=0.66, down_=True):
    """An edge of little shells side by side."""
    n = max(1, round(p.w / per))
    for i in range(n + 1):
        x = (i + 0.5) * p.w / n
        c = p.ell(x, y, p.w / n * 0.47, high)
        p.relief(c & ((p.y > y) if down_ else (p.y < y)), mat, v, 0.3, line=0.55, drop=0.5)


def ball(at, d, tex):
    """A round thing out of four blocks – a small one out of two (there are many of them, and every block costs a little)."""
    out = []
    for x, y, z in ((1.0, 0.58, 0.58), (0.58, 1.0, 0.58), (0.58, 0.58, 1.0), (0.82, 0.82, 0.82)) if d >= 1.6 else ((1.0, 0.66, 0.84), (0.66, 1.0, 0.84)):
        w, h, q = (round(v * d, 3) for v in (x, y, z))
        out.append(box((round(at[0] - w / 2, 4), round(at[1] - h / 2, 4), round(at[2] - q / 2, 4)), (w, h, q), tex))
    return out


def pearl_tex(s, tex, v=0.62, mat=PEARL, lit_=False):
    def fn(w, h, f):
        p = s.pic(w, h, seed=5)
        d = np.hypot(p.x / w - 0.32, p.y / h - 0.30)
        val = v + 0.36 - d * 0.62 + K.FACE_LIGHT[f] * 0.8
        (p.light if lit_ else p.fill)(p.all, mat, val)
        if sides(f) and not lit_:   # a breath of pink and green, as mother-of-pearl has it
            q = np.clip(np.sin((p.x + p.y) * 2.2), 0, 1) * 0.20
            p.rgb = p.rgb * (1 - q[..., None]) + np.array([255, 190, 214]) * q[..., None]
        return p
    s.box(tex, all=fn)


def coral(bone, at, k, tex, rot=(0, 0, 0), **more):
    """A little tree of coral, k times its size of four pixels, standing up from `at`."""
    b = [box((-0.55, -3.4, -0.55), (1.1, 3.6, 1.1), tex + '0'), box((-0.4, -5.2, -0.4), (0.8, 1.8, 0.8), tex + '1'),
         box((-1.9, -2.5, -0.35), (1.5, 0.7, 0.7), tex + '2'), box((-1.95, -4.3, -0.35), (0.7, 1.9, 0.7), tex + '1'),
         box((0.4, -3.2, -0.3), (1.4, 0.65, 0.65), tex + '2'), box((1.2, -5.0, -0.32), (0.65, 1.9, 0.65), tex + '1'),
         box((-0.3, -4.0, 0.4), (0.65, 0.65, 1.2), tex + '2'), box((-0.3, -5.4, 1.0), (0.65, 1.6, 0.65), tex + '1')]
    if k < 0.75:       # (a small one: without the branch that comes forward)
        b = b[:6]
    return {'bone': bone, 'pivot': list(at), 'rot': list(rot), 'scale': k, 'boxes': b, **more}


def coral_tex(s, tex, mat=CORAL, v=0.5, tips=True):
    for i in range(3):
        def then(q, f, i=i):
            r = np.random.RandomState(7 + i)
            for _ in range(int(q.w * q.h * 1.6)):
                q.fill(q.ell(r.uniform(0, q.w), r.uniform(0, q.h), 0.2), mat, 0.92, 0)
            if tips and i == 1:
                q.fill(q.y < 0.42, mat, 0.97, 0)
        s.box(f'{tex}{i}', all=K.plate(mat, 0.35, v + 0.06 * i, seed=11 + i, line=0.35, tex=0.14, then=then))


def shell_rib(w, h, seed=0, a=CORAL, b=PEARL, v=0.55):
    """One rib of a scallop: from a deep colour at its root to pearl at its edge, with bands."""
    def fn(ww, hh, f):
        q = K.Pic(ww, hh, 4, seed=seed)
        up = 1 - q.y / hh if hh > ww * 0.4 else np.full_like(q.y, 0.9)
        prof = np.cos((q.x / ww - 0.44) * math.pi * 0.95) if ww > 0.6 else np.ones_like(q.x)
        val = v - 0.12 + 0.34 * prof + K.FACE_LIGHT[f] - np.where((up * 5.2 % 1) < 0.16, 0.16, 0)
        c = q.colours(a, val, 0.35) * (1 - smooth(up * 1.25 - 0.1))[..., None] + q.colours(b, val + 0.12, 0.35) * smooth(up * 1.25 - 0.1)[..., None]
        q._over(q.all, c, 1.0)
        if hh > ww * 0.4:
            q._over(q.edge_all() & ((q.x < 0.3) | (q.x > ww - 0.3)), a[0] * 0.8, 0.45)
        return q
    return fn


def trident(p, cx, cy, s, mat=GOLD, line=0.5, gem=True):
    """The sign of the sea, `s` high."""
    P = lambda pts: [(cx + x * s, cy + y * s) for x, y in pts]  # noqa: E731
    p.relief(p.line(P([(0, -0.18), (0, 0.5)]), 0.085 * s), mat, 0.6, 0.03 * s, line=line)
    for sgn in (-1, 1):
        p.relief(p.line(P([(0, 0.0), (sgn * 0.17, -0.02), (sgn * 0.25, -0.14), (sgn * 0.24, -0.34)]), 0.08 * s), mat, 0.6, 0.03 * s, line=line)
        p.relief(p.poly(P([(sgn * 0.24, -0.5), (sgn * 0.33, -0.30), (sgn * 0.24, -0.34), (sgn * 0.15, -0.30)])), mat, 0.72, 0.03 * s, line=line)
    p.relief(p.poly(P([(0, -0.56), (0.085, -0.32), (0.035, -0.16), (-0.035, -0.16), (-0.085, -0.32)])), mat, 0.76, 0.03 * s, line=line)
    p.relief(p.line(P([(-0.14, 0.13), (0.14, 0.13)]), 0.07 * s), mat, 0.66, 0.03 * s, line=line)
    if gem:
        p.light(p.ell(cx, cy + 0.0 * s, 0.06 * s), BIO, 0.7, halo=0.8)


def waves(p, y, mat=GOLD, amp=0.35, per=2.0, w=0.3, v=0.72, **kw):
    n = max(1, round(p.w / per))
    yy = y + amp * np.abs(np.sin(p.x * math.pi * n / p.w)) * -1
    p.relief(np.abs(p.y - yy) < w / 2 + 0.05, mat, v, 0.2, **kw)


# ───────────────────────────── the wings ─────────────────────────────
def wings():
    w = Wing(31, 30, -13, WING_EDGES[1:-1])
    w.layer('w')
    w.layer('w', inflate=0.05, glow=True)
    w.layer('b', depth=1.8, top=-13, height=26, to=4)
    w.layer('b', depth=1.8, top=-13, height=26, to=4, inflate=0.04, glow=True)
    # the thick front edge, bending outwards
    for i, (x, y, ln, deg, th) in enumerate(((0.0, -0.6, 6.8, -33, 2.6), (5.6, -4.4, 6.9, -26, 2.2), (11.6, -7.4, 6.9, -13, 1.8), (18.0, -8.8, 6.9, 8, 1.4), (24.6, -7.6, 6.6, 34, 1.0))):
        w.on(min(x, WING_EDGES[i]), y, 0, box((0, -th / 2, -th / 2), (ln, th, th), f'arm{i}'), rot=(0, 0, deg))
    # a small fin under each
    w.on(1.0, 8.0, 0.6, box((0, 0, 0), (9, 9, 0), 'fin'), rot=(0, 10, 18), anim='dangle', rate=0.35, phase=0.6)
    # pearls set along the edge, bubbles that slip off it
    for x, y, d in ((5.8, -4.6, 1.7), (11.8, -7.6, 1.5), (18.2, -9.0, 1.3), (24.6, -7.7, 1.1)):
        w.more.append((x, y, 0, ball((0, 0, 0), d + 1.0, 'pearl'), (0, 0, 0), None, {}))
    for i, (x, y) in enumerate(((7.0, 14.0), (14.0, 12.0), (21.0, 7.0), (27.0, 0.0), (17.0, -2.0))):
        w.on(x, y, 0.8, box((-3.5, -3.5, 0), (7, 7, 0), 'bubble'), scale=0.34, anim='glint', glow=True, phase=round(i * 1.31, 3), rate=1.2 + 0.2 * i)
    parts = w.parts()
    # the horns over the shoulders and the long tail with its sting, once, in the middle
    for sgn in (-1, 1):
        parts.append(part('body', (sgn * 1.7, 0.6, 3.4), box((-0.8, -4.2, -0.6), (1.6, 4.6, 1.2), 'horn0'), rot=[-10, 0, sgn * 18]))
        parts.append(part('body', (sgn * 3.0, -3.4, 4.1), box((-0.6, -2.4, -0.5), (1.2, 2.6, 1.0), 'horn1'), rot=[34, 0, sgn * -26]))
    first = len(parts)
    y, z = 6.8, 3.8
    for i, (ln, th, deg) in enumerate(((4.6, 1.5, 16), (4.8, 1.15, 34), (4.8, 0.85, 52), (5.0, 0.6, 66))):
        parts.append(part('body', (0, round(y, 3), round(z, 3)), box((-th / 2, 0, -th / 2), (th, ln, th), f'tail{i}'), rot=[deg, 0, 0], anim='dangle', rate=0.5 + 0.35 * i, phase=round(0.7 * i, 2), **({'parent': first + i - 1} if i else {})))
        y, z = y + ln * 0.97 * math.cos(math.radians(deg)), z + ln * 0.97 * math.sin(math.radians(deg))
    parts.append(part('body', (0, round(y, 3), round(z, 3)), box((-1.4, -1.0, 0), (2.8, 4.4, 0), 'sting'), box((0, -1.0, -1.4), (0, 4.4, 2.8), 'stingside'), rot=[70, 0, 0], glow=True, parent=first + 3))
    parts += lit(parts[first:first + 4])
    parts.append(part('body', (0, 3.6, 3.4), box((-2.6, -3.2, -0.9), (5.2, 8.6, 1.8), 'spine')))
    parts += lit(parts[-1:])
    return {'slot': 'wings', 'name': 'Skrzydła manty', 'nameEn': 'Manta wings', 'density': 4, 'frames': 8, 'fps': 7, 'parts': parts,
            'wing': {'rest': 27, 'spread': 4, 'idle': 7, 'beat': 30, 'tempo': 0.62, 'lag': 0.85, 'curl': 1.15, 'lift': 0.75, 'shape': 0, 'shiver': 0, 'tuck': 27}}


def manta_shape(p, y0=0.0, inner=0.0):
    """The great fin: a bowed front edge, a point swept out and down, a hollow back edge."""
    front = spline([(-0.4, 12.6), (5.6, 8.4), (11.6, 5.4), (18.0, 4.0), (24.0, 5.0), (28.6, 9.0), (30.8, 15.6)], n=8)
    hind = spline([(30.8, 15.6), (28.2, 14.6), (25.0, 16.4), (21.0, 19.4), (17.0, 23.2), (12.6, 26.4), (8.0, 28.0), (3.6, 27.0), (-0.4, 23.6)], n=8)
    return p.poly([(x, y) for x, y in front + hind])


SPOTS = [(4.4, 14.6, 0.75), (7.4, 12.6, 0.62), (10.4, 10.8, 0.7), (13.4, 9.4, 0.58), (16.4, 8.6, 0.62), (19.4, 8.4, 0.5), (22.2, 9.0, 0.48), (24.8, 10.6, 0.42), (26.8, 12.6, 0.36),
         (5.6, 19.0, 0.6), (8.8, 18.0, 0.7), (12.0, 16.4, 0.6), (15.2, 14.8, 0.66), (18.4, 13.4, 0.5), (21.4, 12.8, 0.42), (7.0, 23.2, 0.5), (10.6, 22.0, 0.55), (14.0, 19.8, 0.45), (17.2, 17.4, 0.4), (3.0, 21.0, 0.45)]


def paint_wings(s, t):
    back = s.pic(31, 30, seed=411)
    m = manta_shape(back)
    d = back.inside(m)
    # the back: dark at the front edge, lighter in flowing bands, the light of the waves playing on it
    flow = back.noise(4.5, 1, 3, sx=1.6, sy=0.8)
    band = np.sin((back.x * 0.42 + back.y * 0.78) + flow * 3.4)
    back.fill(m, MANTA, 0.34 + 0.12 * band + 0.10 * (flow - 0.5) + 0.12 * np.clip(back.x / 31, 0, 1) - 0.16 * np.clip(1 - d / 1.4, 0, 1), 0.4)
    # ribs from the shoulder to the back edge
    for i in range(9):
        a = math.radians(8 + i * 12.5)
        ln = 31 - 0.35 * i
        rib = back.line([(1.0, 12.0), (1.0 + math.cos(a) * ln * 0.6, 12.0 + math.sin(a) * ln * 0.45), (1.0 + math.cos(a) * ln, 12.0 + math.sin(a) * ln * (0.55 + 0.02 * i))], 0.5, 0.16)
        back.shade(rib & m, 0.72)
        back.shade(back.shift(rib, 0, -1) & m & ~rib, 1.10)
    # caustics
    ca = np.abs(np.sin(back.noise(3.4, 5, 2, dx=t * 0, dy=0) * 7 + math.tau * t) * np.cos(back.noise(4.2, 6, 2) * 7 - math.tau * t))
    back.shade(m & (ca < 0.10) & (d > 0.8), 1.24)
    # violet towards the point, a pale edge behind
    tip = np.clip((back.x - 17) / 14, 0, 1) * 0.42
    back.rgb = np.where(m[..., None], back.rgb * (1 - tip[..., None]) + back.colours(VIOL, np.clip(back.rgb.sum(-1) / 520 + 0.18, 0, 1), 0.3) * tip[..., None], back.rgb)
    edge = m & (d < 0.42)
    lower = edge & (back.y > 11.5 + np.maximum(0, 6 - back.x) * 0.5) | edge & (back.x > 27)
    run = 0.5 + 0.5 * np.sin(math.tau * (back.x / 15 - t))
    back.light(lower, BIO, 0.35 + 0.6 * run, halo=0.7)
    # lights in rows, each a ring with a bright heart; they wander outwards
    for i, (x, y, r) in enumerate(SPOTS):
        on = 0.5 + 0.5 * math.sin(math.tau * (x / 22 - t + 0.07 * (i % 3)))
        back.put(back.ell(x, y, r + 0.45) & m, '#061226', 0.7)
        back.light(back.ell(x, y, r) & m, BIO, 0.18 + 0.5 * on, halo=0.35 + 0.5 * on)
        back.light(back.ell(x, y, r * 0.5) & m, BIO, 0.55 + 0.44 * on)
    front = s.pic(31, 30, seed=412)
    m = manta_shape(front)
    d = front.inside(m)
    flow = front.noise(4.5, 3, 3)
    front.fill(m, BELLY, 0.44 + 0.30 * (flow - 0.5) - 0.36 * np.clip(1 - d / 2.2, 0, 1) - 0.20 * np.clip(front.x / 31 - 0.35, 0, 1) + 0.07 * np.sin(front.x * 0.5 + front.y * 0.9), 0.25)
    dark = np.clip((front.x - 15) / 14, 0, 1) + np.clip(1 - d / 1.2, 0, 1) * 0.5
    front.fill(m & (dark + (flow - 0.5) * 0.7 > 0.52), MANTA, 0.46 + 0.2 * (flow - 0.5), 0.4)
    for i in range(5):
        front.put(front.line([(2.4 + i * 1.5, 14.6 - i * 0.7), (4.0 + i * 1.5, 18.6 - i * 0.7)], 0.5, 0.25) & m, '#5a7c94', 0.8)
    lower = m & (d < 0.42) & ((front.y > 11.5 + np.maximum(0, 6 - front.x) * 0.5) | (front.x > 27))
    front.light(lower, BIO, 0.35 + 0.6 * run, halo=0.6)
    for i in range(len(WING_EDGES) - 1):
        s.box(f'w{i}', front=front.crop(WING_EDGES[i], WING_EDGES[i + 1]), back=back.crop(WING_EDGES[i], WING_EDGES[i + 1]).flip())
    # the fleshy inner part, standing out on both sides
    for name, src in (('front', front), ('back', back)):
        c = s.pic(31, 26, seed=413)
        c.rgb, c.a, c.g = src.rgb[:c.H].copy(), src.a[:c.H].copy(), src.g[:c.H].copy()
        keep = c.poly([(-1, 13.0), (5.6, 9.2), (11.6, 6.4), (18.0, 5.0), (23.6, 6.4), (23.0, 9.6), (18.0, 12.6), (13.0, 17.4), (7.6, 22.4), (-1, 23.6)])
        c.shade(keep & ~c.shrink(keep, 2), 1.12)
        c.shade(c.edge(keep), 0.6)
        c.cut(~keep)
        for i in range(4):
            q = c.crop(WING_EDGES[i], WING_EDGES[i + 1])
            s.box(f'b{i}', **{name: q if name == 'front' else q.flip()})

    def skin(q, f):
        q.fill(q.all, MANTA, 0.40 + K.FACE_LIGHT[f] + 0.12 * np.sin(q.x * 1.7) + 0.16 * (0.5 - q.y / q.h), 0.4)
        if sides(f) and q.w > 4:
            q.light(np.abs(q.y - q.h / 2 - 0.15 * np.sin(q.x * 2)) < 0.17, BIO, 0.35 + 0.6 * np.sin(math.tau * (q.x / 14 - t)) ** 2, halo=0.5)
    for i in range(5):
        s.box(f'arm{i}', all=K.plate(MANTA, 0.6, 0.45, seed=414, line=0.35, then=skin))
    pearl_tex(s, 'pearl')
    f = s.pic(9, 9, seed=415)
    m = f.poly(spline([(0, 0.4), (4.6, 0.6), (8.6, 4.2), (8.4, 8.8), (4.6, 7.0), (1.6, 6.4), (0, 4.4)], closed=True))
    f.fill(m, MANTA, 0.44 + 0.14 * np.sin(f.x * 0.9 + f.y * 1.3) - 0.2 * np.clip(1 - f.inside(m), 0, 1), 0.4)
    f.light(m & (f.inside(m) < 0.38) & (f.y > 3.4), BIO, 0.6)
    s.pane('fin', f)
    b = s.pic(7, 7, seed=416)
    bubble(b, 3.5, 3.5, 3.2)
    s.pane('bubble', b)
    for i in range(2):
        s.box(f'horn{i}', all=K.plate(MANTA, 0.5, 0.42 + 0.1 * i, seed=417, line=0.4))
    for i in range(4):
        s.box(f'tail{i}', all=K.plate(MANTA, 0.4, 0.40, seed=418 + i, line=0.4, then=lambda q, f, i=i: q.light(np.abs((q.y + i * 5) % 2.5 - 1.25) < 0.3, BIO, 0.35 + 0.6 * math.sin(math.tau * (t - i * 0.12)) ** 2, halo=0.5) if sides(f) else None))
    q = s.pic(2.8, 4.4, seed=419)
    q.light(q.poly([(1.4, 4.4), (0.1, 1.0), (0.9, 1.4), (1.4, 0), (1.9, 1.4), (2.7, 1.0)]), BIO, 0.95 - q.y / 9)
    s.cross('sting', q)

    def spine(w, h, f):
        q = s.pic(w, h, seed=420)
        q.fill(q.all, MANTA, 0.36 + K.FACE_LIGHT[f] + 0.28 * np.cos((q.x / w - 0.5) * math.pi) * (1 if sides(f) else 0) - 0.06, 0.4)
        if f == 'back':
            trident(q, w / 2, h / 2 - 0.2, 7.4)
        return q
    s.box('spine', all=spine)


def bubble(p, cx, cy, r, v=0.62):
    d = np.hypot(p.x - cx, p.y - cy) / r
    ring = (d < 1) & (d > 0.78)
    p.light(d < 1, BIO, 0.45, alpha=np.where(d < 1, 0.16 + 0.10 * np.clip(d, 0, 1), 0))
    p.light(ring, BIO, v + 0.3 * np.clip(-(p.x - cx + p.y - cy) / r, -1, 1), alpha=0.95)
    p.light(p.ell(cx - r * 0.36, cy - r * 0.4, r * 0.24, r * 0.16, -40), ramp('#ffffff', '#ffffff'), 0.9)
    p.light(p.ell(cx + r * 0.42, cy + r * 0.46, r * 0.12), BIO, 0.95)


# ───────────────────────────── clothes ─────────────────────────────
def shell_guard(side):
    """A scallop on a shoulder: seven ribs fanned out over the arm, for wide and slim arms."""
    out = []
    b = 'rightArm' if side == 'R' else 'leftArm'
    sgn = -1 if side == 'R' else 1
    for arms, x, w in (('wide', -3 if side == 'R' else -1, 4), ('slim', -2 if side == 'R' else -1, 3)):
        edge = x - 0.7 if sgn < 0 else x + w + 0.7
        for i in range(5):
            deg = (i - 2) * 25
            ln = (4.2, 5.0, 5.4, 5.0, 4.2)[i]
            out.append(part(b, (edge, 1.4, 0), box((-0.55, -ln, -0.85), (1.1, ln, 1.7), 'rib'), arms=arms, hide='chest', rot=[deg, 0, sgn * -14]))
        out.append(part(b, (edge, 1.5, 0), box((-0.8, -0.7, -1.2), (1.6, 1.6, 2.4), 'hinge'), *ball((sgn * 0.7, 0.2, 0), 1.6, 'pearl'), arms=arms, hide='chest'))
        out.append(part(b, (x + w / 2, -2.4, 0), box((-w / 2 - 0.7, -0.6, -2.7), (w + 1.4, 1.0, 5.4), 'yoke' + ('s' if w == 3 else '')), arms=arms, hide='chest'))
    return out


def shirt():
    W = _w()
    base = W.shirt_parts()
    guard = shell_guard('R') + shell_guard('L')
    extra = [part('body', (0, 0, 0), box((-3.4, 0.2, -3.0), (6.8, 1.6, 0.8), 'gorget'), box((-1.7, 8.7, -3.05), (3.4, 2.4, 0.7), 'buckle'), *ball((0, 9.9, -3.1), 1.7, 'pearl'), hide='chest')]
    for sgn in (-1, 1):   # fins at the hips
        b = box((0, 0, 0), (4.4, 6.0, 0), 'hipfin') if sgn > 0 else box((-4.4, 0, 0), (4.4, 6.0, 0), 'hipfin', mirror=True)
        extra.append(part('body', (sgn * 4.2, 8.8, 0.6), b, anim='dangle', rate=0.3, phase=1.0 + sgn, clear=True, hide='chest', rot=[0, -sgn * 34, 0]))
    return {'slot': 'shirt', 'name': 'Łuskowa zbroja', 'nameEn': 'Scale armour', 'density': 4, 'parts': base + guard + extra + lit(base)}


def fin_pic(p, mat=SCALE, alpha=0.72, tip=BIO, root=(0.0, 0.5), n=6, a0=-0.5, a1=1.6, t=0.0):
    """A fin: a thin skin between rays that run out from its root."""
    x0, y0 = root[0] * p.w, root[1] * p.h
    ang, r = np.arctan2(p.y - y0, p.x - x0), np.hypot(p.x - x0, p.y - y0)
    u = (ang - a0) / (a1 - a0) * n
    far = math.hypot(max(x0, p.w - x0), max(y0, p.h - y0))
    lim = far * (0.80 + 0.20 * np.abs(np.cos((u % 1 - 0.5) * math.pi)) - 0.34 * np.abs((ang - (a0 + a1) / 2) / (a1 - a0)) ** 2)
    m = (ang > a0) & (ang < a1) & (r < lim)
    ray = np.abs((u + 0.5) % 1 - 0.5) * r * (a1 - a0) / n < 0.17
    p.fill(m, mat, 0.62 - 0.30 * r / far + np.where((u % 1) < 0.5, 0.07, -0.05), 0.35, alpha)
    p.fill(m & ray, mat, 0.92 - 0.3 * r / far, 0, 1.0)
    if tip is not None:
        p.light(m & (r > lim - 0.36), tip, 0.62, alpha=0.95)
    return p


def paint_shirt(s, t):
    p = s.pic(24, 12, wrap=True, seed=421)
    scales(p, p.all, 2.0, 0.5, 1, turn_=np.clip((p.y - 1) / 12, 0, 1) * 0.9 - 0.05, glow=0.05, t=t)
    # the plates of the belly, pale and broad
    m = p.poly([(5.6, 1.4), (10.4, 1.4), (10.9, 5.0), (10.2, 9.0), (5.8, 9.0), (5.1, 5.0)])
    p.relief(p.grow(m, 1), GOLD, 0.5, 0.3, line=0.45)
    for i, y in enumerate(np.arange(1.2, 9.2, 1.55)):
        p.relief(m & (p.y > y) & (p.y < y + 1.62), blend_belly(), 0.56 - 0.02 * i, 0.5, line=0.25, drop=0.5)
    trident(p, 8.0, 5.0, 6.8)
    # gold at the neck and the waist, waves in it
    p.relief(p.rect(-1, -1, 25, 1.2), GOLD, 0.52, 0.35, line=0.4)
    p.relief(p.rect(-1, 9.0, 25, 10.9), GOLD, 0.46, 0.45, line=0.5)
    arches(p, 9.75, 1.0, 1.7)
    # a shell in gold on the back
    for i in range(7):
        a = math.radians(-90 + (i - 3) * 20)
        p.relief(p.line([(20, 7.4), (20 + math.cos(a) * 4.6, 7.4 + math.sin(a) * 4.6)], 0.5, 1.35), GOLD if i % 2 else CORAL, 0.6, 0.45, line=0.55)
    p.relief(p.ell(20, 7.2, 0.95), PEARL, 0.72, 0.8, line=0.4)
    top = s.pic(8, 4, seed=422)
    scales(top, top.all, 2.0, 0.6, 2)
    s.box('torso', ring=p, top=top)
    a = s.pic(16, 12, wrap=True, seed=423)
    scales(a, a.y < 8.4, 2.0, 0.5, 3, turn_=np.clip((a.y - 1) / 9, 0, 1), glow=0.05, t=t)
    for y in (3.9, 7.7):
        a.relief(a.rect(-1, y, 17, y + 0.8), GOLD, 0.56, 0.35, line=0.4)
    s.limbs('arm', a)
    s.box('rib', all=shell_rib(1.1, 5, 424))
    s.box('hinge', all=K.plate(GOLD, 0.5, 0.56, seed=425, line=0.45))
    pearl_tex(s, 'pearl')
    for e in ('', 's'):
        s.box('yoke' + e, all=K.plate(GOLD, 0.45, 0.54, seed=426, line=0.45, then=lambda q, f: arches(q, 0.35, 0.55, 1.1) if sides(f) else None))
    s.box('gorget', all=K.plate(GOLD, 0.5, 0.56, seed=427, line=0.45, then=lambda q, f: [K.gem_pic(q, q.ell(x, 0.8, 0.5), BIO, 0.5, lit=True, halo=0.5) for x in (1.2, 3.4, 5.6)] if f == 'front' else None))
    s.box('buckle', all=K.plate(GOLD, 0.6, 0.56, seed=428, line=0.45))
    s.pane('hipfin', fin_pic(s.pic(4.4, 6.0, seed=429), root=(0, 0.05), a0=0.05, a1=1.5, n=5))


def blend_belly():
    return ramp('#2c5c72', '#4a8894', '#7ab4b4', '#aee0d4', '#def8ec', '#ffffff')


def pants():
    W = _w()
    base = W.pants_parts()
    for p, side in ((base[1], 'R'), (base[2], 'L')):
        p['boxes'][0]['tex'] = 'leg' + side
    more = []
    for bone, sgn in (('rightLeg', -1), ('leftLeg', 1)):
        for i in range(3):
            more.append(part(bone, (0, 7.2, -2.55), box((-0.62, -3.3 if i == 1 else -3.0, -0.65), (1.24, 3.3 if i == 1 else 3.0, 0.8), 'rib'), hide='legs', rot=[0, 0, (i - 1) * 27]))
        more.append(part(bone, (0, 7.3, -2.8), *ball((0, 0, -0.3), 1.5, 'pearl'), hide='legs'))
        b = box((0, 0, 0), (3.6, 6.4, 0), 'fin') if sgn > 0 else box((-3.6, 0, 0), (3.6, 6.4, 0), 'fin', mirror=True)
        more.append(part(bone, (sgn * 2.3, 5.0, 0.8), b, anim='dangle', rate=0.25, phase=1.0 + sgn, clear=True, hide='legs', rot=[0, -sgn * 40, 0]))
    return {'slot': 'pants', 'name': 'Łuskowe spodnie', 'nameEn': 'Scale leggings', 'density': 4, 'parts': base + more + lit(base[1:])}


def paint_pants(s, t):
    p = s.pic(16, 12, wrap=True, seed=431)
    scales(p, p.all, 2.0, 0.46, 1, turn_=0.75 - np.clip(p.y / 13, 0, 1) * 0.8, glow=0.05, t=t)
    p.relief(p.rect(1.2, -1, 2.8, 13), blend_belly(), 0.42, 0.45, line=0.4)
    for y in np.arange(0.6, 11, 1.7):
        p.light(p.ell(2.0, y, 0.34), BIO, 0.45 + 0.4 * math.sin(math.tau * (t - y / 11)), halo=0.6)
    for y in (5.2, 10.9):
        p.relief(p.rect(-1, y, 17, y + 0.8), GOLD, 0.56, 0.35, line=0.4)
    arches(p, 5.95, 0.8, 1.5)
    s.limbs('leg', p)
    h = s.pic(24, 3, wrap=True, seed=432)
    scales(h, h.all, 2.0, 0.46, 2)
    h.relief(h.rect(-1, 0.2, 25, 1.5), GOLD, 0.5, 0.4, line=0.4)
    s.box('hips', ring=h)
    s.box('rib', all=shell_rib(1.24, 3.3, 433))
    pearl_tex(s, 'pearl')
    s.pane('fin', fin_pic(s.pic(3.6, 6.4, seed=434), root=(0, 0.12), a0=-0.35, a1=1.5, n=6))


def shoes():
    W = _w()
    base = W.shoe_parts(high=6, toe=False)
    more = []
    for bone, sgn in (('rightLeg', -1), ('leftLeg', 1)):
        lift = 0.05 if sgn > 0 else 0.0
        more.append(part(bone, (0, 11.6 + lift, -1.6), box((-2.3, -1.1, -3.6), (4.6, 1.7, 3.8), 'foot'), box((-2.75, -0.35, -6.6), (5.5, 0.7, 3.2), 'flip0'), box((-3.3, -0.2, -10.6), (6.6, 0.45, 4.2), 'flip1'), hide='feet', rot=[-4, -sgn * 13, 0]))
        more.append(part(bone, (0, 0, 0), box((-2, 5.6, -2), (4, 1.3, 4), 'ring', inflate=0.72), hide='legs'))
        b = box((0, 0, 0), (3.2, 4.4, 0), 'fin') if sgn > 0 else box((-3.2, 0, 0), (3.2, 4.4, 0), 'fin', mirror=True)
        more.append(part(bone, (sgn * 2.4, 6.4, 1.4), b, anim='dangle', rate=0.3, phase=1.0 + sgn, clear=True, hide='feet', rot=[0, -sgn * 50, 0]))
    return {'slot': 'shoes', 'name': 'Płetwy', 'nameEn': 'Flippers', 'density': 4, 'parts': base + more + lit(base + [m for m in more if m['boxes'][0]['tex'] == 'foot'])}


def paint_shoes(s, t):
    p = s.pic(16, 6, wrap=True, seed=441)
    scales(p, p.all, 2.0, 0.46, 1, turn_=0.35 + 0.4 * p.y / 6, glow=0.05, t=t)
    p.relief(p.rect(-1, 4.9, 17, 7), GOLD, 0.5, 0.4, line=0.45)
    b = s.pic(4, 4)
    b.fill(b.all, ABYSS, 0.3)
    s.box('shoe', ring=p, bottom=b)
    s.box('ring', all=K.plate(GOLD, 0.45, 0.56, seed=442, line=0.45, then=lambda q, f: [q.relief(q.ell(x, q.h / 2, 0.36), PEARL, 0.75, 0.4, line=0.5) for x in np.linspace(0.9, q.w - 0.9, 3)] if sides(f) else None))

    def flip(y0):
        def fn(w, h, f):
            q = s.pic(w, h, seed=443)
            if f in ('top', 'bottom'):
                far = (q.h - q.y) + y0 if f == 'top' else q.y + y0     # how far from the ankle
                u = (q.x / w - 0.5) * 2
                ray = np.abs(((u * 3.2) + 0.5) % 1 - 0.5) < 0.12
                q.fill(q.all, SCALE, 0.52 - 0.02 * far + np.where(((u * 3.2) % 1) < 0.5, 0.06, -0.06), 0.4)
                q.rgb = q.rgb * 0.75 + q.colours(VIOL, np.full_like(q.x, 0.5), 0.3) * 0.25
                q.relief(ray, SCALE, 0.72, 0.2, line=0.35)
                if y0 > 5:
                    end = far > y0 + 3.0 + 0.7 * np.abs(np.cos((u * 3.2) * math.pi))
                    q.cut(end)
                    q.light((q.a > 0) & (far > y0 + 2.7 + 0.7 * np.abs(np.cos((u * 3.2) * math.pi))), BIO, 0.62, halo=0.7)
                q.light((q.a > 0) & (np.abs(u) > 0.93), BIO, 0.5)
            else:
                q.fill(q.all, SCALE, 0.34)
                if f == 'front' and y0 > 5:
                    q.cut(q.all)
            return q
        return fn
    s.box('flip0', all=flip(2.0))
    s.box('flip1', all=flip(6.0))
    s.box('foot', all=lambda w, h, f: (lambda q: (scales(q, q.all, 1.6, 0.5 + K.FACE_LIGHT[f], 5, turn_=np.full_like(q.x, 0.3)), q)[1])(s.pic(w, h, seed=444)))
    s.pane('fin', fin_pic(s.pic(3.2, 4.4, seed=445), root=(0, 0.1), a0=-0.3, a1=1.4, n=5))


def hands():
    W = _w()
    M = W.MORE
    base = M.cuffs(5, 7)
    more = [part(b, (0, 0, 0), box((x, 2.7, -2), (w, 1.5, 4), 'flare' + ('s' if w == 3 else ''), inflate=0.95), arms=arms, hide='chest') for b, arms, x, w, side in M.ARMS]
    for b, arms, x, w, side in M.ARMS:
        sgn = -1 if side[0] == 'R' else 1
        out, mid = (x - 0.4 if sgn < 0 else x + w + 0.4), x + w / 2
        for ox, oy, oz, k, rx, rz, tex in ((out, 5.8, -0.9, 0.86, 10, sgn * 52, 'ca'), (out, 7.6, 0.9, 0.7, -16, sgn * 74, 'cb'), (mid - sgn * 0.6, 5.6, -2.5, 0.62, 58, sgn * 10, 'cb'), (mid + sgn * 0.8, 7.7, -2.5, 0.52, 80, sgn * 24, 'ca'), (mid, 5.4, 2.5, 0.62, -56, sgn * 14, 'ca')):
            more.append(coral(b, (ox, oy, oz), k, tex, rot=(rx, 0, rz), arms=arms, hide='chest'))
        for ox, oy, oz, d in ((mid + sgn * 0.6, 6.0, -2.7, 1.2), (mid - sgn * 0.9, 7.5, -2.7, 0.95), (out, 8.9, -0.8, 1.05)):
            more.append(part(b, (0, 0, 0), *ball((ox, oy, oz), d, 'pearl'), arms=arms, hide='chest'))
    return {'slot': 'hands', 'name': 'Koralowe rękawice', 'nameEn': 'Coral gauntlets', 'density': 4, 'parts': base + more + lit(base)}


def paint_hands(s, t):
    p = s.pic(16, 7, wrap=True, seed=451)
    p.relief(p.all, SCALE, 0.40, 0.4, tex=(p.noise(1.3, 1, 3) - 0.5) * 0.3, drop=0)
    # growths: barnacles, sponges, a net of gold over them
    r = np.random.RandomState(4)
    for i in range(16):
        x, y, z = r.uniform(0, 16), r.uniform(0.6, 6.4), r.uniform(0.4, 0.75)
        mat = (CORAL, VIOL, CORAL, blend_belly())[i % 4]
        p.relief(p.ell(x, y, z), mat, 0.58, 0.4, line=0.55)
        if i % 4 != 1:
            p.fill(p.ell(x, y, z * 0.36), mat, 0.08, 0)
    for y in (0.0, 3.2, 6.3):
        p.relief(p.rect(-1, y, 17, y + 0.75), GOLD, 0.56, 0.32, line=0.45)
    K.embers(p, p.all, 14, 5, BIO, t)
    b = s.pic(4, 4, seed=452)
    b.relief(b.all, SCALE, 0.4, 0.4, tex=(b.noise(1.3, 1, 3) - 0.5) * 0.3, drop=0)
    s.limbs('glove', p, b, b)
    for e in ('', 's'):
        s.box('flare' + e, all=K.plate(GOLD, 0.45, 0.56, seed=453, line=0.45, then=lambda q, f: arches(q, 0.6, 0.75, 1.4) if sides(f) else q.cut(q.all)))
    coral_tex(s, 'ca', CORAL, 0.5)
    coral_tex(s, 'cb', K.blend(VIOL, CORAL, 0.35), 0.5)
    pearl_tex(s, 'pearl')


# ───────────────────────────── the neck, the face, the back, the head ─────────────────────────────
def neck():
    W = _w()
    parts = [W.MORE.neck_shell(8, tex='string', grow=0.64)]
    pearls = []
    for row, (n, dip, y0, d) in enumerate(((9, 2.3, 0.8, 1.05), (9, 4.4, 1.3, 1.2))):
        for i in range(n):
            u = (i / (n - 1) - 0.5) * 2
            if row == 1 and i == n // 2:
                continue
            pearls += ball((u * 3.7, y0 + dip * (1 - u * u), -2.75 - 0.1 * row), d, 'pearl' if (i + row) % 2 else 'pearlb')
    parts.append(part('body', (0, 0, 0), *pearls, hide='chest'))
    parts.append(part('body', (0, 5.2, -3.0), box((-1.6, 0.2, -0.35), (3.2, 2.4, 0.6), 'cup'), *ball((0, 1.1, -0.7), 2.3, 'big'), anim='dangle', rate=0.12, hide='chest'))
    parts.append(glint('body', (0.8, 5.7, -4.6), 0.4, 1.7, 0.4, hide='chest'))
    return {'slot': 'neck', 'name': 'Naszyjnik z pereł', 'nameEn': 'Pearl necklace', 'density': 4, 'parts': parts}


def paint_neck(s, t):
    p = s.pic(24, 8, wrap=True, seed=461)
    for y, dx in ((0.95, 0.0), (1.75, 0.5)):
        for x in np.arange(12.4 + dx, 27.8, 0.98):
            p.relief(p.ell(x, y, 0.44), PEARL, 0.66, 0.42, line=0.35, drop=0.5)
    s.box('string', ring=p)
    pearl_tex(s, 'pearl', 0.66)
    pearl_tex(s, 'pearlb', 0.60, K.blend(PEARL, CORAL, 0.22))
    pearl_tex(s, 'big', 0.72)
    s.box('cup', all=lambda w, h, f: (lambda q: (q.relief(q.poly([(0, 0.3), (0.6, 0.0), (1.1, 0.4), (1.6, 0.0), (2.1, 0.4), (2.6, 0.0), (3.2, 0.3), (2.5, 1.7), (1.6, 2.4), (0.7, 1.7)]), GOLD, 0.6, 0.4, line=0.5, drop=0), q)[1])(s.pic(w, h, seed=462)) if f in ('front', 'back') else None)
    s.cross('star', K.star_pic(s.pic(7, 7), 3.5, 3.5, 3.4, ramp('#a9d8ff', '#e6f4ff', '#ffffff')))


def face():
    head = lambda *b, **more: part('head', (0, 0, 0), *b, **more)  # noqa: E731
    parts = [head(box((-4, -6.6, -5.5), (8, 4.6, 1.3), 'frame', inflate=0.2), box((-4, -5.6, -4), (8, 1.4, 8), 'strap', inflate=0.5), box((-1.0, -2.9, -6.0), (2.0, 1.5, 1.2), 'nose')),
             head(box((-3.4, -6.1, -5.85), (6.8, 3.6, 0), 'glass'), clear=True),
             # the snorkel on the left, a lamp on the right
             head(box((4.3, -8.6, -4.4), (1.3, 7.4, 1.3), 'tube'), box((2.0, -1.5, -5.3), (3.6, 1.2, 1.3), 'mouth'), box((4.1, -10.6, -4.6), (1.7, 2.2, 1.7), 'cap')),
             head(box((-6.4, -7.4, -5.6), (1.9, 1.9, 3.0), 'lamp'), box((-5.6, -5.6, -4.4), (0.9, 0.8, 1.4), 'arm')),
             head(box((-6.25, -7.25, -5.68), (1.6, 1.6, 0), 'beam'), glow=True, anim='pulse')]
    for i, (dx, rise, k) in enumerate(((0.2, 1.2, 0.26), (-0.5, 3.0, 0.2), (0.6, 4.6, 0.15))):
        parts.append({'bone': 'head', 'pivot': [5.0 + dx, -10.8 - rise, -3.8], 'scale': k, 'anim': 'float', 'rate': 1.2, 'phase': round(i * 1.9, 2), 'glow': True, 'boxes': [box((-3.5, -3.5, 0), (7, 7, 0), 'bubble'), box((0, -3.5, -3.5), (0, 7, 7), 'bubbleside')]})
    return {'slot': 'face', 'name': 'Maska nurka', 'nameEn': 'Diving mask', 'density': 4, 'parts': parts}


def paint_face(s, t):
    def frame_(w, h, f):
        q = s.pic(w, h, seed=471)
        q.relief(q.all, RUBBER, 0.5 + K.FACE_LIGHT[f], 0.4, line=0.4, drop=0)
        if f == 'front':
            hole = q.poly([(0.75, 1.1), (1.5, 0.5), (6.5, 0.5), (7.25, 1.1), (7.25, 3.0), (6.4, 4.0), (5.0, 4.0), (4.0, 3.3), (3.0, 4.0), (1.6, 4.0), (0.75, 3.0)])
            q.relief(q.grow(hole, 2), BRASS, 0.6, 0.35, line=0.5)
            K.rivets(q, [(0.4, 0.45), (7.6, 0.45), (0.4, 4.1), (7.6, 4.1)], BRASS, 0.26)
            q.cut(hole)
        return q
    s.box('frame', all=frame_)
    g = s.pic(6.8, 3.6, seed=472)
    g.fill(g.all, ABYSS, 0.62 - g.y / 12, 0.3, 0.34)
    for x, w in ((1.4, 0.9), (2.9, 0.35), (5.4, 0.7)):
        m = g.poly([(x + 0.9, -0.1), (x + w + 0.9, -0.1), (x + w - 0.6, 3.7), (x - 0.6, 3.7)])
        g._over(m, np.array([226, 252, 255.]), 0.42)
    s.box('glass', front=g, back=g.flip())
    st = s.pic(32, 1.4, wrap=True, seed=473)
    st.relief(st.all, RUBBER, 0.5, 0.35, line=0.4, drop=0)
    st.relief(st.rect(26.6, -1, 29.4, 9), BRASS, 0.6, 0.35, line=0.45)
    st.cut(st.rect(8.0, -1, 16.0, 9))
    s.box('strap', ring=st)
    s.box('nose', all=K.plate(RUBBER, 0.6, 0.56, seed=474, line=0.4))
    s.box('tube', all=K.plate(CORAL, 0.5, 0.52, seed=475, line=0.4, then=lambda q, f: [q.relief(q.rect(-1, y, 9, y + 0.55), PEARL, 0.7, 0.25, line=0.35) for y in (1.4, 3.6, 5.8)] if sides(f) else None))
    s.box('mouth', all=K.plate(RUBBER, 0.5, 0.5, seed=476, line=0.4))
    s.box('cap', all=K.plate(BRASS, 0.5, 0.58, seed=477, line=0.45))
    s.box('lamp', all=K.plate(BRASS, 0.5, 0.56, seed=478, line=0.45, then=lambda q, f: q.fill(q.ell(0.95, 0.95, 0.66), BIO, 0.7) if f == 'front' else None))
    s.box('arm', all=K.plate(BRASS, 0.3, 0.5, seed=479, line=0.4))
    b = s.pic(1.6, 1.6, seed=480)
    b.light(b.ell(0.8, 0.8, 0.7), BIO, 1.0 - np.hypot(b.x - 0.8, b.y - 0.8) * 0.5)
    s.pane('beam', b)
    q = s.pic(7, 7, seed=481)
    bubble(q, 3.5, 3.5, 3.2)
    s.cross('bubble', q)


def back():
    parts = []
    # a great scallop, open behind the shoulders: eleven ribs in two lengths
    n = 11
    for i in range(n):
        deg = (i - (n - 1) / 2) * 14.5
        ln = 12.4 - 0.055 * deg * deg / 14.5 * 0.5
        parts.append(part('body', (0, 9.4, 2.7), box((-0.8, -ln * 0.55, 0), (1.6, round(ln * 0.55, 2), 1.0), 'riba'), box((-1.25, -ln, 0.1), (2.5, round(ln * 0.48, 2), 0.9), 'ribb'), rot=[-9, 0, deg]))
    parts.append(part('body', (0, 9.8, 3.4), box((-2.6, -1.4, -1.1), (5.2, 2.4, 2.4), 'hinge'), box((-3.6, -0.7, -0.8), (7.2, 1.3, 1.6), 'hinge2')))
    # the pearl in it, in a ring of light
    parts.append(part('body', (0, 5.0, 5.0), *ball((0, 0, 0), 4.4, 'pearl')))
    parts.append({'bone': 'body', 'pivot': [0, 5.0, 4.4], 'glow': True, 'anim': 'pulse', 'boxes': [box((-4.5, -4.5, 0), (9, 9, 0), 'shine')]})
    for x, y, z, k, rx, rz, tex in ((-3.4, 9.6, 3.6, 0.75, -20, -34, 'ca'), (3.6, 9.4, 3.6, 0.85, -16, 30, 'cb'), (-1.4, 10.4, 4.6, 0.5, -50, -10, 'cb')):
        parts.append(coral('body', (x, y, z), k, tex, rot=(rx, 0, rz)))
    parts.append(part('body', (0, 0, 0), box((-4, 0, -2.55), (8, 12, 0), 'sash'), hide='chest'))
    parts.append(glint('body', (-1.4, 3.6, 7.6), 0.8, 1.6, 0.55))
    return {'slot': 'back', 'name': 'Muszla na plecach', 'nameEn': 'Shell on the back', 'density': 4, 'tall': True, 'parts': parts}


def paint_back(s, t):
    def rib(half):
        def fn(w, h, f):
            q = s.pic(w, h, seed=491)
            far = (1 - q.y / h) * 0.5 + (0.0 if half == 'a' else 0.5) if h > 1.2 else np.full_like(q.y, 1.0 if half == 'b' else 0.4)
            prof = np.cos((q.x / w - 0.45) * math.pi * 0.98) if w > 1.2 else np.full_like(q.x, 0.7)
            val = 0.30 + 0.42 * prof + K.FACE_LIGHT[f] - np.where((far * 9 % 1) < 0.20, 0.20, 0) + 0.10 * far
            c = q.colours(CORAL, val, 0.35) * (1 - smooth(far * 1.5 - 0.45))[..., None] + q.colours(PEARL, val + 0.1, 0.35) * smooth(far * 1.5 - 0.45)[..., None]
            v = smooth(np.abs(far - 0.62) * -9 + 1.0)[..., None] * 0.45
            c = c * (1 - v) + q.colours(VIOL, val + 0.15, 0.35) * v
            q._over(q.all, c, 1.0)
            if h > 1.2:
                q._over((q.x < 0.26) | (q.x > w - 0.26), CORAL[0] * 0.9, 0.5)
                if half == 'b':
                    q.cut((q.y < 0.95 * (np.abs(q.x / w - 0.5) * 2) ** 2.2) & (f in ('front', 'back')))
                    q._over(q.y < 0.3 + 0.95 * (np.abs(q.x / w - 0.5) * 2) ** 2.2, np.array([255, 255, 255.]), np.where(q.a > 0, 0.75, 0))
            return q
        return fn
    s.box('riba', all=rib('a'))
    s.box('ribb', all=rib('b'))
    for k_ in ('hinge', 'hinge2'):
        s.box(k_, all=K.plate(GOLD, 0.6, 0.56, seed=492, line=0.45, then=(lambda q, f: arches(q, 0.9, 1.0, 1.3) if f == 'back' else None) if k_ == 'hinge' else None))
    pearl_tex(s, 'pearl', 0.70)
    q = s.pic(9, 9, seed=493)
    d = np.hypot(q.x - 4.5, q.y - 4.5) / 4.5
    rays = 0.5 + 0.5 * np.cos(np.arctan2(q.y - 4.5, q.x - 4.5) * 12)
    q.light(d < 1, BIO, 0.85 - d * 0.3, alpha=np.clip(1 - d, 0, 1) ** 1.2 * (0.45 + 0.45 * rays))
    s.pane('shine', q)
    coral_tex(s, 'ca', CORAL, 0.5)
    coral_tex(s, 'cb', K.blend(VIOL, CORAL, 0.35), 0.5)
    p = s.pic(8, 12, seed=494)
    for a, b in (((-0.4, 0.6), (8.4, 9.8)), ((8.4, 0.6), (-0.4, 9.8))):
        p.relief(p.line([a, b], 0.95), GOLD, 0.44, 0.4, line=0.55)
    for a, b in (((-0.4, 0.6), (8.4, 9.8)), ((8.4, 0.6), (-0.4, 9.8))):
        for f in np.arange(0.04, 1, 0.115):
            p.relief(p.ell(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, 0.42), PEARL, 0.7, 0.4, line=0.35)
    p.relief(p.ell(4, 5.2, 1.3), GOLD, 0.6, 0.5, line=0.5)
    K.gem_pic(p, p.ell(4, 5.2, 0.8), BIO, 0.5, lit=True, halo=0.6)
    s.box('sash', front=p)
    s.cross('star', K.star_pic(s.pic(7, 7), 3.5, 3.5, 3.4, ramp('#a9d8ff', '#e6f4ff', '#ffffff')))


def prongs(at, k, rot=(0, 0, 0), **more):
    """The head of a trident standing on a crown."""
    b = [box((-0.5, -5.6, -0.4), (1.0, 5.6, 0.8), 'prong'), box((-0.85, -6.6, -0.4), (1.7, 1.1, 0.8), 'barb'), box((-0.4, -7.7, -0.35), (0.8, 1.2, 0.7), 'tip'), box((-2.5, -2.6, -0.4), (5.0, 0.9, 0.8), 'yoke')]
    for x in (-2.5, 1.6):
        b += [box((x, -5.0, -0.4), (0.9, 2.5, 0.8), 'prong2'), box((x - 0.2, -5.8, -0.4), (1.3, 0.9, 0.8), 'barb2'), box((x + 0.1, -6.7, -0.35), (0.7, 1.0, 0.7), 'tip')]
    return {'bone': 'head', 'pivot': list(at), 'rot': list(rot), 'scale': k, 'boxes': b, **more}


def hat():
    on = lambda *b, **more: part('head', (0, 0, 0), *b, **more)  # noqa: E731
    parts = [on(box((-4, -9.9, -4), (8, 2.8, 8), 'band', inflate=0.95), box((-1.6, -10.4, -5.9), (3.2, 3.0, 1.2), 'boss'), *ball((0, -8.9, -6.0), 2.2, 'gem'), *[b for x in (-4.95, 4.95) for b in ball((x, -8.6, -1.6), 1.5, 'pearl') + ball((x, -8.6, 1.6), 1.5, 'pearl')], *[b for x in (-3.0, 3.0) for b in ball((x, -8.6, -5.0), 1.4, 'pearl') + ball((x, -8.6, 5.0), 1.4, 'pearl')]),
             prongs((0, -10.6, -4.7), 1.0, (-7, 0, 0)), prongs((0, -10.6, 4.7), 0.62, (7, 0, 0))]
    for x, z, k, rx, rz, tex in ((-3.9, -4.1, 0.78, -10, -20, 'ca'), (3.9, -4.1, 0.78, -10, 20, 'cb'), (-4.0, 4.1, 0.7, 12, -18, 'cb'), (4.0, 4.1, 0.7, 12, 18, 'ca')):
        parts.append(coral('head', (x, -10.5, z), k, tex, rot=(rx, 0, rz)))
    for i in range(3):   # drops of water going round over it
        parts.append({'bone': 'head', 'pivot': [0, -13.4 - i, 7.0], 'scale': 0.24 + 0.04 * i, 'anim': 'orbit', 'glow': True, 'phase': round(i * math.tau / 3, 3), 'rate': (0.9, -0.7, 1.1)[i], 'boxes': [box((-3.5, -3.5, 0), (7, 7, 0), 'bubble'), box((0, -3.5, -3.5), (0, 7, 7), 'bubbleside')]})
    parts += lit(parts[:1])
    parts = [p if not p.get('glow') or p.get('anim') else {**p, 'boxes': [b for b in p['boxes'] if b['tex'] in ('band_g', 'gem_g')]} for p in parts]
    return {'slot': 'hat', 'name': 'Korona Posejdona', 'nameEn': 'Crown of Poseidon', 'density': 4, 'parts': parts}


def paint_hat(s, t):
    b = s.pic(32, 2.8, wrap=True, seed=501)
    b.relief(b.all, GOLD, 0.5, 0.4, line=0.45, drop=0)
    arches(b, 1.25, 1.0, 1.6)
    b.relief(b.rect(-1, 2.3, 33, 9), GOLD, 0.62, 0.3, line=0.35)
    for x in np.arange(1.0, 32, 2.0):
        b.light(b.ell(x, 0.62, 0.24), BIO, 0.7, halo=0.5)
    s.box('band', ring=b, top=(lambda q: (q.cut(q.all), q)[1])(s.pic(8, 8)), bottom=None)
    s.box('boss', all=K.plate(GOLD, 0.6, 0.6, seed=502, line=0.45))

    def gem(w, h, f):
        q = s.pic(w, h, seed=503)
        d = np.hypot(q.x / w - 0.35, q.y / h - 0.3)
        q.light(q.all, BIO, 1.0 - d * 0.75)
        return q
    s.box('gem', all=gem)
    pearl_tex(s, 'pearl', 0.66)
    for k_, v in (('prong', 0.54), ('prong2', 0.52), ('barb', 0.6), ('barb2', 0.6), ('tip', 0.74), ('yoke', 0.5)):
        s.box(k_, all=K.plate(GOLD, 0.35, v, seed=504, line=0.45))
    coral_tex(s, 'ca', CORAL, 0.52)
    coral_tex(s, 'cb', K.blend(VIOL, CORAL, 0.35), 0.5)
    q = s.pic(7, 7, seed=505)
    bubble(q, 3.5, 3.5, 3.2)
    s.cross('bubble', q)


# ───────────────────────────── the halo, the aura ─────────────────────────────
def halo():
    y = -13.0
    ring = {'bone': 'head', 'pivot': [0, y, 0], 'anim': 'bob', 'rate': 0.6}
    parts = []
    n = 12
    for i in range(n):
        a = i * 360 / n
        big = i % 3 == 0
        parts.append({**ring, 'rot': [0, a, 0], 'boxes': ball((0, 0, 5.0), 2.5 if big else 1.75, 'pearl' if big or i % 2 else 'pearlb') + [box((0.5, -0.22, 4.75), (1.7, 0.44, 0.44), 'thread')]})
    for i in range(4):   # between the great pearls: shells and coral, standing up
        a = 45 + i * 90
        rad = math.radians(a)
        parts.append(coral('head', (round(5.0 * math.sin(rad), 4), y - 0.5, round(5.0 * math.cos(rad), 4)), 0.62, 'ca' if i % 2 else 'cb', rot=(0, a, 0), parent=0))
    glow = [{'bone': 'head', 'pivot': [0, y, 0], 'anim': 'glow', 'glow': True, 'boxes': [box((-7.5, 1.3, -7.5), (15, 0, 15), 'light')]}]
    bub = [{'bone': 'head', 'pivot': [0, y - 2.4 + 1.2 * (i % 3), 6.8 + 0.6 * (i % 2)], 'scale': (0.32, 0.22, 0.27)[i % 3], 'anim': 'orbit', 'glow': True, 'phase': round(i * math.tau / 7, 4), 'rate': (0.8, -0.65, 1.0)[i % 3], 'boxes': [box((-3.5, -3.5, 0), (7, 7, 0), 'bubble'), box((0, -3.5, -3.5), (0, 7, 7), 'bubbleside')]} for i in range(7)]
    return {'slot': 'halo', 'name': 'Perłowa aureola', 'nameEn': 'Pearl halo', 'density': 4, 'parts': parts + glow + bub}


def paint_halo(s, t):
    pearl_tex(s, 'pearl', 0.70)
    pearl_tex(s, 'pearlb', 0.62, K.blend(PEARL, CORAL, 0.25))
    s.box('thread', all=K.plate(GOLD, 0.15, 0.6, seed=511))
    coral_tex(s, 'ca', CORAL, 0.5)
    coral_tex(s, 'cb', K.blend(VIOL, CORAL, 0.35), 0.5)
    q = s.pic(15, 15, seed=512)
    r = np.hypot(q.x - 7.5, q.y - 7.5) / 7.5
    q.light(r < 1, BIO, 0.5, alpha=np.clip((1 - np.abs(r - 0.66) / 0.34), 0, 1) ** 1.6 * 0.5)
    s.pane('light', q)
    b = s.pic(7, 7, seed=513)
    bubble(b, 3.5, 3.5, 3.2)
    s.cross('bubble', b)


def aura():
    root = lambda at, anim, *b, **more: {'bone': 'root', 'pivot': [round(c, 4) for c in at], 'anim': anim, 'boxes': list(b), **more}  # noqa: E731
    parts = [root((0, GROUND, 0), 'spin', box((-15, 0, -15), (30, 0, 30), 'pool'), rate=2.2, glow=True),
             root((0, GROUND - 0.4, 0), 'spin', box((-10.5, 0, -10.5), (21, 0, 21), 'eye'), rate=3.6, glow=True)]
    # the wall of the whirl: bands of water, higher ones wider, each going round at its own speed
    n = 12
    for j, (r, y, h, rate) in enumerate(((9.6, 17.5, 6.0, 3.4), (11.4, 11.5, 5.5, 2.7), (13.2, 6.0, 5.0, 2.1))):
        for i in range(n):
            wide = round(2 * r * math.tan(math.pi / n) + 0.02, 3)
            parts.append(root((0, y, 0), 'spin', box((-wide / 2, 0, r), (wide, h, 0), f'band{j}{i % 6}'), rate=rate, rot=[0, i * 360 / n, 0], glow=True, phase=0.5 * j))
    # little fish that let it carry them
    for i in range(4):
        a = i * math.tau / 4 + 0.5
        r, y = (12.8, 14.6, 12.0, 15.0)[i], (16, 8, 1, 12)[i]
        me = len(parts)
        parts.append(root((0, y, 0), 'spin', box((r - 0.55, -0.9, -1.7), (1.1, 1.8, 3.4), f'fish{i % 2}'), box((r - 0.25, -1.6, -0.8), (0.5, 0.8, 1.8), f'fin{i % 2}'), rate=(1.5, 1.9, 2.3, 1.7)[i], phase=round(a, 3)))
        parts.append(root((r, y, 1.6), 'float', box((-0.2, -1.2, 0), (0.4, 2.4, 1.6), f'tail{i % 2}'), parent=me, rate=0.12, phase=i * 1.1))
    for i in range(9):
        parts.append(root((0, (20, 15, 9, 3, -3, -7, 12, 6, 18)[i], (10, 13, 11, 12, 10, 8, 14, 9, 15)[i]), 'orbit', box((-3.5, -3.5, 0), (7, 7, 0), 'bubble'), box((0, -3.5, -3.5), (0, 7, 7), 'bubbleside'), scale=(0.4, 0.28, 0.46, 0.34, 0.26, 0.38, 0.24, 0.3, 0.42)[i], phase=round(i * 2.2, 4), rate=(1.5, 1.2, 1.8, 1.4, 1.6, 1.9, 1.1, 2.0, 1.3)[i], glow=True))
    return {'slot': 'aura', 'name': 'Wir głębin', 'nameEn': 'Whirl of the deep', 'density': 3, 'parts': parts}


def paint_aura(s, t):
    for key, size, arms, seed in (('pool', 30, 5, 521), ('eye', 21, 3, 522)):
        p = s.pic(size, size, seed=seed)
        c = size / 2
        d, a = np.hypot(p.x - c, p.y - c) / c, np.arctan2(p.y - c, p.x - c)
        spiral = np.cos(arms * (a + 5.2 * np.log(np.maximum(d, 0.02)) * 0.62) + p.noise(3.0, 2) * 2.6)
        body = np.clip(1 - np.abs(d - 0.62) / 0.40, 0, 1)
        p.light(d < 1, FOAM, 0.24 + 0.24 * spiral, alpha=np.where(d < 1, 0.12 + 0.42 * body, 0) * np.clip((1 - d) * 7, 0, 1))
        p.light((d < 0.985) & (d > 0.13) & (spiral > 0.66), FOAM, 0.55 + 0.4 * spiral * p.noise(1.4, 3), alpha=np.clip((1 - d) * 6, 0, 1) * (0.35 + 0.6 * p.noise(1.0, 4)))
        p.light((d < 0.985) & (d > 0.12) & (spiral > 0.93), FOAM, 0.96, alpha=np.clip((1 - d) * 8, 0, 1) * 0.9)
        if key == 'pool':
            p.light(K.ring_band(p, c, c * 0.955, c * 0.99), FOAM, 0.8, alpha=0.4 + 0.6 * p.noise(1.6, 6))
        s.pane(key, p)
    for j, (r, h) in enumerate(((9.6, 6.0), (11.4, 5.5), (13.2, 5.0))):
        wide = round(2 * r * math.tan(math.pi / 12) + 0.02, 3)
        v = s.pic(wide * 6, h, wrap=True, seed=525 + j)
        u = v.x / v.w
        slant = np.sin(math.tau * (u * 3 + v.y / h * 0.55) + v.noise(3.0, 2) * 2.6)
        crest = 0.9 + 0.7 * np.abs(np.sin(math.tau * u * 4.5))
        al = np.clip((v.y - crest) * 1.4 + 0.5, 0, 1) * np.clip((h - v.y) / 2.4, 0, 1) * (0.10 + 0.34 * np.clip(slant + 0.35, 0, 1))
        foam = (np.abs(v.y - crest) < 0.34)
        v.light(al > 0.02, FOAM, 0.32 + 0.35 * slant, alpha=al)
        v.light((slant > 0.88) & (v.y > crest) & (v.y < h - 0.8), FOAM, 0.85, alpha=0.6)
        v.light(foam, FOAM, 0.97, alpha=0.35 + 0.6 * v.noise(0.9, 5))
        for i in range(6):
            s.pane(f'band{j}{i}', v.crop(i * wide, (i + 1) * wide))
    for i, (mat, dark) in enumerate(((CORAL, PEARL), (GOLD, ABYSS))):
        def fish(w, h, f, mat=mat, dark=dark):
            q = s.pic(w, h, seed=530)
            q.fill(q.all, mat, 0.58 + K.FACE_LIGHT[f] - 0.1 * q.y / h, 0.35)
            if f in ('left', 'right'):
                z = q.x if f == 'right' else w - q.x    # the head is where z is small in the box's own depth
                head = (w - z) if f == 'right' else (w - z)
                for a_ in (1.1, 2.3):
                    q.fill(np.abs(head - a_) < 0.24, dark, 0.8, 0)
                q.put(np.hypot(head - 0.45, q.y - 0.7) < 0.3, '#0a0f1c')
            return q
        s.box(f'fish{i}', all=fish)
        for k_ in ('fin', 'tail'):
            s.box(f'{k_}{i}', all=K.plate(mat, 0.2, 0.44, seed=531, k=3))
    b = s.pic(7, 7, seed=532)
    bubble(b, 3.5, 3.5, 3.2)
    s.cross('bubble', b)


# ───────────────────────────── the pet ─────────────────────────────
def pet():
    g = _g()
    pp = g.pet_part
    parts = [
        # the bell in three tiers, and what glows inside it
        pp((0, 0, 0), [box((-1.4, -4.4, -1.4), (2.8, 3.0, 2.8), 'heart')], 'body', glow=True),
        pp((0, 0, 0), [box((-2.6, -7.4, -2.6), (5.2, 1.6, 5.2), 'top'), box((-4, -6.0, -4), (8, 5.2, 8), 'bell'), box((-4.6, -1.0, -4.6), (9.2, 1.8, 9.2), 'rim')], '', 0, clear=True),
        pp((0, 0, 0), [box((-4, -4.3, -4.12), (8, 2.4, 0), 'face')], '', 0),
        g.lids(0, (0, 0, 0), [(-3.0, -4.3), (1.0, -4.3)], -4.2, 2),
    ]
    # a frill all round the edge
    for i in range(4):
        a = math.radians(i * 90)
        parts.append(pp((4.4 * math.sin(a), 0.6, 4.4 * math.cos(a)), [box((-4.6, 0, 0), (9.2, 2.2, 0), 'frill')], 'wisp', 0, rot=[-8 * math.cos(a), i * 90, 8 * math.sin(a)], phase=round(i * 1.1, 2), rate=0.5, clear=True))
    # four broad arms like ribbons, each in two lengths; eight thin threads with lights on them
    for i in range(4):
        a = math.radians(45 + i * 90)
        parts.append(pp((2.0 * math.sin(a), 0.8, 2.0 * math.cos(a)), [box((-1.6, 0, 0), (3.2, 5.2, 0), 'arm0')], 'wisp', 0, rot=[0, 45 + i * 90, 0], phase=round(i * 1.4, 2), rate=0.8, clear=True))
        me = len(parts) - 1
        parts.append(pp((2.0 * math.sin(a), 6.0, 2.0 * math.cos(a)), [box((-1.2, 0, 0), (2.4, 6.4, 0), 'arm1')], 'wisp', me, rot=[0, 45 + i * 90, 0], phase=round(i * 1.4 + 0.9, 2), rate=1.3, clear=True))
    for i in range(8):
        a = math.radians(22.5 + i * 45)
        x, z = 4.0 * math.sin(a), 4.0 * math.cos(a)
        parts.append(pp((round(x, 3), 1.0, round(z, 3)), [box((-0.5, 0, 0), (1, 4.6, 0), 'string0'), box((0, 0, -0.5), (0, 4.6, 1), 'string0side')], 'wisp', 0, phase=round(i * 0.9, 2), rate=0.9, glow=True))
        me = len(parts) - 1
        parts.append(pp((round(x, 3), 5.6, round(z, 3)), [box((-0.5, 0, 0), (1, 5.6 + (i % 3), 0), 'string1'), box((0, 0, -0.5), (0, 5.6 + (i % 3), 1), 'string1side')], 'wisp', me, phase=round(i * 0.9 + 1, 2), rate=1.5, glow=True))
    parts += lit(parts[1:3], 0.04)
    # a crown of three little pearls and a light that breathes over it
    parts.append(pp((0, -5.6, 0), ball((0, -2.4, 0), 1.8, 'pearl') + ball((1.8, -2.0, 0), 1.3, 'pearl') + ball((-1.8, -2.0, 0), 1.3, 'pearl'), '', 0))
    parts.append(pp((0, -1.6, 0), [box((-7, -7, 0), (14, 14, 0), 'shine')], 'pulse', 0, fine=2, glow=True))
    return {'slot': 'pet', 'name': 'Meduza', 'nameEn': 'Jellyfish', 'density': 2, 'move': 'fly', 'gait': 'hover', 'hover': 1.62, 'parts': parts}


JELLY = ramp('#2c1660', '#4a2a96', '#7650cc', '#a884f0', '#d6bcff', '#f6ecff')


def paint_pet(s, t):
    def bell(w, h, f):
        q = s.pic(w, h, seed=541)
        r = np.hypot((q.x / w - 0.5) * 2, (q.y / h - 0.5) * 2)
        base = 0.62 + K.FACE_LIGHT[f] * 0.8 - 0.22 * (q.y / h if sides(f) else r)
        q.fill(q.all, JELLY, base, 0.4, 0.66)
        if f == 'top':
            petal = np.abs(np.sin(2 * np.arctan2(q.y / h - 0.5, q.x / w - 0.5))) * 0.9
            q.light((r > petal * 0.8) & (r < petal * 0.8 + 0.22), BIO, 0.5, alpha=0.8)
        elif sides(f):
            q.fill(np.abs((q.x + 0.25) % 2.0 - 1.0) < 0.3, JELLY, base + 0.26, 0.2, 0.78)
            q.light((q.y > h - 0.6) & (np.floor(q.x * 2).astype(int) % 2 == 0), BIO, 0.55)
        q.fill(q.edge_all() & (q.y < 0.5), JELLY, 0.97, 0, 0.85)
        return q
    for k_ in ('top', 'bell'):
        s.box(k_, all=bell)

    def rim(w, h, f):
        q = s.pic(w, h, seed=542)
        q.fill(q.all, JELLY, 0.50 + K.FACE_LIGHT[f] + (0.22 * np.sin(q.x * math.pi / 1.15) if sides(f) else 0), 0.35, 0.8)
        if sides(f):
            q.light(((q.x + 0.5) % 2.3 < 0.55) & (q.y > 0.4) & (q.y < 1.4), BIO, 0.7, halo=0.5)
        return q
    s.box('rim', all=rim)
    s.box('heart', all=K.glowing(ramp('#d23a8a', '#ff6ab0', '#ffb0d8', '#fff0f8'), 2, 0.6))
    fc = s.pic(8, 2.4, seed=543)
    for x in (1.0, 5.0):
        fc.put(fc.rect(x, 0.0, x + 2.0, 2.0), '#140a3a')
        fc.light(fc.rect(x + 0.5, 1.0, x + 2.0, 2.0), BIO, 0.35)
        fc.light(fc.rect(x + 0.5, 0.0, x + 1.0, 0.5), ramp('#ffffff', '#ffffff'), 0.9)
        fc.put(fc.rect(x - 0.5 if x < 3 else x + 2.0, 1.5, x if x < 3 else x + 2.5, 2.0), '#ff8ac0', 0.9)
    fc.put(fc.rect(3.5, 1.5, 4.5, 2.0), '#3a1a70', 0.9)
    s.box('face', front=fc)
    s.box('lid', all=K.plate(JELLY, 0.1, 0.55, k=2))
    fr = s.pic(9.2, 2.2, seed=544)
    edge = 1.35 + 0.8 * np.abs(np.sin(fr.x * math.pi / 2.3))
    fr.fill(fr.y < edge, JELLY, 0.7 - 0.15 * fr.y + 0.14 * np.sin(fr.x * math.pi / 1.15), 0.35, 0.8)
    fr.fill((fr.y < edge) & (fr.y > edge - 0.5), BIO, 0.8, 0)
    s.pane('frill', fr)
    for i, (w, h) in enumerate(((3.2, 5.2), (2.4, 6.4))):
        q = s.pic(w, h, seed=545 + i)
        wave_ = 0.28 * np.sin(q.y * 2.4 + i)
        half = w / 2 * (1 - 0.25 * i * q.y / h) - 0.05 - 0.5 * np.abs(np.sin(q.y * 1.7 + i))
        m = np.abs(q.x - w / 2 - wave_ * 0.5) < half
        q.fill(m, K.blend(JELLY, CORAL, 0.45), 0.72 - 0.05 * q.y - 0.2 * np.abs(q.x - w / 2) / w, 0.4, 0.86)
        q.fill(m & (np.abs(q.x - w / 2) < 0.3), CORAL, 0.92, 0, 0.9)
        s.pane(f'arm{i}', q)
    for i, h in ((0, 4.6), (1, 7.6)):
        q = s.pic(1, h, seed=547)
        m = np.abs(q.x - 0.25) < 0.26
        q.fill(m, JELLY, 0.62 - 0.03 * q.y, 0.2)
        q.g[m, :3], q.g[m, 3] = q.rgb[m], 255
        q.light(((q.y + 1.0) % 3.0 < 0.5) | (q.y > h - 0.5 if i else np.zeros_like(m)), BIO, 0.75)
        for f in ('', 'side'):
            for key in [k for k in s.areas if k == f'string{i}{f}' or k.startswith(f'string{i}{f}~')]:
                w_, h_, d_ = s.areas[key]['size']
                r = s.pic(1, h_)
                r.rgb, r.a, r.g = q.rgb[:r.H], q.a[:r.H], q.g[:r.H]
                K.paste(s.px, s.areas[key], s.k, {'front': r, 'back': r} if w_ else {'left': r, 'right': r})
    pearl_tex(s, 'pearl', 0.7)
    sh = s.pic(14, 14, seed=548)
    d = np.hypot(sh.x - 7, sh.y - 7) / 7
    sh.light(d < 1, VIOL, 0.7, alpha=np.clip(1 - d, 0, 1) ** 2 * 0.42)
    s.pane('shine', sh)


TRAILS = {
    's3bubbles': {'name': 'Bąble głębin', 'nameEn': 'Bubbles of the deep', 'particles': [
        {'type': 'falling_water', 'every': 1, 'count': 2}, {'type': 'firefly', 'every': 2, 'count': 1}, {'type': 'end_rod', 'every': 4},
        {'type': 'dust', 'every': 1, 'count': 4, 'size': 1.5, 'colors': [0x24E0F4, 0xECFFFF, 0x0A9ED6, 0x6E4ABA, 0x92F8FF, 0x30C0A4]}]},
}
PAINT = {'wings_s3manta': paint_wings, 'shirt_s3scale': paint_shirt, 'pants_s3scale': paint_pants, 'shoes_s3fins': paint_shoes, 'hands_s3coral': paint_hands, 'neck_s3pearls': paint_neck, 'face_s3diver': paint_face, 'back_s3shell': paint_back,
         'hat_s3poseidon': paint_hat, 'halo_s3pearls': paint_halo, 'aura_s3whirl': paint_aura, 'pet_s3jelly': paint_pet}


def items():
    _bind()
    return {'wings_s3manta': wings(), 'halo_s3pearls': halo(), 'hat_s3poseidon': hat(), 'pet_s3jelly': pet(), 'shirt_s3scale': shirt(), 'pants_s3scale': pants(), 'shoes_s3fins': shoes(), 'hands_s3coral': hands(),
            'neck_s3pearls': neck(), 'face_s3diver': face(), 'back_s3shell': back(), 'aura_s3whirl': aura()}
