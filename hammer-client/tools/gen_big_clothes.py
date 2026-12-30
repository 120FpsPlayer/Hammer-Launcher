"""Clothes of the Sklep made anew (30 December, players: „stare są płaskie i tanie”): shirts, trousers, shoes and things on the
hands under their old ids, and new outfits beside them – a ninja's, a dragon's, a king's coat, a street jacket. Built like the
clothes of the seasons (season_kit.Pic, gen_season's box and part): a thin shell round the body with real folds, seams, zips and
worn edges painted on it, and pieces that stand out – collars, lapels, hoods, buckles, pockets, coat tails, knee plates, soles.

What stands out of a garment has `hide`, so nothing pokes through armour; every piece of an arm is there twice, for wide and for
slim arms. gen_season.py takes these in with the seasons' things (BIG: no season, the plain id).
    python3 tools/gen_season.py --sheet out.png hoodie jeans sneakers --yaw 0,180,30     look at them
"""
import math

import numpy as np
from scipy import ndimage as ndi

import season_kit as K
from season_kit import hexc, ramp

box = part = lit = spike = glint = W = None  # from gen_season and gen_wardrobe, see items()

#: where the light comes from: above, a little from the left (the upper edge of what is raised is bright, a shadow lies under it)
SUN = (0.50, 0.86)
FACE = {'top': 0.15, 'front': 0.03, 'back': 0.0, 'right': -0.05, 'left': -0.05, 'bottom': -0.24}

GOLD = ramp('#3a1a06', '#6e3a0a', '#a86a14', '#d79a2a', '#f4c24e', '#ffe08a', '#fff7d2')
STEEL = ramp('#10131c', '#222836', '#3a4356', '#5a667e', '#8290aa', '#aebbd0', '#dbe4f0', '#ffffff')
IRON = ramp('#08090d', '#12141b', '#1e212b', '#2d313e', '#414758', '#5d6579', '#8790a5', '#bcc5d6')
INK = ramp('#08080c', '#101117', '#191b23', '#252832', '#343845', '#4a4f60', '#6a7186')
CREAM = ramp('#7a6a58', '#a3917a', '#c8b79e', '#e3d6bf', '#f4ecdb', '#fdf9ef', '#ffffff')
WHITE = ramp('#77809a', '#9aa4bc', '#bcc5d8', '#d9dfeb', '#eef1f7', '#fafbfe', '#ffffff')
BROWN = ramp('#160a06', '#2a150c', '#432415', '#5f3720', '#7e4e2e', '#a16c42', '#c8925f')


# ───────────────────────────── the tailor's tools ─────────────────────────────
def grad(p, h):
    """The slope of a height map, in model pixels per model pixel."""
    q = np.pad(np.pad(h, ((2, 2), (0, 0)), mode='edge'), ((0, 0), (2, 2)), mode='wrap' if p.wrap else 'edge')
    gy, gx = np.gradient(q, 1 / p.k)
    return gy[2:-2, 2:-2], gx[2:-2, 2:-2]


def near(p, pts):
    """For every pixel: how far it is from a line and where along it (0…1) the nearest point lies."""
    pts = np.array(pts, float)
    pos = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))])
    q = np.linspace(0, pos[-1], max(6, int(pos[-1] * 5)))
    dx = p.x[..., None] - np.interp(q, pos, pts[:, 0])
    if p.wrap:
        dx = (dx + p.w / 2) % p.w - p.w / 2
    d = np.hypot(dx, p.y[..., None] - np.interp(q, pos, pts[:, 1]))
    i = d.argmin(-1)
    return np.take_along_axis(d, i[..., None], -1)[..., 0], i / (len(q) - 1)


def fold(p, pts, w=0.55, h=0.22):
    """A crease of cloth along a line: it begins where the cloth is pulled (the first point) and runs out."""
    d, s = near(p, pts)
    return h * np.exp(-(d / (w * (0.75 + 0.5 * s))) ** 2) * K.smooth(s / 0.10 + 0.25) * (1 - s) ** 0.55


def drape(p, m, mat, v=0.5, folds=(), form=0.0, amp=0.62, soft=0.10, seed=0, dither=0.05, gloss=0.0, weave=0.0, cell=3.0):
    """Cloth over a body: the light on its folds. folds: [(points, width, height)]; form: a field added to the light; gloss: how
    much it shines where a fold faces the light (leather, silk, nylon); weave: a twill in it."""
    h = p.noise(cell, seed + 1, 2, sy=1.5) * soft * cell / 2
    for f in folds:
        h = h + fold(p, *f)
    gy, gx = grad(p, ndi.gaussian_filter(h, 0.6, mode=('nearest', 'wrap' if p.wrap else 'nearest')))
    lit_ = gx * SUN[0] + gy * SUN[1]
    val = v + form + amp * lit_ + gloss * np.clip(lit_ - 0.16, 0, 1) * 1.6 + (p.noise(0.7, seed + 5, 1) - 0.5) * 0.05
    if weave:
        ix, iy = np.floor(p.x * p.k).astype(int), np.floor(p.y * p.k).astype(int)
        val = val + np.where((ix + iy) % 3 == 0, weave, -weave / 2)
    p.fill(m, mat, val, dither)
    return val


def up(p, m, mat, v=0.52, bevel=0.35, **kw):
    """A raised piece: its upper edge bright, its lower one dark, a shadow under it."""
    kw.setdefault('drop', 0.45)
    kw.setdefault('dither', 0.06)
    return p.relief(m, mat, v, bevel, light=SUN, **kw)


def shadow(p, m, dx=0.12, dy=0.45, dark=0.55, blur=0.9, over=None):
    """The soft shadow a piece throws on what lies under it."""
    q = ndi.shift(m.astype(float), (dy * p.k, dx * p.k), order=1, mode='grid-wrap' if p.wrap else 'constant')
    q = np.clip(ndi.gaussian_filter(q, blur), 0, 1) * ~m * (p.a > 0)
    if over is not None:
        q = q * over
    p.shade(q * dark, 0.35)


def seam(p, pts, w=0.25, dark=0.55, light=1.18):
    """Where two pieces of cloth meet: a dark line with a lit lip under it."""
    m = p.line(pts, w)
    p.shade(p.shift(m, 1, 0) & ~m | p.shift(m, 0, 1) & ~m, light)
    p.shade(m, dark)


def stitch(p, pts, col, gap=0.75, size=0.44):
    K.stitches(p, pts, col, gap, size)


def ribs(p, m, mat, v=0.5, step=3, form=0.0, deep=0.2):
    """Knitted ribbing: upright cords, each lit on one side."""
    i = np.floor(p.x * p.k).astype(int) % step
    p.fill(m, mat, v + form + np.array([-deep, deep * 0.35, deep * 0.6] + [0] * 5)[i], 0.12)


def button(p, x, y, r, mat, v=0.62, holes=True):
    up(p, p.ell(x, y, r), mat, v, r * 0.7, amp=0.5, line=0.5, drop=0.55)
    if holes and r > 0.42:
        p.shade(p.rect(x - 0.13, y - 0.13, x + 0.13, y + 0.13), 0.35)


def zipper(p, x, y0, y1, mat=STEEL, tape=None):
    """A closed zip: a dark tape, teeth that catch the light in turn."""
    if tape is not None:
        up(p, p.rect(x - 0.5, y0, x + 0.5, y1), tape, 0.4, 0.2, drop=0.3)
    iy = np.floor(p.y * p.k).astype(int)
    p.put(p.rect(x - 0.25, y0, x + 0.25, y1), mat[1] * 0.6)
    p.fill(p.rect(x - 0.25, y0, x + 0.25, y1) & (iy % 2 == 0), mat, 0.78, 0)
    p.fill(p.rect(x, y0, x + 0.25, y1) & (iy % 2 == 1), mat, 0.55, 0)


def lit_by(p, m, folds=(), form=0.0, amp=1.25, soft=0.10, seed=0, steps=9, cell=3.0):
    """The light of folds laid over what is painted already (a pattern: camouflage, tartan)."""
    h = p.noise(cell, seed + 1, 2, sy=1.5) * soft * cell / 2
    for f in folds:
        h = h + fold(p, *f)
    gy, gx = grad(p, ndi.gaussian_filter(h, 0.6, mode=('nearest', 'wrap' if p.wrap else 'nearest')))
    f = np.round((form * 1.7 + amp * (gx * SUN[0] + gy * SUN[1])) * steps) / steps
    p.shade(m * np.clip(-f, 0, 0.8), 0.30)
    p.shade(m * np.clip(f, 0, 0.6), 1.55)


def around(p, y0, y1):
    return p.rect(-1, y0, p.w + 1, y1)


def torso_form(p, deep=1.0):
    """How the light lies on a body (24 round): bright on the chest and the shoulder blades, dark under the arms and at the waist."""
    side = np.minimum(np.abs(((p.x - 2 + 12) % 24) - 12), np.abs(((p.x - 14 + 12) % 24) - 12))
    return deep * (0.09 - 0.014 * p.y - 0.15 * np.exp(-(side / 1.7) ** 2) * np.clip(1.15 - p.y / 13, 0.3, 1) + 0.05 * np.exp(-((p.y - 3) / 2.6) ** 2) * (side > 2))


def limb_form(p, deep=1.0):
    """… on an arm or a leg (16 round: outside, front, inside, back): the inside is dark, the outside bright, darker downwards."""
    inner = np.abs(p.x - 10)
    return deep * (0.07 - 0.010 * p.y - 0.17 * np.exp(-(inner / 1.9) ** 2) + 0.04 * np.exp(-((p.x - 2) / 1.6) ** 2))


def body_folds(k=1.0, seed=0, waist=10.4):
    """The creases of a jacket: from the armpits over the chest, between the shoulder blades, bunched over the hem."""
    r = np.random.RandomState(seed)
    j = lambda: r.uniform(-0.35, 0.35)  # noqa: E731
    y = waist
    out = []
    for c in (8, 20):
        out += [([(c - 4.2, 1.7 + j()), (c - 2.8, 2.6 + j()), (c - 1.2, 4.2 + j())], 0.5, 0.30 * k), ([(c + 4.2, 1.4 + j()), (c + 2.9, 2.6 + j()), (c + 1.8, 4.6 + j())], 0.5, 0.30 * k), ([(c + 4.2, 2.6 + j()), (c + 3.3, 4.4 + j()), (c + 3.0, 5.8)], 0.45, 0.20 * k),
                ([(c - 4.4, y - 2.2 + j()), (c - 2.6, y - 2.9 + j()), (c - 0.6, y - 2.6 + j())], 0.5, 0.26 * k), ([(c + 4.4, y - 1.4 + j()), (c + 2.4, y - 2.0 + j()), (c + 0.4, y - 1.4 + j())], 0.5, 0.28 * k),
                ([(c - 4.0, y - 0.9 + j()), (c - 2.0, y - 1.1), (c + 0.2, y - 0.5 + j())], 0.42, 0.22 * k)]
    out += [([(20 + j(), 1.0), (19.7 + j(), 3.6), (20.2, 6.0)], 0.6, 0.16 * k), ([(2 + j(), 2.6), (2.5 + j(), 6), (1.7, 9.6)], 0.6, 0.22 * k), ([(14 + j(), 2.4), (13.6 + j(), 5.6), (14.3, 9.4)], 0.6, 0.22 * k)]
    return out


def sleeve_folds(k=1.0, seed=0, end=9.4):
    """… of a sleeve: they fan out from the crook of the elbow, hang from the shoulder and bunch over the cuff."""
    r = np.random.RandomState(seed + 9)
    j = lambda: r.uniform(-0.25, 0.25)  # noqa: E731
    out = [([(8.6, 5.5 + j()), (6.8, 4.5 + j()), (5.2, 2.7 + j())], 0.48, 0.30 * k), ([(8.8, 6.0 + j()), (6.6, 5.6 + j()), (4.2, 4.4 + j()), (2.6, 3.4)], 0.5, 0.34 * k), ([(8.6, 6.6 + j()), (6.4, 6.9 + j()), (4.0, 6.4 + j()), (1.6, 5.4 + j())], 0.5, 0.32 * k),
           ([(8.4, 7.2 + j()), (6.6, 8.0 + j()), (4.6, 8.3 + j())], 0.42, 0.24 * k), ([(11.6, 5.2 + j()), (13.4, 6.4 + j()), (15.6, 6.8 + j()), (17.0, 6.2)], 0.5, 0.28 * k), ([(11.6, 6.8), (13.2, 7.9 + j()), (15.2, 8.3 + j())], 0.45, 0.24 * k),
           ([(8.0, 1.0 + j()), (6.4, 1.7 + j()), (4.8, 3.2 + j())], 0.5, 0.20 * k), ([(12.2, 1.2 + j()), (13.6, 2.4 + j()), (15.0, 4.4 + j())], 0.5, 0.24 * k), ([(2.6 + j(), 1.0), (1.6 + j(), 3.0), (1.4, 5.0)], 0.55, 0.18 * k),
           ([(0.0, end - 0.6 + j()), (1.6, end - 1.0 + j()), (3.4, end - 0.7)], 0.38, 0.22 * k), ([(4.6, end - 0.3), (6.2, end - 0.8 + j()), (8.0, end - 0.5)], 0.38, 0.20 * k)]
    return out


def leg_folds(k=1.0, seed=0, stack=True):
    """… of trouser legs: drawn from the crotch, bent at the knee, stacked on the shoe."""
    r = np.random.RandomState(seed + 19)
    j = lambda: r.uniform(-0.25, 0.25)  # noqa: E731
    out = [([(8.8, 0.3), (7.0, 1.4 + j()), (5.0, 1.7 + j())], 0.48, 0.28 * k), ([(9.0, 0.9), (7.4, 2.8 + j()), (5.8, 4.0 + j())], 0.48, 0.26 * k), ([(11.2, 0.6), (13.0, 2.0 + j()), (15.4, 2.6 + j())], 0.5, 0.28 * k), ([(11.4, 1.6), (12.8, 3.6 + j()), (14.0, 4.8)], 0.45, 0.2 * k),
           ([(8.4, 5.4 + j()), (6.4, 4.8 + j()), (4.2, 5.4 + j())], 0.42, 0.18 * k), ([(8.4, 7.0 + j()), (6.2, 7.7 + j()), (4.0, 7.2 + j())], 0.42, 0.24 * k),
           *([([(16.2, 5.0 + j()), (14.4, 5.9 + j()), (12.4, 5.7 + j())], 0.45, 0.28 * k), ([(11.8, 6.6 + j()), (13.4, 7.2 + j()), (15.4, 7.3 + j())], 0.45, 0.26 * k)] if seed % 2 else [([(11.6, 5.2 + j()), (13.2, 5.6 + j()), (15.6, 5.2 + j())], 0.45, 0.28 * k), ([(16.2, 7.2 + j()), (14.4, 7.2 + j()), (12.6, 6.6 + j())], 0.45, 0.26 * k)]),
           ([(1.6, 0.6), (2.4 + j(), 3.4), (1.6 + j(), 5.8)], 0.55, 0.20 * k), ([(2.6, 7.0), (1.8 + j(), 8.4), (2.2, 9.6)], 0.5, 0.16 * k)]
    if stack:
        out += [([(8.6, 9.0 + j()), (6.2, 9.8 + j()), (3.8, 9.3 + j())], 0.38, 0.28 * k), ([(3.0, 10.0 + j()), (5.6, 10.8 + j()), (8.4, 10.3 + j())], 0.38, 0.26 * k), ([(0.0, 10.6 + j()), (1.8, 10.0 + j()), (3.4, 10.4)], 0.38, 0.24 * k),
                ([(11.6, 9.2 + j()), (13.6, 10.0 + j()), (16.0, 9.5 + j())], 0.38, 0.28 * k), ([(16.0, 10.8), (14.0, 10.9 + j()), (12.0, 10.4)], 0.36, 0.22 * k)]
    return out


# ───────────────────────────── what small boxes are made of ─────────────────────────────
def slab(mat, v=0.5, bevel=0.35, tex=0.04, seed=1, line=0.0, amp=0.45, sheen=0.0, gloss=0.0, cell=1.4, dither=0.06, then=None):
    """A box of one material, lit from above: every face with a bright upper and a dark lower edge. sheen: brighter above than below;
    gloss: a streak of light over it (metal, lacquer). then(pic, face): what is painted on it after."""
    def face(w, h, name):
        p = K.Pic(w, h, 4, seed=seed)
        d = ndi.distance_transform_edt(np.pad(np.ones((p.H, p.W), bool), 1))[1:-1, 1:-1] / 4
        b = max(0.05, min(bevel, w / 2, h / 2))
        gy, gx = np.gradient(np.pad(np.sin(np.clip(d / b, 0, 1) * math.pi / 2) * b, 1), 0.25)
        val = v + FACE[name] + amp * (gx[1:-1, 1:-1] * SUN[0] + gy[1:-1, 1:-1] * SUN[1]) + tex * 2 * (p.noise(cell, seed + len(name), 2) - 0.5)
        if name not in ('top', 'bottom'):
            val = val + sheen * (0.5 - p.y / h)
        if gloss:
            u = (p.x + p.y * 0.6) / (w + h * 0.6)
            val = val + gloss * (np.exp(-((u - 0.30) / 0.10) ** 2) + 0.5 * np.exp(-((u - 0.50) / 0.05) ** 2) - 0.35 * np.exp(-((u - 0.78) / 0.14) ** 2))
        p.fill(p.all, mat, val, dither)
        if line:
            p._over(p.edge_all(), mat[0] * 0.6, line)
        if then:
            then(p, name)
        return p
    return face


def sides(f):
    return f not in ('top', 'bottom')


def flat(f):
    return f in ('front', 'back')


def cut_out(shape, mat, v=0.5, bevel=0.35, then=None, rim=None, **kw):
    """A thin box cut to a shape: shape(pic) → mask on its front (mirrored on its back); its narrow sides only where the shape
    reaches them."""
    def paint(s, tex):
        w, h, d = s.size(tex)
        f = s.pic(w, h, seed=5)
        m = shape(f)
        up(f, m, mat, v, bevel, drop=0, **kw)
        if then:
            then(f, m)
        edge = slab(mat if rim is None else rim, v - 0.06, 0.12)

        def narrow(ww, hh, name):
            q = edge(ww, hh, name)
            on = {'top': m[0], 'bottom': m[-1], 'right': m[:, 0], 'left': m[:, -1]}[name]
            if name in ('top', 'bottom'):
                q.a[:, ~on[np.minimum(np.arange(q.W), len(on) - 1)]] = 0
            else:
                q.a[~on[np.minimum(np.arange(q.H), len(on) - 1)]] = 0
            return q
        s.box(tex, front=f, back=f.flip(), top=narrow, bottom=narrow, right=narrow, left=narrow)
    return paint


def cut_face(shape, mat, v=0.55, bevel=0.35, line=0.3, then=None):
    """A thick little ornament: the shape on its front and back, its sides plain and narrower."""
    def face(w, h, f):
        q = K.Pic(w, h, 4, seed=3)
        if flat(f):
            m = shape(q)
            up(q, m, mat, v, bevel, line=line, drop=0)
            if then:
                then(q, m)
        return q
    return face


# ───────────────────────────── how pieces sit on the body ─────────────────────────────
#: bone, which arms, where the arm begins, how wide it is, the end of its texture's name, mirrored (the left arm wears the right one's picture)
ARMS = (('rightArm', 'wide', -3, 4, 'R', False), ('leftArm', 'wide', -1, 4, 'R', True), ('rightArm', 'slim', -2, 3, 'Rs', False), ('leftArm', 'slim', -1, 3, 'Rs', True))
LEGS = (('rightLeg', -1, 0.0), ('leftLeg', 1, 0.02))    # (the left one a hair bigger: where the two meet nothing flickers)


def shell(sleeves=True, grow=None):
    """The shirt itself: torso, armR and armRs (slim). The sleeves are a hair thinner than the body: where they meet the chest nothing
    flickers."""
    grow = W.SHIRT_GROW if grow is None else grow
    return [part('body', (0, 0, 0), box((-4, 0, -2), (8, 12, 4), 'torso', grow))] + ([part(b, (0, 0, 0), box((x, -2, -2), (w, 12, 4), 'arm' + e, round(grow - 0.04, 3), m), arms=arms) for b, arms, x, w, e, m in ARMS] if sleeves else [])


def trousers(grow=None, own=False):
    """The trousers themselves: hips, legR. own: the left leg has a picture of its own, legL – cloth with the same creases on both
    sides looks like a face."""
    grow = W.PANTS_GROW if grow is None else grow
    return [part('body', (0, 0, 0), box((-4, 9, -2), (8, 3, 4), 'hips', round(grow + 0.04, 3)))] + [part(b, (0, 0, 0), box((-2, 0, -2), (4, 12, 4), 'legL' if own and sgn > 0 else 'legR', round(grow + g, 3), sgn > 0)) for b, sgn, g in LEGS]


def both(s, draw):
    """Both legs of trousers(own=True): draw(seed) → the ring of a right leg (the left one's box is mirrored)."""
    s.box('legR', ring=draw(0))
    s.box('legL', ring=draw(5))


def each_arm(only):
    return [a for a in ARMS if only is None or (only == 'L') == a[5]]


def arm_ring(tex, y, h, grow, hide='chest', only=None, **more):
    """A sleeve's own piece round each arm (y from the shoulder joint: −2 the shoulder, 10 the end of the hand; it grows in height too),
    painted with Sheet.limbs."""
    if hide:
        more['hide'] = hide
    return [part(b, (0, 0, 0), box((x, y, -2), (w, h, 4), tex + e, grow, m), arms=arms, **more) for b, arms, x, w, e, m in each_arm(only)]


def arm_band(tex, y, h, out, hide='chest', only=None, same=False, **more):
    """A plain band round each arm, exactly h high, standing `out` off it; painted face by face. same: as wide on a slim arm."""
    if hide:
        more['hide'] = hide
    wide = lambda w: 4 if same else w  # noqa: E731
    return [part(b, (0, 0, 0), box((x + w / 2 - wide(w) / 2 - out, y, -2 - out), (wide(w) + 2 * out, h, 4 + 2 * out), tex, 0, m), arms=arms, **more) for b, arms, x, w, e, m in each_arm(only)]


def on_arm(make, only=None, **more):
    """Pieces that sit on an arm: make(x, w, sgn) → boxes; sgn −1 the right arm (outside = −x), 1 the left one."""
    more.setdefault('hide', 'chest')
    return [part(b, (0, 0, 0), *[{**bx, 'mirror': m} for bx in make(x, w, 1 if m else -1)], arms=arms, **more) for b, arms, x, w, e, m in each_arm(only)]


def cap(tex, y, plates, deg=7, only=None, shift=0.4, **more):
    """A shoulder of plates tilted outwards: plates [(out, deep, y, h), …] – how far each stands off the arm (more values: which
    plate's picture it wears, its `inflate`). As wide on a slim arm."""
    more.setdefault('hide', 'chest')
    return [part(b, (round(x + w / 2 + (shift if m else -shift), 3), y, 0), *[box((-2 - a, yy, -2 - z), (4 + 2 * a, hh, 4 + 2 * z), f'{tex}{own[0] if own else i}', own[1] if len(own) > 1 else 0, m) for i, (a, z, yy, hh, *own) in enumerate(plates)], arms=arms, rot=[0, 0, deg if m else -deg], **more)
            for b, arms, x, w, e, m in each_arm(only)]


def legs(make):
    """The same piece on each leg: make(bone, sign) → part."""
    return [make('rightLeg', -1), make('leftLeg', 1)]


def leg_ring(tex, y, h, grow, hide='legs', **more):
    """A band round each leg that grows in height too, painted with Sheet.limbs."""
    if hide:
        more['hide'] = hide
    return [part(b, (0, 0, 0), box((-2, y, -2), (4, h, 4), tex + 'R', round(grow + g, 3), sgn > 0), **more) for b, sgn, g in LEGS]


def leg_band(tex, y, h, out, hide='legs', deep=None, **more):
    """A plain band round each leg, exactly h high, standing `out` off it."""
    if hide:
        more['hide'] = hide
    z = out if deep is None else deep
    return [part(b, (0, 0, 0), box((-2 - out, y, -2 - z), (4 + 2 * out, h, 4 + 2 * z), tex, g, sgn > 0), **more) for b, sgn, g in LEGS]


def body(*boxes, hide='chest', at=(0, 0, 0), **more):
    return part('body', at, *boxes, hide=hide, **more)


def hammer(p, cx, cy, s, deg=-45, head=STEEL, wood=BROWN, line=0.6, v=0.58):
    """Our hammer, s high: a head with bevelled ends on a wrapped handle."""
    at = lambda pts: K.turn([(cx + x * s, cy + y * s) for x, y in pts], deg, cx, cy)  # noqa: E731
    up(p, p.poly(at([(-0.065, -0.22), (0.065, -0.22), (0.075, 0.5), (-0.075, 0.5)])), wood, v, 0.3, line=line)
    up(p, p.poly(at([(-0.36, -0.46), (-0.27, -0.5), (0.27, -0.5), (0.36, -0.46), (0.36, -0.2), (0.27, -0.16), (-0.27, -0.16), (-0.36, -0.2)])), head, v, 0.42, line=line)


# ───────────────────────────── Bluza Hammer: heavy orange fleece, black shoulders and ribbing, a hood that hangs ─────────────────────────────
ORANGE = ramp('#571806', '#882c08', '#ba450c', '#e06312', '#f8841f', '#ffa443', '#ffc878')


def hood(tex='hood', wide=7.6):
    """A hood thrown back: it lies round the neck and hangs down behind."""
    return [body(box((-wide / 2, -0.9, 2.2), (wide, 3.6, 2.4), tex + '0'), box((-wide / 2 + 0.7, 2.7, 2.2), (wide - 1.4, 1.5, 1.9), tex + '1'), box((-wide / 2 + 1.7, 4.2, 2.2), (wide - 3.4, 1.0, 1.2), tex + '2'),
                 box((-4.65, -1.2, -2.5), (1.7, 1.8, 4.9), tex + 'side'), box((2.95, -1.2, -2.5), (1.7, 1.8, 4.9), tex + 'side'), box((-3.0, -0.5, -3.25), (6.0, 1.3, 0.95), tex + 'front'))]


def hoodie():
    base = shell()
    more = hood() + arm_ring('cuff', 5.6, 1.9, 0.60, hide=None)
    more.append(body(box((-4, 10.5, -2), (8, 1.5, 4), 'hem', 0.5), hide='legs'))
    more.append(body(box((-2.9, 6.7, -3.0), (5.8, 3.6, 0.7), 'pocket')))
    for sgn in (-1, 1):
        more.append(part('body', (sgn * 2.4, 0.6, -3.1), box((-0.2, 0, -0.2), (0.4, 1.75 + 0.4 * sgn, 0.4), 'cord'), box((-0.3, 1.75 + 0.4 * sgn, -0.3), (0.6, 0.8, 0.6), 'aglet'), anim='dangle', rate=0.5, phase=1.0 + sgn, hide='chest'))
    return {'slot': 'shirt', 'name': 'Bluza Hammer', 'nameEn': 'Hammer hoodie', 'density': 4, 'parts': base + more}


def paint_hoodie(s, t):
    p = s.pic(24, 12, wrap=True, seed=501)
    folds, form = body_folds(1.3, 2), torso_form(p, 1.3)
    drape(p, p.all, ORANGE, 0.58, folds, form, seed=1)
    # black shoulders, cut to a point on the chest and on the back
    q = np.abs(((p.x - 8 + 6) % 12) - 6)
    yoke = p.y < 0.9 + np.clip(3.6 - q, 0, 4) * 0.25 + np.clip(q - 3.6, 0, 3) * 0.9
    side = p.rect(1.0, 0, 3.0, 13) | p.rect(13.0, 0, 15.0, 13)
    drape(p, yoke | side, INK, 0.46, folds, form * 0.7, seed=2)
    e = p.grow(yoke | side, 1) & ~(yoke | side)
    p.shade(p.shift(e, 0, 1) & ~yoke & ~side, 0.7)
    p.fill(e & (np.floor((p.x + p.y) * 4) % 3 != 0), GOLD, 0.86, 0)
    # the hammer on the chest and, big, under the hood on the back
    shadow(p, p.rect(16.4, -2, 23.6, 4.6), dy=0.9, dark=0.8, blur=1.6)
    hammer(p, 8.0, 4.3, 4.6)
    hammer(p, 20.2, 7.6, 5.8)
    top = s.pic(8, 4, seed=502)
    drape(top, top.all, INK, 0.52, seed=3)
    s.box('torso', ring=p, top=top)
    a = s.pic(16, 12, wrap=True, seed=503)
    f2, fo = sleeve_folds(1.45, 3), limb_form(a, 1.3)
    drape(a, a.y < 9.5, ORANGE, 0.58, f2, fo, seed=4)
    m = a.y < 2.1
    drape(a, m, INK, 0.48, f2, fo * 0.7, seed=5)
    e = a.grow(m, 1) & ~m
    a.shade(a.shift(e, 0, 1) & ~m, 0.7)
    a.fill(e & (np.floor(a.x * 4) % 3 != 0), GOLD, 0.86, 0)
    # a patch on the sleeve: a hammer on black
    up(a, a.ell(2, 4.6, 1.3), INK, 0.5, 0.3, line=0.3)
    up(a, a.ell(2, 4.6, 1.3) & ~a.ell(2, 4.6, 1.05), GOLD, 0.64, 0.15, drop=0)
    hammer(a, 2.0, 4.65, 1.75, 0, line=0.3, v=0.7, wood=GOLD)
    s.limbs('arm', a, slab(INK, 0.5))
    c = s.pic(16, 1.9, wrap=True, seed=504)
    ribs(c, c.all, INK, 0.52, form=0.1 - 0.1 * c.y)
    s.limbs('cuff', c)
    h = s.pic(24, 1.5, wrap=True, seed=505)
    ribs(h, h.all, INK, 0.52, form=0.1 - 0.12 * h.y)
    s.box('hem', ring=h)

    def soft(w, h, f):
        q = s.pic(w, h, seed=506)
        drape(q, q.all, INK, 0.52 + FACE[f], [([(0, h * 0.5), (w * 0.5, h * 0.72), (w, h * 0.46)], 0.5, 0.26), ([(w * 0.2, h * 0.9), (w * 0.6, h * 0.98), (w, h * 0.8)], 0.4, 0.2)] if h > 2 and sides(f) else (), 0.10 * (0.5 - q.y / h), seed=7)
        q._over(q.edge_all() & (q.y > h - 0.3), INK[0], 0.4)
        return q
    for i in range(3):
        s.box(f'hood{i}', all=soft)
    # the hood's mouth: the orange lining shows, the hem is stitched
    s.box('hood0', back=soft, top=slab(ORANGE, 0.5), all=soft)
    s.box('hoodside', all=slab(INK, 0.56, 0.6, then=lambda q, f: q.fill(q.rect(0.6, -1, q.w - 0.3, 9), ORANGE, 0.56, 0) if f == 'top' else None))
    s.box('hoodfront', all=slab(INK, 0.56, 0.5, then=lambda q, f: (seam(q, [(q.w / 2, 0), (q.w / 2, 2)]), stitch(q, [(0.3, 0.95), (q.w - 0.2, 0.95)], '#f2c25a')) if f == 'front' else None))

    def pocket(q, m):
        q.fill(m & ~q.poly([(1.35, -1), (4.45, -1), (5.35, 3.3), (0.45, 3.3)]) & (q.y < 2.5), INK, 0.45, 0.2)
        stitch(q, [(1.5, 0.3), (4.3, 0.3)], '#ffd9a0')
        stitch(q, [(0.4, 3.3), (5.5, 3.3)], '#ffd9a0')
    cut_out(lambda q: q.poly([(1.1, 0), (4.7, 0), (5.8, 2.4), (5.8, 3.7), (0, 3.7), (0, 2.4)]), ORANGE, 0.58, 0.5, pocket, amp=0.5)(s, 'pocket')
    s.box('cord', all=slab(WHITE, 0.6, 0.15))
    s.box('aglet', all=slab(GOLD, 0.62, 0.2))


# ───────────────────────────── Skórzana kurtka: an old pilot's – worn brown leather and thick sheepskin ─────────────────────────────
WOOL = ramp('#8a7050', '#b2976f', '#d4bd94', '#ecdcba', '#f8f0da', '#fffcf2')
HIDE = ramp('#150806', '#28110b', '#3e1c11', '#582b19', '#774024', '#9c5c36', '#c98a58', '#efc18c')


def fleece(p, m, mat, v=0.6, seed=0, size=1.0):
    """Sheepskin: round curls side by side, each lit from above and dark where it dives under the next one."""
    n = max(4, int(p.w * p.h / size ** 2 * 1.3))
    ids, e, own = p.cells(n, seed)
    cy = ndi.mean(p.y, ids, np.arange(n))[ids]
    cx = ndi.mean(p.x, ids, np.arange(n))[ids]
    dx = (p.x - cx + p.w / 2) % p.w - p.w / 2 if p.wrap else p.x - cx
    val = v + (own - 0.5) * 0.10 - np.clip((p.y - cy) * 0.52 + dx * 0.20, -0.30, 0.34) / size
    p.fill(m, mat, np.where((e < 0.13) & (p.y > cy - 0.1), v - 0.34, val), 0)


def curls(mat, v=0.6, seed=1, size=0.95):
    def face(w, h, name):
        q = K.Pic(w, h, 4, seed=seed)
        fleece(q, q.all, mat, v + FACE[name] * 0.9, seed + len(name), size)
        return q
    return face


def leather():
    base = shell()
    more = [body(box((-4.8, -1.5, -2.9), (2.0, 2.0, 5.9), 'woolside'), box((2.8, -1.5, -2.9), (2.0, 2.0, 5.9), 'woolside'), box((-3.6, -1.5, 2.1), (7.2, 3.2, 1.5), 'woolback')),
            # the collar's two wings lie open on the chest
            part('body', (-2.75, 0.2, -2.75), box((-1.5, 0, -0.45), (3.0, 4.6, 0.8), 'wing'), rot=[0, 0, -14], hide='chest'),
            part('body', (2.75, 0.2, -2.75), box((-1.5, 0, -0.45), (3.0, 4.6, 0.8), 'wing', mirror=True), rot=[0, 0, 14], hide='chest'),
            body(box((-4, 10.4, -2), (8, 1.7, 4), 'hem', 0.62), hide='legs'),
            body(box((-3.7, 6.7, -2.75), (2.5, 2.2, 0.4), 'flap'), box((1.2, 6.7, -2.75), (2.5, 2.2, 0.4), 'flap', mirror=True)),
            body(box((-4.7, 9.0, -1.0), (0.4, 0.9, 2.0), 'tab'), box((4.3, 9.0, -1.0), (0.4, 0.9, 2.0), 'tab')),
            part('body', (0.35, 6.2, -2.75), box((-0.25, 0, -0.15), (0.5, 1.3, 0.3), 'pull'), anim='dangle', rate=0.4, hide='chest')]
    more += arm_ring('fur', 6.0, 1.7, 0.80) + arm_ring('strap', 4.6, 0.7, 0.60)
    more += on_arm(lambda x, w, sgn: [box((x + 0.3, -2.62, -0.8), (w - 0.6, 0.3, 1.6), 'epaulette')])
    return {'slot': 'shirt', 'name': 'Skórzana kurtka', 'nameEn': 'Leather jacket', 'density': 4, 'parts': base + more}


def worn(p, m, seed, light=0.16, n=1.4):
    """Leather rubbed pale: scuffs where a grain and a soft field meet."""
    q = m & (p.noise(n, seed, 3) > 0.70) & (p.grain(seed) > 0.35)
    p.shade(q, 1 + light)


def paint_leather(s, t):
    p = s.pic(24, 12, wrap=True, seed=511)
    drape(p, p.all, HIDE, 0.44, body_folds(1.35, 5), torso_form(p, 1.2), seed=1, gloss=0.5, soft=0.16)
    # panels: a yoke over the shoulders, a seam down each side of the back
    for c in (8, 20):
        up(p, p.poly([(c - 4, -1), (c + 4, -1), (c + 4, 1.9), (c, 2.7), (c - 4, 1.9)]) & ~p.rect(6.0, -1, 10.0, 9), HIDE, 0.50, 0.4, tex=(p.noise(1.6, 4) - 0.5) * 0.2, drop=0.6)
        stitch(p, [(c - 4, 1.55), (c, 2.3), (c + 4, 1.55)], '#d99a5e')
    for x in (17.4, 22.6):
        seam(p, [(x, 2.3), (x, 10.2)])
        stitch(p, [(x + 0.4, 2.6), (x + 0.4, 10.2)], '#b57342', 0.9)
    # a cream shirt under it, a slanted zip
    v = p.poly([(5.9, -1), (10.1, -1), (8.9, 4.6), (8.4, 6.0), (7.9, 4.6)])
    p.fill(v, CREAM, 0.62 - 0.05 * p.y + 0.10 * (p.x > 8), 0.2)
    p.shade(v & (np.abs(p.x - 8) < 0.13), 0.7)
    up(p, p.poly([(7.7, 4.8), (9.0, 4.8), (9.0, 12.5), (7.7, 12.5)]), HIDE, 0.36, 0.3, drop=0.6)
    zipper(p, 8.35, 5.0, 12.4)
    worn(p, p.rect(0, 0, 24, 12) & ~v, 7)
    top = s.pic(8, 4, seed=512)
    drape(top, top.all, HIDE, 0.56, seed=3, gloss=0.4)
    s.box('torso', ring=p, top=top)
    a = s.pic(16, 12, wrap=True, seed=513)
    drape(a, a.y < 9.4, HIDE, 0.44, sleeve_folds(1.5, 6), limb_form(a, 1.2), seed=4, gloss=0.55, soft=0.15)
    up(a, a.ell(14.0, 6.0, 1.5, 1.9), HIDE, 0.52, 0.5, line=0.3, tex=(a.noise(1.4, 4) - 0.5) * 0.24)
    stitch(a, [(14 + math.cos(i * math.tau / 12) * 1.15, 6 + math.sin(i * math.tau / 12) * 1.5) for i in range(13)], '#d99a5e', 0.8)
    seam(a, [(2.0, 1.2), (2.0, 9)], dark=0.66)
    worn(a, a.y < 9.3, 8)
    s.limbs('arm', a, slab(HIDE, 0.55, gloss=0.2))
    for k_ in ('woolside', 'woolback', 'hem'):
        s.box(k_, all=curls(WOOL, 0.62, 514))
    wool = s.pic(16, 1.7, wrap=True, seed=515)
    fleece(wool, wool.all, WOOL, 0.62, 5)
    s.limbs('fur', wool, curls(WOOL, 0.62, 5), curls(WOOL, 0.62, 5))

    def wing(q, m):
        fleece(q, m, WOOL, 0.64, 6)
        e = m & ~q.shrink(m, 1)
        q._over(e & (q.y > 1.4), HIDE[2], 0.9)
    cut_out(lambda q: q.poly([(0.2, 0), (3.0, 0), (3.0, 2.9), (1.7, 4.7), (0.0, 2.6)]), WOOL, 0.6, 0.3, wing, rim=HIDE)(s, 'wing')
    st = s.pic(16, 0.7, wrap=True, seed=516)
    up(st, st.all, HIDE, 0.42, 0.3, drop=0)
    up(st, st.rect(4.6, -1, 6.0, 2), STEEL, 0.66, 0.2, line=0.4)
    p_ = st.rect(5.0, 0.2, 5.6, 0.5)
    st.fill(p_, HIDE, 0.2)
    s.limbs('strap', st)

    def flap(q, f):
        if f == 'front':
            q.fill(q.rect(0.2, 0.5, q.w - 0.2, 0.75), IRON, 0.1)
            up(q, q.poly([(0, -1), (2.5, -1), (2.5, 0.9), (1.25, 1.45), (0, 0.9)]), HIDE, 0.56, 0.35, drop=0.7)
            stitch(q, [(0.2, 0.6), (1.25, 1.1), (2.4, 0.6)], '#d99a5e')
            button(q, 1.25, 0.72, 0.3, GOLD)
    s.box('flap', all=slab(HIDE, 0.46, 0.3, 0.08, seed=5, then=flap))
    s.box('tab', all=slab(HIDE, 0.5, 0.25, then=lambda q, f: button(q, 0.6, q.h / 2, 0.28, GOLD) if f in ('left', 'right') else None))
    s.box('pull', all=slab(STEEL, 0.62, 0.2))
    s.box('epaulette', all=slab(HIDE, 0.54, 0.25, then=lambda q, f: (stitch(q, [(0.3, 0.3), (q.w - 0.2, 0.3)], '#d99a5e'), stitch(q, [(0.3, 1.25), (q.w - 0.2, 1.25)], '#d99a5e'), button(q, 0.9, 0.8, 0.32, GOLD)) if f == 'top' else None))


# ───────────────────────────── Garnitur: midnight wool with a chalk stripe, silk lapels, a wine-red tie ─────────────────────────────
MIDNIGHT = ramp('#090b14', '#121728', '#1c2440', '#283357', '#374672', '#4f6192', '#7a8cba')
SILK = ramp('#0a0c16', '#161a2c', '#262c48', '#3d4668', '#5f6a90', '#93a0c4', '#ccd6ee')
WINE = ramp('#24040c', '#480a1a', '#760f2a', '#a81a3a', '#d43a52', '#f27a82', '#ffc4c0')


def collar(tex='col', h=1.9, out=0.0, back=1.0):
    """A collar that stands round the neck, open in front: two sides and a back."""
    return [body(box((-4.5 - out, 0.5 - h, -2.5), (1.5, h, 5.0), tex + 'side'), box((3.0 + out, 0.5 - h, -2.5), (1.5, h, 5.0), tex + 'side'), box((-3.75, 0.5 - h, 2.25), (7.5, h + 0.25, back), tex + 'back'))]


def tie_shape(q):
    c = q.w / 2
    return q.poly([(c - 0.5, 0), (c + 0.5, 0), (c + 0.9, q.h - 1.25), (c, q.h), (c - 0.9, q.h - 1.25)])


def suit():
    base = shell()
    more = [part('body', (0, 0.9, -2.75), box((-0.75, -0.75, -0.45), (1.5, 1.0, 0.75), 'knot'), box((-1.0, 0.25, -0.25), (2.0, 5.75, 0.5), 'tie'), rot=[-2, 0, 0], hide='chest'),
            part('body', (-3.0, -0.1, -2.7), box((-1.5, 0, -0.4), (3.0, 7.0, 0.75), 'lapel'), rot=[0, 0, -15], hide='chest'), part('body', (3.0, -0.1, -2.7), box((-1.5, 0, -0.4), (3.0, 7.0, 0.75), 'lapel', mirror=True), rot=[0, 0, 15], hide='chest'),
            body(box((-3.9, -0.9, -2.5), (0.9, 1.5, 4.9), 'shirtcol'), box((3.0, -0.9, -2.5), (0.9, 1.5, 4.9), 'shirtcol')),
            body(box((0.1, 6.9, -2.75), (0.75, 0.75, 0.4), 'button'), box((0.1, 8.7, -2.75), (0.75, 0.75, 0.4), 'button')),
            body(box((2.1, 4.9, -2.72), (1.5, 0.75, 0.4), 'square')),
            body(box((-3.9, 8.4, -2.7), (2.5, 1.0, 0.4), 'flap'), box((1.4, 8.4, -2.7), (2.5, 1.0, 0.4), 'flap', mirror=True))]
    more += arm_ring('pad', -1.9, 1.5, 0.56) + arm_ring('cuff', 5.7, 1.5, 0.58) + leg_ring('tail', -0.6, 3.0, 0.58)
    return {'slot': 'shirt', 'name': 'Garnitur', 'nameEn': 'Suit', 'density': 4, 'parts': base + more}


def chalk(p, m, step=6, light=0.12):
    """A fine stripe in dark wool."""
    ix, iy = np.floor(p.x * p.k).astype(int), np.floor(p.y * p.k).astype(int)
    p.shade(m & (ix % step == 2) & (iy >= 0), 1 + light)


def paint_suit(s, t):
    p = s.pic(24, 12, wrap=True, seed=521)
    drape(p, p.all, MIDNIGHT, 0.48, body_folds(0.55, 12, 9.8), torso_form(p, 1.2), seed=1, soft=0.05)
    chalk(p, p.all)
    # waisted seams, a slit in the back
    for x in (17.2, 22.8, 5.2, 10.8):
        seam(p, [(x, 4.6 if x < 12 else 1.6), (x + (0.35 if x % 12 < 8 else -0.35), 8.2), (x, 12)], dark=0.6)
    seam(p, [(20, 0), (20, 12)], dark=0.6)
    # the white shirt in its opening, pleats and buttons
    v = p.poly([(4.7, -1), (11.3, -1), (8.8, 6.9), (7.9, 6.9)])
    p.shade(p.grow(v, 1) & ~v, 0.5)
    drape(p, v, WHITE, 0.64, [([(6.0, 0.6), (6.8, 3.0), (7.6, 5.0)], 0.35, 0.18), ([(10.0, 0.6), (9.2, 3.0), (8.6, 5.0)], 0.35, 0.18)], -0.05 * p.y / 3, seed=2)
    seam(p, [(8.4, 6.6), (8.55, 12)], dark=0.5, light=1.3)
    top = s.pic(8, 4, seed=522)
    drape(top, top.all, MIDNIGHT, 0.56, seed=3)
    s.box('torso', ring=p, top=top)
    a = s.pic(16, 12, wrap=True, seed=523)
    drape(a, a.y < 9.3, MIDNIGHT, 0.50, sleeve_folds(0.75, 13), limb_form(a, 1.3), seed=4, soft=0.05)
    chalk(a, a.y < 9.3)
    a.fill(a.rect(-1, 9.3, 17, 10.2), WHITE, 0.72 + 0.4 * limb_form(a), 0)
    a.shade(a.rect(-1, 9.3, 17, 9.55), 0.6)
    up(a, a.rect(0.9, 9.55, 1.6, 10.1), GOLD, 0.7, 0.2)
    s.limbs('arm', a, slab(MIDNIGHT, 0.5))
    pad = s.pic(16, 1.5, wrap=True, seed=524)
    pad.fill(pad.all, MIDNIGHT, 0.62 - 0.16 * pad.y + limb_form(pad) * 0.7, 0.05)
    chalk(pad, pad.all)
    s.limbs('pad', pad, slab(MIDNIGHT, 0.52), slab(MIDNIGHT, 0.3))
    c = s.pic(16, 1.5, wrap=True, seed=525)
    c.fill(c.all, MIDNIGHT, 0.58 - 0.10 * c.y + limb_form(c) * 0.8, 0.05)
    chalk(c, c.all)
    for x in (13.25, 14.0, 14.75):
        up(c, c.rect(x - 0.25, 0.5, x + 0.25, 1.0), GOLD, 0.66, 0.2)
    s.limbs('cuff', c, slab(MIDNIGHT, 0.5), slab(MIDNIGHT, 0.2))

    def lapel(q, m):
        # the notch between collar and lapel, a gold pin
        q.shade(q.line([(0.0, 2.3), (1.6, 1.8)], 0.3) & m, 0.35)
        up(q, q.ell(1.35, 3.5, 0.27), GOLD, 0.76, 0.2)
    cut_out(lambda q: q.poly([(0.9, 0), (2.4, 0), (2.9, 6.3), (2.6, 7.0), (0.0, 2.7), (0.9, 2.1), (0.2, 1.5)]), SILK, 0.54, 0.25, lapel, amp=0.12)(s, 'lapel')

    def tie(q, m):
        d = (q.x * 1.0 + q.y * 0.9) % 1.8
        q.fill(m & (d < 0.32), GOLD, 0.66 - 0.03 * q.y, 0)
        q.fill(m & (d > 0.32) & (d < 0.56), WINE, 0.18, 0)
        q.shade(m & (q.x > q.w / 2 + 0.3), 0.75)
    cut_out(tie_shape, WINE, 0.62, 0.5, tie, amp=0.4)(s, 'tie')
    s.box('knot', all=slab(WINE, 0.62, 0.45, amp=0.55))
    s.box('shirtcol', all=slab(WHITE, 0.72, 0.2, amp=0.2))
    s.box('button', all=slab(GOLD, 0.62, 0.3, line=0.4))

    peaks = lambda q: q.poly([(0, 0.75), (0.1, 0.25), (0.4, 0.0), (0.7, 0.4), (1.05, 0.0), (1.4, 0.3), (1.5, 0.75)])  # noqa: E731
    cut_out(peaks, WHITE, 0.78, 0.15)(s, 'square')
    s.box('flap', all=slab(MIDNIGHT, 0.56, 0.3, amp=0.5, then=lambda q, f: chalk(q, q.all) if f == 'front' else None))
    k_ = s.pic(16, 3, wrap=True, seed=526)
    drape(k_, k_.all, MIDNIGHT, 0.46, [([(5.0, 0.2), (5.4, 1.6), (5.2, 3.0)], 0.4, 0.2), ([(13.6, 0.2), (13.3, 1.6), (13.6, 3.0)], 0.4, 0.2)], limb_form(k_) * 0.8, seed=5)
    chalk(k_, k_.all)
    hem = k_.rect(-1, 2.6, 17, 3.1)
    k_.shade(hem, 0.7)
    # rounded away in front, slit behind
    k_.cut(k_.poly([(8.0, -0.1), (8.0, 4), (5.8, 4), (7.0, 2.4)]))
    k_.cut(k_.rect(8, -1, 12, 4) & (k_.y > 0.6))
    k_.cut(k_.rect(11.75, 0.8, 12.35, 4))
    s.limbs('tail', k_)


# ───────────────────────────── Bluza dresowa: a windbreaker – blocks of blue nylon, white cords, a high collar ─────────────────────────────
ROYAL = ramp('#06123c', '#0c2468', '#143c9c', '#1f5cd2', '#3f86f2', '#7db2ff', '#c6e0ff')
NAVY = ramp('#060a1c', '#0c1330', '#141f4a', '#1f2e66', '#304486', '#4c64ac', '#8098d6')
AQUA = ramp('#064450', '#0a7486', '#14a8bc', '#3cd6e2', '#8cf2f4', '#dcfdfc')


def tracksuit():
    base = shell()
    more = collar('col', 2.1, 0.15) + [part('body', (-2.3, 0.4, -2.8), box((-1.5, -1.0, -0.4), (3.0, 2.5, 0.75), 'colfront'), rot=[0, 0, -10], hide='chest'), part('body', (2.3, 0.4, -2.8), box((-1.5, -1.0, -0.4), (3.0, 2.5, 0.75), 'colfront', mirror=True), rot=[0, 0, 10], hide='chest'),
                                       body(box((-4, 10.6, -2), (8, 1.4, 4), 'hem', 0.56), hide='legs'),
                                       part('body', (0, 2.2, -2.7), box((-0.3, 0, -0.2), (0.6, 1.5, 0.4), 'pull'), anim='dangle', rate=0.5, hide='chest')]
    more += arm_ring('cuff', 5.9, 1.6, 0.58, hide=None) + arm_ring('pipe', 2.0, 0.5, 0.52)
    return {'slot': 'shirt', 'name': 'Bluza dresowa', 'nameEn': 'Track jacket', 'density': 4, 'parts': base + more}


def bolt(p, cx, cy, s, mat, v=0.6, **kw):
    pts = [(0.10, -0.5), (-0.32, 0.08), (-0.04, 0.08), (-0.14, 0.5), (0.32, -0.12), (0.05, -0.12), (0.26, -0.5)]
    up(p, p.poly([(cx + x * s, cy + y * s) for x, y in pts]), mat, v, 0.3, **kw)


def paint_tracksuit(s, t):
    p = s.pic(24, 12, wrap=True, seed=531)
    folds, form = body_folds(1.35, 21), torso_form(p, 1.1)
    drape(p, p.all, NAVY, 0.5, folds, form, seed=1, gloss=0.35)
    # royal blue above, a point down on the back and the chest; a white and an aqua band under it
    def edge(d):
        q = np.abs(((p.x - 8 + 6) % 12) - 6)      # how far from the middle of the front / the back
        return p.y < 4.3 + d + np.clip(4.0 - q, 0, 4) * 0.62
    drape(p, edge(1.7), AQUA, 0.52, folds, form, seed=1, gloss=0.2)
    drape(p, edge(1.05), WHITE, 0.62, folds, form, seed=1, gloss=0.1)
    drape(p, edge(0.0), ROYAL, 0.5, folds, form, seed=1, gloss=0.4)
    for d in (0.0, 1.05, 1.7):
        m = edge(d)
        p.shade(p.shift(m, 0, 1) & ~m, 0.62)
    zipper(p, 8, 0, 12, STEEL, WHITE)
    for x0, x1 in ((5.0, 6.3), (11.0, 9.7)):       # the pockets
        w_ = 0.42 if x1 > x0 else -0.42
        up(p, p.poly([(x0 - w_, 10.1), (x0 + w_, 10.1), (x1 + w_, 7.9), (x1 - w_, 7.9)]), WHITE, 0.62, 0.25)
        p.put(p.poly([(x0 - 0.02, 10.1), (x0 + w_, 10.1), (x1 + w_, 7.9), (x1 - 0.02, 7.9)]), NAVY[1])
    # a round badge on the back
    up(p, p.ell(20, 3.4, 2.45), WHITE, 0.66, 0.3)
    up(p, p.ell(20, 3.4, 2.05), NAVY, 0.4, 0.3, drop=0)
    bolt(p, 20, 3.4, 3.4, AQUA, 0.62)
    top = s.pic(8, 4, seed=532)
    drape(top, top.all, ROYAL, 0.58, seed=3, gloss=0.3)
    s.box('torso', ring=p, top=top)
    a = s.pic(16, 12, wrap=True, seed=533)
    f2, fo = sleeve_folds(1.45, 22), limb_form(a, 1.1)
    drape(a, a.y < 9.4, NAVY, 0.5, f2, fo, seed=4, gloss=0.35)
    drape(a, a.y < 5.1, AQUA, 0.52, f2, fo, seed=4, gloss=0.2)
    drape(a, a.y < 4.5, ROYAL, 0.5, f2, fo, seed=4, gloss=0.4)
    a.shade(a.rect(-1, 4.5, 17, 4.7) | a.rect(-1, 5.1, 17, 5.3), 0.65)
    # two cords down the outside
    for x in (1.15, 2.55):
        up(a, a.rect(x - 0.02, -1, x + 0.52, 9.4), WHITE, 0.64 + 0.5 * (fo - 0.05), 0.2, drop=0.4)
    s.limbs('arm', a, slab(ROYAL, 0.56, then=lambda q, f: [q.fill(q.rect(-1, y, 9, y + 0.5), WHITE, 0.8) for y in (1.0, 2.4)]))
    c = s.pic(16, 1.6, wrap=True, seed=534)
    ribs(c, c.all, NAVY, 0.52, form=0.1 - 0.1 * c.y)
    ribs(c, c.rect(-1, 0.75, 17, 1.0), WHITE, 0.7)
    s.limbs('cuff', c, slab(NAVY, 0.4), slab(NAVY, 0.2))
    pi = s.pic(16, 0.5, wrap=True, seed=535)
    up(pi, pi.all, WHITE, 0.62, 0.2, drop=0)
    s.limbs('pipe', pi)
    h = s.pic(24, 1.4, wrap=True, seed=536)
    ribs(h, h.all, NAVY, 0.52, form=0.1 - 0.12 * h.y)
    ribs(h, h.rect(-1, 0.6, 25, 0.9), WHITE, 0.7)
    s.box('hem', ring=h, bottom=slab(NAVY, 0.3))

    def rim(q, f):
        if sides(f):
            up(q, q.rect(-1, -1, 9, 0.5), WHITE, 0.68, 0.2, drop=0.4)
        elif f == 'top':
            q.fill(q.all, NAVY, 0.4)
    s.box('colside', all=slab(ROYAL, 0.56, 0.4, gloss=0.12, then=rim))
    s.box('colback', all=slab(ROYAL, 0.54, 0.4, gloss=0.12, then=rim))

    def leaf(q, m):
        up(q, (q.x > q.w - 0.6) & m, WHITE, 0.66, 0.2)
        up(q, (q.y < 0.5) & m, WHITE, 0.7, 0.2)
    cut_out(lambda q: q.poly([(0, 0), (3, 0), (3, 2.5), (1.6, 2.5), (0, 1.4)]), ROYAL, 0.56, 0.35, leaf)(s, 'colfront')
    s.box('pull', all=slab(STEEL, 0.62, 0.2, line=0.3))


# ───────────────────────────── Kurtka baseballowa: navy wool, cream leather sleeves, thick chenille badges ─────────────────────────────
def tuft(p, m, mat, v=0.6, seed=0, rim=None):
    """A chenille badge: a felt edge, and wool in little loops on it."""
    if rim is not None:
        up(p, p.grow(m, 2), rim, 0.55, 0.3, drop=0.6)
    r = p.noise(0.45, seed, 1) - 0.5
    up(p, m, mat, v, 0.45, tex=r * 0.34, drop=0.3)


def varsity():
    base = shell()
    more = [body(box((-4.4, -1.0, -2.5), (1.4, 1.5, 5.0), 'colside'), box((3.0, -1.0, -2.5), (1.4, 1.5, 5.0), 'colside'), box((-3.75, -0.9, 2.2), (7.5, 1.6, 0.8), 'colback'), box((-3.5, -0.25, -3.0), (2.9, 1.0, 0.75), 'colfront'), box((0.6, -0.25, -3.0), (2.9, 1.0, 0.75), 'colfront')),
            body(box((-4, 10.4, -2), (8, 1.6, 4), 'hem', 0.58), hide='legs'), body(*[box((-0.38, y, -2.8), (0.75, 0.75, 0.45), 'snap') for y in (1.6, 3.7, 5.8, 7.9)]),
            body(box((1.15, 2.4, -2.72), (2.75, 2.75, 0.4), 'patch'))]
    more += arm_ring('cuff', 5.7, 1.8, 0.60, hide=None)
    return {'slot': 'shirt', 'name': 'Kurtka baseballowa', 'nameEn': 'Varsity jacket', 'density': 4, 'parts': base + more}


def paint_varsity(s, t):
    p = s.pic(24, 12, wrap=True, seed=541)
    drape(p, p.all, NAVY, 0.50, body_folds(0.95, 31, 10.0), torso_form(p, 1.2), seed=1, weave=0.05)
    seam(p, [(8, 0), (8, 12)], dark=0.5, light=1.3)
    for sgn in (-1, 1):                          # leather welts of the pockets
        up(p, p.line([(8 + sgn * 3.4, 9.7), (8 + sgn * 2.2, 7.0)], 0.8), CREAM, 0.6, 0.3, drop=0.6)
        stitch(p, [(8 + sgn * 3.5, 9.6), (8 + sgn * 2.3, 7.0)], '#a07a3c', 0.7)
    # the back: the hammer in front of a golden star
    tuft(p, p.poly(K.star_pts(20, 5.6, 3.9, 1.8, 5)), GOLD, 0.60, 3, CREAM)
    hammer(p, 20.15, 5.8, 4.8, head=STEEL, wood=WINE, line=0.8, v=0.62)
    top = s.pic(8, 4, seed=542)
    drape(top, top.all, NAVY, 0.58, seed=3, weave=0.05)
    s.box('torso', ring=p, top=top)
    a = s.pic(16, 12, wrap=True, seed=543)
    drape(a, a.y < 9.4, CREAM, 0.60, sleeve_folds(1.45, 32), limb_form(a, 1.4), seed=4, gloss=0.35, soft=0.14)
    seam(a, [(0, 0.55), (16, 0.55)], dark=0.7)
    stitch(a, [(0, 0.95), (16, 0.95)], '#b08a50')
    # a badge on the sleeve: a gold bolt on navy felt
    up(a, a.ell(2, 3.3, 1.35), NAVY, 0.5, 0.3, line=0.3)
    bolt(a, 2, 3.3, 2.1, GOLD, 0.66)
    s.limbs('arm', a, slab(CREAM, 0.58, then=lambda q, f: stitch(q, [(0, 1.0), (4, 1.0)], '#b08a50')))

    def rib(w, h, f):
        q = s.pic(w, h, seed=544)
        ribs(q, q.all, NAVY, 0.52 + FACE[f], form=0.10 - 0.12 * q.y / h)
        if sides(f) and h > 0.9:
            ribs(q, q.rect(-1, h * 0.30, 99, h * 0.30 + 0.27), GOLD, 0.66)
            ribs(q, q.rect(-1, h * 0.62, 99, h * 0.62 + 0.27), CREAM, 0.7)
        return q
    for k_ in ('colside', 'colback', 'colfront', 'hem', 'cuffR', 'cuffRs'):
        s.box(k_, all=rib)
    s.box('snap', all=slab(STEEL, 0.64, 0.35, line=0.4))

    def patch(q, m):
        tuft(q, q.poly(K.star_pts(q.w / 2, q.h / 2 - 0.1, 0.95, 0.42, 5)), CREAM, 0.7, 5)
    cut_out(lambda q: q.poly([(0, 0), (2.75, 0), (2.75, 1.7), (1.38, 2.75), (0, 1.7)]), WINE, 0.56, 0.3, patch, line=0.4)(s, 'patch')


# ───────────────────────────── Puchówka: fat tubes of shining nylon, an orange lining ─────────────────────────────
TEAL = ramp('#022226', '#06393c', '#0a5a58', '#118078', '#22a898', '#5cd2bc', '#b6f4e4')
PETROL = ramp('#050d16', '#0a1a28', '#112c40', '#1b4258', '#2a5f78', '#4a8ca4', '#90c8d8')


def tube(mat, v=0.5, seed=1, gloss=0.3, zip_=False):
    """One quilted tube: round, bright on top, puckered along both seams."""
    def face(w, h, f):
        q = K.Pic(w, h, 4, seed=seed)
        if not sides(f):
            q.fill(q.all, mat, v + FACE[f] + (q.noise(1.2, seed, 2) - 0.5) * 0.3, 0.05)
            return q
        u = q.y / h
        val = v + FACE[f] + 0.34 * np.cos((u - 0.26) * math.pi * 1.12) - 0.10
        r = np.random.RandomState(seed * 17 + len(f) * 5 + int(w * 4))
        hgt = np.zeros_like(q.x)
        x = r.uniform(0.2, 0.7)
        while x < w:
            up_ = r.uniform() < 0.5
            ln, lean = r.uniform(0.35, 0.62) * h, r.uniform(-0.4, 0.4)
            hgt += fold(q, [(x, 0 if up_ else h), (x + lean, ln if up_ else h - ln)], 0.26, 0.17)
            x += r.uniform(0.6, 1.15)
        gy, gx = grad(q, hgt)
        val = val + 0.62 * (gx * 0.8 + gy * 0.3)
        q.fill(q.all, mat, val, 0.04)
        shine = (np.abs(u - 0.27) < 0.10) & (q.noise(1.5, seed + 3, 1, sy=0.4) > 0.52)
        q.fill(shine, mat, 0.88 + gloss * 0.3, 0)
        q.shade(q.y > h - 0.26, 0.55)
        return q
    return face


def puffer():
    base = shell()
    more = [body(*[box((-4.75, round(0.0 + i * 2.75, 3), -2.75), (9.5, 2.75, 5.5), 'tubetop' if i == 0 else 'tube') for i in range(4)]),
            body(box((-4, 11.1, -2), (8, 0.9, 4), 'hem', 0.62), hide='legs'),
            body(box((-0.5, 0.6, -2.95), (1.0, 10.4, 0.5), 'placket')), part('body', (0, 1.4, -3.1), box((-0.3, 0, -0.2), (0.6, 1.5, 0.4), 'pull'), anim='dangle', rate=0.5, hide='chest'),
            # the collar: a tube that stands round the neck, its orange lining shows
            body(box((-5.0, -1.9, -2.75), (2.0, 2.25, 5.75), 'colside'), box((3.0, -1.9, -2.75), (2.0, 2.25, 5.75), 'colside'), box((-3.25, -1.6, 2.25), (6.5, 2.25, 1.5), 'colback'), box((-4.25, -0.75, -3.75), (3.75, 1.75, 1.25), 'colfront'), box((0.5, -0.75, -3.75), (3.75, 1.75, 1.25), 'colfront'))]
    more += on_arm(lambda x, w, sgn: [box((x + w / 2 - 2.75, round(-2.75 + i * 2.5, 3), -2.75), (5.5, 2.5, 5.5), 'sleevetop' if i == 0 else 'sleeve', -0.05) for i in range(4)])
    more += arm_ring('cuff', 7.0, 0.9, 0.56, hide=None)
    return {'slot': 'shirt', 'name': 'Puchówka', 'nameEn': 'Puffer jacket', 'density': 4, 'parts': base + more}


def paint_puffer(s, t):
    # the shell under the tubes (it is what an elytra leaves to see)
    p = s.pic(24, 12, wrap=True, seed=551)
    for i in range(5):
        y = i * 2.75
        p.fill(around(p, y, y + 2.75), PETROL if i == 0 else TEAL, 0.5 + 0.34 * np.cos(((p.y - y) / 2.75 - 0.26) * math.pi * 1.12) - 0.1 + torso_form(p, 0.7), 0.05)
    up(p, p.rect(7.5, 0, 8.5, 12), ORANGE, 0.5, 0.2)
    s.box('torso', ring=p, top=tube(PETROL, 0.5, 2))
    a = s.pic(16, 12, wrap=True, seed=552)
    for i in range(4):
        y = i * 2.4
        a.fill(around(a, y, y + 2.4), PETROL if i == 0 else TEAL, 0.5 + 0.34 * np.cos(((a.y - y) / 2.4 - 0.26) * math.pi * 1.12) - 0.1 + limb_form(a, 0.8), 0.05)
    s.limbs('arm', a, tube(PETROL, 0.5, 3))
    s.box('tubetop', all=tube(PETROL, 0.5, 4))
    s.box('tube', all=tube(TEAL, 0.5, 5))
    s.box('sleevetop', all=tube(PETROL, 0.5, 7))
    s.box('sleeve', all=tube(TEAL, 0.5, 8))

    def lined(q, f):
        if f == 'top':
            q.fill(q.rect(0.55, 0.3, q.w - 0.5, q.h - 0.2), ORANGE, 0.55, 0.05)
    s.box('colside', all=lambda w, h, f: slab(ORANGE, 0.55)(w, h, f) if f == 'top' else tube(PETROL, 0.54, 10)(w, h, f))
    s.box('colback', all=lambda w, h, f: slab(ORANGE, 0.5)(w, h, f) if f == 'top' else tube(PETROL, 0.54, 11)(w, h, f))
    s.box('colfront', all=lambda w, h, f: slab(ORANGE, 0.55)(w, h, f) if f == 'top' else tube(PETROL, 0.56, 12)(w, h, f))

    def placket(q, f):
        if f == 'front':
            zipper(q, 0.5, 0, 11, STEEL)
    s.box('placket', all=slab(ORANGE, 0.54, 0.25, then=placket))
    s.box('pull', all=slab(ORANGE, 0.62, 0.2, line=0.4))
    c = s.pic(16, 0.9, wrap=True, seed=553)
    ribs(c, c.all, PETROL, 0.5)
    s.limbs('cuff', c, slab(PETROL, 0.3), slab(PETROL, 0.2))
    h = s.pic(24, 0.9, wrap=True, seed=554)
    ribs(h, h.all, PETROL, 0.5)
    s.box('hem', ring=h, bottom=slab(PETROL, 0.2))


# ───────────────────────────── Zbroja rycerza: polished steel edged with gold, a blue shield, a tabard ─────────────────────────────
AZURE = ramp('#06123a', '#0c226a', '#1539a0', '#2358d4', '#4a86f4', '#8cb8ff', '#d2e4ff')


def mail(p, m, mat=STEEL, v=0.36, form=0.0):
    """Chain mail: rings row on row."""
    ix, iy = np.floor(p.x * p.k).astype(int), np.floor(p.y * p.k).astype(int)
    a = (ix + (iy // 2) % 2 * 1) % 2 == 0
    p.fill(m, mat, v + form + np.where(a, 0.16, -0.16) + np.where(iy % 2 == 0, 0.08, -0.08), 0)


def gleam(p, x, w=0.9, tilt=0.35, k=0.24):
    """What polished metal mirrors: a bright streak, a dark one beside it."""
    d = p.x - x + tilt * p.y
    return k * (np.exp(-(d / w) ** 2) - 0.7 * np.exp(-((d - 1.7 * w) / (0.8 * w)) ** 2) + 0.45 * np.exp(-((d + 1.9 * w) / (0.35 * w)) ** 2))


def rimmed(mat=STEEL, rim=GOLD, v=0.52, seed=1, low=0.5, high=0.0, gloss=0.22, line=0.35, bevel=0.45, dots=False, then=None):
    """A plate with a golden edge below (and above)."""
    def more(q, f):
        if sides(f):
            if low:
                up(q, q.rect(-1, q.h - low, 99, 99), rim, 0.60, 0.25, drop=0.55)
            if high:
                up(q, q.rect(-1, -1, 99, high), rim, 0.64, 0.25, drop=0.5)
            if dots:
                for x in np.arange(0.75, q.w, 1.5):
                    up(q, q.ell(x, q.h - low - 0.45, 0.24), rim, 0.7, 0.2, drop=0.5)
        if then:
            then(q, f)
    return slab(mat, v, bevel, 0.03, seed=seed, line=line, gloss=gloss, sheen=0.12, then=more)


def shield_shape(q):
    w, h = q.w, q.h
    return q.poly([(0, 0), (w, 0), (w, h * 0.55), (w * 0.82, h * 0.80), (w * 0.5, h), (w * 0.18, h * 0.80), (0, h * 0.55)])


def knightarmor():
    base = shell()
    more = [body(box((-3.75, 0.5, -3.25), (7.5, 5.0, 1.0), 'breast'), box((-3.25, 5.5, -3.0), (6.5, 1.5, 0.75), 'belly')),
            body(box((-1.75, 1.25, -3.75), (3.5, 4.0, 0.6), 'crest')),
            body(box((-4.6, -1.0, -2.75), (1.75, 1.75, 5.5), 'gorget'), box((2.85, -1.0, -2.75), (1.75, 1.75, 5.5), 'gorget'), box((-3.5, -0.5, -3.5), (7.0, 1.25, 1.0), 'gorgetf'), box((-3.75, -1.0, 2.25), (7.5, 1.75, 1.0), 'gorgetb')),
            body(box((-4, 8.7, -2), (8, 1.4, 4), 'belt', 0.66), box((-1.25, 8.4, -3.05), (2.5, 2.0, 0.6), 'buckle')),
            part('body', (0, 10.4, -2.9), box((-1.75, 0, -0.2), (3.5, 6.5, 0.4), 'tabard'), anim='dangle', rate=0.18, hide='legs')]
    more += cap('pauld', -2.1, [(1.0, 1.0, -0.75, 1.5), (1.35, 1.3, 0.5, 1.75), (1.05, 1.05, 2.0, 1.5), (0.8, 0.8, 3.25, 1.25)], 8)
    more += arm_band('elbow', 3.25, 1.25, 0.75) + on_arm(lambda x, w, sgn: [box((x - 1.1 if sgn < 0 else x + w + 0.35, 2.75, -1.25), (0.75, 2.25, 2.5), 'fan')])
    more += leg_ring('fauld', -0.5, 1.9, 0.80) + leg_ring('taxa', 1.2, 2.0, 0.62)
    more += legs(lambda bone, sgn: part(bone, (sgn * 0.75, 2.2, -2.7), box((-1.5, 0, -0.4), (3.0, 3.5, 0.6), 'tasset'), rot=[-4, 0, 0], hide='legs'))
    return {'slot': 'shirt', 'name': 'Zbroja rycerza', 'nameEn': 'Knight armour', 'density': 4, 'parts': base + more}


def paint_knightarmor(s, t):
    p = s.pic(24, 12, wrap=True, seed=561)
    mail(p, p.all, form=torso_form(p, 0.8))
    # the plates of the back, a ridge down their middle, straps with buckles
    m = p.rect(15.6, 0.4, 24.4, 7.6)
    up(p, m, STEEL, 0.50, 0.5, tex=gleam(p, 19.4, 1.1) + 0.10 - 0.03 * p.y, line=0.4)
    for y in (3.0, 5.4):
        p.shade(p.rect(15.6, y, 24.4, y + 0.25) & m, 0.45)
        p.shade(p.rect(15.6, y + 0.25, 24.4, y + 0.5) & m, 1.35)
    up(p, p.rect(19.6, 0.4, 20.4, 7.6), GOLD, 0.6, 0.3)
    up(p, p.rect(15.6, 7.1, 24.4, 7.7), GOLD, 0.58, 0.25)
    for x in (2.0, 14.0):
        for y in (2.6, 5.6):
            up(p, p.rect(x - 2.4, y, x + 2.4, y + 0.9), BROWN, 0.5, 0.3, line=0.4)
            up(p, p.rect(x - 0.6, y - 0.15, x + 0.6, y + 1.05) & ~p.rect(x - 0.3, y + 0.2, x + 0.3, y + 0.7), GOLD, 0.64, 0.2)
    s.box('torso', ring=p, top=slab(STEEL, 0.4))
    a = s.pic(16, 12, wrap=True, seed=562)
    mail(a, a.y < 9.6, form=limb_form(a))
    # the forearm in plate
    fo = around(a, 6.4, 9.7)
    up(a, fo, STEEL, 0.50, 0.4, tex=gleam(a, 5.6, 0.9, 0.3) + gleam(a, 13.8, 0.9, 0.3) + limb_form(a) * 0.8, line=0.3)
    up(a, around(a, 9.2, 9.75), GOLD, 0.6, 0.25)
    for x in (2.0,):
        up(a, a.rect(x - 0.35, 6.6, x + 0.35, 9.2), GOLD, 0.6, 0.25)
    s.limbs('arm', a, slab(STEEL, 0.4))
    steel = slab(STEEL, 0.5, 0.45, 0.03, line=0.35, gloss=0.2, sheen=0.1)

    def breast(q, f):
        if f == 'front':
            up(q, q.all, STEEL, 0.50, 0.7, tex=gleam(q, 2.6, 0.9) + gleam(q, 6.9, 0.6, 0.3, 0.16) + 0.08 - 0.03 * q.y, drop=0)
            seam(q, [(3.75, 0), (3.75, 5)], dark=0.6, light=1.4)
            up(q, q.all & ~q.poly([(0.5, 0.5), (7.0, 0.5), (7.0, 3.4), (5.4, 4.5), (2.1, 4.5), (0.5, 3.4)]), GOLD, 0.6, 0.25, line=0.2)
            for x, y in ((0.95, 0.95), (6.55, 0.95), (1.0, 3.2), (6.5, 3.2)):
                up(q, q.ell(x, y, 0.26), STEEL, 0.75, 0.2)
    s.box('breast', all=slab(STEEL, 0.5, 0.45, line=0.3, gloss=0.15, then=breast))
    s.box('belly', all=rimmed(seed=3, low=0.4))

    def crest(q, m):
        up(q, q.shrink(m, 2), AZURE, 0.50 , 0.4, tex=0.10 - 0.05 * q.y + gleam(q, 1.6, 0.5, 0.4, 0.14))
        hammer(q, 1.75, 2.0, 2.7, 0, head=GOLD, wood=GOLD, line=0.6, v=0.7)
    cut_out(shield_shape, GOLD, 0.62, 0.3, crest, line=0.3)(s, 'crest')
    for k_ in ('gorget', 'gorgetf', 'gorgetb'):
        s.box(k_, all=rimmed(seed=4, low=0.0, high=0.4, then=lambda q, f: q.fill(q.rect(0.4, 0.3, q.w - 0.4, q.h - 0.3), IRON, 0.25) if f == 'top' and q.h > 2 else None))
    b = s.pic(24, 1.4, wrap=True, seed=563)
    up(b, b.all, BROWN, 0.5, 0.35, tex=(b.noise(0.9, 3) - 0.5) * 0.2, drop=0)
    for x in np.arange(1, 24, 2.0):
        up(b, b.ell(x, 0.7, 0.3), GOLD, 0.7, 0.25)
    s.box('belt', ring=b, top=slab(BROWN, 0.5), bottom=slab(BROWN, 0.3))
    s.box('buckle', all=slab(GOLD, 0.60, 0.4, line=0.4, then=lambda q, f: K.gem_pic(q, q.poly([(1.25, 0.4), (1.9, 1.0), (1.25, 1.6), (0.6, 1.0)]), AZURE, 0.6) if f == 'front' else None))

    def tabard(q, m):
        drape(q, m, AZURE, 0.52, [([(0.9, 0), (1.1, 3), (0.8, 6.5)], 0.45, 0.24), ([(2.6, 0.4), (2.4, 3), (2.8, 6.5)], 0.45, 0.24)], 0.08 - 0.03 * q.y, seed=4)
        inner = q.poly([(0.45, 0.3), (3.05, 0.3), (3.05, 5.3), (1.75, 4.4), (0.45, 5.3)])
        up(q, m & ~inner, GOLD, 0.6, 0.25)
        up(q, q.poly([(1.75, 0.9), (2.55, 2.3), (1.75, 3.7), (0.95, 2.3)]) & ~q.poly([(1.75, 1.7), (2.1, 2.3), (1.75, 2.9), (1.4, 2.3)]), GOLD, 0.68, 0.3)
    cut_out(lambda q: q.poly([(0, 0), (3.5, 0), (3.5, 6.5), (1.75, 5.2), (0, 6.5)]), AZURE, 0.5, 0.2, tabard)(s, 'tabard')
    for i in range(4):
        s.box(f'pauld{i}', all=rimmed(seed=5 + i, low=0.45, gloss=0.28, v=0.55 - 0.03 * i, dots=i == 1))
    s.box('elbow', all=slab(STEEL, 0.56, 0.5, line=0.4, gloss=0.25))

    def fan(q, f):
        if f in ('left', 'right'):
            q.cut(~q.poly([(1.25, 0), (2.3, 0.35), (2.5, 1.1), (1.9, 2.25), (0.6, 2.25), (0, 1.1), (0.2, 0.35)]))
            up(q, q.ell(1.25, 1.1, 0.55), GOLD, 0.66, 0.4, line=0.3)
    s.box('fan', all=slab(STEEL, 0.55, 0.4, line=0.4, gloss=0.2, then=fan))
    for tex, h, v in (('fauld', 1.9, 0.56), ('taxa', 2.0, 0.48)):
        q = s.pic(16, h, wrap=True, seed=565)
        up(q, q.all, STEEL, v, 0.45, tex=gleam(q, 5.4, 0.8) + gleam(q, 13.6, 0.8) + limb_form(q) * 0.8, drop=0, line=0.3)
        up(q, around(q, h - 0.5, h + 1), GOLD, 0.6, 0.25)
        s.limbs(tex, q, steel, slab(IRON, 0.3))

    def tasset(q, m):
        up(q, m & ~q.shrink(m, 1), GOLD, 0.62, 0.2, drop=0)
        up(q, q.line([(1.5, 0.6), (1.5, 2.6)], 0.3), GOLD, 0.66, 0.2)
    cut_out(lambda q: q.poly([(0, 0), (3, 0), (3, 2.4), (1.5, 3.5), (0, 2.4)]), STEEL, 0.54, 0.4, tasset, tex=0.0)(s, 'tasset')


# ───────────────────────────── Zbroja samuraja: rows of black lacquer laced with red silk, a golden cherry blossom ─────────────────────────────
SCARLET = ramp('#2c0408', '#5a0a10', '#92141a', '#c8242a', '#ee4640', '#ff806a', '#ffc6b0')
LACQUER = ramp('#060507', '#0e0c10', '#19161c', '#28232c', '#3d3742', '#605866', '#988ea0', '#e6e0ea')


def laced(p, m, y0, h=1.5, seed=0, form=0.0, cord=SCARLET, edge=GOLD):
    """Rows of lacquered scales hung on silk cords: the cords above, a strip of black lacquer with a golden edge under them."""
    row = np.floor((p.y - y0) / h)
    u = (p.y - y0) / h - row
    i = np.floor(p.x * p.k).astype(int) % 3
    v = 0.60 + form + np.array([-0.26, 0.05, 0.14])[i] - 0.20 * u + 0.10 * (u < 0.18)
    p.fill(m, cord, v, 0)
    lac = m & (u > 0.62)
    p.fill(lac, LACQUER, 0.34 + form + 0.34 * np.exp(-((u - 0.74) / 0.07) ** 2) + 0.05 * (np.floor(p.x * 2) % 2), 0)
    if edge is not None:
        p.fill(m & (u > 0.875), edge, 0.62 + form, 0)
    p.shade(m & (u < 0.13), 0.55)


def blossom(p, cx, cy, r, mat=GOLD, v=0.72):
    """A cherry blossom, five notched petals – a family's crest."""
    ang, d = np.arctan2(p.x - cx, cy - p.y), np.hypot(p.x - cx, p.y - cy) / r
    u = np.abs(((ang / math.tau * 5 + 0.5) % 1) - 0.5) * 2           # 0 in the middle of a petal, 1 between two
    m = d < 1.0 - 0.34 * u ** 2.4 - 0.20 * np.clip(1 - u / 0.22, 0, 1)
    p.shade(p.grow(m, 1) & ~m, 0.4)
    p.fill(m, mat, v + 0.12 * np.cos(ang + 0.6) - 0.16 * (d < 0.42), 0)
    p.fill(m & (u > 0.80) & (d > 0.22), mat, 0.12, 0)
    p.fill(d < 0.24, mat, 0.95, 0)


def samuraiarmor():
    base = shell()
    more = [body(box((-3.5, 0.25, -3.1), (7.0, 1.25, 0.9), 'munaita'), box((-3.75, 1.5, -2.9), (7.5, 5.5, 0.6), 'do')),
            body(box((-4.25, -0.75, -2.75), (1.75, 1.25, 5.5), 'yoke'), box((2.5, -0.75, -2.75), (1.75, 1.25, 5.5), 'yoke')),
            body(box((-4, 7.9, -2), (8, 1.5, 4), 'obi', 0.70), box((-1.0, 7.75, -3.25), (2.0, 1.75, 0.9), 'knot')),
            # the ends of the belt and the great bow on the back
            part('body', (-0.6, 9.2, -3.0), box((-0.5, 0, -0.25), (1.0, 4.0, 0.5), 'end'), rot=[0, 0, 12], anim='dangle', rate=0.25, hide='legs'), part('body', (0.6, 9.2, -3.0), box((-0.5, 0, -0.25), (1.0, 3.25, 0.5), 'endb'), rot=[0, 0, -12], anim='dangle', rate=0.25, phase=1.2, hide='legs'),
            body(box((-3.0, 2.5, 2.35), (6.0, 2.5, 0.6), 'bow'), box((-0.75, 2.9, 2.5), (1.5, 1.5, 0.9), 'bowknot')),
            part('body', (-0.7, 4.2, 2.8), box((-0.4, 0, -0.4), (0.8, 3.5, 0.8), 'tassel'), rot=[0, 0, 10], anim='dangle', rate=0.4, hide='chest'), part('body', (0.7, 4.2, 2.8), box((-0.4, 0, -0.4), (0.8, 3.5, 0.8), 'tassel'), rot=[0, 0, -10], anim='dangle', rate=0.4, phase=1.4, hide='chest')]
    more += cap('sode', -2.2, [(0.85, 0.9, -0.5, 1.75), (1.05, 1.05, 1.0, 1.75), (1.25, 1.2, 2.5, 1.75), (1.45, 1.35, 4.0, 1.75)], 7)
    more += leg_ring('skirt', -0.4, 2.0, 0.72) + leg_ring('skirtb', 1.4, 2.0, 0.90) + leg_ring('skirtc', 3.2, 1.5, 1.08)
    return {'slot': 'shirt', 'name': 'Zbroja samuraja', 'nameEn': 'Samurai armour', 'density': 4, 'parts': base + more}


def paint_samuraiarmor(s, t):
    p = s.pic(24, 12, wrap=True, seed=571)
    laced(p, p.all, 0.4, 1.5, form=torso_form(p, 0.9))
    s.box('torso', ring=p, top=slab(LACQUER, 0.4, gloss=0.3))
    a = s.pic(16, 12, wrap=True, seed=572)
    # the sleeve: dark blue cloth, on the forearm splints of lacquer sewn on it
    drape(a, a.y < 9.6, NAVY, 0.5, sleeve_folds(1.0, 44), limb_form(a), seed=1)
    for i, x in enumerate(np.arange(0.35, 16, 1.6)):
        up(a, a.rect(x, 6.3, x + 1.1, 9.2), LACQUER, 0.46, 0.3, line=0.3, tex=gleam(a, x + 0.6 + 7 * 0.35, 0.35, 0.35, 0.22) + limb_form(a) * 0.6)
    for y in (6.0, 9.1):
        up(a, around(a, y, y + 0.55), GOLD, 0.58, 0.25)
    s.limbs('arm', a, slab(NAVY, 0.5))

    def gilt(q, f):
        if sides(f):
            up(q, q.rect(-1, -1, 99, 0.3) | q.rect(-1, q.h - 0.3, 99, 99), GOLD, 0.62, 0.2)
            if f == 'front' and q.w > 5:
                for x in (0.8, q.w - 0.8):
                    up(q, q.ell(x, q.h / 2, 0.3), GOLD, 0.7, 0.25)
    s.box('munaita', all=slab(LACQUER, 0.42, 0.4, gloss=0.3, line=0.3, then=gilt))
    s.box('yoke', all=slab(LACQUER, 0.42, 0.4, gloss=0.3, line=0.3, then=gilt))

    def do(q, f):
        if f != 'front':
            return
        # printed leather over the scales: a dark ground, waves of gold round the crest
        q.fill(q.all, LACQUER, 0.30 + gleam(q, 3.0, 1.0, 0.4, 0.2) + 0.06, 0)
        for cx, cy in ((0.9, 5.2), (2.6, 5.5), (4.9, 5.5), (6.6, 5.2), (0.6, 3.9), (6.9, 3.9)):
            for r in (0.9, 0.5):
                c = np.hypot(q.x - cx, q.y - cy)
                q.fill((np.abs(c - r) < 0.13) & (q.y < cy + 0.1), GOLD, 0.45, 0)
        up(q, q.ell(3.75, 2.45, 2.15), LACQUER, 0.30, 0.3, line=0.3)
        up(q, q.ell(3.75, 2.45, 2.15) & ~q.ell(3.75, 2.45, 1.85), GOLD, 0.62, 0.2, drop=0)
        blossom(q, 3.75, 2.5, 1.8)
        up(q, q.all & ~q.rect(0.35, 0, q.w - 0.35, q.h - 0.35), GOLD, 0.6, 0.2)
    s.box('do', all=slab(LACQUER, 0.4, 0.3, then=do))

    def rope(w, h, f):
        q = s.pic(w, h, seed=573)
        # a thick twisted rope: strands of cream and of gold in turn
        u = (q.x + (q.y % (h / 2)) * 1.3) / 1.0
        i, u = np.floor(u).astype(int), u % 1
        v = 0.66 + FACE[f] + 0.20 * np.cos(((q.y % (h / 2)) / (h / 2) - 0.35) * math.pi) - 0.14 - np.where(u < 0.26, 0.34, 0)
        q.fill(q.all, CREAM, v, 0)
        q.fill(i % 3 == 0, GOLD, v, 0)
        return q
    s.box('obi', all=rope)
    s.box('knot', all=slab(CREAM, 0.62, 0.6, amp=0.6, line=0.3, then=lambda q, f: q.fill((np.abs(q.x - q.w / 2 + (q.y - q.h / 2) * 0.5) < 0.22), GOLD, 0.6, 0) if f == 'front' else None))
    frill = lambda q, f: (up(q, q.rect(-1, q.h - 1.5, 9, q.h - 1.1), GOLD, 0.64, 0.2), q.shade((np.floor(q.x * 4) % 2 == 0) & (q.y > q.h - 1.1), 0.62)) if sides(f) else None  # noqa: E731
    s.box('end', all=slab(CREAM, 0.6, 0.25, then=frill))
    s.box('endb', all=slab(CREAM, 0.56, 0.25, then=frill))
    s.box('tassel', all=slab(SCARLET, 0.6, 0.3, then=frill))

    def bow(q, m):
        for sgn in (-1, 1):
            c = 3 + sgn * 1.7
            up(q, q.ell(c, 1.25, 1.35, 1.1) & ~q.ell(c, 1.25, 0.65, 0.42), SCARLET, 0.6, 0.35, line=0.4, drop=0)
            q.cut(q.ell(c, 1.25, 0.65, 0.42) & ~q.grow(q.ell(c, 1.25, 1.35, 1.1) & ~q.ell(c, 1.25, 0.65, 0.42), 0))
    cut_out(lambda q: q.ell(1.3, 1.25, 1.35, 1.1) | q.ell(4.7, 1.25, 1.35, 1.1), SCARLET, 0.5, 0.3, bow)(s, 'bow')
    s.box('bowknot', all=slab(SCARLET, 0.64, 0.5, line=0.4, then=lambda q, f: up(q, q.rect(-1, 0.5, 9, 1.0), GOLD, 0.66, 0.2) if sides(f) else None))

    def scale_row(w, h, f):
        q = s.pic(w, h, seed=574)
        if not sides(f):
            return slab(LACQUER, 0.42, 0.4, gloss=0.35, line=0.3)(w, h, f)
        laced(q, q.all, 0.0, h, form=FACE[f] + 0.02)
        up(q, q.rect(-1, -1, 0.25, 9) | q.rect(w - 0.25, -1, 99, 9), GOLD, 0.6, 0.15, drop=0)
        return q
    for i in range(4):
        s.box(f'sode{i}', all=scale_row)
    for tex, h in (('skirt', 2.0), ('skirtb', 2.0), ('skirtc', 1.5)):
        q = s.pic(16, h, wrap=True, seed=575)
        laced(q, q.all, 0.0, h, form=limb_form(q) * 0.7)
        for x in (0.0, 5.0, 11.0, 16.0):      # the skirt hangs in separate leaves
            q.shade(q.rect(x - 0.13, -1, x + 0.13, 9), 0.25)
        s.limbs(tex, q, slab(LACQUER, 0.4, gloss=0.3), slab(LACQUER, 0.2))


# ───────────────────────────── Cyber pancerz: plates of carbon round a reactor, light that runs in the seams ─────────────────────────────
CARBON = ramp('#06080d', '#0c1018', '#151b26', '#212a39', '#314056', '#4a5f7c', '#7893b2', '#bcd2e6', '#f2f9ff')
NEON = ramp('#043a4a', '#087e98', '#14c4e6', '#66ecfc', '#c8faff', '#ffffff')
HOTPINK = ramp('#4a0438', '#960a6e', '#e01ca6', '#ff5cc8', '#ffb0e4', '#ffffff')


def hexes(p, m, mat=CARBON, v=0.26, form=0.0, size=1.0):
    """Woven carbon: little six-sided cells."""
    a, b = p.x / size, p.y / (size * 0.86)
    row = np.floor(b)
    u, w = (a + 0.5 * (row % 2)) % 1 - 0.5, b - row - 0.5
    d = np.maximum(np.abs(u) * 1.1, np.abs(u) * 0.5 + np.abs(w) * 0.95)
    p.fill(m, mat, v + form + np.where(d > 0.42, -0.10, 0.05 - w * 0.14), 0)


def current(t, at, width=0.18, base=0.35):
    """A light that runs along a line: `at` 0…1 along it, one round a loop."""
    d = np.abs(((at - t) % 1.0 + 0.5) % 1.0 - 0.5)
    return base + (0.98 - base) * np.exp(-(d / width) ** 2)


def cybersuit():
    base = shell()
    chest = [body(box((-4.0, 0.75, -3.25), (3.75, 3.75, 1.0), 'pec'), box((0.25, 0.75, -3.25), (3.75, 3.75, 1.0), 'pec', mirror=True)),
             body(box((-1.5, 2.0, -3.75), (3.0, 3.0, 1.0), 'reactor')), body(box((-3.0, 5.0, -2.95), (6.0, 1.25, 0.6), 'ab'), box((-2.75, 6.75, -2.9), (5.5, 1.25, 0.6), 'ab2'), box((-2.5, 8.5, -2.85), (5.0, 1.25, 0.6), 'ab3'))]
    more = [body(box((-4.6, -1.25, -2.75), (1.5, 1.75, 5.5), 'neckside'), box((3.1, -1.25, -2.75), (1.5, 1.75, 5.5), 'neckside'), box((-3.75, -1.25, 2.25), (7.5, 1.75, 1.0), 'neckback')),
            body(*[box((-1.0, 0.75 + i * 2.0, 2.3), (2.0, 1.5, 0.9), 'spine') for i in range(5)]), body(box((-3.6, 1.0, 2.3), (2.25, 4.5, 0.75), 'vent'), box((1.35, 1.0, 2.3), (2.25, 4.5, 0.75), 'vent')),
            body(box((-0.35, 0.75, 2.4), (0.7, 9.5, 0.5), 'spinelight'), glow=True),
            part('body', (0, 3.5, -3.75), box((-0.75, -0.75, -0.2), (1.5, 1.5, 0.4), 'core'), glow=True, anim='pulse', hide='chest'),
            body(box((-4, 10.3, -2), (8, 1.4, 4), 'belt', 0.56), hide='legs')]
    more += cap('pauld', -2.2, [(1.1, 1.1, -0.6, 1.75), (1.35, 1.35, 1.0, 2.25), (0.8, 0.8, 3.0, 1.25)], 9)
    more += cap('pline', -2.2, [(1.4, 1.4, 2.15, 0.5)], 9, glow=True)
    more += on_arm(lambda x, w, sgn: [box((x - 1.0 if sgn < 0 else x + w + 0.25, 4.0, -1.5), (0.75, 3.5, 3.0), 'guard')]) + arm_band('wrist', 6.0, 1.75, 0.875, same=True)
    more += on_arm(lambda x, w, sgn: [box((x - 1.0 if sgn < 0 else x + w + 0.25, 4.0, -1.5), (0.75, 3.5, 3.0), 'guard_g', 0.05)], glow=True) + arm_band('aline', 6.75, 0.25, 1.0, same=True, glow=True)
    return {'slot': 'shirt', 'name': 'Cyber pancerz', 'nameEn': 'Cyber armour', 'density': 4, 'frames': 6, 'fps': 7, 'parts': base + chest + more + lit(base[:1] + chest[:2])}


def paint_cybersuit(s, t):
    p = s.pic(24, 12, wrap=True, seed=581)
    hexes(p, p.all, form=torso_form(p, 0.9))
    # plates over the ribs and the shoulder blades
    for c in (2.0, 14.0):
        for i, y in enumerate((3.4, 5.6, 7.8)):
            up(p, p.poly([(c - 1.9, y), (c + 1.9, y), (c + 1.9, y + 1.2), (c + 1.2, y + 1.75), (c - 1.2, y + 1.75), (c - 1.9, y + 1.2)]), CARBON, 0.46 - 0.03 * i, 0.35, line=0.4, tex=gleam(p, c + 1.6, 0.5, 0.3, 0.14))
    up(p, p.poly([(16.4, 0.4), (23.6, 0.4), (23.2, 6.2), (21.6, 8.4), (18.4, 8.4), (16.8, 6.2)]), CARBON, 0.44, 0.5, line=0.4, tex=gleam(p, 20.4, 1.1, 0.35, 0.16))
    for sgn in (-1, 1):
        ln = [(20 + sgn * 1.6, 6.2), (20 + sgn * 2.6, 7.4), (20 + sgn * 2.6, 9.6), (20 + sgn * 3.9, 10.4)]
        d, at = near(p, ln)
        p.put(d < 0.36, '#04060a')
        p.light(d < 0.16, NEON, current(t, at), halo=0.7)
        ln = [(8 + sgn * 4.2, 5.4), (8 + sgn * 3.3, 6.2), (8 + sgn * 3.3, 9.4), (8 + sgn * 4.6, 10.2)]
        d, at = near(p, ln)
        p.put(d < 0.36, '#04060a')
        p.light(d < 0.16, NEON, current(t, at), halo=0.7)
    s.box('torso', ring=p, top=slab(CARBON, 0.4))
    a = s.pic(16, 12, wrap=True, seed=582)
    hexes(a, a.y < 9.7, form=limb_form(a))
    up(a, around(a, 6.2, 9.7), CARBON, 0.44, 0.4, line=0.4, tex=gleam(a, 6.4, 0.7, 0.3, 0.16) + gleam(a, 15.0, 0.7, 0.3, 0.16) + limb_form(a) * 0.8)
    up(a, a.rect(4.6, 6.8, 7.4, 8.4), CARBON, 0.56, 0.3, line=0.4)
    s.limbs('arm', a, slab(CARBON, 0.4))

    def pec(w, h, f):
        q = slab(CARBON, 0.46, 0.4, line=0.35, gloss=0.16)(w, h, f)
        if flat(f):
            m = q.poly([(0.0, 0.0), (3.75, 0.0), (3.75, 1.1), (2.6, 2.2), (2.6, 3.75), (0.9, 3.75), (0.0, 2.8)])
            q.cut(~m)
            up(q, m, CARBON, 0.52, 0.45, line=0.4, tex=gleam(q, 1.9, 0.6, 0.4, 0.24), drop=0)
            up(q, q.poly([(0.6, 0.6), (3.0, 0.6), (2.2, 1.6), (0.6, 1.6)]), CARBON, 0.34, 0.25, line=0.3)
            d, at = near(q, [(0.35, 2.4), (1.2, 2.9), (2.1, 2.9), (2.1, 2.0), (3.4, 0.9)])
            q.put((d < 0.32) & m, '#04060a')
            q.light((d < 0.15) & m, NEON, current(t, at), halo=0.7)
        elif f == 'bottom':
            q.a[:, round(2.6 * 4):] = 0
        return q
    s.box('pec', all=pec)

    def reactor(w, h, f):
        q = slab(CARBON, 0.56, 0.4, line=0.4)(w, h, f)
        if flat(f):
            r = np.hypot(q.x - 1.5, q.y - 1.5)
            a_ = np.arctan2(q.y - 1.5, q.x - 1.5)
            q.cut(np.maximum(np.maximum(np.abs(q.x - 1.5), np.abs(q.y - 1.5)), (np.abs(q.x - 1.5) + np.abs(q.y - 1.5)) * 0.74) > 1.5)
            q.fill((r < 1.32) & (q.a > 0), CARBON, 0.14, 0)
            seg = np.cos(a_ * 6) > -0.35
            q.light((r > 0.9) & (r < 1.24) & seg, NEON, 0.45 + 0.5 * (0.5 + 0.5 * np.cos(a_ - math.tau * t)) ** 2, halo=0.7)
        return q
    s.box('reactor', all=reactor)
    s.box('core', all=K.glowing(NEON, v=0.42, t=t))
    for i, k_ in enumerate(('ab', 'ab2', 'ab3')):
        def ab(q, f):
            if f == 'front':
                seam(q, [(q.w / 2, 0), (q.w / 2, 2)], dark=0.4)
                q.cut(q.poly([(-0.1, q.h + 0.1), (-0.1, q.h - 0.7), (0.7, q.h + 0.1)]) | q.poly([(q.w + 0.1, q.h + 0.1), (q.w + 0.1, q.h - 0.7), (q.w - 0.7, q.h + 0.1)]))
        s.box(k_, all=slab(CARBON, 0.48 - 0.02 * i, 0.35, line=0.4, gloss=0.18, then=ab))
    trim = lambda q, f: up(q, q.rect(-1, -1, 99, 0.35), CARBON, 0.78, 0.2) if sides(f) else (q.fill(q.rect(0.35, 0.3, q.w - 0.35, q.h - 0.3), CARBON, 0.08, 0) if f == 'top' else None)  # noqa: E731
    s.box('neckside', all=slab(CARBON, 0.46, 0.4, line=0.35, then=trim))
    s.box('neckback', all=slab(CARBON, 0.44, 0.4, line=0.35, then=trim))
    s.box('spine', all=slab(CARBON, 0.56, 0.4, line=0.45, gloss=0.15))

    def vent(q, f):
        if f == 'back':
            for i in range(4):
                y = 0.7 + i * 0.95
                q.put(q.poly([(0.4, y), (q.w - 0.4, y + 0.25), (q.w - 0.4, y + 0.7), (0.4, y + 0.45)]), '#04060a')
                up(q, q.poly([(0.4, y + 0.45), (q.w - 0.4, y + 0.7), (q.w - 0.4, y + 0.95), (0.4, y + 0.7)]), CARBON, 0.72, 0.2, drop=0)
    s.box('vent', all=slab(CARBON, 0.46, 0.35, line=0.4, then=vent))
    s.box('spinelight', all=lambda w, h, f: s.pic(w, h).light(np.ones((max(1, round(h * 4)), max(1, round(w * 4))), bool), NEON, current(t, s.pic(w, h).y / h)))
    s.box('belt', all=slab(CARBON, 0.34, 0.35, line=0.4, then=lambda q, f: [up(q, q.rect(x, 0.25, x + 1.1, 1.15), CARBON, 0.52, 0.25, line=0.3) for x in np.arange(0.4, q.w - 0.9, 1.6)] and None if sides(f) else None))
    for i in range(3):
        s.box(f'pauld{i}', all=slab(CARBON, 0.52 - 0.04 * i, 0.5, line=0.4, gloss=0.24, sheen=0.12, then=(lambda q, f: (up(q, q.rect(0.7, 0.5, q.w - 0.7, 1.2), CARBON, 0.34, 0.25, line=0.3), [up(q, q.ell(x, 1.65, 0.2), CARBON, 0.8, 0.2) for x in (0.8, q.w - 0.8)])) if i == 1 else None))
    glowline = lambda w, h, f: (lambda q: q.light(q.all, NEON, current(t, (q.x + 1.0) / (w * 2)), alpha=1.0))(s.pic(w, h))  # noqa: E731
    s.box('pline0', all=lambda w, h, f: glowline(w, h, f) if sides(f) else None)

    def guard(q, f):
        if f in ('left', 'right'):
            q.cut(q.poly([(-0.1, 3.6), (-0.1, 2.7), (0.8, 3.6)]) | q.poly([(3.1, 3.6), (3.1, 2.7), (2.2, 3.6)]))
            for i in range(3):
                q.put(q.rect(0.6, 0.55 + i * 0.9, 2.4, 1.05 + i * 0.9), '#04060a')
                q.light(q.rect(0.75, 0.68 + i * 0.9, 2.25, 0.93 + i * 0.9), NEON, float(current(t, np.array(0.2 + i * 0.3))), halo=0.7)
    s.box('guard', all=slab(CARBON, 0.54, 0.35, line=0.45, then=guard))
    s.box('wrist', all=slab(CARBON, 0.54, 0.4, line=0.4, gloss=0.2))
    s.box('aline', all=lambda w, h, f: glowline(w, h, f) if sides(f) else None)


# ───────────────────────────── Szata czarodzieja: violet velvet, a sky sewn on it in gold, a collar like a night flower ─────────────────────────────
VELVET = ramp('#10041e', '#1f0a3a', '#33125c', '#4b1d84', '#6830ac', '#8a50d0', '#b482ec', '#e2c4ff')
LILAC = ramp('#4a3a78', '#6e5aa6', '#9782cc', '#beaee6', '#dfd6f8', '#f8f4ff')


def moon(p, cx, cy, r, mat=GOLD, v=0.66, turn_=0.0, **kw):
    a = math.radians(turn_)
    up(p, p.ell(cx, cy, r) & ~p.ell(cx + math.cos(a) * r * 0.52, cy + math.sin(a) * r * 0.52, r * 0.80), mat, v, 0.35, **kw)


def star4(p, x, y, r, mat=GOLD, v=0.75):
    m = p.poly(K.star_pts(x, y, r, r * 0.34, 4)) if r > 0.4 else p.ell(x, y, max(r, 0.14))
    p.fill(m, mat, v, 0)
    return m


def wizardrobe():
    base = shell()
    more = [part('body', (0, 0.6, 2.7), box((-5.0, -5.0, 0.0), (10.0, 5.5, 0.5), 'fan'), rot=[-14, 0, 0], hide='chest'), part('body', (-4.6, 0.3, 0.6), box((-0.5, -3.5, -2.75), (0.5, 4.0, 5.0), 'wing'), rot=[0, 0, -14], hide='chest'), part('body', (4.6, 0.3, 0.6), box((0, -3.5, -2.75), (0.5, 4.0, 5.0), 'wing'), rot=[0, 0, 14], hide='chest'),
            body(box((-4.75, -0.5, -2.8), (9.5, 1.75, 5.6), 'mantle')), body(box((-1.0, 0.75, -3.5), (2.0, 2.0, 0.9), 'clasp')), part('body', (0, 1.75, -3.6), box((-0.5, -0.5, -0.4), (1.0, 1.0, 0.8), 'gem'), glow=True, anim='pulse', hide='chest'),
            body(box((-4, 8.0, -2), (8, 1.25, 4), 'belt', 0.66), box((-1.25, 7.75, -3.1), (2.5, 1.75, 0.6), 'buckle')),
            part('body', (3.3, 9.0, -2.9), box((-0.2, 0, -0.2), (0.4, 1.25, 0.4), 'string'), box((-0.4, 1.0, -0.4), (0.8, 0.75, 0.8), 'cork'), box((-1.0, 1.75, -1.0), (2.0, 2.0, 2.0), 'flask'), rot=[0, 0, -4], anim='dangle', rate=0.4, clear=True, hide='legs'),
            part('body', (3.3, 9.0, -2.9), box((-0.7, 2.4, -0.7), (1.4, 1.1, 1.4), 'potion'), rot=[0, 0, -4], anim='dangle', rate=0.4, glow=True, hide='legs')]
    more += arm_ring('bell', 3.2, 2.5, 0.72) + arm_ring('bellb', 5.2, 2.5, 1.10) + on_arm(lambda x, w, sgn: [box((x - 0.6, 7.0, -0.25), (w + 1.2, 3.25, 3.25), 'drop')])
    more += leg_ring('skirt', -0.3, 8.0, 0.64) + leg_ring('hem', 6.6, 2.0, 0.92)
    more += [glint('body', (2.6, 4.6, -2.9), 0.4, 1.4, 0.34, hide='chest'), glint('body', (-2.4, 2.4, 2.9), 1.9, 1.1, 0.4, hide='chest')]
    return {'slot': 'shirt', 'name': 'Szata czarodzieja', 'nameEn': 'Wizard robe', 'density': 4, 'parts': base + more}


def paint_wizardrobe(s, t):
    p = s.pic(24, 12, wrap=True, seed=591)
    r = np.random.RandomState(5)
    hang = [([(x, -0.5), (x + r.uniform(-0.5, 0.5), 5), (x + r.uniform(-0.6, 0.6), 12.5)], 0.55, 0.30) for x in (1.0, 2.8, 5.0, 11.0, 13.2, 15.0, 17.0, 19.0, 21.2, 23.0)]
    drape(p, p.all, VELVET, 0.50, hang + body_folds(0.7, 51, 8.6), torso_form(p, 1.2), seed=1)
    # open in front: a lilac robe under it, golden borders with little rings
    inner = p.poly([(6.7, -1), (9.3, -1), (9.6, 12.5), (6.4, 12.5)])
    drape(p, inner, LILAC, 0.55, [([(7.4, 0), (7.2, 6), (7.5, 12)], 0.35, 0.2), ([(8.7, 0), (8.9, 6), (8.6, 12)], 0.35, 0.2)], -0.012 * p.y, seed=3)
    p.shade(p.shift(p.rect(9.3, -1, 9.6, 13), -1, 0) & inner, 0.7)
    for sgn in (-1, 1):
        ed = p.poly([(8 + sgn * 1.25, -1), (8 + sgn * 2.15, -1), (8 + sgn * 2.45, 12.5), (8 + sgn * 1.55, 12.5)])
        up(p, ed, GOLD, 0.58, 0.3)
        for y in np.arange(2.8, 12, 1.25):
            p.put(p.ell(8 + sgn * (1.7 + 0.024 * y), y, 0.2), VELVET[2])
    # the sky on the back: a great moon and stars
    moon(p, 19.4, 5.0, 2.7, turn_=-28, line=0.3)
    pts = [(21.0, 3.3), (22.5, 4.7), (21.4, 6.4), (22.6, 7.3)]
    for (x, y), rr in zip(pts, (0.7, 0.45, 0.8, 0.45)):
        star4(p, x, y, rr)
    for x, y, rr in ((17.0, 2.0, 0.45), (17.2, 8.6, 0.55), (4.9, 4.6, 0.6), (11.3, 5.4, 0.5), (4.9, 10.4, 0.45), (11.4, 10.6, 0.6), (2.2, 4.2, 0.55), (13.8, 6.8, 0.5), (1.5, 9.8, 0.4), (14.6, 10.4, 0.45), (20.4, 10.4, 0.6)):
        star4(p, x, y, rr)
    s.box('torso', ring=p, top=slab(VELVET, 0.5))
    a = s.pic(16, 12, wrap=True, seed=592)
    drape(a, a.y < 9.8, VELVET, 0.50, sleeve_folds(1.2, 52), limb_form(a, 1.2), seed=4)
    for x, y, rr in ((2.0, 3.0, 0.75), (5.0, 2.0, 0.45), (13.8, 3.4, 0.5), (0.8, 5.0, 0.35)):
        star4(a, x, y, rr)
    s.limbs('arm', a, slab(VELVET, 0.55))
    for tex, h, last in (('bell', 2.5, False), ('bellb', 2.5, True)):
        q = s.pic(16, h, wrap=True, seed=593)
        drape(q, q.all, VELVET, 0.52, [([(x, -0.2), (x + 0.3, h)], 0.4, 0.24) for x in np.arange(0.6, 16, 1.7)], limb_form(q), seed=5)
        if last:
            up(q, around(q, h - 0.9, h + 1), GOLD, 0.58, 0.35)
            for x in np.arange(0.5, 16, 1.0):
                q.put(q.ell(x, h - 0.45, 0.18), VELVET[2])
        dark = slab(VELVET, 0.18)
        s.limbs(tex, q, slab(VELVET, 0.5), dark)

    def drop(q, f):
        if sides(f):
            drape(q, q.all, VELVET, 0.46 + FACE[f], [([(q.w * u, 0), (q.w * u + 0.2, q.h)], 0.4, 0.26) for u in (0.2, 0.55, 0.85)], 0.05 - 0.03 * q.y, seed=6)
            up(q, q.rect(-1, q.h - 0.7, 99, 99), GOLD, 0.56, 0.3)
    s.box('drop', all=slab(VELVET, 0.4, 0.3, then=drop))
    k_ = s.pic(16, 8, wrap=True, seed=594)
    drape(k_, k_.all, VELVET, 0.50, [([(x, -0.3), (x + 0.25, 4), (x - 0.1, 8.2)], 0.5, 0.32) for x in (1.0, 2.9, 5.0, 11.6, 13.4, 15.2)], limb_form(k_, 1.1), seed=7)
    inn = k_.poly([(6.7, -1), (10, -1), (10, 9), (6.1, 9)])
    drape(k_, inn, LILAC, 0.52, [([(7.4, 0), (7.1, 8)], 0.35, 0.22)], -0.02 * k_.y, seed=8)
    up(k_, k_.poly([(5.9, -1), (6.7, -1), (6.2, 9), (5.4, 9)]), GOLD, 0.58, 0.3)
    for x, y, rr in ((1.6, 2.0, 0.6), (3.4, 4.6, 0.45), (0.8, 5.4, 0.4), (13.2, 2.4, 0.6), (15.0, 4.8, 0.5), (12.4, 5.2, 0.4), (4.4, 1.2, 0.35)):
        star4(k_, x, y, rr)
    s.limbs('skirt', k_)
    h_ = s.pic(16, 2, wrap=True, seed=595)
    drape(h_, h_.all, VELVET, 0.46, [([(x, 0), (x, 2.1)], 0.4, 0.24) for x in np.arange(1, 16, 1.9)], limb_form(h_), seed=9)
    up(h_, around(h_, 1.0, 3), GOLD, 0.58, 0.35)
    up(h_, around(h_, 0.35, 0.6), GOLD, 0.6, 0.15)
    for x in np.arange(1.0, 16, 2.0):
        h_.put(h_.ell(x, 1.5, 0.3), VELVET[2])
    s.limbs('hem', h_, slab(VELVET, 0.45), slab(VELVET, 0.15))

    def fan(q, m):
        # ribs that fan out, a golden edge
        for x in (1.6, 3.4, 5.0, 6.6, 8.4):
            seam(q, [(5 + (x - 5) * 0.75, 5.5), (x, 0.4)], dark=0.55, light=1.25)
        up(q, m & ~q.shrink(m, 2), GOLD, 0.62, 0.25, drop=0.4)
    shape = lambda q: q.poly([(1.0, 5.5), (0.0, 1.4), (0.2, 0.2), (2.4, 1.3), (5.0, 0.7), (7.6, 1.3), (9.8, 0.2), (10.0, 1.4), (9.0, 5.5)])  # noqa: E731
    cut_out(shape, VELVET, 0.56, 0.4, fan, rim=GOLD)(s, 'fan')
    inside = s.pic(10, 5.5, seed=596)
    m = shape(inside)
    up(inside, m, LILAC, 0.42, 0.4, drop=0, tex=0.06 * (3 - inside.y) / 3)
    up(inside, m & ~inside.shrink(m, 2), GOLD, 0.62, 0.25, drop=0)
    s.box('fan', front=inside)

    def side(w, h, f):
        q = slab(GOLD, 0.6, 0.2)(w, h, f)
        if f in ('left', 'right'):
            q = s.pic(w, h, seed=597)
            back = (w - q.x) if f == 'left' else q.x         # how far from the edge at the back
            mm = q.y > 0.35 + 0.42 * back + 0.02 * back ** 2
            up(q, mm, VELVET, 0.54, 0.35, drop=0)
            up(q, mm & ~q.shrink(mm, 1), GOLD, 0.62, 0.2, drop=0)
        elif f == 'top':
            q.a[:] = 0
        elif f == 'front':
            q.a[q.y < 2.7] = 0
        return q
    s.box('wing', all=side)

    def mantle(q, f):
        if sides(f):
            drape(q, q.all, VELVET, 0.58 + FACE[f], [([(q.w * u, 0), (q.w * u, 2)], 0.45, 0.2) for u in (0.15, 0.4, 0.66, 0.88)], 0.1 - 0.08 * q.y, seed=10)
            up(q, q.rect(-1, q.h - 0.5, 99, 99), GOLD, 0.62, 0.25)
    s.box('mantle', all=slab(VELVET, 0.55, 0.3, then=mantle))
    s.box('clasp', all=cut_face(lambda q: q.poly(K.star_pts(1.0, 1.0, 1.35, 0.85, 4, 0)), GOLD, 0.62))
    s.box('gem', all=K.glowing(ramp('#2a7ad8', '#58b8ff', '#a6e6ff', '#ffffff'), v=0.7, t=t))
    s.box('belt', all=slab(GOLD, 0.5, 0.4, line=0.35, then=lambda q, f: q.shade(((q.x + q.y * 1.2) % 1.0) < 0.27, 0.5) if sides(f) else None))

    def buckle(q, f):
        if f == 'front':
            q.fill(q.rect(0.35, 0.3, q.w - 0.35, q.h - 0.3), VELVET, 0.25, 0)
            moon(q, 1.1, 0.88, 0.62, turn_=-10, drop=0, v=0.8)
            star4(q, 1.85, 0.75, 0.42, v=0.95)
    s.box('buckle', all=slab(GOLD, 0.62, 0.35, line=0.4, then=buckle))
    s.box('string', all=slab(BROWN, 0.6, 0.1))
    s.box('cork', all=slab(BROWN, 0.72, 0.2, 0.12))

    def glass(w, h, f):
        q = s.pic(w, h, seed=598)
        q.fill(q.all, ramp('#3a6a7a', '#7ab4c4', '#c4eaf2', '#ffffff'), 0.5 + 0.5 * np.exp(-((q.x + q.y * 0.5 - 0.75) / 0.25) ** 2), 0, 0.34)
        q._over(q.edge_all(), hexc('#d8f4ff'), 0.75)
        return q
    s.box('flask', all=glass)
    s.box('potion', all=K.glowing(ramp('#12a060', '#34e08a', '#9affc0', '#f0fff4'), v=0.62, t=t))
    s.cross('star', K.star_pic(s.pic(7, 7), 3.5, 3.5, 3.4, ramp('#ffb23c', '#ffe08a', '#fffbe6')))


# ───────────────────────────── Jeansy: washed indigo, orange thread, copper rivets, a turned-up hem ─────────────────────────────
INDIGO = ramp('#080f20', '#111c38', '#1c2f5a', '#2b4680', '#4163a6', '#6388c8', '#93b3e4', '#cfe0f8')
THREAD = '#f0a040'
COPPER = ramp('#4c1c08', '#8c3e14', '#cc7030', '#f4a860', '#ffe0b0')


def denim(p, m, v, folds, form, seed, fade=0.0):
    """Denim: a fine slanting weave, pale where it is worn (fade: a field)."""
    drape(p, m, INDIGO, v, folds, form + fade + (p.noise(0.9, seed + 8, 2, sy=2.2) - 0.5) * 0.10, seed=seed, weave=0.045, soft=0.12)


def jeans():
    more = leg_ring('hem', 9.6, 1.25, 0.43)
    more += on_foot(lambda: [box((-1.4, 1.0, 2.2), (2.75, 3.25, 0.4), 'back')], hide='legs') + on_foot(lambda: [box((-2.55, 0.25, -2.55), (1.25, 0.6, 0.5), 'coin')], hide='legs')
    more.append(part('rightLeg', (-0.9, 1.2, 2.75), box((-0.75, 0, -0.15), (1.5, 3.25, 0.4), 'cloth'), rot=[0, 0, 5], anim='dangle', rate=0.4, hide='legs'))
    more.append(chain('leftLeg', (2.5, 0.2, -1.5), 7, rot=(22, 0, -6)))
    return {'slot': 'pants', 'name': 'Jeansy', 'nameEn': 'Jeans', 'density': 4, 'parts': trousers(own=True) + more}


def chain(bone, at, n, rot=(0, 0, 0)):
    """A chain that hangs by its upper end: links lying and standing in turn (chain_tex paints it)."""
    return part(bone, at, *[box((-0.35, i * 0.62, -0.12), (0.7, 0.75, 0.25), 'link') if i % 2 == 0 else box((-0.12, i * 0.62, -0.35), (0.25, 0.75, 0.7), 'linkb') for i in range(n)], rot=list(rot), anim='dangle', rate=0.4, hide='legs')


def chain_tex(s, mat=STEEL):
    hole = lambda q, f: q.cut(q.rect(0.25, 0.25, q.w - 0.25, q.h - 0.25)) if min(q.w, q.h) > 0.6 else None  # noqa: E731
    s.box('link', all=slab(mat, 0.66, 0.2, then=hole))
    s.box('linkb', all=slab(mat, 0.60, 0.2, then=hole))


def leg_fade(p, thigh=0.24, knee=0.12):
    """Where trousers wear pale: the front of the thighs, the knees, the seat."""
    at = lambda cx, cy, rx, ry: np.exp(-((p.x - cx) / rx) ** 2 - ((p.y - cy) / ry) ** 2)  # noqa: E731
    return thigh * at(6.0, 2.9, 1.7, 2.2) + knee * at(6.0, 6.4, 1.5, 1.2) + thigh * 0.8 * at(14.0, 1.6, 1.6, 1.9)


def paint_jeans(s, t):
    def leg(n):
        p = s.pic(16, 12, wrap=True, seed=601 + n)
        denim(p, p.all, 0.40, leg_folds(1.35, 61 + n), limb_form(p, 1.1), 1, leg_fade(p))
        # whiskers: pale creases that run out of the crotch
        for y0, y1 in ((0.5, 1.5), (1.5, 2.9), (2.6, 4.1)):
            d, u = near(p, [(8.3, y0), (6.6, (y0 + y1) / 2 - 0.1), (4.8, y1)])
            p.shade((d < 0.16) & (u < 0.9), 1.14)
        # the side seam and the inner one, stitched twice
        seam(p, [(2.0, 0), (2.0, 12)], dark=0.55)
        for x in (1.55, 2.6):
            stitch(p, [(x, 0), (x, 12)], THREAD, 0.75, 0.5)
        seam(p, [(10.0, 0), (10.0, 12)], dark=0.6)
        # the front pocket: a bowed edge, a copper rivet at both ends
        bow = K.bez((4.0, 1.9), (5.6, 1.9), (6.3, -0.1), n=10)
        dark = p.poly([(2.4, -1)] + [(4.0, 1.9)] + bow + [(6.3, -1)]) & (p.x > 3.0)
        p.shade(dark, 0.72)
        seam(p, bow, dark=0.45)
        stitch(p, [(x, y + 0.42) for x, y in bow], THREAD, 0.7)
        for x, y in ((4.1, 1.55), (6.0, 0.35)):
            up(p, p.ell(x, y, 0.27), COPPER, 0.7, 0.2, drop=0.6)
        return p
    both(s, leg)
    h = s.pic(24, 3, wrap=True, seed=602)
    denim(h, h.all, 0.42, (), 0.0, 2)
    seam(h, [(8.0, 1.2), (8.0, 3)], dark=0.5)
    stitch(h, [(8.5, 1.3), (8.5, 3)], THREAD, 0.6)
    up(h, around(h, 0.0, 1.35), BROWN, 0.52, 0.35, tex=(h.noise(0.9, 3) - 0.5) * 0.2)
    for x in (1.0, 5.2, 10.8, 15.0, 20.0):       # belt loops
        up(h, h.rect(x - 0.35, -0.5, x + 0.35, 1.7), INDIGO, 0.5, 0.2)
    up(h, h.rect(7.0, -0.05, 9.0, 1.45) & ~h.rect(7.5, 0.35, 8.5, 1.05), GOLD, 0.66, 0.25)
    s.box('hips', ring=h)
    c = s.pic(16, 1.25, wrap=True, seed=603)
    # the hem turned up: the pale inner side, a red line in the selvedge
    drape(c, c.all, INDIGO, 0.76, [([(x, 0), (x + 0.2, 1.3)], 0.4, 0.16) for x in (1, 4.6, 7.8, 11, 14.2)], limb_form(c) * 0.8 - 0.08 * c.y, weave=0.05, seed=3)
    c.fill(c.rect(1.25, -1, 2.75, 3), WHITE, 0.6 + 0.5 * limb_form(c)[0, 0], 0)
    c.put(c.rect(1.9, -1, 2.15, 3), '#c8282e')
    s.limbs('hem', c, slab(INDIGO, 0.5), slab(INDIGO, 0.3))

    def cloth(q, f):
        if flat(f):
            q.put(q.all, SCARLET[3])
            for x, y in ((0.4, 0.6), (1.1, 1.2), (0.4, 1.8), (1.1, 2.4), (0.4, 3.0)):
                q.put(q.rect(x - 0.13, y - 0.13, x + 0.13, y + 0.13), '#ffffff')
            lit_by(q, q.all, [([(0.5, 0), (0.6, 3.2)], 0.3, 0.2), ([(1.1, 0.5), (1.0, 3.2)], 0.3, 0.16)], 0.08 - 0.05 * q.y)
    s.box('cloth', all=slab(SCARLET, 0.5, 0.15, then=cloth))
    chain_tex(s)

    def pocket(q, m):
        # a row of thread along its mouth, a wave across it
        q.shade(q.shrink(m, 1) & (np.hypot(q.x - 1.4, q.y - 1.6) < 1.1), 1.16)
        q.shade(m & (q.y < 0.5), 1.12)
        stitch(q, [(0.3, 0.55), (2.6, 0.55)], THREAD, 0.6)
        stitch(q, [(0.5, 1.4), (0.95, 1.8), (1.37, 1.4), (1.8, 1.8), (2.3, 1.4)], THREAD, 0.5, 0.4)
        q.shade(q.edge(m), 0.62)
    cut_out(lambda q: q.poly([(0, 0), (2.75, 0), (2.75, 2.4), (1.37, 3.25), (0, 2.4)]), INDIGO, 0.58, 0.25, pocket, tex=0.0)(s, 'back')
    s.box('coin', all=slab(INDIGO, 0.56, 0.2, then=lambda q, f: (stitch(q, [(0.1, 0.35), (1.2, 0.35)], THREAD, 0.5), up(q, q.ell(0.25, 0.3, 0.2), COPPER, 0.75, 0.15)) if f == 'front' else None))


# ───────────────────────────── Bojówki moro: camouflage, big bellows pockets, knee pads, bloused over the boot ─────────────────────────────
OLIVE = ('#8c8a58', '#566238', '#5d4229', '#20261a')
WEB = ramp('#10120c', '#1d2116', '#2e3423', '#454c34', '#636b4a', '#8c9470', '#c0c69e')


def camo_on(p, m, seed=0, cell=2.6):
    """Patches of four colours that lie over one another."""
    p.put(m, OLIVE[0])
    for i, (c, lim) in enumerate(((OLIVE[1], 0.46), (OLIVE[2], 0.60), (OLIVE[3], 0.68))):
        n = p.noise(cell - 0.4 * i, seed + 31 * i, 2, sx=1.35)
        p.put(m & (n > lim), c)


def camo_box(seed, then=None):
    def face(w, h, f):
        q = K.Pic(w, h, 4, seed=seed + len(f))
        camo_on(q, q.all, seed, 2.0)
        d = ndi.distance_transform_edt(np.pad(np.ones((q.H, q.W), bool), 1))[1:-1, 1:-1] / 4
        q.shade(d < 0.3, 0.62)
        q.shade((q.y < 0.3) & (d >= 0.25) | (q.y < 0.26), 1.25)
        q.shade(q.all * (0.25 if f == 'bottom' else 0.12 if f in ('left', 'right') else 0.0), 0.3)
        if then:
            then(q, f)
        return q
    return face


def camo():
    out = lambda sgn, d: (2.25 if sgn > 0 else -2.25 - d)  # noqa: E731
    more = legs(lambda b, g: part(b, (0, 0, 0), box((out(g, 1.0), 2.6, -1.75), (1.0, 3.25, 3.5), 'pocket', 0, g > 0), box((out(g, 1.25), 2.3, -1.9), (1.25, 1.25, 3.8), 'flap', 0, g > 0), hide='legs'))
    more += legs(lambda b, g: part(b, (0, 4.9, -2.4), box((-1.6, -1.5, -0.75), (3.2, 3.0, 0.9), 'pad'), box((-1.1, -0.9, -1.0), (2.2, 1.75, 0.4), 'padtop'), hide='legs'))
    more += leg_band('blouse', 9.25, 1.5, 0.375) + leg_ring('strap', 5.0, 0.5, 0.38)
    return {'slot': 'pants', 'name': 'Bojówki moro', 'nameEn': 'Camo cargo', 'density': 4, 'parts': trousers(own=True) + more}


def paint_camo(s, t):
    def leg(n):
        p = s.pic(16, 12, wrap=True, seed=611 + n)
        camo_on(p, p.all, 3)
        lit_by(p, p.all, leg_folds(1.25, 71 + n), limb_form(p, 1.2), seed=2)
        seam(p, [(2.0, 0), (2.0, 9)], dark=0.6)
        seam(p, [(10.0, 0), (10.0, 9)], dark=0.6)
        seam(p, [(4.0, 1.7), (6.2, -0.1)], dark=0.45)
        po = p.rect(12.6, 1.0, 15.4, 3.8)
        p.shade(p.shift(po, 0, 2) & ~po, 0.55)
        p.shade(p.edge(po), 0.55)
        p.shade(p.rect(12.8, 1.9, 15.2, 2.15), 0.55)
        # laced shut over the boot
        drape(p, around(p, 10.75, 12.1), WEB, 0.32, (), limb_form(p), seed=4)
        return p
    both(s, leg)
    h = s.pic(24, 3, wrap=True, seed=612)
    camo_on(h, h.all, 5)
    up(h, around(h, 0.0, 1.5), WEB, 0.50, 0.3)
    h.shade(around(h, 0.5, 0.75) | around(h, 1.0, 1.25), 0.72)
    up(h, h.rect(6.9, -0.1, 9.1, 1.6), IRON, 0.62, 0.3, line=0.4)
    s.box('hips', ring=h)

    def pocket(q, f):
        if f in ('left', 'right'):
            for x in (1.1, 2.4):
                seam(q, [(x, 0.5), (x, 3.2)], dark=0.55)
    s.box('pocket', all=camo_box(5, pocket))

    def flap(q, f):
        if f in ('left', 'right'):
            stitch(q, [(0.3, 0.95), (3.6, 0.95)], '#b8b080', 0.6)
            up(q, q.ell(1.9, 0.6, 0.3), WEB, 0.2, 0.2, line=0.4)
    s.box('flap', all=camo_box(9, flap))

    def pad(q, f):
        if f == 'front':
            for x in (0.35, 2.85):
                up(q, q.ell(x, 0.5, 0.2), STEEL, 0.6, 0.15)
                up(q, q.ell(x, 2.5, 0.2), STEEL, 0.6, 0.15)
    s.box('pad', all=slab(INK, 0.5, 0.45, line=0.45, then=pad))
    s.box('padtop', all=slab(INK, 0.66, 0.35, line=0.35, then=lambda q, f: [q.put(q.rect(0.3, y, 1.9, y + 0.25), INK[1]) for y in (0.45, 0.95)] and None if f == 'front' else None))
    st = s.pic(16, 0.5, wrap=True, seed=613)
    up(st, st.all, INK, 0.5, 0.2, drop=0)
    s.limbs('strap', st)

    def blouse(q, f):
        if sides(f):
            r = np.random.RandomState(len(f))
            lit_by(q, q.all, [([(x, 1.5), (x + r.uniform(-0.3, 0.3), 0.2)], 0.3, 0.26) for x in np.arange(0.4, q.w, 0.9)], 0.16 - 0.24 * q.y / q.h, soft=0.02)
    s.box('blouse', all=camo_box(13, blouse))


# ───────────────────────────── Dresy: grey marl, black knees, an orange cord ─────────────────────────────
MARL = ramp('#22242c', '#363a45', '#505562', '#6e7482', '#8f96a4', '#b2b8c5', '#d6dae3', '#f4f6fa')


def joggers():
    more = leg_ring('cuff', 10.1, 1.5, 0.40, hide=None)
    for sgn in (-1, 1):
        more.append(part('body', (sgn * 0.55, 11.4, -2.6), box((-0.2, 0, -0.2), (0.4, 2.75 + 0.5 * sgn, 0.4), 'cord'), box((-0.25, 2.75 + 0.5 * sgn, -0.25), (0.5, 0.75, 0.5), 'aglet'), anim='dangle', rate=0.4, phase=1.0 + sgn, hide='legs'))
    more += legs(lambda b, g: part(b, (g * 2.4, 2.2, -0.9), box((-0.15, 0, -0.2), (0.3, 1.25, 0.4), 'pull'), anim='dangle', rate=0.4, hide='legs'))
    more += on_foot(lambda: [box((-2.6, 3.4, 0.2), (0.4, 1.5, 1.5), 'badge')], hide='legs')
    return {'slot': 'pants', 'name': 'Dresy', 'nameEn': 'Joggers', 'density': 4, 'parts': trousers(own=True) + more}


def paint_joggers(s, t):
    def leg(n):
        p = s.pic(16, 12, wrap=True, seed=621 + n)
        folds, form = leg_folds(1.35, 81 + n), limb_form(p, 1.2)
        marl = (p.noise(0.42, 3, 1, sy=0.7) - 0.5) * 0.20
        drape(p, p.all, MARL, 0.52, folds, form + marl, seed=1)
        # a black panel down the side that cuts across the knee like a blade, sewn with a bright cord
        side = p.poly([(0.7, -1), (3.0, -1), (3.9, 2.6), (7.6, 6.4), (5.6, 7.6), (4.0, 9.4), (3.4, 12.5), (0.7, 12.5)])
        drape(p, side, INK, 0.50, folds, form * 0.8, seed=2, gloss=0.2)
        p.shade(p.grow(side, 1) & ~side, 0.66)
        p.fill(p.edge(side), ORANGE, 0.60 + form, 0)
        # the slanted pocket with its zip, a back pocket
        up(p, p.poly([(1.5, 1.2), (2.2, 1.2), (2.2, 4.0), (1.5, 4.0)]), INK, 0.2, 0.15, drop=0)
        p.fill(p.rect(1.75, 1.3, 2.0, 3.9) & (np.floor(p.y * 4) % 2 == 0), STEEL, 0.7, 0)
        seam(p, [(12.8, 1.6), (15.2, 1.6)], dark=0.4)
        return p
    both(s, leg)
    h = s.pic(24, 3, wrap=True, seed=622)
    ribs(h, h.all, MARL, 0.48)
    h.shade(around(h, 1.4, 1.65), 0.55)
    s.box('hips', ring=h)
    c = s.pic(16, 1.4, wrap=True, seed=623)
    ribs(c, c.all, INK, 0.54, form=limb_form(c) * 0.6 + 0.08 - 0.1 * c.y)
    ribs(c, c.rect(-1, 0.5, 17, 0.75), ORANGE, 0.62, form=limb_form(c) * 0.6)
    s.limbs('cuff', c, slab(INK, 0.4), slab(INK, 0.2))
    s.box('cord', all=slab(ORANGE, 0.62, 0.15))
    s.box('aglet', all=slab(STEEL, 0.62, 0.2))
    s.box('badge', all=slab(ORANGE, 0.58, 0.25, line=0.3, then=lambda q, f: hammer(q, 0.75, 0.75, 1.15, 0, head=WHITE, wood=WHITE, line=0.0, v=0.8) if f in ('left', 'right') else None))
    s.box('pull', all=slab(ORANGE, 0.62, 0.15))


# ───────────────────────────── Nogawice rycerza: plates over mail, a winged knee, straps behind ─────────────────────────────
def knightlegs():
    out = lambda sgn, d, x=2.1: (x if sgn > 0 else -x - d)  # noqa: E731
    more = legs(lambda b, g: part(b, (0, 0, 0), box((-2.0, 0.5, -3.0), (4.0, 4.0, 0.9), 'thigh'), box((out(g, 0.75), 0.9, -1.75), (0.75, 3.25, 3.25), 'side', 0, g > 0), hide='legs'))
    more += legs(lambda b, g: part(b, (0, 5.6, -2.5), box((-1.9, -1.25, -1.0), (3.8, 2.5, 1.2), 'knee'), box((-0.75, -0.9, -1.4), (1.5, 1.75, 0.6), 'boss'), rot=[-5, 0, 0], hide='legs'))
    more += legs(lambda b, g: part(b, (0, 0, 0), box((out(g, 0.6, 2.25), 4.25, -2.5), (0.6, 2.75, 3.0), 'fan', 0, g > 0), box((-1.75, 7.1, -2.9), (3.5, 4.0, 0.75), 'shin'), box((-0.4, 7.4, -3.15), (0.8, 3.5, 0.4), 'ridge'), hide='legs'))
    more += on_foot(lambda: [box((-1.8, 0, -0.35), (3.6, 1.25, 0.6), 'lame')], at=(0, 3.9, -2.85), rot=[-8, 0, 0], hide='legs')
    return {'slot': 'pants', 'name': 'Nogawice rycerza', 'nameEn': 'Knight greaves', 'density': 4, 'parts': trousers() + more}


def paint_knightlegs(s, t):
    p = s.pic(16, 12, wrap=True, seed=631)
    mail(p, p.all, form=limb_form(p))
    # the shin's plate closes behind the calf; straps over the mail of the thigh
    g_ = around(p, 6.9, 11.5)
    up(p, g_, STEEL, 0.50, 0.45, line=0.35, tex=gleam(p, 5.6, 0.8, 0.2) + gleam(p, 15.2, 0.9, 0.2) + limb_form(p) * 0.8)
    seam(p, [(14, 7.1), (14, 11.2)], dark=0.4, light=1.4)
    for y in (6.8, 11.0):
        up(p, around(p, y, y + 0.55), GOLD, 0.6, 0.25)
    for y in (1.5, 3.4, 8.1, 9.8):
        up(p, p.rect(9.2, y, 16.6, y + 0.75), BROWN, 0.5, 0.3, line=0.3)
        up(p, p.rect(13.1, y - 0.13, 14.6, y + 0.88) & ~p.rect(13.5, y + 0.2, 14.2, y + 0.55), GOLD, 0.66, 0.2)
    s.limbs('leg', p)
    h = s.pic(24, 3, wrap=True, seed=632)
    mail(h, h.all)
    up(h, around(h, 0.0, 1.4), BROWN, 0.5, 0.35)
    s.box('hips', ring=h)
    s.box('thigh', all=rimmed(seed=3, low=0.4, high=0.4, gloss=0.3, then=lambda q, f: (seam(q, [(q.w / 2, 0.5), (q.w / 2, 3.4)], dark=0.6, light=1.4), [up(q, q.ell(x, y, 0.24), GOLD, 0.7, 0.2) for x in (0.45, 3.55) for y in (0.8, 3.2)]) if f == 'front' else None))
    s.box('side', all=rimmed(seed=4, low=0.4, high=0.4, gloss=0.22))
    s.box('lame', all=rimmed(seed=8, low=0.35, gloss=0.25, v=0.52))
    s.box('knee', all=rimmed(seed=5, low=0.35, high=0.35, gloss=0.3, v=0.56))
    s.box('boss', all=slab(GOLD, 0.62, 0.6, line=0.4, amp=0.6, then=lambda q, f: seam(q, [(0.75, 0.2), (0.75, 1.6)], dark=0.6, light=1.5) if f == 'front' else None))

    def fan(q, f):
        if f in ('left', 'right'):
            q.cut(~q.poly([(0.0, 0.0), (0.9, 0.35), (1.5, 0.0), (2.1, 0.35), (3.0, 0.0), (2.8, 1.4), (3.0, 2.75), (2.1, 2.4), (1.5, 2.75), (0.9, 2.4), (0.0, 2.75), (0.2, 1.4)]))
            for x, y in ((0.5, 0.4), (1.5, 0.2), (2.5, 0.4), (0.5, 2.4), (1.5, 2.6), (2.5, 2.4)):
                seam(q, [(1.5, 1.38), (x, y)], dark=0.6, light=1.3)
            up(q, q.ell(1.5, 1.38, 0.62), GOLD, 0.66, 0.4, line=0.3)
        elif f not in ('front', 'back'):
            q.cut(q.all)
    s.box('fan', all=slab(STEEL, 0.58, 0.3, line=0.35, gloss=0.2, then=fan))
    s.box('shin', all=rimmed(seed=6, low=0.4, high=0.0, gloss=0.3, v=0.54))
    s.box('ridge', all=slab(GOLD, 0.6, 0.3, line=0.3))


# ───────────────────────────── Spodnie samuraja: a laced apron over patterned blue silk, splints on the shins ─────────────────────────────
def samurailegs():
    more = legs(lambda b, g: part(b, (0, 0.2, -2.55), box((-2.0, 0, -0.5), (4.0, 1.75, 0.75), 'row'), box((-2.1, 1.6, -0.6), (4.2, 1.75, 0.75), 'row'), box((-2.2, 3.2, -0.7), (4.4, 1.75, 0.75), 'row'), rot=[-3, 0, 0], anim='dangle', rate=0.12, hide='legs'))
    more += leg_band('blouse', 5.0, 1.5, 0.5) + legs(lambda b, g: part(b, (0, 0, 0), box((-1.6, 5.6, -3.0), (3.2, 1.75, 0.75), 'kneeg'), box((-1.75, 7.25, -2.85), (3.5, 4.0, 0.6), 'shin'), hide='legs'))
    more += on_foot(lambda: [box((-0.35, 0, -0.35), (0.7, 2.75, 0.7), 'tassel')], at=(-2.5, 6.0, -0.6), anim='dangle', rate=0.5, hide='legs')
    return {'slot': 'pants', 'name': 'Spodnie samuraja', 'nameEn': 'Samurai trousers', 'density': 4, 'parts': trousers() + more}


def lozenges(p, m, col, v=0.5, size=1.5, form=0.0):
    """A woven pattern of lozenges with a dot in each."""
    a, b = ((p.x + p.y) / size) % 1, ((p.x - p.y) / size) % 1
    p.fill(m & ((a < 0.17) | (b < 0.17)), col, v + form, 0)
    p.fill(m & (np.abs(a - 0.585) < 0.13) & (np.abs(b - 0.585) < 0.13), col, v + 0.2 + form, 0)


def paint_samurailegs(s, t):
    p = s.pic(16, 12, wrap=True, seed=641)
    form = limb_form(p, 1.2)
    folds = [([(x, -0.3), (x + 0.3, 3), (x - 0.1, 6.4)], 0.5, 0.3) for x in (1.0, 3.0, 5.0, 7.2, 11.6, 13.4, 15.2)]
    drape(p, p.all, NAVY, 0.52, folds, form, seed=1)
    lozenges(p, p.y < 6.3, AZURE, 0.42, 2.0, form)
    lit_by(p, p.y < 6.3, folds, seed=1, amp=0.7)
    # the shin: splints of black lacquer sewn on cloth, gold ends, cords tied behind
    drape(p, p.y > 6.3, NAVY, 0.36, (), form, seed=2)
    for x in np.arange(0.1, 16, 1.6):
        up(p, p.rect(x, 6.9, x + 1.2, 11.3), LACQUER, 0.44, 0.35, line=0.3, tex=gleam(p, x + 0.6 + 9 * 0.05, 0.3, 0.05, 0.25) + form * 0.6)
        p.fill(p.rect(x, 10.6, x + 1.2, 11.3) & p.rect(x + 0.2, 10.8, x + 1.0, 11.1), GOLD, 0.7 + form, 0)
    for y in (7.7, 9.6):
        up(p, around(p, y, y + 0.5), SCARLET, 0.58, 0.25, tex=form)
        up(p, p.ell(14, y + 0.25, 0.55, 0.42), SCARLET, 0.7, 0.3)
        for sgn in (-1, 1):
            up(p, p.line([(14, y + 0.3), (14 + sgn * 0.8, y + 1.3)], 0.34), SCARLET, 0.6, 0.2)
    s.limbs('leg', p)
    h = s.pic(24, 3, wrap=True, seed=642)
    drape(h, h.all, NAVY, 0.5, seed=3)
    up(h, around(h, 0.0, 1.5), CREAM, 0.6, 0.35)
    s.box('hips', ring=h)

    def row(w, hh, f):
        if not sides(f):
            return slab(LACQUER, 0.42, 0.3, gloss=0.3)(w, hh, f)
        q = s.pic(w, hh, seed=643)
        laced(q, q.all, 0.0, hh, form=FACE[f] + 0.02)
        up(q, q.rect(-1, -1, 0.25, 9) | q.rect(w - 0.25, -1, 99, 9), GOLD, 0.6, 0.15, drop=0)
        return q
    s.box('row', all=row)
    s.box('tassel', all=slab(SCARLET, 0.6, 0.25, then=lambda q, f: (up(q, q.rect(-1, 0.75, 9, 1.1), GOLD, 0.66, 0.2), q.shade((np.floor(q.x * 4) % 2 == 0) & (q.y > 1.1), 0.62)) if sides(f) else None))

    def blouse(q, f):
        if sides(f):
            lozenges(q, q.all, AZURE, 0.42, 2.0, FACE[f])
            lit_by(q, q.all, [([(x, 1.5), (x + 0.1, 0.1)], 0.32, 0.26) for x in np.arange(0.5, q.w, 1.0)], 0.12 - 0.2 * q.y / q.h, soft=0.02)
    s.box('blouse', all=slab(NAVY, 0.54, 0.2, then=blouse))

    def kneeg(q, m):
        six = q.poly([(1.6, 0.35), (2.2, 0.6), (2.2, 1.15), (1.6, 1.4), (1.0, 1.15), (1.0, 0.6)])
        up(q, m & ~q.shrink(m, 1), GOLD, 0.62, 0.2, drop=0)
        up(q, six, GOLD, 0.68, 0.3)
    cut_out(lambda q: q.poly([(0.5, 0), (2.7, 0), (3.2, 0.9), (2.7, 1.75), (0.5, 1.75), (0, 0.9)]), SCARLET, 0.5, 0.3, kneeg, rim=GOLD)(s, 'kneeg')

    def shin(q, f):
        if f == 'front':
            for x in (0.0, 1.17, 2.33, 3.5):
                q.shade(q.rect(x - 0.13, 0, x + 0.13, 9), 0.4)
            for x in (0.58, 1.75, 2.92):
                q.fill(q.rect(x - 0.13, 0.3, x + 0.13, 3.3), LACQUER, 0.8, 0)
                up(q, q.ell(x, 0.6, 0.26), GOLD, 0.7, 0.2)
            up(q, q.rect(-1, 3.4, 99, 9), GOLD, 0.62, 0.25)
            up(q, q.rect(-1, 1.5, 99, 2.0), SCARLET, 0.6, 0.25)
    s.box('shin', all=slab(LACQUER, 0.42, 0.35, line=0.3, gloss=0.2, then=shin))


# ───────────────────────────── Cyber spodnie: plates on carbon weave, a lamp in each knee, a holster ─────────────────────────────
def cyberpants():
    out = lambda sgn, d, x=2.1: (x if sgn > 0 else -x - d)  # noqa: E731
    more = legs(lambda b, g: part(b, (0, 0, 0), box((out(g, 0.9), 0.75, -1.75), (0.9, 4.0, 3.5), 'side', 0, g > 0), box((-1.6, 1.0, -2.85), (3.2, 2.75, 0.6), 'thigh', 0, g > 0), hide='legs'))
    more += legs(lambda b, g: part(b, (0, 5.7, -2.5), box((-1.75, -1.4, -0.9), (3.5, 2.75, 1.1), 'knee'), rot=[-5, 0, 0], hide='legs')) + legs(lambda b, g: part(b, (0, 5.7, -3.5), box((-0.75, -0.75, -0.15), (1.5, 1.5, 0.3), 'lamp'), rot=[-5, 0, 0], glow=True, anim='pulse', phase=g + 1.0, hide='legs'))
    more += legs(lambda b, g: part(b, (0, 0, 0), box((-1.75, 7.4, -2.95), (3.5, 3.75, 0.75), 'shin'), box((-0.75, 7.25, 2.2), (1.5, 3.5, 0.75), 'calf'), hide='legs'))
    more += leg_band('band', 4.0, 0.75, 0.625) + leg_band('line', 4.25, 0.25, 0.75, glow=True)
    more.append(part('rightLeg', (0, 0, 0), box((-4.0, 1.75, -1.25), (1.0, 3.75, 2.0), 'holster'), box((-3.9, 0.75, -0.9), (0.8, 1.25, 1.25), 'grip'), hide='legs'))
    base = trousers()
    return {'slot': 'pants', 'name': 'Cyber spodnie', 'nameEn': 'Cyber trousers', 'density': 4, 'frames': 6, 'fps': 7, 'parts': base + more + lit(base[1:] + [p for p in more if p['boxes'][0]['tex'] == 'shin'][:2])}


def paint_cyberpants(s, t):
    p = s.pic(16, 12, wrap=True, seed=651)
    form = limb_form(p, 1.1)
    hexes(p, p.all, form=form)
    for y, h in ((0.6, 3.0), (7.2, 4.2)):
        up(p, p.poly([(0.4, y), (3.6, y), (3.6, y + h - 0.8), (2.8, y + h), (1.2, y + h), (0.4, y + h - 0.8)]), CARBON, 0.46, 0.4, line=0.4, tex=gleam(p, 2.4, 0.6, 0.2, 0.16))
        up(p, p.poly([(12.5, y + 0.2), (15.5, y + 0.2), (15.2, y + h), (12.8, y + h)]), CARBON, 0.44, 0.4, line=0.4, tex=gleam(p, 14.4, 0.6, 0.2, 0.16))
    # light down the outer side, round the knee and to the heel
    for pts in ([(2, 4.6), (2, 5.6), (3.4, 6.6), (3.4, 9.6), (2.0, 10.6), (2.0, 12.1)], [(14.0, 4.4), (14.0, 6.9)]):
        d, at = near(p, pts)
        p.put(d < 0.36, '#04060a')
        p.light(d < 0.16, NEON, current(t, at), halo=0.7)
    s.limbs('leg', p)
    h = s.pic(24, 3, wrap=True, seed=652)
    hexes(h, h.all)
    up(h, around(h, 0.0, 1.5), CARBON, 0.44, 0.3, line=0.4)
    s.box('hips', ring=h)

    def slots(q, f):
        if f in ('left', 'right'):
            q.cut(q.poly([(-0.1, 4.1), (-0.1, 3.2), (0.9, 4.1)]) | q.poly([(3.6, 4.1), (3.6, 3.2), (2.6, 4.1)]))
            for i in range(3):
                q.put(q.poly([(0.7, 0.7 + i * 0.8), (2.8, 0.5 + i * 0.8), (2.8, 0.85 + i * 0.8), (0.7, 1.05 + i * 0.8)]), '#04060a')
    s.box('side', all=slab(CARBON, 0.52, 0.4, line=0.4, gloss=0.2, then=slots))
    s.box('thigh', all=slab(CARBON, 0.54, 0.4, line=0.4, gloss=0.28, then=lambda q, f: (seam(q, [(1.6, 0), (1.6, 2.75)], 0.3, dark=0.25, light=1.4), [up(q, q.ell(x, y, 0.2), CARBON, 0.8, 0.15) for x in (0.45, 2.75) for y in (0.45, 2.3)]) if f == 'front' else None))

    def knee(q, f):
        if f == 'front':
            r = np.hypot(q.x - 1.75, q.y - 1.4)
            up(q, r < 1.2, CARBON, 0.72, 0.3, line=0.3)
            q.fill(r < 0.95, CARBON, 0.06, 0)
            for x in (0.35, 3.15):
                q.put(q.rect(x - 0.13, 0.5, x + 0.13, 2.2), '#04060a')
    s.box('knee', all=slab(CARBON, 0.56, 0.5, line=0.45, gloss=0.2, then=knee))
    s.box('lamp', front=K.glowing(NEON, v=0.55, t=t))

    def shin(q, f):
        if f == 'front':
            up(q, q.poly([(0.9, -1), (2.6, -1), (2.6, 2.7), (1.75, 3.4), (0.9, 2.7)]), CARBON, 0.66, 0.3, line=0.35)
            d, at = near(q, [(1.75, 0.3), (1.75, 2.6)])
            q.put(d < 0.36, '#04060a')
            q.light(d < 0.2, NEON, current(t, at), halo=0.7)
            for y in (0.7, 1.4, 2.1):
                for x in (0.2, 2.95):
                    q.put(q.rect(x, y, x + 0.36, y + 0.3), '#04060a')
    s.box('shin', all=slab(CARBON, 0.52, 0.4, line=0.4, gloss=0.2, then=shin))
    s.box('calf', all=slab(CARBON, 0.5, 0.35, line=0.4, then=lambda q, f: [q.put(q.rect(0.3, y, 1.2, y + 0.3), '#04060a') for y in (0.6, 1.3, 2.0, 2.7)] and None if f == 'back' else None))
    s.box('band', all=slab(CARBON, 0.44, 0.3, line=0.4))
    s.box('line', all=lambda w, hh, f: (lambda q: q.light(q.all, NEON, current(t, q.x / (w * 2))))(s.pic(w, hh)) if sides(f) else None)
    s.box('holster', all=slab(INK, 0.5, 0.35, line=0.4, then=lambda q, f: (up(q, q.rect(-1, 1.0, 9, 1.5), INK, 0.66, 0.2), up(q, q.rect(q.w / 2 - 0.3, 0.9, q.w / 2 + 0.3, 1.6), STEEL, 0.66, 0.2)) if sides(f) else None))
    s.box('grip', all=slab(CARBON, 0.66, 0.3, line=0.4))


# ───────────────────────────── shoes: how they are built ─────────────────────────────
def shoe(high, grow=None, tex='shoe'):
    """The shell of both shoes, `high` up the leg: a ring (outside, front, inside, back) painted with foot()."""
    grow = W.SHOE_GROW if grow is None else grow
    return [part(b, (0, 0, 0), box((-2, 12 - high, -2), (4, high, 4), tex, round(grow + g, 3), sgn > 0)) for b, sgn, g in LEGS]


def on_foot(make, hide='feet', **more):
    """Pieces of a shoe: make(sgn) → boxes given for the right foot (x −: outside); the left one is its mirror."""
    out = []
    for b, sgn, g in LEGS:
        bs = [bx if sgn < 0 else {**bx, 'origin': [-(bx['origin'][0] + bx['size'][0]), *bx['origin'][1:]], 'mirror': True, 'inflate': bx['inflate'] + g} for bx in make()]
        m = {k: (v(sgn) if callable(v) else v) for k, v in more.items()}
        at = m.pop('at', (0, 0, 0))
        if 'rot' in m:
            m['rot'] = [m['rot'][0], m['rot'][1] * (1 if sgn < 0 else -1), m['rot'][2] * (1 if sgn < 0 else -1)]
        out.append(part(b, (at[0] if sgn < 0 else -at[0], at[1], at[2]), *bs, hide=hide, **m))
    return out


def toe_boxes(sole='sole', toe='toe', wide=4.75, long=4.25, thick=1.25, back=2.75):
    """A sole that stands out all round, and a rounded toe in two steps."""
    return [box((-wide / 2, 12.25 - thick, -long), (wide, thick, long + back), sole), box((-wide / 2 + 0.25, 10.0, -long + 0.25), (wide - 0.5, 1.25 + 1.0 - thick + 0.0, 2.0), toe), box((-wide / 2 + 0.5, 9.25, -long + 1.0), (wide - 1.0, 0.75, 1.0), toe + 'top')]


def laces(rows, mat_tex='lace', wide=2.5, y0=6.5, step=0.75, z=-2.95, lean=0.0):
    return [box((-wide / 2, round(y0 + i * step, 3), round(z - lean * i, 3)), (wide, 0.25, 0.5), mat_tex) for i in range(rows)]


# ───────────────────────────── Trampki: red canvas, white rubber, a round patch ─────────────────────────────
RUBBER = ramp('#6c7488', '#98a0b2', '#c0c6d4', '#dde1ea', '#f1f3f8', '#ffffff')


def sneakers():
    more = on_foot(lambda: toe_boxes(thick=1.5)) + on_foot(lambda: [box((-1.0, 5.0, -3.0), (2.0, 4.25, 0.6), 'tongue')] + laces(5, y0=5.75, step=0.75, z=-3.15, lean=0.06))
    more += on_foot(lambda: [box((-0.6, 5.5, 2.35), (1.2, 5.25, 0.4), 'heel')]) + on_foot(lambda: [box((-0.9, -0.2, -0.3), (1.8, 0.4, 0.4), 'lace'), box((-1.3, 0.1, -0.25), (0.4, 1.4, 0.3), 'end'), box((0.9, 0.1, -0.25), (0.4, 1.1, 0.3), 'end')], at=(0, 5.4, -3.3), anim='dangle', rate=0.4)
    return {'slot': 'shoes', 'name': 'Trampki', 'nameEn': 'Sneakers', 'density': 4, 'parts': shoe(6.75) + more}


def paint_sneakers(s, t):
    p = s.pic(16, 6.75, wrap=True, seed=701)
    f_ = [([(4.2, 5.2), (2.4, 4.0), (0.6, 4.2)], 0.45, 0.26), ([(4.0, 3.6), (2.2, 2.6), (0.2, 2.9)], 0.45, 0.22), ([(8.4, 5.0), (10.0, 4.0), (11.6, 4.3)], 0.45, 0.24)]
    drape(p, p.all, SCARLET, 0.52, f_, limb_form(p, 1.0) - 0.01 * p.y, seed=1, weave=0.05)
    # the opening in front, eyelets down both sides
    p.fill(p.rect(5.0, -1, 7.0, 5.2), SCARLET, 0.12, 0)
    for x in (4.55, 7.45):
        up(p, p.rect(x - 0.4, -1, x + 0.4, 5.2), SCARLET, 0.6, 0.25)
        for y in np.arange(0.6, 5, 0.75):
            up(p, p.ell(x, y, 0.24), STEEL, 0.75, 0.2, drop=0.3)
    stitch(p, [(3.9, 0.3), (3.9, 5.2)], '#ffe0d8', 0.7)
    stitch(p, [(8.1, 0.3), (8.1, 5.2)], '#ffe0d8', 0.7)
    up(p, around(p, -1, 0.45), WHITE, 0.62, 0.25)
    # the patch on the ankle, with a bolt
    up(p, p.ell(2.0, 2.6, 1.35), WHITE, 0.66, 0.3)
    up(p, p.ell(2.0, 2.6, 1.0), NAVY, 0.5, 0.2, drop=0)
    bolt(p, 2.0, 2.6, 1.7, GOLD, 0.7, drop=0.2)
    up(p, around(p, 5.1, 7), RUBBER, 0.66, 0.35)
    p.fill(around(p, 5.75, 6.0), SCARLET, 0.62, 0)
    s.box('shoe', ring=p, bottom=slab(RUBBER, 0.5), top=slab(WHITE, 0.6))

    def sole(q, f):
        if sides(f):
            q.fill(q.rect(-1, 0.5, 99, 0.75), SCARLET, 0.62 + FACE[f], 0)
            q.shade((np.floor(q.x * 4) % 3 == 0) & (q.y > q.h - 0.26), 0.5)
        elif f == 'top':
            stitch(q, [(0.13, 7), (0.13, 0.13), (4.6, 0.13), (4.6, 7)], '#aab0c0', 0.75)
    s.box('sole', all=slab(RUBBER, 0.62, 0.35, then=sole))
    s.box('toe', all=slab(RUBBER, 0.68, 0.45, gloss=0.10, then=lambda q, f: [q.shade(q.rect(-1, y, 99, y + 0.25), 0.82) for y in (0.45, 0.95)] and None if f == 'front' else None))
    s.box('toetop', all=slab(RUBBER, 0.72, 0.4))
    s.box('tongue', all=slab(SCARLET, 0.62, 0.3, then=lambda q, f: up(q, q.rect(-1, -1, 9, 0.6), WHITE, 0.68, 0.2) if sides(f) else None))
    s.box('lace', all=slab(WHITE, 0.74, 0.12))
    s.box('end', all=slab(WHITE, 0.72, 0.12))
    s.box('heel', all=slab(WHITE, 0.66, 0.2, then=lambda q, f: q.fill(q.rect(0.45, -1, 0.75, 9), SCARLET, 0.6, 0) if f == 'back' else None))


# ───────────────────────────── Glany: tall black boots, polished, a sole like a tractor's, yellow laces ─────────────────────────────
POLISH = ramp('#050507', '#0c0c10', '#16161c', '#24242c', '#383842', '#565664', '#8a8a9c', '#d6d6e4')
YOLK = ramp('#6a3c04', '#a86a08', '#e0a014', '#ffcc34', '#ffe884', '#fffad6')


def boots():
    more = on_foot(lambda: toe_boxes(thick=1.75, long=4.5, wide=5.0, back=3.0)) + on_foot(lambda: [box((-1.1, 5.0, -3.0), (2.2, 4.25, 0.6), 'tongue')] + laces(5, y0=5.7, step=0.7, z=-3.2, wide=2.75))
    more += on_foot(lambda: [box((-0.4, 3.75, 2.35), (0.8, 1.75, 0.5), 'loop'), box((-2.5, 9.4, 1.0), (5.0, 1.25, 1.75), 'heel')]) + leg_band('collar', 4.75, 1.0, 0.75)
    return {'slot': 'shoes', 'name': 'Glany', 'nameEn': 'Combat boots', 'density': 4, 'parts': shoe(7.5) + more}


def paint_boots(s, t):
    p = s.pic(16, 9.5, wrap=True, seed=711)
    f_ = [([(4.4, 7.0), (2.6, 5.7), (0.4, 5.9)], 0.45, 0.34), ([(4.2, 5.6), (2.4, 4.5), (0.0, 4.6)], 0.45, 0.32), ([(8.2, 7.0), (10, 5.8), (11.8, 6.0)], 0.45, 0.32)]
    drape(p, p.all, POLISH, 0.38, f_, limb_form(p, 1.0), seed=1, gloss=0.7, soft=0.16)
    # polish: a long light down the shaft
    for x in (1.2, 15.2):
        d = np.abs(p.x - x - 0.08 * p.y)
        p.fill((d < 0.2) & (p.y > 1.6) & (p.y < 5.0), POLISH, 0.86, 0)
    # the heel piece and the toe piece are sewn on, yellow thread round the sole
    for m in (p.poly([(11.6, 10), (11.9, 6.6), (14, 5.9), (16.1, 6.6), (16.4, 10)]), p.poly([(-0.4, 10), (0, 6.6), (0.4, 6.8), (1.4, 8.2), (2.4, 10)])):
        up(p, m, POLISH, 0.44, 0.4, line=0.3)
    stitch(p, [(12.2, 6.95), (14, 6.3), (15.8, 6.95)], '#e8b838', 0.6)
    p.fill(p.rect(4.9, -1, 7.1, 7.2), POLISH, 0.08, 0)
    for x in (4.45, 7.55):
        up(p, p.rect(x - 0.45, -1, x + 0.45, 7.4), POLISH, 0.5, 0.25, line=0.2)
        for y in np.arange(1.2, 7, 0.7):
            up(p, p.ell(x, y, 0.22), STEEL, 0.72, 0.2, drop=0.3)
    # (painted two pixels taller than it is worn: the upper edge goes under the collar)
    cut = s.pic(16, 7.5, wrap=True)
    cut.rgb, cut.a, cut.g = p.rgb[8:], p.a[8:], p.g[8:]
    s.box('shoe', ring=cut, bottom=slab(POLISH, 0.3), top=slab(POLISH, 0.3))

    def sole(q, f):
        if sides(f):
            q.fill(q.rect(-1, -1, 99, 0.5), POLISH, 0.62 + FACE[f], 0)
            q.fill(q.rect(-1, 0.25, 99, 0.5) & (np.floor(q.x * 4) % 3 != 0), YOLK, 0.6 + FACE[f], 0)
            lug = (np.floor(q.x * 2) % 3 == 2) & (q.y > 1.0)
            q.fill(q.rect(-1, 0.75, 99, 1.0), POLISH, 0.12, 0)
            q.cut(lug & (q.y > q.h - 0.55))
            q.shade(lug, 0.35)
    s.box('sole', all=slab(POLISH, 0.34, 0.25, then=sole))
    s.box('toe', all=slab(POLISH, 0.44, 0.55, gloss=0.4, sheen=0.24))
    s.box('toetop', all=slab(POLISH, 0.60, 0.45, gloss=0.35))
    s.box('tongue', all=slab(POLISH, 0.44, 0.3))
    s.box('lace', all=slab(YOLK, 0.64, 0.12))
    s.box('loop', all=slab(YOLK, 0.6, 0.15, then=lambda q, f: q.fill(q.rect(0.25, 0.5, 0.55, 1.4), POLISH, 0.1, 0) if f == 'back' else None))
    s.box('heel', all=slab(POLISH, 0.48, 0.45, gloss=0.2, line=0.3))
    s.box('collar', all=slab(POLISH, 0.5, 0.45, gloss=0.15, then=lambda q, f: [seam(q, [(x, 0.1), (x, 0.9)], dark=0.5, light=1.25) for x in np.arange(1.1, q.w - 0.4, 1.1)] and None if sides(f) else (q.fill(q.rect(0.75, 0.75, q.w - 0.75, q.h - 0.75), POLISH, 0.05, 0) if f == 'top' else None)))


# ───────────────────────────── Złote buty: beaten gold, a ruby on the strap, a sole of pearl ─────────────────────────────
RUBY = ramp('#3e0208', '#7c0612', '#c4101e', '#f5402e', '#ff8a7a', '#ffe0d6')


def goldshoes():
    more = on_foot(lambda: toe_boxes(thick=1.5)) + on_foot(lambda: [box((-1.25, 4.5, -3.05), (2.5, 4.75, 0.6), 'tongue'), box((-2.6, 6.6, -3.3), (5.2, 1.5, 1.5), 'strap'), box((-0.75, 6.5, -3.75), (1.5, 1.6, 0.75), 'set')])
    more += on_foot(lambda: [box((-0.5, -0.5, -0.3), (1.0, 1.0, 0.6), 'gem')], at=(0, 7.3, -3.75), rot=[0, 0, 45], glow=True, anim='pulse')
    # little crowns' points round the ankle
    more += leg_band('rim', 4.75, 1.0, 0.75) + on_foot(lambda: [box((-0.25 + x, 3.9, z), (0.5, 1.0, 0.5), 'point') for x, z in ((-2.4, -2.5), (-2.4, 0.0), (-2.4, 2.0), (1.9, -2.5), (1.9, 2.0), (-0.25, 2.0))])
    more += [glint('rightLeg', (-2.6, 6.2, -2.4), 0.3, 1.5, 0.34, hide='feet'), glint('leftLeg', (2.4, 9.6, -3.9), 1.9, 1.2, 0.36, hide='feet')]
    return {'slot': 'shoes', 'name': 'Złote buty', 'nameEn': 'Golden shoes', 'density': 4, 'parts': shoe(7.25) + more}


def paint_goldshoes(s, t):
    p = s.pic(16, 7.25, wrap=True, seed=721)
    f_ = [([(4.2, 5.6), (2.4, 4.4), (0.6, 4.6)], 0.4, 0.26), ([(8.4, 5.2), (10.0, 4.4), (11.6, 4.6)], 0.4, 0.26)]
    drape(p, p.all, GOLD, 0.48, f_, limb_form(p, 1.1) + gleam(p, 2.4, 0.7, 0.2, 0.18) + gleam(p, 13.6, 0.8, 0.2, 0.18), seed=1, gloss=0.5)
    # a wing engraved on the outside, a row of beads over the sole
    for i, (x1, y1) in enumerate(((0.5, 1.7), (0.3, 2.7), (0.7, 3.7), (1.4, 4.5))):
        m = p.poly(K.feather_shape((3.5, 3.9 - i * 0.12), (x1, y1), 1.05, bend=-0.12)[0])
        up(p, m, GOLD, 0.74 - 0.03 * i, 0.3, line=0.45, drop=0.6)
    up(p, p.ell(3.4, 3.9, 0.5), RUBY, 0.6, 0.35, line=0.3)
    up(p, around(p, 5.6, 8), GOLD, 0.6, 0.3)
    for x in np.arange(0.5, 16, 1.0):
        up(p, p.ell(x, 6.2, 0.32), WHITE, 0.72, 0.25, drop=0.5)
    s.box('shoe', ring=p, bottom=slab(GOLD, 0.4), top=slab(GOLD, 0.5))
    gold = slab(GOLD, 0.56, 0.45, line=0.3, gloss=0.28, sheen=0.12)
    s.box('sole', all=slab(WHITE, 0.62, 0.35, then=lambda q, f: (up(q, q.rect(-1, -1, 99, 0.5), GOLD, 0.62, 0.2), q.fill(q.rect(-1, 1.0, 99, 1.25), GOLD, 0.5 + FACE[f], 0)) if sides(f) else None))
    s.box('toe', all=gold)
    s.box('toetop', all=gold)
    s.box('tongue', all=slab(GOLD, 0.62, 0.35, line=0.3, gloss=0.2))
    s.box('strap', all=slab(RUBY, 0.34, 0.3, line=0.35, then=lambda q, f: (up(q, q.rect(-1, -1, 99, 0.3), GOLD, 0.66, 0.2), up(q, q.rect(-1, 1.2, 99, 9), GOLD, 0.6, 0.2)) if sides(f) else None))
    s.box('set', all=slab(GOLD, 0.62, 0.4, line=0.4))
    s.box('gem', all=K.glowing(RUBY, v=0.55, t=t))
    s.box('rim', all=slab(GOLD, 0.6, 0.35, line=0.3, gloss=0.2, then=lambda q, f: [K.gem_pic(q, q.ell(x, 0.5, 0.3), AZURE if i % 2 else RUBY, 0.6) for i, x in enumerate(np.arange(0.75, q.w, 1.33))] and None if sides(f) else (q.fill(q.rect(0.75, 0.75, q.w - 0.75, q.h - 0.75), RUBY, 0.1, 0) if f == 'top' else None)))
    s.box('point', all=slab(GOLD, 0.68, 0.25, line=0.2))
    s.cross('star', K.star_pic(s.pic(7, 7), 3.5, 3.5, 3.4, ramp('#ffcf5a', '#ffeeb0', '#ffffff')))


# ───────────────────────────── Cyber buty: armoured, a sole of light, vents at the heel ─────────────────────────────
def cyberboots():
    more = on_foot(lambda: [box((-2.5, 10.5, -4.5), (5.0, 1.0, 7.5), 'sole'), box((-2.4, 11.5, -4.25), (4.8, 0.75, 7.0), 'under'), box((-2.25, 9.0, -4.25), (4.5, 1.5, 2.25), 'toe'), box((-1.5, 8.25, -3.4), (3.0, 0.75, 1.25), 'toetop'),
                                    box((-1.75, 4.25, -3.15), (3.5, 3.75, 0.9), 'shin'), box((-3.1, 6.0, -1.25), (0.75, 2.5, 2.5), 'disc'), box((-1.25, 6.0, 2.25), (2.5, 4.25, 1.0), 'back')])
    more += on_foot(lambda: [box((-2.55, 10.85, -4.55), (5.1, 0.25, 7.6), 'line'), box((-0.25, 4.75, -3.25), (0.5, 2.5, 0.25), 'bar')], glow=True) + on_foot(lambda: [box((-3.2, 6.75, -0.5), (0.25, 1.0, 1.0), 'lamp')], glow=True, anim='pulse')
    more += leg_band('collar', 3.5, 1.0, 0.875)
    base = shoe(8.5, 0.42)
    return {'slot': 'shoes', 'name': 'Cyber buty', 'nameEn': 'Cyber boots', 'density': 4, 'frames': 6, 'fps': 7, 'parts': base + more + lit(base)}


def paint_cyberboots(s, t):
    p = s.pic(16, 8.5, wrap=True, seed=731)
    form = limb_form(p, 1.0)
    hexes(p, p.all, form=form)
    for x0, x1 in ((0.3, 3.7), (8.3, 11.7), (12.4, 15.6)):
        up(p, p.poly([(x0, 0.9), (x1, 0.9), (x1, 5.2), (x1 - 0.8, 6.2), (x0 + 0.8, 6.2), (x0, 5.2)]), CARBON, 0.48, 0.4, line=0.4, tex=gleam(p, (x0 + x1) / 2 + 1.0, 0.6, 0.2, 0.18) + form * 0.6)
    for pts in ([(4.0, 0.6), (4.0, 5.6), (3.0, 7.0)], [(8.0, 0.6), (8.0, 5.6), (9.0, 7.0)], [(12.1, 1.0), (12.1, 6.6)], [(15.9, 1.0), (15.9, 6.6)]):
        d, at = near(p, pts)
        p.put(d < 0.3, '#04060a')
        p.light(d < 0.14, NEON, current(t, at), halo=0.6)
    s.box('shoe', ring=p, bottom=slab(CARBON, 0.2), top=slab(CARBON, 0.3))
    s.box('sole', all=slab(CARBON, 0.46, 0.3, line=0.4))
    s.box('under', all=slab(CARBON, 0.26, 0.2, then=lambda q, f: q.shade(np.floor(q.x * 2) % 3 == 0, 0.4) if sides(f) else None))
    s.box('toe', all=slab(CARBON, 0.56, 0.5, line=0.4, gloss=0.28, sheen=0.14, then=lambda q, f: (seam(q, [(1.1, 0), (1.1, 1.5)], dark=0.4), seam(q, [(3.4, 0), (3.4, 1.5)], dark=0.4)) if f == 'front' else None))
    s.box('toetop', all=slab(CARBON, 0.62, 0.4, line=0.35, gloss=0.2))
    s.box('shin', all=slab(CARBON, 0.52, 0.45, line=0.4, gloss=0.24, then=lambda q, f: (q.put(q.rect(1.35, 0.35, 2.15, 3.15), '#04060a'), [up(q, q.ell(x, y, 0.2), CARBON, 0.8, 0.15) for x in (0.5, 3.0) for y in (0.5, 3.2)]) if f == 'front' else None))
    s.box('bar', all=lambda w, h, f: (lambda q: q.light(q.all, NEON, current(t, q.y / h)))(s.pic(w, h)))
    s.box('line', all=lambda w, h, f: (lambda q: q.light(q.all, NEON, current(t, (q.x if f in ('front', 'back') else q.x + 5) / 14)))(s.pic(w, h)) if sides(f) else None)
    s.box('disc', all=slab(CARBON, 0.56, 0.4, line=0.4, then=lambda q, f: (q.cut(np.abs(q.x - 1.25) + np.abs(q.y - 1.25) > 1.75), q.fill(q.ell(1.25, 1.25, 0.75), CARBON, 0.06, 0)) if f in ('left', 'right') else None))
    s.box('lamp', all=K.glowing(NEON, v=0.6, t=t))
    s.box('back', all=slab(CARBON, 0.5, 0.4, line=0.4, then=lambda q, f: [q.put(q.rect(0.45, y, 2.05, y + 0.36), '#04060a') for y in (0.6, 1.4, 2.2, 3.0)] and None if f == 'back' else None))
    s.box('collar', all=slab(CARBON, 0.6, 0.4, line=0.4, gloss=0.16, then=lambda q, f: q.fill(q.rect(0.75, 0.75, q.w - 0.75, q.h - 0.75), CARBON, 0.04, 0) if f == 'top' else None))


# ───────────────────────────── Buty rycerza: pointed sabatons of overlapping plates, golden spurs ─────────────────────────────
def knightboots():
    more = on_foot(lambda: [box((-2.4, 11.4, -4.0), (4.8, 0.85, 6.75), 'sole'), box((-2.25, 9.4, -3.6), (4.5, 2.0, 1.75), 'lame'), box((-1.75, 10.1, -4.9), (3.5, 1.9, 1.5), 'lameb'), box((-1.1, 10.75, -6.0), (2.2, 1.4, 1.25), 'lamec'), box((-0.5, 11.25, -6.9), (1.0, 0.9, 1.0), 'tip'),
                                    box((-3.0, 7.0, -1.25), (0.75, 2.25, 2.5), 'disc'), box((-0.4, 9.75, 2.3), (0.8, 0.75, 1.75), 'spur')])
    more += on_foot(lambda: [box((0.0, -1.5, -1.5), (0.0, 3.0, 3.0), 'wheel')], at=(0, 10.1, 4.6), hide='feet')
    more += on_foot(lambda: [box((-1.5, 4.0, -3.0), (3.0, 4.75, 0.75), 'shin'), box((-0.4, 4.25, -3.25), (0.8, 4.25, 0.4), 'ridge')]) + leg_band('cuff', 3.0, 1.25, 0.875)
    return {'slot': 'shoes', 'name': 'Buty rycerza', 'nameEn': 'Knight sabatons', 'density': 4, 'parts': shoe(8.75) + more}


def paint_knightboots(s, t):
    p = s.pic(16, 8.75, wrap=True, seed=741)
    form = limb_form(p, 1.0)
    p.fill(p.all, STEEL, 0.2)
    for i, y in enumerate((-0.4, 2.0, 3.7, 5.2, 6.7)):
        h = 2.9 if i == 0 else 1.95
        up(p, around(p, y, y + h), STEEL, 0.50 - 0.02 * i, 0.45, line=0.35, tex=gleam(p, 6.4, 0.8, 0.2) + gleam(p, 1.6, 0.7, 0.2) + gleam(p, 14.4, 0.9, 0.2) + form * 0.8, drop=0.7)
        if i:
            up(p, around(p, y, y + 0.3), GOLD, 0.62, 0.2, drop=0.4)
    for y in (0.9,):
        up(p, p.rect(9.0, y, 16.8, y + 0.8), BROWN, 0.5, 0.3, line=0.3)
        up(p, p.rect(1.4, y - 0.1, 2.6, y + 0.9) & ~p.rect(1.75, y + 0.2, 2.25, y + 0.6), GOLD, 0.66, 0.2)
    s.box('shoe', ring=p, bottom=slab(IRON, 0.3), top=slab(IRON, 0.3))
    s.box('sole', all=slab(BROWN, 0.42, 0.25, line=0.4))
    for k_, v in (('lame', 0.56), ('lameb', 0.54), ('lamec', 0.52)):
        s.box(k_, all=slab(STEEL, v, 0.5, line=0.4, gloss=0.26, sheen=0.12, then=lambda q, f: up(q, q.rect(q.w - 0.4, -1, 99, 99) if f == 'right' else q.rect(-1, -1, 0.4, 99) if f == 'left' else q.rect(-1, q.h - 0.4, 99, 99), GOLD, 0.62, 0.2) if f in ('top', 'left', 'right') else None))
    s.box('tip', all=slab(GOLD, 0.62, 0.4, line=0.35))
    s.box('disc', all=slab(STEEL, 0.6, 0.35, line=0.4, then=lambda q, f: (q.cut(np.hypot(q.x - 1.25, (q.y - 1.12) * 1.1) > 1.36), up(q, q.ell(1.25, 1.12, 0.6), GOLD, 0.68, 0.4, line=0.3)) if f in ('left', 'right') else None))
    s.box('spur', all=slab(GOLD, 0.58, 0.3, line=0.35))
    w = s.pic(3, 3, seed=742)
    m = w.poly(K.star_pts(1.5, 1.5, 1.45, 0.7, 8)) & ~w.ell(1.5, 1.5, 0.3)
    up(w, m, GOLD, 0.66, 0.35, line=0.4, drop=0)
    s.pane('wheel', w)
    s.box('shin', all=rimmed(seed=7, low=0.0, high=0.0, gloss=0.3, v=0.56))
    s.box('ridge', all=slab(GOLD, 0.62, 0.3, line=0.3))
    s.box('cuff', all=rimmed(seed=8, low=0.4, high=0.4, gloss=0.2, then=lambda q, f: q.fill(q.rect(0.75, 0.75, q.w - 0.75, q.h - 0.75), IRON, 0.1, 0) if f == 'top' else None))


# ───────────────────────────── Złote bransolety: a pharaoh's cuffs, stones in rows, a chain to a ring ─────────────────────────────
LAPIS = ramp('#04103c', '#0a2272', '#1440b0', '#2e68e0', '#78a4ff', '#dce8ff')
TURQ = ramp('#033a3c', '#077074', '#14aca6', '#4ce0d0', '#b2fbee', '#ffffff')


def hand_ring(tex, y0, y1, grow=0.52, hide=None, **more):
    """A glove or a bracelet: a ring round each arm from y0 to y1 as one sees it (the end of the hand is 10)."""
    return arm_ring(tex, round(y0 + grow, 3), round(y1 - y0 - 2 * grow, 3), grow, hide=hide, **more)


def goldbracelets():
    more = hand_ring('band', 3.75, 7.75, 0.52) + arm_band('rim', 3.5, 0.75, 0.75) + arm_band('rimb', 7.25, 0.75, 0.75)
    more += on_arm(lambda x, w, sgn: [box((x - 0.95 if sgn < 0 else x + w + 0.2, 4.5, -1.25), (0.75, 2.5, 2.5), 'sun')]) + on_arm(lambda x, w, sgn: [box((x + w / 2 - 1.25, 4.5, -2.95), (2.5, 2.5, 0.75), 'sunf')])
    more += on_arm(lambda x, w, sgn: [box((x - 1.08 if sgn < 0 else x + w + 0.83, 5.25, -0.5), (0.25, 1.0, 1.0), 'gem'), box((x + w / 2 - 0.5, 5.25, -3.08), (1.0, 1.0, 0.25), 'gem')], glow=True, anim='pulse')
    more += on_arm(lambda x, w, sgn: [box((x + w / 2 - 0.25, 8.0, -2.65), (0.5, 1.25, 0.4), 'chain')]) + arm_band('ring', 9.0, 0.5, 0.375)
    more += [glint('rightArm', (-3.6, 4.2, -2.6), 0.2, 1.6, 0.36, arms='wide', hide='chest'), glint('rightArm', (-2.6, 4.2, -2.6), 0.2, 1.6, 0.36, arms='slim', hide='chest'), glint('leftArm', (3.4, 7.2, -2.7), 1.7, 1.2, 0.36, arms='wide', hide='chest'), glint('leftArm', (2.4, 7.2, -2.7), 1.7, 1.2, 0.36, arms='slim', hide='chest')]
    return {'slot': 'hands', 'name': 'Złote bransolety', 'nameEn': 'Gold bracelets', 'density': 4, 'parts': more}


def paint_goldbracelets(s, t):
    p = s.pic(16, 2.96, wrap=True, seed=751)
    up(p, p.all, GOLD, 0.56, 0.3, tex=limb_form(p) + gleam(p, 6.6, 0.6, 0.2, 0.2), drop=0)
    # rows of cut stones: lapis, turquoise, ruby
    for i, x in enumerate(np.arange(0.5, 16, 1.0)):
        mat = (LAPIS, TURQ, LAPIS, RUBY)[i % 4]
        m = p.rect(x - 0.36, 0.55, x + 0.36, 2.4)
        p.shade(p.grow(m, 1) & ~m, 0.5)
        up(p, m, mat, 0.55 + limb_form(p)[0, int(x * 4)], 0.3, drop=0)
        p.fill(p.rect(x - 0.36, 0.55, x - 0.1, 1.05), mat, 0.9, 0)
        p.shade(p.rect(x - 0.36, 1.35, x + 0.36, 1.6), 0.55)
    s.limbs('band', p, slab(GOLD, 0.5), slab(GOLD, 0.4))
    beads = lambda q, f: [up(q, q.ell(x, 0.38, 0.26), GOLD, 0.8, 0.2, drop=0.5) for x in np.arange(0.5, q.w, 0.83)] and None if sides(f) else None  # noqa: E731
    s.box('rim', all=slab(GOLD, 0.56, 0.35, line=0.35, gloss=0.2, then=beads))
    s.box('rimb', all=slab(GOLD, 0.54, 0.35, line=0.35, gloss=0.2, then=beads))

    def sun(q, m):
        up(q, q.ell(1.25, 1.25, 0.86), GOLD, 0.30, 0.25, drop=0)

    for k_ in ('sun', 'sunf'):
        def face(w, h, f, k_=k_):
            if (k_ == 'sun') == (f in ('left', 'right')) and sides(f):
                q = s.pic(w, h, seed=752)
                m = q.poly([(0.7, 0), (1.8, 0), (2.5, 0.7), (2.5, 1.8), (1.8, 2.5), (0.7, 2.5), (0, 1.8), (0, 0.7)])
                up(q, m, GOLD, 0.68, 0.35, drop=0, line=0.3)
                sun(q, m)
                return q
            q = slab(GOLD, 0.5, 0.15)(w, h, f)
            mid = (q.x > 0.4) & (q.x < q.w - 0.4) if q.w > 1 else (q.y > 0.4) & (q.y < q.h - 0.4)
            q.a[~mid] = 0
            return q
        s.box(k_, all=face)
    s.box('gem', all=K.glowing(RUBY, v=0.6, t=t))
    s.box('chain', all=slab(GOLD, 0.6, 0.15, then=lambda q, f: q.shade(np.floor(q.y * 4) % 2 == 1, 0.55) if sides(f) else None))
    s.box('ring', all=slab(GOLD, 0.62, 0.2, gloss=0.2))
    s.cross('star', K.star_pic(s.pic(7, 7), 3.5, 3.5, 3.4, ramp('#ffcf5a', '#ffeeb0', '#ffffff')))


# ───────────────────────────── Cyber rękawice: plates, lit knuckles, a screen of light over the left wrist ─────────────────────────────
def cybergauntlets():
    base = hand_ring('glove', 2.5, 10.4, 0.52)
    more = arm_band('cuff', 2.75, 1.5, 1.0, same=True) + arm_band('cuffb', 6.5, 0.75, 0.875, same=True) + arm_band('line', 3.5, 0.25, 1.05, same=True, glow=True)
    more += on_arm(lambda x, w, sgn: [box((x - 1.15 if sgn < 0 else x + w + 0.4, 3.75, -1.5), (0.75, 4.25, 3.0), 'plate'), box((x + w / 2 - 1.5, 7.4, -2.95), (3.0, 1.5, 0.75), 'back')]) + on_arm(lambda x, w, sgn: [box((x + w / 2 - 1.4 + i * 1.0, 8.9, -3.1), (0.8, 1.0, 1.0), 'knuckle') for i in range(3)])
    more += on_arm(lambda x, w, sgn: [box((x + w / 2 - 1.15 + i * 1.0, 9.15, -3.2), (0.3, 0.5, 0.25), 'spot') for i in range(3)], glow=True)
    # the screen: a sheet of light that hangs over the left forearm
    more += on_arm(lambda x, w, sgn: [box((x + w + 1.75, 2.0, -3.25), (0.0, 4.5, 6.0), 'screen')], only='L', glow=True, anim='shimmer') + on_arm(lambda x, w, sgn: [box((x + w + 1.0, 4.25, -0.4), (0.75, 0.6, 0.8), 'beam')], only='L')
    return {'slot': 'hands', 'name': 'Cyber rękawice', 'nameEn': 'Cyber gauntlets', 'density': 4, 'frames': 6, 'fps': 7, 'parts': base + more + lit(base)}


def paint_cybergauntlets(s, t):
    p = s.pic(16, 6.86, wrap=True, seed=761)
    form = limb_form(p, 1.0)
    hexes(p, p.all, form=form)
    for x0, x1 in ((4.4, 7.6), (12.4, 15.6)):
        up(p, p.poly([(x0, 1.4), (x1, 1.4), (x1, 3.4), (x1 - 0.6, 4.0), (x0 + 0.6, 4.0), (x0, 3.4)]), CARBON, 0.52, 0.35, line=0.4, tex=gleam(p, (x0 + x1) / 2 + 0.6, 0.5, 0.2, 0.18) + form * 0.6)
    for pts in ([(4.05, 1.2), (4.05, 4.3), (4.7, 5.0), (4.7, 6.9)], [(7.95, 1.2), (7.95, 4.3), (7.3, 5.0), (7.3, 6.9)], [(12.0, 1.2), (12.0, 6.9)], [(14.0, 4.2), (14.0, 6.9)]):
        d, at = near(p, pts)
        p.put(d < 0.3, '#04060a')
        p.light(d < 0.14, NEON, current(t, at), halo=0.6)
    s.limbs('glove', p, slab(CARBON, 0.3), slab(CARBON, 0.3))
    s.box('cuff', all=slab(CARBON, 0.56, 0.45, line=0.4, gloss=0.24, sheen=0.1))
    s.box('cuffb', all=slab(CARBON, 0.6, 0.35, line=0.4, gloss=0.16))
    s.box('line', all=lambda w, h, f: (lambda q: q.light(q.all, NEON, current(t, (q.x + (0 if f in ('front', 'back') else w)) / (w * 2))))(s.pic(w, h)) if sides(f) else None)

    def plate_(q, f):
        if f in ('left', 'right'):
            q.cut(q.poly([(-0.1, -0.1), (0.8, -0.1), (-0.1, 0.8)]) | q.poly([(3.1, 4.3), (2.1, 4.3), (3.1, 3.3)]))
            up(q, q.poly([(0.6, 1.0), (2.4, 1.0), (2.4, 2.8), (1.9, 3.4), (0.6, 3.4)]), CARBON, 0.36, 0.25, line=0.3)
            for y in (1.4, 2.0, 2.6):
                q.put(q.rect(0.9, y, 2.1, y + 0.28), '#04060a')
    s.box('plate', all=slab(CARBON, 0.56, 0.4, line=0.45, gloss=0.2, then=plate_))
    s.box('back', all=slab(CARBON, 0.62, 0.4, line=0.4, gloss=0.2))
    s.box('knuckle', all=slab(CARBON, 0.62, 0.3, line=0.4))
    s.box('spot', all=K.glowing(NEON, v=0.62, t=t))
    s.box('beam', all=slab(CARBON, 0.6, 0.25, line=0.3))
    q = s.pic(6, 4.5, seed=762)
    q.light(q.all, NEON, 0.12 + 0.05 * (np.floor(q.y * 4) % 2), alpha=0.34)
    q.light(q.edge_all() | q.rect(0, 0, 6, 0.75), NEON, 0.5, alpha=0.85)
    q.light(q.rect(0.25, 0.25, 1.5, 0.5) | q.rect(5.25, 0.25, 5.75, 0.5), NEON, 0.95)
    r = np.hypot(q.x - 1.75, q.y - 2.6)
    a_ = (np.arctan2(q.y - 2.6, q.x - 1.75) / math.tau - t) % 1
    q.light((r < 1.3) & (r > 1.05), NEON, 0.6)
    q.light(r < 1.05, NEON, 0.2 + 0.6 * a_ ** 3, alpha=0.25 + 0.55 * a_ ** 3)
    for i, v in enumerate((0.8, 0.5, 0.65, 0.35)):
        ln = 1.9 * (0.55 + 0.45 * math.sin(math.tau * (t + i * 0.27))) * v + 0.5
        q.light(q.rect(3.6, 1.25 + i * 0.75, 3.6 + ln, 1.65 + i * 0.75), HOTPINK if i == 1 else NEON, 0.7)
    s.pane('screen', q)


# ───────────────────────────── Rękawice rycerza: a flared cuff, plates like a lobster's tail, spiked knuckles ─────────────────────────────
def knightgauntlets():
    base = hand_ring('glove', 4.75, 10.4, 0.52)
    more = arm_band('flare', 2.25, 1.25, 1.25, same=True) + arm_band('flareb', 3.5, 1.0, 1.0, same=True) + arm_band('flarec', 4.5, 1.0, 0.75)
    more += on_arm(lambda x, w, sgn: [box((x + w / 2 - 1.75, 6.25, -3.0), (3.5, 2.25, 0.75), 'hand'), box((x - 0.9 if sgn < 0 else x + w + 0.15, 5.75, -1.5), (0.75, 3.0, 3.0), 'side'), box((x + w / 2 - 0.5, 6.6, -3.3), (1.0, 1.5, 0.5), 'boss')])
    more += [part(b, (x + w / 2 + (i - 1) * 1.1, 8.9, -2.75), box((-0.45, -0.4, -0.75), (0.9, 0.9, 1.0), 'knuckle'), box((-0.2, -0.15, -1.25), (0.4, 0.4, 0.6), 'stud'), arms=arms, hide='chest', rot=[14, 0, 0]) for b, arms, x, w, e, m in ARMS for i in range(3)]
    return {'slot': 'hands', 'name': 'Rękawice rycerza', 'nameEn': 'Knight gauntlets', 'density': 4, 'parts': base + more}


def paint_knightgauntlets(s, t):
    p = s.pic(16, 4.61, wrap=True, seed=771)
    form = limb_form(p, 1.0)
    p.fill(p.all, STEEL, 0.18)
    for i, y in enumerate((-0.5, 0.75, 1.75, 2.75, 3.75)):
        up(p, around(p, y, y + 1.25), STEEL, 0.52, 0.4, line=0.35, tex=gleam(p, 6.2, 0.7, 0.2) + gleam(p, 14.2, 0.8, 0.2) + form * 0.8, drop=0.7)
        if i:
            for x in (4.4, 7.6, 12.4, 15.6):
                up(p, p.ell(x, y + 0.5, 0.2), GOLD, 0.7, 0.2, drop=0.4)
    # the palm is leather
    K.hide(p, p.rect(8.4, 1.0, 11.6, 6), BROWN, 0.5, 4)
    s.limbs('glove', p, slab(STEEL, 0.4), slab(BROWN, 0.4))
    dark = lambda q, f: q.fill(q.rect(0.6, 0.6, q.w - 0.6, q.h - 0.6), BROWN, 0.12, 0) if f == 'top' else None  # noqa: E731
    s.box('flare', all=rimmed(seed=9, low=0.0, high=0.5, gloss=0.3, dots=False, then=dark))
    s.box('flareb', all=rimmed(seed=10, low=0.0, gloss=0.26, then=lambda q, f: [up(q, q.poly([(x, 0.15), (x + 0.4, 0.5), (x, 0.85), (x - 0.4, 0.5)]), GOLD, 0.68, 0.25) for x in np.arange(1.0, q.w, 2.0)] and None if sides(f) else None))
    s.box('flarec', all=rimmed(seed=11, low=0.4, gloss=0.2))
    s.box('hand', all=rimmed(seed=12, low=0.35, high=0.35, gloss=0.3, v=0.58))
    s.box('side', all=rimmed(seed=13, low=0.35, high=0.35, gloss=0.2, v=0.54))
    s.box('boss', all=slab(AZURE, 0.52, 0.4, line=0.35, gloss=0.3, then=lambda q, f: up(q, q.all & ~q.rect(0.25, 0.25, 0.75, 1.25), GOLD, 0.66, 0.15) if f == 'front' else None))
    s.box('knuckle', all=slab(STEEL, 0.62, 0.35, line=0.4))
    s.box('stud', all=slab(GOLD, 0.68, 0.2, line=0.3))


# ═════════════════════════════ new outfits ═════════════════════════════
# ───────────────────────────── a ninja's: night-black cloth, crimson cord, dark steel ─────────────────────────────
NIGHT = ramp('#06070c', '#0d0f18', '#151926', '#1f2536', '#2d354c', '#43506e', '#6a7a9c')
CRIMSON = ramp('#26040a', '#4c0812', '#7c0e1c', '#ae1826', '#dc2c36', '#fa5c58', '#ffb0a4')


def shuriken(p, cx, cy, r, mat=STEEL, v=0.6, deg=20, hole=True):
    """A throwing star: four blades, each ground on one side."""
    pts = []
    for i in range(4):
        a = math.radians(deg + i * 90)
        pts += [(cx + math.cos(a) * r, cy + math.sin(a) * r), (cx + math.cos(a + 0.42) * r * 0.42, cy + math.sin(a + 0.42) * r * 0.42), (cx + math.cos(a + 1.05) * r * 0.36, cy + math.sin(a + 1.05) * r * 0.36)]
    m = p.poly(pts)
    up(p, m, mat, v, 0.35, line=0.35)
    for i in range(4):
        a = math.radians(deg + i * 90)
        p.fill(p.line([(cx, cy), (cx + math.cos(a) * r * 0.94, cy + math.sin(a) * r * 0.94)], 0.22) & m, mat, 0.92, 0)
    if hole:
        p.fill(p.ell(cx, cy, max(0.2, r * 0.15)), mat, 0.02, 0)
    return m


def binding(p, y0, y1, mat, v=0.5, form=0.0, step=0.9, lean=0.5):
    """Strips of cloth wound round a limb, one over the other."""
    n = int((y1 - y0) / step) + 1
    for i in range(n):
        y = y0 + i * step
        wave_ = y + lean * np.sin(p.x / p.w * math.tau + i * 2.1) * 0.5
        m = (p.y > wave_) & (p.y < wave_ + step * 1.15) & (p.y > y0) & (p.y < y1)
        up(p, m, mat, v, 0.3, tex=form + (p.noise(0.8, i + 3, 1) - 0.5) * 0.12, drop=0.55)


def ninja():
    more = [body(box((-4.0, -1.0, -3.75), (8.0, 2.25, 1.5), 'cowlf'), box((-5.0, -1.5, -2.75), (2.0, 2.5, 5.5), 'cowls'), box((3.0, -1.5, -2.75), (2.0, 2.5, 5.5), 'cowls'), box((-3.75, -1.5, 2.25), (7.5, 2.75, 1.75), 'cowlb')),
            part('body', (0, 1.1, -3.0), box((-3.25, 0, -0.35), (6.5, 3.0, 0.5), 'bib'), rot=[-4, 0, 0], hide='chest'),
            body(box((-4, 8.4, -2), (8, 1.1, 4), 'obi', 0.68)), body(box((1.5, 7.9, -3.2), (1.75, 1.75, 0.9), 'knot')),
            part('body', (2.1, 9.4, -2.9), box((-0.6, 0, -0.2), (1.2, 5.0, 0.4), 'end'), rot=[0, 0, 7], anim='dangle', rate=0.3, hide='legs'), part('body', (2.8, 9.4, -2.9), box((-0.6, 0, -0.2), (1.2, 3.75, 0.4), 'endb'), rot=[0, 0, -9], anim='dangle', rate=0.3, phase=1.3, hide='legs'),
            part('body', (0, 0, 0), box((-4.0, 9.3, -3.2), (2.5, 2.25, 0.9), 'pouch'), *[box((-3.75 + i * 0.75, 7.75, -3.0), (0.4, 1.75, 0.4), 'grip') for i in range(3)], *[box((-3.9 + i * 0.75, 7.1, -2.95), (0.7, 0.7, 0.25), 'eye') for i in range(3)], hide='legs')]
    # two long ends of the scarf blow behind
    for sgn in (-1, 1):
        more.append(part('body', (sgn * 2.2, 0.2, 3.7), box((-1.1, 0, -0.15), (2.2, 9.0, 0.3), 'tail', 0, sgn > 0), rot=[26 + 5 * sgn, 0, -sgn * 15 - 3], anim='dangle', rate=0.7, phase=1.0 + sgn, hide='chest'))
    more += cap('plate', -2.1, [(0.75, 0.75, -0.5, 1.5), (1.0, 1.0, 0.8, 1.75), (0.75, 0.75, 2.3, 1.5, 0)], 9)
    more += leg_ring('skirt', -0.4, 3.75, 0.60)
    return {'slot': 'shirt', 'name': 'Strój ninja', 'nameEn': 'Ninja garb', 'density': 4, 'parts': shell() + more}


def lamina(rim=CRIMSON, v=0.42, seed=1):
    """A plate of black lacquer with a crimson cord along its edge and two studs."""
    def then(q, f):
        if sides(f):
            up(q, q.rect(-1, q.h - 0.45, 99, 99), rim, 0.58, 0.25, drop=0.5)
            q.shade(q.rect(-1, q.h - 0.45, 99, 99) & (np.floor(q.x * 4) % 3 == 0), 0.55)
            for x in (0.6, q.w - 0.6):
                up(q, q.ell(x, 0.55, 0.24), STEEL, 0.62, 0.2)
    return slab(LACQUER, v, 0.4, line=0.35, gloss=0.3, sheen=0.1, seed=seed, then=then)


def paint_ninja(s, t):
    p = s.pic(24, 12, wrap=True, seed=801)
    # mail shows in the opening; the jacket is crossed over it, its edge crimson
    folds, form = body_folds(1.2, 91, 8.4), torso_form(p, 1.2)
    drape(p, p.all, NIGHT, 0.46, folds, form, seed=1)
    over = p.poly([(3.6, -1), (6.2, -1), (12.6, 7.4), (12.6, 12.5), (3.6, 12.5)])
    vee = p.poly([(5.6, -1), (10.4, -1), (8.6, 3.4)])
    mail(p, vee, STEEL, 0.40)
    under = p.poly([(12.6, -1), (9.9, -1), (7.6, 3.9), (12.6, 9)])
    drape(p, under, NIGHT, 0.42, folds, form, seed=2)
    up(p, p.poly([(9.7, -1), (10.7, -1), (8.4, 4.0), (7.7, 3.3)]), CRIMSON, 0.54, 0.3)
    p.shade(p.shift(over, 2, 1) & ~over & under, 0.55)
    drape(p, over, NIGHT, 0.50, folds, form, seed=3)
    up(p, p.poly([(5.4, -1), (6.6, -1), (12.8, 7.2), (12.8, 8.4)]), CRIMSON, 0.56, 0.35)
    # on the back a crimson disc with a throwing star
    up(p, p.ell(20, 4.9, 3.0), CRIMSON, 0.52, 0.35, tex=0.06 * (5 - p.y), line=0.4)
    shuriken(p, 20, 4.9, 2.7, NIGHT, 0.34, 20)
    s.box('torso', ring=p, top=slab(NIGHT, 0.5))
    a = s.pic(16, 12, wrap=True, seed=802)
    drape(a, a.y < 6.6, NIGHT, 0.48, sleeve_folds(1.3, 92), limb_form(a, 1.2), seed=4)
    binding(a, 5.9, 9.6, IRON, 0.56, limb_form(a))
    up(a, around(a, 5.7, 6.2), CRIMSON, 0.56, 0.25)
    s.limbs('arm', a, slab(NIGHT, 0.5))

    def soft(w, h, f):
        q = s.pic(w, h, seed=803)
        drape(q, q.all, NIGHT, 0.54 + FACE[f], [([(0, h * 0.42), (w * 0.45, h * 0.62), (w, h * 0.38)], 0.4, 0.30), ([(0, h * 0.85), (w * 0.6, h * 0.95), (w, h * 0.75)], 0.35, 0.24)] if sides(f) else (), 0.12 * (0.5 - q.y / h), seed=5)
        return q
    for k_ in ('cowlf', 'cowls', 'cowlb'):
        s.box(k_, all=soft)

    def bib(q, m):
        drape(q, m, NIGHT, 0.56, [([(0.6, 0.2), (2.6, 1.0), (3.2, 2.8)], 0.35, 0.28), ([(5.9, 0.2), (4.2, 1.1), (3.4, 2.4)], 0.35, 0.28)], 0.10 - 0.05 * q.y, seed=6)
        up(q, m & ~q.shrink(m, 1), CRIMSON, 0.56, 0.15, drop=0)
    cut_out(lambda q: q.poly([(0, 0), (6.5, 0), (3.6, 3.0), (2.9, 3.0)]), NIGHT, 0.5, 0.3, bib, rim=CRIMSON)(s, 'bib')
    o = s.pic(24, 1.1, wrap=True, seed=804)
    drape(o, o.all, CRIMSON, 0.52, [([(x, 0.2), (x + 3.4, 0.7)], 0.25, 0.22) for x in np.arange(0, 24, 2.6)], 0.10 - 0.14 * o.y, seed=7)
    s.box('obi', ring=o, top=slab(CRIMSON, 0.4), bottom=slab(CRIMSON, 0.2))
    s.box('knot', all=slab(CRIMSON, 0.62, 0.55, amp=0.55, line=0.3, then=lambda q, f: seam(q, [(0.3, 0.2), (1.4, 1.5)], dark=0.5) if f == 'front' else None))
    ragged = lambda q: q.poly([(0, 0), (q.w, 0), (q.w, q.h - 0.9), (q.w * 0.72, q.h - 0.2), (q.w * 0.5, q.h - 0.8), (q.w * 0.2, q.h), (0, q.h - 0.6)])  # noqa: E731
    for tex, seed in (('end', 8), ('endb', 9), ('tail', 10)):
        def strip(q, m, seed=seed):
            w, h = q.w, q.h
            drape(q, m, CRIMSON, 0.56, [([(w * 0.3, 0), (w * 0.42, h * 0.5), (w * 0.25, h)], 0.35, 0.26), ([(w * 0.8, h * 0.1), (w * 0.62, h * 0.6), (w * 0.8, h)], 0.35, 0.22)], 0.10 - 0.16 * q.y / h, seed=seed)
            q.shade(q.edge(m), 0.7)
        cut_out(ragged, CRIMSON, 0.5, 0.2, strip)(s, tex)
    s.box('pouch', all=slab(BROWN, 0.42, 0.4, line=0.45, then=lambda q, f: (up(q, q.rect(-1, 0.5, 9, 1.0), BROWN, 0.6, 0.2), up(q, q.ell(q.w / 2, 0.75, 0.28), STEEL, 0.66, 0.2)) if f == 'front' else None))
    s.box('grip', all=slab(CRIMSON, 0.5, 0.15, then=lambda q, f: q.shade(np.floor(q.y * 4 + q.x * 4) % 2 == 0, 0.6) if sides(f) else None))
    s.box('eye', all=slab(STEEL, 0.62, 0.2, then=lambda q, f: q.cut(q.rect(0.25, 0.25, 0.5, 0.5)) if flat(f) else None))
    for i in range(2):
        s.box(f'plate{i}', all=lamina(seed=12 + i, v=0.46 - 0.03 * i))
    k_ = s.pic(16, 3.75, wrap=True, seed=805)
    drape(k_, k_.all, NIGHT, 0.46, [([(x, -0.2), (x + 0.3, 3.9)], 0.45, 0.3) for x in (1.0, 3.0, 5.0, 7.0, 12.4, 14.4)], limb_form(k_, 1.1), seed=13)
    r = np.random.RandomState(3)
    x = 0.0
    while x < 16:      # a torn hem
        w_, d_ = r.uniform(0.6, 1.5), r.uniform(0.25, 1.2)
        k_.cut(k_.poly([(x, 4), (x + w_ / 2, 3.75 - d_), (x + w_, 4)]))
        x += w_
    k_.cut(k_.poly([(8.1, 0.6), (8.1, 4), (6.6, 4)]))
    s.limbs('skirt', k_)


def ninjapants():
    more = leg_ring('blouse', 5.4, 0.6, 0.62) + legs(lambda b, g: part(b, (0, 5.0, -2.55), box((-1.4, -1.25, -0.6), (2.8, 2.5, 0.75), 'knee'), rot=[-4, 0, 0], hide='legs'))
    more += on_foot(lambda: [box((-2.95, 1.75, -1.5), (0.75, 3.25, 3.0), 'case'), box((-3.1, 0.9, -0.9), (0.4, 1.25, 0.4), 'grip'), box((-3.1, 0.9, 0.2), (0.4, 1.25, 0.4), 'grip')], hide='legs')[:1] + leg_ring('strap', 3.2, 0.3, 0.42)
    more += on_foot(lambda: [box((-0.25, 0, -0.15), (0.5, 2.0, 0.3), 'cord'), box((0.3, 0, -0.15), (0.5, 1.5, 0.3), 'cord')], at=(-2.4, 6.6, 0.4), hide='legs', anim='dangle', rate=0.4)
    return {'slot': 'pants', 'name': 'Spodnie ninja', 'nameEn': 'Ninja trousers', 'density': 4, 'parts': trousers(own=True) + more}


def paint_ninjapants(s, t):
    def leg(n):
        p = s.pic(16, 12, wrap=True, seed=811 + n)
        form = limb_form(p, 1.2)
        drape(p, p.all, NIGHT, 0.47, leg_folds(1.4, 93 + n, stack=False), form, seed=1)
        seam(p, [(2, 0), (2, 6)], dark=0.6)
        # the shins are wound with strips, a crimson cord crossed over them
        binding(p, 6.6, 12.2, IRON, 0.58, form, 0.85)
        for a, b in (((0, 7.4), (8, 10.6)), ((8, 7.4), (16, 10.6)), ((0, 10.6), (8, 7.4)), ((8, 10.6), (16, 7.4))):
            up(p, p.line([a, b], 0.36), CRIMSON, 0.58, 0.2, tex=form)
        for y in (6.5, 11.0):
            up(p, around(p, y, y + 0.5), CRIMSON, 0.56, 0.25, tex=form)
        return p
    both(s, leg)
    h = s.pic(24, 3, wrap=True, seed=812)
    drape(h, h.all, NIGHT, 0.46, seed=3)
    up(h, around(h, 0, 1.5), CRIMSON, 0.5, 0.35)
    s.box('hips', ring=h)
    b_ = s.pic(16, 0.6, wrap=True, seed=813)
    drape(b_, b_.all, NIGHT, 0.52, [([(x, 0.6), (x + 0.1, 0)], 0.3, 0.2) for x in np.arange(0.4, 16, 0.9)], limb_form(b_) + 0.1 - 0.3 * b_.y, seed=4)
    s.limbs('blouse', b_, slab(NIGHT, 0.5), slab(NIGHT, 0.2))
    s.box('knee', all=slab(IRON, 0.52, 0.45, line=0.4, gloss=0.3, then=lambda q, f: (up(q, q.all & ~q.shrink(q.poly([(0, 0), (2.8, 0), (2.8, 2.5), (0, 2.5)]) & q.rect(0.13, 0.13, 2.67, 2.37), 1), STEEL, 0.56, 0.2, drop=0), [up(q, q.ell(x, y, 0.22), STEEL, 0.75, 0.2) for x in (0.6, 2.2) for y in (0.6, 1.9)]) if f == 'front' else None))
    st = s.pic(16, 0.3, wrap=True, seed=814)
    up(st, st.all, BROWN, 0.5, 0.2, drop=0)
    s.limbs('strap', st)
    s.box('case', all=slab(BROWN, 0.44, 0.35, line=0.4, then=lambda q, f: (up(q, q.rect(-1, 0.6, 9, 1.1), BROWN, 0.62, 0.2), up(q, q.ell(1.5, 0.85, 0.28), STEEL, 0.66, 0.2)) if f in ('left', 'right') else None))
    s.box('grip', all=slab(CRIMSON, 0.5, 0.15, then=lambda q, f: q.shade(np.floor(q.y * 4 + q.x * 4) % 2 == 0, 0.6) if sides(f) else None))
    s.box('cord', all=slab(CRIMSON, 0.6, 0.15))


def tabi():
    more = on_foot(lambda: [box((-2.4, 11.4, -4.1), (4.8, 0.85, 6.75), 'sole'), box((-2.3, 9.9, -3.9), (2.75, 1.6, 2.0), 'toes'), box((0.75, 9.8, -4.1), (1.6, 1.7, 2.2), 'bigtoe'), box((-1.75, 9.2, -3.2), (3.5, 0.75, 1.0), 'instep'), box((-1.5, 6.1, -3.0), (3.0, 2.25, 0.6), 'plate')])
    more += leg_band('tie', 5.5, 0.6, 0.625) + leg_band('tieb', 8.25, 0.5, 0.625) + on_foot(lambda: [box((-0.75, 5.25, 2.5), (1.5, 1.0, 0.6), 'bow')]) + on_foot(lambda: [box((-0.65, 0, -0.15), (0.5, 2.25, 0.3), 'end'), box((0.15, 0, -0.15), (0.5, 1.75, 0.3), 'end')], at=(0, 6.0, 2.95), anim='dangle', rate=0.5)
    return {'slot': 'shoes', 'name': 'Buty ninja', 'nameEn': 'Ninja tabi', 'density': 4, 'parts': shoe(7.0) + more}


def paint_tabi(s, t):
    p = s.pic(16, 7, wrap=True, seed=821)
    form = limb_form(p, 1.1)
    drape(p, p.all, NIGHT, 0.48, [([(4.2, 5.4), (2.4, 4.3), (0.6, 4.5)], 0.45, 0.30), ([(4.0, 3.8), (2.2, 2.8), (0.2, 3.0)], 0.45, 0.26), ([(8.4, 5.0), (10.0, 4.0), (11.6, 4.3)], 0.45, 0.28)], form, seed=1)
    seam(p, [(14, 0), (14, 6)], dark=0.5, light=1.4)
    for y in (1.6, 2.5, 3.4, 4.3):      # the little metal hooks behind
        up(p, p.rect(13.5, y, 14.4, y + 0.45), GOLD, 0.64, 0.2)
    p.fill(around(p, 5.6, 5.9), CRIMSON, 0.5, 0)
    up(p, around(p, 5.9, 8), INK, 0.44, 0.3)
    s.box('shoe', ring=p, bottom=slab(INK, 0.3), top=slab(NIGHT, 0.4))
    s.box('sole', all=slab(INK, 0.40, 0.25, line=0.3, then=lambda q, f: q.shade((np.floor(q.x * 2) % 2 == 0) & (q.y > 0.5), 0.6) if sides(f) else None))
    s.box('toes', all=slab(NIGHT, 0.56, 0.6, amp=0.5, line=0.3))
    s.box('bigtoe', all=slab(NIGHT, 0.60, 0.6, amp=0.5, line=0.3))
    s.box('instep', all=slab(NIGHT, 0.56, 0.4))
    s.box('plate', all=slab(IRON, 0.54, 0.4, line=0.4, gloss=0.3, then=lambda q, f: (seam(q, [(-1, 1.1), (4, 1.1)], dark=0.4, light=1.4), [up(q, q.ell(x, y, 0.2), STEEL, 0.78, 0.15) for x in (0.45, 2.55) for y in (0.5, 1.7)]) if f == 'front' else None))
    for k_ in ('tie', 'tieb', 'bow', 'end'):
        s.box(k_, all=slab(CRIMSON, 0.56, 0.25, then=lambda q, f: q.fill(q.rect(0.625, 0.625, q.w - 0.625, q.h - 0.625), NIGHT, 0.1, 0) if f == 'top' and q.w > 5 else None))


def ninjahands():
    more = arm_band('cord', 3.25, 0.6, 0.75) + arm_band('cordb', 7.25, 0.5, 0.75)
    more += on_arm(lambda x, w, sgn: [box((x - 1.05 if sgn < 0 else x + w + 0.3, 3.9, -1.5), (0.75, 3.4, 3.0), 'guard'), box((x + w / 2 - 1.5, 4.0, -3.0), (3.0, 3.25, 0.75), 'guardf'), box((x + w / 2 - 1.4, 7.75, -2.9), (2.8, 1.25, 0.6), 'hand')])
    # three blades like a cat's claws
    more += [part(b, (x + w / 2 + (i - 1) * 0.95, 8.4, -3.0), box((-0.2, 0, -0.3), (0.4, 1.5, 0.6), 'blade'), box((-0.15, 1.5, -0.1), (0.3, 1.25, 0.4), 'bladetip'), arms=arms, hide='chest', rot=[-14, 0, 0]) for b, arms, x, w, e, m in ARMS for i in range(3)]
    more += on_arm(lambda x, w, sgn: [box((x - 0.95 if sgn < 0 else x + w + 0.65, 3.6, 1.6), (0.3, 2.25, 0.5), 'end')], hide='chest')
    return {'slot': 'hands', 'name': 'Karwasze ninja', 'nameEn': 'Ninja bracers', 'density': 4, 'parts': hand_ring('glove', 2.75, 9.0, 0.52) + more}


def paint_ninjahands(s, t):
    p = s.pic(16, 5.21, wrap=True, seed=831)
    form = limb_form(p, 1.0)
    drape(p, p.all, NIGHT, 0.5, [([(8.6, 1.4), (6.4, 1.0), (4.2, 1.6)], 0.4, 0.26), ([(12, 3.0), (14, 3.6), (16, 3.0)], 0.4, 0.26)], form, seed=1)
    p.shade(around(p, 4.7, 9), 0.7)
    s.limbs('glove', p, slab(NIGHT, 0.4), slab(NIGHT, 0.3))
    s.box('cord', all=slab(CRIMSON, 0.56, 0.25, then=lambda q, f: q.shade((np.floor(q.x * 4 + q.y * 4) % 4 == 0), 0.6) if sides(f) else None))
    s.box('cordb', all=slab(CRIMSON, 0.54, 0.25, then=lambda q, f: q.shade((np.floor(q.x * 4 + q.y * 4) % 4 == 0), 0.6) if sides(f) else None))

    def lames(q, f):
        if (q.w > 2) and sides(f):
            for y in (0.0, 1.1, 2.2):
                up(q, q.rect(-1, y, 99, y + 1.2), IRON, 0.58, 0.35, line=0.25, tex=gleam(q, 1.6, 0.5, 0.3, 0.2), drop=0.7)
                for x in (0.45, q.w - 0.45):
                    up(q, q.ell(x, y + 0.6, 0.2), STEEL, 0.78, 0.15)
    s.box('guard', all=slab(IRON, 0.5, 0.3, line=0.4, then=lames))
    s.box('guardf', all=slab(IRON, 0.5, 0.3, line=0.4, then=lames))
    s.box('hand', all=slab(IRON, 0.6, 0.4, line=0.4, gloss=0.3))
    s.box('blade', all=slab(STEEL, 0.62, 0.2, gloss=0.2))
    s.box('bladetip', all=slab(STEEL, 0.78, 0.15))
    s.box('end', all=slab(CRIMSON, 0.58, 0.15))


# ───────────────────────────── a dragon's: overlapping scales with fire under them, bone, horns, a tail ─────────────────────────────
DRAKE = ramp('#0c0204', '#1c0508', '#340a0e', '#541116', '#7c1c1e', '#a62f28', '#cf5236', '#f08a54')
MAGMA = ramp('#5a1004', '#a62406', '#e24a0a', '#ff7d14', '#ffb02e', '#ffdd6a', '#fff6cc')
BONE = ramp('#3a261a', '#64482f', '#937450', '#bf9f74', '#e0c89c', '#f6e8c6', '#fffbec')


def scaled(p, m, mat=DRAKE, size=2.0, v=0.5, form=0.0, seed=0, glow=0.0, t=0.0, tall=0.68, deep=1.75, where=None):
    """Scales that hang one over the other like tiles: dark where they come out, a lit rim, a hair of shadow under each. glow: how many
    have fire under them (a crescent of light), `where`: only there."""
    n = max(1, round(p.w / size))
    size = p.w / n
    h = size * tall
    row = np.floor(p.y / h)
    out = np.full(p.a.shape, -1.0)
    U, Q, L, I = (np.zeros(p.a.shape) for _ in range(4))
    for r in (row - 1, row):       # the row above hangs over this one
        x = p.x / size + 0.5 * (r % 2)
        u, i = x % 1 - 0.5, np.floor(x) % n if p.wrap else np.floor(x)
        q = (p.y - r * h) / (h * deep)
        lim = 1 - 0.58 * (2 * np.abs(u)) ** 2.2
        here = (q < lim) & (out < 0)
        for A, B in ((U, u), (Q, q), (L, lim), (I, i * 13 + r * 7)):
            A[here] = B[here]
        out[here] = 1
    own = (np.sin(I * 12.9898 + seed * 4.1) * 43758.5453) % 1
    f = np.clip(Q / np.maximum(L, 0.05), 0, 1)
    p.fill(m, mat, v + form + 0.24 * f - 0.15 + (own - 0.5) * 0.09 + np.where(U < 0, 0.03, -0.04), 0)
    ids = I + (out < 0) * 999
    up_, left = np.roll(ids, 1, 0), np.roll(ids, 1, 1)
    up_[0] = ids[0]
    if not p.wrap:
        left[:, 0] = ids[:, 0]
    new = m & (ids != up_)                       # the first pixel under another scale's rim
    p.fill(m & np.roll(new, -1, 0) & (np.arange(p.H)[:, None] < p.H - 1), mat, v + form + 0.24, 0)
    p.fill(new | m & (ids != left) & (f > 0.55), mat, 0.02 + 0.25 * (v + form), 0)
    if glow:
        hot = m & (own < glow) & (True if where is None else where) & (new | np.roll(new, 1, 0)) & (np.abs(U) < 0.44)
        p.light(hot, MAGMA, 0.42 + 0.42 * (0.5 + 0.5 * np.sin(math.tau * (t + own * 3))), halo=0.5)


def scale_box(size=2.0, v=0.52, seed=1, glow=0.0, t=0.0, line=0.35, then=None):
    def face(w, h, f):
        q = K.Pic(w, h, 4, seed=seed)
        scaled(q, q.all, DRAKE, size, v, FACE[f], seed + len(f), glow, t)
        q._over(q.edge_all(), DRAKE[0], line)
        if then:
            then(q, f)
        return q
    return face


def horn(bone, at, ln, th, rot, **more):
    return spike(bone, at, ln, th, 'horn', rot=rot, **more)


def horn_tex(s, tex='horn', steps=3, mat=BONE):
    """Horn: dark at its foot, pale at its point, ringed."""
    for i in range(steps):
        s.box(f'{tex}{i}', all=slab(mat, 0.46 + 0.17 * i, 0.4, 0.03, seed=3 + i, line=0.35, then=lambda q, f: [q.shade(q.rect(-1, y, 9, y + 0.25), 0.72) for y in np.arange(0.5, q.h, 0.9)] and None if sides(f) else None))


def dragonmail():
    base = shell()
    more = [body(*[box((-2.5, 1.4 + i * 2.15, -3.05), (5.0, 2.0, 0.75), 'belly', -0.05 * i) for i in range(4)]), body(box((-4.5, -1.0, -3.0), (9.0, 1.9, 6.0), 'gorget')),
            part('body', (0, 1.0, -3.3), box((-1.1, -1.1, -0.5), (2.2, 2.2, 1.0), 'set'), rot=[0, 0, 45], hide='chest'), part('body', (0, 1.0, -3.5), box((-0.65, -0.65, -0.5), (1.3, 1.3, 1.0), 'heart'), rot=[0, 0, 45], glow=True, anim='pulse', hide='chest')]
    for i, (y, ln, th) in enumerate(((1.6, 3.0, 1.5), (3.6, 3.75, 1.75), (5.8, 3.4, 1.6), (7.8, 2.6, 1.4), (9.6, 1.9, 1.2))):
        more.append(horn('body', (0, y, 2.3), ln, th, (-62, 0, 0), hide='chest'))
    more += cap('plate', -2.0, [(1.0, 1.0, -0.4, 1.75, 0, -0.1), (1.0, 1.0, 1.05, 1.75, 0, 0.15), (1.0, 1.0, 2.6, 1.75, 0, -0.1)], 9)
    # the right shoulder is the head of a dragon, on the left one stand its horns
    for b, arms, x, w, e, m in ARMS:
        cx = x + w / 2
        if not m:
            hd = {'arms': arms, 'hide': 'chest', 'rot': [6, 14, -8]}
            at = (cx - 0.4, -3.0, 0.4)
            more.append(part(b, at, box((-2.1, -2.25, -1.75), (4.2, 2.75, 4.0), 'skull'), box((-1.5, -1.4, -4.5), (3.0, 1.6, 2.75), 'snout'), box((-1.9, -2.6, -2.1), (3.8, 0.75, 1.5), 'brow'), box((-1.3, 0.6, -3.75), (2.6, 0.7, 3.0), 'jaw'),
                             *[box((sx, 0.1, z), (0.4, 0.75, 0.4), 'tooth') for sx in (-1.4, 1.0) for z in (-4.3, -3.3)], **hd))
            more.append(part(b, at, box((-2.2, -1.5, -1.6), (0.4, 0.6, 1.0), 'eye'), box((1.8, -1.5, -1.6), (0.4, 0.6, 1.0), 'eye'), glow=True, **hd))
            for sx, rz in ((-1.4, -16), (1.4, 16)):
                more.append(horn(b, (cx - 0.4 + sx, -5.0, 2.0), 5.0, 1.3, (-52, 14, rz - 8), arms=arms, hide='chest'))
        else:
            for ox, z, ln, rx, rz in ((1.3, -1.6, 4.2, 14, 34), (2.0, 0.2, 5.2, 0, 46), (1.3, 2.0, 4.0, -16, 34)):
                more.append(horn(b, (cx + ox - 0.4, -2.2, z), ln, 1.5, (rx, 0, rz), arms=arms, hide='chest'))
    more += leg_ring('fauld', -0.2, 3.0, 0.66)
    return {'slot': 'shirt', 'name': 'Smocza zbroja', 'nameEn': 'Dragon armour', 'density': 4, 'frames': 6, 'fps': 6, 'parts': base + more + lit(base[:1])}


def paint_dragonmail(s, t):
    p = s.pic(24, 12, wrap=True, seed=841)
    scaled(p, p.all, DRAKE, 2.0, 0.46, torso_form(p, 1.0), 1, 0.30, t)
    s.box('torso', ring=p, top=scale_box(2.0, 0.55, 2))
    a = s.pic(16, 12, wrap=True, seed=842)
    scaled(a, a.y < 9.6, DRAKE, 2.0, 0.46, limb_form(a, 1.2), 2)
    up(a, around(a, 8.9, 9.7), BONE, 0.52, 0.35, line=0.35, tex=limb_form(a))
    s.limbs('arm', a, scale_box(2.0, 0.55, 3))
    s.box('belly', all=slab(BONE, 0.56, 0.5, 0.03, seed=4, line=0.4, gloss=0.10, then=lambda q, f: (seam(q, [(q.w / 2, 0.2), (q.w / 2, q.h - 0.2)], dark=0.7, light=1.2), [q.shade(q.rect(-1, y, 99, y + 0.25), 0.86) for y in (0.6, 1.1)]) if f == 'front' else None))
    s.box('gorget', all=scale_box(2.0, 0.50, 5, then=lambda q, f: (up(q, q.rect(-1, -1, 99, 0.4), BONE, 0.6, 0.25), up(q, q.rect(-1, q.h - 0.4, 99, 99), BONE, 0.52, 0.25)) if sides(f) else None))
    s.box('set', all=slab(BONE, 0.62, 0.5, line=0.4))
    s.box('heart', all=K.glowing(MAGMA, v=0.6, t=t))
    horn_tex(s)
    s.box('plate0', all=scale_box(2.0, 0.52, 8, then=lambda q, f: up(q, q.rect(-1, q.h - 0.4, 99, 99), BONE, 0.56, 0.25, line=0.2) if sides(f) else None))

    def skull(q, f):
        if f in ('left', 'right'):
            x = 0.9 if f == 'left' else q.w - 0.9        # the eye lies near the front
            q.fill(q.ell(x, 1.05, 0.85, 0.6), DRAKE, 0.0, 0)
    s.box('skull', all=scale_box(1.5, 0.56, 12, then=skull))

    def snout(q, f):
        if f == 'top':
            seam(q, [(1.5, 0), (1.5, 2.75)], dark=0.7, light=1.3)
        elif f == 'front':
            for x in (0.8, 2.2):
                q.fill(q.ell(x, 0.55, 0.32, 0.24), DRAKE, 0.0, 0)
        elif f in ('left', 'right'):
            q.fill(q.rect(-1, q.h - 0.3, 99, 99), DRAKE, 0.05, 0)
    s.box('snout', all=slab(DRAKE, 0.60, 0.45, line=0.35, then=snout))
    s.box('brow', all=slab(DRAKE, 0.66, 0.35, line=0.35))
    s.box('jaw', all=slab(BONE, 0.50, 0.3, line=0.4))
    s.box('tooth', all=slab(BONE, 0.82, 0.15))
    s.box('eye', all=K.glowing(MAGMA, v=0.7, t=t))
    k_ = s.pic(16, 3, wrap=True, seed=843)
    scaled(k_, k_.all, DRAKE, 2.0, 0.50, limb_form(k_), 3)
    # its lower edge follows the scales
    u = np.abs((k_.x / 2.0 + 0.5) % 1 - 0.5) * 2
    k_.cut(k_.y > 3.0 - 0.75 * u ** 2)
    s.limbs('fauld', k_)


def dragonlegs():
    base = trousers()
    more = legs(lambda b, g: part(b, (0, 5.4, -2.5), box((-1.75, -1.5, -0.9), (3.5, 3.0, 1.1), 'knee'), rot=[-5, 0, 0], hide='legs')) + [horn(b, (0, 4.8, -3.2), 2.9, 1.4, (62, 0, 0), hide='legs') for b, _, _ in LEGS]
    more += legs(lambda b, g: part(b, (0, 0, 0), *[box((-1.6 + 0.1 * i, 7.1 + i * 1.4, -2.95), (3.2 - 0.2 * i, 1.25, 0.75), f'shin{i}') for i in range(3)], hide='legs'))
    more += on_foot(lambda: [box((-2.9, 0.6, -1.75), (0.75, 3.5, 3.5), 'side')], hide='legs')
    # the tail: five pieces, each hung on the one before
    y, z, tail = 10.4, 2.4, -1
    for i, (ln, th, deg) in enumerate(((4.0, 3.0, 66), (4.0, 2.5, 52), (3.75, 2.0, 46), (3.25, 1.5, 58), (3.0, 1.0, 80))):
        hang = {'anim': 'dangle', 'rate': 0.45 + 0.25 * i, 'phase': round(0.8 * i, 2), 'hide': 'legs'}
        if i:
            hang['parent'] = tail
        tail = len(base) + len(more)
        more.append(part('body', (0, round(y, 3), round(z, 3)), box((-th / 2, -0.4, -th / 2), (th, ln + 0.8, th), f'tail{i}'), rot=[deg, 0, 0], **hang))
        c, q = math.cos(math.radians(deg)), math.sin(math.radians(deg))
        for f in ((0.25, 0.75) if i < 3 else (0.5,)):
            up_y, up_z = y + c * ln * f - q * th / 2, z + q * ln * f + c * th / 2
            more.append(horn('body', (0, round(up_y, 3), round(up_z, 3)), 1.9 - 0.22 * i, 0.9 - 0.1 * i, (deg - 118, 0, 0), parent=tail, hide='legs'))
        y, z = y + c * ln, z + q * ln
    more.append(part('body', (0, round(y, 3), round(z, 3)), box((-2.0, -0.5, -0.25), (4.0, 4.25, 0.5), 'blade'), box((-0.25, -0.5, -2.0), (0.5, 4.25, 4.0), 'bladeb'), rot=[84, 0, 0], parent=tail, hide='legs'))
    return {'slot': 'pants', 'name': 'Smocze nogawice', 'nameEn': 'Dragon greaves', 'density': 4, 'frames': 6, 'fps': 6, 'parts': base + more + lit(base[1:])}


def paint_dragonlegs(s, t):
    p = s.pic(16, 12, wrap=True, seed=851)
    scaled(p, p.all, DRAKE, 2.0, 0.46, limb_form(p, 1.1), 1, 0.30, t, where=(p.x < 4) | (p.y > 6.5) & (p.x > 12))
    up(p, around(p, 5.9, 6.6), BONE, 0.5, 0.3, line=0.35, tex=limb_form(p))
    s.limbs('leg', p)
    h = s.pic(24, 3, wrap=True, seed=852)
    scaled(h, h.all, DRAKE, 2.0, 0.46, 0.0, 2)
    up(h, around(h, 0, 1.4), BROWN, 0.5, 0.35, line=0.3)
    s.box('hips', ring=h)
    s.box('knee', all=scale_box(1.75, 0.54, 3, then=lambda q, f: up(q, q.all & ~q.rect(0.35, 0.35, q.w - 0.35, q.h - 0.35), BONE, 0.58, 0.2) if f == 'front' else None))
    horn_tex(s)
    for i in range(3):
        s.box(f'shin{i}', all=slab(BONE, 0.58 - 0.03 * i, 0.4, 0.06, seed=4 + i, line=0.4, then=lambda q, f: q.shade(q.rect(-1, 0.6, 99, 0.85), 0.84) if f == 'front' else None))
    s.box('side', all=scale_box(1.75, 0.50, 6, then=lambda q, f: up(q, q.rect(-1, q.h - 0.35, 99, 99), BONE, 0.56, 0.2) if sides(f) else None))
    for i in range(5):
        s.box(f'tail{i}', all=scale_box((1.5, 1.25, 2.0, 1.5, 1.0)[i], 0.52, 7 + i, then=lambda q, f: q.fill(q.rect(q.w * 0.18, -1, q.w * 0.82, 99), BONE, 0.42 + 0.10 * (np.floor(q.y * 2) % 2), 0) if f == 'front' else None))

    spade = lambda q: q.poly([(1.5, 0), (2.5, 0), (4.0, 1.9), (3.1, 2.2), (2.0, 4.25), (0.9, 2.2), (0.0, 1.9)])  # noqa: E731

    def blade(q, m):
        seam(q, [(2.0, 0), (2.0, 4.2)], dark=0.6, light=1.3)
    cut_out(spade, BONE, 0.60, 0.4, blade, line=0.35)(s, 'blade')
    q = s.pic(4, 4.25, seed=853)
    up(q, spade(q), BONE, 0.56, 0.4, line=0.35, drop=0)
    blade(q, None)
    s.box('bladeb', left=q, right=q.flip())


def dragonboots():
    base = shoe(7.0, 0.42)
    more = on_foot(lambda: [box((-2.4, 9.75, -3.75), (4.8, 2.4, 2.25), 'foot'), box((-2.45, 11.75, -3.5), (4.9, 0.5, 6.25), 'sole')])
    for b, sgn, g in LEGS:
        for i, x in enumerate((-1.6, 0.0, 1.6)):
            more.append(part(b, (x, 10.4, -3.5), box((-0.6, -0.4, -1.0), (1.2, 1.6, 1.4), 'knuckle'), hide='feet'))
            more.append(spike(b, (x, 11.4, -4.2), 2.6 if i == 1 else 2.25, 1.0, 'claw', rot=(102, 0, 0), hide='feet'))
        more.append(spike(b, (0, 9.6, 2.4), 2.6, 1.1, 'claw', rot=(-74, 0, 0), hide='feet'))
        for y, ln, deg in ((6.0, 3.0, 34), (7.8, 2.5, 48)):
            more.append(horn(b, (sgn * 2.3, y, 0.6), ln, 1.1, (-16, 0, sgn * deg), hide='feet'))
    more += leg_band('collar', 4.75, 1.25, 0.75)
    return {'slot': 'shoes', 'name': 'Smocze buty', 'nameEn': 'Dragon boots', 'density': 4, 'frames': 6, 'fps': 6, 'parts': base + more + lit(base)}


def paint_dragonboots(s, t):
    p = s.pic(16, 7, wrap=True, seed=861)
    scaled(p, p.all, DRAKE, 2.0, 0.48, limb_form(p, 1.0), 1, 0.30, t, where=(p.x < 4.2) | (p.x > 11.8))
    s.box('shoe', ring=p, bottom=slab(DRAKE, 0.2), top=slab(DRAKE, 0.3))
    s.box('foot', all=scale_box(1.6, 0.54, 2))
    s.box('sole', all=slab(BONE, 0.30, 0.2, line=0.4))
    s.box('knuckle', all=slab(DRAKE, 0.64, 0.4, line=0.35))
    for i in range(3):
        s.box(f'claw{i}', all=slab(BONE, 0.50 + 0.16 * i, 0.35, 0.04, seed=4 + i, line=0.3))
    horn_tex(s)
    s.box('collar', all=scale_box(1.8, 0.52, 5, then=lambda q, f: (up(q, q.rect(-1, -1, 99, 0.35), BONE, 0.62, 0.2), up(q, q.rect(-1, q.h - 0.3, 99, 99), BONE, 0.52, 0.2)) if sides(f) else (q.fill(q.rect(0.75, 0.75, q.w - 0.75, q.h - 0.75), DRAKE, 0.0, 0) if f == 'top' else None)))


def dragonclaws():
    base = hand_ring('glove', 2.75, 10.2, 0.52)
    more = arm_band('collar', 2.5, 1.0, 1.0, same=True) + on_arm(lambda x, w, sgn: [box((x + w / 2 - 1.6, 5.75, -3.1), (3.2, 2.75, 0.8), 'back'), box((x - 1.0 if sgn < 0 else x + w + 0.25, 4.0, -1.5), (0.75, 3.75, 3.0), 'side')])
    for b, arms, x, w, e, m in ARMS:
        cx, sgn = x + w / 2, 1 if m else -1
        for i in range(3):
            more.append(part(b, (cx + (i - 1) * 1.15, 8.9, -2.7), box((-0.5, -0.5, -0.75), (1.0, 1.4, 1.0), 'knuckle'), arms=arms, hide='chest'))
            more.append(spike(b, (cx + (i - 1) * 1.15, 9.6, -2.9), 2.9 if i == 1 else 2.5, 0.8, 'claw', rot=(162, 0, (i - 1) * -5), arms=arms, hide='chest'))
        more.append(spike(b, (cx - sgn * 1.6, 9.4, -0.6), 2.1, 0.8, 'claw', rot=(170, 0, sgn * 10), arms=arms, hide='chest'))
        for y, ln, z in ((3.6, 3.4, -0.4), (5.6, 2.8, 0.6)):
            more.append(horn(b, (cx + sgn * (w / 2 + 0.7), y, z), ln, 1.1, (-12, 0, sgn * 40), arms=arms, hide='chest'))
    return {'slot': 'hands', 'name': 'Smocze szpony', 'nameEn': 'Dragon claws', 'density': 4, 'frames': 6, 'fps': 6, 'parts': base + more + lit(base)}


def paint_dragonclaws(s, t):
    p = s.pic(16, 6.41, wrap=True, seed=871)
    scaled(p, p.all, DRAKE, 2.0, 0.50, limb_form(p, 1.0), 1, 0.22, t)
    s.limbs('glove', p, scale_box(1.5, 0.4, 2), slab(BONE, 0.3))
    s.box('collar', all=scale_box(1.8, 0.52, 3, then=lambda q, f: (up(q, q.rect(-1, -1, 99, 0.35), BONE, 0.62, 0.2), up(q, q.rect(-1, q.h - 0.3, 99, 99), BONE, 0.52, 0.2)) if sides(f) else None))
    s.box('back', all=scale_box(1.6, 0.56, 4))
    s.box('side', all=scale_box(1.5, 0.52, 5))
    s.box('knuckle', all=slab(DRAKE, 0.64, 0.4, line=0.35))
    for i in range(3):
        s.box(f'claw{i}', all=slab(BONE, 0.50 + 0.16 * i, 0.3, 0.04, seed=4 + i, line=0.3))
    horn_tex(s)


# ───────────────────────────── a king's: crimson velvet, ermine, gold braid and epaulettes ─────────────────────────────
PURPLE = ramp('#22030a', '#430613', '#6c0c1e', '#981629', '#c22a3a', '#e25a5c', '#f8a49a')
ERMINE = ramp('#8a90a6', '#b0b6c8', '#d2d7e2', '#ebeef4', '#fafbfd', '#ffffff')


def ermine(p, m, v=0.62, seed=0, form=0.0, gap=2.2):
    """White fur with the black tips of tails sewn on."""
    p.fill(m, ERMINE, v + form + (p.noise(0.55, seed, 2, sy=1.8) - 0.5) * 0.42, 0)
    for j in range(int(p.h / (gap * 0.6)) + 2):
        for i in range(int(p.w / gap) + 2):
            x, y = (i + 0.5 * (j % 2)) * gap + 0.4, j * gap * 0.6 + 0.5
            if y + 0.6 < p.h:
                p.put(p.poly([(x - 0.13, y), (x + 0.13, y), (x + 0.26, y + 0.55), (x, y + 0.8), (x - 0.26, y + 0.55)]) & m, '#15131a')


def ermine_box(v=0.62, seed=1):
    def face(w, h, f):
        q = K.Pic(w, h, 4, seed=seed + len(f))
        ermine(q, q.all, v, seed, FACE[f] * 1.2)
        q.shade(q.edge_all() & (q.y > h - 0.3), 0.7)
        return q
    return face


def crown(p, cx, cy, s, mat=GOLD):
    """A king's crown sewn in gold: five points with pearls, stones in the band."""
    at = lambda pts: [(cx + x * s, cy + y * s) for x, y in pts]  # noqa: E731
    up(p, p.poly(at([(-0.5, 0.36), (-0.58, -0.22), (-0.28, 0.06), (0, -0.42), (0.28, 0.06), (0.58, -0.22), (0.5, 0.36)])), mat, 0.62, 0.4, line=0.4)
    up(p, p.poly(at([(-0.54, 0.24), (0.54, 0.24), (0.52, 0.48), (-0.52, 0.48)])), mat, 0.66, 0.25, line=0.3)
    for x, y in ((-0.58, -0.26), (0, -0.48), (0.58, -0.26)):
        up(p, p.ell(cx + x * s, cy + y * s, 0.095 * s), WHITE, 0.72, 0.3, line=0.3)
    for x, m in ((-0.32, AZURE), (0, RUBY), (0.32, AZURE)):
        up(p, p.ell(cx + x * s, cy + 0.36 * s, 0.075 * s), m, 0.66, 0.2)


def royalcoat():
    more = [body(box((-5.0, -0.75, -3.0), (10.0, 2.25, 6.0), 'mantle')), body(box((-5.0, -2.0, -2.5), (1.75, 2.0, 5.0), 'neck'), box((3.25, -2.0, -2.5), (1.75, 2.0, 5.0), 'neck'), box((-3.75, -2.25, 2.4), (7.5, 2.5, 1.5), 'neckb')),
            part('body', (0, 0.9, -3.1), box((-1.4, 0, -0.35), (2.8, 1.75, 0.6), 'lace'), box((-1.15, 1.4, -0.45), (2.3, 1.75, 0.6), 'laceb'), hide='chest'), part('body', (0, 0.9, -3.4), box((-0.6, -0.5, -0.4), (1.2, 1.2, 0.75), 'brooch'), hide='chest'),
            part('body', (0, 0.95, -3.7), box((-0.3, -0.2, -0.3), (0.6, 0.6, 0.6), 'stone'), glow=True, anim='pulse', hide='chest'),
            body(box((-4, 8.7, -2), (8, 0.9, 4), 'belt', 0.66), box((-1.1, 8.25, -3.1), (2.2, 1.75, 0.6), 'buckle')),
            body(box((1.4, 5.6, -2.95), (2.25, 2.25, 0.5), 'order')), glint('body', (2.5, 6.6, -3.7), 0.6, 1.5, 0.36, hide='chest')]
    more += on_arm(lambda x, w, sgn: [box((x + w / 2 - 2.75 + sgn * 0.25, y, -2.75), (5.5, h, 5.5), tex) for y, h, tex in ((-2.9, 0.75, 'board'), (-2.15, 1.75, 'fringe'))])
    more += arm_band('turn', 5.4, 2.0, 0.75) + arm_band('trim', 7.25, 0.75, 1.0)
    more += leg_ring('skirt', -0.3, 8.4, 0.62) + leg_band('hem', 8.0, 1.25, 1.0)
    return {'slot': 'shirt', 'name': 'Królewski płaszcz', 'nameEn': 'Royal coat', 'density': 4, 'parts': shell() + more}


def paint_royalcoat(s, t):
    p = s.pic(24, 12, wrap=True, seed=881)
    drape(p, p.all, PURPLE, 0.48, body_folds(0.95, 101, 8.8), torso_form(p, 1.3), seed=1, gloss=0.2)
    # a waistcoat of white silk with golden braid across it, a button at both ends of each bar
    w_ = p.poly([(5.9, -1), (10.1, -1), (10.3, 9), (10.9, 12.5), (5.1, 12.5), (5.7, 9)])
    drape(p, w_, CREAM, 0.64, [], 0.05 - 0.012 * p.y, seed=2, soft=0.06)
    for sgn in (-1, 1):
        up(p, p.poly([(8 + sgn * 2.0, -1), (8 + sgn * 2.6, -1), (8 + sgn * 2.8, 9), (8 + sgn * 3.3, 12.5), (8 + sgn * 2.7, 12.5), (8 + sgn * 2.2, 9)]), GOLD, 0.6, 0.25, drop=0.6)
    for y in (3.7, 4.9, 6.1, 7.3):
        up(p, p.rect(6.4, y, 9.6, y + 0.36), GOLD, 0.6, 0.2)
        for x in (6.4, 9.6):
            up(p, p.ell(x, y + 0.18, 0.36), GOLD, 0.72, 0.3)
    # the blue ribbon of an order, from the right shoulder to the left hip; a crown on the back
    q = p.poly([(3.6, 1.0), (4.8, 0.2), (12.6, 7.4), (12.6, 9.0)])
    up(p, q, AZURE, 0.56, 0.3, drop=0.6)
    p.fill(p.edge(q), GOLD, 0.62, 0)
    crown(p, 20, 5.2, 4.8)
    top = s.pic(8, 4, seed=882)
    drape(top, top.all, PURPLE, 0.56, seed=3)
    s.box('torso', ring=p, top=top)
    a = s.pic(16, 12, wrap=True, seed=883)
    drape(a, a.y < 9.6, PURPLE, 0.50, sleeve_folds(1.3, 102), limb_form(a, 1.3), seed=4, gloss=0.2)
    for x in (1.0, 3.0):
        up(a, a.rect(x - 0.2, 2.0, x + 0.2, 7), GOLD, 0.6, 0.2)
    s.limbs('arm', a, slab(PURPLE, 0.55))
    for k_ in ('mantle', 'neck', 'neckb', 'trim'):
        s.box(k_, all=ermine_box(0.64, 884))

    def hem(w, h, f):
        q = ermine_box(0.64, 884)(w, h, f)
        if f == 'front':                 # open where the coat is open
            q.cut(q.x > 2.5)
        elif f in ('top', 'bottom'):
            q.cut((q.x > 2.5) & ((q.y > q.h - 1.0) if f == 'top' else (q.y < 1.0)))
        elif f == 'left':
            q.cut(q.x < 1.0)
        return q
    s.box('hem', all=hem)

    def frill(q, m):
        for i in range(5):
            x = q.w * (i + 0.5) / 5
            q.shade(q.line([(x, 0.2), (x + (x - q.w / 2) * 0.2, q.h - 0.35)], 0.25) & m, 0.82)
        q.shade(q.edge(m) & (q.y > q.h * 0.5), 0.86)
    ruffle = lambda q: (q.y < q.h - 0.5) | ((q.y < q.h) & (np.cos(q.x * 6.3) > -0.3))  # noqa: E731
    cut_out(ruffle, WHITE, 0.74, 0.3, frill)(s, 'lace')
    cut_out(ruffle, WHITE, 0.72, 0.3, frill)(s, 'laceb')
    s.box('brooch', all=slab(GOLD, 0.64, 0.4, line=0.4))
    s.box('stone', all=K.glowing(RUBY, v=0.55, t=t))
    b_ = s.pic(24, 0.9, wrap=True, seed=885)
    up(b_, b_.all, GOLD, 0.56, 0.3, drop=0)
    for x in np.arange(0.5, 24, 1.0):
        b_.shade(b_.ell(x, 0.45, 0.22), 0.45)
    s.box('belt', ring=b_, top=slab(GOLD, 0.6), bottom=slab(GOLD, 0.3))
    s.box('buckle', all=slab(GOLD, 0.62, 0.4, line=0.4, then=lambda q, f: K.gem_pic(q, q.poly([(1.1, 0.3), (1.75, 0.88), (1.1, 1.45), (0.45, 0.88)]), RUBY, 0.62) if f == 'front' else None))

    def star(q, m):
        r, a_ = np.hypot(q.x - 1.12, q.y - 1.12), np.arctan2(q.y - 1.12, q.x - 1.12)
        q.shade(m & (np.cos(a_ * 8 + 0.4) < -0.2), 0.7)
        up(q, r < 0.55, AZURE, 0.6, 0.3)
        q.fill((np.abs(r - 0.6) < 0.13), GOLD, 0.85, 0)
        q.put(r < 0.2, '#ffffff')
    cut_out(lambda q: q.poly(K.star_pts(1.12, 1.12, 1.2, 0.72, 8)), GOLD, 0.68, 0.3, star, line=0.3)(s, 'order')
    s.box('board', all=slab(GOLD, 0.62, 0.3, line=0.35, gloss=0.14, then=lambda q, f: [q.shade(q.rect(-1, y, 99, y + 0.25), 0.72) for y in np.arange(0.6, q.h, 0.75)] and None if f == 'top' else None))

    def fringe(w, h, f):
        q = s.pic(w, h, seed=886)
        if not sides(f):
            return q
        ix = np.floor(q.x * 4).astype(int)
        ln = h - 0.25 * ((ix * 7) % 3)
        q.fill(q.y < ln, GOLD, 0.60 + FACE[f] + np.array([-0.24, 0.10, 0.22])[ix % 3] - 0.10 * q.y / h, 0)
        q.shade(q.y < 0.3, 0.6)
        return q
    s.box('fringe', all=fringe)

    def turn(q, f):
        if sides(f):
            for y in (0.0, q.h - 0.4):
                up(q, q.rect(-1, y, 99, y + 0.4), GOLD, 0.62, 0.2)
            up(q, q.ell(q.w / 2, q.h / 2, 0.42), GOLD, 0.7, 0.3, line=0.3)
    s.box('turn', all=slab(PURPLE, 0.56, 0.35, then=turn))
    k_ = s.pic(16, 8.4, wrap=True, seed=887)
    drape(k_, k_.all, PURPLE, 0.48, [([(x, -0.3), (x + 0.3, 4), (x - 0.1, 8.6)], 0.55, 0.36) for x in (1.2, 3.2, 5.0, 12.6, 14.4)], limb_form(k_, 1.2), seed=5, gloss=0.25)
    ed = k_.poly([(5.7, -1), (6.4, -1), (5.4, 9), (4.7, 9)])
    up(k_, ed, GOLD, 0.6, 0.3)
    for y in (1.4, 3.2, 5.0):
        for x in (2.0, 14.0):
            up(k_, k_.poly([(x, y - 0.8), (x + 0.55, y), (x, y + 0.8), (x - 0.55, y)]) & ~k_.ell(x, y, 0.2), GOLD, 0.62, 0.3)
    k_.cut(k_.poly([(6.35, -1), (10.6, -1), (10.6, 9), (5.35, 9)]) & (k_.x > 5.2))
    s.limbs('skirt', k_)
    s.cross('star', K.star_pic(s.pic(7, 7), 3.5, 3.5, 3.4, ramp('#ffcf5a', '#ffeeb0', '#ffffff')))


# ───────────────────────────── from the street: black satin and acid lime ─────────────────────────────
LIME = ramp('#1e3604', '#3c6606', '#6a9e0a', '#9cd616', '#c8fa3a', '#e8ff94', '#fbffe0')
SATIN = ramp('#07070b', '#101018', '#1a1a26', '#282838', '#3b3b50', '#585874', '#8a8aa8', '#c8c8de')


def bomber():
    more = [body(box((-4.5, -1.25, -2.5), (1.5, 1.75, 5.0), 'colside'), box((3.0, -1.25, -2.5), (1.5, 1.75, 5.0), 'colside'), box((-3.75, -1.0, 2.2), (7.5, 1.75, 0.9), 'colback'), box((-3.6, -0.4, -3.1), (3.25, 1.25, 0.8), 'colfront'), box((0.35, -0.4, -3.1), (3.25, 1.25, 0.8), 'colfront')),
            body(box((-4, 10.4, -2), (8, 1.6, 4), 'hem', 0.60), hide='legs'), part('body', (0, 1.6, -2.75), box((-0.3, 0, -0.2), (0.6, 1.75, 0.4), 'pull'), anim='dangle', rate=0.5, hide='chest')]
    more += arm_ring('cuff', 5.8, 1.7, 0.60, hide=None)
    # the pocket on the left sleeve, two straps that swing from the hem
    more += on_arm(lambda x, w, sgn: [box((x + w + 0.25, 0.25, -1.5), (0.75, 3.25, 3.0), 'pocket'), box((x + w + 0.75, 0.5, -0.9), (0.4, 1.5, 0.4), 'pen'), box((x + w + 0.75, 0.5, -0.2), (0.4, 1.5, 0.4), 'pen')], only='L')
    for x, ln, ph in ((-3.4, 4.0, 0.0), (3.2, 5.0, 1.7)):
        more.append(part('body', (x, 10.9, -2.8), box((-0.4, 0, -0.15), (0.8, 5.0, 0.3), 'strap'), box((-0.55, 1.2, -0.25), (1.1, 0.9, 0.5), 'clip'), anim='dangle', rate=0.35, phase=ph, hide='legs'))
    return {'slot': 'shirt', 'name': 'Kurtka uliczna', 'nameEn': 'Street jacket', 'density': 4, 'parts': shell() + more}


def skull(p, cx, cy, s, eye=None):
    """A skull, s wide: a round brow, cheekbones, a jaw with teeth – and lights in its eyes."""
    bone = ramp('#4c5440', '#8a947a', '#c2cab0', '#e6ecd8', '#fbfdf4', '#ffffff')
    at = lambda pts: [(cx + x * s, cy + y * s) for x, y in pts]  # noqa: E731
    top = p.ell(cx, cy - 0.12 * s, 0.5 * s, 0.44 * s) | p.poly(at([(-0.46, 0.0), (0.46, 0.0), (0.40, 0.26), (0.24, 0.32), (0.22, 0.58), (-0.22, 0.58), (-0.24, 0.32), (-0.40, 0.26)]))
    up(p, top, bone, 0.62, 0.7, line=0.6, drop=0.6)
    for sgn in (-1, 1):
        p.put(p.ell(cx + sgn * 0.21 * s, cy + 0.03 * s, 0.155 * s, 0.135 * s, sgn * 14), '#0a0c08')
        if eye is not None:
            p.fill(p.ell(cx + sgn * 0.20 * s, cy + 0.05 * s, 0.055 * s), eye, 0.8, 0)
    p.put(p.poly(at([(0, 0.13), (0.07, 0.27), (-0.07, 0.27)])), '#0a0c08')
    for x in (-0.13, 0.0, 0.13):
        p.put(p.rect(cx + x * s - 0.12, cy + 0.38 * s, cx + x * s + 0.12, cy + 0.56 * s), '#23281c')


def paint_bomber(s, t):
    p = s.pic(24, 12, wrap=True, seed=901)
    drape(p, p.all, SATIN, 0.42, body_folds(1.35, 111, 10.0), torso_form(p, 1.2), seed=1, gloss=0.75, soft=0.16)
    # a lime tape on both sides of the zip
    for x in (7.3, 8.7):
        up(p, p.rect(x - 0.2, -1, x + 0.2, 13), LIME, 0.62, 0.15)
    zipper(p, 8, -1, 12.5, STEEL, SATIN)
    for x0, x1 in ((4.9, 6.1), (11.1, 9.9)):
        w_ = 0.4 if x1 > x0 else -0.4
        up(p, p.poly([(x0 - w_, 10.0), (x0 + w_, 10.0), (x1 + w_, 7.6), (x1 - w_, 7.6)]), SATIN, 0.56, 0.25, line=0.3)
        p.fill(p.poly([(x0, 10.0), (x0 + w_, 10.0), (x1 + w_, 7.6), (x1, 7.6)]), LIME, 0.6, 0)
    # the back: a skull in lime flames, embroidered
    for i, (x0, x1, top) in enumerate(((16.5, 18.3, 3.2), (17.3, 19.4, 1.7), (18.8, 21.0, 0.5), (20.5, 22.6, 1.5), (21.7, 23.5, 3.0))):
        c = (x0 + x1) / 2
        m = p.poly(K.spline([(x0, 8.6), (x0 - 0.1, 5.4), (c - 0.5 + 0.3 * (i % 2), 3.6), (c + 0.25 - 0.5 * (i % 2), top), (c + 0.5, 3.8), (x1 + 0.1, 5.4), (x1, 8.6)], n=6))
        up(p, m, LIME, 0.56, 0.35, line=0.5)
        p.fill(p.shrink(m, 2) & (p.y > 3.6), LIME, 0.86, 0)
    skull(p, 20, 6.0, 5.2, eye=LIME)
    top = s.pic(8, 4, seed=902)
    drape(top, top.all, SATIN, 0.5, seed=3, gloss=0.5)
    s.box('torso', ring=p, top=top)
    a = s.pic(16, 12, wrap=True, seed=903)
    drape(a, a.y < 9.5, SATIN, 0.42, sleeve_folds(1.6, 112), limb_form(a, 1.2), seed=4, gloss=0.8, soft=0.16)
    # a lime band round the upper arm
    up(a, around(a, 6.2, 6.9), LIME, 0.58, 0.25, tex=limb_form(a))
    a.shade(around(a, 6.4, 6.65), 0.6)
    s.limbs('arm', a, slab(SATIN, 0.5, gloss=0.4))

    def rib(w, h, f):
        q = s.pic(w, h, seed=904)
        ribs(q, q.all, SATIN, 0.46 + FACE[f], form=0.10 - 0.12 * q.y / h)
        if sides(f) and h > 1.2:
            ribs(q, q.rect(-1, h * 0.42, 99, h * 0.42 + 0.27), LIME, 0.66)
        return q
    for k_ in ('hem', 'cuffR', 'cuffRs', 'colside', 'colback', 'colfront'):
        s.box(k_, all=rib)

    s.box('pull', all=slab(LIME, 0.62, 0.2, line=0.3))

    def pocket(q, f):
        if f in ('left', 'right'):
            q.fill(q.rect(0.4, 0.5, 2.6, 0.75), SATIN, 0.0, 0)
            q.fill(q.rect(0.4, 0.75, 2.6, 1.0) & (np.floor(q.x * 4) % 2 == 0), STEEL, 0.7, 0)
            up(q, q.rect(1.9, 0.9, 2.3, 1.9), LIME, 0.64, 0.15)
    s.box('pocket', all=slab(SATIN, 0.5, 0.35, line=0.4, gloss=0.2, then=pocket))
    s.box('pen', all=slab(LIME, 0.62, 0.15, then=lambda q, f: q.fill(q.y < 0.4, STEEL, 0.7, 0)))

    def strap(q, f):
        if flat(f):
            q.shade(np.abs(q.x - q.w / 2) < 0.13, 0.7)
            q.fill(q.y > q.h - 0.5, SATIN, 0.3, 0)
    s.box('strap', all=slab(LIME, 0.58, 0.15, then=strap))
    s.box('clip', all=slab(SATIN, 0.5, 0.25, line=0.4))


def streetcargo():
    more = on_foot(lambda: [box((-3.25, 2.75, -2.0), (1.1, 3.5, 4.0), 'pocket'), box((-3.4, 2.4, -2.1), (1.25, 1.25, 4.2), 'flap')], hide='legs')
    more += on_foot(lambda: [box((-0.4, 0, -0.15), (0.8, 4.0, 0.3), 'strap'), box((-0.5, 0.75, -0.25), (1.0, 0.75, 0.5), 'clip')], at=(-0.4, 4.4, -2.7), hide='legs', anim='dangle', rate=0.3)
    more += leg_ring('band', 4.3, 0.3, 0.42) + leg_band('blouse', 9.75, 1.0, 0.375)
    # a chain from the belt to the pocket
    more.append(chain('leftLeg', (2.55, 0.2, -1.6), 7, rot=(24, 0, -6)))
    return {'slot': 'pants', 'name': 'Bojówki uliczne', 'nameEn': 'Street cargo', 'density': 4, 'parts': trousers(own=True) + more}


def paint_streetcargo(s, t):
    def leg(n):
        p = s.pic(16, 12, wrap=True, seed=911 + n)
        form = limb_form(p, 1.2)
        drape(p, p.all, INK, 0.46, leg_folds(1.5, 113 + n), form, seed=1, soft=0.14, gloss=0.15)
        # panels sewn with grey thread, a zip across each knee
        for pts in ([(4.0, 0), (4.4, 4.2), (4.0, 6.6), (4.4, 12)], [(12.2, 0), (12.4, 12)]):
            seam(p, pts, dark=0.5, light=1.3)
            stitch(p, [(x + 0.42, y) for x, y in pts], '#5e6578', 0.8, 0.4)
        up(p, p.poly([(4.3, 6.4), (8.3, 5.9), (8.3, 6.5), (4.3, 7.0)]), LIME, 0.5, 0.15)
        zp = p.poly([(4.3, 6.55), (8.3, 6.05), (8.3, 6.35), (4.3, 6.85)])
        p.fill(zp, INK, 0.0, 0)
        p.fill(zp & (np.floor(p.x * 4) % 2 == 0), STEEL, 0.7, 0)
        up(p, p.rect(12.9, 1.2, 15.3, 3.8), INK, 0.52, 0.3, line=0.35)
        p.fill(p.rect(12.9, 1.7, 15.3, 1.95), LIME, 0.55, 0)
        return p
    both(s, leg)
    h = s.pic(24, 3, wrap=True, seed=912)
    drape(h, h.all, INK, 0.46, seed=2)
    up(h, around(h, 0, 1.4), LIME, 0.52, 0.3)
    up(h, h.rect(6.8, -0.1, 9.2, 1.5), INK, 0.4, 0.3, line=0.4)
    s.box('hips', ring=h)

    def pocket(q, f):
        if f in ('left', 'right'):
            for x in (1.3, 2.7):
                seam(q, [(x, 0.8), (x, 3.3)], dark=0.5, light=1.3)
            stitch(q, [(0.3, 3.2), (3.8, 3.2)], '#a8d830', 0.7, 0.4)
    s.box('pocket', all=slab(INK, 0.50, 0.4, line=0.4, then=pocket))
    s.box('flap', all=slab(INK, 0.58, 0.35, line=0.4, then=lambda q, f: (stitch(q, [(0.3, 0.95), (4.0, 0.95)], '#a8d830', 0.7, 0.4), up(q, q.rect(1.7, 0.35, 2.5, 1.25), LIME, 0.6, 0.2)) if f in ('left', 'right') else None))
    s.box('strap', all=slab(LIME, 0.58, 0.15, then=lambda q, f: (q.shade(np.abs(q.x - q.w / 2) < 0.13, 0.7), q.fill(q.y > q.h - 0.5, INK, 0.3, 0)) if flat(f) else None))
    s.box('clip', all=slab(INK, 0.56, 0.25, line=0.4))
    b_ = s.pic(16, 0.3, wrap=True, seed=913)
    up(b_, b_.all, LIME, 0.56, 0.2, drop=0)
    s.limbs('band', b_)

    def blouse(q, f):
        if sides(f):
            r = np.random.RandomState(len(f))
            drape(q, q.all, INK, 0.50 + FACE[f], [([(x, 1.0), (x + r.uniform(-0.3, 0.3), 0.1)], 0.3, 0.26) for x in np.arange(0.4, q.w, 0.9)], 0.12 - 0.2 * q.y / q.h, seed=4)
    s.box('blouse', all=slab(INK, 0.5, 0.2, then=blouse))
    chain_tex(s)


def highkicks():
    more = on_foot(lambda: [box((-2.55, 10.75, -4.5), (5.1, 1.5, 7.5), 'sole'), box((-2.6, 10.4, 0.5), (5.2, 1.0, 2.5), 'heel'), box((-2.3, 9.25, -4.25), (4.6, 1.75, 2.25), 'toe'), box((-1.9, 8.5, -3.4), (3.8, 0.9, 1.25), 'toetop'),
                                    box((-1.4, 3.6, -3.2), (2.8, 5.0, 0.8), 'tongue'), box((-2.65, 5.75, -3.4), (5.3, 1.25, 1.75), 'velcro'), box((-0.6, 3.25, 2.3), (1.2, 1.5, 0.6), 'loop')])
    more += on_foot(lambda: laces(3, y0=7.25, step=0.55, z=-3.4, wide=2.6)) + on_foot(lambda: [box((-2.65, 11.1, 0.4), (5.3, 0.75, 2.4), 'air')], glow=True) + leg_band('collar', 4.4, 1.1, 0.75)
    return {'slot': 'shoes', 'name': 'Sneakersy', 'nameEn': 'High-top kicks', 'density': 4, 'parts': shoe(8.0) + more}


def paint_highkicks(s, t):
    p = s.pic(16, 8, wrap=True, seed=921)
    form = limb_form(p, 1.0)
    drape(p, p.all, WHITE, 0.58, [([(4.2, 5.6), (2.4, 4.4), (0.6, 4.6)], 0.4, 0.2)], form, seed=1)
    # panels laid over one another: black at the heel and the eyelets, a lime blade down the side
    up(p, p.poly([(-0.2, -1), (1.3, -1), (1.8, 4.2), (0.8, 9), (-0.2, 9)]) | p.poly([(11.6, -1), (16.2, -1), (16.2, 9), (12.2, 9)]), SATIN, 0.46, 0.35, line=0.3, tex=form * 0.6)
    up(p, p.poly([(3.0, 2.0), (4.9, 1.2), (4.9, 7.2), (3.9, 7.2)]) | p.poly([(9.0, 2.0), (7.1, 1.2), (7.1, 7.2), (8.1, 7.2)]), SATIN, 0.48, 0.3, line=0.3)
    up(p, p.poly([(0.4, 7.2), (3.2, 2.6), (3.8, 3.6), (2.2, 7.2)]), LIME, 0.60, 0.3, line=0.3, tex=form)
    up(p, p.rect(13.4, -1, 14.6, 7.2), WHITE, 0.60, 0.3)
    p.fill(p.rect(13.85, -1, 14.15, 7.2), LIME, 0.6, 0)
    for y in (1.0, 1.8):
        for x in (1.9, 2.6, 3.3):
            p.shade(p.rect(x, y - 0.6, x + 0.25, y - 0.35), 0.5)
    for y in (2.4, 4.0, 5.6):
        for x in (4.5, 7.5):
            up(p, p.ell(x, y, 0.25), LIME, 0.7, 0.2)
    p.fill(p.rect(5.0, -1, 7.0, 7.2), SATIN, 0.1, 0)
    s.box('shoe', ring=p, bottom=slab(WHITE, 0.4), top=slab(SATIN, 0.4))

    def sole(q, f):
        if sides(f):
            q.fill(q.y > q.h - 0.4, SATIN, 0.30, 0)
            q.shade((q.y > q.h - 0.4) & (np.floor(q.x * 4) % 3 == 0), 0.4)
            q.fill(q.rect(-1, 0.55, 99, 0.75), LIME, 0.62, 0)
    s.box('sole', all=slab(WHITE, 0.62, 0.35, then=sole))
    s.box('heel', all=slab(WHITE, 0.60, 0.3, line=0.2))
    s.box('toe', all=slab(WHITE, 0.66, 0.5, then=lambda q, f: (up(q, q.rect(-1, q.h - 0.6, 99, 99), SATIN, 0.5, 0.25)) if sides(f) else [q.shade(q.rect(x, y, x + 0.25, y + 0.25), 0.6) for x in (1.3, 2.0, 2.7) for y in (0.6, 1.2)] and None if f == 'top' else None))
    s.box('toetop', all=slab(SATIN, 0.5, 0.35, line=0.3))
    s.box('tongue', all=slab(SATIN, 0.52, 0.4, line=0.3, gloss=0.2, then=lambda q, f: up(q, q.rect(-1, 0.75, 99, 1.25), LIME, 0.6, 0.2) if sides(f) else None))
    s.box('velcro', all=slab(WHITE, 0.60, 0.3, line=0.3, then=lambda q, f: q.fill(q.rect(-1, 0.5, 99, 0.75), SATIN, 0.4, 0) if sides(f) else None))
    s.box('loop', all=slab(LIME, 0.62, 0.2, then=lambda q, f: q.fill(q.rect(0.35, 0.4, 0.85, 1.1), SATIN, 0.1, 0) if f == 'back' else None))
    s.box('lace', all=slab(LIME, 0.66, 0.12))
    s.box('air', all=lambda w, h, f: (lambda q: q.light(q.rect(0.25, 0.13, w - 0.25, h - 0.13), LIME, 0.62 + 0.25 * (np.cos(q.x * 4.2) > 0.2)))(s.pic(w, h)) if sides(f) else None)
    s.box('collar', all=slab(SATIN, 0.52, 0.45, line=0.3, then=lambda q, f: q.fill(q.rect(0.75, 0.75, q.w - 0.75, q.h - 0.75), LIME, 0.4, 0) if f == 'top' else None))


MADE = {
    'hoodie': (hoodie, paint_hoodie), 'leather': (leather, paint_leather), 'suit': (suit, paint_suit), 'tracksuit': (tracksuit, paint_tracksuit), 'varsity': (varsity, paint_varsity), 'puffer': (puffer, paint_puffer),
    'knightarmor': (knightarmor, paint_knightarmor), 'samuraiarmor': (samuraiarmor, paint_samuraiarmor), 'cybersuit': (cybersuit, paint_cybersuit), 'wizardrobe': (wizardrobe, paint_wizardrobe),
    'jeans': (jeans, paint_jeans), 'camo': (camo, paint_camo), 'joggers': (joggers, paint_joggers), 'knightlegs': (knightlegs, paint_knightlegs), 'samurailegs': (samurailegs, paint_samurailegs), 'cyberpants': (cyberpants, paint_cyberpants),
    'sneakers': (sneakers, paint_sneakers), 'boots': (boots, paint_boots), 'goldshoes': (goldshoes, paint_goldshoes), 'cyberboots': (cyberboots, paint_cyberboots), 'knightboots': (knightboots, paint_knightboots),
    'goldbracelets': (goldbracelets, paint_goldbracelets), 'cybergauntlets': (cybergauntlets, paint_cybergauntlets), 'knightgauntlets': (knightgauntlets, paint_knightgauntlets),
    'ninjagarb': (ninja, paint_ninja), 'ninjapants': (ninjapants, paint_ninjapants), 'tabi': (tabi, paint_tabi), 'ninjabracers': (ninjahands, paint_ninjahands),
    'dragonmail': (dragonmail, paint_dragonmail), 'dragonlegs': (dragonlegs, paint_dragonlegs), 'dragonboots': (dragonboots, paint_dragonboots), 'dragonclaws': (dragonclaws, paint_dragonclaws),
    'royalcoat': (royalcoat, paint_royalcoat), 'streetjacket': (bomber, paint_bomber), 'streetcargo': (streetcargo, paint_streetcargo), 'highkicks': (highkicks, paint_highkicks),
}
PAINT = {iid: fn for iid, (_, fn) in MADE.items()}


def items(season):
    global box, part, lit, spike, glint, W
    import gen_wardrobe
    box, part, lit, spike, glint, W = season.box, season.part, season.lit, season.spike, season.glint, gen_wardrobe
    return {iid: make() for iid, (make, _) in MADE.items()}
