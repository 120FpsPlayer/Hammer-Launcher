"""Season 2, February: „Lodowe Serce” – a queen of the ice under the northern lights: cut crystal, white fur, navy velvet stitched
with silver, and pink hearts that beat inside the ice. (gen_season.py puts these where they belong.)"""
import math

import numpy as np

import gen_season1 as S1
import season_kit as K
from season_kit import hexc, ramp, smooth, spline

box = part = lit = flames = glint = spike = Wing = None  # from gen_season, see _bind()

ICE = ramp('#12305e', '#1d4e8c', '#357cc2', '#5fabe6', '#9ad8f8', '#d2f1ff', '#ffffff')
DEEP = ramp('#0a1638', '#112a5c', '#1c4684', '#2f6cb0', '#549cd8', '#8ccaf2', '#d6f3ff')
SNOW = ramp('#7488b4', '#9bb0d4', '#bfd1ea', '#dde9f8', '#f2f8ff', '#ffffff')
NAVY = ramp('#090d26', '#10173c', '#19265a', '#26397c', '#38549e', '#5a7ac2')
SILVER = ramp('#1a2140', '#333e60', '#57658c', '#8796bc', '#bac9e6', '#e8f2ff', '#ffffff')
PINK = ramp('#4c0a34', '#8c1458', '#d62a80', '#ff5fa4', '#ff9cc8', '#ffd8ea', '#ffffff')
VIOLET = ramp('#1e1250', '#3a2490', '#6644d4', '#9a78fa', '#cdb8ff', '#f2eaff')
TEAL = ramp('#06363e', '#0a6a6c', '#12b094', '#3aeab4', '#98ffdc', '#eafff8')
FROST = ramp('#1a6ac0', '#3aa0f0', '#74ccff', '#b4eaff', '#e8fbff', '#ffffff')
AURORA = ramp('#0e8a8a', '#18d0a4', '#5cf5c2', '#a8ffe2', '#eefff8')

WING_EDGES = (0, 7, 13.5, 20.5, 28)
GROUND = S1.GROUND
sides, _w, _g = S1.sides, S1._w, S1._g


def _bind():
    global box, part, lit, flames, glint, spike, Wing
    me = S1
    box, part, lit, flames, glint, spike, Wing = me.box, me.part, me.lit, me.flames, me.glint, me.spike, me.Wing


# ───────────────────────────── drawings used more than once ─────────────────────────────
def snowflake(p, cx, cy, r, w=0.3, a0=math.pi / 2, twigs=2):
    """The mask of a snowflake."""
    m = np.zeros((p.H, p.W), bool)
    for i in range(6):
        a = a0 + i * math.pi / 3
        c, s = math.cos(a), math.sin(a)
        m |= p.line([(cx, cy), (cx + c * r, cy + s * r)], w)
        for j in range(twigs):
            f = 0.48 + j * 0.27
            ln = r * (0.36 - j * 0.12)
            for q in (-1, 1):
                b = a + q * math.pi / 3
                m |= p.line([(cx + c * r * f, cy + s * r * f), (cx + c * r * f + math.cos(b) * ln, cy + s * r * f + math.sin(b) * ln)], w * 0.85)
    return m


def heart(p, cx, cy, s, mat=PINK, lit_=True, halo=0.7, v=0.5, rim=None):
    m = p.poly(K.heart_pts(cx, cy, s))
    if rim is not None:
        p.relief(p.grow(m, 1), rim, 0.6, 0.3, line=0.5)
    K.gem_pic(p, m, mat, v, lit=lit_, halo=halo)
    return m


def ice(p, m, seed, n=10, mat=ICE, v=0.5, sx=1.0, sy=1.6, alpha=1.0, edge=0.16):
    """Cut ice: facets that catch the light each in its own way, bright seams."""
    ids, e, own = p.cells(n, seed, sx, sy)
    gx = ((p.x * 0.8 - p.y * 0.55 + own * 3) % 2.6) / 2.6
    p.fill(m, mat, v + (own - 0.5) * 0.62 + np.where(gx < 0.18, 0.13, 0) - 0.12 * (p.y / p.h - 0.5), 0.25, alpha)
    p.fill(m & (e < edge), mat, 0.93, 0, alpha)
    return ids, e, own


def icebox(mat=ICE, v=0.5, seed=1, n=None, alpha=1.0, core=None, edge=0.16, k=4, line=True):
    """A block of ice; core: a light in its heart."""
    def fn(w, h, f):
        p = K.Pic(w, h, k, seed=seed + len(f))
        ice(p, p.all, seed, n or max(3, int(w * h / 1.5)), mat, v + K.FACE_LIGHT[f], alpha=alpha, edge=edge)
        if line:
            e = p.edge_all()
            p.fill(e, mat, 0.88, 0, 1.0 if alpha == 1 else min(1, alpha + 0.3))
        if core is not None:
            r = np.hypot((p.x / w - 0.5) * 1.7, (p.y / h - 0.5) * 1.5)
            p.light(p.all & (r < 0.8), core, 0.95 - r * 0.9, alpha=np.clip(0.95 - r * 1.1, 0, 1))
        return p
    return fn


def crystal_tex(s, tex, mat=ICE, v=0.5, seed=1, alpha=0.86, core=None):
    """The three pieces of a spike() of ice: a ridge down every face, light growing towards the tip."""
    for i in range(3):
        def fn(w, h, f, i=i):
            p = s.pic(w, h, seed=seed + i)
            side = np.where(p.x < w / 2, 0.17, -0.15)
            streak = np.where(((p.x * 0.9 + p.y * 0.7 + i) % 1.9) < 0.42, 0.14, 0)
            p.fill(p.all, mat, v + i * 0.13 + side + streak + K.FACE_LIGHT[f] + 0.12 * (0.5 - p.y / h), 0.3, alpha)
            p.fill(p.edge_all() & ((p.x < 0.3) | (p.y < 0.3)), mat, 0.96, 0, min(1, alpha + 0.12))
            if core is not None and sides(f):
                m = np.abs(p.x - w / 2) < max(0.16, w * 0.16)
                p.light(m, core, 0.9 - 0.25 * i, alpha=0.8)
            return p
        s.box(f'{tex}{i}', all=fn)


HEART_ROWS = ((((-1.72, 1.36), (0.36, 1.36)), 0.0, 0.5), (((-2.1, 4.2),), 0.5, 1.15), (((-1.62, 3.24),), 1.65, 0.75), (((-1.02, 2.04),), 2.4, 0.65), (((-0.45, 0.9),), 3.05, 0.5))


def heart3d(at, size, deep, tex):
    """A heart of blocks round `at` (its middle), `size` model pixels wide."""
    u = size / 4.2
    out = []
    for r, (cols, y, h) in enumerate(HEART_ROWS):
        for x, w in cols:
            out.append(box((round(at[0] + x * u, 3), round(at[1] + (y - 1.7) * u, 3), round(at[2] - deep / 2, 3)), (round(w * u, 3), round(h * u, 3), deep), f'{tex}{r}'))
    return out


def heart3d_tex(s, tex, mat=PINK, v=0.55, alpha=1.0, lit_=False):
    for r in range(len(HEART_ROWS)):
        def fn(w, h, f, r=r):
            p = s.pic(w, h, seed=9 + r)
            val = v + 0.24 - 0.10 * r + K.FACE_LIGHT[f] - 0.22 * (p.x / w - 0.4)
            (p.light if lit_ else p.fill)(p.all, mat, val, **({} if lit_ else {'alpha': alpha}))
            if r <= 1 and f == 'front':
                (p.light if lit_ else p.fill)((p.x < w * 0.34) & (p.y < h * 0.7), mat, 0.97, **({} if lit_ else {'alpha': alpha}))
            return p
        s.box(f'{tex}{r}', all=fn)


def velvet(p, m, seed=0, v=0.42, mat=NAVY):
    f = p.noise(3.0, seed, 3, sy=2.4) - 0.5
    p.fill(m, mat, v + f * 0.55 + (p.grain(seed) - 0.5) * 0.10, 0.4)


def scroll(p, cx, cy, s, flip=1, mat=SILVER, w=0.34):
    """A curl of silver thread."""
    pts = [(cx + flip * (s * (1 - i / 26) * math.cos(i * 0.42)), cy + s * (1 - i / 26) * math.sin(i * 0.42)) for i in range(24)]
    p.relief(p.line(pts, w, w * 0.6), mat, 0.66, 0.2, line=0.35, drop=0.45)


# ───────────────────────────── the wings ─────────────────────────────
def wings():
    w = Wing(28, 34, -14, WING_EDGES[1:-1])
    w.layer('w', clear=True)
    w.layer('w', inflate=0.05, glow=True)
    w.layer('c', depth=1.5, top=-14, height=19)
    w.layer('c', depth=1.5, top=-14, height=19, inflate=0.04, glow=True)
    # the arm: silver, wound round with ice
    for i, (x, y, ln, deg, th) in enumerate(((0.2, 1.4, 7.6, -30, 1.7), (6.6, -4.2, 7.0, -33, 1.5), (13.2, -8.4, 7.6, -12, 1.3), (20.6, -10.0, 7.6, 16, 1.0))):
        w.on(x, y, 0, box((0, -th / 2, -th / 2), (ln, th, th), f'arm{i}'), rot=(0, 0, deg), piece=i)
    # a crown of crystals along it, the tallest over the wrist
    for x, y, ln, th, deg, tex in ((3.4, -1.2, 3.8, 1.2, -18, 'ca'), (6.8, -4.6, 6.0, 1.7, -8, 'cb'), (10.2, -7.0, 4.6, 1.3, 2, 'ca'), (13.4, -8.8, 8.4, 2.0, 12, 'cb'), (17.0, -9.6, 5.4, 1.4, 22, 'ca'), (20.6, -10.2, 6.6, 1.6, 32, 'cc'), (24.4, -9.4, 4.4, 1.2, 44, 'ca')):
        w.more.append((x, y, 0, spike('body', (0, 0, 0), ln, th, tex)['boxes'], (0, 0, deg), None, {'clear': True}))
    # the heart at the root, beating
    w.on(1.4, 1.4, 0, box((-1.9, -1.9, -1.2), (3.8, 3.8, 2.4), 'setting'), rot=(0, 0, 45))
    w.more.append((1.4, 1.4, 0, heart3d((0, 0.1, 0), 3.0, 3.4, 'h'), (0, 0, 0), None, {'glow': True}))
    # icicles that hang from the joints and ring
    for x, y, ln in ((6.9, -2.8, 3.4), (13.6, -7.2, 4.2), (20.8, -8.8, 3.2)):
        w.on(x, y, 1.1, box((-0.45, 0, -0.45), (0.9, ln, 0.9), 'drop'), clear=True, anim='dangle', rate=0.5, phase=round(x, 2))
    for i, (x, y) in enumerate(((5.0, 12.0), (11.5, 17.0), (19.0, 15.0), (25.0, 4.0), (16.0, 3.0))):
        w.on(x, y, 0.5, box((-3.5, -3.5, 0), (7, 7, 0), 'flake'), scale=0.42, anim='glint', glow=True, phase=round(i * 1.27, 3), rate=1.3 + 0.2 * i)
    return {'slot': 'wings', 'name': 'Skrzydła Królowej Lodu', 'nameEn': 'Ice Queen wings', 'density': 4, 'frames': 8, 'fps': 8, 'parts': w.parts(),
            'wing': {'rest': 29, 'spread': 6, 'idle': 4.5, 'beat': 27, 'tempo': 0.74, 'lag': 0.6, 'curl': 1.2, 'lift': 0.55, 'shape': 0, 'shiver': 0.35, 'tuck': 27}}


def blade(base, tip, w, bulge=0.36):
    """The outline of a long crystal: a chisel at its end, widest at `bulge`."""
    bx, by = base
    tx, ty = tip
    ln = math.hypot(tx - bx, ty - by)
    ux, uy = (tx - bx) / ln, (ty - by) / ln
    nx, ny = -uy, ux
    at = lambda f, o: (bx + ux * ln * f + nx * o, by + uy * ln * f + ny * o)  # noqa: E731
    return [at(0, -w * 0.30), at(bulge, -w * 0.5), at(0.80, -w * 0.40), at(1, 0.06 * w), at(0.86, w * 0.36), at(bulge, w * 0.5), at(0, w * 0.30)]


def paint_wings(s, t):
    p = s.pic(28, 34, seed=211)
    # long crystals instead of feathers (the pivot is at y 14), from the outermost in; from blue at the back over violet to teal outside
    tips = [(27.8, 17.0, 26.4, 5.6), (27.0, 22.0, 24.6, 4.8), (25.2, 26.8, 22.2, 4.4), (22.6, 30.4, 19.6, 4.6), (19.4, 33.0, 17.0, 5.2), (15.8, 33.6, 14.2, 6.2), (12.3, 31.8, 11.4, 7.8), (9.0, 29.0, 8.7, 9.6), (5.9, 25.4, 6.0, 11.4), (3.0, 21.4, 3.4, 13.2)]
    n = len(tips)
    for i, (tx, ty, bx, by) in enumerate(tips):
        f = i / (n - 1)
        mat = K.blend(TEAL, DEEP, min(1, f * 2.2)) if f < 0.45 else K.blend(DEEP, VIOLET, 0.55 * math.sin((f - 0.45) / 0.55 * math.pi))
        mat = K.blend(mat, ICE, 0.34)
        pts = blade((bx, by), (tx, ty), 4.1)
        m = K.shard(p, pts, mat, ((bx, by), (tx, ty)), v=0.5, line=0.55, drop=0.35, alpha=0.9)
        # the northern lights run through them
        s_, d_, ln = K.along(p, m, [(bx, by), (tx, ty)])
        run = np.clip(np.sin(math.tau * (s_ * 0.9 - t + i * 0.085)), 0, 1) ** 1.6
        core = m & (np.abs(d_) < 0.62) & (s_ > 0.12) & (s_ < 0.93)
        col = AURORA if i % 3 != 1 else VIOLET
        p.light(core & (run > 0.12), col, 0.30 + 0.66 * run, alpha=0.35 + 0.6 * run)
        tip = p.edge(m) & (s_ > 0.62)
        p.light(tip, FROST, 0.55 + 0.4 * run, alpha=0.9)
    s.wing('w', p, WING_EDGES)
    # a second row of short bright ones in front and behind, frost on the arm
    c = s.pic(28, 19, seed=212)
    row = [(26.8, 11.4, 25.4, 4.2), (24.6, 14.0, 23.2, 3.6), (22.0, 15.8, 20.8, 3.4), (19.2, 17.0, 18.4, 3.8), (16.4, 17.8, 15.8, 4.6), (13.5, 18.0, 13.2, 5.8), (10.6, 17.6, 10.6, 7.2), (7.8, 17.0, 8.0, 8.8), (5.2, 16.8, 5.4, 10.4), (2.7, 16.6, 3.0, 12.0)]
    for i, (tx, ty, bx, by) in enumerate(row):
        m = K.shard(c, blade((bx, by), (tx, ty), 3.3, 0.45), ICE, ((bx, by), (tx, ty)), v=0.47, line=0.5, drop=0.5)
        if i % 2 == 0:
            s_, d_, ln = K.along(c, m, [(bx, by), (tx, ty)])
            c.light(m & (np.abs(d_) < 0.3) & (s_ > 0.3) & (s_ < 0.86), FROST, 0.55 + 0.4 * math.sin(math.tau * (t + i * 0.12)))
    line_ = spline([(0.4, 15.4), (6.8, 10.0), (13.4, 5.8), (20.6, 4.2), (27.2, 6.2)], n=10)
    for j in range(17, -1, -1):
        x, y = line_[min(len(line_) - 1, int(j / 17 * (len(line_) - 1)))]
        K.shard(c, blade((x, y - 1.2), (x + 0.4, y + 3.8 - 0.05 * j), 2.0, 0.5), K.blend(SNOW, ICE, 0.45), ((x, y - 1.2), (x + 0.4, y + 3.8)), v=0.56, line=0.45, drop=0.5)
    s.wing('c', c, WING_EDGES)

    def vine(q, f):
        if q.w > 4:
            m = np.abs(q.y - q.h / 2 - 0.36 * q.h * np.sin(q.x * 1.5)) < 0.2
            q.fill(m, ICE, 0.9, 0)
    for i in range(4):
        s.box(f'arm{i}', all=K.plate(SILVER, 0.5, 0.52, seed=213 + i, line=0.4, then=vine))
    crystal_tex(s, 'ca', ICE, 0.42, 220, 0.88, FROST)
    crystal_tex(s, 'cb', K.blend(DEEP, ICE, 0.5), 0.46, 223, 0.88, AURORA)
    crystal_tex(s, 'cc', K.blend(VIOLET, ICE, 0.35), 0.46, 226, 0.88, VIOLET)
    s.box('setting', all=K.plate(SILVER, 0.6, 0.56, seed=229, line=0.45, then=lambda q, f: K.frame(q, SILVER, 0.5, 0.75)))
    heart3d_tex(s, 'h', PINK, 0.5 + 0.12 * math.sin(math.tau * t), lit_=True)
    s.box('drop', all=lambda w, h, f: s.pic(w, h).fill(np.ones((max(1, round(h * 4)), max(1, round(w * 4))), bool), ICE, (lambda q: 0.95 - q.y / h * 0.35 + K.FACE_LIGHT[f])(s.pic(w, h)), alpha=0.85))
    fl = s.pic(7, 7, seed=230)
    fl.light(snowflake(fl, 3.5, 3.5, 3.3, 0.36), FROST, 0.95)
    s.pane('flake', fl)


# ───────────────────────────── clothes ─────────────────────────────
def shirt():
    W = _w()
    base = W.shirt_parts()
    mantle = [part('body', (0, 0, 0), box((-4, -0.2, -2), (8, 1.7, 4), 'mantle', inflate=1.0), box((-2.2, -1.5, -3.3), (4.4, 1.6, 1.4), 'collar'), hide='chest'),
              part('body', (0, 0, 0), box((-4.3, -1.7, 1.6), (8.6, 2.0, 1.8), 'neckfur'), box((-4.5, -1.6, -2.6), (1.7, 1.9, 5.0), 'neckside'), box((2.8, -1.6, -2.6), (1.7, 1.9, 5.0), 'neckside'), hide='chest')]
    for b, arms, x, w, e in (('rightArm', 'wide', -3, 4, ''), ('leftArm', 'wide', -1, 4, ''), ('rightArm', 'slim', -2, 3, 's'), ('leftArm', 'slim', -1, 3, 's')):
        mantle.append(part(b, (0, 0, 0), box((x, -2.2, -2), (w, 2.3, 4), 'cap' + e, inflate=0.92), arms=arms, hide='chest'))
        mantle.append(part(b, (0, 0, 0), box((x, 5.6, -2), (w, 1.7, 4), 'cuff' + e, inflate=0.95), arms=arms, hide='chest'))
    skirt = [part(b, (0, 0, 0), box((-2, -0.4, -2), (4, 7.0, 4), 'skirt' + e, inflate=0.60 + g), box((-2, 5.4, -2), (4, 1.4, 4), 'hem' + e, inflate=0.98 + g), hide='legs') for b, e, g in (('rightLeg', 'R', 0.0), ('leftLeg', 'L', 0.02))]
    clasp = [part('body', (0, 1.6, -3.2), *heart3d((0, 0, 0), 2.6, 1.0, 'h'), hide='chest', glow=True, anim='pulse'), part('body', (0, 0, 0), box((-1.4, 8.6, -3.0), (2.8, 1.9, 0.6), 'buckle'), hide='chest')]
    return {'slot': 'shirt', 'name': 'Płaszcz zimy', 'nameEn': 'Winter coat', 'density': 4, 'parts': base + mantle + skirt + clasp + lit(base + skirt)}


def paint_shirt(s, t):
    p = s.pic(24, 12, wrap=True, seed=241)
    velvet(p, p.all, 1)
    # the front: two rows of silver buttons, an edge of silver braid, curls of thread
    p.relief(p.rect(7.55, 2, 8.45, 13), SILVER, 0.56, 0.35, line=0.35)
    for y in (4.2, 6.2, 8.2):
        for x in (6.35, 9.65):
            p.relief(p.ell(x, y, 0.55), SILVER, 0.66, 0.5, line=0.5, drop=0.6)
            p.light(p.ell(x, y, 0.2), FROST, 0.9)
    for sgn in (-1, 1):
        scroll(p, 8 + sgn * 2.9, 5.6, 1.35, sgn)
        scroll(p, 8 + sgn * 2.7, 10.7, 0.95, -sgn)
    # a great snowflake of light on the back, curls round it
    m = snowflake(p, 20, 5.4, 3.7, 0.42)
    p.relief(p.grow(m, 1), SILVER, 0.55, 0.35, line=0.4)
    p.light(m, FROST, 0.95 - np.hypot(p.x - 20, p.y - 5.4) / 5.5, halo=0.6)
    for sgn in (-1, 1):
        scroll(p, 20 + sgn * 2.9, 10.4, 0.95, sgn)
    # the belt
    p.relief(p.rect(-1, 8.9, 25, 10.3), SILVER, 0.40, 0.4, line=0.5, tex=(p.noise(0.8, 5) - 0.5) * 0.12)
    p.relief(p.rect(-1, 9.35, 25, 9.85), SILVER, 0.75, 0.2, drop=0.3)
    # stars of frost all over
    r = np.random.RandomState(7)
    for _ in range(16):
        x, y = r.uniform(0, 24), r.uniform(1.5, 11.5)
        if p.g[int(y * 4) % p.H, int(x * 4) % p.W, 3] == 0:
            p.light(p.ell(x, y, 0.14), FROST, 0.5 + r.uniform(0, 0.4))
    top = s.pic(8, 4, seed=242)
    velvet(top, top.all, 2, 0.55)
    s.box('torso', ring=p, top=top)
    a = s.pic(16, 12, wrap=True, seed=243)
    velvet(a, a.y < 9.4, 3)
    for y in (3.6, 7.0):
        a.relief(a.rect(-1, y, 17, y + 0.5), SILVER, 0.62, 0.25, line=0.35)
    a.relief(snowflake(a, 2.0, 5.3, 1.45, 0.3, twigs=1), SILVER, 0.75, 0.2, line=0.3)
    s.limbs('arm', a)
    furry = lambda v, sd: (lambda w, h, f: (lambda q: (K.fur(q, q.all, SNOW, v + K.FACE_LIGHT[f] * 0.8, sd + len(f)), q)[1])(s.pic(w, h, seed=sd)))  # noqa: E731
    for k_ in ('mantle', 'collar', 'neckfur', 'neckside', 'cap', 'caps', 'cuff', 'cuffs', 'hemR', 'hemL'):
        s.box(k_, all=furry(0.62, 244))
    c = s.pic(16, 7, wrap=True, seed=245)
    velvet(c, c.all, 5, 0.40)
    c.relief(c.rect(-1, 4.6, 17, 5.1), SILVER, 0.62, 0.25, line=0.35)
    for x, r_ in ((2.0, 1.9), (6.0, 1.6), (14.0, 1.6)):
        m = snowflake(c, x, 2.5, r_, 0.3)
        c.light(m, FROST, 0.62 - np.hypot(c.x - x, c.y - 2.5) / 5, halo=0.2)
    s.limbs('skirt', c)
    heart3d_tex(s, 'h', PINK, 0.52, lit_=True)
    s.box('buckle', all=K.plate(SILVER, 0.5, 0.62, seed=246, line=0.45, then=lambda q, f: heart(q, 1.4, 0.95, 1.35, rim=None) if f == 'front' else None))


def pants():
    W = _w()
    base = W.pants_parts()
    for p, side in ((base[1], 'R'), (base[2], 'L')):
        p['boxes'][0]['tex'] = 'leg' + side
    knee = []
    for bone, sgn in (('rightLeg', -1), ('leftLeg', 1)):
        knee.append(part(bone, (0, 0, 0), box((-1.8, 4.4, -2.95), (3.6, 3.0, 0.8), 'knee'), hide='legs'))
        for x, ln, th, rx, rz in ((0.0, 3.6, 1.3, 22, 0), (-1.1, 2.7, 1.0, 26, -26), (1.1, 2.7, 1.0, 26, 26)):
            knee.append(spike(bone, (x, 5.0, -2.9), ln, th, 'kc', rot=(rx, 0, rz), hide='legs', clear=True))
        knee.append(spike(bone, (sgn * 2.5, 9.4, 0.6), 3.4, 1.1, 'kc', rot=(-18, 0, sgn * 24), hide='legs', clear=True))
    return {'slot': 'pants', 'name': 'Mroźne spodnie', 'nameEn': 'Frost trousers', 'density': 4, 'parts': base + knee + lit(base[1:])}


def paint_pants(s, t):
    p = s.pic(16, 12, wrap=True, seed=251)
    # quilted velvet above, ice below: it grows up from the ground
    velvet(p, p.all, 1, 0.42)
    q1, q2 = (p.x + p.y) % 2.0, (p.x - p.y) % 2.0
    p.shade((np.minimum(q1, 2 - q1) < 0.2) | (np.minimum(q2, 2 - q2) < 0.2), 0.62)
    dot = (np.minimum(q1, 2 - q1) < 0.24) & (np.minimum(q2, 2 - q2) < 0.24)
    p.fill(dot, SILVER, 0.82, 0)
    p.relief(p.rect(1.3, -1, 2.7, 7), SILVER, 0.5, 0.4, line=0.4)
    p.light(p.rect(1.8, 0.4, 2.2, 6.6), AURORA, 0.55 + 0.35 * np.sin(p.y * 1.3), halo=0.5)
    top = 7.0 + 1.5 * np.abs(((p.x / 1.6) % 1) - 0.5) * 2 * (0.5 + p.noise(1.6, 9, 1)) - 0.9
    m = p.y > top
    p.shade(p.shift(m, 0, -1) & ~m, 0.6)
    ice(p, m, 3, 26, K.blend(ICE, DEEP, 0.35), 0.5)
    p.fill(m & (p.y < top + 0.5), SNOW, 0.95, 0)
    p.relief(p.rect(-1, 11.1, 17, 11.7), SILVER, 0.6, 0.3, line=0.35)
    K.embers(p, m & (p.y < 11), 12, 4, FROST)
    s.limbs('leg', p)
    h = s.pic(24, 3, wrap=True, seed=252)
    velvet(h, h.all, 1, 0.42)
    h.relief(h.rect(-1, 0.3, 25, 1.7), SILVER, 0.48, 0.4, line=0.4)
    s.box('hips', ring=h)
    s.box('knee', all=K.plate(SILVER, 0.5, 0.56, seed=253, line=0.45, then=lambda q, f: heart(q, 1.8, 1.55, 1.9) if f == 'front' else None))
    crystal_tex(s, 'kc', ICE, 0.45, 254, 0.88, FROST)


def shoes():
    W = _w()
    base = W.shoe_parts(high=8, toe=False)
    more = []
    for bone, sgn in (('rightLeg', -1), ('leftLeg', 1)):
        more.append(part(bone, (0, 0, 0), box((-2, 9.6, -3.3), (4, 1.3, 1.1), 'toe', inflate=0.46), hide='feet'))
        more.append(part(bone, (0, 0, 0), box((-2, 3.2, -2), (4, 1.6, 4), 'fur', inflate=0.98), hide='legs'))
        # the blade: a runner turned up in front, on two posts
        more.append(part(bone, (0, 0, 0), box((-0.4, 11.2, -4.6), (0.8, 0.9, 8.2), 'runner'), box((-0.4, 9.9, -5.4), (0.8, 1.6, 0.9), 'curl'), box((-0.4, 8.9, -5.1), (0.8, 1.1, 0.8), 'curl2'), box((-0.7, 10.6, -2.9), (1.4, 0.9, 1.4), 'post'), box((-0.7, 10.6, 1.9), (1.4, 0.9, 1.4), 'post'), hide='feet'))
        more.append(part(bone, (0, 6.1, -2.75), *heart3d((0, 0, 0), 1.7, 0.7, 'h'), glow=True, anim='pulse', hide='feet', phase=1.0 + sgn))
        more.append(part(bone, (sgn * 2.6, 4.6, -0.4), box((-0.3, 0, -0.3), (0.6, 2.2, 0.6), 'cord'), box((-0.75, 2.0, -0.75), (1.5, 1.5, 1.5), 'pom'), anim='dangle', rate=0.9, phase=1.0 + sgn, hide='feet'))
    return {'slot': 'shoes', 'name': 'Łyżwy', 'nameEn': 'Ice skates', 'density': 4, 'parts': base + more + lit(base + [m for m in more if m['boxes'][0]['tex'] == 'runner'])}


def paint_shoes(s, t):
    p = s.pic(16, 8, wrap=True, seed=261)
    boot = p.y < 6.5
    p.fill(boot, SNOW, 0.62 + (p.noise(2.2, 1, 2) - 0.5) * 0.3 - 0.05 * p.y, 0.4)
    # the leather in panels, laces crossed in front
    for x0, x1 in ((0.0, 3.4), (12.6, 16.0)):
        p.relief(p.rect(x0, 2.6, x1, 6.3), SNOW, 0.7, 0.4, line=0.25)
    p.relief(p.rect(5.0, -1, 7.0, 6.2), NAVY, 0.42, 0.4, line=0.4)
    for i, y in enumerate(np.arange(0.5, 6.0, 1.05)):
        p.relief(p.line([(4.9, y), (7.1, y + 0.8)], 0.36), PINK, 0.62, 0.2, line=0.3)
        p.relief(p.line([(7.1, y), (4.9, y + 0.8)], 0.36), PINK, 0.72, 0.2, line=0.3)
    p.relief(snowflake(p, 14.0, 3.0, 1.25, 0.28, twigs=1), SILVER, 0.75, 0.2, line=0.3)
    # the sole and, under it, the dark gap the blade stands in
    p.relief(p.rect(-1, 5.7, 17, 6.6), SILVER, 0.5, 0.35, line=0.45)
    p.put(p.y > 6.5, '#0a1230')
    for x in (4.9, 7.1, 1.2, 2.8, 13.2, 14.8, 9.2, 10.8):
        p.fill(p.rect(x - 0.3, 6.5, x + 0.3, 7.6), SILVER, 0.55)
    p.fill(p.y > 7.4, SILVER, 0.9 - np.abs((p.x % 4) - 2) * 0.15, 0)
    p.light(p.y > 7.72, FROST, 0.75)
    b = s.pic(4, 4, seed=262)
    b.put(b.all, '#0a1230')
    b.fill(b.rect(1.5, -1, 2.5, 5), SILVER, 0.8)
    s.box('shoe', ring=p, bottom=b)
    s.box('toe', all=K.plate(SNOW, 0.5, 0.7, seed=263, line=0.25, then=lambda q, f: q.relief(q.rect(-1, q.h - 0.45, 9, 9), SILVER, 0.55, 0.25, line=0.3) if sides(f) else None))
    s.box('fur', all=lambda w, h, f: (lambda q: (K.fur(q, q.all, SNOW, 0.64 + K.FACE_LIGHT[f], 264 + len(f)), q)[1])(s.pic(w, h, seed=264)))
    s.box('pom', all=lambda w, h, f: (lambda q: (K.fur(q, q.all, PINK, 0.68 + K.FACE_LIGHT[f], 265, 0.8, 0.8), q)[1])(s.pic(w, h, seed=265)))
    s.box('cord', all=K.plate(PINK, 0.2, 0.5, seed=1))
    s.box('runner', all=K.plate(SILVER, 0.35, 0.72, seed=266, line=0.3, then=lambda q, f: q.light(q.rect(-1, q.h - 0.27, 99, 9), FROST, 0.8) if sides(f) else None))
    for k_ in ('curl', 'curl2', 'post'):
        s.box(k_, all=K.plate(SILVER, 0.35, 0.68, seed=267, line=0.35))
    heart3d_tex(s, 'h', PINK, 0.55, lit_=True)


def hands():
    W = _w()
    M = W.MORE
    parts = [*M.cuffs(4.6, 2.0, 'band', grow=0.6)]
    for b, arms, x, w, side in M.ARMS:
        sgn = -1 if side[0] == 'R' else 1
        e = 's' if w == 3 else ''
        mid, out = x + w / 2, (x - 0.9 if sgn < 0 else x + w + 0.9)
        parts.append(part(b, (0, 0, 0), box((x, 2.9, -2), (w, 1.6, 4), 'fur' + e, inflate=0.95), arms=arms, hide='chest'))
        parts.append(part(b, (0, 0, 0), box((x, 5.4, -2), (w, 4.6, 4), 'fist' + e, inflate=1.0), arms=arms, hide='chest', clear=True))
        for ox, oy, oz, ln, th, rx, rz, tex in ((out, 6.2, -1.2, 4.6, 1.5, 14, sgn * 48, 'fa'), (out, 7.6, 1.0, 3.8, 1.3, -20, sgn * 62, 'fb'), (out, 9.0, -0.4, 3.2, 1.1, 4, sgn * 82, 'fa'), (mid, 6.4, -2.9, 3.4, 1.3, 62, sgn * 8, 'fb'), (mid + sgn * 0.9, 8.4, -2.9, 2.6, 1.1, 84, sgn * 10, 'fa')):
            parts.append(spike(b, (ox, oy, oz), ln, th, tex, rot=(rx, 0, rz), arms=arms, hide='chest', clear=True))
        parts.append(part(b, (0, 0, 0), box((x + 0.35, 5.9, -1.65), (w - 0.7, 3.5, 3.3), 'core' + e, inflate=0.62), arms=arms, hide='chest', glow=True))
        parts.append(part(b, (mid, 4.9, -2.9), *heart3d((0, 0, 0), 1.6, 0.8, 'h'), arms=arms, hide='chest', glow=True))
    return {'slot': 'hands', 'name': 'Lodowe pięści', 'nameEn': 'Fists of ice', 'density': 4, 'parts': parts}


def paint_hands(s, t):
    band = s.pic(16, 2, wrap=True, seed=271)
    band.relief(band.all, SILVER, 0.55, 0.45, line=0.45, drop=0)
    for x in np.arange(0, 16, 2.0):
        band.relief(band.poly([(x, 0.45), (x + 0.45, 1.0), (x, 1.55), (x - 0.45, 1.0)]), SILVER, 0.85, 0.3, line=0.3)
    s.limbs('band', band)
    for e in ('', 's'):
        s.box('fur' + e, all=lambda w, h, f: (lambda q: (K.fur(q, q.all, SNOW, 0.64 + K.FACE_LIGHT[f], 272 + len(f)), q)[1])(s.pic(w, h, seed=272)))
        s.box('fist' + e, all=icebox(ICE, 0.52, 273, 12, alpha=0.74, edge=0.13))

        def core(w, h, f):
            q = s.pic(w, h, seed=274)
            r = np.hypot((q.x / w - 0.5) * 2, (q.y / h - 0.5) * 2)
            q.light(q.all, AURORA, 0.75 - r * 0.45 + (q.noise(1.4, 3) - 0.5) * 0.5, alpha=np.clip(0.85 - r * 0.62, 0, 1))
            return q
        s.box('core' + e, all=core)
    crystal_tex(s, 'fa', ICE, 0.46, 275, 0.86, FROST)
    crystal_tex(s, 'fb', K.blend(DEEP, VIOLET, 0.4), 0.5, 278, 0.86, VIOLET)
    heart3d_tex(s, 'h', PINK, 0.55, lit_=True)


# ───────────────────────────── the neck, the face, the back, the head ─────────────────────────────
def neck():
    W = _w()
    parts = [W.MORE.neck_shell(8, tex='chain', grow=0.64),
             part('body', (0, 3.6, -2.9), box((-1.95, -1.0, -0.65), (3.9, 3.9, 0.7), 'back'), box((-0.45, -1.9, -0.55), (0.9, 1.1, 0.5), 'loop'), anim='dangle', rate=0.1, hide='chest', rot=[0, 0, 0]),
             part('body', (0, 3.6, -2.9), *heart3d((0, 0.98, -0.75), 3.7, 0.8, 'g'), anim='dangle', rate=0.1, clear=True, hide='chest'),
             part('body', (0, 3.6, -2.9), *heart3d((0, 1.0, -0.95), 2.5, 1.0, 'h'), anim='pulse', glow=True, hide='chest'),
             glint('body', (1.2, 3.4, -4.0), 0.5, 1.9, 0.36, hide='chest')]
    return {'slot': 'neck', 'name': 'Serce z lodu', 'nameEn': 'Heart of ice', 'density': 4, 'parts': parts}


def paint_neck(s, t):
    p = s.pic(24, 8, wrap=True, seed=281)
    K.links(p, [(0, 0.9), (4.4, 1.0), (6.0, 2.2), (8.0, 3.9), (10.0, 2.2), (11.6, 1.0), (16.4, 0.9), (24.0, 0.9)], SILVER, 0.52, 0.72)
    for x, y in ((5.2, 2.3), (10.8, 2.3)):
        K.gem_pic(p, p.poly([(x, y), (x + 0.55, y + 0.9), (x, y + 1.9), (x - 0.55, y + 0.9)]), ICE, 0.6)
    s.box('chain', ring=p)

    def back(w, h, f):
        q = s.pic(w, h, seed=282)
        if f in ('front', 'back'):
            m = q.poly(K.heart_pts(w / 2, h / 2 + 0.05, 4.0))
            q.relief(m, SILVER, 0.6, 0.5, line=0.5, drop=0)
        return q
    s.box('back', all=back)
    s.box('loop', all=K.plate(SILVER, 0.3, 0.6, seed=283, line=0.4))
    heart3d_tex(s, 'h', PINK, 0.6, lit_=True)
    heart3d_tex(s, 'g', ICE, 0.62, alpha=0.82)
    s.cross('star', K.star_pic(s.pic(7, 7), 3.5, 3.5, 3.4, FROST))


def face():
    parts = [part('head', (0, 0, 0), box((-4, -8, -4.0), (8, 8, 0), 'mask', inflate=0.72), box((-4, -5.6, -4), (8, 1.2, 8), 'band', inflate=0.55)),
             part('head', (0, -6.6, -4.9), *heart3d((0, 0, 0), 1.9, 0.7, 'h'), glow=True, anim='pulse', hide='head')]
    for sgn in (-1, 1):
        for y, z, ln, th, rz, ry, tex in ((-6.6, -4.4, 5.4, 1.3, 34, 26, 'ma'), (-5.6, -4.3, 4.6, 1.2, 58, 34, 'mb'), (-4.6, -4.2, 3.6, 1.0, 82, 40, 'ma'), (-7.2, -4.5, 3.8, 1.0, 12, 14, 'mb')):
            parts.append(spike('head', (sgn * (3.9 if rz > 20 else 2.4), y, z), ln, th, tex, rot=(-14, 0, sgn * rz), clear=True, hide='head'))
    return {'slot': 'face', 'name': 'Maska szronu', 'nameEn': 'Frost mask', 'density': 4, 'parts': parts + lit(parts[:1])}


def paint_face(s, t):
    p = s.pic(8, 8, seed=291)
    m = p.poly([(0.0, 1.0), (1.2, 0.3), (2.6, 1.0), (4, 0.2), (5.4, 1.0), (6.8, 0.3), (8.0, 1.0), (8.0, 4.4), (7.0, 5.6), (5.4, 5.2), (4.5, 5.9), (4.0, 6.6), (3.5, 5.9), (2.6, 5.2), (1.0, 5.6), (0.0, 4.4)])
    p.relief(m, SNOW, 0.66, 0.9, line=0.3, drop=0, tex=(p.noise(2.0, 2, 2) - 0.5) * 0.16)
    # frost patterns: ferns of ice from the edges
    for sgn in (-1, 1):
        X = lambda x: 4 + sgn * x  # noqa: E731, B023
        for pts in ([(X(0.4), 1.6), (X(1.5), 1.5), (X(2.8), 1.0)], [(X(3.7), 4.6), (X(2.9), 5.0), (X(1.4), 4.9)]):
            p.fill(p.line(pts, 0.26, 0.2) & m, ICE, 0.55)
            for q in range(3):
                x, y = pts[1]
                p.fill(p.line([(x + (q - 1) * 0.5 * sgn, y), (x + (q - 1) * 0.5 * sgn + 0.3 * sgn, y + 0.55)], 0.2) & m, ICE, 0.6)
        eye = p.poly([(X(0.75), 3.9), (X(1.5), 2.9), (X(2.6), 2.35), (X(3.5), 2.0), (X(3.0), 3.3), (X(1.9), 3.95)])
        p.relief(p.grow(eye, 1), SILVER, 0.55, 0.3, line=0.5, drop=0.3)
        p.put(eye, '#0a1a44')
        p.light(p.shrink(eye, 1), FROST, 0.30 + 0.55 * (1 - np.hypot(p.x - X(1.95), (p.y - 3.1) * 1.3) / 1.2), halo=0.6)
        for a, b in (((3.0, 2.2), (3.75, 1.5)), ((2.4, 2.1), (2.9, 1.3)), ((1.8, 2.2), (2.0, 1.5))):   # lashes of ice
            p.fill(p.line([(X(a[0]), a[1]), (X(b[0]), b[1])], 0.26, 0.14), DEEP, 0.3)
        p.light(p.poly([(X(2.3), 4.5), (X(2.6), 5.1), (X(2.3), 5.5), (X(2.0), 5.1)]), PINK, 0.75, halo=0.5)
    p.relief(p.edge(m, 1), SILVER, 0.75, 0.2, drop=0)
    s.box('mask', front=p)
    b = s.pic(32, 1.2, wrap=True, seed=292)
    velvet(b, b.all, 2, 0.5)
    b.relief(b.rect(-1, 0, 33, 0.3) | b.rect(-1, 0.9, 33, 2), SILVER, 0.6, 0.2)
    b.cut(b.rect(8.0, -1, 16.0, 9))
    s.box('band', ring=b)
    heart3d_tex(s, 'h', PINK, 0.55, lit_=True)
    crystal_tex(s, 'ma', ICE, 0.48, 293, 0.88, FROST)
    crystal_tex(s, 'mb', K.blend(DEEP, VIOLET, 0.35), 0.5, 296, 0.88, AURORA)


def back():
    parts = [part('body', (0, 0, 0), box((-3.2, 1.6, 2.2), (6.4, 6.4, 1.4), 'base'), box((-2.2, 2.6, 3.5), (4.4, 4.4, 0.8), 'boss'), box((-4, 0, -2.55), (8, 12, 0), 'sash'), hide=''),
             part('body', (0, 5.0, 4.6), *heart3d((0, 0, 0), 3.4, 1.4, 'h'), glow=True, anim='pulse')]
    parts[0].pop('hide')
    for i, (x, y, ln, th, rz, tex) in enumerate(((0, 2.4, 14.5, 2.5, 0, 'ba'), (-1.7, 3.0, 12.0, 2.2, -24, 'bb'), (1.7, 3.0, 12.8, 2.2, 22, 'bc'), (-2.6, 4.2, 9.6, 2.0, -50, 'ba'), (2.6, 4.2, 9.0, 2.0, 50, 'ba'), (-2.6, 5.8, 7.0, 1.7, -78, 'bc'), (2.6, 5.8, 7.6, 1.7, 80, 'bb'), (-1.6, 7.2, 5.4, 1.4, -128, 'ba'), (1.6, 7.2, 5.0, 1.4, 126, 'ba'), (0, 7.6, 6.2, 1.5, 180, 'bb'))):
        parts.append(spike('body', (x, y, 3.0 + 0.12 * (i % 3)), ln, th, tex, rot=(-14 if abs(rz) < 90 else 12, 0, rz), clear=True))
    for i, (x, y, z, sz, ph) in enumerate(((-7.0, -6.5, 5.6, 1.2, 0.0), (7.6, -7.4, 5.2, 1.4, 1.9), (9.4, 3.0, 5.0, 1.0, 3.3), (-9.6, 1.8, 5.4, 1.1, 4.6))):
        parts.append(part('body', (x, y, z), box((-sz / 2, -sz, -sz / 2), (sz, sz * 2, sz), f'loose{i % 2}'), anim='float', rate=0.9, phase=ph, clear=True, rot=[0, 30, 18]))
    return {'slot': 'back', 'name': 'Kryształy na plecach', 'nameEn': 'Crystals on the back', 'density': 4, 'tall': True, 'parts': parts + lit(parts[:1])}


def paint_back(s, t):
    s.box('base', all=icebox(K.blend(DEEP, ICE, 0.4), 0.5, 301, 16))
    s.box('boss', all=K.plate(SILVER, 0.6, 0.6, seed=302, line=0.45, then=lambda q, f: (K.frame(q, SILVER, 0.5, 0.78), q.light(snowflake(q, q.w / 2, q.h / 2, 1.9, 0.26, twigs=1), FROST, 0.8)) if f == 'back' else None))
    p = s.pic(8, 12, seed=303)
    for a, b in (((-0.4, 0.4), (8.4, 9.4)), ((8.4, 0.4), (-0.4, 9.4))):
        p.relief(p.line([a, b], 1.1), NAVY, 0.55, 0.4, line=0.5)
        K.stitches(p, [a, b], '#dcecff', 0.7, 0.36)
    heart(p, 4, 4.9, 2.3, lit_=False, rim=SILVER)
    s.box('sash', front=p)
    heart3d_tex(s, 'h', PINK, 0.55, lit_=True)
    crystal_tex(s, 'ba', ICE, 0.42, 304, 0.88, FROST)
    crystal_tex(s, 'bb', K.blend(DEEP, TEAL, 0.5), 0.5, 307, 0.88, AURORA)
    crystal_tex(s, 'bc', K.blend(DEEP, VIOLET, 0.6), 0.5, 310, 0.88, VIOLET)
    for i, (mat, c) in enumerate(((ICE, FROST), (K.blend(DEEP, VIOLET, 0.5), VIOLET))):
        s.box(f'loose{i}', all=icebox(mat, 0.36, 313 + i, 3, alpha=0.88, edge=0.1, core=c))


def hat():
    parts = [part('head', (0, 0, 0), box((-4, -8, -4), (8, 8, 8), 'hood', inflate=0.92), box((-3.4, -10.2, -1.6), (6.8, 1.8, 7.2), 'crown'), box((-2.6, -9.0, 4.6), (5.2, 5.6, 1.8), 'point'), box((-1.6, -6.4, 6.2), (3.2, 4.2, 1.4), 'tail'),
                  # the fur round the face
                  box((-5.3, -10.0, -5.9), (10.6, 2.0, 2.2), 'furtop'), box((-5.75, -8.5, -5.8), (1.8, 8.6, 2.1), 'furside'), box((3.95, -8.5, -5.8), (1.8, 8.6, 2.1), 'furside', mirror=True))]
    for x, ln, rz in ((0, 5.2, 0), (-1.8, 3.9, -14), (1.8, 3.9, 14), (-3.5, 2.8, -26), (3.5, 2.8, 26)):   # a diadem of ice in the fur
        parts.append(spike('head', (x, -9.9, -5.0), ln, 1.3 if x == 0 else 1.05, 'da' if x == 0 else 'db', rot=(-10, 0, rz), clear=True))
    parts.append(part('head', (0, -9.0, -6.5), *heart3d((0, 0, 0), 2.1, 0.9, 'h'), glow=True, anim='pulse'))
    for sgn in (-1, 1):
        parts.append({'bone': 'head', 'pivot': [sgn * 1.6, 0.6, -5.2], 'anim': 'dangle', 'rate': 0.9, 'phase': 1.0 + sgn, 'boxes': [box((-0.2, 0, -0.2), (0.4, 2.6 + 0.6 * sgn, 0.4), 'cord' + ('a' if sgn > 0 else 'b')), box((-0.85, 2.4 + 0.6 * sgn, -0.85), (1.7, 1.7, 1.7), 'pom')]})
    return {'slot': 'hat', 'name': 'Śnieżny kaptur', 'nameEn': 'Snow hood', 'density': 4, 'parts': parts + lit(parts[:1])}


def paint_hat(s, t):
    p = s.pic(32, 8, wrap=True, seed=321)
    velvet(p, p.all, 1, 0.42)
    p.relief(p.rect(-1, 7.2, 33, 9), SILVER, 0.6, 0.35, line=0.35)
    for x in (4, 20):
        m = snowflake(p, x, 3.9, 2.6, 0.36)
        p.relief(p.grow(m, 1), SILVER, 0.55, 0.3, line=0.35)
        p.light(m, FROST, 0.9 - np.hypot(p.x - x, p.y - 3.9) / 4.5, halo=0.5)
    for sgn in (-1, 1):
        scroll(p, 28 + sgn * 2.6, 5.4, 1.2, sgn)
    p.cut(p.rect(9.0, 0.9, 15.0, 9))
    top = s.pic(8, 8, seed=322)
    velvet(top, top.all, 2, 0.5)
    s.box('hood', ring=p, top=top)

    def vel(w, h, f):
        q = s.pic(w, h, seed=323)
        velvet(q, q.all, 3 + len(f), 0.44 + K.FACE_LIGHT[f] * 0.7)
        q.relief(q.edge_all() | q.rect(-1, q.h - 0.5, 99, 99) if sides(f) else np.zeros_like(q.a, bool), SILVER, 0.6, 0.2, drop=0)
        if f == 'back' and h > 5:
            q.light(snowflake(q, w / 2, h / 2, 1.9, 0.3), FROST, 0.85, halo=0.5)
        return q
    for k_ in ('crown', 'point', 'tail'):
        s.box(k_, all=vel)
    for k_ in ('furtop', 'furside'):
        s.box(k_, all=lambda w, h, f: (lambda q: (K.fur(q, q.all, SNOW, 0.66 + K.FACE_LIGHT[f] * 0.8, 324 + len(f)), q)[1])(s.pic(w, h, seed=324)))
    crystal_tex(s, 'da', K.blend(DEEP, TEAL, 0.4), 0.5, 325, 0.9, AURORA)
    crystal_tex(s, 'db', ICE, 0.48, 328, 0.9, FROST)
    heart3d_tex(s, 'h', PINK, 0.55, lit_=True)
    for k_ in ('corda', 'cordb'):
        s.box(k_, all=K.plate(SILVER, 0.15, 0.6, seed=1))
    s.box('pom', all=lambda w, h, f: (lambda q: (K.fur(q, q.all, SNOW, 0.7 + K.FACE_LIGHT[f], 331, 0.9, 0.9), q)[1])(s.pic(w, h, seed=331)))


# ───────────────────────────── the halo, the aura ─────────────────────────────
def halo():
    y = -13.4
    ring = {'bone': 'head', 'pivot': [0, y, 0], 'anim': 'bob', 'rate': 0.5}
    parts = [{**ring, 'rot': [0, i * 45, 0], 'boxes': [box((-2.2, 0.2, 4.6), (4.4, 1.0, 0.7), 'arc'), box((-0.55, 0.05, 5.1), (1.1, 1.1, 0.6), 'stud')]} for i in range(8)]
    up = []
    for i in range(8):
        a = math.radians(i * 45)
        ln, th, tex = ((5.2, 1.5, 'hb') if i % 4 == 0 else (4.0, 1.25, 'hc') if i % 2 == 0 else (2.7, 1.0, 'ha'))
        up.append(spike('head', (round(4.95 * math.sin(a), 4), y + 0.3, round(4.95 * math.cos(a), 4)), ln, th, tex, rot=(-9 * math.cos(a), math.degrees(a) * 0, 9 * math.sin(a)), clear=True, parent=0))
    hearts = [{'bone': 'head', 'pivot': [round(5.3 * math.sin(math.radians(a)), 4), y - 0.7, round(5.3 * math.cos(math.radians(a)), 4)], 'parent': 0, 'rot': [0, a, 0], 'glow': True, 'anim': 'pulse', 'phase': a / 90, 'boxes': heart3d((0, 0, 0.2), 1.9, 0.8, 'h')} for a in (0, 90, 180, 270)]
    glow = [{'bone': 'head', 'pivot': [0, y, 0], 'anim': 'glow', 'glow': True, 'boxes': [box((-7.5, 1.5, -7.5), (15, 0, 15), 'light')]}]
    snow = [{'bone': 'head', 'pivot': [0, y - 2.0 + (i % 3), 7.0], 'scale': 0.36, 'anim': 'orbit', 'glow': True, 'phase': round(i * math.tau / 6, 4), 'rate': (0.8, -0.6)[i % 2], 'boxes': [box((-3.5, -3.5, 0), (7, 7, 0), 'flake'), box((0, -3.5, -3.5), (0, 7, 7), 'flakeside')]} for i in range(6)]
    return {'slot': 'halo', 'name': 'Lodowa korona', 'nameEn': 'Crown of ice', 'density': 4, 'parts': parts + up + hearts + glow + snow}


def paint_halo(s, t):
    s.box('arc', all=K.plate(SILVER, 0.4, 0.58, seed=341, line=0.4, then=lambda q, f: q.light(q.rect(-1, q.h / 2 - 0.13, 9, q.h / 2 + 0.13), FROST, 0.7) if f in ('front', 'back') else None))
    s.box('stud', all=icebox(ICE, 0.6, 342, 2))
    crystal_tex(s, 'ha', ICE, 0.46, 343, 0.88, FROST)
    crystal_tex(s, 'hb', K.blend(DEEP, TEAL, 0.4), 0.5, 346, 0.88, AURORA)
    crystal_tex(s, 'hc', K.blend(DEEP, VIOLET, 0.5), 0.5, 349, 0.88, VIOLET)
    heart3d_tex(s, 'h', PINK, 0.55, lit_=True)
    q = s.pic(15, 15, seed=350)
    r = np.hypot(q.x - 7.5, q.y - 7.5) / 7.5
    q.light(r < 1, FROST, 0.45, alpha=np.clip((1 - np.abs(r - 0.66) / 0.34), 0, 1) ** 1.6 * 0.5)
    s.pane('light', q)
    fl = s.pic(7, 7, seed=351)
    fl.light(snowflake(fl, 3.5, 3.5, 3.3, 0.36), FROST, 0.95)
    s.cross('flake', fl)


def aura():
    root = lambda at, anim, *b, **more: {'bone': 'root', 'pivot': [round(c, 4) for c in at], 'anim': anim, 'boxes': list(b), **more}  # noqa: E731
    parts = [root((0, GROUND, 0), 'spin', box((-15, 0, -15), (30, 0, 30), 'circle'), rate=0.35, glow=True),
             root((0, GROUND - 0.3, 0), 'spin', box((-9, 0, -9), (18, 0, 18), 'inner'), rate=-0.6, glow=True)]
    n = 10   # the northern lights: curtains standing round the player, two that drift against each other
    for j, (r, h, rate, top) in enumerate(((13.0, 15, 0.55, 8.5), (10.6, 10, -0.75, 13.5))):
        for i in range(n):
            a = i * math.tau / n
            wide = round(2 * r * math.tan(math.pi / n) + 0.02, 3)
            parts.append(root((0, top, 0), 'spin', box((-wide / 2, 0, r), (wide, h, 0), f'veil{j}{i % 5}'), rate=rate, rot=[0, math.degrees(a), 0], glow=True, phase=0.3 * j))
    for i in range(8):
        parts.append(root((0, (20, 14, 7, 0, -6, 10, 17, 3)[i], (9, 12, 10, 12, 9, 14, 11, 13)[i]), 'orbit', box((-3.5, -3.5, 0), (7, 7, 0), 'flake'), box((0, -3.5, -3.5), (0, 7, 7), 'flakeside'), scale=(0.4, 0.3, 0.5, 0.36, 0.3, 0.28, 0.42, 0.34)[i], phase=round(i * 2.1, 4), rate=(0.6, -0.5, 0.75, -0.6, 0.7, -0.8, 0.5, 0.65)[i], glow=True))
    return {'slot': 'aura', 'name': 'Krąg zorzy', 'nameEn': 'Aurora circle', 'density': 3, 'frames': 8, 'fps': 7, 'parts': parts}


def paint_aura(s, t):
    p = s.pic(30, 30, seed=361)
    d = np.hypot(p.x - 15, p.y - 15)
    fade = np.clip(1 - np.abs(d - 11.8) / 4.0, 0, 1)
    p.light((d < 15) & (fade > 0.02), FROST, 0.2, alpha=fade ** 1.5 * 0.42)
    for r, w, v in ((14.5, 0.26, 0.7), (13.8, 0.17, 0.4), (10.2, 0.17, 0.5)):
        p.light(K.ring_band(p, 15, r - w, r + w), FROST, v)
    p.light(snowflake(p, 15, 15, 13.4, 0.6, a0=0, twigs=3), FROST, 0.95 - d / 24)
    for i in range(12):
        a = (i + 0.5) * math.tau / 12
        x, y = 15 + 12.0 * math.cos(a), 15 + 12.0 * math.sin(a)
        if i % 2:
            p.light(snowflake(p, x, y, 1.5, 0.34, a0=a, twigs=1), FROST, 0.8)
        else:
            K.gem_pic(p, p.poly(K.turn(K.heart_pts(x, y, 2.5), math.degrees(a) + 90, x, y)), PINK, 0.6, lit=True)
    s.pane('circle', p)
    q = s.pic(18, 18, seed=362)
    d = np.hypot(q.x - 9, q.y - 9)
    q.light(d < 9, AURORA, 0.35, alpha=np.clip(1 - d / 9, 0, 1) ** 2 * 0.4)
    ring = q.poly(K.star_pts(9, 9, 8.8, 5.4, 6, 0))
    q.light(ring & ~q.shrink(ring, 1), AURORA, 0.62)
    ring = q.poly(K.star_pts(9, 9, 6.4, 4.2, 6, math.pi / 6))
    q.light(ring & ~q.shrink(ring, 1), FROST, 0.62)
    s.pane('inner', q)
    # the curtains, painted as one ribbon that closes: light above fades out below, folds run along it
    for j, (r, h) in enumerate(((13.0, 15), (10.6, 10))):
        wide = round(2 * r * math.tan(math.pi / 10) + 0.02, 3)
        v = s.pic(wide * 5, h, wrap=True, seed=363 + j)
        u = v.x / v.w
        crest = h * (0.20 + 0.13 * np.sin(math.tau * (u * 2 + t)) + 0.06 * np.sin(math.tau * (u * 5 - t)))
        below = (v.y - crest) / (h - crest)
        fold = 0.55 + 0.45 * np.sin(math.tau * (u * 9 + 0.35 * np.sin(math.tau * (u * 2 - t))))
        al = np.where(below < 0, np.clip(1 + (v.y - crest) / 1.1, 0, 1), np.clip(1 - below, 0, 1) ** 1.5) * (0.16 + 0.44 * fold)
        ribbon = K.blend(AURORA, VIOLET, 0.0)
        val = np.clip(0.46 - below * 0.4 + 0.24 * fold, 0, 1)
        cols = v.colours(ribbon, val, 0.3) * (1 - smooth(below * 1.3 - 0.25))[..., None] + v.colours(VIOLET if j == 0 else PINK, 0.48 + 0.2 * fold, 0.3) * smooth(below * 1.3 - 0.25)[..., None]
        m = al > 0.03
        v._over(m, cols, al)
        v.g[m, :3] = cols[m]
        v.g[m, 3] = al[m] * 255
        for i in range(5):
            s.pane(f'veil{j}{i}', v.crop(i * wide, (i + 1) * wide))
    fl = s.pic(7, 7, seed=365)
    fl.light(snowflake(fl, 3.5, 3.5, 3.3, 0.42), FROST, 0.95)
    s.cross('flake', fl)


# ───────────────────────────── the pet ─────────────────────────────
def pet():
    g = _g()
    pp = g.pet_part
    parts = [
        pp((0, -6, -3.5), [box((-3, -4, -1.5), (6, 6, 10), 'body'), box((-3.6, -4.6, -2.4), (7.2, 7, 4), 'ruff'), box((-2.5, -4.8, 2.0), (5, 1.2, 6), 'back')], 'body'),
        pp((0, -9.5, -4.8), [box((-3.5, -5, -4.8), (7, 6, 6), 'head'), box((-4.1, -2.2, -3.6), (8.2, 3, 3.4), 'cheeks'), box((-1.6, -1.6, -7.6), (3.2, 2.4, 3), 'snout'), box((-0.8, -1.9, -7.95), (1.6, 1.1, 0.8), 'nose')], 'head', 0),
        pp((0, -8.6, 4.8), [box((-1.8, -1.8, 0), (3.6, 3.6, 4), 'tail')], 'tail', 0, rot=[34, 0, 0]),
        g.leg((1.9, -5, -3.4), 'legFL', (2.2, 5, 2.4)), g.leg((-1.9, -5, -3.4), 'legFR', (2.2, 5, 2.4)), g.leg((1.9, -5, 3.4), 'legBL', (2.2, 5, 2.6), 'legb'), g.leg((-1.9, -5, 3.4), 'legBR', (2.2, 5, 2.6), 'legb'),
        pp(g.behind((0, -8.6, 4.8), 4, 34), [box((-2.5, -2.5, -0.6), (5, 5, 5), 'brush'), box((-1.7, -1.7, 4.2), (3.4, 3.4, 2), 'tip')], 'tail', 2, rot=[52, 0, 0]),
        pp((2.2, -14.2, -7.0), [box((-1.2, -3.2, -0.6), (2.4, 3.4, 1.2), 'ear'), box((-0.6, -4.2, -0.5), (1.2, 1, 1), 'eartip')], 'ear', 1, phase=0),
        pp((-2.2, -14.2, -7.0), [box((-1.2, -3.2, -0.6), (2.4, 3.4, 1.2), 'ear'), box((-0.6, -4.2, -0.5), (1.2, 1, 1), 'eartip')], 'ear', 1, phase=1),
        g.lids(1, (0, -9.5, -4.8), [(-2.9, -3.2), (0.9, -3.2)], -4.8, 2),
    ]
    # crystals of ice along its back, a scarf and a heart on its collar
    for z, ln, rz in ((-1.4, 3.4, 0), (0.8, 2.8, 14), (2.8, 2.2, -12)):
        boxes = [{**b, 'tex': 'ic' + b['tex'][-1]} for b in spike('pet', (0, 0, 0), ln, 1.4, 'ic')['boxes']]
        parts.append(pp((0, -10.4, z), boxes, '', 0, rot=[-26, 0, rz], clear=True))
    parts.append(pp((0, -7.4, -5.9), heart3d((0, 0.6, -0.4), 2.2, 0.9, 'h'), 'pulse', 0, glow=True))
    parts += lit(parts[1:2], 0.05)
    for part_ in parts:
        part_['pivot'] = [round(v * 1.18, 4) for v in part_['pivot']]
        part_['scale'] = round(part_['scale'] * 1.18, 4)
    return {'slot': 'pet', 'name': 'Śnieżny wilk', 'nameEn': 'Snow wolf', 'density': 2, 'move': 'walk', 'parts': parts}


COAT = ramp('#4e6492', '#6f88b6', '#97aed4', '#c0d2ea', '#e2ecf9', '#f8fbff', '#ffffff')


def paint_pet(s, t):
    def coat(v, seed, dark=0.0):
        """White below, blue-grey over the back."""
        def fn(w, h, f):
            q = s.pic(w, h, seed=seed + len(f))
            val = v + K.FACE_LIGHT[f] * 0.5 + (0.30 * np.clip(q.y / h - 0.1, 0, 1) if sides(f) else -0.16 if f == 'top' else 0.12) - dark
            K.fur(q, q.all, COAT, val, seed + len(f), size=2.4, long=2.2)
            return q
        return fn
    s.box('body', all=coat(0.42, 1))
    s.box('ruff', all=coat(0.66, 2))
    s.box('back', all=coat(0.26, 3))
    fur = coat(0.56, 4)

    def head(w, h, f):
        q = fur(w, h, f)
        if f == 'front':
            q.fill(q.poly([(1.0, 0), (6.0, 0), (4.4, 2.4), (3.5, 4.0), (2.6, 2.4)]), COAT, 0.30)
            for x, sgn in ((0.5, -1), (4.5, 1)):
                q.put(q.rect(x, 1.5, x + 2.0, 3.5), '#0c1c4a')
                q.light(q.rect(x + (0.5 if sgn < 0 else 0.0), 1.5, x + (2.0 if sgn < 0 else 1.5), 3.5), FROST, 0.36)
                q.light(q.rect(x + (0.5 if sgn < 0 else 0.0), 2.5, x + (2.0 if sgn < 0 else 1.5), 3.5), FROST, 0.62)
                q.light(q.rect(x + (0.5 if sgn < 0 else 1.0), 1.5, x + (1.0 if sgn < 0 else 1.5), 2.0), FROST, 1.0)
                q.put(q.rect(x + (1.0 if sgn < 0 else 0.5), 2.0, x + (1.5 if sgn < 0 else 1.0), 3.0), '#0c1c4a')
        return q
    s.box('head', all=head)
    s.box('cheeks', all=coat(0.70, 5))
    s.box('snout', all=coat(0.74, 6), bottom=coat(0.5, 6))
    s.box('nose', all=K.plate(ramp('#0a0e20', '#141c38', '#26345c', '#5a70a8'), 0.3, 0.4, k=2))
    s.box('tail', all=coat(0.40, 7))
    s.box('brush', all=coat(0.44, 8))
    s.box('tip', all=coat(0.78, 9))
    for k_ in ('leg', 'legb'):
        s.box(k_, all=coat(0.56, 10))
    s.box('ear', all=coat(0.36, 11), front=lambda w, h, f: (lambda q: (q.fill(q.rect(0.5, 0.9, 1.9, 3.4), PINK, 0.66), q)[1])(coat(0.40, 11)(w, h, f)))
    s.box('eartip', all=coat(0.24, 12))
    s.box('lid', all=coat(0.36, 13))
    crystal_tex(s, 'ic', ICE, 0.5, 14, 0.9)
    heart3d_tex(s, 'h', PINK, 0.55, lit_=True)


TRAILS = {
    's2hearts': {'name': 'Zmrożone serca', 'nameEn': 'Frozen hearts', 'particles': [
        {'type': 'heart', 'every': 4}, {'type': 'snowflake', 'every': 1, 'count': 2}, {'type': 'end_rod', 'every': 5},
        {'type': 'dust', 'every': 1, 'count': 4, 'size': 1.5, 'colors': [0xFF5FA4, 0xFFD8EA, 0x9AD8F8, 0xFFFFFF, 0xD62A80, 0x74CCFF]}]},
}
PAINT = {'wings_s2queen': paint_wings, 'shirt_s2coat': paint_shirt, 'pants_s2frost': paint_pants, 'shoes_s2skates': paint_shoes, 'hands_s2frost': paint_hands, 'neck_s2locket': paint_neck, 'face_s2mask': paint_face, 'back_s2shards': paint_back,
         'hat_s2hood': paint_hat, 'halo_s2icecrown': paint_halo, 'aura_s2aurora': paint_aura, 'pet_s2wolf': paint_pet}


def items():
    _bind()
    return {'wings_s2queen': wings(), 'halo_s2icecrown': halo(), 'hat_s2hood': hat(), 'pet_s2wolf': pet(), 'shirt_s2coat': shirt(), 'pants_s2frost': pants(), 'shoes_s2skates': shoes(), 'hands_s2frost': hands(),
            'neck_s2locket': neck(), 'face_s2mask': face(), 'back_s2shards': back(), 'aura_s2aurora': aura()}
