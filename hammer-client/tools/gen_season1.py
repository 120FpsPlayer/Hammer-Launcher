"""Season 1, January: „Kuźnia Feniksa” – a phoenix that rises out of a forge. Dark steel and old gold, a smith's leather, magma that
runs in the cracks, feathers that burn at their tips. (gen_season.py puts these where they belong.)"""
import math

import numpy as np

import season_kit as K
from season_kit import bez, hexc, ramp, smooth, spline

box = part = lit = flames = glint = spike = Wing = None  # from gen_season, see _bind()

STEEL = ramp('#0f0c11', '#1a161d', '#282330', '#3a3445', '#524b5f', '#736c82', '#a29cb0', '#dcd8e4')
IRON = ramp('#120d0f', '#1e171a', '#2c2226', '#3e3135', '#574649', '#7b6664')
GOLD = ramp('#3a1a06', '#6a340a', '#a05a12', '#d08a22', '#f2b73e', '#ffd973', '#fff2b8')
COPPER = ramp('#2a0c06', '#4c170a', '#7c2a10', '#ad451a', '#d66a2a', '#f29a4c', '#ffcf8e')
LEATHER = ramp('#1c0e09', '#2f1810', '#482718', '#633823', '#804c30', '#a26843', '#c68a5e')
CLOTH = ramp('#22060a', '#3a0b10', '#561216', '#761d1a', '#9a2e20', '#c14a2a')
LAVA = ramp('#5a1004', '#a62406', '#e24a0a', '#ff7d14', '#ffb02e', '#ffdd6a', '#fffad0')
FIRE = ramp('#7a1204', '#c82c08', '#f25a0c', '#ff8d1c', '#ffbd3a', '#ffe67e', '#fffbe0')
PLUME = ramp('#2a0508', '#520a0c', '#8a140e', '#c02a10', '#e84c12', '#ff7c1c', '#ff9a24', '#ffb63a', '#ffd46c')
RUBY = ramp('#3e0208', '#7c0612', '#c4101e', '#f5402e', '#ff8a5a', '#ffd9b0')
ASH = ramp('#17130f', '#2a2420', '#413a35', '#5d5550', '#80776f', '#aaa198')

EMBER_SKY = ramp('#140a12', '#3a0f12', '#7a1f0c', '#d8520e')

WING_EDGES = (0, 7, 13, 19.5, 27)


def _bind():
    global box, part, lit, flames, glint, spike, Wing
    import gen_season as S
    me = S if S._G else __import__('gen_cosmetics').SEASON
    box, part, lit, flames, glint, spike, Wing = me.box, me.part, me.lit, me.flames, me.glint, me.spike, me.Wing


# ───────────────────────────── the wings ─────────────────────────────
def wings():
    w = Wing(27, 31, -12, WING_EDGES[1:-1])
    w.layer('w', depth=0)
    w.layer('w', inflate=0.05, glow=True)          # the light in the feathers (painted as w…_g)
    w.layer('c', z=0.0, depth=1.3, top=-12, height=16)   # the short feathers over them, standing out on both sides
    # the arm: dark steel with golden joints, a claw at the wrist
    arm = [(0.2, 1.2, 7.4, -27, 2.0), (6.6, -3.6, 6.6, -30, 1.8), (12.3, -7.0, 7.4, -9, 1.6), (19.4, -8.4, 7.4, 21, 1.2)]
    for i, (x, y, ln, deg, thick) in enumerate(arm):
        w.on(x, y, 0, box((0, -thick / 2, -thick / 2), (ln, thick, thick), f'arm{i}'), rot=(0, 0, deg), piece=i)
    for x, y, s in ((6.8, -3.7, 2.6), (12.6, -7.2, 2.5), (19.5, -8.4, 2.0)):
        w.on(x, y, 0, box((-s / 2, -s / 2, -s / 2), (s, s, s), f'joint{s}'), rot=(0, 0, 45))
    w.on(12.8, -8.6, 0, box((-0.5, -4.2, -0.5), (1, 4.2, 1), 'claw'), rot=(0, 0, 24))
    w.on(1.2, 1.0, 0, box((-1.6, -1.6, -1.6), (3.2, 3.2, 3.2), 'root'), rot=(0, 0, 45))
    w.on(1.2, 1.0, 0, box((-0.9, -0.9, -1.95), (1.8, 1.8, 3.9), 'heart'), rot=(0, 0, 45), glow=True, anim='pulse')
    # little fires on the ends of every other feather and along the arm
    for i, (x, y, k_) in enumerate(((3.0, 9.0, 0.34), (8.6, 15.4, 0.40), (15.0, 19.0, 0.46), (21.4, 17.2, 0.46), (25.5, 10.6, 0.42), (15.8, -8.6, 0.42), (23.0, -7.6, 0.38))):
        w.on(x, y, 0, box((-2.5, -7, 0), (5, 7, 0), 'flame'), box((0, -7, -2.5), (0, 7, 5), 'flameside'), scale=k_, anim='flicker', glow=True, phase=round(i * 1.9, 3))
    return {'slot': 'wings', 'name': 'Skrzydła Feniksa', 'nameEn': 'Phoenix wings', 'density': 4, 'frames': 8, 'fps': 9, 'parts': w.parts(),
            'wing': {'rest': 27, 'spread': 4, 'idle': 5.5, 'beat': 32, 'tempo': 0.82, 'lag': 0.62, 'curl': 1.25, 'lift': 0.6, 'shape': 1, 'shiver': 0.7, 'tuck': 28}}


def paint_wings(s, t):
    p = s.pic(27, 31, seed=11)
    # (picture coordinates: x from the root, y 0 = the top, the pivot at y 12)
    # the long flight feathers: from the outermost inwards, so the inner ones lie on top
    tips = [(26.6, 17.5, 25.4, 5.6), (25.6, 21.8, 23.2, 5.0), (23.9, 25.4, 20.9, 4.6), (21.4, 28.2, 18.6, 4.6), (18.4, 30.4, 16.2, 5.0), (15.0, 30.0, 13.6, 5.6), (11.7, 28.6, 11.0, 6.6), (8.6, 26.4, 8.4, 7.8), (5.6, 23.4, 5.8, 9.4), (2.9, 20.0, 3.4, 11.0)]
    for i, (tx, ty, bx, by) in enumerate(tips):
        K.feather(p, (bx, by), (tx, ty), 3.7 - i * 0.05, PLUME, bend=-0.07, v0=0.93, v1=0.10, lit=FIRE, t=t, phase=i * 0.13, tipglow=0.30)
    # the second row, shorter and hotter
    row = [(23.6, 15.2, 23.4, 4.6), (21.2, 18.4, 20.8, 4.2), (18.4, 20.2, 18.0, 4.2), (15.4, 20.6, 15.2, 4.8), (12.2, 19.8, 12.2, 6.0), (9.0, 18.4, 9.2, 7.4), (6.0, 16.6, 6.2, 9.0), (3.2, 15.0, 3.4, 10.4)]
    for i, (tx, ty, bx, by) in enumerate(row):
        K.feather(p, (bx, by), (tx, ty), 3.5, PLUME, bend=-0.05, v0=1.0, v1=0.42, line=0.6, lit=FIRE, t=t, phase=0.4 + i * 0.15, tipglow=0.18)
    s.wing('w', p, WING_EDGES)
    # the coverts: small round feathers in three rows over the arm
    c = s.pic(27, 16, seed=12)
    arm = [(0.6, 13.0), (6.8, 8.6), (12.6, 5.2), (19.4, 4.2), (26.0, 6.6)]
    line = spline(arm, n=12)
    def at(f):
        x = f * (len(line) - 1)
        a, b = line[int(x)], line[min(len(line) - 1, int(x) + 1)]
        q = x - int(x)
        return a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q
    for r, (n, off, ln, wd, v0, v1) in enumerate(((13, 1.6, 6.4, 2.7, 0.80, 0.34), (14, 0.4, 4.6, 2.3, 0.9, 0.48), (15, -0.7, 3.0, 2.0, 0.99, 0.66))):
        for j in range(n - 1, -1, -1):
            f = (j + 0.5 * (r % 2)) / n
            x, y = at(min(1, f))
            K.feather(c, (x, y + off - 0.6), (x + 0.6 + f * 1.4, min(15.8, y + off + ln * (1 - 0.25 * f))), wd, PLUME, v0=v0, v1=v1, line=0.6, barbs=0.07, blunt=0.7, drop=0.42, shaft='#ffe08a')
    s.wing('c', c, WING_EDGES)
    steel = K.plate(STEEL, bevel=0.6, v=0.52, seed=4, line=0.5)
    gold = K.plate(GOLD, bevel=0.7, v=0.55, seed=5, tex=0.06, line=0.4)

    def ember(q, face):
        if q.w > 4:
            m = q.line([(0.8, q.h / 2), (q.w - 0.8, q.h / 2)], 0.34)
            q.light(m, LAVA, 0.45 + 0.5 * np.sin(math.tau * (t - q.x / 9)) ** 2)
            for x in (0.35, q.w - 0.35):
                q.relief(q.rect(x - 0.35, 0, x + 0.35, q.h), GOLD, 0.6, 0.3, drop=0.3)
    for i in range(4):
        s.box(f'arm{i}', all=K.plate(STEEL, bevel=0.6, v=0.52, seed=4 + i, line=0.4, then=ember))
    for z in (2.6, 2.5, 2.0):
        s.box(f'joint{z}', all=gold)
    s.box('claw', all=K.plate(GOLD, bevel=0.4, v=0.62, line=0.3))
    s.box('root', all=gold)
    s.box('heart', all=K.glowing(LAVA, v=0.7))
    fl = K.Pic(5, 7, 4, seed=3)
    K.flame_pic(fl, FIRE, 1, t)
    s.cross('flame', fl)


# ───────────────────────────── drawings used more than once ─────────────────────────────
def phoenix(p, cx, cy, s, mat=GOLD, heart=LAVA, t=0.0, line=0.5):
    """The forge's sign: a phoenix rising with its wings up, `s` model pixels high; its heart burns."""
    P = lambda pts: [(cx + x * s, cy + y * s) for x, y in pts]  # noqa: E731
    for side in (-1, 1):
        for i, (tx, ty, bx, by, w) in enumerate(((0.56, -0.40, 0.10, 0.02, 0.13), (0.60, -0.20, 0.10, 0.06, 0.13), (0.56, -0.02, 0.09, 0.10, 0.12), (0.46, 0.14, 0.08, 0.13, 0.11), (0.33, 0.25, 0.06, 0.15, 0.10))):
            pts, _ = K.feather_shape((cx + side * bx * s, cy + by * s), (cx + side * tx * s, cy + ty * s), w * s * 1.25, bend=0.16 * side)
            p.relief(p.poly(pts), mat, 0.62 - i * 0.05, 0.25 * s / 6, amp=0.35, line=line, drop=0.4)
    for dx, ln, b in ((-0.19, 0.44, -0.1), (0.19, 0.44, 0.1), (0.0, 0.52, 0.0)):
        pts, _ = K.feather_shape((cx, cy + 0.12 * s), (cx + dx * s, cy + ln * s), 0.13 * s, bend=b)
        p.relief(p.poly(pts), mat, 0.58, 0.2 * s / 6, amp=0.35, line=line, drop=0.4)
    p.relief(p.poly(P([(0, -0.22), (0.11, -0.08), (0.10, 0.12), (0, 0.24), (-0.10, 0.12), (-0.11, -0.08)])), mat, 0.66, 0.4 * s / 6, line=line)
    p.relief(p.poly(P([(-0.06, -0.20), (-0.075, -0.33), (0.0, -0.42), (0.075, -0.36), (0.17, -0.31), (0.07, -0.27), (0.06, -0.18)])), mat, 0.7, 0.3 * s / 6, line=line)
    if heart is not None:
        p.light(p.ell(cx, cy, 0.055 * s, 0.075 * s), heart, 0.75 + 0.2 * math.sin(math.tau * t), halo=0.7)


RUNES = (['#..#', '##.#', '#.##', '#..#'], ['.##.', '#..#', '.##.', '#..#'], ['#...', '###.', '#.#.', '#..#'], ['####', '.#..', '..#.', '####'], ['#.#.', '.#.#', '#.#.', '.#.#'], ['.#..', '###.', '.#..', '.###'], ['##..', '.##.', '.##.', '..##'], ['#..#', '.##.', '.##.', '#..#'])


def rock(p, m, seed, n=14, v=0.42, sx=1.0, sy=1.0):
    """Cooled lava: broken plates of black stone."""
    ids, e, own = p.cells(n, seed, sx, sy)
    slope = (p.noise(1.3, seed + 1, 3) - 0.5) * 0.3
    gy, gx = np.gradient(np.minimum(e, 0.5), 1 / p.k)
    p.fill(m, IRON, v + (own - 0.5) * 0.34 + slope + np.clip(gx * -0.4 + gy * -0.62, -1, 1) * 0.42, 0.5)
    return ids, e, own


def _w():
    import gen_wardrobe
    return gen_wardrobe


def _g():
    import gen_season as S
    return S._G or __import__('gen_cosmetics')


def sides(f):
    return f not in ('top', 'bottom')


# ───────────────────────────── clothes ─────────────────────────────
def shoulder(side, plates, tex, deg):
    """A shoulder of plates on one arm, for wide and slim arms, tilted outwards by deg. plates: (out, deep, y, h)."""
    out = []
    for arms, x, ww, e in (('wide', -3 if side == 'R' else -1, 4, ''), ('slim', -2 if side == 'R' else -1, 3, 's')):
        out.append(part('rightArm' if side == 'R' else 'leftArm', (x + ww / 2, -2.2, 0), *[box((-ww / 2 - a, y, -2 - b), (ww + 2 * a, h, 4 + 2 * b), f'{tex}{i}{e}') for i, (a, b, y, h) in enumerate(plates)],
                        arms=arms, hide='chest', rot=[0, 0, -deg if side == 'R' else deg]))
    return out


def shirt():
    W = _w()
    plates = shoulder('R', [(1.0, 1.0, -1.5, 1.6), (1.35, 1.35, 0.3, 1.5), (1.05, 1.1, 2.0, 1.5)], 'pauld', 9) + shoulder('L', [(0.9, 0.9, -1.2, 1.5), (0.7, 0.75, 0.5, 1.4)], 'guard', 6)
    horns = [spike('rightArm', (x + dx, -3.4, z), ln, 1.5, 'horn', rot=(rx, 0, rz), arms=arms, hide='chest') for arms, x in (('wide', -1.6), ('slim', -1.0)) for dx, z, ln, rx, rz in ((-0.4, -1.5, 4.6, 12, -26), (-0.9, 0.3, 5.6, 0, -38), (-0.4, 2.0, 4.2, -14, -24))]
    base = W.shirt_parts()
    extra = [
        part('body', (0, 0, 0), box((-1.6, 8.1, -3.15), (3.2, 2.2, 0.75), 'buckle'), box((-4.95, 8.3, -1.2), (0.6, 1.8, 2.4), 'pouch'), hide='chest'),
        part('body', (0, 11.9, -2.5), box((-3.5, 0, -0.3), (7, 5.6, 0.5), 'hem'), anim='dangle', rate=0.16, hide='legs'),
        part('body', (4.75, 9.6, 0.2), box((-0.1, -0.4, -0.4), (0.8, 5.0, 0.8), 'toolh'), box((-0.7, 3.2, -1.5), (2.0, 1.8, 3.0), 'toolhead'), anim='dangle', rate=0.35, hide='chest', phase=1.1),
    ]
    parts = base + plates + horns + extra + lit(base + plates + extra[1:2])
    return {'slot': 'shirt', 'name': 'Fartuch mistrza', 'nameEn': 'Master smith apron', 'density': 4, 'parts': parts}


def paint_shirt(s, t):
    p = s.pic(24, 12, wrap=True, seed=21)
    K.cloth(p, p.all, CLOTH, 0.46, 1)
    # the smith's leather over it: a bib in front, the skirt round the hips, straps crossed on the back
    skirt = p.poly([(3.0, 6.4), (4.7, 5.2), (11.3, 5.2), (13.0, 6.4), (14.2, 12.2), (1.8, 12.2)])
    bib = p.poly([(5.0, 1.0), (11.0, 1.0), (11.7, 5.6), (11.9, 12.2), (4.1, 12.2), (4.3, 5.6)])
    for a, b in (((17.0, -0.2), (22.4, 8.6)), ((23.0, -0.2), (17.6, 8.6))):
        K.hide(p, p.line([a, b], 1.5), LEATHER, 0.42, 5)
        K.stitches(p, [(a[0] + 0.1, a[1] + 0.4), (b[0] + 0.1, b[1])], '#d9a35c')
    for x in (5.6, 10.4):
        K.hide(p, p.rect(x - 0.7, -1, x + 0.7, 2.2), LEATHER, 0.44, 6)
    K.hide(p, skirt, LEATHER, 0.40, 2)
    K.hide(p, bib, LEATHER, 0.56, 3, drop=0.6)
    band = bib & ~p.poly([(5.65, 1.75), (10.35, 1.75), (10.95, 5.7), (11.15, 12.4), (4.85, 12.4), (5.05, 5.7)])
    p.relief(band, GOLD, 0.56, 0.33, line=0.35, drop=0.5)
    phoenix(p, 8.0, 5.05, 6.1, COPPER, t=t, line=0.7)
    # the belt all the way round
    p.relief(p.rect(-1, 8.25, 25, 10.1), IRON, 0.55, 0.5, line=0.6, tex=(p.noise(0.8, 9) - 0.5) * 0.2)
    p.relief(p.rect(-1, 8.25, 25, 8.62), GOLD, 0.6, 0.2, drop=0)
    p.relief(p.rect(-1, 9.75, 25, 10.12), GOLD, 0.45, 0.2, drop=0.4)
    K.rivets(p, [(x, 9.18) for x in (0.9, 2.6, 13.4, 15.1, 16.8, 18.2, 21.8, 23.2)], GOLD)
    # the plate the straps meet under
    p.relief(p.ell(20.0, 4.2, 1.55), GOLD, 0.56, 0.5, line=0.5)
    p.relief(p.ell(20.0, 4.2, 1.0), STEEL, 0.5, 0.3, line=0.3, drop=0)
    p.light(p.poly(K.star_pts(20.0, 4.2, 0.8, 0.32, 4)), LAVA, 0.75, halo=0.8)
    # holes burnt in the skirt still glow
    for i, (x, y, r) in enumerate(((5.6, 11.1, 0.42), (10.1, 11.4, 0.36), (12.7, 11.0, 0.45), (2.6, 11.5, 0.4))):
        p.put(p.ell(x, y, r + 0.3), '#160a07', 0.75)
        p.light(p.ell(x, y, r) & ~p.ell(x, y, r - 0.27), LAVA, 0.55 + 0.35 * math.sin(math.tau * (t + i * 0.27)), halo=0.5)
    K.embers(p, p.rect(0, 10.4, 24, 12), 9, 5, LAVA, t)
    top = s.pic(8, 4, seed=22)
    K.cloth(top, top.all, CLOTH, 0.62, 4)
    for x in (1.6, 6.4):
        K.hide(top, top.rect(x - 0.7, -1, x + 0.7, 5), LEATHER, 0.5, 6)
    s.box('torso', ring=p, top=top)
    # sleeves rolled up over the elbow, a golden thread in the roll
    a = s.pic(16, 12, wrap=True, seed=23)
    K.cloth(a, a.y < 6.3, CLOTH, 0.5, 2)
    a.relief(a.rect(-1, 5.0, 17, 6.9), CLOTH, 0.62, 0.7, line=0.4, tex=(a.noise(1.5, 3, sy=0.4) - 0.5) * 0.3)
    K.stitches(a, [(0, 5.5), (16, 5.5)], '#e8b04a', 0.8, 0.45)
    at = s.pic(4, 4, seed=24)
    K.cloth(at, at.all, CLOTH, 0.62, 5)
    s.limbs('arm', a, at)

    def pauldron(glow):
        def then(q, f):
            if not sides(f):
                return
            q.relief(q.rect(-1, q.h - 0.5, q.w + 1, q.h + 1), GOLD, 0.6, 0.25, drop=0.5)
            if glow:
                K.cracks(q, q.rect(0.4, 0.35, q.w - 0.4, q.h - 0.62), 5, 7 + int(q.w), LAVA, t, 0.13, halo=0.5)
            K.rivets(q, [(0.6, 0.5), (q.w - 0.6, 0.5)], GOLD, 0.26)
        return then
    for i in range(3):
        for e in ('', 's'):
            s.box(f'pauld{i}{e}', all=K.plate(STEEL, 0.55, 0.56, tex=0.12, seed=30 + i, line=0.35, then=pauldron(i < 2)))
            if i < 2:
                s.box(f'guard{i}{e}', all=K.plate(STEEL, 0.5, 0.5, tex=0.12, seed=35 + i, line=0.35, then=pauldron(False)))
    for i in range(3):
        s.box(f'horn{i}', all=K.plate(GOLD, 0.5, 0.48 + 0.1 * i, seed=3 + i, line=0.4))

    def buckle(q, f):
        if f == 'front':
            q.relief(q.ell(q.w / 2, q.h / 2, 0.72), STEEL, 0.4, 0.3, line=0.4)
            q.light(q.poly(K.star_pts(q.w / 2, q.h / 2, 0.62, 0.25, 4, 0)), LAVA, 0.7, halo=0.7)
    s.box('buckle', all=K.plate(GOLD, 0.5, 0.58, seed=8, line=0.4, then=buckle))
    s.box('pouch', all=K.plate(LEATHER, 0.4, 0.5, seed=9, line=0.4))
    s.box('toolh', all=K.plate(LEATHER, 0.3, 0.55, seed=9, line=0.3))
    s.box('toolhead', all=K.plate(STEEL, 0.4, 0.58, seed=10, line=0.4, then=lambda q, f: q.relief(q.rect(q.w / 2 - 0.3, -1, q.w / 2 + 0.3, 9), GOLD, 0.6, 0.2) if q.w > 2 else None))

    def hem(q, f):
        if f in ('front', 'back'):
            K.hide(q, q.all, LEATHER, 0.5, 12, drop=0)
            tongues = q.poly([(0, 6), (0, 4.6), (0.8, 5.4), (1.7, 4.5), (2.6, 5.5), (3.5, 4.4), (4.4, 5.5), (5.3, 4.5), (6.2, 5.4), (7, 4.6), (7, 6)])
            q.relief(q.rect(0, -1, 0.55, 9) | q.rect(q.w - 0.55, -1, 9, 9), GOLD, 0.55, 0.25, line=0.3)
            q.relief(tongues | q.rect(0, 5.1, 9, 9), GOLD, 0.6, 0.35, line=0.35)
            q.light(q.poly([(3.5, 1.0), (4.35, 2.4), (3.5, 3.9), (2.65, 2.4)]) & ~q.poly([(3.5, 1.7), (3.95, 2.4), (3.5, 3.2), (3.05, 2.4)]), LAVA, 0.7, halo=0.6)
    s.box('hem', all=K.plate(LEATHER, 0.2, 0.45, seed=12, then=hem))


def pants():
    W = _w()
    base = W.pants_parts()
    for p, side in ((base[1], 'R'), (base[2], 'L')):
        p['boxes'][0]['tex'] = 'leg' + side
    knee = W.both_legs(lambda bone, s: part(bone, (0, 5.6, -2.6), box((-1.9, -1.9, -0.75), (3.8, 3.6, 1.1), 'knee'), box((-0.8, -0.95, -1.3), (1.6, 1.7, 0.7), 'kneecap'), hide='legs', rot=[-6, 0, 0]))
    shin = W.both_legs(lambda bone, s: part(bone, (0, 0, 0), box((-1.7, 7.9, -2.75), (3.4, 3.3, 0.6), 'shin'), hide='legs'))
    pouch = [part('rightLeg', (0, 0, 0), box((-3.2, 1.6, -1.5), (1, 3.0, 3.0), 'bag'), hide='legs')]
    return {'slot': 'pants', 'name': 'Spodnie kowala', 'nameEn': 'Smith trousers', 'density': 4, 'parts': base + knee + shin + pouch + lit(base[1:] + knee)}


def paint_pants(s, t):
    p = s.pic(16, 12, wrap=True, seed=31)   # right (outer), front, left (inner), back
    K.cloth(p, p.all, STEEL[:6], 0.42, 1, twill=0.14)
    K.hide(p, p.poly([(8.0, -1), (12.0, -1), (12.0, 6.4), (10.8, 7.4), (9.2, 6.4), (8.0, 2)]), LEATHER, 0.42, 2)
    K.stitches(p, [(8.6, 0), (8.7, 2.4), (9.6, 6.0), (10.8, 6.9), (11.7, 6.0)], '#c98b4a')
    # the seam down the outside: a crimson band edged with gold
    p.relief(p.rect(1.1, -1, 2.9, 8.2), CLOTH, 0.56, 0.4, line=0.4)
    for x in (1.1, 2.9):
        p.relief(p.rect(x - 0.22, -1, x + 0.22, 8.2), GOLD, 0.6, 0.18, drop=0.3)
    for y in (1.6, 3.9, 6.2):
        p.relief(p.poly([(2, y - 0.75), (2.62, y), (2, y + 0.75), (1.38, y)]), GOLD, 0.62, 0.3, line=0.2)
    # the lower leg: strapped steel
    p.relief(p.rect(-1, 7.4, 17, 11.7), STEEL, 0.44, 0.5, line=0.5, tex=(p.noise(1.4, 4, sx=2) - 0.5) * 0.2)
    for y in (7.4, 11.2):
        p.relief(p.rect(-1, y, 17, y + 0.62), GOLD, 0.56, 0.28, line=0.25)
    for y in (8.7, 10.1):
        K.hide(p, p.rect(7.8, y, 16.2, y + 0.62), LEATHER, 0.5, 7, bevel=0.25)
        p.relief(p.rect(13.4, y - 0.12, 14.5, y + 0.74), GOLD, 0.6, 0.2, line=0.3)
    K.cracks(p, p.rect(0.5, 8.3, 3.7, 10.9), 5, 9, LAVA, t, 0.13, halo=0.6)
    s.limbs('leg', p)
    h = s.pic(24, 3, wrap=True, seed=32)
    K.cloth(h, h.all, STEEL[:6], 0.42, 3, twill=0.14)
    K.hide(h, h.rect(-1, 0.2, 25, 1.8), LEATHER, 0.45, 3)
    K.rivets(h, [(x, 1.0) for x in np.arange(1, 24, 2.0)], GOLD, 0.3)
    s.box('hips', ring=h)

    def knee(q, f):
        if f == 'front':
            K.frame(q, GOLD)
            for x in (0.95, q.w - 0.95):
                q.light(q.rect(x - 0.17, 0.9, x + 0.17, q.h - 0.9), LAVA, 0.6, halo=0.6)
    s.box('knee', all=K.plate(STEEL, 0.5, 0.55, seed=33, line=0.4, then=knee))
    s.box('kneecap', all=K.plate(GOLD, 0.5, 0.6, seed=34, line=0.4, then=lambda q, f: K.gem_pic(q, q.poly([(0.8, 0.25), (1.35, 0.85), (0.8, 1.45), (0.25, 0.85)]), LAVA, 0.5, lit=True) if f == 'front' else None))
    s.box('shin', all=K.plate(STEEL, 0.5, 0.6, seed=36, line=0.4, then=lambda q, f: q.relief(q.poly([(1.7, 0.4), (2.5, 1.6), (1.7, 2.9), (0.9, 1.6)]), GOLD, 0.6, 0.3, line=0.3) if f == 'front' else None))
    s.box('bag', all=K.plate(LEATHER, 0.5, 0.5, seed=37, line=0.5, then=lambda q, f: (K.stitches(q, [(0.3, 1.1), (q.w - 0.3, 1.1)], '#d9a35c'), K.rivets(q, [(q.w / 2, 1.5)], GOLD, 0.34)) if f in ('left', 'right') else None))


def shoes():
    W = _w()
    base = W.shoe_parts(high=7, toe=False)
    toe = W.both_legs(lambda bone, s: part(bone, (0, 0, 0), box((-2.35, 9.7, -4.1), (4.7, 2.7, 2.0), 'toe'), box((-2.6, 11.55, -4.4), (5.2, 0.95, 7.1), 'sole'), hide='feet'))
    collar = W.both_legs(lambda bone, s: part(bone, (0, 4.9, 0), box((-2.75, -0.2, -2.75), (5.5, 1.5, 5.5), 'collar'), hide='legs'))
    horns = [spike(bone, (sgn * 2.4, y, z), ln, 1.3, 'spike', rot=(0, 0, sgn * deg), hide='feet')
             for bone, sgn in (('rightLeg', -1), ('leftLeg', 1)) for i, (y, ln, deg, z) in enumerate(((7.2, 4.2, 26, -0.9), (9.0, 3.6, 40, 0.9)))]
    fire = [flames(bone, (sgn * 0.3, 10.2, 2.9), 0.52, phase, hide='feet') for bone, sgn, phase in (('rightLeg', -1, 0.0), ('leftLeg', 1, 2.2))]
    return {'slot': 'shoes', 'name': 'Buty z magmy', 'nameEn': 'Magma boots', 'density': 4, 'frames': 6, 'fps': 7, 'parts': base + toe + collar + horns + fire + lit(base + toe + collar)}


def paint_shoes(s, t):
    p = s.pic(16, 7, wrap=True, seed=41)
    rock(p, p.all, 2, 26)
    K.cracks(p, p.all, 26, 2, LAVA, t, 0.15, halo=0.5, dark='#0b0708', base=0.35)
    for y in (0.0, 3.4):
        p.relief(p.rect(-1, y, 17, y + 0.75), GOLD, 0.52, 0.3, line=0.3)
    K.rivets(p, [(x, 3.78) for x in np.arange(1, 16, 2.0)], STEEL, 0.28)
    bottom = s.pic(4, 4, seed=42)
    rock(bottom, bottom.all, 3)
    s.box('shoe', ring=p, bottom=bottom, top=bottom)

    def magma(w, h, f):
        q = s.pic(w, h, seed=43 + len(f))
        rock(q, q.all, 4, 8, 0.45 + K.FACE_LIGHT[f])
        K.cracks(q, q.all, 8, 4, LAVA, t, 0.14, halo=0.5, dark='#0b0708', base=0.35)
        q._over(q.edge_all(), np.array([14, 8, 8]), 0.5)
        return q
    s.box('toe', all=magma)
    s.box('collar', all=K.plate(STEEL, 0.5, 0.5, seed=44, line=0.4, then=lambda q, f: q.relief(q.rect(-1, 0.9, 9, 9), GOLD, 0.58, 0.25) if sides(f) else None))
    s.box('sole', all=K.plate(IRON, 0.3, 0.45, seed=45, line=0.4, then=lambda q, f: q.light(q.rect(-1, 0.36, 9, 0.62), LAVA, 0.45 + 0.4 * np.sin(math.tau * (t + q.x / 6)) ** 2, halo=0.4) if sides(f) else None))
    for i in range(3):
        s.box(f'spike{i}', all=K.plate(IRON, 0.4, 0.55 + 0.12 * i, seed=46 + i, line=0.4, tex=0.16, then=(lambda q, f: q.light(q.all, LAVA, 0.45 + 0.3 * (1 - q.y / q.h))) if i == 2 else None))
    fl = s.pic(5, 7, seed=5)
    K.flame_pic(fl, FIRE, 2, t)
    s.cross('flame', fl)


def hands():
    W = _w()
    M = W.MORE
    base = M.cuffs(5, 7)
    flare = [part(b, (0, 0, 0), box((x, 2.6, -2), (w, 1.7, 4), 'flare' + ('s' if w == 3 else ''), inflate=0.98), arms=arms, hide='chest') for b, arms, x, w, side in M.ARMS]
    more = []
    for b, arms, x, w, side in M.ARMS:
        out = x - 0.55 if side[0] == 'R' else x + w - 0.75
        sgn = -1 if side[0] == 'R' else 1
        # plates over the back of the hand, knuckles like claws, a thorn at the elbow, a fire on the wrist
        more.append(part(b, (0, 0, 0), box((x + 0.2, 6.6, -3.0), (w - 0.4, 2.0, 0.7), 'hand' + ('s' if w == 3 else '')), box((out, 5.2, -1.6), (1.3, 3.4, 3.2), 'side'), arms=arms, hide='chest'))
        more.append(spike(b, (out + 0.65, 4.0, 0.4), 4.4, 1.3, 'thorn', rot=(-14, 0, sgn * 30), arms=arms, hide='chest'))
        more += [part(b, (x + w / 2 + (i - 1) * (w / 3.1), 9.0, -2.7), box((-0.4, -0.5, -1.2), (0.8, 1.0, 1.4), 'claw'), arms=arms, hide='chest', rot=[18, 0, 0]) for i in range(3)]
        more.append(flames(b, (out + 0.65 + sgn * 0.3, 7.6, 0), 0.42, 0.7 if sgn < 0 else 2.6, arms=arms, hide='chest'))
    return {'slot': 'hands', 'name': 'Rękawice z lawy', 'nameEn': 'Lava gauntlets', 'density': 4, 'frames': 6, 'fps': 7, 'parts': base + flare + more + lit(base + [p for p in more if p['boxes'][0]['tex'].startswith('hand')])}


def paint_hands(s, t):
    p = s.pic(16, 7, wrap=True, seed=51)
    # plates of black steel like a lobster's tail, the fire shows between them
    p.fill(p.all, IRON, 0.25)
    for i, y in enumerate((-0.2, 1.7, 3.5, 5.3)):
        m = p.rect(-1, y, 17, y + 1.62)
        p.light(p.rect(-1, y - 0.26, 17, y + 0.02), LAVA, 0.35 + 0.55 * np.sin(math.tau * (t + p.x / 16 + i * 0.2)) ** 2, halo=0.8)
        p.relief(m, STEEL, 0.5, 0.5, line=0.4, tex=(p.noise(1.0, 6 + i, sx=2) - 0.5) * 0.22)
    K.cracks(p, p.rect(4.2, 0.2, 7.8, 6.8) | p.rect(-0.4, 0.2, 3.6, 6.8), 18, 5, LAVA, t, 0.12, halo=0.5)
    bottom = s.pic(4, 4, seed=52)
    rock(bottom, bottom.all, 3)
    K.cracks(bottom, bottom.all, 6, 4, LAVA, t, 0.2)
    s.limbs('glove', p, bottom, bottom)
    trim = lambda q, f: (q.relief(q.rect(-1, -1, 9, 0.5), GOLD, 0.62, 0.25), q.relief(q.rect(-1, q.h - 0.5, 9, 9), GOLD, 0.5, 0.25), q.relief(q.poly([(q.w / 2, 0.35), (q.w / 2 + 0.75, q.h / 2), (q.w / 2, q.h - 0.35), (q.w / 2 - 0.75, q.h / 2)]), GOLD, 0.62, 0.35, line=0.4), K.rivets(q, [(0.75, q.h / 2), (q.w - 0.75, q.h / 2)], GOLD, 0.25)) if sides(f) else q.cut(q.all)  # noqa: E731
    for e in ('', 's'):
        s.box('flare' + e, all=K.plate(STEEL, 0.5, 0.52, seed=53, line=0.4, then=trim))
        s.box('hand' + e, all=K.plate(STEEL, 0.4, 0.6, seed=54, line=0.4, then=lambda q, f: q.light(q.poly(K.star_pts(q.w / 2, q.h / 2, 0.8, 0.3, 4)), LAVA, 0.75, halo=0.8) if f == 'front' else None))
    s.box('side', all=K.plate(STEEL, 0.5, 0.55, seed=55, line=0.45, then=lambda q, f: (K.frame(q, GOLD, 0.42), q.light(q.poly([(1.6, 0.8), (2.3, 1.7), (1.6, 2.6), (0.9, 1.7)]), LAVA, 0.7, halo=0.7)) if f in ('left', 'right') else None))
    for i in range(3):
        s.box(f'thorn{i}', all=K.plate(GOLD, 0.4, 0.48 + 0.1 * i, seed=56 + i, line=0.4))
    s.box('claw', all=K.plate(GOLD, 0.35, 0.62, seed=57, line=0.4))
    fl = s.pic(5, 7, seed=6)
    K.flame_pic(fl, FIRE, 3, t)
    s.cross('flame', fl)


# ───────────────────────────── the neck, the face, the back, the head ─────────────────────────────
def neck():
    W = _w()
    parts = [W.MORE.neck_shell(8, tex='chain', grow=0.64),
             part('body', (0, 3.3, -2.95), box((-2.3, -1.3, -0.45), (4.6, 5.3, 0.45), 'bird'), box((-0.8, 0.1, -0.95), (1.6, 1.8, 0.8), 'socket'), anim='dangle', rate=0.12, hide='chest'),
             part('body', (0, 3.3, -2.95), box((-0.5, 0.45, -1.25), (1.0, 1.1, 0.5), 'stone'), anim='pulse', glow=True, hide='chest'),
             glint('body', (1.7, 3.4, -3.9), 0.6, 2.2, 0.34, hide='chest')]
    return {'slot': 'neck', 'name': 'Amulet Feniksa', 'nameEn': 'Phoenix amulet', 'density': 4, 'parts': parts}


def paint_neck(s, t):
    p = s.pic(24, 8, wrap=True, seed=61)
    K.links(p, [(0, 1.0), (4.4, 1.1), (6.2, 2.8), (8.0, 4.4), (9.8, 2.8), (11.6, 1.1), (16.4, 1.0), (24.0, 1.0)], GOLD, 0.66, 0.88)
    s.box('chain', ring=p)
    q = s.pic(4.6, 5.3, seed=62)
    phoenix(q, 2.3, 2.6, 5.2, GOLD, heart=None)
    s.box('bird', front=q, back=q.flip())
    s.box('socket', all=K.plate(GOLD, 0.4, 0.5, seed=63, line=0.5))
    s.box('stone', all=lambda w, h, f: (lambda q: K.gem_pic(q, q.all, LAVA, 0.6, lit=True))(s.pic(w, h, seed=64)))
    s.cross('star', K.star_pic(s.pic(7, 7), 3.5, 3.5, 3.4, FIRE))


def face():
    parts = [part('head', (0, 0, 0), box((-4, -8, -4.0), (8, 8, 0), 'mask', inflate=0.72), box((-4, -5.4, -4), (8, 1.4, 8), 'band', inflate=0.55)),
             part('head', (0, -3.4, -4.7), box((-1.5, -0.9, -2.0), (3, 2.2, 2.2), 'beak'), box((-0.95, -0.35, -3.3), (1.9, 1.9, 1.5), 'beak2'), box((-0.5, 0.45, -4.0), (1.0, 1.6, 1.0), 'beak3'), hide='head', rot=[10, 0, 0]),
             part('head', (0, -6.2, -4.8), box((-1.0, -1.6, -0.5), (2.0, 2.6, 0.7), 'brow'), hide='head')]
    for sgn in (-1, 1):
        for i, (y, ln, deg, back) in enumerate(((-6.6, 5.2, -34, 18), (-5.2, 4.8, -14, 24), (-3.8, 4.0, 8, 30))):
            b = box((0, -0.85, 0), (ln, 1.7, 0), f'plume{i}') if sgn > 0 else box((-ln, -0.85, 0), (ln, 1.7, 0), f'plume{i}', mirror=True)
            parts.append(part('head', (sgn * 4.2, y, -4.3), b, rot=[0, -sgn * (40 + back), sgn * deg]))
    return {'slot': 'face', 'name': 'Maska popiołu', 'nameEn': 'Ash mask', 'density': 4, 'parts': parts + lit(parts)}


def paint_face(s, t):
    p = s.pic(8, 8, seed=71)
    m = p.poly([(0.1, 0.9), (2.2, 0.2), (4, 1.2), (5.8, 0.2), (7.9, 0.9), (7.9, 4.4), (6.6, 6.9), (5.0, 7.9), (3.0, 7.9), (1.4, 6.9), (0.1, 4.4)])
    p.relief(m, ASH, 0.42, 1.2, line=0.7, tex=(p.noise(1.2, 2, 3) - 0.5) * 0.4, drop=0)
    K.cracks(p, m & ~p.rect(1.0, 2.6, 7.0, 4.6), 11, 3, LAVA, t, 0.13, halo=0.55, dark='#0b0807')
    for sgn in (-1, 1):
        X = lambda x: 4 + sgn * x  # noqa: E731, B023
        eye = p.poly([(X(0.85), 4.35), (X(1.5), 3.15), (X(3.15), 2.65), (X(3.1), 3.9), (X(2.1), 4.6)])
        p.relief(p.grow(eye, 2), GOLD, 0.6, 0.35, line=0.5)
        p.put(eye, '#080405')
        p.light(p.shrink(eye, 1), FIRE, 0.28 + 0.5 * (1 - np.hypot(p.x - X(1.9), (p.y - 3.7) * 1.3) / 1.1), halo=0.7)
        p.relief(p.line([(X(3.0), 5.4), (X(1.7), 6.3), (X(1.1), 7.4)], 0.42, 0.2), GOLD, 0.58, 0.2, line=0.3)
        p.relief(p.line([(X(3.5), 1.5), (X(1.6), 1.9), (X(0.5), 2.6)], 0.5, 0.25), GOLD, 0.62, 0.22, line=0.3)
    s.box('mask', front=p)
    b = s.pic(32, 1.4, wrap=True, seed=72)
    K.hide(b, b.rect(-1, 0.1, 33, 1.3), LEATHER, 0.45, 3)
    K.rivets(b, [(x, 0.7) for x in np.arange(2, 32, 4)], GOLD, 0.3)
    b.cut(b.rect(8.0, -1, 16.0, 9))
    s.box('band', ring=b)
    for i, v in ((1, 0.56), (2, 0.6), (3, 0.5)):
        s.box('beak' + ('' if i == 1 else str(i)), all=K.plate(GOLD, 0.6, v, seed=73 + i, line=0.45, tex=0.12))
    s.box('brow', all=K.plate(GOLD, 0.6, 0.6, seed=77, line=0.4, then=lambda q, f: K.gem_pic(q, q.ell(1.0, 1.3, 0.62, 0.85), RUBY, 0.55, lit=True, halo=0.5) if f == 'front' else None))
    for i, ln in enumerate((5.2, 4.8, 4.0)):
        q = s.pic(ln, 1.7, seed=78 + i)
        K.feather(q, (-0.4, 0.85), (ln - 0.05, 0.85), 1.7, PLUME, v0=0.92, v1=0.2, lit=FIRE, t=t, phase=i * 0.2, tipglow=0.35)
        s.pane(f'plume{i}', q)


def back():
    parts = [part('body', (0, 6.2, 3.6), box((-0.65, -8.2, -0.65), (1.3, 19.2, 1.3), 'shaft'), box((-0.95, 0.4, -0.95), (1.9, 0.9, 1.9), 'ring'), box((-0.95, 6.6, -0.95), (1.9, 0.9, 1.9), 'ring'), box((-1.15, 10.4, -1.15), (2.3, 2.3, 2.3), 'pommel'),
                  box((-3.3, -13.4, -1.7), (6.6, 5.6, 3.6), 'head'), box((-5.1, -13.9, -2.1), (1.9, 6.6, 4.4), 'capL'), box((3.2, -13.9, -2.1), (1.9, 6.6, 4.4), 'capR'), box((-1.25, -14.5, -1.3), (2.5, 1.2, 2.8), 'crown'), box((-1.3, -7.9, -1.3), (2.6, 1.0, 2.6), 'ring2'), rot=[0, 0, 38]),
             part('body', (0, 0, 0), box((-4, 0, -2.55), (8, 12, 0), 'sash'), hide='chest')]
    return {'slot': 'back', 'name': 'Młot na plecach', 'nameEn': 'War hammer on the back', 'density': 4, 'tall': True, 'parts': parts + lit(parts[:1])}


def paint_back(s, t):
    def shaft(w, h, f):
        q = s.pic(w, h, seed=81)
        q.fill(q.all, LEATHER, 0.42 + K.FACE_LIGHT[f] + 0.34 * np.sin(math.tau * (q.y + q.x * 0.9) / 1.3) - 0.35 * np.abs(q.x / w - 0.42), 0.3)
        return q
    s.box('shaft', all=shaft)
    for k_, v in (('ring', 0.56), ('ring2', 0.56), ('pommel', 0.55), ('crown', 0.6)):
        s.box(k_, all=K.plate(GOLD, 0.45, v, seed=82, line=0.4, then=(lambda q, f: q.relief(q.ell(q.w / 2, q.h / 2, 0.6), RUBY, 0.55, 0.5, line=0.4)) if k_ == 'pommel' else None))

    def cap(q, f):
        if f in ('left', 'right'):  # the striking face, still hot from the anvil
            K.frame(q, GOLD, 0.5)
            r = np.hypot((q.x - q.w / 2) / 1.7, (q.y - q.h / 2) / 2.8)
            q.light(q.rect(0.6, 0.6, q.w - 0.6, q.h - 0.6), LAVA, 1.02 - r * 0.72 + (q.noise(0.9, 4) - 0.5) * 0.4)
        else:
            q.relief(q.rect(-1, -1, q.w + 1, 0.55) | q.rect(-1, q.h - 0.55, q.w + 1, 99), GOLD, 0.58, 0.25, line=0.2)
            K.cracks(q, q.rect(0.2, 0.7, q.w - 0.2, q.h - 0.7), 6, 6, LAVA, t, 0.14, halo=0.6)
    for k_ in ('capL', 'capR'):
        s.box(k_, all=K.plate(STEEL, 0.55, 0.5, seed=84, line=0.45, tex=0.14, then=cap))

    def head(q, f):
        if f in ('front', 'back'):
            q.relief(q.poly([(3.3, 0.4), (5.7, 2.8), (3.3, 5.2), (0.9, 2.8)]), GOLD, 0.58, 0.35, line=0.4)
            q.relief(q.poly([(3.3, 1.1), (5.0, 2.8), (3.3, 4.5), (1.6, 2.8)]), STEEL, 0.36, 0.3, line=0.3, drop=0)
            phoenix(q, 3.3, 2.75, 3.3, FIRE, heart=None, line=0.2)
            m = q.poly([(3.3, 1.2), (4.9, 2.8), (3.3, 4.4), (1.7, 2.8)]) & (q.rgb.sum(-1) > 330)
            q.light(m, FIRE, 0.7, halo=0.6)
        elif not sides(f):
            q.relief(q.rect(1.0, -1, 1.9, 99) | q.rect(q.w - 1.9, -1, q.w - 1.0, 99), GOLD, 0.58, 0.3, line=0.3)
    s.box('head', all=K.plate(STEEL, 0.6, 0.52, seed=85, line=0.45, tex=0.16, then=head))
    p = s.pic(8, 12, seed=86)
    K.hide(p, p.line([(-0.6, 1.0), (8.6, 10.4)], 1.5), LEATHER, 0.46, 4)
    K.stitches(p, [(0, 1.0), (8, 9.2)], '#d9a35c')
    p.relief(p.poly(K.turn([(3.2, 4.7), (5.4, 4.7), (5.4, 6.7), (3.2, 6.7)], 45, 4.3, 5.7)), GOLD, 0.6, 0.35, line=0.4)
    s.box('sash', front=p)


def hat():
    parts = [part('head', (0, 0, 0), box((-4, -8, -4), (8, 8, 8), 'helm', inflate=0.86), box((-5.2, -7.0, -5.5), (10.4, 1.5, 1.4), 'brow'), box((-0.75, -10.1, -2.9), (1.5, 1.6, 8.3), 'ridge'),
                  box((-5.9, -5.9, -1.5), (1.2, 3.0, 3.0), 'bolt'), box((4.7, -5.9, -1.5), (1.2, 3.0, 3.0), 'bolt'), box((-5.15, -3.6, -4.9), (1.2, 4.2, 3.0), 'cheek'), box((3.95, -3.6, -4.9), (1.2, 4.2, 3.0), 'cheek', mirror=True)),
             # the welder's visor, pushed up: its glass still glows
             part('head', (0, -6.9, -5.1), box((-4.5, -4.8, -1.0), (9.0, 4.8, 1.0), 'visor'), rot=[-38, 0, 0]),
             part('head', (0, -6.9, -5.1), box((-3.0, -3.2, -1.12), (6.0, 1.3, 0), 'glass'), rot=[-38, 0, 0], glow=True)]
    # wings of golden feathers on both sides
    for sgn in (-1, 1):
        for i, (y, ln, deg) in enumerate(((-5.6, 7.0, -62), (-5.0, 6.0, -42), (-4.4, 4.8, -22))):
            b = box((0, -0.9, 0), (ln, 1.8, 0.35), f'feat{i}') if sgn > 0 else box((-ln, -0.9, 0), (ln, 1.8, 0.35), f'feat{i}', mirror=True)
            parts.append(part('head', (sgn * 5.5, y, 0.3), b, rot=[0, -sgn * 52, sgn * deg]))
    # a crest of fire from the brow to the neck
    for i, (z, k_) in enumerate(((-2.0, 0.66), (-0.4, 0.84), (1.4, 0.9), (3.4, 0.76), (5.0, 0.52))):
        parts.append({'bone': 'head', 'pivot': [0, -9.4 + (0.8 if i == 4 else 0), z], 'scale': k_, 'anim': 'flicker', 'glow': True, 'phase': round(i * 1.45, 3), 'rot': [-14, 0, 0],
                      'boxes': [box((0, -7, -2.5), (0, 7, 5), 'flameside'), box((-1.8, -5, 0), (3.6, 5, 0), 'flamelet')]})
    return {'slot': 'hat', 'name': 'Hełm kowala', 'nameEn': 'Smith helmet', 'density': 4, 'parts': parts + lit(parts[:1])}


def paint_hat(s, t):
    p = s.pic(32, 8, wrap=True, seed=91)   # right 0–8, front 8–16, left 16–24, back 24–32
    open_ = p.poly([(9.0, 2.5), (15.0, 2.5), (15.0, 9), (9.0, 9)])
    p.relief(p.all, STEEL, 0.46, 0.4, tex=(p.noise(1.8, 2, 3) - 0.5) * 0.24, slope=0.24, drop=0)
    for x in (4.0, 20.0, 28.0):
        p.relief(p.rect(x - 0.6, -1, x + 0.6, 9), STEEL, 0.62, 0.4, line=0.4)
    p.relief(p.rect(-1, 6.9, 33, 9), GOLD, 0.56, 0.4, line=0.4)
    p.relief(p.rect(-1, 0, 33, 0.7), GOLD, 0.6, 0.3, line=0.3)
    K.rivets(p, [(x, y) for x in (1.4, 6.6, 17.4, 22.6, 25.4, 30.6) for y in (1.6, 5.9)], GOLD, 0.32)
    K.cracks(p, p.rect(24.6, 1.4, 31.4, 6.6) | p.rect(0.4, 2.0, 7.4, 6.4) | p.rect(16.6, 2.0, 23.6, 6.4), 26, 4, LAVA, t, 0.1, halo=0.5)
    p.cut(open_)
    top = s.pic(8, 8, seed=92)
    top.relief(top.all, STEEL, 0.6, 0.6, tex=(top.noise(1.8, 2, 3) - 0.5) * 0.24, drop=0)
    top.relief(top.rect(-1, 3.2, 9, 4.8), STEEL, 0.7, 0.4, line=0.4)
    s.box('helm', ring=p, top=top)

    def brow(q, f):
        if f == 'front':
            K.gem_pic(q, q.ell(q.w / 2, q.h / 2, 1.0, 0.62), RUBY, 0.55, lit=True, halo=0.5)
            K.rivets(q, [(x, q.h / 2) for x in (1.6, 3.2, q.w - 3.2, q.w - 1.6)], STEEL, 0.3)
    s.box('brow', all=K.plate(GOLD, 0.55, 0.56, seed=93, line=0.45, then=brow))
    s.box('ridge', all=K.plate(GOLD, 0.5, 0.58, seed=94, line=0.4))
    s.box('bolt', all=K.plate(STEEL, 0.5, 0.5, seed=95, line=0.4, then=lambda q, f: (q.relief(q.ell(1.5, 1.5, 1.15), GOLD, 0.58, 0.45, line=0.5), q.relief(q.ell(1.5, 1.5, 0.5), STEEL, 0.5, 0.4, line=0.4)) if f in ('left', 'right') else None))
    s.box('cheek', all=K.plate(STEEL, 0.5, 0.52, seed=96, line=0.45, then=lambda q, f: q.relief(q.rect(-1, q.h - 0.55, 9, 99), GOLD, 0.58, 0.25) if sides(f) else None))

    def visor(q, f):
        if f in ('front', 'back'):
            K.frame(q, GOLD, 0.55)
            q.put(q.rect(1.4, 1.2, 7.6, 3.2), '#0a0608')
            K.rivets(q, [(0.95, 4.2), (8.05, 4.2), (4.5, 4.1)], GOLD, 0.3)
    s.box('visor', all=K.plate(STEEL, 0.6, 0.5, seed=97, line=0.45, then=visor))
    g = s.pic(6, 1.3, seed=98)
    g.light(g.all, FIRE, 0.95 - np.abs(g.x - 3) / 5 - np.abs(g.y - 0.65) * 0.4)
    s.box('glass', front=g, back=g)
    for i, ln in enumerate((7.0, 6.0, 4.8)):
        q = s.pic(ln, 1.8, seed=99 + i)
        K.feather(q, (-0.4, 0.9), (ln - 0.05, 0.9), 1.8, GOLD, v0=0.8, v1=0.42, shaft='#fff2b8', barbs=0.16)
        s.box(f'feat{i}', front=q, back=q.flip())
    s.pane('flameside', K.flame_pic(s.pic(5, 7, seed=8), FIRE, 4, t))
    s.pane('flamelet', K.flame_pic(s.pic(3.6, 5, seed=9), FIRE, 5, t))


# ───────────────────────────── the halo, the aura ─────────────────────────────
def halo():
    y = -13.2
    ring = {'bone': 'head', 'pivot': [0, y, 0], 'anim': 'bob', 'rate': 0.7}
    parts = []
    for i in range(8):
        tall = i % 2 == 0
        h = 4.6 if tall else 3.0
        parts.append({**ring, 'rot': [0, i * 45, 0], 'boxes': [box((-1.05, -h + 1.0, 4.4), (2.1, h, 0.9), 'point' if tall else 'tooth'), box((-2.3, 0.1, 4.55), (4.6, 1.1, 0.7), 'arc')]})
    core = [{**ring, 'glow': True, 'rot': [0, 22.5 + 45 * i, 0], 'boxes': [box((-2.1, 0.45, 4.8), (4.2, 0.45, 0.2), 'core')]} for i in range(8)]
    fire = [{'bone': 'head', 'pivot': [round(4.85 * math.sin(math.radians(45 + 90 * i)), 4), y - 1.6, round(4.85 * math.cos(math.radians(45 + 90 * i)), 4)], 'parent': 0, 'rot': [0, 45 + 90 * i, 0], 'scale': 0.42, 'anim': 'flicker', 'glow': True, 'phase': round(i * 1.7, 3),
             'boxes': [box((-2.5, -7, 0), (5, 7, 0), 'flame'), box((0, -7, -2.5), (0, 7, 5), 'flameside')]} for i in range(4)]
    glow = [{'bone': 'head', 'pivot': [0, y, 0], 'anim': 'glow', 'glow': True, 'boxes': [box((-7, 1.4, -7), (14, 0, 14), 'light')]}]
    spark = [{'bone': 'head', 'pivot': [0, y - 1.4 + (i % 2), 6.6], 'scale': 0.32, 'anim': 'orbit', 'glow': True, 'phase': round(i * math.tau / 5, 4), 'rate': (1.5, -1.1)[i % 2], 'boxes': [box((-3.5, -3.5, 0), (7, 7, 0), 'star'), box((0, -3.5, -3.5), (0, 7, 7), 'starside')]} for i in range(5)]
    return {'slot': 'halo', 'name': 'Korona żaru', 'nameEn': 'Crown of embers', 'density': 4, 'parts': parts + lit(parts) + core + fire + glow + spark}


def paint_halo(s, t):
    for key, h in (('point', 4.6), ('tooth', 3.0)):
        def blade(w, hh, f, h=h):
            q = s.pic(w, hh, seed=101)
            if f in ('front', 'back'):
                m = q.poly([(w / 2, 0), (w - 0.1, h * 0.55), (w - 0.35, h + 0.2), (0.35, h + 0.2), (0.1, h * 0.55)])
                q.relief(m, STEEL, 0.5, 0.5, line=0.5, drop=0, tex=(q.noise(0.9, 3) - 0.5) * 0.2)
                q.light(q.poly([(w / 2, 0.9), (w / 2 + 0.42, h * 0.58), (w / 2, h - 0.4), (w / 2 - 0.42, h * 0.58)]), LAVA, 0.95 - q.y / h * 0.5, halo=0.8)
            elif sides(f):
                q.fill(q.y > h * 0.55, STEEL, 0.38)
            return q
        s.box(key, all=blade)
    s.box('arc', all=K.plate(GOLD, 0.4, 0.56, seed=102, line=0.4))
    s.box('core', all=K.glowing(LAVA, v=0.8, core=False))
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), FIRE, 6, t))
    q = s.pic(14, 14, seed=103)
    r = np.hypot(q.x - 7, q.y - 7) / 7
    q.light(r < 1, FIRE, 0.5, alpha=np.clip((1 - np.abs(r - 0.68) / 0.32), 0, 1) ** 1.6 * 0.5)
    s.pane('light', q)
    s.cross('star', K.star_pic(s.pic(7, 7), 3.5, 3.5, 3.4, FIRE))


GROUND = 23.7


def aura():
    root = lambda at, anim, *b, **more: {'bone': 'root', 'pivot': [round(c, 4) for c in at], 'anim': anim, 'boxes': list(b), **more}  # noqa: E731
    parts = [root((0, GROUND, 0), 'spin', box((-15, 0, -15), (30, 0, 30), 'circle'), rate=0.42, glow=True),
             root((0, GROUND - 0.3, 0), 'spin', box((-9.5, 0, -9.5), (19, 0, 19), 'inner'), rate=-0.8, glow=True)]
    n = 6
    for i in range(n):   # tablets of steel with a glowing rune, hovering over the circle and going round with it
        a = i * math.tau / n
        parts.append(root((12.6 * math.sin(a), GROUND - 5.5, 12.6 * math.cos(a)), 'float', box((-1.5, -2.3, -0.45), (3, 4.6, 0.9), 'tablet%d' % (i % 3)), parent=0, phase=round(i * 1.3, 3), rate=1.1, rot=[-8, math.degrees(a), 0]))
    parts += lit(parts[2:])
    for i in range(n):
        a = (i + 0.5) * math.tau / n
        parts.append(root((12.8 * math.sin(a), GROUND, 12.8 * math.cos(a)), 'flicker', box((-2.5, -7, 0), (5, 7, 0), 'flame'), box((0, -7, -2.5), (0, 7, 5), 'flameside'), parent=0, phase=round(i * 1.7, 3), glow=True, scale=0.95 if i % 2 else 0.7, rot=[0, math.degrees(a), 0]))
    for i in range(7):
        parts.append(root((0, (19, 13, 7, 1, -5, 10, 16)[i], (10, 12, 11, 13, 10, 14, 9)[i]), 'orbit', box((-3.5, -3.5, 0), (7, 7, 0), 'star'), box((0, -3.5, -3.5), (0, 7, 7), 'starside'), scale=(0.34, 0.26, 0.4, 0.3, 0.26, 0.24, 0.3)[i], phase=round(i * 2.4, 4), rate=(0.9, -0.7, 1.1, -0.8, 1.0, -1.2, 0.8)[i], glow=True))
    return {'slot': 'aura', 'name': 'Krąg kuźni', 'nameEn': 'Forge circle', 'density': 4, 'parts': parts}


def rune(p, cx, cy, th, table, mat, v=0.86, size=0.42):
    c, q = math.cos(th + math.pi / 2), math.sin(th + math.pi / 2)
    n = len(table)
    gx, gy = ((p.x - cx) * c + (p.y - cy) * q) / size + n / 2, (-(p.x - cx) * q + (p.y - cy) * c) / size + n / 2
    ok = (gx >= 0) & (gx < n) & (gy >= 0) & (gy < n)
    t = np.array([[ch == '#' for ch in row] for row in table])
    m = np.zeros_like(ok)
    m[ok] = t[gy[ok].astype(int), gx[ok].astype(int)]
    p.light(m, mat, v)


def paint_aura(s, t):
    p = s.pic(30, 30, seed=111)
    d = np.hypot(p.x - 15, p.y - 15)
    fade = np.clip(1 - np.abs(d - 11.4) / 4.2, 0, 1)
    p.light((d < 15) & (fade > 0.02), LAVA, 0.35, alpha=fade ** 1.5 * 0.42)
    for r, w, v in ((14.55, 0.24, 0.7), (14.0, 0.13, 0.5), (11.0, 0.13, 0.5), (10.5, 0.24, 0.8), (6.0, 0.13, 0.5)):
        p.light(K.ring_band(p, 15, r - w, r + w), LAVA, v)
    n = 24
    for i in range(n):
        th = (i + 0.5) / n * math.tau
        if i % 6 != 2:
            rune(p, 15 + 12.5 * math.cos(th), 15 + 12.5 * math.sin(th), th, RUNES[(i * 5 + 1) % len(RUNES)], LAVA)
            continue
        # an anvil on each of the four sides
        pts = [(-1.5, -1.0), (1.5, -1.0), (1.5, -0.2), (0.6, 0.1), (0.5, 0.6), (1.1, 1.1), (-1.1, 1.1), (-0.5, 0.6), (-0.6, 0.1), (-2.3, -0.5)]
        p.light(p.poly(K.turn([(15 + x, 2.5 + y) for x, y in pts], math.degrees(th) + 90, 15, 15)), LAVA, 0.95)
    for i in range(12):
        th = i / 12 * math.tau
        p.light(p.line([(15 + 6.2 * math.cos(th), 15 + 6.2 * math.sin(th)), (15 + 10.3 * math.cos(th), 15 + 10.3 * math.sin(th))], 0.12 if i % 2 else 0.24), LAVA, 0.5 if i % 2 else 0.75)
    ids, e, own = p.cells(110, 3)
    p.light((e < 0.13) & (d > 6.3) & (d < 10.2), LAVA, 0.45, alpha=0.75)
    s.pane('circle', p)
    q = s.pic(19, 19, seed=112)
    d = np.hypot(q.x - 9.5, q.y - 9.5)
    q.light(d < 9.2, LAVA, 0.4, alpha=np.clip(1 - d / 9.2, 0, 1) ** 2 * 0.35)
    ring = q.poly(K.star_pts(9.5, 9.5, 9.1, 5.2, 8))
    q.light(ring & ~q.shrink(ring, 2), LAVA, 0.72)
    ring = q.poly(K.star_pts(9.5, 9.5, 6.4, 3.6, 8, 0.4))
    q.light(ring & ~q.shrink(ring, 1), LAVA, 0.5)
    q.light(K.ring_band(q, 9.5, 2.9, 3.2), LAVA, 0.85)
    s.pane('inner', q)
    for i in range(3):
        def tablet(q, f, i=i):
            if f in ('front', 'back'):
                K.frame(q, GOLD, 0.4)
                for y, row in enumerate(RUNES[i * 2]):
                    for x, ch in enumerate(row):
                        if ch == '#':
                            q.light(q.rect(0.7 + x * 0.42, 1.4 + y * 0.44, 1.12 + x * 0.42, 1.84 + y * 0.44), LAVA, 0.85, halo=0.4)
        s.box(f'tablet{i}', all=K.plate(STEEL, 0.4, 0.46, seed=113 + i, line=0.4, then=tablet))
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), FIRE, 7, t))
    s.cross('star', K.star_pic(s.pic(7, 7), 3.5, 3.5, 3.4, FIRE))


# ───────────────────────────── the pet ─────────────────────────────
def pet():
    g = _g()
    pp = g.pet_part
    parts = [
        pp((0, 0, 0), [box((-3, -2.5, -3), (6, 6, 7), 'body'), box((-2.5, -1.5, -3.8), (5, 4, 1), 'chest'), box((-2, -3.2, -1), (4, 1, 4.5), 'mantle')], 'body'),
        pp((0, -2.2, -2.4), [box((-3, -5.8, -3.6), (6, 6, 5.6), 'head'), box((-1, -2.9, -5.6), (2, 1.6, 2.2), 'beak'), box((-0.5, -1.7, -5.9), (1, 1.1, 1), 'beaktip')], 'head', 0),
        # the wings: two pieces each, painted twice as fine
        pp((2.8, -1.2, 0), [box((0, -9, 0), (10, 17, 0), 'wing0')], 'beatL', 0, fine=2),
        pp((-2.8, -1.2, 0), [box((-10, -9, 0), (10, 17, 0), 'wing0', mirror=True)], 'beatR', 0, fine=2),
        pp((7.8, -1.2, 0), [box((0, -9, 0), (11, 17, 0), 'wing1')], 'beatL', 2, fine=2),
        pp((-7.8, -1.2, 0), [box((-11, -9, 0), (11, 17, 0), 'wing1', mirror=True)], 'beatR', 3, fine=2),
    ]
    # the tail: three long plumes in two lengths, an eye of light on every end
    for x, yaw in ((0, 0), (1.4, 26), (-1.4, -26)):
        parts.append(pp((x, 1.0, 3.6), [box((-1.5, 0, 0), (3, 0, 7), 'tail0')], 'tail', 0, rot=[-10 - (4 if yaw else 0), yaw, 0]))
        me = len(parts) - 1
        end = (x + 7 * math.sin(math.radians(yaw)) * math.cos(math.radians(10)), 1.0 + 7 * math.sin(math.radians(10)), 3.6 + 7 * math.cos(math.radians(yaw)) * math.cos(math.radians(10)))
        parts.append(pp(tuple(round(v, 3) for v in end), [box((-2, 0, 0), (4, 0, 8), 'tail1')], 'tail', me, rot=[-24, yaw, 0]))
    # a crest of three feathers on its head
    for i, (x, deg, roll) in enumerate(((0, -38, 0), (1.3, -30, 24), (-1.3, -30, -24))):
        parts.append(pp((x, -7.6, -3.2), [box((-1, -5, 0), (2, 5, 0), 'crest')], 'ear', 1, rot=[deg, 0, roll], phase=i % 2))
    parts += [g.leg((1.5, 3.2, -0.5), 'legFL', (1.4, 2.4, 1.4), 'foot'), g.leg((-1.5, 3.2, -0.5), 'legFR', (1.4, 2.4, 1.4), 'foot'), g.lids(1, (0, -2.2, -2.4), [(-2.7, -4.8), (1.2, -4.8)], -3.6, 1.5)]
    parts += lit(parts[:6] + [p for p in parts if p['boxes'][0]['tex'] in ('tail0', 'tail1', 'crest')], 0.05)
    # fire on the crest and the tail
    fire = [box((-2.5, -7, 0), (5, 7, 0), 'flame'), box((0, -7, -2.5), (0, 7, 5), 'flameside')]
    parts.append(pp((0, -8.4, -3.0), fire, 'flicker', 1, fine=2, glow=True, phase=0.4))
    parts.append(pp((0, 4.6, 16.5), fire, 'flicker', 7, fine=2, glow=True, phase=2.4))
    return {'slot': 'pet', 'name': 'Mały feniks', 'nameEn': 'Little phoenix', 'density': 2, 'move': 'fly', 'hover': 1.5, 'parts': parts}


def down(p, m, seed, v0=0.75, v1=0.4, mat=PLUME, size=1.3):
    """Little feathers all over a body."""
    p.fill(m, mat, v0 + (v1 - v0) * p.y / p.h + (p.noise(1.5, seed) - 0.5) * 0.12, 0.3)
    for r in range(int(p.h / (size * 0.72)) + 2):
        y = r * size * 0.72 - 0.3
        u = 2 * (((p.x + (size / 2 if r % 2 else 0)) / size) % 1) - 1
        p.shade(m & (np.abs(p.y - y - 0.34 * size * (1 - u ** 2)) < 0.62 / p.k), 0.66)


def paint_pet(s, t):
    def feathers(v0, v1, seed, size=1.4):
        def fn(w, h, f):
            q = s.pic(w, h, seed=seed + len(f))
            down(q, q.all, seed, v0 + K.FACE_LIGHT[f] * 0.6, v1 + K.FACE_LIGHT[f] * 0.6, size=size)
            return q
        return fn
    s.box('body', all=feathers(0.52, 0.26, 1), front=feathers(0.95, 0.72, 2))
    s.box('chest', all=feathers(1.0, 0.72, 3))
    s.box('mantle', all=feathers(0.44, 0.34, 4))
    plain = feathers(0.62, 0.5, 5, 2.4)

    def head(w, h, f):
        q = plain(w, h, f)
        if f == 'front':
            q.fill(q.poly([(3, 1.0), (4.6, 3.2), (4.2, 6.2), (1.8, 6.2), (1.4, 3.2)]), PLUME, 0.97)
            for x, w in ((0.0, 1), (4.0, 0)):   # big dark eyes with a spark in them
                q.put(q.rect(x, 1.0, x + 2.0, 3.5), '#260806')
                q.light(q.rect(x, 2.5, x + 2.0, 3.5), FIRE, 0.12)
                q.light(q.rect(x + 0.5, 3.0, x + 1.5, 3.5), FIRE, 0.42)
                q.light(q.rect(x + 0.5 * (1 - w), 1.0, x + 1.0 + 0.5 * (1 - w), 2.0), ramp('#ffffff', '#ffffff'), 0.9)
        elif f in ('left', 'right'):
            q.light(q.poly([(0.6, 1.6), (4.6, 0.8), (3.0, 2.8), (1.2, 3.2)] if f == 'right' else [(5.0, 1.6), (1.0, 0.8), (2.6, 2.8), (4.4, 3.2)]), FIRE, 0.45)
        return q
    s.box('head', all=head)
    for k_, v in (('beak', 0.62), ('beaktip', 0.45)):
        s.box(k_, all=K.plate(GOLD, 0.5, v, seed=6, k=2))
    p = s.pic(21, 17, seed=7)
    for i, (tx, ty, bx, by) in enumerate(((20.6, 9.4, 18.6, 3.2), (19.6, 12.8, 16.6, 3.0), (17.0, 15.6, 14.4, 3.0), (13.6, 16.6, 11.8, 3.6), (10.2, 16.2, 9.0, 4.8), (7.0, 15.0, 6.4, 6.2), (4.0, 13.4, 3.8, 7.4), (1.6, 11.8, 1.6, 8.0))):
        K.feather(p, (bx, by), (tx, ty), 4.0, PLUME, bend=-0.07, v0=0.98, v1=0.16, lit=FIRE, t=t, phase=i * 0.14, tipglow=0.3, line=0.6)
    line_ = spline([(0.5, 8.6), (6.0, 5.0), (12.0, 2.6), (18.5, 3.0)], n=8)
    for off, ln in ((1.2, 4.6), (0.0, 3.2)):
        for j in range(8, -1, -1):
            x, y = line_[min(len(line_) - 1, int(j / 8 * (len(line_) - 1)))]
            K.feather(p, (x, y + off - 0.8), (x + 0.8, y + off + ln), 3.0, PLUME, v0=1.0, v1=0.7, line=0.45, blunt=0.7, barbs=0.05)
    s.wing('wing', p, (0, 10, 21))
    q = s.pic(3, 7, seed=8)
    K.feather(q, (1.5, -1), (1.5, 9), 2.6, PLUME, v0=0.8, v1=0.4, lit=FIRE, t=t)
    s.pane('tail0', q)
    q = s.pic(4, 8, seed=9)
    K.feather(q, (2, -1.5), (2, 7.9), 3.6, PLUME, v0=0.6, v1=0.12, lit=FIRE, t=t, phase=0.4, tipglow=0.4)
    q.relief(q.ell(2, 4.6, 1.2, 1.5), GOLD, 0.6, 0.6, line=0.4)
    q.light(q.ell(2, 4.7, 0.7, 0.9), FIRE, 0.85)
    s.pane('tail1', q)
    q = s.pic(2, 5, seed=10)
    K.feather(q, (1, 5.4), (1, 0.05), 1.9, PLUME, v0=0.5, v1=0.95, lit=FIRE, t=t, tipglow=0.5)
    s.pane('crest', q)
    s.box('foot', all=K.plate(GOLD, 0.4, 0.5, seed=11, k=2))
    s.box('lid', all=feathers(0.7, 0.6, 12))
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=12), FIRE, 9, t))


# ───────────────────────────── the prop of „Kucie” ─────────────────────────────
def anvil():
    """An anvil on the ground in front of the player with a glowing blade on it, a smith's hammer in the right hand."""
    z = -11.5
    parts = [part('root', (0, 24, z), box((-3.2, -2.2, -2.6), (6.4, 2.2, 5.2), 'foot'), box((-1.9, -4.6, -1.7), (3.8, 2.4, 3.4), 'waist'), box((-3.6, -8.0, -2.3), (7.2, 3.4, 4.6), 'top'), box((-7.0, -7.7, -1.4), (3.4, 2.0, 2.8), 'horn'), box((-8.6, -7.6, -0.8), (1.6, 1.3, 1.6), 'horntip')),
             part('root', (0.6, 15.9, z), box((-4.4, -0.55, -0.9), (8.8, 0.55, 1.8), 'blade'), box((4.4, -0.5, -0.45), (2.4, 0.5, 0.9), 'tang'), glow=True, rot=[0, 14, 0]),
             part('rightArm', (0, 0, 0), box((-1.6, 9.0, -7.4), (1.2, 1.2, 9.6), 'handle'), box((-2.5, 7.0, -10.2), (3.0, 5.4, 2.9), 'hammer'), box((-1.75, 8.85, -7.7), (1.5, 1.5, 0.8), 'band')),
             flames('root', (-1.6, 15.6, z), 0.5, 0.6), flames('root', (2.2, 15.6, z + 0.4), 0.4, 2.8)]
    return {'slot': 'prop', 'name': 'Kowadło', 'nameEn': 'Anvil', 'density': 4, 'parts': parts + lit(parts[2:3] + parts[:1])}


def paint_anvil(s, t):
    trim = lambda q, f: q.relief(q.rect(-1, -1, 99, 0.6), GOLD, 0.6, 0.3, line=0.3) if sides(f) else None  # noqa: E731
    for k_, v in (('foot', 0.42), ('waist', 0.36), ('horn', 0.6), ('horntip', 0.62)):
        s.box(k_, all=K.plate(STEEL, 0.7, v, seed=120, line=0.4, tex=0.14, then=trim if k_ == 'foot' else None))

    def top(q, f):
        if f == 'top':
            q.light(q.ell(q.w / 2, q.h / 2, 2.6, 1.3), LAVA, 0.4, alpha=0.55)
        elif f in ('front', 'back'):
            phoenix(q, q.w / 2, q.h / 2 + 0.05, 3.0, GOLD, heart=None, line=0.4)
    s.box('top', all=K.plate(STEEL, 0.7, 0.56, seed=121, line=0.4, tex=0.14, then=top))
    s.box('blade', all=lambda w, h, f: s.pic(w, h, seed=122).light(np.ones((round(h * 4), round(w * 4)), bool), LAVA, (lambda q: 0.95 - np.abs(q.x - w * 0.45) / w * 0.9 - np.abs(q.y - h / 2) / h * 0.35)(s.pic(w, h))))
    s.box('tang', all=K.glowing(LAVA, 4, 0.25))
    s.box('handle', all=K.plate(LEATHER, 0.4, 0.5, seed=123, line=0.3))
    s.box('band', all=K.plate(GOLD, 0.4, 0.58, seed=124, line=0.3))
    s.box('hammer', all=K.plate(STEEL, 0.6, 0.55, seed=125, line=0.45, then=lambda q, f: q.light(q.all, LAVA, 0.8 - np.hypot(q.x - q.w / 2, q.y - q.h / 2) * 0.35) if f == 'bottom' else q.relief(q.rect(-1, 1.1, 99, 1.8) | q.rect(-1, 3.6, 99, 4.3), GOLD, 0.58, 0.3, line=0.3) if f != 'top' else None))
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), FIRE, 7, t))


TRAILS = {
    's1ash': {'name': 'Popiół i żar', 'nameEn': 'Ash and embers', 'particles': [
        {'type': 'flame', 'every': 2, 'count': 1}, {'type': 'small_flame', 'every': 1, 'count': 2}, {'type': 'ash', 'every': 1, 'count': 3},
        {'type': 'dust', 'every': 1, 'count': 4, 'size': 1.5, 'colors': [0xFF7D14, 0xFFB02E, 0x3A3432, 0xE24A0A, 0x1E1A1A, 0xFFDD6A]}]},
}
PAINT = {'wings_s1phoenix': paint_wings, 'shirt_s1apron': paint_shirt, 'pants_s1smith': paint_pants, 'shoes_s1magma': paint_shoes, 'hands_s1lava': paint_hands, 'neck_s1amulet': paint_neck, 'face_s1ashmask': paint_face, 'back_s1hammer': paint_back,
         'hat_s1smith': paint_hat, 'halo_s1embers': paint_halo, 'aura_s1forge': paint_aura, 'pet_s1phoenix': paint_pet, 'prop_s1anvil': paint_anvil}


def items():
    _bind()
    return {'wings_s1phoenix': wings(), 'halo_s1embers': halo(), 'hat_s1smith': hat(), 'pet_s1phoenix': pet(), 'shirt_s1apron': shirt(), 'pants_s1smith': pants(), 'shoes_s1magma': shoes(), 'hands_s1lava': hands(),
            'neck_s1amulet': neck(), 'face_s1ashmask': face(), 'back_s1hammer': back(), 'aura_s1forge': aura(), 'prop_s1anvil': anvil()}
