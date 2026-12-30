"""The big wings of the Sklep (30 December, players: „skrzydła za małe … takie jak na BP”): nine of the first ones made anew under
their old ids, and the black ones a player asked for – never a word on a wing (the owner, 30 December). Built and painted like
the wings of the seasons (season_kit.Pic, gen_season's Wing and Sheet): 26 to 33 wide a side instead of 16, bones, blades and stones
that stand out, light that runs. What is small by nature stayed as it was: butterfly, fairy, dragonfly, leaf, pixel and cloud wings
(gen_cosmetics.py, gen_wardrobe.py).

gen_season.py takes them in with the seasons' things (BIG: no season, the plain id); gen_cosmetics.py puts them where the old ones stood.
    python3 tools/gen_season.py --sheet out.png blackwings angel … --yaw 0,180     look at them
"""
import math

import numpy as np

import season_kit as K
from season_kit import ramp, spline

box = Wing = spike = None  # from gen_season, see items()

BONE = ramp('#2a231c', '#4a3f33', '#6f6251', '#978871', '#bcae94', '#ddd2ba', '#f6f0df')
GOLD = ramp('#3a1c06', '#6b3a0c', '#a06416', '#cf9128', '#f0bd48', '#ffdf86', '#fff6cf')


def arm(w, joints, name='arm', **more):
    """Bones from joint to joint: joints = [(x, y, thick), …] on the wing; each bone moves with the piece it begins on."""
    for i, ((x, y, th), (x2, y2, _)) in enumerate(zip(joints, joints[1:])):
        ln = math.hypot(x2 - x, y2 - y)
        w.on(x, y, 0, box((0, -th / 2, -th / 2), (round(ln, 2), th, th), f'{name}{i}'), rot=(0, 0, round(math.degrees(math.atan2(y2 - y, x2 - x)), 2)), **more)


def stick(w, a, b, thick, tex, z=0.0, piece=None, **more):
    """One straight bone from a to b."""
    ln = math.hypot(b[0] - a[0], b[1] - a[1])
    w.on(a[0], a[1], z, box((0, -thick / 2, -thick / 2), (round(ln, 2), thick, thick), tex), rot=(0, 0, round(math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])), 2)), piece=piece, **more)


def curve(pts, f):
    """The point at f (0…1) of a line."""
    x = max(0, min(1, f)) * (len(pts) - 1)
    a, b, q = pts[int(x)], pts[min(len(pts) - 1, int(x) + 1)], x - int(x)
    return a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q


# ───────────────────────────── Anielskie: a seraph's, two pairs in one, ivory and gold ─────────────────────────────
IVORY = ramp('#8592b2', '#a9b6d2', '#c6d1e6', '#dde5f2', '#eef3fa', '#f9fbfe', '#ffffff')
DAWN = ramp('#c98a3a', '#e8b45a', '#ffd98a', '#ffeebb', '#fffae6')
ANGEL = (0, 7, 14, 21, 30)


def angel():
    w = Wing(30, 38, -15, ANGEL[1:-1])
    w.layer('w')
    w.layer('w', inflate=0.05, glow=True)
    w.layer('c', depth=1.6, top=-15, height=20)
    arm(w, [(0.2, 1.0, 2.0), (6.8, -4.6, 1.8), (13.6, -9.0, 1.6), (20.8, -10.6, 1.2), (28.0, -8.4, 1.0)])
    for x, y, s in ((6.9, -4.6, 2.7), (13.7, -9.1, 2.9), (20.9, -10.6, 2.1)):
        w.on(x, y, 0, box((-s / 2, -s / 2, -s / 2), (s, s, s), f'joint{s}'), rot=(0, 0, 45))
    w.on(13.7, -9.1, 0, box((-0.8, -0.8, -1.75), (1.6, 1.6, 3.5), 'gem'), rot=(0, 0, 45), glow=True, anim='pulse')
    w.on(1.2, 0.8, 0, box((-1.8, -1.8, -1.4), (3.6, 3.6, 2.8), 'root'), rot=(0, 0, 45))
    w.on(1.2, 0.8, 0, box((-1.0, -1.0, -1.75), (2, 2, 3.5), 'gem'), rot=(0, 0, 45), glow=True, anim='pulse')
    for i, (x, y, s) in enumerate(((5.0, 11.0, 0.5), (12.0, 17.0, 0.62), (20.0, 14.0, 0.55), (27.0, 6.0, 0.6), (17.0, 1.0, 0.45))):
        w.on(x, y, 0.8, box((-3.5, -3.5, 0), (7, 7, 0), 'star'), scale=s, anim='glint', glow=True, phase=round(i * 1.3, 3), rate=1.1 + 0.2 * i)
    return {'slot': 'wings', 'name': 'Anielskie', 'nameEn': 'Angel', 'density': 4, 'frames': 6, 'fps': 7, 'parts': w.parts(),
            'wing': {'rest': 24, 'spread': 4, 'idle': 5, 'beat': 30, 'tempo': 0.8, 'lag': 0.62, 'curl': 1.25, 'lift': 0.6, 'shape': 1, 'shiver': 0, 'tuck': 30}}


def paint_angel(s, t):
    p = s.pic(30, 38, seed=401)
    # the lower pair: long feathers that hang down from the root
    for i, (tx, ty) in enumerate(((14.6, 34.0), (12.0, 36.4), (9.2, 37.6), (6.4, 36.6), (3.8, 33.6))):
        K.feather(p, (1.6 + i * 0.1, 15.8), (tx, ty), 3.8, IVORY, bend=-0.10, v0=0.78, v1=0.42, line=0.6, lit=DAWN, t=t, phase=0.5 + i * 0.13, tipglow=0.22)
    tips = [(29.6, 20.0, 28.6, 7.2), (28.8, 25.0, 26.2, 5.8), (27.0, 29.2, 23.6, 5.0), (24.4, 31.6, 21.0, 4.6), (21.4, 32.4, 18.4, 4.8), (18.2, 31.6, 15.8, 5.4), (15.0, 29.8, 13.0, 6.6), (11.8, 27.4, 10.2, 8.2), (8.6, 24.8, 7.4, 10.2), (5.4, 22.0, 4.6, 12.2)]
    for i, (tx, ty, bx, by) in enumerate(tips):
        K.feather(p, (bx, by), (tx, ty), 4.0, IVORY, bend=-0.08, v0=0.98, v1=0.55, line=0.62, lit=DAWN, t=t, phase=i * 0.11, tipglow=0.26, barbs=0.09)
    s.wing('w', p, ANGEL)
    c = s.pic(30, 20, seed=402)
    line = spline([(0.4, 16.0), (6.8, 10.4), (13.6, 6.0), (20.8, 4.4), (29.0, 7.4)], n=12)
    for r, (n, off, ln, wd, v0, v1) in enumerate(((11, 2.6, 9.6, 3.5, 1.0, 0.80), (13, 1.0, 6.6, 2.9, 1.0, 0.86), (15, -0.3, 4.2, 2.5, 1.0, 0.93))):
        for j in range(n - 1, -1, -1):
            f = (j + 0.5 * (r % 2)) / n
            x, y = curve(line, f)
            K.feather(c, (x, y + off - 0.6), (x + 0.5 + f * 1.8, min(19.8, y + off + ln * (1 - 0.2 * f))), wd, IVORY, v0=v0, v1=v1, line=0.22, barbs=0.03, blunt=0.55, drop=0.16, shaft='#ffd98a')
    s.wing('c', c, ANGEL)
    gold = K.plate(GOLD, bevel=0.6, v=0.6, seed=7, tex=0.06, line=0.35)
    for i in range(4):
        s.box(f'arm{i}', all=gold)
    for z in (2.7, 2.9, 2.1):
        s.box(f'joint{z}', all=gold)
    s.box('root', all=gold)
    s.box('gem', all=K.glowing(DAWN, v=0.75, t=t))
    s.cross('star', K.star_pic(K.Pic(7, 7, 4), 3.5, 3.5, 3.3, DAWN))


# ───────────────────────────── Smocze: an old dragon's – horn, scales, a torn skin with fire under it ─────────────────────────────
SKIN = ramp('#14040a', '#2a0810', '#450e18', '#661622', '#8a212c', '#ad3338', '#cf5046')
SCALE = ramp('#0f0508', '#1e0a10', '#32121a', '#4b1c26', '#6b2c34', '#934a4a', '#c07a6e')
MAGMA = ramp('#5a1004', '#a62406', '#e24a0a', '#ff7d14', '#ffb02e', '#ffdd6a')
DRAGON = (0, 7.5, 15, 22, 31)


def membrane(p, fingers, hem, mat, seed, v=0.42, veins=None, t=0.0, line=0.7, fold=0.16, tears=(), sag=0.5):
    """Skin stretched between fingers ([[(x, y) … root to tip], …], the outermost first): a panel between each two, its hem hanging in a
    bow (`hem`: how deep each one is cut in), folds that run with the fingers, veins that may glow. Returns the whole mask."""
    whole = np.zeros((p.H, p.W), bool)
    for i, (a, b) in enumerate(zip(fingers, fingers[1:])):
        la, lb = spline(a, n=8) if len(a) > 2 else a, spline(b, n=8) if len(b) > 2 else b
        (ax, ay), (bx, by) = la[-1], lb[-1]
        # the hem: from tip to tip, drawn in towards the middle of the two roots
        rx, ry = (la[0][0] + lb[0][0]) / 2, (la[0][1] + lb[0][1]) / 2
        mx, my = (ax + bx) / 2, (ay + by) / 2
        d = hem[i] if isinstance(hem, (list, tuple)) else hem
        bow = K.bez((ax, ay), (mx + (rx - mx) * d * 2, my + (ry - my) * d * 2), (bx, by), n=16)
        m = p.poly(la + bow[1:-1] + lb[::-1])
        for (cx, cy, r) in tears:
            m &= ~p.ell(cx, cy, r, r * 0.7, 30)
        s, side, _ = K.along(p, m, [((la[j][0] + lb[min(len(lb) - 1, int(j * len(lb) / len(la)))][0]) / 2, (la[j][1] + lb[min(len(lb) - 1, int(j * len(lb) / len(la)))][1]) / 2) for j in range(len(la))])
        wide = max(0.5, np.abs(side[m]).max() if m.any() else 1)
        u = side / wide
        val = v + fold * np.cos(u * 7.5 + s * 1.2) * (0.35 + 0.65 * s) - 0.20 * (1 - np.abs(u)) + 0.14 * (1 - s) + 0.10 * (p.noise(1.4, seed + i, 3) - 0.5) + np.where(u > 0, -0.05, 0.05)
        p.fill(m, mat, val, 0.5)
        e = p.edge(m)
        p._over(e, mat[0] * 0.7, line)
        whole |= m
    if veins is not None:
        ids, e, own = p.cells(46, seed + 40, 1.0, 1.7)
        near = np.zeros_like(p.a)
        for f in fingers:
            q = p.line(spline(f, n=8) if len(f) > 2 else f, 3.4, 1.4)
            near = np.maximum(near, q)
        run = 0.5 + 0.5 * np.sin(math.tau * (t + p.noise(5, seed + 9, 1) * 1.5))
        inner = p.shrink(whole, 2)
        p.light(inner & (e < 0.17) & (near > 0), veins, 0.18 + 0.62 * run, alpha=0.35 + 0.6 * run, halo=0.4)
    return whole


def dragon():
    w = Wing(31, 40, -15, DRAGON[1:-1])
    w.layer('w')
    w.layer('w', inflate=0.05, glow=True)
    arm(w, [(0.0, 1.6, 3.0), (7.6, -5.0, 2.6), (15.0, -11.0, 2.4)])
    # the fingers: horn, the first one bent back over the top
    for i, (a, b, th) in enumerate((((15.0, -11.0), (22.2, -9.2), 1.8), ((22.0, -9.2), (30.4, -1.0), 1.2), ((15.0, -11.0), (22.6, 5.0), 1.5), ((15.0, -11.0), (15.6, 8.6), 1.5), ((14.8, -10.6), (8.6, 6.0), 1.4))):
        stick(w, a, b, th, f'finger{i}', z=0.05 * i)
    for i, (a, b, th) in enumerate((((22.6, 5.0), (27.0, 17.6), 1.0), ((15.6, 8.6), (17.4, 22.0), 1.0), ((8.6, 6.0), (7.4, 19.6), 1.0))):
        stick(w, a, b, th, f'tip{i}')
    for x, y, r in ((7.6, -5.0, 3.4), (15.0, -11.0, 3.8), (22.2, -9.2, 2.4)):
        w.on(x, y, 0, box((-r / 2, -r / 2, -r / 2), (r, r, r), f'knuckle{r}'), rot=(0, 0, 45))
    for x, y, ln, th, deg in ((15.2, -12.4, 8.0, 2.0, 24), (13.2, -11.6, 5.0, 1.5, -14), (7.4, -6.6, 4.6, 1.5, -10), (22.4, -10.2, 4.4, 1.3, 38), (4.0, -2.6, 3.2, 1.3, -20)):
        w.more.append((x, y, 0, spike('body', (0, 0, 0), ln, th, 'horn')['boxes'], (0, 0, deg), None, {}))
    for x, y, deg in ((30.4, -1.0, 135), (27.0, 17.6, 160), (17.4, 22.0, 172), (7.4, 19.6, 185)):
        w.more.append((x, y, 0, spike('body', (0, 0, 0), 2.6, 1.1, 'claw', steps=2)['boxes'], (0, 0, deg), None, {}))
    w.on(0.8, 1.6, 0, box((-1.9, -1.9, -1.9), (3.8, 3.8, 3.8), 'root'), rot=(0, 0, 45))
    return {'slot': 'wings', 'name': 'Smocze', 'nameEn': 'Dragon', 'density': 4, 'frames': 6, 'fps': 7, 'parts': w.parts(),
            'wing': {'rest': 26, 'spread': 5, 'idle': 4.5, 'beat': 34, 'tempo': 0.72, 'lag': 0.66, 'curl': 1.35, 'lift': 0.65, 'shape': 1, 'shiver': 0, 'tuck': 30}}


def scaly(mat, seed, v=0.5, size=0.9):
    """A face covered with little overlapping scales."""
    def face(w, h, name):
        p = K.plate(mat, bevel=0.5, v=v, seed=seed, line=0.45)(w, h, name)
        yy = p.y / size
        row = np.floor(yy)
        u = (p.x / size + 0.5 * (row % 2)) % 1 - 0.5
        lit_ = 0.20 * (1 - (yy - row)) - 0.55 * np.clip(np.hypot(u, (yy - row) * 0.9) - 0.52, 0, 1)
        p.rgb = np.clip(p.rgb * (1 + lit_[..., None] * 1.5), 0, 255)
        return p
    return face


def paint_dragon(s, t):
    p = s.pic(31, 40, seed=411)
    o = 15
    f1 = [(15.0, o - 11.0), (22.2, o - 9.2), (30.6, o - 0.6)]
    f2 = [(15.0, o - 11.0), (22.6, o + 5.0), (27.2, o + 18.6)]
    f3 = [(15.0, o - 11.0), (15.6, o + 8.6), (17.6, o + 23.4)]
    f4 = [(15.0, o - 11.0), (8.6, o + 6.0), (7.2, o + 21.0)]
    f5 = [(7.6, o - 5.0), (3.0, o + 4.0), (0.6, o + 13.6)]
    membrane(p, [f1, f2, f3, f4, f5], [0.26, 0.24, 0.24, 0.24], SKIN, 5, v=0.46, veins=MAGMA, t=t, tears=((25.0, 21.0, 0.9), (20.6, 27.0, 0.8), (11.6, 28.0, 0.9), (13.0, 31.0, 0.6)))
    s.wing('w', p, DRAGON)
    horn = K.plate(BONE, bevel=0.5, v=0.52, seed=3, line=0.4, sy=3.0)
    for i in range(2):
        s.box(f'arm{i}', all=scaly(SCALE, 5 + i, 0.55))
    for i in range(5):
        s.box(f'finger{i}', all=scaly(SCALE, 9 + i, 0.5, 0.7))
    for i in range(3):
        s.box(f'tip{i}', all=K.plate(SCALE, bevel=0.4, v=0.5, seed=i, line=0.3))
    for r in (3.4, 3.8, 2.4):
        s.box(f'knuckle{r}', all=scaly(SCALE, 21, 0.62))
    for i in range(3):
        s.box(f'horn{i}', all=horn)
        s.box(f'claw{i}', all=horn) if i < 2 else None
    s.box('root', all=scaly(SCALE, 23, 0.6))


# ───────────────────────────── Czarne: a fallen angel's – raven feathers spread high, red light that smoulders in them ─────────────────────────────
RAVEN = ramp('#030305', '#08080c', '#0f0f15', '#181821', '#232330', '#333345', '#4b4b63', '#6f6f8c')
BLOOD = ramp('#2c0206', '#5e040b', '#980a14', '#d2121d', '#ff2b34', '#ff6a60')
BLACK = (0, 7, 14, 22, 33)


def blackwings():
    w = Wing(33, 44, -22, BLACK[1:-1])
    w.layer('w')
    w.layer('w', inflate=0.05, glow=True)
    w.layer('c', depth=1.6, top=-22, height=27)
    # only a thorn at each joint: the wing is all feathers
    for x, y, ln, th, deg in ((7.0, -7.4, 3.4, 1.2, -16), (14.0, -13.6, 5.4, 1.6, 8), (22.0, -15.6, 3.2, 1.1, 30)):
        w.more.append((x, y, 0, spike('body', (0, 0, 0), ln, th, 'thorn')['boxes'], (0, 0, deg), None, {}))
    w.on(1.0, 0.8, 0, box((-1.7, -1.7, -1.4), (3.4, 3.4, 2.8), 'root'), rot=(0, 0, 45))
    w.on(1.0, 0.8, 0, box((-0.9, -0.9, -1.75), (1.8, 1.8, 3.5), 'eye'), rot=(0, 0, 45), glow=True, anim='pulse')
    # loose feathers that drift down from it
    for i, (x, y, s_, deg) in enumerate(((10.0, 16.0, 0.8, 24), (19.6, 17.6, 0.7, -18), (28.4, 8.0, 0.75, 40))):
        w.on(x, y, 0.6, box((-1.25, 0, 0), (2.5, 6, 0), 'loose'), scale=s_, rot=(0, 0, deg), anim='dangle', rate=1.5, phase=round(i * 2.1, 2))
    return {'slot': 'wings', 'name': 'Czarne', 'nameEn': 'Black', 'density': 4, 'frames': 6, 'fps': 6, 'parts': w.parts(),
            'wing': {'rest': 24, 'spread': 4, 'idle': 5, 'beat': 33, 'tempo': 0.82, 'lag': 0.64, 'curl': 1.3, 'lift': 0.62, 'shape': 1, 'shiver': 0, 'tuck': 32}}


def paint_blackwings(s, t):
    p = s.pic(33, 44, seed=421)
    o = 22
    # the flight feathers fan out from the wrist like fingers, the inner ones hang – from the outermost in
    tips = [(32.6, o - 14.6, 22.8, o - 13.8), (32.7, o - 8.4, 23.4, o - 11.8), (32.2, o - 1.8, 23.2, o - 9.8), (30.8, o + 4.6, 22.2, o - 8.6), (28.6, o + 10.4, 20.6, o - 8.0), (25.6, o + 15.4, 18.6, o - 7.6), (22.0, o + 19.2, 16.4, o - 7.0),
            (18.2, o + 21.4, 14.0, o - 6.0), (14.4, o + 21.0, 11.6, o - 4.6), (10.8, o + 18.6, 9.2, o - 3.0), (7.4, o + 15.4, 6.8, o - 1.4), (4.2, o + 12.0, 4.4, o + 0.0)]
    for i, (tx, ty, bx, by) in enumerate(tips):
        K.feather(p, (bx, by), (tx, ty), 4.3 - i * 0.04, RAVEN, bend=-0.11, v0=0.40, v1=0.66, line=0.9, lit=BLOOD, t=t, phase=i * 0.10, tipglow=0.24, barbs=0.12, drop=0.65)
    s.wing('w', p, BLACK)
    c = s.pic(33, 27, seed=422)
    line = spline([(0.2, o + 1.0), (7.0, o - 6.2), (14.0, o - 12.6), (22.0, o - 14.8), (30.0, o - 14.4)], n=12)
    for r, (n, off, ln, wd, v0, v1) in enumerate(((11, 2.6, 10.6, 3.7, 0.36, 0.64), (13, 1.2, 7.4, 3.1, 0.42, 0.70), (15, 0.0, 4.6, 2.6, 0.50, 0.78))):
        for j in range(n - 1, -1, -1):
            f = (j + 0.5 * (r % 2)) / n
            x, y = curve(line, f)
            deg = math.radians(94 - 66 * f ** 2.2)
            K.feather(c, (x, y + off - 0.8), (min(32.8, x + math.cos(deg) * ln), min(26.8, y + off + math.sin(deg) * ln * (1 - 0.15 * f))), wd, RAVEN, v0=v0, v1=v1, line=0.8, barbs=0.09, blunt=0.40, drop=0.55, shaft='#4b4b63')
    s.wing('c', c, BLACK)
    for i in range(3):
        s.box(f'thorn{i}', all=K.plate(RAVEN, bevel=0.45, v=0.50 + 0.08 * i, seed=8, line=0.4))
    s.box('eye', all=K.glowing(BLOOD, v=0.66, t=t))
    s.box('root', all=K.plate(RAVEN, bevel=0.6, v=0.46, seed=6, line=0.4))
    q = K.Pic(2.5, 6, 4, seed=3)
    K.feather(q, (1.25, 0.2), (1.35, 5.9), 2.3, RAVEN, bend=0.08, v0=0.4, v1=0.66, line=0.7, shaft='#8c0610', drop=0)
    s.pane('loose', q)


# ───────────────────────────── Ogniste: no feathers – a charred bone, and fire that blows out of it ─────────────────────────────
FIRE = ramp('#6a0c04', '#b82206', '#ee4c08', '#ff7f14', '#ffb02c', '#ffdc66', '#fff8d2')
CHAR = ramp('#060405', '#100a0a', '#1c1211', '#2c1d1a', '#432d27', '#64463c')
BLAZE = (0, 7, 14, 21, 30)


def phoenix():
    w = Wing(30, 42, -22, BLAZE[1:-1])
    w.layer('w', z=0.35, glow=True)
    w.layer('v', z=-0.35, glow=True)
    arm(w, [(0.0, 1.2, 2.6), (6.6, -3.8, 2.4), (13.6, -7.0, 2.2), (20.8, -7.4, 1.8), (28.4, -4.4, 1.2)])
    arm(w, [(0.0, 1.2, 2.72), (6.6, -3.8, 2.52), (13.6, -7.0, 2.32), (20.8, -7.4, 1.92), (28.4, -4.4, 1.32)], 'armg', glow=True)
    for x, y, r in ((6.6, -3.8, 3.2), (13.6, -7.0, 3.4), (20.8, -7.4, 2.6)):
        w.on(x, y, 0, box((-r / 2, -r / 2, -r / 2), (r, r, r), f'coal{r}'), rot=(0, 0, 45))
        w.on(x, y, 0, box((-r / 2, -r / 2, -r / 2), (r, r, r), f'coal{r}_g', 0.05), rot=(0, 0, 45), glow=True)
    w.on(1.0, 0.8, 0, box((-1.9, -1.9, -1.9), (3.8, 3.8, 3.8), 'heart'), rot=(0, 0, 45), glow=True, anim='pulse')
    for i, (x, y, k_) in enumerate(((3.6, -2.6, 0.55), (7.0, -5.6, 0.75), (10.4, -7.0, 0.62), (14.0, -8.8, 0.95), (17.6, -8.6, 0.66), (21.2, -8.8, 0.82), (25.0, -7.2, 0.6), (28.4, -5.2, 0.66))):
        w.on(x, y, 0, box((-2.5, -7, 0), (5, 7, 0), 'flame'), box((0, -7, -2.5), (0, 7, 5), 'flameside'), scale=k_, anim='flicker', glow=True, phase=round(i * 1.7, 3))
    return {'slot': 'wings', 'name': 'Ogniste', 'nameEn': 'Phoenix', 'density': 4, 'frames': 8, 'fps': 11, 'parts': w.parts(),
            'wing': {'rest': 25, 'spread': 3, 'idle': 6, 'beat': 33, 'tempo': 0.95, 'lag': 0.7, 'curl': 1.3, 'lift': 0.6, 'shape': 1, 'shiver': 0.5, 'tuck': 28}}


def tongue(p, base, tip, width, t, seed, mat=FIRE, hot=1.0):
    """One long tongue of fire from the bone outwards: it snakes, its light runs to the tip, the tip tears off."""
    bx, by = base
    ln = math.hypot(tip[0] - bx, tip[1] - by)
    ux, uy = (tip[0] - bx) / ln, (tip[1] - by) / ln
    nx, ny = -uy, ux
    spine = []
    for i in range(25):
        f = i / 24
        sway = (0.075 * math.sin(math.tau * (f * 1.15 - t) + seed) + 0.03 * math.sin(math.tau * (f * 2.4 - 2 * t) + seed * 2.3)) * ln * f ** 1.1
        spine.append((bx + ux * ln * f + nx * sway, by + uy * ln * f + ny * sway))
    s, d, _ = K.along(p, p.line(spine, width * 2.0, width * 0.8), spine)
    here = p.line(spine, width * 1.9, width * 0.4)
    n = p.noise(1.7, 31 + int(seed * 10) % 17, 2, sx=0.8, sy=1.6, dy=t)
    half = width / 2 * (0.62 + 1.0 * np.minimum(s, 0.3)) * np.clip(1.08 - np.clip(s - 0.3, 0, 1) ** 1.15 * 1.42, 0, 1)
    deep = 1 - np.abs(d) / np.maximum(half, 1e-3) - (1 - n) * 0.62 * s
    m = here & (deep > 0)
    p.light(m, mat, np.clip(deep * (1.02 - 0.62 * s) * hot + 0.10, 0, 0.999), alpha=np.clip(0.42 + deep * 1.9, 0, 0.96))
    return m


def paint_phoenix(s, t):
    o = 22
    line = spline([(0.2, o + 1.2), (6.6, o - 3.8), (13.6, o - 7.0), (20.8, o - 7.4), (28.4, o - 4.4)], n=12)
    for tex, seed, rows in (('w', 0.0, ((11, 1.0, 5.2, 0.92), (9, 0.72, 4.4, 1.05))), ('v', 2.6, ((10, 0.86, 4.8, 0.98), (9, 0.52, 3.8, 1.2)))):
        p = s.pic(30, 42, seed=431 + int(seed * 10))
        for r, (n, far, wd, hot) in enumerate(rows):
            for j in range(n):
                f = (j + 0.35 + 0.3 * (tex == 'v')) / n
                x, y = curve(line, f)
                # they stream down and outwards, the longest in the middle of the wing
                ln = (13.0 + 12.5 * math.sin(min(1, f * 1.15 + 0.12) * math.pi) ** 0.8) * far
                deg = math.radians(96 - 62 * f ** 1.5)
                tongue(p, (x, y), (min(29.2, x + math.cos(deg) * ln), min(41.4, y + math.sin(deg) * ln)), wd, t + j * 0.19 + r * 0.4, seed + j * 1.31 + r, hot=hot)
        s.wing(tex, p, BLAZE)

    def burnt(q, face):
        K.cracks(q, q.all, max(3, int(q.w * q.h / 3)), 7, FIRE, t, width=0.2, halo=0.6)
    for i in range(4):
        for name in (f'arm{i}', f'armg{i}'):
            s.box(name, all=K.plate(CHAR, bevel=0.5, v=0.5, seed=4 + i, line=0.4, then=burnt))
    for r in (3.2, 3.4, 2.6):
        s.box(f'coal{r}', all=K.plate(CHAR, bevel=0.6, v=0.52, seed=9, line=0.4, then=burnt))
    s.box('heart', all=K.glowing(FIRE, v=0.76, t=t))
    s.cross('flame', K.flame_pic(K.Pic(5, 7, 4, seed=3), FIRE, 1, t))


# ───────────────────────────── Lodowe: great swords of ice that float round a cold heart ─────────────────────────────
GLACIER = ramp('#06224e', '#0c3f7e', '#1a66b0', '#3793d8', '#6fbcee', '#aedff8', '#e2f6fe', '#ffffff')
RIME = ramp('#5fb4e6', '#93d6f6', '#c6eefd', '#eefbff', '#ffffff')
#: length, width, how far from the heart, degrees (0 = outwards, + = down), how far behind
SWORDS = ((23, 5.6, 4.6, -52, 0.0), (27, 6.2, 4.8, -30, 0.7), (26, 6.0, 5.0, -8, 0.0), (22, 5.4, 4.8, 15, 0.7), (18, 4.8, 4.4, 39, 0.0), (14, 4.2, 4.0, 64, 0.7))


def icewings():
    w = Wing(30, 34, -20, (8, 16))
    w.n = 1
    w.edges = [0, 30]
    w.on(2.6, 0.6, 0.4, box((-2.2, -2.2, -1.6), (4.4, 4.4, 3.2), 'heart'), rot=(0, 0, 45), clear=True)
    w.on(2.6, 0.6, 0.4, box((-1.3, -1.3, -1.1), (2.6, 2.6, 2.2), 'core'), rot=(0, 0, 45), glow=True, anim='pulse')
    for i, (ln, wd, off, deg, z) in enumerate(SWORDS):
        a = math.radians(deg)
        x, y = 2.6 + math.cos(a) * off, 0.6 + math.sin(a) * off
        for tex, more in (('sword', {'clear': True}), ('sword', {'glow': True})):
            g = 'glow' in more
            w.on(round(x, 3), round(y, 3), z, box((0, -wd / 2, -0.45), (ln, wd, 0.9), f'{tex}{i}' + ('_g' if g else ''), 0.04 if g else 0), rot=(0, 0, deg), piece=0, anim='dangle', rate=0.22, phase=round(i * 0.9, 2), **more)
        # what broke off: a splinter near every point
        sx, sy = 2.6 + math.cos(a + 0.13) * (off + ln * 0.93), 0.6 + math.sin(a + 0.13) * (off + ln * 0.93)
        w.on(round(sx, 3), round(sy, 3), 0.4, *spike('body', (0, 1.4, 0), 3.2, 1.3, 'splinter')['boxes'], rot=(0, 0, deg + 62), piece=0, clear=True, anim='dangle', rate=0.6, phase=round(i * 1.7, 2))
    for i, (x, y) in enumerate(((10.0, -9.0), (20.0, -8.0), (25.0, 1.0), (18.0, 9.0), (9.0, 13.0))):
        w.on(x, y, 1.2, box((-3.5, -3.5, 0), (7, 7, 0), 'flake'), scale=0.44, piece=0, anim='glint', glow=True, phase=round(i * 1.27, 3), rate=1.2 + 0.2 * i)
    return {'slot': 'wings', 'name': 'Lodowe', 'nameEn': 'Frost', 'density': 4, 'frames': 6, 'fps': 6, 'parts': w.parts(),
            'wing': {'rest': 24, 'spread': 4, 'idle': 4.5, 'beat': 27, 'tempo': 0.8, 'lag': 0.4, 'curl': 1.0, 'lift': 0.6, 'shape': 0, 'shiver': 0.2, 'tuck': 34}}


def paint_icewings(s, t):
    for i, (ln, wd, off, deg, z) in enumerate(SWORDS):
        p = s.pic(ln, wd, seed=441 + i)
        h = wd / 2
        m = K.shard(p, [(0.0, h), (ln * 0.10, h - wd * 0.30), (ln * 0.34, h - wd * 0.44), (ln * 0.36, h - wd * 0.5), (ln * 0.62, h - wd * 0.40), (ln - 0.1, h + 0.1), (ln * 0.70, h + wd * 0.36), (ln * 0.46, h + wd * 0.5), (ln * 0.42, h + wd * 0.40), (ln * 0.12, h + wd * 0.28)], GLACIER, ((0, h), (ln, h)), v=0.42, line=0.45, drop=0, alpha=0.93, lit=0.24)
        # facets across it, a frozen core, a light that runs to the point
        for f, tilt in ((0.24, 0.5), (0.43, -0.6), (0.6, 0.45), (0.76, -0.4)):
            q = p.line([(ln * f - tilt * h, 0), (ln * f + tilt * h, wd)], 0.24) & p.shrink(m, 1)
            p.fill(q, GLACIER, 0.86, 0, 0.75)
            p.shade(p.rect(ln * f, 0, ln * f + ln * 0.09, wd) & p.shrink(m, 1), 1.18)
        u = p.x / ln
        core = p.poly([(ln * 0.05, h), (ln * 0.3, h - 0.55), (ln * 0.86, h), (ln * 0.3, h + 0.55)]) & m
        run = np.clip(np.sin(math.tau * (u * 0.8 - t + i * 0.12)), 0, 1) ** 2
        p.light(core, RIME, 0.35 + 0.6 * run, alpha=0.35 + 0.6 * run)
        p.light(p.edge(m) & ((p.y < h) | (u > 0.8)), RIME, 0.40 + 0.5 * run, alpha=0.6)
        bub = p.noise(0.5, 5, 1) > 0.93
        p.fill(bub & p.shrink(m, 2), GLACIER, 0.97, 0, 0.8)
        s.box(f'sword{i}', front=p, back=p.flip())
    s.box('heart', all=K.plate(GLACIER, bevel=0.9, v=0.62, seed=3, line=0.3, amp=0.7))
    s.box('core', all=K.glowing(RIME, v=0.8, t=t))
    for i in range(3):
        s.box(f'splinter{i}', all=K.plate(GLACIER, bevel=0.4, v=0.66 + 0.1 * i, seed=5, line=0.2, amp=0.6))
    fl = K.Pic(7, 7, 4)
    for a in range(3):
        dx, dy = math.cos(a * math.pi / 3 + 0.52), math.sin(a * math.pi / 3 + 0.52)
        fl.light(fl.line([(3.5 - dx * 3.1, 3.5 - dy * 3.1), (3.5 + dx * 3.1, 3.5 + dy * 3.1)], 0.42), RIME, 0.95)
        for sgn in (-1, 1):
            for off in (0.62, -0.62):
                ex, ey = 3.5 + sgn * dx * 1.9, 3.5 + sgn * dy * 1.9
                aa = math.atan2(dy * sgn, dx * sgn) + off
                fl.light(fl.line([(ex, ey), (ex + math.cos(aa) * 1.1, ey + math.sin(aa) * 1.1)], 0.36), RIME, 0.85)
    s.cross('flake', fl) if 'flakeside_g' in s.areas or 'flakeside' in s.areas else s.pane('flake', fl)


# ───────────────────────────── Nietoperza: a vampire lord's – black silk skin, thin bones, a blood moon behind ─────────────────────────────
NIGHT = ramp('#07040d', '#110a1e', '#1d1131', '#2c1a48', '#402762', '#5a3a83', '#7d58ab')
BONEV = ramp('#120c1a', '#231832', '#38294c', '#54406c', '#7a6494', '#a994c2')
VIOLET = ramp('#3a0a6e', '#6a18b8', '#9c36f0', '#c670ff', '#e6b4ff', '#faeaff')
BAT = (0, 7, 15, 23, 32)


def batwings():
    w = Wing(32, 44, -24, BAT[1:-1])
    w.layer('w')
    w.layer('w', inflate=0.05, glow=True)
    arm(w, [(0.0, 1.2, 2.0), (7.0, -6.6, 1.8), (15.4, -15.6, 1.8)])
    for i, (a, b, c_) in enumerate((((15.4, -15.6), (24.6, -14.0), (31.6, -5.2)), ((15.4, -15.6), (24.4, -5.0), (29.6, 6.6)), ((15.4, -15.6), (18.8, -1.4), (20.8, 13.0)), ((15.0, -15.2), (12.2, 0.0), (11.4, 14.6)))):
        stick(w, a, b, 1.1, f'finger{i}', z=0.04 * i)
        stick(w, b, c_, 0.75, f'tip{i}')
    w.on(7.0, -6.6, 0, box((-1.3, -1.3, -1.3), (2.6, 2.6, 2.6), 'knuckle2.6'), rot=(0, 0, 45))
    w.on(15.4, -15.6, 0, box((-1.5, -1.5, -1.5), (3, 3, 3), 'knuckle3'), rot=(0, 0, 45))
    w.on(15.4, -15.6, 0, box((-0.75, -0.75, -1.85), (1.5, 1.5, 3.7), 'eye'), rot=(0, 0, 45), glow=True, anim='pulse')
    # the thumb: a hook over the wrist
    w.more.append((15.4, -17.0, 0, spike('body', (0, 0, 0), 6.4, 1.5, 'claw')['boxes'], (0, 0, -24), None, {}))
    w.more.append((16.8, -16.4, 0, spike('body', (0, 0, 0), 4.0, 1.2, 'claw')['boxes'], (0, 0, 28), None, {}))
    w.on(0.9, 1.0, 0, box((-1.5, -1.5, -1.5), (3, 3, 3), 'root'), rot=(0, 0, 45))
    # little bats that hang under the hem and stir
    for i, (x, y, s_) in enumerate(((16.0, 9.0, 0.55), (24.8, 5.4, 0.6), (6.6, 10.4, 0.5))):
        w.on(x, y, 0.4, box((-3.5, 0, 0), (7, 5, 0), 'bat'), scale=s_, anim='dangle', rate=1.4, phase=round(i * 2.1, 2))
    return {'slot': 'wings', 'name': 'Nietoperza', 'nameEn': 'Bat', 'density': 4, 'frames': 6, 'fps': 6, 'parts': w.parts(),
            'wing': {'rest': 25, 'spread': 5, 'idle': 5, 'beat': 35, 'tempo': 1.0, 'lag': 0.7, 'curl': 1.4, 'lift': 0.6, 'shape': 1, 'shiver': 0, 'tuck': 32}}


def paint_batwings(s, t):
    p = s.pic(32, 44, seed=451)
    o = 24
    f1 = [(15.4, o - 15.6), (24.6, o - 14.0), (31.8, o - 5.0)]
    f2 = [(15.4, o - 15.6), (24.4, o - 5.0), (29.8, o + 7.2)]
    f3 = [(15.4, o - 15.6), (18.8, o - 1.4), (21.0, o + 14.0)]
    f4 = [(15.0, o - 15.2), (12.2, o + 0.0), (11.4, o + 15.6)]
    f5 = [(7.0, o - 6.6), (3.6, o + 1.0), (1.0, o + 9.4)]
    m = membrane(p, [f1, f2, f3, f4, f5], [0.20, 0.23, 0.23, 0.20], NIGHT, 7, v=0.44, fold=0.18, line=0.6)
    # the moon shines through the skin: a disc over the two middle panels, bats before it
    moon = np.hypot(p.x - 16.6, p.y - (o - 1.6))
    disc = m & (moon < 5.6)
    p.light(disc, VIOLET, 0.34 + 0.10 * p.noise(2.0, 4, 2) + 0.05 * math.sin(math.tau * t) - 0.02 * moon, alpha=0.50)
    ring = m & (np.abs(moon - 5.7) < 0.28)
    p.light(ring, VIOLET, 0.72 + 0.1 * math.sin(math.tau * t), alpha=0.9, halo=0.8)
    # its hem burns violet
    hem = p.edge(m, 2) & (p.y > o - 3)
    run = 0.5 + 0.5 * np.sin(math.tau * (t - p.x / 16))
    p.light(hem, VIOLET, 0.30 + 0.42 * run, alpha=0.55 + 0.4 * run, halo=0.55)
    for x, y, k_ in ((14.6, o - 3.4, 0.9), (18.2, o + 0.2, 0.7), (16.6, o + 1.9, 0.5)):
        pts = [(-2.6, -1.0), (-1.5, -0.5), (-1.0, -1.1), (-0.45, -0.6), (0.0, -0.9), (0.45, -0.6), (1.0, -1.1), (1.5, -0.5), (2.6, -1.0), (2.1, 0.3), (1.2, 0.1), (0.7, 0.8), (0, 1.1), (-0.7, 0.8), (-1.2, 0.1), (-2.1, 0.3)]
        p.put(p.poly([(x + a * k_, y + b * k_) for a, b in pts]) & m, '#08040f')
    s.wing('w', p, BAT)
    for i in range(2):
        s.box(f'arm{i}', all=K.plate(BONEV, bevel=0.45, v=0.52, seed=3 + i, line=0.4, sy=2.5))
    for i in range(4):
        s.box(f'finger{i}', all=K.plate(BONEV, bevel=0.35, v=0.52, seed=5 + i, line=0.3, sy=2.5))
        s.box(f'tip{i}', all=K.plate(BONEV, bevel=0.3, v=0.56, seed=9 + i, line=0.25, sy=2.5))
    for z in ('knuckle2.6', 'knuckle3', 'root'):
        s.box(z, all=K.plate(BONEV, bevel=0.6, v=0.56, seed=6, line=0.4))
    s.box('eye', all=K.glowing(VIOLET, v=0.7, t=t))
    for i in range(3):
        s.box(f'claw{i}', all=K.plate(BONE, bevel=0.4, v=0.56, seed=8, line=0.4))
    b = K.Pic(7, 5, 4, seed=2)
    b.relief(b.poly([(3.1, 0), (3.9, 0), (4.3, 1.0), (6.9, 1.6), (6.6, 3.0), (5.6, 2.5), (5.0, 3.6), (4.2, 2.9), (4.1, 4.2), (3.9, 4.9), (3.5, 4.4), (3.1, 4.9), (2.9, 4.2), (2.8, 2.9), (2.0, 3.6), (1.4, 2.5), (0.4, 3.0), (0.1, 1.6), (2.7, 1.0)]), NIGHT, 0.5, 0.5, line=0.5, drop=0)
    for x in (3.1, 3.8):
        b.light(b.rect(x, 3.7, x + 0.26, 3.96), VIOLET, 0.95)
    s.pane('bat', b)


# ───────────────────────────── Mechaniczne: a jet's – armour plates, neon seams, two engines that burn ─────────────────────────────
NEON = ramp('#04485a', '#0a8aa6', '#1cc8e8', '#7aeefc', '#d6fbff', '#ffffff')
PLATE = ramp('#0c0f14', '#181d26', '#262e3a', '#384454', '#506074', '#73869c', '#a4b5c8', '#dfe8f0')
JET = (0, 8, 16, 23, 32)
#: the five blades: where they are hinged, how long, how wide, degrees, how far behind
FINS = ((27.0, -8.0, 17.0, 4.4, 62, 0.0), (21.6, -8.4, 22.0, 5.0, 70, 0.7), (16.0, -7.2, 24.0, 5.2, 78, 0.0), (10.6, -4.6, 21.0, 5.0, 86, 0.7), (5.6, -1.6, 16.0, 4.6, 94, 0.0))


def mech():
    w = Wing(32, 40, -14, JET[1:-1])
    arm(w, [(0.0, 1.0, 3.4), (8.0, -5.0, 3.0), (16.0, -8.4, 2.8), (23.4, -9.0, 2.2), (31.0, -6.0, 1.4)])
    arm(w, [(0.0, 1.0, 3.5), (8.0, -5.0, 3.1), (16.0, -8.4, 2.9), (23.4, -9.0, 2.3), (31.0, -6.0, 1.5)], 'armg', glow=True)
    for i, (x, y, ln, wd, deg, z) in enumerate(FINS):
        for g in (False, True):
            w.on(x, y, z, box((0, -wd / 2, -0.5), (ln, wd, 1.0), f'fin{i}' + ('_g' if g else ''), 0.045 if g else 0), rot=(0, 0, deg), **({'glow': True} if g else {}))
        w.on(x, y, z, box((-1.3, -1.3, -1.0), (2.6, 2.6, 2.0), 'hinge'), rot=(0, 0, 45))
    # gears that turn at the elbow and the wrist
    for x, y, k_, r in ((8.0, -5.0, 1.0, 1.0), (16.0, -8.4, 1.15, -0.7), (23.4, -9.0, 0.8, 1.2)):
        w.on(x, y, 0, box((-3, -3, -1.75), (6, 6, 3.5), 'gear'), scale=k_, anim='rotor', rate=0.16 * r)
        w.on(x, y, 0, box((-0.9, -0.9, -2.05), (1.8, 1.8, 4.1), 'lamp'), scale=k_, glow=True, anim='pulse')
    # the engines, over the arm: a can, a hot ring, a flame that shoots down
    for i, (x, y, k_) in enumerate(((12.0, -10.2, 1.0), (19.8, -11.6, 0.8))):
        w.on(x, y, 0.4, box((-1.7, -3.0, -1.7), (3.4, 7.0, 3.4), 'engine'), box((-1.2, -4.2, -1.2), (2.4, 1.2, 2.4), 'intake'), scale=k_, rot=(0, 0, 14))
        w.on(x, y, 0.4, box((-1.45, 4.0, -1.45), (2.9, 0.7, 2.9), 'ring'), scale=k_, rot=(0, 0, 14), glow=True)
        w.on(round(x - math.sin(math.radians(14)) * 4.4 * k_, 3), round(y + math.cos(math.radians(14)) * 4.4 * k_, 3), 0.4, box((-2.5, -7, 0), (5, 7, 0), 'jet'), box((0, -7, -2.5), (0, 7, 5), 'jetside'), scale=round(0.62 * k_, 3), rot=(0, 0, 194), anim='flicker', glow=True, phase=round(i * 1.9, 2))
    w.on(1.0, 0.8, 0, box((-2.1, -2.1, -2.0), (4.2, 4.2, 4.0), 'root'), rot=(0, 0, 45))
    w.on(1.0, 0.8, 0, box((-1.0, -1.0, -2.3), (2.0, 2.0, 4.6), 'lamp'), rot=(0, 0, 45), glow=True, anim='pulse')
    return {'slot': 'wings', 'name': 'Mechaniczne', 'nameEn': 'Mechanical', 'density': 4, 'frames': 6, 'fps': 9, 'parts': w.parts(),
            'wing': {'rest': 23, 'spread': 0, 'idle': 3, 'beat': 24, 'tempo': 0.9, 'lag': 0.35, 'curl': 0.95, 'lift': 0.45, 'shape': 0, 'shiver': 0.25, 'tuck': 30}}


def paint_mech(s, t):
    def seam(q, face):
        if q.w > 3:
            q.light(q.line([(0.6, q.h / 2), (q.w - 0.6, q.h / 2)], 0.3), NEON, 0.4 + 0.5 * np.clip(np.sin(math.tau * (q.x / 9 - t)), 0, 1))
            for x in (0.9, q.w - 0.9):
                K.rivets(q, [(x, 0.55), (x, q.h - 0.55)], PLATE, 0.26)
    for i in range(4):
        for name in (f'arm{i}', f'armg{i}'):
            s.box(name, all=K.plate(PLATE, bevel=0.6, v=0.44, seed=4 + i, line=0.5, then=seam))
    for i, (x, y, ln, wd, deg, z) in enumerate(FINS):
        p = s.pic(ln, wd, seed=461 + i)
        h = wd / 2
        m = p.poly([(0, h - 1.3), (1.6, h - wd * 0.46), (ln * 0.58, h - wd * 0.5), (ln * 0.66, h - wd * 0.36), (ln * 0.86, h - wd * 0.36), (ln, h + wd * 0.18), (ln * 0.9, h + wd * 0.5), (ln * 0.3, h + wd * 0.5), (ln * 0.24, h + wd * 0.34), (0, h + 1.0)])
        p.relief(m, PLATE, 0.50, 0.6, amp=0.4, tex=(p.noise(1.4, 3, 2) - 0.5) * 0.10, line=0.6, drop=0)
        # plates screwed on plates, a dark slot, the light in it
        a = p.poly([(1.4, h - wd * 0.3), (ln * 0.46, h - wd * 0.34), (ln * 0.52, h + wd * 0.02), (ln * 0.2, h + wd * 0.06)])
        p.relief(a & m, PLATE, 0.62, 0.4, line=0.45, drop=0.5)
        b = p.poly([(ln * 0.62, h - wd * 0.18), (ln * 0.84, h - wd * 0.18), (ln * 0.94, h + wd * 0.18), (ln * 0.7, h + wd * 0.18)])
        p.relief(b & m, PLATE, 0.34, 0.4, line=0.5, drop=0.4)
        slot = p.line([(ln * 0.24, h + wd * 0.22), (ln * 0.62, h + wd * 0.24), (ln * 0.7, h + wd * 0.34), (ln * 0.9, h + wd * 0.34)], 0.62) & m
        p.put(slot, '#05080c')
        run = np.clip(np.sin(math.tau * (p.x / ln - t + i * 0.13)), 0, 1)
        p.light(p.line([(ln * 0.25, h + wd * 0.22), (ln * 0.62, h + wd * 0.24), (ln * 0.7, h + wd * 0.34), (ln * 0.89, h + wd * 0.34)], 0.3) & m, NEON, 0.42 + 0.5 * run, halo=0.75)
        p.light(p.edge(m) & (p.x > ln * 0.86), NEON, 0.55 + 0.35 * run)
        for k_ in range(3):
            p.put(p.rect(ln * 0.30 + k_ * 1.0, h - wd * 0.24, ln * 0.30 + k_ * 1.0 + 0.36, h - wd * 0.06), '#0a0d12', 0.9)
        K.rivets(p, [(1.2, h), (ln * 0.5, h + wd * 0.38), (ln * 0.57, h - wd * 0.36)], PLATE, 0.32)
        s.box(f'fin{i}', front=p, back=p.flip())

        def rim(ww, hh, face, m=m):
            r = K.plate(PLATE, bevel=0.2, v=0.36, seed=3)(ww, hh, face)
            if face in ('top', 'bottom'):
                r.a[:, ~(m[0] if face == 'top' else m[-1])[:r.W]] = 0
            else:
                r.a[:] = 0
            return r
        s.box(f'fin{i}', top=rim, bottom=rim)
    dark = K.plate(PLATE, bevel=0.6, v=0.34, seed=5, line=0.5)
    s.box('hinge', all=dark)
    s.box('root', all=K.plate(PLATE, bevel=0.7, v=0.48, seed=6, line=0.5))

    def gear(ww, hh, face):
        q = K.Pic(ww, hh, 4, seed=4)
        if face not in ('front', 'back'):
            return q
        r, a = np.hypot(q.x - 3, q.y - 3), np.arctan2(q.y - 3, q.x - 3)
        q.relief((r < 2.35) | ((r < 2.95) & (np.cos(a * 8) > 0.05)), PLATE, 0.56, 0.45, line=0.55, drop=0)
        q.relief((r < 1.65) & (r > 1.1), PLATE, 0.36, 0.3, line=0.4, drop=0.4)
        return q
    s.box('gear', front=gear, back=gear)
    s.box('lamp', all=K.glowing(NEON, v=0.72, t=t))
    s.box('engine', all=K.plate(PLATE, bevel=0.5, v=0.55, seed=8, line=0.5, then=lambda q, face: [q.put(q.rect(0.4, y, q.w - 0.4, y + 0.3), '#0a0d12', 0.75) for y in (1.6, 2.4, 3.2)] and None if face not in ('top', 'bottom') else None))
    s.box('intake', all=dark)
    s.box('ring', all=K.glowing(NEON, v=0.6, t=t))
    s.cross('jet', K.flame_pic(K.Pic(5, 7, 4, seed=3), NEON, 1, t))


# ───────────────────────────── Galaktyka: a piece of the night sky cut out like a wing, a galaxy turning in it ─────────────────────────────
SPACE = ramp('#03030e', '#080a24', '#0f123e', '#1b1a5e', '#312480', '#5231a6', '#7f46c8', '#b36ce6', '#e4a6fa')
STARS = ramp('#4a6ad8', '#86b0ff', '#c4e0ff', '#ffffff')
CORE = ramp('#b83ac8', '#ff7ad0', '#ffc6e2', '#fff4ea', '#ffffff')
COSMOS = (0, 8, 16, 24, 33)


def galaxy():
    w = Wing(33, 44, -20, COSMOS[1:-1])
    w.layer('w')
    w.layer('w', inflate=0.05, glow=True)
    # planets that go round in front of it
    for i, (x, y, r, tex) in enumerate(((6.4, 10.0, 2.6, 'moon'), (25.4, -9.4, 3.2, 'gas'), (24.0, 10.2, 2.0, 'red'))):
        w.on(x, y, 0.6, box((-r / 2, -r / 2, -r / 2), (r, r, r), tex), anim='dangle', rate=0.9, phase=round(i * 1.9, 2), rot=(0, 0, 18))
    w.on(25.4, -9.4, 0.6, box((-3.5, -0.0, -3.5), (7, 0, 7), 'rings'), rot=(18, 0, -20), anim='dangle', rate=0.9, phase=1.9)
    for i, (x, y, s_) in enumerate(((3.6, -4.0, 0.5), (10.6, -13.6, 0.66), (19.6, -17.4, 0.62), (30.0, -6.0, 0.7), (28.0, 6.0, 0.5), (17.4, 15.4, 0.66), (9.0, 17.0, 0.5))):
        w.on(x, y, 0.5, box((-3.5, -3.5, 0), (7, 7, 0), 'star'), scale=s_, anim='glint', glow=True, phase=round(i * 1.1, 3), rate=1 + 0.17 * i)
    w.on(1.2, 1.0, 0, box((-1.7, -1.7, -1.4), (3.4, 3.4, 2.8), 'root'), rot=(0, 0, 45), glow=True, anim='pulse')
    return {'slot': 'wings', 'name': 'Galaktyczne', 'nameEn': 'Galaxy', 'density': 4, 'frames': 8, 'fps': 7, 'parts': w.parts(),
            'wing': {'rest': 24, 'spread': 4, 'idle': 5, 'beat': 28, 'tempo': 0.7, 'lag': 0.6, 'curl': 1.2, 'lift': 0.55, 'shape': 0, 'shiver': 0, 'tuck': 30}}


def paint_galaxy(s, t):
    p = s.pic(33, 44, seed=471)
    o = 20
    # cut like flame and feather at once: five points outside, two trains below
    out = spline([(0.4, o + 0.6), (4.0, o - 6.0), (9.4, o - 12.4), (15.0, o - 17.6), (21.6, o - 19.6)], n=8)
    pts = out + [(20.4, o - 15.8), (27.6, o - 15.4), (32.6, o - 10.6), (27.4, o - 9.0), (32.8, o - 3.6), (32.0, o + 2.4), (27.2, o - 0.4), (29.8, o + 5.6), (28.6, o + 11.2), (24.0, o + 6.6), (24.2, o + 12.8), (20.8, o + 18.4), (17.4, o + 12.0), (15.6, o + 18.0), (11.6, o + 23.4), (10.0, o + 16.0), (6.6, o + 18.6), (4.2, o + 14.4), (4.6, o + 8.0), (1.6, o + 5.2)]
    m = p.poly(pts)
    n1, n2 = p.noise(6.5, 1, 4), p.noise(3.4, 8, 3)
    cx, cy = 16.4, o - 1.4
    dx, dy = p.x - cx, (p.y - cy) / 0.72
    turned = 0.35
    rx, ry = dx * math.cos(turned) - dy * math.sin(turned), dx * math.sin(turned) + dy * math.cos(turned)
    r, a = np.hypot(rx, ry), np.arctan2(ry, rx)
    arms = 0.5 + 0.5 * np.cos(2 * a - 2.9 * np.log(r + 0.7) + math.tau * t)
    spiral = np.clip(arms, 0, 1) ** 2.2 * np.exp(-r / 7.6) * np.clip(r / 1.4, 0, 1)
    val = 0.10 + 0.52 * np.clip(n1 - 0.34, 0, 1) + 0.20 * (n2 - 0.4) + 0.50 * spiral
    p.fill(m, SPACE, val, 0.8)
    p.light(m & (spiral > 0.20), SPACE, 0.50 + 0.62 * spiral, alpha=np.clip(spiral * 1.7, 0, 0.95))
    heart = np.exp(-(r / 2.1) ** 2)
    p.light(m & (heart > 0.12), CORE, 0.25 + 0.75 * heart, alpha=np.clip(heart * 1.5, 0, 1))
    rnd = np.random.RandomState(9)
    ys, xs = np.nonzero(p.shrink(m, 2))
    for i in range(150):
        j = rnd.randint(len(ys))
        q = np.zeros_like(m)
        q[ys[j], xs[j]] = True
        big = i % 9 == 0
        if big:
            q |= p.shift(q, 1, 0) | p.shift(q, -1, 0) | p.shift(q, 0, 1) | p.shift(q, 0, -1)
        tw = 0.5 + 0.5 * math.sin(math.tau * (t + rnd.uniform()))
        p.light(q & m, STARS, 0.35 + 0.62 * (tw if i % 3 == 0 else 0.7), alpha=0.95, halo=0.7 if big else 0)
    # its edge: a rim of light, blue below, pink above
    e = p.edge(m, 2)
    run = 0.5 + 0.5 * np.sin(math.tau * (t + (p.x + p.y) / 24))
    p.light(e, K.blend(ramp('#3a5cff', '#6fa8ff', '#c0e4ff'), ramp('#b23aff', '#ec7aff', '#ffd2ff'), 0.5), 0.30 + 0.62 * run, halo=0.5)
    s.wing('w', p, COSMOS)
    s.box('moon', all=K.plate(ramp('#3a3c4c', '#5c5f74', '#8a8ea6', '#bcc0d4', '#eceef8'), bevel=0.8, v=0.6, seed=2, tex=0.22, cell=0.8))

    def bands(ww, hh, face):
        q = K.plate(ramp('#5a2a1c', '#9a5230', '#d08a4c', '#f0be7c', '#ffe8bc'), bevel=0.9, v=0.6, seed=3)(ww, hh, face)
        for y in (0.8, 1.7, 2.3):
            q.shade(q.rect(0, y, 9, y + 0.3), 0.72)
        return q
    s.box('gas', all=bands)
    s.box('red', all=K.plate(ramp('#3a0c12', '#7a1c1e', '#b8402c', '#e4785a', '#ffc0a0'), bevel=0.7, v=0.55, seed=4, tex=0.2, cell=0.6))
    q = K.Pic(7, 7, 4, seed=1)
    d = np.hypot(q.x - 3.5, q.y - 3.5)
    q.fill((d > 2.3) & (d < 3.45), ramp('#6a4a34', '#a87e54', '#dcb888', '#fff0d0'), 0.4 + 0.5 * np.sin(d * 9) ** 2, 0.3)
    s.box('rings', top=q, bottom=q)
    s.box('root', all=K.glowing(CORE, v=0.6, t=t))
    s.cross('star', K.star_pic(K.Pic(7, 7, 4), 3.5, 3.5, 3.3, STARS)) if 'starside_g' in s.areas else s.pane('star', K.star_pic(K.Pic(7, 7, 4), 3.5, 3.5, 3.3, STARS))


# ───────────────────────────── Kryształowe: a cathedral window – cut panes in every colour, leaded with gold ─────────────────────────────
PANES = [ramp('#3c0a34', '#7a1862', '#c42e92', '#f468c0', '#ffb6e2', '#fff0fa'), ramp('#200c50', '#40209a', '#6e42dc', '#a07cfa', '#d2c0ff', '#f6f0ff'),
         ramp('#06285c', '#0e50a4', '#2484e4', '#64b6fc', '#b2e0ff', '#eefaff'), ramp('#043c3c', '#087270', '#18b0a4', '#5ce4d0', '#b4fcee', '#f0fffb'),
         ramp('#5a2404', '#a0500a', '#e48a1a', '#ffbe48', '#ffe49c', '#fffae0')]
WINDOW = (0, 8, 16, 24, 32)


def crystalwings():
    w = Wing(32, 44, -19, WINDOW[1:-1])
    w.layer('w', clear=True)
    w.layer('w', inflate=0.05, glow=True)
    arm(w, [(0.0, 1.0, 1.8), (8.0, -7.2, 1.6), (16.2, -13.8, 1.5), (24.6, -14.8, 1.2)])
    # cut stones where the leads meet
    for i, (x, y, r, tex) in enumerate(((8.0, -7.2, 3.0, 'ga'), (16.2, -13.8, 3.6, 'gb'), (24.6, -14.8, 2.6, 'gc'))):
        w.on(x, y, 0, box((-r / 2, -r / 2, -r / 2), (r, r, r), tex + 'set', -0.1), rot=(0, 0, 45))
        w.on(x, y, 0, box((-r / 3, -r / 3, -r / 2 - 0.35), (round(r / 1.5, 3), round(r / 1.5, 3), r + 0.7), tex), rot=(0, 0, 45), glow=True, anim='pulse')
    for x, y, ln, th, deg, tex in ((4.2, -4.4, 4.0, 1.3, -12, 'ca'), (8.6, -8.8, 5.6, 1.6, 0, 'cb'), (12.4, -11.8, 5.0, 1.5, 8, 'cc'), (16.6, -15.4, 9.0, 2.2, 14, 'ca'), (20.6, -15.6, 6.4, 1.7, 26, 'cb'), (25.0, -15.8, 5.6, 1.5, 42, 'cc')):
        w.more.append((x, y, 0, spike('body', (0, 0, 0), ln, th, tex)['boxes'], (0, 0, deg), None, {'clear': True}))
    w.on(1.0, 0.8, 0, box((-1.7, -1.7, -1.3), (3.4, 3.4, 2.6), 'root'), rot=(0, 0, 45))
    w.on(1.0, 0.8, 0, box((-1.0, -1.0, -1.65), (2, 2, 3.3), 'ga'), rot=(0, 0, 45), glow=True, anim='pulse')
    for i, (x, y) in enumerate(((12.0, -2.0), (22.0, -6.0), (27.0, 6.0), (15.0, 13.0), (6.0, 9.0))):
        w.on(x, y, 0.5, box((-3.5, -3.5, 0), (7, 7, 0), 'star'), scale=0.55, anim='glint', glow=True, phase=round(i * 1.37, 3), rate=1.1 + 0.2 * i)
    return {'slot': 'wings', 'name': 'Kryształowe', 'nameEn': 'Crystal', 'density': 4, 'frames': 6, 'fps': 6, 'parts': w.parts(),
            'wing': {'rest': 25, 'spread': 4, 'idle': 5, 'beat': 29, 'tempo': 0.85, 'lag': 0.55, 'curl': 1.2, 'lift': 0.6, 'shape': 0, 'shiver': 0, 'tuck': 30}}


def paint_crystalwings(s, t):
    p = s.pic(32, 44, seed=481)
    o = 19
    # panes that fan out from the root: rays times rings
    root = (0.6, o + 1.4)
    rays = [-62, -47, -33, -18, -2, 15, 33, 52, 72, 90]
    far = [30.5, 34.0, 36.5, 33.5, 35.5, 31.0, 33.0, 27.5, 24.5, 19.0]
    rings = [0.0, 0.24, 0.5, 0.76, 1.0]
    at = lambda deg, r: (root[0] + math.cos(math.radians(deg)) * r, root[1] + math.sin(math.radians(deg)) * r)  # noqa: E731
    lead = np.zeros_like(p.a, bool)
    whole = np.zeros_like(p.a, bool)
    for i in range(len(rays) - 1):
        a, b, fa, fb = rays[i], rays[i + 1], far[i], far[i + 1]
        for j in range(4):
            r0, r1 = rings[j], rings[j + 1]
            # the outermost pane runs into a point
            c0, c1 = at(a, fa * r0 * 0.94), at(b, fb * r0 * 0.94)
            if j < 3:
                pts = [c0, at((a + b) / 2, (fa + fb) / 2 * r0 * 0.88), c1, at(b, fb * r1 * 0.94), at((a + b) / 2, (fa + fb) / 2 * r1 * 0.88), at(a, fa * r1 * 0.94)]
            else:
                pts = [c0, at((a + b) / 2, (fa + fb) / 2 * r0 * 0.88), c1, at(b - (b - a) * 0.22, fb * 0.90), at((a + b) / 2, (fa + fb) / 2), at(a + (b - a) * 0.22, fa * 0.90)]
            m = p.poly(pts)
            mat = PANES[(i + j * 2) % 5] if j else PANES[4]
            seed = i * 7 + j
            tilt = [0.16, -0.08, 0.05, -0.14, 0.10][seed % 5]
            ux, uy = math.cos(math.radians((a + b) / 2)), math.sin(math.radians((a + b) / 2))
            cross = (p.x - root[0]) * -uy + (p.y - root[1]) * ux
            v = 0.46 + tilt + np.where(cross > 0, -0.10, 0.10) + 0.10 * np.sin(cross * 2.1 + seed)
            p.fill(m, mat, v, 0.3, 0.90)
            glare = np.clip(1 - np.abs((p.x * 0.8 - p.y * 0.6) - (-26 + 62 * ((t + 0.0) % 1))) / 2.4, 0, 1)  # one light that goes over the whole window
            p.light(m & (glare > 0.15), mat, 0.62 + 0.36 * glare, alpha=0.2 + 0.7 * glare)
            lead |= p.edge(m)
            whole |= m
    gold_ = p.grow(lead, 0) & whole
    out = p.grow(whole, 1) & ~p.shrink(whole, 1)
    p.relief(gold_ | out, GOLD, 0.62, 0.3, amp=0.3, line=0.0, drop=0.45)
    s.wing('w', p, WINDOW)
    gold = K.plate(GOLD, bevel=0.5, v=0.6, seed=7, tex=0.05, line=0.35)
    for i in range(3):
        s.box(f'arm{i}', all=gold)
    s.box('root', all=gold)
    for i, tex in enumerate(('ga', 'gb', 'gc')):
        s.box(tex + 'set', all=gold)
        s.box(tex, all=K.glowing(PANES[(0, 2, 1)[i]], v=0.7, t=t))
    for i, tex in enumerate(('ca', 'cb', 'cc')):
        for j in range(3):
            s.box(f'{tex}{j}', all=K.plate(PANES[(0, 1, 2)[i]], bevel=0.5, v=0.6 + 0.08 * j, seed=5 + i, amp=0.7, line=0.2))
    s.pane('star', K.star_pic(K.Pic(7, 7, 4), 3.5, 3.5, 3.3, ramp('#ffd2f0', '#fff0fa', '#ffffff')))


# ───────────────────────────── Kościane: a dead dragon's bones, and the ghost of the skin between them ─────────────────────────────
SOUL = ramp('#053a34', '#0a6e5c', '#16b08a', '#4ce8b4', '#a8ffdc', '#ecfff6')
OSSUARY = (0, 7.5, 15, 22, 31)


def bonewings():
    w = Wing(31, 42, -16, OSSUARY[1:-1])
    w.layer('w', clear=True)
    w.layer('w', inflate=0.05, glow=True)

    def bone(a, b, th, tex, z=0.0):
        """A long bone with its two thick ends."""
        stick(w, a, b, th, tex, z)
        deg = round(math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])), 2)
        k_ = round(th * 1.55, 2)
        for x, y in (a, b):
            w.on(x, y, z, box((-k_ / 2, -k_ / 2, -k_ / 2), (k_, k_, k_), f'end{k_}'), rot=(0, 0, deg))
    bone((0.4, 1.4), (7.5, -5.2), 2.2, 'arm0')
    bone((7.7, -5.4), (15.0, -11.6), 2.0, 'arm1')
    for i, (a, b, c_) in enumerate((((15.4, -11.8), (23.0, -11.4), (30.4, -4.0)), ((15.4, -11.4), (23.6, -1.6), (28.4, 11.0)), ((15.2, -11.2), (18.2, 3.0), (20.2, 17.6)), ((14.8, -11.0), (11.2, 3.4), (9.8, 18.6)))):
        bone(a, b, 1.25, f'finger{i}', 0.04 * i)
        bone(b, c_, 0.95, f'tip{i}')
    # ribs along the arm, claws, and a skull that looks out over the wrist
    for x, y, ln, deg in ((3.4, 0.2, 6.0, 172), (5.8, -2.0, 7.0, 170), (9.2, -5.0, 6.4, 168)):
        w.more.append((x, y, 0, spike('body', (0, 0, 0), ln, 1.0, 'rib')['boxes'], (0, 0, deg), None, {}))
    for x, y, deg in ((30.4, -4.0, 135), (28.4, 11.0, 158), (20.2, 17.6, 172), (9.8, 18.6, 186)):
        w.more.append((x, y, 0, spike('body', (0, 0, 0), 3.0, 1.0, 'rib', steps=2)['boxes'], (0, 0, deg), None, {}))
    w.on(15.2, -13.2, 0, box((-2.6, -4.6, -2.6), (5.2, 4.2, 5.2), 'skull'), box((-1.7, -0.6, -2.3), (3.4, 1.5, 4.0), 'jaw'), rot=(0, 0, 8))
    w.on(15.2, -13.2, 0, box((-2.6, -4.6, -2.6), (5.2, 4.2, 5.2), 'skull_g', 0.05), rot=(0, 0, 8), glow=True)
    for dx, deg in ((-2.0, -26), (2.0, 34)):
        w.more.append((15.2 + dx, -17.0, 0, spike('body', (0, 0, 0), 4.6, 1.3, 'horn')['boxes'], (0, 0, deg), None, {}))
    w.on(0.9, 1.2, 0, box((-1.6, -1.6, -1.6), (3.2, 3.2, 3.2), 'root'), rot=(0, 0, 45))
    for i, (x, y, k_) in enumerate(((15.2, -15.6, 0.5), (7.6, -6.2, 0.5), (23.0, -12.0, 0.42), (28.4, 10.0, 0.4), (20.2, 16.6, 0.4), (9.8, 17.6, 0.4))):
        w.on(x, y, 0, box((-2.5, -7, 0), (5, 7, 0), 'soul'), box((0, -7, -2.5), (0, 7, 5), 'soulside'), scale=k_, anim='flicker', glow=True, phase=round(i * 1.63, 3))
    return {'slot': 'wings', 'name': 'Kościane', 'nameEn': 'Bone', 'density': 4, 'frames': 6, 'fps': 7, 'parts': w.parts(),
            'wing': {'rest': 25, 'spread': 5, 'idle': 4.5, 'beat': 32, 'tempo': 0.85, 'lag': 0.68, 'curl': 1.35, 'lift': 0.6, 'shape': 1, 'shiver': 0.2, 'tuck': 30}}


def paint_bonewings(s, t):
    p = s.pic(31, 42, seed=491)
    o = 16
    fingers = [[(15.4, o - 11.8), (23.0, o - 11.4), (30.6, o - 3.8)], [(15.4, o - 11.4), (23.6, o - 1.6), (28.6, o + 11.6)], [(15.2, o - 11.2), (18.2, o + 3.0), (20.4, o + 18.6)], [(14.8, o - 11.0), (11.2, o + 3.4), (9.6, o + 19.6)], [(7.5, o - 5.2), (3.0, o + 3.0), (1.0, o + 11.0)]]
    # nothing solid: a veil of light that thins out, torn from below, brighter at the bones
    q = s.pic(31, 42, seed=492)
    m = membrane(q, fingers, [0.24, 0.24, 0.24, 0.22], SOUL, 9, v=0.4)
    n = p.noise(3.0, 3, 3, sy=1.8, dy=t)
    near = np.full(m.shape, 99.0)
    for f in fingers:
        ln = p.line(spline(f, n=8), 0.5)
        near = np.minimum(near, K.ndi.distance_transform_edt(~ln) / p.k)
    veil = np.clip(0.62 - near * 0.10, 0.12, 1) * (0.45 + 0.9 * n) * np.clip(1.25 - np.clip(p.y - 14, 0, 40) / 28, 0.25, 1)
    here = m & (veil > 0.17)
    p.light(here, SOUL, np.clip(0.10 + veil * 0.85, 0, 0.99), alpha=np.clip(0.16 + veil * 0.72, 0, 0.85))
    p.light(p.edge(m) & here, SOUL, 0.72, alpha=0.75)
    s.wing('w', p, OSSUARY)
    old = lambda seed, v=0.6: K.plate(BONE, bevel=0.45, v=v, seed=seed, tex=0.14, line=0.4, sy=0.6)  # noqa: E731
    for key in {k.split('~')[0].removesuffix('_g') for k in s.areas}:
        if key.startswith(('arm', 'finger', 'tip', 'end', 'rib', 'horn', 'root', 'jaw')):
            s.box(key, all=old(len(key) + ord(key[-1]), 0.68 if key.startswith(('end', 'horn')) else 0.58))

    def skull(ww, hh, face):
        g = old(17, 0.64)(ww, hh, face)
        if face in ('front', 'back'):
            for x in (1.35, 3.85):
                g.put(g.ell(x, 2.1, 0.92, 0.86), '#0d0a08')
                g.light(g.ell(x, 2.2, 0.46), SOUL, 0.72 + 0.2 * math.sin(math.tau * t), halo=0.7)
            g.put(g.poly([(2.6, 2.7), (2.95, 3.5), (2.25, 3.5)]), '#0d0a08')
            for x in (1.2, 1.9, 2.6, 3.3, 4.0):
                g.put(g.rect(x - 0.13, 3.72, x + 0.13, 4.2), '#1a140e')
        elif face in ('left', 'right'):
            g.put(g.ell(2.6, 2.2, 0.8, 0.7), '#0d0a08')
        return g
    s.box('skull', all=skull)
    s.cross('soul', K.flame_pic(K.Pic(5, 7, 4, seed=3), SOUL, 1, t))


MADE = {'angel': (angel, paint_angel), 'dragon': (dragon, paint_dragon), 'phoenix': (phoenix, paint_phoenix), 'icewings': (icewings, paint_icewings), 'batwings': (batwings, paint_batwings),
        'mech': (mech, paint_mech), 'galaxy': (galaxy, paint_galaxy), 'crystalwings': (crystalwings, paint_crystalwings), 'bonewings': (bonewings, paint_bonewings), 'blackwings': (blackwings, paint_blackwings)}
PAINT = {iid: fn for iid, (_, fn) in MADE.items()}


def items(season):
    global box, Wing, spike
    box, Wing, spike = season.box, season.Wing, season.spike
    return {iid: make() for iid, (make, _) in MADE.items()}
