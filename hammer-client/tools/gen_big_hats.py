"""The big hats and halos of the Sklep (30 December, players: the old ones look small, flat and cheap next to the seasons'): the
first hats and halos made anew under their old ids, and new ones. Built and painted like the things of the seasons
(season_kit.Pic, gen_season's Sheet): shapes that stand out, several stuffs on one thing, light that moves where it means
something. A hat with an open front ends over the eyes (y −4).

gen_season.py takes them in with the seasons' things (BIG: no season, the plain id).
    python3 tools/gen_season.py --sheet out.png crown tophat … --solo --yaw 0,180,30     look at them
"""
import math

import numpy as np

import season_kit as K
from season_kit import ramp

box = part = lit = flames = glint = spike = None  # from gen_season, see items()

GOLD = ramp('#3a1a06', '#6e3a0b', '#a66614', '#d59226', '#f4bf45', '#ffe084', '#fff7d0')
SILVER = ramp('#171b26', '#2f3646', '#525c70', '#7f8a9f', '#aeb8ca', '#dce3ee', '#ffffff')
STEEL = ramp('#0d0f14', '#1b1f28', '#2d3340', '#454d5d', '#667084', '#8f9ab0', '#c4cddd', '#f2f6fc')
BONE = ramp('#2c2219', '#4d3f31', '#776651', '#a08d72', '#c6b595', '#e4d8bd', '#faf4e4')
FUR = ramp('#8d99b5', '#b3bfd6', '#d2dbea', '#e9eff8', '#f8fbff', '#ffffff')
RUBY = ramp('#45030c', '#860918', '#cc1a2c', '#f84a4a', '#ff9a86', '#ffe2d2')
SAPPHIRE = ramp('#06124c', '#0c2a96', '#1f5ae0', '#4f94ff', '#a0ccff', '#eaf5ff')
EMERALD = ramp('#03301c', '#066036', '#0fa45a', '#3ddb86', '#9cf8c2', '#ecfff4')
AMETHYST = ramp('#26085a', '#4a149c', '#7c34dc', '#ac6cff', '#d6b0ff', '#f7ecff')
PEARL = ramp('#8b8496', '#b7b0c2', '#d9d4e2', '#f0edf5', '#fdfcff', '#ffffff')
CRIMSON = ramp('#1f0308', '#3f0710', '#680d1a', '#921626', '#bd2734', '#e0504e')
LEATHER = ramp('#170b06', '#2b160c', '#472614', '#66391e', '#87502c', '#ab7044', '#d29a68')
STARLIGHT = ramp('#ffcf6a', '#ffe7a6', '#fff8dc', '#ffffff')
sides = lambda f: f not in ('top', 'bottom')  # noqa: E731


# ───────────────────────────── building ─────────────────────────────
class Build:
    """The parts of a thing on the head, one after the other; what hangs on another part names its number."""

    def __init__(self, bone='head'):
        self.bone, self.parts = bone, []

    def add(self, p):
        p['boxes'] = [dict(q) for q in p['boxes']]  # (the same boxes may stand in several parts)
        self.parts.append(p)
        return len(self.parts) - 1

    def on(self, *boxes, **more):
        """Boxes given where they sit on the head."""
        return self.add({'bone': self.bone, 'pivot': [0, 0, 0], 'boxes': list(boxes), **more})

    def at(self, pivot, *boxes, rot=(0, 0, 0), **more):
        """Boxes given round their own point, turned there."""
        p = {'bone': self.bone, 'pivot': [round(c, 4) for c in pivot], 'boxes': list(boxes), **more}
        if any(rot):
            p['rot'] = [round(c, 3) for c in rot]
        return self.add(p)

    def tube(self, pts, wide, tex, flat=1.0, lap=0.18, parent=None, anim=None, one=False, **more):
        """A horn, a tail, the tip of a cap: a chain of boxes from point to point (tex0, tex1 …; `one`: all the same picture),
        wide[i] thick each, `flat`: how deep they are for their width. anim: how the whole chain moves, on its first piece."""
        first = None
        for i, (a, b) in enumerate(zip(pts, pts[1:])):
            d = [q - p for p, q in zip(a, b)]
            ln = math.sqrt(sum(c * c for c in d))
            w = wide[i]
            q = dict(more)
            if parent is not None:
                q['parent'] = parent
            if first is not None and anim:
                q['parent'] = first
            elif anim:
                q.update(anim)
            n = self.at(a, box((round(-w / 2, 3), round(-ln - w * lap / 2, 3), round(-w * flat / 2, 3)), (round(w, 3), round(ln + w * lap, 3), round(w * flat, 3)), tex if one else f'{tex}{i}'), rot=aim(d), **q)
            first = n if first is None else first
        return first

    def round(self, n, r, y, boxes, a0=0.0, x=0.0, z=0.0, only=None, **more):
        """The same boxes n times round a middle, given for the one at z = +r (boxes(i) → list, or a list)."""
        for i in range(n):
            if only is None or i in only:
                a = a0 + i * 360 / n
                rad = math.radians(a)
                self.at((x + r * math.sin(rad), y, z + r * math.cos(rad)), *(boxes(i) if callable(boxes) else boxes), rot=(0, a, 0), **more)


def aim(d):
    """The turn (degrees) that points a box's up along d."""
    ln = math.sqrt(sum(c * c for c in d)) or 1
    x, y, z = (c / ln for c in d)
    return (math.degrees(math.asin(max(-1, min(1, -z)))), 0, math.degrees(math.atan2(x, -y)) if abs(x) + abs(y) > 1e-6 else 0)


def euler(m):
    """The turn (degrees, x first, then y, then z – the game's order) of a matrix."""
    return tuple(round(math.degrees(v), 3) for v in (math.atan2(m[2, 1], m[2, 2]), math.asin(max(-1, min(1, -m[2, 0]))), math.atan2(m[1, 0], m[0, 0])))


def around(axis, deg):
    c, q = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return np.array({'x': [[1, 0, 0], [0, c, -q], [0, q, c]], 'y': [[c, 0, q], [0, 1, 0], [-q, 0, c]], 'z': [[c, -q, 0], [q, c, 0], [0, 0, 1]]}[axis])


def disc(r, y, h, tex, n=5, rz=None, cx=0.0, cz=0.0, inflate=0.0, same=False):
    """A round plate or drum: n strips side by side from the back to the front (tex0 = the one at the back); same: the front
    ones share the pictures of the back ones (a drum whose top nobody sees)."""
    rz = rz or r
    out = []
    for i in range(n):
        z1 = rz - 2 * rz * i / n
        z0 = z1 - 2 * rz / n
        half = round(4 * r * math.sqrt(max(0.05, 1 - ((z0 + z1) / 2 / rz) ** 2))) / 4
        out.append(box((round(cx - half, 3), y, round(cz + z0, 3)), (2 * half, h, round(z1 - z0, 3)), f'{tex}{min(i, n - 1 - i) if same else i}', inflate))
    return out


def ball(at, d, tex):
    """A round thing out of three blocks (a small one out of two)."""
    out = []
    for x, y, z in ((1.0, 0.6, 0.6), (0.6, 1.0, 0.6), (0.6, 0.6, 1.0), (0.83, 0.83, 0.83)) if d >= 1.8 else ((1.0, 0.66, 0.84), (0.66, 1.0, 0.84)):
        w, h, q = (round(v * d, 3) for v in (x, y, z))
        out.append(box((round(at[0] - w / 2, 4), round(at[1] - h / 2, 4), round(at[2] - q / 2, 4)), (w, h, q), tex))
    return out


def coin(at, r, z, d, tex, inflate=0.0):
    """A round plate that looks forwards: three blocks, each a hair flatter than the one before."""
    return [box((round(at[0] - w * r, 3), round(at[1] - h * r, 3), round(z + e, 3)), (round(2 * w * r, 3), round(2 * h * r, 3), round(d - 2 * e, 3)), f'{tex}{i}', inflate)
            for i, (w, h, e) in enumerate(((1.0, 0.5, 0.0), (0.5, 1.0, 0.05), (0.8, 0.8, 0.10)))]


def star(at, phase=0.0, rate=1.0, scale=0.42, tex='star', **more):
    """A star of light that opens now and then (a smaller picture than the seasons', as big in the game)."""
    return {'bone': 'head', 'pivot': list(at), 'scale': round(scale * 1.4, 3), 'anim': 'glint', 'glow': True, 'phase': phase, 'rate': rate, **more, 'boxes': [box((-2.5, -2.5, 0), (5, 5, 0), tex), box((0, -2.5, -2.5), (0, 5, 5), tex + 'side')]}


def orbit(b, n, r, y, rate, tex, size=7, scale=0.3, dy=1.0, **more):
    """Things that go round the head."""
    for i in range(n):
        b.add({'bone': 'head', 'pivot': [0, round(y + dy * ((i * 2) % 3 - 1), 3), r], 'scale': scale if not isinstance(scale, (tuple, list)) else scale[i % len(scale)], 'anim': 'orbit', 'glow': True, 'phase': round(i * math.tau / n, 4), 'rate': rate if not isinstance(rate, (tuple, list)) else rate[i % len(rate)],
               'boxes': [box((-size / 2, -size / 2, 0), (size, size, 0), tex), box((0, -size / 2, -size / 2), (0, size, size), tex + 'side')], **more})


def mirrored(b):
    """A box for the other side."""
    return {**b, 'origin': [-(b['origin'][0] + b['size'][0]), *b['origin'][1:]], 'mirror': not b['mirror']}


# ───────────────────────────── painting ─────────────────────────────
def crop(p, x0, y0, w, h):
    """A window of a picture (model pixels)."""
    out = K.Pic(w, h, p.k, False, p.seed)
    a, b = round(x0 * p.k), round(y0 * p.k)
    for f in ('rgb', 'a', 'g'):
        src = getattr(p, f)[max(0, b):b + out.H, max(0, a):a + out.W]
        getattr(out, f)[:src.shape[0], :src.shape[1]] = src
    return out


def paint_disc(s, tex, r, side, top=None, bottom=None, rz=None, n=5):
    """The strips of a disc(): one picture for its whole top (seen from above, the front at the lower edge), side(w, h, face)."""
    rz = rz or r
    for i in range(segments(s, tex)):
        w, _, d = s.size(f'{tex}{i}')
        win = lambda p: crop(p, r - w / 2, 2 * rz * i / n, w, d) if isinstance(p, K.Pic) else p or side  # noqa: E731
        s.box(f'{tex}{i}', top=win(top), bottom=win(bottom), all=side)


def segments(s, tex):
    """How many pieces a tube() has here."""
    n = 0
    while any(k.split('~')[0].removesuffix('_g') == f'{tex}{n}' for k in s.areas):
        n += 1
    return n


def fur(mat=FUR, v=0.66, seed=1, size=1.5, long=1.7):
    def fn(w, h, f):
        q = K.Pic(w, h, 4, seed=seed)
        K.fur(q, q.all, mat, v + K.FACE_LIGHT[f] * 0.8, seed + len(f), size, long)
        return q
    return fn


def stuff(mat, v=0.45, seed=1, folds=0.5, grain=0.10, then=None, light=0.8, low=0.0):
    """Velvet, felt, silk: soft folds; low: how much darker towards the lower edge (where the next piece covers it)."""
    def fn(w, h, f):
        q = K.Pic(w, h, 4, seed=seed)
        g = q.noise(3.0, seed + len(f), 3, sy=2.2) - 0.5
        q.fill(q.all, mat, v + K.FACE_LIGHT[f] * light + g * folds + (q.grain(seed) - 0.5) * grain - (low * (q.y / max(h, 0.1)) ** 2 if sides(f) else 0), 0.4)
        if then:
            then(q, f)
        return q
    return fn


def horn(s, tex, mat, v0=0.36, v1=0.86, seed=1, rings=1.1, line=0.45, tip=None, tips=0, then=None):
    """A horn's pieces: rings of growth, lighter towards the tip (tip: another material for the last `tips` pieces)."""
    n = segments(s, tex)
    for i in range(n):
        def fn(w, h, f, i=i):
            q = K.Pic(w, h, 4, seed=seed + i)
            up = (i + 1 - q.y / h) / n
            m = tip if tip is not None and i >= n - tips else mat
            side = np.cos((q.x / w - 0.40) * math.pi * 0.9) * 0.20 - 0.10
            ring = np.where(((q.y + 0.22 * np.sin(q.x * 2.4 + i)) % rings) < 0.30, -0.15, 0.03)
            q.fill(q.all, m, v0 + (v1 - v0) * up + side + ring + K.FACE_LIGHT[f] * 0.7 + 0.12 * (q.noise(1.1, i, 2, sy=0.6) - 0.5), 0.4)
            if line and sides(f):
                q._over(q.edge_all() & ((q.x < 0.25) | (q.x > w - 0.25)), m[0] * 0.8, line)
            if then:
                then(q, f, i, up)
            return q
        s.box(f'{tex}{i}', all=fn)


def pearls(s, tex, mat=PEARL, v=0.66, glow=False):
    def fn(w, h, f):
        q = K.Pic(w, h, 4, seed=5)
        d = np.hypot(q.x / w - 0.32, q.y / h - 0.30)
        (q.light if glow else q.fill)(q.all, mat, v + 0.36 - d * 0.66 + K.FACE_LIGHT[f] * 0.8)
        return q
    s.box(tex, all=fn)


def stone(mat, v=0.5, seed=1, setting=None, glow=False):
    """A cut stone; setting: the metal round it."""
    def fn(w, h, f):
        q = K.Pic(w, h, 4, seed=seed)
        if setting is not None:
            q.relief(q.all, setting, 0.58 + K.FACE_LIGHT[f], 0.3, line=0.4, drop=0)
            if f not in ('front', 'back', 'left', 'right') or min(w, h) < 1:
                return q
            K.gem_pic(q, q.ell(w / 2, h / 2, w / 2 - 0.42, h / 2 - 0.42), mat, v, lit=glow, halo=0.5 if glow else 0)
        else:
            K.gem_pic(q, q.all, mat, v + K.FACE_LIGHT[f], lit=glow)
        return q
    return fn


def shine(s, tex='star', mat=STARLIGHT):
    s.cross(tex, K.star_pic(s.pic(5, 5), 2.5, 2.5, 2.45, mat))


# ═════════════════════════════ hats made anew ═════════════════════════════
# ───────────────────────────── Korona: an emperor's – ermine, crimson velvet, four golden arches ─────────────────────────────
def crown():
    b = Build()
    b.on(box((-4, -9.9, -4), (8, 2.7, 8), 'band', inflate=0.85), box((-4, -7.5, -4), (8, 1.2, 8), 'ermine', inflate=1.08),
         box((-4.3, -11.9, -4.3), (8.6, 2.4, 8.6), 'puff0'), box((-3.5, -13.3, -3.5), (7, 1.6, 7), 'puff1'), box((-2.2, -14.2, -2.2), (4.4, 1.1, 4.4), 'puff2'))
    # the arches meet over the velvet; pearls run up along them
    for a in range(0, 360, 90):
        rad = math.radians(a)
        q = lambda r, y: (r * math.sin(rad), y, r * math.cos(rad))  # noqa: E731
        b.tube([q(5.0, -10.4), q(5.5, -13.0), q(4.4, -15.2), q(1.6, -16.4), q(0, -16.5)], (1.15, 1.05, 1.0, 0.95), 'arch', flat=0.8)
        for r, y in ((5.75, -11.9), (5.55, -14.1), (3.4, -16.4)):
            b.at(q(r, y), *ball((0, 0, 0), 0.95, 'bead'))
        # a lily on the band at the foot of every arch
        b.at(q(5.05, -10.2), box((-0.75, -2.5, 0.35), (1.5, 2.8, 0.8), 'lily'), box((-1.9, -1.8, 0.3), (1.3, 1.2, 0.7), 'petal'), box((0.6, -1.8, 0.3), (1.3, 1.2, 0.7), 'petal', mirror=True), rot=(0, a, 0))
        b.at((*q(5.65, -12.9)[:2], q(5.65, -12.9)[2]), box((-0.6, -0.6, -0.45), (1.2, 1.2, 0.9), 'petal2'), rot=(0, a, 45))
    # lower points at the corners, each with a stone
    for a in range(45, 360, 90):
        rad = math.radians(a)
        b.at((6.2 * math.sin(rad), -10.4, 6.2 * math.cos(rad)), box((-0.9, -1.9, -0.45), (1.8, 2.4, 0.9), 'point'), rot=(0, a, 0))
        b.at((6.2 * math.sin(rad), -12.7, 6.2 * math.cos(rad)), *ball((0, 0, 0), 1.5, 'drop'))
    for a, tex in ((0, 'sapphire'), (90, 'emerald'), (180, 'ruby'), (270, 'emerald')):
        rad = math.radians(a)
        b.at((4.95 * math.sin(rad), -8.75, 4.95 * math.cos(rad)), box((-1.55, -1.4, -0.35), (3.1, 2.8, 1.0), tex), rot=(0, a, 0))
    b.at((0, -17.4, 0), *ball((0, 0, 0), 2.2, 'orb'), box((-1.35, -0.3, -1.35), (2.7, 0.6, 2.7), 'orbring'))
    b.at((0, -18.9, 0), box((-0.75, -0.75, -0.75), (1.5, 1.5, 1.5), 'tip'), rot=(35, 0, 45), glow=True, anim='pulse')
    b.add(star((0.9, -9.6, -6.2), 0.0, 1.1, 0.34))
    b.add(star((-5.4, -13.4, -4.4), 2.4, 1.6, 0.34))
    b.add(star((5.4, -15.0, -1.0), 4.3, 1.9, 0.34))
    return {'slot': 'hat', 'name': 'Korona', 'nameEn': 'Crown', 'density': 4, 'parts': b.parts}


def paint_crown(s, t):
    p = s.pic(32, 2.7, wrap=True, seed=601)
    p.relief(p.all, GOLD, 0.46, 0.4, drop=0, tex=(p.noise(1.4, 1, 2) - 0.5) * 0.12)
    p.relief(p.rect(-1, -1, 33, 0.55), GOLD, 0.66, 0.3, line=0.35)
    p.relief(p.rect(-1, 2.15, 33, 9), GOLD, 0.66, 0.3, line=0.35)
    for i in range(16):
        x = 1 + 2 * i
        if i % 4 in (0, 3):
            p.relief(p.poly([(x, 0.72), (x + 0.62, 1.35), (x, 1.98), (x - 0.62, 1.35)]), GOLD, 0.7, 0.3, line=0.55)
            K.gem_pic(p, p.poly([(x, 0.95), (x + 0.36, 1.35), (x, 1.75), (x - 0.36, 1.35)]), RUBY if i % 8 < 4 else SAPPHIRE, 0.6)
        p.relief(p.ell(x + 1, 1.35, 0.27), PEARL, 0.75, 0.25, line=0.3)
    s.box('band', ring=p, top=(lambda q: (q.cut(q.all), q)[1])(s.pic(8, 8)))

    def ermine(w, h, f):
        q = fur(FUR, 0.72, 602, 1.3, 1.4)(w, h, f)
        if sides(f):
            for i in range(int(w / 2)):
                x, y = 1 + 2 * i, 0.45 + 0.36 * (i % 2)
                q.put(q.poly([(x - 0.22, y - 0.3), (x + 0.22, y - 0.3), (x + 0.12, y + 0.42), (x - 0.12, y + 0.42)]), '#1a1420')
        return q
    s.box('ermine', all=ermine)

    def gather(q, f):
        # the velvet is gathered under the arches: folds that run up to the middle
        if sides(f):
            u = np.abs((q.x / q.w * 4) % 1 - 0.5)
            q.shade(u > 0.42, 0.72)
            q.shade((u < 0.14), 1.10)
        else:
            ang = np.arctan2(q.y - q.h / 2, q.x - q.w / 2)
            q.shade(np.abs((ang / math.tau * 12) % 1 - 0.5) > 0.40, 0.74)
    for i in range(3):
        s.box(f'puff{i}', all=stuff(CRIMSON, 0.56 + 0.05 * i, 603 + i, 0.34, then=gather, light=1.1))
    gold = K.plate(GOLD, bevel=0.4, v=0.58, seed=606, tex=0.05, line=0.4)
    for i in range(4):
        s.box(f'arch{i}', all=K.plate(GOLD, bevel=0.4, v=0.56 + 0.03 * i, seed=606 + i, tex=0.05, line=0.4, then=lambda q, f: q.put(q.rect(q.w / 2 - 0.13, 0, q.w / 2 + 0.13, q.h), GOLD[1], 0.55) if sides(f) else None))
    for k_ in ('lily', 'petal', 'petal2', 'point'):
        s.box(k_, all=gold)
    pearls(s, 'bead')
    pearls(s, 'drop', K.blend(PEARL, GOLD, 0.12), 0.7)
    for k_, mat in (('ruby', RUBY), ('emerald', EMERALD), ('sapphire', SAPPHIRE)):
        s.box(k_, all=stone(mat, 0.40, 607, GOLD))
    pearls(s, 'orb', GOLD, 0.66)
    s.box('orbring', all=gold)
    s.box('tip', all=stone(RUBY, 0.36, 608, None, True))
    shine(s)


# ───────────────────────────── Cylinder: an inventor's – silk, a crimson band, brass goggles that glow, a card ─────────────────────────────
SILK = ramp('#060609', '#0e0e14', '#191922', '#272733', '#3b3b4c', '#5d5d76', '#9393b0')
BRASS = ramp('#2a1406', '#54290c', '#844816', '#b57026', '#dc9c42', '#f6cc78', '#fff0c4')
TEAL = ramp('#03403e', '#067a72', '#12b8a4', '#48ecd0', '#b4fff0', '#f2fffc')


def tophat():
    b = Build()
    b.on(*disc(6.6, -9.4, 0.9, 'brim', 7, 7.4), *disc(4.6, -12.4, 3.2, 'low', same=True), *disc(4.6, -15.6, 3.2, 'low', same=True), *disc(4.9, -18.4, 2.85, 'high'))
    b.on(*disc(4.95, -11.5, 2.1, 'ribbon', same=True))
    # the brim curls up at the sides
    for x in (-1, 1):
        b.at((x * 5.9, -8.95, 0), box((0 if x > 0 else -2.6, -0.45, -5.2), (2.6, 0.9, 10.4), 'wing', mirror=x < 0), rot=(0, 0, -x * 24))
        b.at((x * 8.0, -9.9, 0), box((0 if x > 0 else -1.5, -0.42, -3.9), (1.5, 0.84, 7.8), 'curl', mirror=x < 0), rot=(0, 0, -x * 68))
    # goggles on the band: brass rims, glass that shines, a leather strap
    b.on(*disc(4.85, -14.75, 1.4, 'strap', same=True))
    for x in (-1, 1):
        c = (x * 2.2, -13.95)
        b.on(*coin(c, 2.1, -6.0, 1.7, 'rim'), box((c[0] - 1.3, c[1] - 1.3, -6.25), (2.6, 2.6, 0.5), 'lens'))
        b.on(box((c[0] - 1.3, c[1] - 1.3, -6.25), (2.6, 2.6, 0.5), 'lens_g', 0.03), glow=True)
        b.on(box((x * 4.0 - 0.45, -14.55, -5.6), (0.9, 1.2, 1.4), 'bridge'))
    b.on(box((-0.5, -14.4, -6.15), (1.0, 0.8, 0.9), 'bridge'))
    # two gears on the left, one turns the other; two cards in the band on the right
    b.at((4.9, -13.2, 0.9), box((0, -2.4, -2.4), (0.35, 4.8, 4.8), 'gear'))
    b.at((5.0, -16.3, 2.9), box((0, -1.6, -1.6), (0.3, 3.2, 3.2), 'gear2'), rot=(14, 0, 0))
    b.on(*ball((5.35, -13.2, 0.9), 1.3, 'hub'), *ball((5.35, -16.3, 2.9), 0.9, 'hub'))
    b.at((-4.7, -10.3, -2.4), box((-1.6, -5.0, -0.15), (3.2, 5.0, 0.3), 'card'), rot=(-6, 58, -10))
    b.at((-5.0, -10.3, -0.6), box((-1.6, -4.7, -0.15), (3.2, 4.7, 0.3), 'card2'), rot=(-4, 74, 9))
    b.on(box((-1.1, -11.75, -5.75), (2.2, 2.5, 0.7), 'buckle'))
    b.add(star((-1.3, -14.8, -6.7), 1.0, 1.3))
    b.add(star((3.0, -14.6, -6.7), 3.6, 1.8, 0.34))
    return {'slot': 'hat', 'name': 'Cylinder', 'nameEn': 'Top hat', 'density': 4, 'parts': b.parts}


def silk(seed, v=0.42, trim=None):
    """Brushed silk: a light that stands on it in long upright streaks."""
    def fn(w, h, f):
        q = K.Pic(w, h, 4, seed=seed)
        if sides(f):
            u = q.x / max(w, 0.1)
            sheen = 0.34 * np.exp(-((u - 0.24) / 0.10) ** 2) + 0.16 * np.exp(-((u - 0.80) / 0.06) ** 2) if w > 3 else 0.06
            q.fill(q.all, SILK, v - 0.10 + sheen + 0.20 * (q.noise(0.7, seed, 2, sy=9) - 0.5) + K.FACE_LIGHT[f], 0.35)
        else:
            r = np.hypot(q.x - w / 2, q.y - h / 2)
            q.fill(q.all, SILK, v + 0.08 + 0.10 * np.sin(r * 3) + 0.2 * (q.noise(1.2, seed, 2) - 0.5) + K.FACE_LIGHT[f], 0.35)
        if trim:
            trim(q, f)
        return q
    return fn


def gear(q, cx, cy, r, mat, teeth=8, v=0.56, spokes=4):
    """A wheel with broad teeth: a bright rim, a dark plate sunk into it, spokes and a hub over it."""
    a, d = np.arctan2(q.y - cy, q.x - cx), np.hypot(q.x - cx, q.y - cy)
    u = np.abs(((a / math.tau * teeth) % 1) - 0.5) * 2          # 0 in the middle of a tooth, 1 between two
    whole = d < np.where(u < 0.54, r, r * 0.77)
    lit_ = np.clip(-(q.x - cx) * 0.55 - (q.y - cy) * 0.84, -r, r) / r
    q.fill(whole, mat, v + 0.14 * lit_, 0.15)
    q.fill(q.edge(whole), mat, 0.12 + 0.10 * (lit_ > 0.3), 0)
    q.fill((d < r * 0.56), mat, 0.20 - 0.10 * lit_, 0)
    for i in range(spokes):
        w = i * math.tau / spokes
        q.fill(q.line([(cx, cy), (cx + math.cos(w) * r * 0.54, cy + math.sin(w) * r * 0.54)], max(0.26, r * 0.15)), mat, v + 0.02, 0)
    q.fill((d < r * 0.66) & (d >= r * 0.56), mat, v + 0.20 - 0.24 * lit_, 0)
    q.fill(d < r * 0.24, mat, v + 0.22 + 0.1 * lit_, 0)
    return whole


def paint_tophat(s, t):
    top = s.pic(13.2, 14.8, seed=611)
    r = np.hypot((top.x - 6.6) / 8, (top.y - 7.4) / 7.4)
    top.fill(top.all, SILK, 0.50 + 0.16 * np.sin(r * 5 + 0.6) + 0.18 * (top.noise(1.6, 1, 2) - 0.5), 0.35)

    def edge(q, f):
        if sides(f):
            q.relief(q.rect(-1, q.h - 0.35, 99, 9), BRASS, 0.6, 0.2, drop=0)
    paint_disc(s, 'brim', 6.6, silk(612, 0.5, edge), top, silk(613, 0.36), 7.4, 7)
    lid = s.pic(9.8, 9.8, seed=614)
    q = np.hypot(lid.x - 4.9, lid.y - 4.9)
    lid.fill(lid.all, SILK, 0.52 + 0.10 * np.cos(q * 2.2) + 0.16 * (lid.noise(1.2, 2, 2) - 0.5), 0.35)
    lid.relief((q > 3.7) & (q < 4.2), BRASS, 0.62, 0.25, line=0.4)
    for k_, rr, v in (('low', 4.6, 0.42), ('high', 4.9, 0.47)):
        paint_disc(s, k_, rr, silk(615, v, (lambda q, f: q.relief(q.rect(-1, -1, 99, 0.4), SILK, 0.72, 0.2, drop=0) if sides(f) else None) if k_ == 'high' else None), lid if k_ == 'high' else None)

    def satin(q, f):
        if sides(f):
            q.relief(q.rect(-1, -1, 99, 0.35) | q.rect(-1, q.h - 0.35, 99, 9), BRASS, 0.62, 0.2, line=0.3, drop=0.3)
    paint_disc(s, 'ribbon', 4.95, stuff(CRIMSON, 0.60, 617, 0.30, then=satin))
    paint_disc(s, 'strap', 4.85, K.plate(LEATHER, 0.3, 0.46, seed=618, line=0.4, then=lambda q, f: K.stitches(q, [(0, 0.3), (q.w, 0.3)], '#d29a68') if sides(f) else None))
    s.box('wing', all=silk(619, 0.56, edge))
    s.box('curl', all=silk(620, 0.62, lambda q, f: q.relief(q.all if f == 'left' else q.rect(q.w - 0.4, -1, 99, 99) if f in ('top', 'bottom') else ~q.all, BRASS, 0.62, 0.2, drop=0)))
    brass = lambda v=0.58: K.plate(BRASS, 0.45, v, seed=620, tex=0.08, line=0.45)  # noqa: E731
    for i in range(3):
        s.box(f'rim{i}', all=K.plate(BRASS, 0.5, 0.58, seed=621 + i, tex=0.08, line=0.45))
    pearls(s, 'hub', BRASS, 0.6)

    def lens(w, h, f):
        q = K.Pic(w, h, 4, seed=621)
        q.fill(q.all, BRASS, 0.3)
        if f in ('front', 'back'):
            d = np.hypot(q.x - w / 2, q.y - h / 2)
            m = d < 1.24
            q.light(m, TEAL, 0.56 - 0.24 * d + 0.45 * np.exp(-((q.x + q.y - 1.8) / 0.30) ** 2), halo=0.5)
        return q
    s.box('lens', all=lens)
    s.box('bridge', all=brass())
    g = s.pic(4.8, 4.8, seed=622)
    gear(g, 2.4, 2.4, 2.36, BRASS, 9, v=0.66)
    g2 = s.pic(3.2, 3.2, seed=623)
    gear(g2, 1.6, 1.6, 1.56, SILVER, 8, v=0.6)
    for k_, p in (('gear', g), ('gear2', g2)):
        rim = lambda w, h, f, r=p.w: (lambda q: (q.fill((np.abs((q.x if w > h else q.y) - r / 2) < r * 0.3), BRASS if r > 4 else SILVER, 0.4), q)[1])(K.Pic(w, h, 4))  # noqa: E731
        s.box(k_, left=p, right=p.flip(), all=rim)

    def card(suit, red):
        def fn(w, h, f):
            q = K.Pic(w, h, 4, seed=624)
            if f in ('front', 'back'):
                q.fill(q.all, PEARL, 0.80 - 0.1 * q.y / h)
                q._over(q.edge_all(), K.hexc('#8a7f92'), 0.8)
                q.put(suit(q), '#d4152c' if red else '#17131f')
                for x, y in ((0.6, 0.65), (w - 0.6, h - 0.65)):
                    q.put(q.rect(x - 0.26, y - 0.26, x + 0.26, y + 0.26), '#d4152c' if red else '#17131f')
            else:
                q.fill(q.all, PEARL, 0.5)
            return q
        return fn
    s.box('card', all=card(lambda q: q.poly(K.heart_pts(q.w / 2, 1.9, 1.8)), True))
    s.box('card2', all=card(lambda q: q.poly([(q.w / 2, 0.8), (q.w / 2 + 0.85, 1.9), (q.w / 2, 3.0), (q.w / 2 - 0.85, 1.9)]), False))

    def buckle(w, h, f):
        q = brass(0.66)(w, h, f)
        if f == 'front':
            q.put(q.rect(0.55, 0.6, w - 0.55, h - 0.6), CRIMSON[1])
            q.relief(q.rect(w / 2 - 0.18, 0.3, w / 2 + 0.18, h - 0.3), BRASS, 0.7, 0.2, line=0.3)
        return q
    s.box('buckle', all=buckle)
    shine(s, mat=ramp('#8ff5e2', '#d8fff8', '#ffffff'))


# ───────────────────────────── Czapka Mikołaja: heavy red velvet, a brim of thick fur, holly and a golden bell ─────────────────────────────
RED = ramp('#2c0206', '#560610', '#8c0e1a', '#c01a26', '#e63238', '#ff6a5e')
TUFT = ramp('#7c8bb0', '#a4b3d0', '#c8d4e8', '#e4ecf7', '#f8fbff', '#ffffff')
HOLLY = ramp('#04200f', '#0a3a1a', '#125a26', '#1f8036', '#46ab4e', '#8fd97a')


def tufts(b, half, y, h, deep, tex, n=3, bottom=0.35, seed=1):
    """A brim of fur round the head: blocks side by side, no two standing out alike."""
    r = np.random.RandomState(seed)
    for a in range(4):
        for i in range(n):
            w = 2 * half / n
            up, low, out = r.uniform(0, 0.5), r.uniform(0, bottom), r.uniform(0, 0.4)
            b.at((0, 0, 0), box((round(-half + i * w, 3), round(y - up, 3), round(half - deep * 0.4, 3)), (round(w, 3), round(h + up + low, 3), round(deep + out, 3)), f'{tex}{(a + i) % 3}'), rot=(0, a * 90, 0))


def santa():
    b = Build()
    tufts(b, 5.0, -9.0, 2.9, 1.5, 'fur', 3, 0.4, 3)
    for x in (-1, 1):
        for z in (-1, 1):
            b.on(box((x * 5.1 - 0.9, -9.2 - 0.2 * z, z * 5.1 - 0.9), (1.8, 3.1, 1.8), 'corner'))
    b.tube([(0, -8.8, 0), (0.1, -11.3, 0.1), (0.7, -13.5, 0.3), (2.0, -15.3, 0.5)], (9.4, 8.2, 6.8), 'cone', lap=0.10)
    # the end falls over to the side and swings, the pompom on it
    tail = b.tube([(2.0, -14.8, 0.5), (4.2, -16.2, 0.7), (6.4, -16.2, 0.8), (8.0, -14.9, 0.8), (8.7, -12.9, 0.8)], (5.4, 4.6, 3.8, 3.1), 'tail', lap=0.22, anim={'anim': 'dangle', 'rate': 0.22, 'phase': 0.4})
    b.at((8.8, -12.8, 0.8), *[box((x, y, z), (w, h, d), 'pom') for x, y, z, w, h, d in ((-2.0, 0.2, -1.4, 4.0, 2.9, 2.8), (-1.4, -0.4, -1.4, 2.8, 4.1, 2.8), (-1.4, 0.2, -2.0, 2.8, 2.9, 4.0), (-1.7, -0.1, -1.7, 3.4, 3.5, 3.4))], parent=tail, anim='dangle', rate=0.8, phase=1.3)
    # holly on the brim: three leaves, three berries, a bell under them
    for x, y, deg, k_ in ((-1.5, -9.0, -72, 1.0), (1.5, -9.0, 68, 1.0), (0.1, -9.5, 2, 0.9)):
        b.at((-2.4 + x * 0.25, y, -6.5), box((-1.3, -3.8, -0.15), (2.6, 3.9, 0.3), 'leaf'), rot=(-10, 0, deg), scale=k_)
    for x, y in ((-3.0, -8.9), (-1.8, -8.9), (-2.4, -9.8)):
        b.on(*ball((x, y, -6.9), 1.25, 'berry'))
    b.at((-2.4, -8.2, -6.7), box((-0.85, 0, -0.85), (1.7, 1.5, 1.7), 'bell'), box((-1.1, 1.4, -1.1), (2.2, 0.5, 2.2), 'bellrim'), box((-0.3, 1.7, -0.3), (0.6, 0.7, 0.6), 'clapper'), anim='dangle', rate=0.7, phase=0.6)
    b.add(star((-1.9, -7.6, -7.9), 1.4, 1.5, 0.34))
    return {'slot': 'hat', 'name': 'Czapka Mikołaja', 'nameEn': 'Santa hat', 'density': 4, 'parts': b.parts}


def velvet_cone(mat, base, seed, n, more=None):
    """The pieces of a cone of cloth: creases where one bends into the next, folds that run round it."""
    def make(i):
        def fn(w, h, f):
            q = K.Pic(w, h, 4, seed=seed + i)
            g = q.noise(2.6, seed + i + len(f), 3, sx=1.6, sy=0.7) - 0.5
            wrap = 0.12 * np.sin((q.y + 0.35 * np.sin(q.x * 1.1 + i)) * 2.9 + i * 1.7)
            q.fill(q.all, mat, base + 0.02 * i + K.FACE_LIGHT[f] * 0.9 + g * 0.42 + (wrap if sides(f) else 0) + (0.14 * np.cos((q.x / w - 0.38) * 3.0) - 0.07), 0.4)
            if sides(f):
                q.shade(q.y > h - 0.45, 0.66)
                q.shade((q.x < 0.25) | (q.x > w - 0.25), 0.80)
            if more:
                more(q, f, i)
            return q
        return fn
    return make


def paint_santa(s, t):
    for i in range(3):
        s.box(f'fur{i}', all=fur(TUFT, 0.70, 631 + i, 1.7, 1.45))
    s.box('corner', all=fur(TUFT, 0.72, 635, 1.5, 1.4))
    s.box('pom', all=fur(TUFT, 0.72, 636, 1.5, 1.3))

    def braid(q, f, i):
        # a golden cord where the fur ends
        if sides(f) and i == 0:
            q.relief(q.rect(-1, q.h - 1.25, 99, q.h - 0.7), GOLD, 0.62, 0.25, line=0.4)
            for x in np.arange(0.2, q.w, 0.75):
                q.put(q.line([(x, q.h - 1.2), (x + 0.3, q.h - 0.75)], 0.2), GOLD[1], 0.7)
    cone = velvet_cone(RED, 0.52, 641, 3, braid)
    tail = velvet_cone(RED, 0.55, 647, 4)
    for i in range(3):
        s.box(f'cone{i}', all=cone(i))
    for i in range(4):
        s.box(f'tail{i}', all=tail(i))
    lf = s.pic(2.6, 3.9, seed=651)
    pts = [(1.3, 0.0), (1.6, 0.7), (2.35, 0.75), (2.0, 1.45), (2.55, 1.95), (2.0, 2.45), (2.3, 3.15), (1.6, 3.2), (1.3, 3.9), (1.0, 3.2), (0.3, 3.15), (0.6, 2.45), (0.05, 1.95), (0.6, 1.45), (0.25, 0.75), (1.0, 0.7)]
    m = lf.poly(pts)
    lf.relief(m, HOLLY, 0.52, 0.6, line=0.7, drop=0)
    lf.fill(m & (np.abs(lf.x - 1.3) < 0.14), HOLLY, 0.92, 0)
    lf.shade(m & (lf.x > 1.4), 0.80)
    s.box('leaf', front=lf, back=lf.flip())
    pearls(s, 'berry', RED, 0.72)
    gold = K.plate(GOLD, 0.5, 0.60, seed=652, tex=0.05, line=0.4)
    for k_ in ('bell', 'bellrim'):
        s.box(k_, all=gold)
    s.box('clapper', all=K.plate(GOLD, 0.2, 0.34, seed=653))
    shine(s)


# ───────────────────────────── Kapelusz czarodzieja: a huge crooked one – night velvet, golden stars, runes that burn in the band ─────────────────────────────
NIGHT = ramp('#0c0626', '#190e44', '#2b1a68', '#43298e', '#6340b4', '#8f66d8')
RUNEFIRE = ramp('#0a4a9a', '#1a8ae6', '#4cc4ff', '#a4ecff', '#f2fdff')


def wizard():
    b = Build()
    b.on(*disc(8.75, -8.9, 0.8, 'brim', 7, 8.4))
    b.tube([(0, -9.5, 0), (0, -12.2, 0.1), (-0.4, -14.8, 0.6), (-0.5, -17.0, 1.8), (0.5, -18.7, 3.4)], (8.6, 7.2, 5.6, 4.2), 'cone', lap=0.14)
    tip = b.tube([(0.5, -18.4, 3.2), (2.2, -19.8, 4.6), (4.3, -19.8, 5.6), (5.9, -18.6, 6.0)], (3.3, 2.5, 1.7), 'tip', lap=0.25, anim={'anim': 'dangle', 'rate': 0.25, 'phase': 0.5})
    # a star on a chain at its very end
    ch = b.at((5.9, -18.5, 6.0), box((-0.15, 0, -0.15), (0.3, 1.5, 0.3), 'chain'), parent=tip, anim='dangle', rate=0.9, phase=1.4)
    b.at((5.9, -15.7, 6.0), box((-1.75, -1.75, -0.35), (3.5, 3.5, 0.7), 'goldstar'), parent=ch)
    # the band: leather with runes, a buckle with an amethyst
    b.on(box((-4.65, -11.9, -4.65), (9.3, 3.1, 9.3), 'band'))
    b.round(4, 4.68, -11.9, [box((-4.65, 0, 0), (9.3, 3.1, 0), 'runes')], glow=True)
    b.on(box((-1.9, -12.6, -5.5), (3.8, 3.7, 1.1), 'buckle'))
    b.at((0, -10.75, -5.9), box((-0.95, -0.95, -0.4), (1.9, 1.9, 0.9), 'stone'), rot=(0, 0, 45), glow=True)
    # crystals grow on the brim
    for x, z, ln, th, rx, rz in ((5.4, -3.4, 3.6, 1.2, -14, 20), (6.4, -2.0, 2.5, 1.0, 6, 34), (4.4, -4.8, 2.2, 0.9, -30, 10)):
        b.add(spike('head', (x, -8.9, z), ln, th, 'shard', rot=(rx, 0, rz)))
    orbit(b, 4, 8.4, -13.6, (0.8, -0.6), 'star', 5, (0.48, 0.36), 1.4)
    b.add(star((-2.6, -15.0, -3.6), 2.0, 1.7, 0.36))
    return {'slot': 'hat', 'name': 'Kapelusz czarodzieja', 'nameEn': 'Wizard hat', 'density': 4, 'frames': 6, 'fps': 7, 'parts': b.parts}


# signs for the band: a flame, a star, a drop, a spark, a ring – never a letter
SIGNS = (['..#..', '.###.', '.#.#.', '##.##', '#####'], ['..#..', '.###.', '#####', '.###.', '..#..'], ['#.#.#', '.###.', '##.##', '.###.', '#.#.#'], ['..#..', '..#..', '.#.#.', '#...#', '.###.'], ['.###.', '#...#', '#.#.#', '#...#', '.###.'])


def moon(q, cx, cy, r, mat, v=0.72):
    m = q.ell(cx, cy, r) & ~q.ell(cx + r * 0.46, cy - r * 0.16, r * 0.82)
    q.relief(m, mat, v, 0.25, line=0.5, drop=0.4)


def paint_wizard(s, t):
    top = s.pic(17.5, 16.8, seed=661)
    r = np.hypot((top.x - 8.75) / 8.75, (top.y - 8.4) / 8.4)
    top.fill(top.all, NIGHT, 0.46 + 0.10 * np.sin(r * 9) + 0.36 * (top.noise(3.0, 1, 3) - 0.5), 0.4)
    top.relief((r > 0.86) & (r < 0.93), GOLD, 0.62, 0.3, line=0.4)
    for i in range(14):
        a = i * math.tau / 14 + 0.2
        top.relief(top.poly(K.star_pts(8.75 + math.cos(a) * 6.5, 8.4 + math.sin(a) * 6.2, 0.62, 0.26, 5, a)), GOLD, 0.78, 0.2, line=0.4)

    def hem(q, f):
        if sides(f):
            q.relief(q.rect(-1, -1, 99, 99) & (q.y > 0.32), GOLD, 0.56, 0.2, line=0.3, drop=0)
    under = stuff(NIGHT, 0.34, 662, 0.4)
    paint_disc(s, 'brim', 8.75, stuff(NIGHT, 0.5, 663, 0.4, then=hem), top, under, 8.4, 7)

    def sky(q, f, i):
        if not sides(f):
            return
        rnd = np.random.RandomState(21 + i * 7 + len(f) * 3)
        if i == 1 and f in ('front', 'back'):
            moon(q, q.w * 0.34, q.h * 0.46, 1.15, GOLD)
            q.relief(q.poly(K.star_pts(q.w * 0.70, q.h * 0.40, 0.72, 0.3, 5)), GOLD, 0.8, 0.2, line=0.45)
        elif i < 4:
            for _ in range(2):
                x, y = rnd.uniform(0.9, q.w - 0.9), rnd.uniform(0.7, q.h - 0.8)
                q.relief(q.poly(K.star_pts(x, y, 0.66 - 0.05 * i, 0.27, 5, rnd.uniform(0, 1))), GOLD, 0.78, 0.2, line=0.45)
        for _ in range(int(q.w * q.h / 3)):
            q.put(q.ell(rnd.uniform(0, q.w), rnd.uniform(0, q.h - 0.4), 0.13), '#cfc0ff')
    cone = velvet_cone(NIGHT, 0.52, 665, 4, sky)
    tip = velvet_cone(NIGHT, 0.56, 671, 3)
    for i in range(4):
        s.box(f'cone{i}', all=cone(i))
    for i in range(3):
        s.box(f'tip{i}', all=tip(i))
    p = s.pic(9.3, 3.1, seed=675)
    K.hide(p, p.all, LEATHER, 0.40, 3, 0.4, 0.5, drop=0)
    p.relief(p.rect(-1, -1, 99, 0.32) | p.rect(-1, 2.4, 99, 9), GOLD, 0.62, 0.25, line=0.4)
    for i in range(5):
        on = 0.5 + 0.5 * math.sin(math.tau * (t - i / 5))
        q = np.zeros((p.H, p.W), bool)
        for j, row in enumerate(SIGNS[i]):
            for k_, ch in enumerate(row):
                q[3 + j, 2 + round(i * 7.2) + k_] = ch == '#'
        p.light(q, RUNEFIRE, 0.34 + 0.60 * on, halo=0.65)
    s.box('band', front=p, back=p, left=p, right=p, all=stuff(LEATHER, 0.3, 675))
    s.box('runes', back=p, front=p.flip())

    def buckle(w, h, f):
        q = K.plate(GOLD, 0.5, 0.60, seed=676, tex=0.05, line=0.45)(w, h, f)
        if f == 'front':
            q.put(q.rect(0.75, 0.75, w - 0.75, h - 0.75), NIGHT[0])
            for x, y in ((0.38, 0.38), (w - 0.38, 0.38), (0.38, h - 0.38), (w - 0.38, h - 0.38)):
                q.relief(q.ell(x, y, 0.3), GOLD, 0.8, 0.25, line=0.4)
        return q
    s.box('buckle', all=buckle)
    s.box('stone', all=stone(AMETHYST, 0.42 + 0.10 * math.sin(math.tau * t), 677, None, True))
    s.box('chain', all=K.plate(GOLD, 0.1, 0.6, seed=678))
    g = s.pic(3.5, 3.5, seed=679)
    g.relief(g.poly(K.star_pts(1.75, 1.85, 1.75, 0.78, 5)), GOLD, 0.66, 0.6, line=0.5, drop=0)
    s.box('goldstar', front=g, back=g.flip())
    for i in range(3):
        s.box(f'shard{i}', all=K.plate(AMETHYST, 0.35, 0.44 + 0.14 * i, seed=680 + i, tex=0.10, line=0.3, amp=0.6))
    shine(s)


# ───────────────────────────── Hełm wikinga: a jarl's – hammered iron, golden bands, fur at the neck, great horns ─────────────────────────────
PELT = ramp('#160d08', '#2c1b10', '#47301e', '#664930', '#8a6746', '#b38f66', '#d9bb92')
IRON = ramp('#111318', '#20242d', '#343a47', '#4d5565', '#6d778a', '#97a2b5', '#ccd5e2')


def viking():
    b = Build()
    b.on(box((-4, -9.0, -4), (8, 2.6, 8), 'band', inflate=0.95), *disc(4.75, -11.6, 2.0, 'domea', same=True), *disc(4.0, -13.1, 1.6, 'domeb', same=True), *disc(2.7, -14.0, 1.0, 'domec', 3, same=True))
    # two golden ribs cross over the dome, a spike where they meet
    for a in (0, 90, 180, 270):
        rad = math.radians(a)
        q = lambda r, y: (r * math.sin(rad), y, r * math.cos(rad))  # noqa: E731
        b.tube([q(5.0, -9.6), q(4.95, -11.7), q(4.1, -13.2), q(2.4, -14.3), q(0, -14.6)], (1.5, 1.4, 1.3, 1.2), 'rib', flat=0.45, lap=0.3)
    b.add(spike('head', (0, -14.4, 0), 2.6, 1.7, 'tip'))
    # the nose guard ends over the eyes, an amber in the brow
    b.on(box((-0.9, -8.6, -5.75), (1.8, 3.7, 0.9), 'nasal'), box((-2.6, -9.5, -5.7), (5.2, 1.7, 0.9), 'brow'))
    b.at((0, -8.8, -6.1), box((-0.8, -0.8, -0.4), (1.6, 1.6, 0.9), 'amber'), rot=(0, 0, 45), glow=True, anim='pulse')
    # fur over the ears and round the neck
    for x in (-1, 1):
        for i, (z, h) in enumerate(((-2.6, 2.9), (0.0, 3.8), (2.6, 4.4))):
            b.on(box((x * 5.0 - 0.9, -6.0, z - 1.3), (1.8, h, 2.7), f'pelt{i}', mirror=x < 0))
    for i, x in enumerate((-3.5, -1.1, 1.3, 3.5)):
        b.on(box((x - 1.3, -6.0, 4.2), (2.6, 4.6 + 0.5 * (i % 2), 1.8), f'peltb{i % 2}'))
    # the horns, with a golden ring at the root and one further up
    for x in (-1, 1):
        pts = [(x * 4.4, -9.4, -0.2), (x * 6.8, -9.8, -0.6), (x * 9.2, -11.2, -1.2), (x * 10.7, -13.6, -1.8), (x * 10.9, -16.4, -2.4), (x * 9.9, -18.9, -3.0), (x * 8.4, -20.6, -3.5)]
        b.tube(pts, (3.3, 3.0, 2.6, 2.1, 1.5, 0.9), 'horn', lap=0.35)
        b.at((x * 5.0, -9.5, -0.3), box((-0.7, -1.95, -1.95), (1.4, 3.9, 3.9), 'ring'), rot=(0, x * 9, x * 10))
        b.at((x * 9.7, -12.0, -1.4), box((-1.45, -0.5, -1.45), (2.9, 1.0, 2.9), 'ring2'), rot=aim((x * 1.5, -2.4, -0.6)))
        # a braid with a golden bead at both temples
        c = b.at((x * 5.0, -4.6, -4.3), box((-0.55, 0, -0.45), (1.1, 3.2, 0.9), 'braid'), box((-0.75, 2.8, -0.65), (1.5, 1.1, 1.3), 'bead'), box((-0.5, 3.8, -0.4), (1.0, 1.3, 0.8), 'end'), anim='dangle', rate=0.6, phase=1.0 + x)
    b.add(star((-1.0, -9.6, -7.0), 0.6, 1.5, 0.34))
    return {'slot': 'hat', 'name': 'Hełm wikinga', 'nameEn': 'Viking helmet', 'density': 4, 'parts': b.parts}


def knot(p, y, high, mat, per=2.0, w=0.3):
    """Two cords that wind round one another, all along a band."""
    for k_ in (0, 1):
        pts = [(x, y + high * math.sin(math.tau * x / per + k_ * math.pi)) for x in np.arange(0, p.w + 0.05, 0.1)]
        for i in range(0, len(pts) - 1):
            over = (int((pts[i][0] / per * 2) + 0.5) + k_) % 2
            p.fill(p.line(pts[i:i + 2], w), mat, 0.86 if over else 0.58, 0)


def hammered(mat, v=0.5, seed=1, line=0.35, then=None):
    """Iron beaten by hand: shallow dents all over it."""
    def fn(w, h, f):
        q = K.plate(mat, 0.4, v, seed=seed, tex=0.06, line=line)(w, h, f)
        ids, e, own = q.cells(max(3, int(w * h / 1.1)), seed + len(f))
        gy, gx = np.gradient(np.minimum(e, 0.45), 0.25)
        q.rgb = np.clip(q.rgb * (1 + np.clip(gx * 0.5 + gy * 0.7, -1, 1) * 0.16)[..., None], 0, 255)
        if then:
            then(q, f)
        return q
    return fn


def paint_viking(s, t):
    p = s.pic(32, 2.6, wrap=True, seed=701)
    p.relief(p.all, IRON, 0.36, 0.4, drop=0)
    p.put(p.rect(-1, 0.5, 33, 2.1), GOLD[0], 0.85)
    knot(p, 1.3, 0.5, GOLD, 2.0, 0.36)
    p.relief(p.rect(-1, -1, 33, 0.48) | p.rect(-1, 2.12, 33, 9), GOLD, 0.60, 0.25, line=0.4)
    s.box('band', ring=p, all=hammered(IRON, 0.4))
    for k_, v in (('domea', 0.52), ('domeb', 0.58), ('domec', 0.64)):
        for i in range(segments(s, k_)):
            s.box(f'{k_}{i}', all=hammered(IRON, v, 702 + i, 0.3))
    for i in range(4):
        s.box(f'rib{i}', all=K.plate(GOLD, 0.4, 0.58, seed=705 + i, tex=0.06, line=0.4, then=lambda q, f: K.rivets(q, [(q.w / 2, q.h / 2)], IRON, 0.32) if f in ('front', 'back') and q.w > 1 else None))
    for i in range(3):
        s.box(f'tip{i}', all=K.plate(GOLD, 0.4, 0.56 + 0.06 * i, seed=709, line=0.4))
    for k_ in ('nasal', 'brow'):
        s.box(k_, all=K.plate(GOLD, 0.45, 0.58, seed=710, tex=0.06, line=0.45, then=lambda q, f: q.put(q.rect(q.w / 2 - 0.13, 0.5, q.w / 2 + 0.13, q.h - 0.5), GOLD[1], 0.6) if f == 'front' and q.h > 2 else None))
    s.box('amber', all=stone(ramp('#5a1c02', '#a84206', '#ee7c12', '#ffb23c', '#ffe08c', '#fff6d6'), 0.24, 711, None, True))
    for k_ in ('pelt0', 'pelt1', 'pelt2', 'peltb0', 'peltb1'):
        s.box(k_, all=fur(PELT, 0.60, 712 + len(k_) + int(k_[-1]), 1.0, 1.5))
    horn(s, 'horn', BONE, 0.42, 0.80, 715, 0.9, 0.5)
    for k_ in ('ring', 'ring2', 'bead'):
        s.box(k_, all=K.plate(GOLD, 0.4, 0.60, seed=716, tex=0.06, line=0.45))

    def braid(q, f):
        if sides(f):
            u = (q.y + np.abs(q.x - q.w / 2) * 0.9) % 0.95
            q.shade(u < 0.28, 0.55)
    for k_ in ('braid', 'end'):
        s.box(k_, all=stuff(ramp('#3a1604', '#6e300a', '#a85a18', '#d88c34', '#f4bc66'), 0.55, 717, 0.2, then=braid))
    shine(s)


# ───────────────────────────── Kapelusz pirata: a captain's who came back – gold braid, a skull with a cold fire in its eyes ─────────────────────────────
PITCH = ramp('#08070a', '#121016', '#1e1b24', '#2e2a37', '#443e50', '#655d74', '#9088a0')
SPIRIT = ramp('#043a38', '#07766a', '#14bc9c', '#56f0c4', '#bcffe8', '#f4fffb')
MACAW = ramp('#3c0410', '#74091c', '#b4142a', '#e83a34', '#ff8246', '#ffc668')


def plume(q, mat, bend=0.16):
    """A soft ostrich plume that fills the picture: wide, its tip curls over, its barbs part here and there."""
    w, h = q.w, q.h
    spine = K.bez((w * 0.42, h - 0.05), (w * (0.42 - bend), h * 0.45), (w * 0.40, h * 0.14), (w * 0.62, h * 0.055), 24)
    s, d, ln = K.along(q, q.all, spine)
    r = q.noise(0.5, 3, 1)
    half = w * 0.40 * np.sin(np.clip(s * 1.05 + 0.10, 0, 1) * math.pi * 0.62) ** 0.7 * (0.86 + 0.14 * np.sin(s * ln * 3.1 + np.sign(d) * 1.3)) * (1 - 0.75 * np.clip(s, 0, 1) ** 5)
    m = (np.abs(d) < half * (0.80 + 0.35 * r)) | ((np.abs(d) < 0.2) & (s < 0.99))
    q.fill(m, mat, 0.30 + 0.52 * s + 0.16 * (1 - np.abs(d) / np.maximum(half, 0.1)) + np.where(((s * ln * 1.3 + np.abs(d) * 1.1) % 0.9) < 0.3, -0.14, 0.05) + np.where(d > 0, -0.07, 0.05), 0.4)
    q._over(q.edge(m), mat[0] * 0.8, 0.55)
    q.put(m & (np.abs(d) < 0.16) & (s < 0.9), mat[-1], 0.75)
    return m


def pirate():
    b = Build()
    # the scarf under it, its ends flutter behind the ear
    b.on(box((-4, -8.2, -4), (8, 2.4, 8), 'scarf', inflate=0.66), box((-5.2, -9.3, -4.4), (10.4, 0.6, 8.8), 'brim'), box((-3.4, -11.4, -2.8), (6.8, 2.4, 5.6), 'crown'))
    b.on(box((4.3, -7.6, 3.2), (1.6, 1.6, 1.6), 'knot'))
    for i, (dz, ln, deg) in enumerate(((0.0, 5.4, 16), (0.8, 4.4, 30))):
        b.at((5.1, -6.4, 4.0 + dz * 0.6), box((-0.95, 0, -0.12), (1.9, ln, 0.24), f'end{i}'), rot=(deg, 20, -8), anim='dangle', rate=1.0, phase=0.8 + i)
    # the brim turned up in front and behind, a braid of gold along its edge
    arch = [(-9.6, -1.9), (-8.0, -3.0), (-6.2, -4.7), (-4.0, -6.4), (-1.6, -7.3), (1.6, -7.3), (4.0, -6.4), (6.2, -4.7), (8.0, -3.0), (9.6, -1.9)]
    for turned, z in ((0, -4.0), (180, 4.0)):
        lean = around('y', turned) @ around('x', -13)
        b.at((0, -8.8, z), box((-9.5, -7.5, -0.4), (19, 7.6, 0.6), 'flap'), rot=euler(lean))
        for (x0, y0), (x1, y1) in zip(arch, arch[1:]):
            q = lean @ np.array([x0, y0, 0])
            b.at((q[0], q[1] - 8.8, q[2] + z), box((-0.1, -0.5, -0.6), (round(math.hypot(x1 - x0, y1 - y0) + 0.35, 3), 1.0, 1.2), 'cord'), rot=euler(lean @ around('z', math.degrees(math.atan2(y1 - y0, x1 - x0)))))
    # the skull and its bones stand out of the front
    c = (0, -12.8, -4.6)
    for deg in (-32, 32):
        b.at((0, -11.8, -4.4), box((-4.0, -0.5, -0.3), (8.0, 1.0, 0.7), 'bone'), box((-4.7, -0.95, -0.35), (1.2, 1.9, 0.8), 'joint'), box((3.5, -0.95, -0.35), (1.2, 1.9, 0.8), 'joint'), rot=euler(around('x', -13) @ around('z', deg)))
    b.at(c, box((-2.1, -2.0, -0.95), (4.2, 3.0, 1.9), 'skull'), box((-1.7, -2.6, -0.7), (3.4, 0.7, 1.5), 'skulltop'), box((-1.35, 0.9, -0.75), (2.7, 1.3, 1.4), 'jaw'), rot=(-13, 0, 0))
    b.at(c, box((-2.1, -2.0, -0.95), (4.2, 3.0, 1.9), 'skull_g', 0.04), rot=(-13, 0, 0), glow=True)
    # three plumes that sweep back over the side, a golden clasp at their foot
    for i, (ln, w, rot, tex) in enumerate(((12.0, 5.2, (-16, 26, 34), 'plumea'), (10.6, 5.0, (-24, 38, 58), 'plumeb'), (8.0, 4.0, (-34, 30, 12), 'plumec'))):
        b.at((5.0, -10.4, -2.2 + 1.3 * i), box((-w / 2, -ln, 0), (w, ln, 0), tex), rot=rot, anim='dangle', rate=0.22, phase=0.7 * i)
    b.at((5.2, -10.4, -4.0), *ball((0, 0, 0), 2.2, 'clasp'))
    b.add(star((5.6, -11.0, -5.4), 1.2, 1.6, 0.36))
    b.add(star((-6.0, -13.0, -4.6), 3.7, 2.0, 0.34))
    return {'slot': 'hat', 'name': 'Kapelusz pirata', 'nameEn': 'Pirate hat', 'density': 4, 'parts': b.parts}


def paint_pirate(s, t):
    p = s.pic(32, 2.4, wrap=True, seed=721)
    K.cloth(p, p.all, CRIMSON, 0.60, 3, 0.10, 0.3)
    for i in range(16):
        x = 1 + 2 * i
        for y, r in ((0.7 + 1.1 * (i % 2), 0.32),):
            p.put(p.ell(x, y, r), '#f4e6d0')
            p.put(p.ell(x, y, 0.12), '#7a1420')
    s.box('scarf', ring=p, all=stuff(CRIMSON, 0.5, 722))
    for k_ in ('end0', 'end1', 'knot'):
        def spots(q, f):
            if min(q.w, q.h) > 1:
                for j in range(int(q.h)):
                    q.put(q.ell(q.w * (0.3 + 0.4 * (j % 2)), 0.7 + j, 0.24), '#f4e6d0')
        s.box(k_, all=stuff(CRIMSON, 0.6, 723, 0.4, then=spots))
    old = lambda v, seed, then=None: (lambda w, h, f: (lambda q: (K.hide(q, q.all, PITCH, v + K.FACE_LIGHT[f], seed, 0.4, 0.4, drop=0), then and then(q, f), q)[2])(K.Pic(w, h, 4, seed=seed)))  # noqa: E731
    s.box('brim', all=old(0.44, 724))
    s.box('crown', all=old(0.40, 725))

    arch = [(-9.6, -1.9), (-8.0, -3.0), (-6.2, -4.7), (-4.0, -6.4), (-1.6, -7.3), (1.6, -7.3), (4.0, -6.4), (6.2, -4.7), (8.0, -3.0), (9.6, -1.9)]
    q = s.pic(19, 7.6, seed=727)
    q_ = [(x + 9.5, y + 7.5) for x, y in arch]
    m = q.poly(q_ + [(17.0, 6.6), (14.0, 7.7), (5.0, 7.7), (2.0, 6.6)])
    K.hide(q, q.all, PITCH, 0.50, 5, 0.5, 0, drop=0)
    q.fill(q.line([(x * 0.86 + 1.33, y + 1.35) for x, y in q_], 0.26), GOLD, 0.66, 0)
    q.shade(q.y > 6.6, 0.7)
    q.cut(~m)
    s.box('flap', front=q, back=q.flip())
    s.box('cord', all=K.plate(GOLD, 0.4, 0.60, seed=728, line=0.4, then=lambda g, f: g.put((((g.x + g.y * 0.8) % 0.85) < 0.25), GOLD[1], 0.75) if f in ('front', 'back', 'top') else None))
    bone = K.plate(BONE, 0.45, 0.62, seed=731, tex=0.10, line=0.45, sy=0.7)
    for k_ in ('bone', 'joint', 'skulltop', 'jaw'):
        def teeth(q, f):
            if k_ == 'jaw' and sides(f):
                for x in np.arange(0.45, q.w, 0.52):
                    q.put(q.rect(x - 0.1, 0.35, x + 0.1, q.h - 0.35), '#1a120c')
        s.box(k_, all=K.plate(BONE, 0.45, 0.64, seed=731, tex=0.10, line=0.45, sy=0.7, then=teeth))

    def skull(w, h, f):
        q = bone(w, h, f)
        if f == 'front':
            for x in (1.18, w - 1.18):
                q.put(q.ell(x, 1.55, 0.85, 0.78), '#0c0a0a')
                q.light(q.ell(x, 1.65, 0.46, 0.42), SPIRIT, 0.80, halo=0.9)
            q.put(q.poly([(w / 2, 2.0), (w / 2 + 0.38, 2.7), (w / 2 - 0.38, 2.7)]), '#0c0a0a')
            q.put(q.line([(2.7, 0.0), (2.4, 0.5), (2.75, 0.8)], 0.2), BONE[0], 0.9)
        return q
    s.box('skull', all=skull)
    for k_, mat in (('plumea', MACAW), ('plumeb', ramp('#7a6a5c', '#a99a8a', '#d2c6b6', '#ece4d6', '#faf6ec', '#ffffff')), ('plumec', ramp('#0a080c', '#1a141c', '#2e2430', '#4a3a4a', '#6e586c', '#9a8296'))):
        w, h, _ = s.size(k_)
        q = s.pic(w, h, seed=733)
        plume(q, mat)
        s.pane(k_, q)
    s.box('clasp', all=K.plate(GOLD, 0.5, 0.62, seed=734, line=0.45, then=lambda q, f: K.gem_pic(q, q.ell(q.w / 2, q.h / 2, 0.5), EMERALD, 0.55) if min(q.w, q.h) > 1.4 else None))
    shine(s)


# ───────────────────────────── Kapelusz kowboja: a marshal's – worn leather, a rolled brim, turquoise in silver, eagle feathers ─────────────────────────────
SADDLE = ramp('#1a0c06', '#351a0c', '#5a3016', '#7e4822', '#a26632', '#c68c50', '#e8bb82')
TURQUOISE = ramp('#04444c', '#0a7a80', '#1cb4b0', '#5ce4d4', '#b8fff0', '#f0fffb')


def cowboy():
    b = Build()
    b.on(*disc(6.0, -9.2, 0.9, 'brim', 5, 8.2), *disc(4.7, -12.2, 3.1, 'crown', 3, same=True))
    # the crown: two humps with the crease between them, pinched in front
    for x in (-1, 1):
        b.at((x * 2.35, -11.9, 0.3), box((-2.0, -4.2, -3.8), (4.0, 4.2, 7.4), 'hump', mirror=x < 0), rot=(-5, x * 5, x * 5))
        b.at((x * 2.2, -11.9, -3.2), box((-1.5, -3.3, -1.6), (3.0, 3.4, 2.0), 'pinch', mirror=x < 0), rot=(-9, x * 14, x * 6))
        # the brim rolls up at the sides
        b.at((x * 5.4, -8.75, 0.2), box((0 if x > 0 else -3.4, -0.45, -5.6), (3.4, 0.9, 11.2), 'side', mirror=x < 0), rot=(0, 0, -x * 26))
        b.at((x * 8.3, -10.2, 0.2), box((0 if x > 0 else -2.2, -0.42, -4.6), (2.2, 0.84, 9.2), 'roll', mirror=x < 0), rot=(0, 0, -x * 66))
        # cords with silver beads
        b.at((x * 5.3, -8.3, 0.4), box((-0.2, 0, -0.2), (0.4, 5.2, 0.4), 'cord'), box((-0.55, 3.0, -0.55), (1.1, 1.0, 1.1), 'bead'), box((-0.45, 5.0, -0.45), (0.9, 1.4, 0.9), 'tassel'), anim='dangle', rate=0.8, phase=1.2 * x)
    b.on(box((-1.0, -14.9, -2.6), (2.0, 3.1, 4.4), 'crease'))
    b.on(*disc(4.95, -11.3, 1.9, 'band', same=True))
    # conchos of silver with turquoise round the band, the star in front
    for a in (62, 118, 180, 242, 298):
        rad = math.radians(a)
        b.at((5.0 * math.sin(rad), -10.35, 5.0 * math.cos(rad)), box((-0.95, -0.95, -0.2), (1.9, 1.9, 0.7), 'concho'), rot=(0, a, 0))
    b.at((0, -11.2, -6.1), box((-2.75, -2.75, -0.3), (5.5, 5.5, 0.6), 'badge'), box((-0.9, -0.75, -0.2), (1.8, 1.8, 1.4), 'stub'))
    b.at((0, -11.05, -6.5), *ball((0, 0, 0), 1.3, 'stone'))
    for i, (ln, rx, rz, tex) in enumerate(((10.0, -14, 30, 'quill'), (8.4, -30, 50, 'quill2'))):
        b.at((4.6, -9.9, -2.4 + 1.2 * i), box((-1.3, -ln, 0), (2.6, ln, 0), tex), rot=(rx, 34, rz), anim='dangle', rate=0.18, phase=i * 1.4)
    b.add(star((1.3, -12.5, -7.0), 0.7, 1.5, 0.36))
    return {'slot': 'hat', 'name': 'Kapelusz kowboja', 'nameEn': 'Cowboy hat', 'density': 4, 'parts': b.parts}


def paint_cowboy(s, t):
    def worn(v, seed, then=None):
        def fn(w, h, f):
            q = K.Pic(w, h, 4, seed=seed)
            K.hide(q, q.all, SADDLE, v + K.FACE_LIGHT[f], seed, 0.55, 0.35, drop=0)
            rub = q.noise(1.8, seed + 5, 3)
            q.shade((rub > 0.66) & (q.inside(q.all) >= 0), 1.12)
            if then:
                then(q, f)
            return q
        return fn

    top = s.pic(12, 16.4, seed=741)
    r = np.hypot((top.x - 6) / 7.6, (top.y - 8.2) / 8.2)
    K.hide(top, top.all, SADDLE, 0.56, 3, 0.4, 0, drop=0)
    top.shade(r < 0.66, 0.74)
    K.stitches(top, [(6 + math.cos(a) * 6.6, 8.2 + math.sin(a) * 7.3) for a in np.linspace(0, math.tau, 40)], '#f0cf9a', 0.7, 0.4)
    trim = lambda q, f: q.relief(q.all, SADDLE, 0.30, 0.3, drop=0) if sides(f) else None  # noqa: E731
    paint_disc(s, 'brim', 6.0, worn(0.4, 742, trim), top, worn(0.42, 743), 8.2, 5)
    paint_disc(s, 'crown', 4.7, worn(0.50, 744))

    def lace(q, f):
        trim(q, f)
        if f in ('top', 'bottom'):
            K.stitches(q, [(q.w - 0.55, 0), (q.w - 0.55, q.h)], '#f0cf9a', 0.7, 0.4)
    s.box('side', all=worn(0.54, 745))
    s.box('roll', all=worn(0.58, 746, lace))
    for k_, v in (('hump', 0.56), ('pinch', 0.52), ('crease', 0.34)):
        s.box(k_, all=worn(v, 747 + len(k_)))

    def snake(q, f):
        if sides(f):
            q.put(q.rect(-1, q.h / 2 - 0.13, 99, q.h / 2 + 0.13) & ((q.x % 0.75) < 0.45), SILVER[4])
            q.relief(q.rect(-1, -1, 99, 0.28) | q.rect(-1, q.h - 0.28, 99, 9), SILVER, 0.55, 0.2, drop=0)
    paint_disc(s, 'band', 4.95, K.plate(PITCH, 0.2, 0.40, seed=750, then=snake))

    def concho(w, h, f):
        q = K.Pic(w, h, 4, seed=751)
        q.relief(q.all, SILVER, 0.5, 0.25, line=0.4, drop=0)
        if f in ('front', 'back'):
            q.relief(q.ell(w / 2, h / 2, w / 2), SILVER, 0.66, 0.35, line=0.4, drop=0)
            K.gem_pic(q, q.ell(w / 2, h / 2, 0.5), TURQUOISE, 0.5)
        return q
    s.box('concho', all=concho)
    g = s.pic(5.5, 5.5, seed=752)
    g.relief(g.poly(K.star_pts(2.75, 2.9, 2.75, 1.25, 5)), GOLD, 0.60, 0.8, line=0.7, drop=0)
    g.relief(g.ell(2.75, 2.95, 1.05), GOLD, 0.52, 0.3, line=0.5)
    for i in range(5):
        a = -math.pi / 2 + i * math.tau / 5
        g.relief(g.ell(2.75 + math.cos(a) * 2.25, 2.9 + math.sin(a) * 2.25, 0.36), GOLD, 0.82, 0.3, line=0.5, drop=0)
    s.box('badge', front=g, back=g.flip())
    s.box('stub', all=K.plate(GOLD, 0.3, 0.55, seed=757, line=0.4))
    pearls(s, 'stone', TURQUOISE, 0.56)
    s.box('cord', all=K.plate(SADDLE, 0.15, 0.6, seed=753, then=lambda q, f: q.shade((q.y + q.x) % 0.7 < 0.25, 0.6)))
    s.box('bead', all=K.plate(SILVER, 0.35, 0.62, seed=754, line=0.45))
    s.box('tassel', all=K.plate(SADDLE, 0.2, 0.66, seed=755, then=lambda q, f: q.shade((q.x % 0.5) < 0.25, 0.6) if sides(f) else None))
    for k_ in ('quill', 'quill2'):
        w, h, _ = s.size(k_)
        q = s.pic(w, h, seed=756)
        m = K.feather(q, (w * 0.5, h - 0.1), (w * 0.55, 0.1), w * 0.95, FUR, bend=0.03, v0=0.55, v1=0.8, line=0.7, barbs=0.14, blunt=0.5, drop=0, shaft='#8a6a4a')
        q.fill(m & (q.y < h * 0.34) & (np.abs(q.x - w * 0.55) > 0.12), PELT, 0.26 + 0.1 * ((q.y * 2 + q.x) % 1 < 0.4), 0.3)
        q.put(q.edge(m) & (q.y < h * 0.34), PELT[0])
        for y in (0.45, 0.58):
            q.fill(m & (np.abs(q.y - h * y - np.abs(q.x - w / 2) * 0.4) < 0.24), PELT, 0.30)
        s.pane(k_, q)
    shine(s, mat=ramp('#bcd4f0', '#e8f2ff', '#ffffff'))


# ───────────────────────────── Hełm rycerza: a champion's – polished plates, a beaked visor, blue eyes in the slit, a great red plume ─────────────────────────────
MANE = ramp('#2a0206', '#5a0610', '#96101a', '#d02026', '#f24a3a', '#ff8e62')
ARCANE = ramp('#0a2c8a', '#1a62e0', '#3aa8ff', '#92dcff', '#f0fcff')


def knighthelm():
    b = Build()
    b.on(box((-4, -8, -4), (8, 8, 8), 'helm', inflate=0.85), *disc(4.5, -9.9, 1.3, 'top', 3, same=True), box((-2.8, -10.8, -2.8), (5.6, 1.1, 5.6), 'topb'), box((-4, 0.0, -4), (8, 1.4, 8), 'gorget', inflate=1.25))
    # the visor: a brow, two cheeks that meet in a beak, a chin
    b.on(box((-5.2, -7.4, -5.9), (10.4, 1.9, 1.6), 'browp'))
    for x in (-1, 1):
        b.at((x * 5.0, -2.2, -4.7), box((0 if x < 0 else -5.6, -2.3, -0.5), (5.6, 4.4, 1.0), 'cheek', mirror=x > 0), rot=(0, x * -19, 0))
        b.on(box((x * 5.45 - 0.55, -6.2, -2.4), (1.1, 3.4, 3.4), 'pivot', mirror=x < 0))
    b.on(box((-0.7, -4.9, -7.3), (1.4, 4.9, 1.6), 'beak'), box((-2.4, 0.0, -6.4), (4.8, 1.3, 1.6), 'chin'))
    # eyes that burn in the dark behind the slit
    b.on(box((-3.4, -5.45, -5.05), (6.8, 1.1, 0.2), 'dark'))
    b.on(box((-3.1, -5.3, -5.2), (2.0, 0.75, 0.1), 'eye'), box((1.1, -5.3, -5.2), (2.0, 0.75, 0.1), 'eye', mirror=True), glow=True)
    # a golden ridge from the brow to the neck, wings of gold beside the visor
    b.tube([(0, -7.0, -6.3), (0, -9.8, -4.7), (0, -11.3, -2.2), (0, -11.3, 2.4), (0, -9.6, 4.7), (0, -5.6, 5.3)], (1.5, 1.5, 1.5, 1.5, 1.4), 'ridge', flat=0.7, lap=0.3)
    for x in (-1, 1):
        for i, (y, ln, dy) in enumerate(((-6.4, 6.4, -58), (-5.4, 5.6, -40), (-4.4, 4.4, -22))):
            b.at((x * 5.8, y, -0.7), box((0 if x > 0 else -ln, -0.95, -0.2), (ln, 1.9, 0.4), f'feat{i}', mirror=x < 0), rot=(0, x * -58, x * dy))
    # the plume rises from a golden socket and falls down the back
    b.on(box((-1.2, -13.0, -1.5), (2.4, 2.2, 2.6), 'socket'))
    crest = [(0, -12.4, -0.4), (0, -16.0, 0.0), (0, -17.9, 2.8), (0, -17.0, 6.0), (0, -13.4, 8.4), (0, -9.2, 9.1), (0, -5.4, 8.3)]
    root = b.tube(crest, (2.1, 2.9, 3.2, 3.0, 2.5, 1.7), 'plume', flat=1.2, lap=0.30, anim={'anim': 'dangle', 'rate': 0.16})
    for i, (px, py, pz) in enumerate(crest[1:-1]):   # locks that stand off from it on both sides
        for x in (-1, 1):
            b.at((x * 1.0, py + 0.2, pz), box((-1.2, -3.4, 0), (2.4, 3.8, 0), 'lock', mirror=x < 0), rot=(20 - 38 * i, 0, x * (30 + 4 * i)), parent=root)
    b.add(star((-3.6, -7.0, -6.6), 0.8, 1.6, 0.36))
    return {'slot': 'hat', 'name': 'Hełm rycerza', 'nameEn': 'Knight helmet', 'density': 4, 'parts': b.parts}


def polished(mat=STEEL, v=0.56, seed=1, then=None, line=0.4):
    """Bright steel: a band of light across it, fine scratches."""
    def fn(w, h, f):
        q = K.plate(mat, 0.45, v, seed=seed, tex=0.05, line=line)(w, h, f)
        u = (q.x * 0.7 + q.y * 0.5) / max(1.5, (w * 0.7 + h * 0.5))
        q.shade(np.clip(1 - np.abs(u - 0.36) / 0.08, 0, 1) * 0.6, 1.30)
        q.shade(np.clip(1 - np.abs(u - 0.54) / 0.03, 0, 1) * 0.5, 1.22)
        if then:
            then(q, f)
        return q
    return fn


def paint_knighthelm(s, t):
    p = s.pic(32, 8, wrap=True, seed=761)
    p.relief(p.all, STEEL, 0.52, 0.4, tex=(p.noise(2.4, 2, 3) - 0.5) * 0.14, slope=0.22, drop=0)
    for x in (4.0, 20.0):
        p.shade(np.clip(1 - np.abs(p.x - x + 1.6) / 0.7, 0, 1) * 0.6, 1.3)
    p.relief(p.rect(-1, 6.7, 33, 9), GOLD, 0.58, 0.35, line=0.4)
    p.relief(p.rect(-1, 0, 33, 0.8), GOLD, 0.62, 0.3, line=0.35)
    p.relief(p.rect(27.3, -1, 28.7, 9), STEEL, 0.66, 0.4, line=0.4)
    K.rivets(p, [(x, y) for x in (1.2, 22.8, 25.0, 31.0) for y in (1.7, 5.6)], GOLD, 0.34)
    # a rising sun beaten into the back plates on both sides
    p.put(p.rect(9.2, 2.2, 14.8, 4.2), '#050609')
    s.box('helm', ring=p, all=polished(STEEL, 0.5, 762))
    paint_disc(s, 'top', 4.4, polished(STEEL, 0.62, 763))
    s.box('gorget', all=polished(STEEL, 0.50, 764, lambda q, f: q.relief(q.rect(-1, q.h - 0.5, 99, 9) | q.rect(-1, -1, 99, 0.3), GOLD, 0.6, 0.25, line=0.35) if sides(f) else None))
    trim = lambda q, f: (q.relief(q.rect(-1, q.h - 0.5, 99, 9), GOLD, 0.62, 0.25, line=0.35), K.rivets(q, [(x, 0.75) for x in np.arange(0.8, q.w, 1.75)], GOLD, 0.28)) if sides(f) else None  # noqa: E731
    s.box('browp', all=polished(STEEL, 0.62, 765, trim))

    def breaths(q, f):
        if f in ('front', 'back'):
            q.relief(q.rect(-1, -1, 99, 0.5), GOLD, 0.62, 0.25, line=0.35)
            for i in range(4):
                for j in range(3):
                    x, y = q.w * 0.28 + i * 0.95 + (j % 2) * 0.45, 1.45 + j * 0.85
                    q.put(q.ell(x, y, 0.25), '#07080c')
                    q.fill(q.ell(x, y + 0.3, 0.14), STEEL, 0.95, 0)
    s.box('cheek', all=polished(STEEL, 0.60, 766, breaths))
    s.box('pivot', all=polished(STEEL, 0.52, 767, lambda q, f: (q.relief(q.ell(q.w / 2, q.h / 2, 1.4), GOLD, 0.60, 0.5, line=0.5), q.relief(q.ell(q.w / 2, q.h / 2, 0.6), GOLD, 0.74, 0.4, line=0.4)) if f in ('left', 'right') else None))
    gold = K.plate(GOLD, 0.45, 0.60, seed=768, tex=0.05, line=0.45)
    s.box('socket', all=gold)
    s.box('beak', all=polished(STEEL, 0.70, 768, lambda q, f: q.relief(q.rect(-1, -1, 99, 0.45) | q.rect(-1, q.h - 0.45, 99, 9), GOLD, 0.64, 0.2, line=0.3) if sides(f) else None))
    s.box('topb', all=polished(STEEL, 0.68, 779))
    s.box('chin', all=polished(STEEL, 0.56, 769, lambda q, f: q.relief(q.rect(-1, q.h - 0.4, 99, 9), GOLD, 0.6, 0.2) if sides(f) else None))
    s.box('dark', all=K.plate(ramp('#020205', '#06070c', '#0c0e16'), 0.2, 0.3, seed=1))
    e = s.pic(2.0, 0.75, seed=770)
    m = e.poly([(0.0, 0.05), (1.95, 0.38), (1.7, 0.75), (0.45, 0.72)])
    e.light(m, ARCANE, 0.95 - 0.35 * np.abs(e.x - 1.2))
    s.box('eye', front=e)
    for i in range(5):
        s.box(f'ridge{i}', all=gold)
    for i in range(3):
        w, h, _ = s.size(f'feat{i}')
        q = s.pic(w, h, seed=771 + i)
        K.feather(q, (-0.3, h / 2), (w - 0.05, h / 2), h, GOLD, v0=0.86, v1=0.50, shaft='#fff2b8', barbs=0.16, drop=0)
        s.box(f'feat{i}', front=q, back=q.flip())

    n = segments(s, 'plume')
    for i in range(n):
        def hair(w, h, f, i=i):
            q = K.Pic(w, h, 4, seed=775 + i)
            K.fur(q, q.all, MANE, 0.62 + K.FACE_LIGHT[f] * 0.9, 775 + i, 1.0, 2.3)
            strand = q.noise(0.5, 3 + len(f), 2, sy=6.0) - 0.5
            q.rgb = np.clip(q.rgb * (1 + strand * 0.5)[..., None], 0, 255)
            return q
        s.box(f'plume{i}', all=hair)
    q = s.pic(2.4, 3.8, seed=778)
    K.feather(q, (1.2, 3.8), (1.5, 0.05), 2.3, MANE, bend=0.10, v0=0.35, v1=0.80, line=0.5, barbs=0.18, drop=0)
    s.pane('lock', q)
    shine(s, mat=ramp('#cfe4ff', '#eef6ff', '#ffffff'))


# ───────────────────────────── Hełm samuraja: a warlord's – black lacquer, red lacing, a golden crescent like two horns ─────────────────────────────
LACQUER = ramp('#060508', '#0e0c12', '#1a161f', '#2a2430', '#423a4a', '#6c6076', '#a99db4')
LACE = ramp('#3a040a', '#780c16', '#bc1c24', '#ec4438', '#ff9068')


def kabuto():
    b = Build()
    b.on(box((-4, -9.2, -4), (8, 2.4, 8), 'band', inflate=0.85), *disc(4.75, -11.5, 2.0, 'domea', same=True), *disc(4.1, -13.1, 1.7, 'domeb', same=True), *disc(2.8, -14.1, 1.1, 'domec', 3, same=True))
    b.on(*ball((0, -14.6, 0), 2.0, 'knob'))
    # ribs of gold down the dome
    for a in range(30, 360, 60):
        rad = math.radians(a)
        q = lambda r, y: (r * math.sin(rad), y, r * math.cos(rad))  # noqa: E731
        b.tube([q(5.15, -9.9), q(4.85, -11.8), q(3.9, -13.4), q(1.0, -14.5)], (0.55, 0.5, 0.45), 'rib', flat=0.9, lap=0.4)
    b.at((0, -7.4, -4.6), box((-5.3, -0.45, -2.5), (10.6, 0.8, 2.7), 'peak'), rot=(16, 0, 0))
    # the neck guard: four rows of laced plates that flare out, turned back beside the brow
    for i in range(4):
        y, out = -6.9 + 1.75 * i, 0.55 * i
        for x in (-1, 1):
            b.at((x * (4.95 + out), y, 1.1), box((-0.35, 0, -4.2), (0.7, 2.1, 9.2), f'laceside{i % 2}', mirror=x < 0), rot=(0, 0, -x * 15))
        b.at((0, y, 5.0 + out), box((-5.35 if i < 2 else -6.4, 0, -0.35), (10.7 if i < 2 else 12.8, 2.1, 0.7), f'laceback{i % 2}'), rot=(15, 0, 0))
    for x in (-1, 1):
        b.at((x * 5.2, -7.0, -3.6), box((0 if x > 0 else -3.0, -1.7, -0.35), (3.0, 3.6, 0.7), 'turn', mirror=x < 0), rot=(0, x * -38, 0))
        # the crescent: two broad blades of gold
        pts = [(x * 0.6, -9.2, -6.3), (x * 3.4, -10.4, -6.7), (x * 5.8, -12.9, -7.0), (x * 7.0, -16.2, -7.2), (x * 6.8, -19.6, -7.2), (x * 5.6, -22.2, -7.1)]
        b.tube(pts, (2.6, 2.5, 2.2, 1.7, 1.0), 'horn', flat=0.32, lap=0.42)
        # red cords with tassels
        b.at((x * 5.0, -4.4, -4.4), box((-0.3, 0, -0.3), (0.6, 3.4, 0.6), 'cord'), box((-0.65, 3.2, -0.65), (1.3, 0.9, 1.3), 'bead'), box((-0.55, 4.0, -0.55), (1.1, 2.0, 1.1), 'tassel'), anim='dangle', rate=0.7, phase=1.1 * x)
    # the sun between them, a red stone in it
    b.on(*coin((0, -10.6), 2.1, -7.5, 1.0, 'sun'))
    b.on(*[box((-0.8, -11.4, -7.8), (1.6, 1.6, 0.6), 'gem')], glow=True)
    b.add(star((6.2, -16.4, -7.8), 0.4, 1.4, 0.40))
    b.add(star((-5.0, -20.6, -7.8), 2.9, 1.9, 0.34))
    return {'slot': 'hat', 'name': 'Hełm samuraja', 'nameEn': 'Samurai helmet', 'density': 4, 'parts': b.parts}


def lacquer(v=0.42, seed=1, then=None, line=0.4):
    """Black lacquer: deep, with a clear reflection near the top of every face."""
    def fn(w, h, f):
        q = K.plate(LACQUER, 0.4, v, seed=seed, tex=0.03, line=line)(w, h, f)
        if sides(f):
            q.shade(np.clip(1 - np.abs(q.y / max(h, 0.1) - 0.28) / 0.12, 0, 1) * 0.5, 1.22)
        if then:
            then(q, f)
        return q
    return fn


def paint_kabuto(s, t):
    gold = lambda v=0.60, seed=781: K.plate(GOLD, 0.4, v, seed=seed, tex=0.05, line=0.42)  # noqa: E731
    s.box('band', all=lacquer(0.40, 782, lambda q, f: (q.relief(q.rect(-1, 1.75, 99, 9), GOLD, 0.60, 0.3, line=0.4), K.rivets(q, [(x, 0.85) for x in np.arange(0.8, q.w, 1.6)], GOLD, 0.34)) if sides(f) else None))
    for k_, v in (('domea', 0.44), ('domeb', 0.50), ('domec', 0.56)):
        for i in range(segments(s, k_)):
            s.box(f'{k_}{i}', all=lacquer(v, 783 + i))
    pearls(s, 'knob', GOLD, 0.64)
    for i in range(3):
        s.box(f'rib{i}', all=gold(0.62))
    s.box('peak', all=lacquer(0.46, 787, lambda q, f: q.relief(q.rect(-1, -1, 99, 99) if f == 'front' else q.y > q.h - 0.5, GOLD, 0.62, 0.25, line=0.35) if f in ('front', 'top', 'bottom') else None))

    def laced(shift):
        def then(q, f):
            if not sides(f) or q.w < 1:
                return
            q.relief(q.rect(-1, 1.62, 99, 9), GOLD, 0.60, 0.22, line=0.35)
            for i in range(int(q.w / 0.9) + 2):
                x = 0.1 + i * 0.9 + shift * 0.45
                q.relief(q.rect(x, 0.12, x + 0.52, 1.32), LACE, 0.60, 0.2, line=0.35, drop=0.5)
                q.put(q.rect(x, 0.62, x + 0.52, 0.80), LACE[0], 0.7)
        return then
    for i in (0, 1):
        for k_ in ('laceside', 'laceback'):
            s.box(f'{k_}{i}', all=lacquer(0.36, 788 + i, laced(i)))

    def turn(q, f):
        if f in ('front', 'back'):
            K.frame(q, GOLD, 0.42, 0.62)
            q.relief(q.ell(q.w / 2, q.h / 2, 0.95), GOLD, 0.62, 0.3, line=0.45)
            q.put(q.ell(q.w / 2, q.h / 2, 0.45), LACE[2])
            for i in range(3):
                a = i * math.tau / 3 - math.pi / 2
                q.put(q.ell(q.w / 2 + math.cos(a) * 0.62, q.h / 2 + math.sin(a) * 0.62, 0.2), GOLD[1])
    s.box('turn', all=lacquer(0.44, 791, turn))
    n = segments(s, 'horn')
    for i in range(n):
        def blade(w, h, f, i=i):
            q = gold(0.56 + 0.05 * i, 792 + i)(w, h, f)
            if f in ('front', 'back'):
                # a ridge down its middle, one side in the light
                q.shade(q.x > w / 2, 0.80)
                q.shade(np.abs(q.x - w * 0.5) < 0.16, 1.45)
            return q
        s.box(f'horn{i}', all=blade)
    s.box('cord', all=K.plate(LACE, 0.2, 0.56, seed=797, then=lambda q, f: q.shade(((q.y + q.x) % 0.6) < 0.2, 0.6)))
    s.box('bead', all=gold(0.62))
    s.box('tassel', all=K.plate(LACE, 0.2, 0.60, seed=798, then=lambda q, f: q.shade((q.x % 0.5) < 0.25, 0.62) if sides(f) else None))
    for i in range(3):
        s.box(f'sun{i}', all=gold(0.60, 799))
    s.box('gem', all=stone(RUBY, 0.36, 800, None, True))
    shine(s)


# ───────────────────────────── Hełm astronauty: a deep space suit's – thick white shell, a golden visor with the stars in it, lamps ─────────────────────────────
SHELL = ramp('#4a5064', '#7c849a', '#aab2c6', '#d0d6e4', '#ebeff7', '#fbfdff', '#ffffff')
SIGNAL = ramp('#5a1c02', '#a83a04', '#e8620e', '#ff8e2c', '#ffc070', '#ffeccc')
VISOR = ramp('#120a1e', '#2c1628', '#5c2c26', '#a05c20', '#dc9a2c', '#ffd260', '#fff6c8')


def astronaut():
    b = Build()
    # a shell rounder than a box: three blocks through one another, open in front
    b.on(box((-4, -8, -4), (8, 8, 8), 'shell', inflate=1.45), box((-4.4, -10.4, -3.7), (8.8, 1.2, 8.2), 'topa'), box((-3.0, -11.0, -2.4), (6.0, 0.8, 5.6), 'topb'),
         box((4.6, -7.6, -3.4), (1.7, 6.6, 7.4), 'wide'), box((-6.3, -7.6, -3.4), (1.7, 6.6, 7.4), 'wide', mirror=True), box((-4.2, -8.0, 5.3), (8.4, 7.4, 1.0), 'rear'))
    b.on(box((-6.0, -0.6, -6.0), (12.0, 2.3, 12.0), 'collar'))
    # the frame of the window and the golden glass that bulges out of it
    b.on(box((-5.0, -9.0, -6.3), (10.0, 1.5, 1.5), 'framex'), box((-5.0, -1.8, -6.3), (10.0, 1.5, 1.5), 'framex'), box((-5.6, -8.0, -6.2), (1.5, 6.8, 1.4), 'framey'), box((4.1, -8.0, -6.2), (1.5, 6.8, 1.4), 'framey', mirror=True))
    b.on(box((-4.1, -7.6, -6.5), (8.2, 5.9, 1.0), 'visor'), box((-3.0, -6.8, -6.95), (6.0, 4.3, 0.6), 'visorb'), clear=True)
    # lamps on both sides, an aerial with a red light, a pack of valves behind
    for x in (-1, 1):
        b.on(box((x * 6.7 - 0.9, -8.9, -3.4), (1.8, 2.2, 3.4), 'lamp'), box((x * 6.7 - 0.7, -5.2, -1.3), (1.4, 2.6, 2.6), 'knob', mirror=x < 0))
        b.on(box((x * 6.7 - 0.65, -8.65, -3.6), (1.3, 1.7, 0.3), 'beam'), glow=True)
        b.tube([(x * 2.8, -1.6, 6.2), (x * 3.4, -3.0, 7.4), (x * 2.6, -5.2, 7.7), (x * 1.2, -6.4, 6.7)], (0.9, 0.9, 0.9), 'hose', lap=0.5)
    b.on(box((-2.0, -7.6, 6.0), (4.0, 3.2, 1.2), 'pack'))
    b.on(box((3.1, -12.2, 1.4), (1.2, 1.6, 1.2), 'foot'), box((3.45, -15.6, 1.75), (0.5, 3.6, 0.5), 'aerial'), box((2.9, -14.2, 1.95), (1.6, 0.3, 0.1), 'aerial'))
    b.at((3.7, -16.0, 2.0), *ball((0, 0, 0), 1.2, 'red'), glow=True, anim='pulse')
    b.add(star((-2.6, -6.6, -7.5), 0.9, 1.6, 0.44))
    return {'slot': 'hat', 'name': 'Hełm astronauty', 'nameEn': 'Astronaut helmet', 'density': 4, 'parts': b.parts}


def panel(mat=SHELL, v=0.62, seed=1, then=None, line=0.5):
    """A painted panel: smooth, with a seam all round."""
    def fn(w, h, f):
        q = K.plate(mat, 0.5, v, seed=seed, tex=0.03, line=0)(w, h, f)
        if line:
            q._over(q.edge_all(), mat[0], line)
        if then:
            then(q, f)
        return q
    return fn


def paint_astronaut(s, t):
    p = s.pic(32, 8, wrap=True, seed=811)
    p.relief(p.all, SHELL, 0.62, 0.5, drop=0, slope=0.14)
    p.cut(p.rect(9.0, 0.9, 15.0, 7.0))
    s.box('shell', ring=p, all=panel(v=0.6))

    def mid(q, f):
        if f == 'top':
            q.relief(q.rect(q.w / 2 - 1.1, -1, q.w / 2 + 1.1, 99), SIGNAL, 0.60, 0.3, line=0.35, drop=0.2)
        elif f in ('front', 'back'):
            q.relief(q.rect(q.w / 2 - 1.1, -1, q.w / 2 + 1.1, 99), SIGNAL, 0.56, 0.3, line=0.35, drop=0.2)
    s.box('topa', all=panel(v=0.64, seed=812, then=mid))
    s.box('topb', all=panel(v=0.68, seed=813, then=mid))

    def flank(q, f):
        if f in ('left', 'right'):
            q.relief(q.rect(1.0, 4.4, q.w - 1.0, 5.5), SIGNAL, 0.58, 0.25, line=0.4, drop=0.3)
            K.rivets(q, [(0.7, 0.7), (q.w - 0.7, 0.7), (0.7, q.h - 0.6), (q.w - 0.7, q.h - 0.6)], STEEL, 0.28)
    s.box('wide', all=panel(v=0.58, seed=814, then=flank))

    def rear(q, f):
        if f == 'back':
            q.relief(q.rect(0.7, 0.7, q.w - 0.7, q.h - 0.7), STEEL, 0.46, 0.3, line=0.45, drop=0.3)
            for y in np.arange(1.2, q.h - 0.9, 0.75):
                q.put(q.rect(1.2, y, q.w - 1.2, y + 0.3), STEEL[0])
    s.box('rear', all=panel(v=0.58, seed=815, then=rear))

    def ringed(q, f):
        if sides(f):
            q.relief(q.rect(-1, -1, 99, 0.75), SIGNAL, 0.56, 0.3, line=0.4, drop=0.4)
            for x in np.arange(0.5, q.w, 1.55):
                q.relief(q.rect(x, 1.05, x + 0.85, q.h - 0.3), STEEL, 0.70, 0.2, line=0.45, drop=0.2)
    s.box('collar', all=K.plate(STEEL, 0.45, 0.46, seed=816, line=0.5, then=ringed))
    for k_ in ('framex', 'framey'):
        s.box(k_, all=panel(v=0.70, seed=818, line=0.35))

    # the glass: the sun low on the left, a blue planet, stars – and the light sliding over it
    def glass(big):
        def fn(w, h, f):
            q = K.Pic(w, h, 4, seed=819)
            y = q.y / max(h, 0.1)
            q.fill(q.all, VISOR, 0.80 - 0.62 * y + (0.08 if f == 'top' else -0.1 if f in ('left', 'right') else 0), 0.5, 0.93)
            if f in ('front', 'back'):
                q.fill(q.poly([(w * 0.06, h), (w * 0.44, 0), (w * 0.62, 0), (w * 0.24, h)]), VISOR, 0.96 - 0.34 * y, 0.5, 0.88)
                q.fill(q.poly([(w * 0.32, h), (w * 0.70, 0), (w * 0.75, 0), (w * 0.37, h)]), VISOR, 0.94 - 0.34 * y, 0.5, 0.80)
                if big:
                    e = q.ell(w * 0.79, h * 0.66, 1.15)
                    q.fill(e, ramp('#04123a', '#0c3a8c', '#1c78d0', '#5ab8f4', '#d4f2ff'), 0.72 - 0.42 * np.hypot(q.x - w * 0.72, q.y - h * 0.52), 0.4)
                    q.fill(e & (q.noise(0.8, 3, 2) > 0.58), ramp('#0a3a1c', '#1f7a36', '#64c05c'), 0.6, 0.4)
                    r = np.random.RandomState(5)
                    for _ in range(9):
                        q.put(q.ell(r.uniform(0.4, w - 0.4), r.uniform(h * 0.42, h - 0.3), 0.13), '#fff4d0')
            return q
        return fn
    s.box('visor', all=glass(False))
    s.box('visorb', all=glass(True))
    s.box('lamp', all=panel(STEEL, 0.50, 820, lambda q, f: q.relief(q.rect(-1, q.h - 0.5, 99, 9), SIGNAL, 0.6, 0.2) if f in ('left', 'right') else None))
    g = s.pic(1.3, 1.7, seed=821)
    g.light(g.all, ramp('#6ac8ff', '#c8f0ff', '#ffffff'), 0.95 - 0.35 * np.hypot(g.x - 0.65, g.y - 0.85))
    s.box('beam', all=g)
    s.box('knob', all=K.plate(STEEL, 0.4, 0.52, seed=822, line=0.45, then=lambda q, f: q.relief(q.ell(q.w / 2, q.h / 2, 0.9), SIGNAL, 0.6, 0.4, line=0.5) if f in ('left', 'right') else None))
    for i in range(3):
        s.box(f'hose{i}', all=K.plate(STEEL, 0.25, 0.46, seed=823, then=lambda q, f: q.shade((q.y % 0.62) < 0.25, 0.55) if sides(f) else None))
    s.box('pack', all=panel(STEEL, 0.55, 824, lambda q, f: [q.light(q.rect(0.6 + 0.8 * i, 0.6, 1.0 + 0.8 * i, 1.1), (TEAL, SIGNAL, TEAL, RUBY)[i], 0.6, halo=0.6) for i in range(4)] if f == 'back' else None))
    s.box('foot', all=K.plate(STEEL, 0.3, 0.5, seed=825, line=0.4))
    s.box('aerial', all=K.plate(STEEL, 0.15, 0.62, seed=826))
    pearls(s, 'red', RUBY, 0.5, True)
    shine(s, mat=ramp('#ffe6a0', '#fff6dc', '#ffffff'))


# ───────────────────────────── Diabelskie rogi: a demon lord's – black horns that glow from within, fire at their tips ─────────────────────────────
OBSIDIAN = ramp('#070408', '#130a10', '#24121a', '#3c1c24', '#5e2c30', '#8c4840')
HELL = ramp('#4a0402', '#96100a', '#dc2c0a', '#ff6414', '#ffa034', '#ffd670', '#fff6d0')


def devilhorns():
    b = Build()
    for x in (-1, 1):
        base = (x * 2.7, -7.9, -1.6)
        b.at(base, box((-1.9, -0.9, -1.9), (3.8, 1.3, 3.8), 'root'), rot=(0, 0, x * 14))
        for i in range(5):   # small thorns round the root
            a = math.radians(i * 72 + 20)
            b.add(spike('head', (base[0] + 1.7 * math.sin(a), -8.2, base[2] + 1.7 * math.cos(a)), 1.7, 0.8, 'thorn', rot=(-26 * math.cos(a), 0, 26 * math.sin(a)), steps=2))
        pts = [(x * 2.7, -8.2, -1.6), (x * 4.4, -10.2, -2.1), (x * 6.7, -11.6, -2.1), (x * 8.7, -13.2, -1.4), (x * 9.5, -15.5, -0.7), (x * 8.9, -17.9, -0.7), (x * 7.2, -19.7, -1.2)]
        wide = (3.2, 2.9, 2.5, 2.1, 1.6, 1.1)
        b.tube(pts, wide, 'horn', lap=0.34)
        b.tube(pts, [w + 0.06 for w in wide], 'hornl', lap=0.34, glow=True)
        # a ridge of thorns on the outer side, fire on the tip
        for (px, py, pz), rz, ln in (((x * 5.4, -11.7, -2.1), x * 14, 2.4), ((x * 8.0, -13.4, -1.7), x * 34, 2.1), ((x * 9.8, -14.8, -1.0), x * 70, 1.7)):
            b.add(spike('head', (px, py, pz), ln, 1.1, 'thorn', rot=(0, 0, rz), steps=2))
        b.add(flames('head', (x * 7.2, -19.4, -1.2), 0.66, 1.3 + x))
        b.add(flames('head', (x * 9.4, -15.6, -0.7), 0.34, 2.9 + x))
        b.at((x * 7.2, -19.7, -1.2), box((-0.6, -0.6, -0.6), (1.2, 1.2, 1.2), 'coal'), rot=(35, 0, 45), glow=True)
    orbit(b, 3, 8.6, -15.0, (1.1, -0.8), 'spark', 5, 0.32, 2.0)
    return {'slot': 'hat', 'name': 'Diabelskie rogi', 'nameEn': 'Devil horns', 'density': 4, 'frames': 6, 'fps': 7, 'parts': b.parts}


def paint_devilhorns(s, t):
    n = segments(s, 'horn')

    def burn(q, f, i, up):
        # what glows in the grooves of the horn, hotter towards the tip
        if sides(f):
            K.cracks(q, q.all & (up > 0.12), max(3, int(q.w * q.h / 2.2)), 5 + i, HELL, t + 0.13 * i, width=0.10 + 0.03 * i, halo=0.55, base=0.30 + 0.09 * i)
        hot = np.clip(up * 1.9 - 1.18, 0, 1)
        m = hot > 0.06
        if m.any():
            q.light(m, HELL, 0.10 + 0.75 * hot, alpha=np.clip(hot * 1.1, 0, 0.92))
    for tex in ('horn', 'hornl'):
        for i in range(n):
            def fn(w, h, f, i=i):
                q = K.Pic(w, h, 4, seed=831 + i)
                up = (i + 1 - q.y / h) / n
                side = np.cos((q.x / w - 0.36) * math.pi * 0.9) * 0.26 - 0.12
                ring = np.where(((q.y + 0.25 * np.sin(q.x * 2.4 + i)) % 1.0) < 0.28, -0.14, 0.05)
                q.fill(q.all, OBSIDIAN, 0.42 + side + ring + K.FACE_LIGHT[f] * 0.8, 0.4)
                burn(q, f, i, up)
                return q
            s.box(f'{tex}{i}', all=fn)
    s.box('root', all=K.plate(OBSIDIAN, 0.5, 0.46, seed=841, line=0.5, then=lambda q, f: K.cracks(q, q.all, 8, 3, HELL, t, 0.12, halo=0.4) if sides(f) else None))
    for i in range(2):
        s.box(f'thorn{i}', all=K.plate(OBSIDIAN, 0.35, 0.50 + 0.14 * i, seed=842, line=0.4))
    s.box('coal', all=K.glowing(HELL, v=0.72, t=t))
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), HELL, 3, t))
    s.cross('spark', K.star_pic(s.pic(5, 5), 2.5, 2.5, 2.4, HELL, 0.2))


# ───────────────────────────── Słuchawki: a gamer's – big cups with a ring of running colours, a microphone on its arm ─────────────────────────────
CASE = ramp('#0b0c11', '#171a21', '#262a34', '#3a404d', '#556071', '#7f8a9e', '#b4becf')
#: colours that go round and close: cyan, blue, violet, magenta, rose, amber, lime
WHEEL = ramp('#28e8ff', '#3a9cff', '#6a5cff', '#b44cff', '#ff48e0', '#ff4c8c', '#ff8a4a', '#ffd84a', '#8cf05a', '#38f0b0')


def headphones():
    b = Build()
    arch = [(5.6, -6.4, 0.2), (5.6, -8.2, 0.2), (4.6, -9.9, 0.2), (2.4, -10.7, 0.2), (0, -10.8, 0.2)]
    for x in (-1, 1):
        pts = [(x * px, py, pz) for px, py, pz in arch]
        b.tube(pts, (1.15, 1.2, 1.25, 1.25), 'band', flat=2.7, lap=0.35)
        b.tube([(q[0] + (x * 0.62 if i < 3 else x * 0.25), q[1] - (0.0 if i < 2 else 0.45 if i == 2 else 0.68), q[2]) for i, q in enumerate(pts)], (0.14, 0.14, 0.14, 0.14), 'strip', flat=12.0, lap=0.5, glow=True)
        b.tube([(x * 4.6, -8.4, 0.2), (x * 3.4, -9.2, 0.2), (x * 1.6, -9.6, 0.2), (0, -9.7, 0.2)], (1.1, 1.1, 1.1), 'pad', flat=2.6, lap=0.4)
        # the cup: a cushion, a shell with a step, the ring of light, a mesh in the middle
        c = (x * 5.1, -4.3, 0.2)
        turn_ = (0, -90 * x, 0)
        b.at(c, *coin((0, 0), 3.0, -0.6, 1.2, 'cushion'), *coin((0, 0), 3.4, -2.2, 1.2, 'cup'), *coin((0, 0), 2.3, -2.7, 0.8, 'hub'), rot=turn_)
        b.at(c, box((-3.4, -3.4, -2.42), (6.8, 6.8, 0), 'ring'), *coin((0, 0), 3.22, -1.05, 0.5, 'seam'), rot=turn_, glow=True)
        b.at(c, box((-1.5, -1.5, -2.86), (3, 3, 0), 'mark'), rot=turn_, glow=True)
        b.on(box((x * 5.9 - 0.7, -8.4, -0.9), (1.4, 2.4, 2.2), 'yoke', mirror=x < 0))
    b.tube([(6.4, -3.2, -2.4), (6.4, -1.7, -4.6), (5.0, -1.0, -6.3), (2.9, -1.0, -6.9)], (0.55, 0.5, 0.5), 'arm', lap=0.5)
    b.on(box((1.5, -1.75, -7.6), (1.9, 1.5, 1.4), 'mic'))
    b.on(box((3.4, -1.45, -7.3), (0.5, 0.9, 0.8), 'led'), glow=True)
    return {'slot': 'hat', 'name': 'Słuchawki', 'nameEn': 'Headphones', 'density': 4, 'frames': 8, 'fps': 9, 'parts': b.parts}


def cycle(q, m, u, alpha=1.0, halo=0.0):
    """Colours of the wheel on a mask: u (a field) says how far round."""
    n = len(WHEEL)
    x = (u % 1) * n
    i = np.floor(x).astype(int) % n
    f = (x - np.floor(x))[..., None]
    c = WHEEL[i] * (1 - f) + WHEEL[(i + 1) % n] * f
    al = np.broadcast_to(alpha, m.shape)
    q._over(m, c, al)
    q.g[m, :3] = c[m]
    q.g[m, 3] = al[m] * 255


def paint_headphones(s, t):
    case = lambda v=0.46, seed=851, then=None: K.plate(CASE, 0.45, v, seed=seed, tex=0.03, line=0.45, then=then)  # noqa: E731
    for i in range(4):
        s.box(f'band{i}', all=case(0.50))
        def strip(w, h, f, i=i):
            q = K.Pic(w, h, 4)
            cycle(q, q.all, t + (i + 1 - q.y / max(h, 0.1)) * 0.11)
            return q
        s.box(f'strip{i}', all=strip)
    for i in range(3):
        s.box(f'pad{i}', all=K.plate(CASE, 0.5, 0.36, seed=852 + i, tex=0.08, line=0.4, then=lambda q, f: K.stitches(q, [(0.3, 0.3), (0.3, q.h)], '#6b7486', 0.6) if f in ('front', 'back') else None))
    for i in range(3):
        s.box(f'cushion{i}', all=K.plate(CASE, 0.6, 0.30, seed=855, tex=0.10, line=0.3))
        s.box(f'cup{i}', all=case(0.52, 856))
        s.box(f'hub{i}', all=case(0.60, 857, lambda q, f: q.put(((q.x * 2 + q.y * 2) % 1.4 < 0.35) & q.rect(0.5, 0.5, q.w - 0.5, q.h - 0.5), CASE[1], 0.8) if f == 'front' else None))
    for i in range(3):
        def seam(w, h, f):
            q = K.Pic(w, h, 4)
            cycle(q, q.all, t + {'top': 0.75, 'left': 0.0, 'bottom': 0.25, 'right': 0.5}.get(f, 0) + 0.12 * (q.x / max(w, 0.1) - 0.5) * (f in ('top', 'bottom')) + 0.12 * (q.y / max(h, 0.1) - 0.5) * (f in ('left', 'right')))
            return q
        s.box(f'seam{i}', all=seam)
    g = s.pic(6.8, 6.8, seed=858)
    d, a = np.hypot(g.x - 3.4, g.y - 3.4), np.arctan2(g.y - 3.4, g.x - 3.4)
    cycle(g, (d > 2.35) & (d < 3.0), a / math.tau + t, 1.0)
    cycle(g, (d > 2.1) & (d <= 2.35), a / math.tau + t, 0.45)
    s.pane('ring', g)
    k_ = s.pic(3, 3, seed=859)
    r = np.maximum(np.abs(k_.x - 1.5) * 0.866 + np.abs(k_.y - 1.5) * 0.5, np.abs(k_.y - 1.5))
    cycle(k_, (r > 0.85) & (r < 1.25), np.full_like(k_.x, t + 0.25))
    cycle(k_, r < 0.45, np.full_like(k_.x, t + 0.25))
    s.pane('mark', k_)
    s.box('yoke', all=case(0.62, 860, lambda q, f: K.rivets(q, [(q.w / 2, q.h / 2)], SILVER, 0.4) if f in ('left', 'right') else None))
    for i in range(3):
        s.box(f'arm{i}', all=K.plate(CASE, 0.2, 0.56, seed=861))
    s.box('mic', all=K.plate(CASE, 0.5, 0.40, seed=862, line=0.3, then=lambda q, f: q.shade(((np.floor(q.x * 4) + np.floor(q.y * 4)) % 2) > 0, 0.72)))
    led = lambda w, h, f: (lambda q: (cycle(q, q.all, np.full_like(q.x, t)), q)[1])(K.Pic(w, h, 4))  # noqa: E731
    s.box('led', all=led)


# ───────────────────────────── Kaptur dinozaura: a tyrannosaur's head over one's own – one looks out of its jaws ─────────────────────────────
REX = ramp('#0a1c0c', '#123216', '#1e5222', '#307a30', '#4ea440', '#80cc56', '#c0ec88')
BELLY = ramp('#5a4a1c', '#8c7a34', '#bcaa56', '#e0d284', '#f6efba', '#fffbe0')
SPINE = ramp('#4a1204', '#8c2a08', '#d0500e', '#ff8220', '#ffb450', '#ffe49a')
AMBER = ramp('#5a2202', '#aa5a04', '#f09a10', '#ffd03a', '#fff08a', '#fffbe0')


def dinohood():
    b = Build()
    b.on(box((-4, -8, -4), (8, 8, 8), 'hood', inflate=0.95), box((-4.3, -11.2, -3.2), (8.6, 2.5, 7.3), 'skull'), box((-3.1, -9.8, 4.2), (6.2, 6.2, 1.7), 'nape'))
    # teeth: big ones and small ones (at: their root, k: how big, up or down)
    fang = lambda x, y, z, k, up=False: [box((round(x - 0.55 * k, 3), round(y - (1.0 * k if up else 0), 3), round(z - 0.55 * k, 3)), (round(1.1 * k, 3), k, round(1.1 * k, 3)), 'tooth0'), box((round(x - 0.32 * k, 3), round(y - 1.9 * k if up else y + k, 3), round(z - 0.32 * k, 3)), (round(0.64 * k, 3), round(0.9 * k, 3), round(0.64 * k, 3)), 'tooth1')]  # noqa: E731
    # the upper jaw is thrown open over the brow
    top = [box((-4.7, -3.6, -5.0), (9.4, 4.2, 5.0), 'jaw'), box((-4.0, -3.0, -8.4), (8.0, 3.5, 3.4), 'snout'), box((-3.0, -3.8, -7.9), (2.0, 1.1, 2.4), 'nostril'), box((1.0, -3.8, -7.9), (2.0, 1.1, 2.4), 'nostril', mirror=True), box((-0.7, -4.1, -4.6), (1.4, 0.8, 4.0), 'bridgeb')]
    for i, x in enumerate((-3.3, -1.95, -0.65, 0.65, 1.95, 3.3)):
        top += fang(x, 0.3, -7.7, (1.2, 0.8, 0.65, 0.65, 0.8, 1.2)[i])
    for x in (-1, 1):
        for i, z in enumerate((-6.3, -4.9, -3.6)):
            top += fang(x * 4.1, 0.3, z, (0.75, 1.1, 0.8)[i])
    b.at((0, -9.0, -2.8), *top, rot=(-9, 0, 0))
    low = [box((-4.4, -0.3, -8.4), (8.8, 1.7, 4.9), 'chin'), box((-3.4, -0.2, -10.0), (6.8, 1.4, 1.7), 'chintip')]
    for x in (-1, 1):
        for i, z in enumerate((-8.0, -6.7, -5.4)):
            low += fang(x * 3.8, -0.2, z, (0.9, 0.65, 0.8)[i], True)
        low += fang(x * 2.6, -0.1, -9.3, 1.05, True) + fang(x * 0.95, -0.1, -9.3, 0.7, True)
        # eyes that glare from under heavy brows
        b.on(box((x * 4.4 - 1.3, -14.2, -5.6), (2.6, 3.0, 3.2), 'orbit', mirror=x < 0))
        b.at((x * 4.4, -14.0, -4.0), box((-1.45, -0.55, -2.2), (2.9, 1.2, 3.8), 'brow', mirror=x < 0), rot=(7, 0, x * -10))
        b.on(box((x * 5.72 - 0.05, -13.6, -5.1), (0.1, 1.9, 2.4), 'eye', mirror=x < 0), box((x * 4.4 - 1.05, -13.6, -5.72), (2.1, 1.9, 0.1), 'eyef', mirror=x < 0), glow=True)
    b.on(*low)
    # plates of bone down the back, the tallest over the neck
    for y, z, ln, rx in ((-10.9, -1.4, 3.4, -4), (-10.9, 1.4, 4.6, -20), (-10.2, 4.4, 4.6, -46), (-7.6, 5.9, 3.8, -74), (-4.4, 5.8, 2.8, -92)):
        b.at((0, y, z), box((-0.7, -2.4, -1.7), (1.4, 2.6, 3.4), 'plate0'), box((-0.55, -3.8, -1.15), (1.1, 1.5, 2.3), 'plate1'), box((-0.4, -4.7, -0.6), (0.8, 1.0, 1.2), 'plate2'), rot=(rx, 0, 0), scale=round(ln / 4.6, 3))
    return {'slot': 'hat', 'name': 'Kaptur dinozaura', 'nameEn': 'Dino hood', 'density': 4, 'parts': b.parts}


def hide_of(mat, v=0.5, seed=1, size=0.8, stripes=None, then=None, line=0.4):
    """Skin of small scales, with darker stripes across it."""
    def fn(w, h, f):
        q = K.plate(mat, 0.5, v, seed=seed, line=line)(w, h, f)
        yy = q.y / size
        row = np.floor(yy)
        u = (q.x / size + 0.5 * (row % 2)) % 1 - 0.5
        k_ = 0.16 * (1 - (yy - row)) - 0.5 * np.clip(np.hypot(u, (yy - row) * 0.9) - 0.50, 0, 1)
        q.rgb = np.clip(q.rgb * (1 + k_[..., None] * 1.3), 0, 255)
        if stripes is not None:
            z = (q.x if f in ('left', 'right') else q.y if f in ('top', 'bottom') else q.y) + 0.5 * (q.noise(1.4, seed, 2) - 0.5) * 2
            q.shade((z % 2.6) < 0.8, stripes)
        if then:
            then(q, f)
        return q
    return fn


def paint_dinohood(s, t):
    def open_(q, f):
        if f == 'front':
            q.cut(q.rect(1.0, -1, q.w - 1.0, 99))
    s.box('hood', all=hide_of(REX, 0.50, 871, 0.9, 0.62, open_))
    s.box('skull', all=hide_of(REX, 0.54, 872, 0.9, 0.62))
    s.box('nape', all=hide_of(REX, 0.52, 873, 0.9, 0.62))

    def lip(q, f):
        if sides(f):
            q.fill(q.y > q.h - 0.55, BELLY, 0.62, 0.3)
            q.shade((q.y > q.h - 0.8) & (q.y < q.h - 0.55), 0.6)
        elif f == 'bottom':
            q.fill(q.all, ramp('#3a0a12', '#64141e', '#98262e', '#c84a4a'), 0.5 + 0.2 * np.sin(q.y * 4))
    s.box('jaw', all=hide_of(REX, 0.58, 874, 0.8, 0.72, lip))
    s.box('snout', all=hide_of(REX, 0.62, 875, 0.8, None, lip))
    s.box('bridgeb', all=hide_of(REX, 0.70, 883, 0.7))
    s.box('nostril', all=hide_of(REX, 0.64, 876, 0.7, None, lambda q, f: q.put(q.ell(q.w / 2, q.h * 0.55, 0.42, 0.30), '#060d06') if f == 'front' else None))
    for k_ in ('chin', 'chintip'):
        s.box(k_, all=hide_of(BELLY, 0.56, 877, 0.8, None, lambda q, f: q.fill(q.all, ramp('#3a0a12', '#64141e', '#98262e', '#c84a4a'), 0.6) if f == 'top' else None))
    for i in range(2):
        s.box(f'tooth{i}', all=K.plate(BONE, 0.3, 0.74 + 0.08 * i, seed=878, tex=0.04, line=0.35))
    s.box('orbit', all=hide_of(REX, 0.56, 879, 0.7))
    s.box('brow', all=hide_of(REX, 0.42, 880, 0.7))

    def eye(w, h, f):
        q = K.Pic(max(w, 0.25), h, 4, seed=881)
        m = q.ell(q.w / 2, h / 2, q.w / 2, h / 2)
        q.light(m if w > 0.3 else q.all, AMBER, 0.72 - 0.4 * np.abs(q.y / h - 0.4))
        if w > 0.3:
            q.light(q.ell(q.w / 2, h / 2, 0.2, h * 0.44), ramp('#120602', '#1c0a02'), 0.4)
        return q
    s.box('eye', left=eye, right=eye)
    s.box('eyef', front=eye)
    for i in range(3):
        s.box(f'plate{i}', all=K.plate(SPINE, 0.35, 0.50 + 0.15 * i, seed=882, tex=0.10, line=0.45, then=lambda q, f: q.shade((q.y % 0.9) < 0.25, 0.8)))


# ───────────────────────────── Rogi renifera: grown-up antlers with a string of lights, snow on them, a bell and a bow ─────────────────────────────
ANTLER = ramp('#1f120a', '#3a2414', '#5c3c22', '#825a36', '#a87e52', '#cda878', '#ecd2a6')
SNOWCAP = ramp('#a8bad8', '#ccdaee', '#e8f0fa', '#fbfdff', '#ffffff')
BULBS = (ramp('#a00c1c', '#f0283a', '#ff7a6e', '#ffd8cc'), ramp('#0a6a2a', '#22d05a', '#86ffa0', '#e4ffe8'), ramp('#0c3aa8', '#2e84ff', '#8cc4ff', '#e6f4ff'), ramp('#a86404', '#ffb41c', '#ffe07a', '#fffadc'))


def antlers():
    b = Build()
    b.on(box((-4.7, -8.9, -1.5), (9.4, 1.4, 3.0), 'band'), box((-5.0, -8.6, -1.4), (0.9, 5.2, 2.8), 'bandside'), box((4.1, -8.6, -1.4), (0.9, 5.2, 2.8), 'bandside', mirror=True))
    lamps = []
    for x in (-1, 1):
        beam = [(x * 2.2, -8.5, 0), (x * 3.8, -11.0, 0.8), (x * 6.6, -13.0, 1.4), (x * 8.4, -16.0, 0.8), (x * 8.6, -19.4, -0.6), (x * 7.4, -22.0, -2.0)]
        b.tube(beam, (2.0, 1.8, 1.6, 1.35, 1.0), 'beam', lap=0.35)
        for j, (a, c, e, w) in enumerate((((3.0, -9.8, 0.4), (3.6, -11.4, -2.6), (3.3, -13.8, -4.2), 1.2), ((5.0, -11.9, 1.1), (4.4, -14.6, 0.9), (4.9, -17.0, 0.2), 1.25), ((7.6, -14.6, 1.1), (10.0, -16.0, 1.4), (11.4, -18.4, 0.8), 1.1), ((8.6, -17.4, 0.2), (6.6, -19.0, 0.8), (6.0, -20.8, 0.6), 0.95))):
            b.tube([(x * a[0], *a[1:]), (x * c[0], *c[1:]), (x * e[0], *e[1:])], (w, w * 0.7), 'tine', lap=0.45)
            lamps.append((x * e[0] * 0.98, e[1] + 0.3, e[2] - 0.75))
        lamps += [(x * 4.9, -12.6, -0.3), (x * 7.3, -14.2, 0.2), (x * 8.9, -17.8, -1.1), (x * 7.6, -21.6, -2.6), (x * 3.4, -10.4, -1.0)]
        # an ear that flicks
        b.at((x * 4.4, -8.4, 0.4), box((0 if x > 0 else -2.4, -1.2, -0.5), (2.4, 2.4, 1.0), 'ear', mirror=x < 0), box((2.3 if x > 0 else -3.7, -0.8, -0.4), (1.4, 1.5, 0.8), 'eartip', mirror=x < 0), rot=(0, x * 12, -x * 16), anim='twitch', phase=0 if x > 0 else 1)
    b.at((0, -9.1, -2.0), box((-3.6, -2.0, -0.35), (7.2, 4.4, 0.7), 'bow'), box((-0.75, -0.8, -0.75), (1.5, 1.6, 1.5), 'knot'), rot=(6, 0, 0))
    for i, at in enumerate(lamps):
        b.at(at, box((-0.3, -0.75, -0.3), (0.6, 0.45, 0.6), 'socket'))
        b.at(at, box((-0.42, -0.35, -0.42), (0.84, 1.05, 0.84), f'bulb{i % 4}'), glow=True)
    b.at((7.9, -14.7, -0.2), box((-0.12, 0, -0.12), (0.24, 1.2, 0.24), 'thread'), box((-0.8, 1.1, -0.8), (1.6, 1.4, 1.6), 'bell'), box((-1.05, 2.4, -1.05), (2.1, 0.5, 2.1), 'bell'), box((-0.3, 2.8, -0.3), (0.6, 0.6, 0.6), 'clapper'), anim='dangle', rate=0.9, phase=0.5)
    b.at((-6.0, -12.2, 0.6), box((-0.12, 0, -0.12), (0.24, 1.3, 0.24), 'thread'), *ball((0, 2.2, 0), 2.1, 'bauble'), anim='dangle', rate=0.9, phase=2.1)
    return {'slot': 'hat', 'name': 'Rogi renifera', 'nameEn': 'Reindeer antlers', 'density': 4, 'frames': 4, 'fps': 3, 'parts': b.parts}


def paint_antlers(s, t):
    for k_ in ('beam', 'tine'):
        n = segments(s, k_)
        for i in range(n):
            def wood(w, h, f, i=i):
                q = K.Pic(w, h, 4, seed=891 + i)
                up = (i + 1 - q.y / h) / n
                q.fill(q.all, ANTLER, 0.36 + 0.40 * up + 0.34 * (q.noise(0.5, i + len(f), 2, sy=5) - 0.5) + K.FACE_LIGHT[f] + np.cos((q.x / w - 0.4) * 3) * 0.18 - 0.10, 0.4)
                if f == 'back' or f == 'top':   # snow lies on what looks up
                    q.fill(q.noise(0.9, 4 + i, 2) > (0.62 if f == 'back' else 0.2), SNOWCAP, 0.75, 0.4)
                return q
            s.box(f'{k_}{i}', all=wood)
    for k_ in ('band', 'bandside', 'eartip'):
        s.box(k_, all=fur(PELT, 0.56, 895, 0.9, 1.0))

    def ear(q, f):
        if f == 'front':
            q.relief(q.poly([(0.5, 0.6), (q.w, 0.75), (q.w, q.h - 0.75), (0.5, q.h - 0.6)]), ramp('#a05a5a', '#d08a86', '#f0b8ae'), 0.55, 0.3, drop=0.3)
    s.box('ear', all=lambda w, h, f: (lambda q: (ear(q, f), q)[1])(fur(PELT, 0.64, 896, 0.9, 1.2)(w, h, f)))
    s.box('knot', all=stuff(RED, 0.60, 897, 0.3, then=lambda q, f: q._over(q.edge_all(), RED[1], 0.6)))
    q = s.pic(7.2, 4.4, seed=897)
    for sg in (-1, 1):
        P = lambda pts, sg=sg: [(3.6 + sg * x, y) for x, y in pts]  # noqa: E731
        q.relief(q.poly(P([(0.2, 2.2), (1.5, 2.3), (2.6, 4.35), (1.7, 3.95), (1.0, 4.3)])), RED, 0.44, 0.5, line=0.6)
        q.relief(q.poly(P(K.spline([(0.2, 1.7), (1.5, 0.35), (3.0, 0.15), (3.5, 1.3), (3.3, 2.9), (2.2, 3.1), (0.2, 2.3)], n=6))), RED, 0.58, 0.8, line=0.6, drop=0.5)
        q.relief(q.poly(P([(1.5, 1.95), (2.5, 1.0), (2.95, 1.6), (2.6, 2.4)])), RED, 0.24, 0.3, drop=0)
        q.fill(q.line(P([(0.7, 1.55), (1.7, 0.75), (2.7, 0.6)]), 0.27), GOLD, 0.72, 0)
        q.fill(q.line(P([(0.7, 2.4), (2.0, 2.85), (3.0, 2.6)]), 0.27), GOLD, 0.60, 0)
    s.box('bow', front=q, back=q.flip())
    s.box('socket', all=K.plate(HOLLY, 0.15, 0.42, seed=898))
    for i, mat in enumerate(BULBS):
        on = 0.5 + 0.5 * math.sin(math.tau * (t + i / 4))
        s.box(f'bulb{i}', all=lambda w, h, f, mat=mat, on=on: (lambda q: (q.light(q.all, mat, 0.24 + 0.28 * on + 0.28 * (np.hypot(q.x / w - 0.3, q.y / h - 0.3) < 0.28) - 0.06 * (q.x / w)), q)[1])(K.Pic(w, h, 4)))
    s.box('thread', all=K.plate(GOLD, 0.1, 0.55, seed=899))
    s.box('bell', all=K.plate(GOLD, 0.45, 0.62, seed=900, tex=0.05, line=0.4))
    s.box('clapper', all=K.plate(GOLD, 0.2, 0.3, seed=901))
    pearls(s, 'bauble', RED, 0.66)


# ═════════════════════════════ halos ═════════════════════════════
def halo_ring(b, y, rate, n, boxes, a0=0.0, **more):
    """The ring of a halo: the same boxes n times round its middle (given for the one at z = +r); it floats and turns. → its first part"""
    first = None
    for i in range(n):
        k = b.add({'bone': 'head', 'pivot': [0, y, 0], 'anim': 'bob', 'rate': rate, 'rot': [0, round(a0 + i * 360 / n, 3), 0], 'boxes': list(boxes(i) if callable(boxes) else boxes), **more})
        first = k if first is None else first
    return first


def on_ring(b, on, y, r, a, *boxes, tilt=0.0, **more):
    """Something that stands on the ring and turns with it; tilt: leaning outwards (degrees up from flat for what points outwards)."""
    rad = math.radians(a)
    return b.at((r * math.sin(rad), y, r * math.cos(rad)), *boxes, rot=(tilt, a, 0), parent=on, **more)


def seg(r, n, lap=1.02):
    """How long a piece of a closed ring of n is."""
    return round(2 * r * math.tan(math.pi / n) * lap, 3)


def under_light(b, y, size=15, dy=1.4):
    b.add({'bone': 'head', 'pivot': [0, y, 0], 'anim': 'glow', 'glow': True, 'boxes': [box((-size / 2, dy, -size / 2), (size, 0, size), 'light')]})


def paint_light(s, mat, at=0.66, wide=0.34, strong=0.5):
    n = s.size('light')[0]
    q = s.pic(n, n, seed=1)
    r = np.hypot(q.x - n / 2, q.y - n / 2) / (n / 2)
    q.light(r < 1, mat, 0.5, alpha=np.clip((1 - np.abs(r - at) / wide), 0, 1) ** 1.6 * strong)
    s.pane('light', q)


# ───────────────────────────── Złota: a seraph's – golden rays and white feathers round a ring of light ─────────────────────────────
SERAPH = ramp('#a86a1c', '#e0a038', '#ffd070', '#ffe8ae', '#fff6dc', '#ffffff')
SUNLIGHT = ramp('#e8a030', '#ffc850', '#ffe38a', '#fff4c8', '#ffffff')


def halo():
    b = Build()
    y = -13.2
    w = seg(5.35, 12)
    on = halo_ring(b, y, 0.8, 12, lambda i: [box((-w / 2, -0.95, 4.5), (w, 1.9, 0.9), 'arc')])
    halo_ring(b, y, 0.8, 12, lambda i: [box((-w / 2, -0.22, 4.42), (w, 0.44, 1.1), 'core')], glow=True)
    for i in range(12):
        a = i * 30
        if i % 2 == 0:   # a ray of gold in three steps, a stone at its foot
            on_ring(b, on, y, 5.2, a, box((-0.75, -0.3, 0), (1.5, 0.6, 2.4), 'ray0'), box((-0.5, -0.22, 2.4), (1.0, 0.44, 2.0), 'ray1'), box((-0.25, -0.15, 4.4), (0.5, 0.3, 1.5), 'ray2'), tilt=48 if i % 4 == 0 else 34)
            on_ring(b, on, y, 5.35, a, box((-0.6, -0.6, -0.1), (1.2, 1.2, 0.55), 'stone'), glow=True)
        else:            # three feathers spread like a hand
            for dx, ln, t_ in ((-18, 4.4, 40), (18, 4.4, 40), (0, 5.8, 56)):
                rad = math.radians(a)
                b.at((5.1 * math.sin(rad), y - 0.1, 5.1 * math.cos(rad)), box((-1.0, 0, 0), (2.0, 0, ln), 'feather' if dx == 0 else 'feather2'), rot=euler(around('y', a) @ around('x', t_) @ around('y', dx)), parent=on, glow=True)
    # a thin ring of pure light over it, turning the other way
    halo_ring(b, y - 2.6, -1.1, 10, [box((-seg(3.1, 10) / 2, -0.16, 2.95), (seg(3.1, 10), 0.32, 0.32), 'band')], glow=True)
    under_light(b, y)
    orbit(b, 4, 7.0, y - 1.6, (1.0, -0.7), 'star', 5, (0.46, 0.34), 0.8)
    return {'slot': 'halo', 'name': 'Złota', 'nameEn': 'Golden', 'density': 4, 'parts': b.parts}


def paint_halo(s, t):
    s.box('arc', all=K.plate(GOLD, 0.4, 0.56, seed=1001, tex=0.05, line=0.4, then=lambda q, f: [q.relief(q.ell(x, y, 0.2), GOLD, 0.8, 0.2, line=0.3, drop=0.4) for x in np.arange(0.45, q.w, 0.62) for y in (0.34, q.h - 0.34)] if f in ('front', 'back') else None))
    s.box('core', all=K.glowing(SUNLIGHT, v=0.66, core=False))
    s.box('band', all=K.glowing(SUNLIGHT, v=0.74, core=False))
    for i in range(3):
        s.box(f'ray{i}', all=K.plate(GOLD, 0.35, 0.56 + 0.07 * i, seed=1002, tex=0.05, line=0.45, then=lambda q, f: q.shade(np.abs(q.x - q.w / 2) < 0.14, 1.5) if f in ('top', 'bottom') else None))
    s.box('stone', all=stone(SUNLIGHT, 0.36, 1003, None, True))
    for k_ in ('feather', 'feather2'):
        w, _, d = s.size(k_)
        q = s.pic(w, d, seed=1004)
        # (seen from above the picture's lower edge lies at the ring)
        K.feather(q, (w / 2, d), (w / 2, 0.1), w * 0.96, SERAPH, v0=0.32, v1=0.93, line=0.6, barbs=0.10, drop=0, shaft='#ffd98a', blunt=0.3)
        q.g[..., :3], q.g[..., 3] = q.rgb, q.a * 255
        s.box(k_, top=q, bottom=q)
    paint_light(s, SUNLIGHT)
    shine(s)


# ───────────────────────────── Lodowa: a ring of broken ice, icicles under it, great snowflakes standing on it ─────────────────────────────
GLACIER = ramp('#0c2c5e', '#164f92', '#2f80c8', '#5cb0ea', '#98d8f8', '#d0f0ff', '#ffffff')
RIME = ramp('#3aa0f0', '#74ccff', '#b4eaff', '#e8fbff', '#ffffff')


def halofrost():
    b = Build()
    y = -13.0
    r = np.random.RandomState(7)
    w = seg(5.2, 11, 0.98)
    on = halo_ring(b, y, 0.55, 11, lambda i: [box((round(-w / 2, 3), round(-0.75 - r.uniform(0, 0.4), 3), round(4.3 - r.uniform(0, 0.3), 3)), (w, round(1.3 + r.uniform(0, 0.5), 3), 1.5), f'ice{i % 3}')])
    for i in range(11):
        a = i * 360 / 11 + 16
        # what stands out of it: a splinter or a long blade, thrown outwards
        ln, th = ((4.4, 1.3), (2.6, 1.0), (3.4, 1.1))[i % 3]
        rad = math.radians(a)
        q = spike('head', (5.1 * math.sin(rad), y - 0.5, 5.1 * math.cos(rad)), ln, th, 'blade', rot=euler(around('y', a) @ around('x', -(28 + 22 * (i % 2)))), clear=True, parent=on)
        b.add(q)
        # icicles hang from its lower edge
        for k_ in (0, 1):
            rad = math.radians(a + 14 * k_ - 4)
            ln = (3.6, 1.6, 2.6, 1.2, 3.0)[(i * 2 + k_) % 5]
            b.add(spike('head', (5.0 * math.sin(rad), y + 0.4, 5.0 * math.cos(rad)), ln, 0.72, 'drop', rot=(180, 0, 0), clear=True, parent=on))
    for i in range(4):   # snowflakes as big as a hand
        big = i % 2 == 0
        n = 6.0 if big else 4.6
        a = i * 90
        rad = math.radians(a)
        b.at((5.5 * math.sin(rad), y - 0.9 - n * 0.42, 5.5 * math.cos(rad)), box((-n / 2, -n / 2, 0), (n, n, 0), 'flake' if big else 'flake2'), rot=euler(around('y', a) @ around('x', -14)), parent=on, glow=True)
    under_light(b, y)
    orbit(b, 6, 7.0, y - 1.0, (0.7, -0.5), 'snow', 3, (0.5, 0.36, 0.42), 1.6)
    return {'slot': 'halo', 'name': 'Lodowa', 'nameEn': 'Frost', 'density': 4, 'parts': b.parts}


def crystal(s, tex, mat, v=0.5, alpha=0.9, core=None, seed=1):
    """The pieces of a spike() of ice or stone: one side of every face in the light, brighter towards the point."""
    for i in range(3):
        def fn(w, h, f, i=i):
            q = K.Pic(w, h, 4, seed=seed + i)
            side = np.where(q.x < w / 2, 0.18, -0.16)
            streak = np.where(((q.x * 0.9 + q.y * 0.7 + i) % 1.9) < 0.42, 0.13, 0)
            q.fill(q.all, mat, v + i * 0.14 + side + streak + K.FACE_LIGHT[f], 0.3, alpha)
            q.fill(q.edge_all() & ((q.x < 0.3) | (q.y < 0.3)), mat, 0.96, 0, min(1, alpha + 0.1))
            if core is not None and sides(f):
                q.light(np.abs(q.x - w / 2) < max(0.15, w * 0.15), core, 0.9 - 0.2 * i, alpha=0.8)
            return q
        s.box(f'{tex}{i}', all=fn)


def snowflake(q, cx, cy, r, w=0.42, mat=RIME, v=0.92):
    m = np.zeros((q.H, q.W), bool)
    for i in range(6):
        a = math.pi / 2 + i * math.pi / 3
        c, d = math.cos(a), math.sin(a)
        m |= q.line([(cx, cy), (cx + c * r, cy + d * r)], w)
        for f, ln in ((0.52, 0.40),) if r < 2.4 else ((0.40, 0.36), (0.74, 0.26)):
            for sg in (-1, 1):
                e = a + sg * math.pi / 3
                m |= q.line([(cx + c * r * f, cy + d * r * f), (cx + c * r * f + math.cos(e) * r * ln, cy + d * r * f + math.sin(e) * r * ln)], w * 0.85)
    d = np.hypot(q.x - cx, q.y - cy) / r
    q.light(q.shift(m, 1, 1) & ~m, mat, 0.05, alpha=0.8, dither=0)
    q.light(m, mat, v - 0.45 * np.abs(np.sin(d * 5)), dither=0)
    return m


def paint_halofrost(s, t):
    for i in range(3):
        def ice(w, h, f, i=i):
            q = K.Pic(w, h, 4, seed=1011 + i)
            ids, e, own = q.cells(max(3, int(w * h / 1.2)), 3 + i + len(f), 1.0, 1.5)
            q.fill(q.all, GLACIER, 0.52 + (own - 0.5) * 0.55 + K.FACE_LIGHT[f], 0.25)
            q.fill((e < 0.13) | (q.edge_all() & (q.y < 0.3)), GLACIER, 0.95, 0)
            return q
        s.box(f'ice{i}', all=ice)
    crystal(s, 'blade', GLACIER, 0.50, 0.90, RIME, 1014)
    crystal(s, 'drop', GLACIER, 0.60, 0.92, None, 1017)
    for k_ in ('flake', 'flake2'):
        n = s.size(k_)[0]
        q = s.pic(n, n, seed=1020)
        snowflake(q, n / 2, n / 2, n * 0.46, 0.27)
        s.pane(k_, q)
    q = s.pic(3, 3)
    q.light(q.ell(1.5, 1.5, 1.4), RIME, 0.9 - 0.4 * np.hypot(q.x - 1.5, q.y - 1.5), alpha=np.clip(1.3 - np.hypot(q.x - 1.5, q.y - 1.5) * 0.8, 0, 1))
    s.cross('snow', q)
    paint_light(s, RIME)


# ───────────────────────────── Ognista: a wall of fire that runs round on a ring of burning coals ─────────────────────────────
FIRE = ramp('#6a0c04', '#b82206', '#ee4c08', '#ff7f14', '#ffb02c', '#ffdc66', '#fff8d2')
CHAR = ramp('#060405', '#100a0a', '#1c1211', '#2c1d1a', '#432d27', '#64463c')


def halofire():
    b = Build()
    y = -12.8
    w = seg(5.1, 9, 0.98)
    r = np.random.RandomState(3)
    rough = [(round(1.2 + r.uniform(0, 0.6), 3), round(1.3 + r.uniform(0, 0.5), 3)) for _ in range(3)]
    coals = lambda i, grow=0.0, g='': [box((-w / 2, round(0.8 - rough[i % 3][0], 3), 4.3), (w, *rough[i % 3]), f'coal{i % 3}{g}', grow)]  # noqa: E731
    halo_ring(b, y, 1.15, 9, lambda i: coals(i))
    halo_ring(b, y, 1.15, 9, lambda i: coals(i, 0.04, '_g'), glow=True)
    # two walls of fire: a high one that leans out, a low one inside that runs the other way
    for n, rad, h, tilt, rate, tex, dy in ((9, 4.9, 7.0, 13, 1.15, 'wall', 0.2), (7, 3.9, 5.0, 6, -1.6, 'low', 0.0)):
        c = seg(rad + h * math.sin(math.radians(tilt)) * 0.45, n, 1.0)
        for i in range(n):
            q = around('y', i * 360 / n) @ around('x', -tilt)
            # (the pane hangs on the ring's middle, so its foot is moved out in its own frame)
            foot = around('x', tilt) @ np.array([0, dy, rad])
            b.add({'bone': 'head', 'pivot': [0, y, 0], 'anim': 'bob', 'rate': rate, 'rot': list(euler(q)), 'glow': True, 'boxes': [box((-c / 2, round(foot[1] - h, 3), round(foot[2], 3)), (c, h, 0), f'{tex}{i % 3}')]})
    under_light(b, y, 16)
    orbit(b, 6, 6.6, y - 3.4, (1.6, -1.2, 1.9), 'ember', 3, (0.44, 0.3, 0.36), 2.4)
    return {'slot': 'halo', 'name': 'Ognista', 'nameEn': 'Fire', 'density': 4, 'frames': 8, 'fps': 11, 'parts': b.parts}


def paint_halofire(s, t):
    for i in range(3):
        s.box(f'coal{i}', all=K.plate(CHAR, 0.5, 0.52, seed=1031 + i, line=0.3, then=lambda q, f, i=i: K.cracks(q, q.all, max(4, int(q.w * q.h / 0.9)), 5 + i, FIRE, t, 0.17, halo=0.7)))
    for tex, hot, seed in (('wall', 1.0, 0.0), ('low', 1.12, 2.4)):
        w, h, _ = s.size(f'{tex}0')
        # one strip of fire three panes long, cut up: its ends meet
        p = s.pic(3 * w, h, wrap=True, seed=1035)
        up = 1 - p.y / h
        sway = 0.30 * np.sin(math.tau * (up * 0.9 - t) + p.x * math.tau / w * 1.0 + seed) * up
        x = p.x + sway
        teeth = 0.62 + 0.20 * np.sin(x * math.tau / w * 1.0 + seed) + 0.13 * np.sin(x * math.tau / w * 2.0 + 1.7 + seed + math.tau * t) + 0.10 * np.sin(x * math.tau / (3 * w) * 5 + seed * 2 - math.tau * t)
        n = p.noise(1.5, 7 + int(seed), 3, sx=0.7, sy=1.9, dy=t)
        deep = (teeth - up) / teeth + (n - 0.5) * 0.95 * (0.25 + up)
        m = deep > 0.02
        v = np.clip(deep * 0.95 * hot + 0.06 + (n - 0.5) * 0.35, 0, 0.999)
        p.light(m, FIRE, v, alpha=np.clip(0.35 + deep * 2.6, 0, 0.94) * np.clip(p.y / 0.4, 0, 1))
        for i in range(3):
            q = p.crop(i * w, (i + 1) * w)
            s.box(f'{tex}{i}', back=q, front=q.flip())
    q = s.pic(3, 3)
    d = np.hypot(q.x - 1.5, q.y - 1.5)
    q.light(d < 1.45, FIRE, 0.98 - 0.45 * d, alpha=np.clip(1.4 - d, 0, 1))
    s.cross('ember', q)
    paint_light(s, FIRE, strong=0.6)


# ───────────────────────────── Królewska: purple enamel in gold, lilies standing on it, strings of pearls under it ─────────────────────────────
PURPLE = ramp('#1c0538', '#34095e', '#541490', '#7a2cc0', '#a45ae4', '#d2a4f8')


def lily_pic(q, mat=GOLD, gem=None):
    """A lily of gold (a fleur-de-lis) that fills the picture."""
    w, h = q.w, q.h
    P = lambda pts: [(w / 2 + x * w, y * h) for x, y in pts]  # noqa: E731
    for sg in (-1, 1):
        curl = K.spline([(w / 2 + sg * w * x, h * y) for x, y in ((0.05, 0.66), (0.16, 0.46), (0.30, 0.31), (0.41, 0.36), (0.41, 0.49), (0.32, 0.54))], n=8)
        q.relief(q.line(curl, w * 0.17, w * 0.11), mat, 0.68, 0.5, line=0.45, drop=0.4)
        q.relief(q.line([(w / 2, h * 0.74), (w / 2 + sg * w * 0.20, h * 0.86), (w / 2 + sg * w * 0.27, h * 0.96)], w * 0.13, w * 0.08), mat, 0.62, 0.4, line=0.45, drop=0.3)
    q.relief(q.poly(P([(0, 0.0), (0.10, 0.14), (0.165, 0.30), (0.12, 0.48), (0.07, 0.62), (0.07, 0.98), (-0.07, 0.98), (-0.07, 0.62), (-0.12, 0.48), (-0.165, 0.30), (-0.10, 0.14)])), mat, 0.74, 0.7, line=0.45, drop=0.4)
    q.relief(q.rect(w * 0.24, h * 0.655, w * 0.76, h * 0.765), mat, 0.72, 0.3, line=0.55)
    if gem is not None:
        K.gem_pic(q, q.poly(P([(0, 0.20), (0.075, 0.33), (0, 0.47), (-0.075, 0.33)])), gem, 0.6)
    return q


def haloroyal():
    b = Build()
    y = -12.6
    n = 12
    w = seg(5.45, n)
    on = halo_ring(b, y, 0.6, n, lambda i: [box((-w / 2, -0.95, 4.6), (w, 1.9, 0.8), 'enamel'), box((-w / 2, -1.25, 4.4), (w, 0.45, 1.2), 'rim'), box((-w / 2, 0.8, 4.4), (w, 0.45, 1.2), 'rim')])
    for i in range(4):
        on_ring(b, on, y - 0.8, 4.95, i * 90, box((-2.75, -6.8, -0.2), (5.5, 7.0, 0.4), 'lily'), tilt=-7)
        on_ring(b, on, y - 0.8, 4.95, 45 + i * 90, box((-1.9, -4.6, -0.2), (3.8, 4.8, 0.4), 'lily2'), tilt=-7)
        for a, tex in ((i * 90, 'ruby'), (45 + i * 90, 'sapphire')):
            on_ring(b, on, y, 5.45, a, box((-1.0, -0.95, -0.2), (2.0, 1.9, 0.75), tex))
        # pearls between the stones: a string hangs in a bow, a drop in its middle
        for k_ in range(5):
            a = i * 90 + 9 + k_ * 18
            sag = 1.6 * math.sin(math.pi * (k_ + 0.5) / 5) ** 0.8
            rad = math.radians(a)
            b.at((5.35 * math.sin(rad), y + 1.5 + sag, 5.35 * math.cos(rad)), *ball((0, 0, 0), 1.0 if k_ == 2 else 0.8, 'pearl'), parent=on)
        rad = math.radians(45 + i * 90)
        b.at((5.35 * math.sin(rad), y + 4.2, 5.35 * math.cos(rad)), box((-0.45, -0.7, -0.45), (0.9, 1.7, 0.9), 'tear'), rot=(0, 45 + i * 90, 0), parent=on, glow=True)
    under_light(b, y, 15, 1.7)
    b.add(star((0, y - 6.2, -5.6), 0.0, 1.2, 0.4))
    orbit(b, 3, 7.0, y - 2.4, (0.8, -0.6), 'star', 5, (0.44, 0.34), 1.0)
    return {'slot': 'halo', 'name': 'Królewska', 'nameEn': 'Royal', 'density': 4, 'parts': b.parts}


def paint_haloroyal(s, t):
    def enamel(w, h, f):
        q = K.Pic(w, h, 4, seed=1041)
        q.relief(q.all, PURPLE, 0.50 + K.FACE_LIGHT[f], 0.3, drop=0, tex=(q.noise(1.0, 2, 2) - 0.5) * 0.2)
        if sides(f) and w > 1:
            for x in (w * 0.25, w * 0.75):
                q.relief(q.poly([(x, h * 0.24), (x + 0.36, h / 2), (x, h * 0.76), (x - 0.36, h / 2)]), GOLD, 0.72, 0.2, line=0.5)
            q.put(q.rect(-1, h * 0.12, 99, h * 0.12 + 0.2), PURPLE[5], 0.5)
        return q
    s.box('enamel', all=enamel)
    s.box('rim', all=K.plate(GOLD, 0.35, 0.62, seed=1042, tex=0.05, line=0.4, then=lambda q, f: q.shade(((q.x * 4) % 4 < 1), 0.72) if sides(f) else None))
    for k_, gem in (('lily', RUBY), ('lily2', None)):
        w, h, _ = s.size(k_)
        q = lily_pic(s.pic(w, h, seed=1043), GOLD, gem)
        s.box(k_, front=q, back=q.flip())
    s.box('ruby', all=stone(RUBY, 0.44, 1044, GOLD))
    s.box('sapphire', all=stone(SAPPHIRE, 0.44, 1045, GOLD))
    pearls(s, 'pearl')
    s.box('tear', all=stone(AMETHYST, 0.44, 1046, None, True))
    paint_light(s, ramp('#7a30d8', '#b070ff', '#e0c0ff', '#ffffff'))
    shine(s)


# ───────────────────────────── Cyfrowa: a hologram – a broken ring of black metal, screens of green data round it ─────────────────────────────
MATRIX = ramp('#02381c', '#04713a', '#0cb45c', '#32f08a', '#9cffc6', '#f0fff6')


def halocyber():
    b = Build()
    y = -13.2
    n = 16
    w = seg(5.2, n)
    gone = (3, 4, 9, 14)
    for i in range(n):
        if i in gone:
            continue
        a = {'bone': 'head', 'pivot': [0, y, 0], 'anim': 'bob', 'rate': 0.7, 'rot': [0, round(i * 360 / n, 3), 0]}
        b.add({**a, 'boxes': [box((-w / 2, -0.6, 4.6), (w, 1.2, 1.1), 'metal'), *([box((-0.45, -1.2, 4.75), (0.9, 2.4, 0.8), 'node')] if i % 4 == 1 else [])]})
        b.add({**a, 'glow': True, 'boxes': [box((-w / 2, -0.16, 5.68), (w, 0.34, 0.08), 'line'), box((-w / 2, -0.62, 4.9), (w, 0.04, 0.45), 'line')]})
    # screens stand outside it and turn the other way
    m, c = 10, seg(6.7, 10, 0.94)
    for i in range(m):
        if i in (2, 7):
            continue
        b.add({'bone': 'head', 'pivot': [0, y, 0], 'anim': 'bob', 'rate': -0.9, 'rot': [0, 36 * i, 0], 'glow': True, 'boxes': [box((-c / 2, -3.6 if i % 2 else -2.6, 6.7), (c, 4.6 if i % 2 else 3.4, 0), f'data{i % 4 // 2 if not i % 2 else 2 + i % 4 // 2}')]})
    # a finer ring inside, ticks like a dial's, over it a small cube of light that turns
    halo_ring(b, y - 1.4, 1.6, 12, [box((-0.18, -0.12, 2.9), (0.36, 0.24, 1.0), 'tick')], glow=True)
    halo_ring(b, y - 1.4, 1.6, 12, [box((-seg(2.9, 12) / 2, -0.1, 2.8), (seg(2.9, 12), 0.2, 0.14), 'line')], glow=True, a0=15)
    b.at((0, y - 3.6, 0), box((-1.1, -1.1, -1.1), (2.2, 2.2, 2.2), 'cube'), glow=True, anim='spin', rate=2.6)
    b.at((0, y - 3.6, 0), box((-0.55, -0.55, -0.55), (1.1, 1.1, 1.1), 'heart'), glow=True, anim='spin', rate=-3.4)
    # bits that rise from the ring
    orbit(b, 6, 5.4, y - 3.0, (0.9, -0.7, 1.3), 'bit', 2, (0.42, 0.3, 0.5), 2.6)
    under_light(b, y, 15, 1.2)
    return {'slot': 'halo', 'name': 'Cyfrowa', 'nameEn': 'Digital', 'density': 4, 'frames': 8, 'fps': 8, 'parts': b.parts}


def paint_halocyber(s, t):
    s.box('metal', all=K.plate(CASE, 0.35, 0.48, seed=1051, tex=0.03, line=0.45, then=lambda q, f: q.put(q.rect(q.w * 0.62, 0.25, q.w * 0.62 + 0.25, 0.5), MATRIX[3]) if f in ('front', 'back') else None))
    s.box('node', all=K.plate(CASE, 0.35, 0.60, seed=1052, line=0.45, then=lambda q, f: q.put(q.rect(q.w / 2 - 0.13, 0.4, q.w / 2 + 0.13, q.h - 0.4), MATRIX[4]) if sides(f) else None))
    for k_ in ('line', 'tick'):
        s.box(k_, all=K.glowing(MATRIX, v=0.62, core=False))
    # what the screens show: bars that rise and fall, dots, a running line – never letters
    for i in range(4):
        w, h, _ = s.size(f'data{i}')
        q = s.pic(w, h, seed=1053 + i)
        u, v = np.floor(q.x * 4).astype(int), np.floor(q.y * 4).astype(int)
        q.light(q.all, MATRIX, 0.30, alpha=0.13, dither=0)
        q.light(q.edge_all(), MATRIX, 0.62, alpha=0.75, dither=0)
        q.light(q.rect(0, 0, 0.6, 0.6) | q.rect(w - 0.6, 0, w, 0.6) | q.rect(0, h - 0.6, 0.6, h) | q.rect(w - 0.6, h - 0.6, w, h), MATRIX, 0.9, dither=0)
        r = np.random.RandomState(31 + i)
        if i % 2 == 0:
            for x in range(3, q.W - 3, 2):
                ph, sp = r.uniform(), r.randint(1, 3)
                high = (0.28 + 0.24 * math.sin(math.tau * (t * sp + ph)) + 0.12 * r.uniform()) * (h - 1.6)
                q.light((u == x) & (q.y > h - 0.75 - high) & (q.y < h - 0.6), MATRIX, 0.55 + 0.35 * (h - q.y) / h, alpha=0.95, dither=0)
            q.light((v == 3) & (q.x > 0.8) & (q.x < 0.8 + (w - 1.6) * (0.3 + 0.7 * ((t + 0.3 * i) % 1))), MATRIX, 0.86, dither=0)
        else:
            for x in range(3, q.W - 3, 3):
                speed, ph = r.randint(1, 3), r.uniform()
                f = ((q.y / h) - t * speed - ph) % 1
                q.light((u == x) & (f > 0.35) & (v % 2 == 0) & (q.y > 0.6) & (q.y < h - 0.6), MATRIX, np.clip(f, 0, 0.98), alpha=np.clip(f * 1.3 - 0.3, 0, 1), dither=0)
        s.pane(f'data{i}', q)

    def cube(w, h, f):
        q = K.Pic(w, h, 4)
        q.light(q.all, MATRIX, 0.4, alpha=0.22, dither=0)
        q.light(q.edge_all(), MATRIX, 0.82, alpha=0.95, dither=0)
        return q
    s.box('cube', all=cube)
    s.box('heart', all=K.glowing(MATRIX, v=0.75, t=t))
    q = s.pic(2, 2)
    q.light(q.rect(0.25, 0.25, 1.75, 1.75), MATRIX, 0.72)
    s.cross('bit', q)
    paint_light(s, MATRIX, strong=0.42)


# ───────────────────────────── Mroczna: a black hole – light falls into it, broken rock goes round ─────────────────────────────
ABYSS = ramp('#1a0440', '#3c0c86', '#6a1ed0', '#9c44ff', '#c884ff', '#ecccff', '#ffffff')
VOIDROCK = ramp('#050308', '#0d0815', '#191026', '#2a1c3e', '#42305e', '#66508a')


def halovoid():
    b = Build()
    y = -14.4
    # the hole: a ball no light comes out of
    d = 5.0
    b.at((0, y, 0), *[box((round(-w * d / 2, 3), round(-h * d / 2, 3), round(-q * d / 2, 3)), (round(w * d, 3), round(h * d, 3), round(q * d, 3)), 'hole') for w, h, q in ((1.0, 0.52, 0.52), (0.52, 1.0, 0.52), (0.52, 0.52, 1.0), (0.86, 0.72, 0.72), (0.72, 0.86, 0.72), (0.72, 0.72, 0.86))], anim='bob')
    # the disc of light round it, a second one tipped the other way
    for tilt, size, rate, tex in ((13, 1.22, -1.4, 'disc'), (-9, 0.98, -2.2, 'disc')):
        k = b.at((0, y, 0), box((-0.1, -0.1, -0.1), (0.2, 0.2, 0.2), 'hole'), anim='bob', rate=1.0)
        b.at((0, y, 0), box((-7.75, 0, -7.75), (15.5, 0, 15.5), tex), parent=k, scale=size, glow=True, anim='spin', rate=rate)
        b.parts[-1]['pivot'][1] = y + (0.12 if tilt > 0 else -0.12)
    # light bent round it: a thin ring that stands, seen from wherever one looks
    for a in (0, 60, 120):
        b.at((0, y, 0), box((-3.9, -3.9, 0), (7.8, 7.8, 0), 'lens'), rot=(0, a, 0), glow=True, anim='bob')
    # rocks torn off something, thorns of black glass among them
    for i in range(7):
        a = i * 360 / 7
        rad = math.radians(a)
        r = 7.6 + 0.8 * (i % 2)
        k = halo_ring(b, y, -0.5, 1, [box((-0.8 - 0.25 * (i % 3), -0.7 - 0.2 * (i % 2), round(r - 0.8, 3)), (1.6 + 0.5 * (i % 3), 1.4 + 0.4 * (i % 2), 1.7), f'rock{i % 3}')], a0=a)
        b.add(spike('head', (r * math.sin(rad), y - 0.6, r * math.cos(rad)), 2.8 + (i % 3) * 0.7, 0.95, 'thorn', rot=euler(around('y', a) @ around('x', -26) @ around('z', 14 * (-1) ** i)), parent=k))
        b.add(spike('head', (r * math.sin(rad), y + 0.6, r * math.cos(rad)), 1.7 + (i % 2) * 0.6, 0.8, 'thorn', rot=euler(around('y', a) @ around('x', 205) @ around('z', -10 * (-1) ** i)), parent=k))
    orbit(b, 5, 6.0, y, (2.2, 1.7, 2.8), 'spark', 3, (0.40, 0.28, 0.34), 1.6)
    return {'slot': 'halo', 'name': 'Mroczna', 'nameEn': 'Dark', 'density': 4, 'frames': 8, 'fps': 10, 'parts': b.parts}


def paint_halovoid(s, t):
    def hole(w, h, f):
        q = K.Pic(w, h, 4)
        q.put(q.all, '#050208')
        return q
    s.box('hole', all=hole)
    for tex, inner, strong in (('disc', 0.33, 1.0),):
        n = s.size(tex)[0]
        q = s.pic(n, n, seed=1061)
        x, y = q.x - n / 2, q.y - n / 2
        r, a = np.hypot(x, y) / (n / 2), np.arctan2(y, x)
        # arms of light wound round the hole; one step of the loop turns them by one arm
        arms = 3
        twist = a * arms + 9.0 * np.log(np.maximum(r, 0.05)) + math.tau * t
        band = 0.5 + 0.5 * np.sin(twist) + 0.28 * np.sin(twist * 2 + 1.3) + 0.55 * (q.noise(1.6, 5, 3) - 0.5)
        fall = np.clip((r - inner) / 0.05, 0, 1) * np.clip((1 - r) / 0.42, 0, 1)
        v = np.clip((0.30 + 0.62 * band) * (1.25 - 0.85 * np.clip((r - inner) / (1 - inner), 0, 1)), 0, 0.999)
        al = np.clip(fall * (0.25 + 0.85 * band) * strong, 0, 0.95)
        q.light((r > inner) & (r < 1) & (al > 0.04), ABYSS, v, alpha=al)
        s.pane(tex, q)
    q = s.pic(7.8, 7.8, seed=1063)
    r = np.hypot(q.x - 3.9, q.y - 3.9)
    al = np.clip(1 - np.abs(r - 3.0) / 0.55, 0, 1)
    q.light(al > 0.05, ABYSS, 0.55 + 0.42 * al, alpha=al * 0.85)
    s.pane('lens', q)
    for i in range(3):
        s.box(f'rock{i}', all=K.plate(VOIDROCK, 0.5, 0.50, seed=1064 + i, line=0.4, tex=0.16, then=lambda q, f, i=i: K.cracks(q, q.all, 4, 3 + i, ABYSS, t, 0.09, halo=0.35, base=0.4)))
        s.box(f'thorn{i}', all=K.plate(VOIDROCK, 0.35, 0.50 + 0.14 * i, seed=1067, line=0.4))
    q = s.pic(3, 3)
    d = np.hypot(q.x - 1.5, q.y - 1.5)
    q.light(d < 1.45, ABYSS, 0.98 - 0.4 * d, alpha=np.clip(1.4 - d, 0, 1))
    s.cross('spark', q)


# ───────────────────────────── Smocza (new): a dragon of jade that goes round over the head after its own tail, a pearl of fire before it ─────────────────────────────
JADE = ramp('#02201c', '#05403a', '#0a665a', '#149080', '#34bca2', '#7ce4c6', '#d0fbea')
CREAM = ramp('#5e4520', '#947236', '#c8a458', '#ecd08a', '#fbeebc', '#fffbe8')


def way(b, pts, wide, tex, high=None, lap=0.2, **more):
    """A chain of boxes that lie along a line in the open (their backs always up): tex0, tex1 …"""
    for i, (p, q) in enumerate(zip(pts, pts[1:])):
        d = np.array(q, float) - np.array(p, float)
        ln = float(np.linalg.norm(d))
        w, h = wide[i], (high or wide)[i]
        b.at(p, box((round(-w / 2, 3), round(-h / 2, 3), round(-w * lap / 2, 3)), (round(w, 3), round(h, 3), round(ln + w * lap, 3)), f'{tex}{i % 3}'), rot=euler(around('y', math.degrees(math.atan2(d[0], d[2]))) @ around('x', math.degrees(math.asin(max(-1, min(1, -d[1] / ln)))))), **more)


def halodragon():
    b = Build()
    y = -14.2
    on = halo_ring(b, y, 0.75, 1, [box((-0.05, -0.05, -0.05), (0.1, 0.1, 0.1), 'body0')])
    n = 17
    at = lambda f: (lambda a, r: (r * math.sin(a), y + 1.15 * math.sin(a * 2 + 0.6) - 0.6 * f, r * math.cos(a)))(math.radians(200 - 318 * f), 5.7 + 0.35 * math.sin(f * 14))  # noqa: E731
    pts = [at(i / n) for i in range(n + 1)]
    wide = [round(0.7 + 1.75 * math.sin(min(1, (i + 0.6) / n * 1.25) * math.pi / 2) ** 1.1 - 0.35 * max(0, i / n - 0.8) * 5, 3) for i in range(n)]
    way(b, pts, wide, 'body', lap=0.35, parent=on)
    # fins of gold along the back
    for i in range(1, n):
        p, q = pts[i], pts[i + 1]
        d = np.array(q) - np.array(p)
        k_ = wide[i]
        b.at((p[0], p[1] - k_ * 0.42, p[2]), box((-0.16, -1.15 * k_ ** 0.6, -0.1), (0.32, 1.2 * k_ ** 0.6, 1.0), 'fin'), rot=euler(around('y', math.degrees(math.atan2(d[0], d[2]))) @ around('x', 38)), parent=on)
    # the tail ends in a tuft of flame-shaped hair
    d = np.array(pts[0]) - np.array(pts[1])
    out = around('y', math.degrees(math.atan2(d[0], d[2])))
    b.at(pts[0], box((-1.6, -3.4, 0), (3.2, 4.2, 0), 'tuft'), rot=euler(out @ around('y', 90) @ around('z', 62)), parent=on)
    b.at(pts[0], box((-1.6, -3.4, 0), (3.2, 4.2, 0), 'tuft'), rot=euler(out @ around('x', 62)), parent=on)
    # the head: long jaws, a mane, golden antlers, whiskers that trail
    d = np.array(pts[-1]) - np.array(pts[-2])
    face = around('y', math.degrees(math.atan2(d[0], d[2])) + 8) @ around('x', 6)
    h = b.at(pts[-1], box((-1.55, -1.75, -0.6), (3.1, 2.6, 3.0), 'skull'), box((-0.95, -0.85, 2.3), (1.9, 1.3, 2.6), 'snout'), box((-1.2, -1.3, 4.3), (2.4, 0.95, 0.9), 'nose'), box((-0.5, -2.1, 0.4), (1.0, 0.7, 2.4), 'crest'), rot=euler(face), parent=on, scale=1.3)
    b.at(tuple(np.array(pts[-1]) + face @ np.array([0, 0.45, 0.6]) * 1.3), box((-0.95, 0, 0), (1.9, 0.7, 3.9), 'jaw'), box((-0.4, 0.6, 2.9), (0.8, 1.0, 0.6), 'beard'), rot=euler(face @ around('x', -13)), parent=on, scale=1.3)
    for x in (-1, 1):
        w = lambda v: tuple(np.array(pts[-1]) + face @ np.array([x * v[0], v[1], v[2]]) * 1.3)  # noqa: E731
        b.at(w((1.32, -1.25, 1.75)), box((-0.5, -0.5, -0.72), (1.0, 0.95, 1.44), 'eye'), rot=euler(face), parent=on, glow=True, scale=1.3)
        b.at(w((1.25, -2.0, 1.6)), box((-0.7, -0.3, -1.1), (1.4, 0.6, 2.2), 'browd'), rot=euler(face @ around('z', x * 14)), parent=on, scale=1.3)
        b.tube([w(v) for v in ((0.8, -1.6, -0.1), (1.4, -3.2, -1.2), (1.5, -4.6, -2.8))], (0.8, 0.62), 'horn', lap=0.5, parent=on)
        b.tube([w(v) for v in ((1.35, -2.9, -1.0), (2.3, -3.8, -0.8))], (0.55,), 'hornb', lap=0.4, parent=on)
        for v, deg, tex in (((1.4, -1.0, -0.4), 34, 'mane'), ((1.3, 0.1, -0.5), 58, 'mane'), ((0.7, -1.7, -0.6), 14, 'mane')):
            b.at(w(v), box((-0.9, 0, -4.2), (1.8, 0, 4.4), tex), rot=euler(face @ around('y', -x * deg * 0.8) @ around('z', x * deg)), parent=on, scale=1.2)
        b.tube([w(v) for v in ((1.2, -0.7, 4.4), (2.6, -0.9, 4.4), (3.6, -2.2, 3.2), (3.4, -3.4, 1.6))], (0.3, 0.26, 0.22), 'whisker', lap=0.5, parent=on)
    # legs with golden claws
    for i, sg in ((5, 1), (5, -1), (12, 1), (12, -1)):
        p, d = np.array(pts[i]), np.array(pts[i + 1]) - np.array(pts[i])
        o = around('y', math.degrees(math.atan2(d[0], d[2])))
        foot = p + o @ np.array([sg * 1.6, 1.5, 0.6])
        b.tube([tuple(p + o @ np.array([sg * 0.7, 0.3, 0])), tuple(p + o @ np.array([sg * 1.9, 0.9, -0.7])), tuple(foot)], (1.0, 0.75), 'leg', lap=0.4, parent=on)
        for c in (-0.45, 0, 0.45):
            b.at(tuple(foot), box((c - 0.14, -0.1, 0), (0.28, 0.35, 0.95), 'claw'), rot=euler(o @ around('x', 24)), parent=on)
    # the pearl it never catches
    rad = math.radians(200 - 318 * 1.10 - 15)
    pearl = (5.8 * math.sin(rad), y - 0.4, 5.8 * math.cos(rad))
    b.at(pearl, *ball((0, 0, 0), 1.9, 'pearl'), parent=on, glow=True)
    for i in range(3):
        b.add(flames('head', (pearl[0], pearl[1] + 0.2, pearl[2]), 0.46, i * 2.0, 'flame', parent=on, rot=[0, 60 * i, 0]) if i < 2 else {'bone': 'head', 'pivot': list(pearl), 'parent': on, 'glow': True, 'anim': 'pulse', 'boxes': [box((-2, -2, 0), (4, 4, 0), 'aura'), box((0, -2, -2), (0, 4, 4), 'auraside')]})
    under_light(b, y, 15, 2.2)
    return {'slot': 'halo', 'name': 'Smocza', 'nameEn': 'Dragon', 'density': 4, 'frames': 6, 'fps': 8, 'parts': b.parts}


def paint_halodragon(s, t):
    def body(q, f):
        if f == 'bottom':
            q.fill(q.all, CREAM, 0.55 - 0.22 * ((q.y % 0.6) < 0.18), 0.3)
        elif f in ('left', 'right'):
            q.fill(q.y > q.h * 0.74, CREAM, 0.62 - 0.25 * ((q.x % 0.6) < 0.18), 0.3)
    for i in range(3):
        s.box(f'body{i}', all=hide_of(JADE, 0.54, 1071 + i, 0.55, None, body, 0.25))
    s.box('skull', all=hide_of(JADE, 0.60, 1075, 0.6, None, None, 0.4))
    s.box('snout', all=hide_of(JADE, 0.64, 1076, 0.6, None, lambda q, f: q.fill(q.y > q.h - 0.35, CREAM, 0.7, 0.2) if sides(f) else None, 0.4))
    s.box('nose', all=K.plate(JADE, 0.4, 0.74, seed=1077, line=0.4, then=lambda q, f: [q.put(q.ell(q.w * x, q.h * 0.5, 0.17), '#02140f') for x in (0.3, 0.7)] if f == 'back' else None))
    s.box('jaw', all=K.plate(CREAM, 0.35, 0.60, seed=1078, line=0.4, then=lambda q, f: q.fill(q.all, RED, 0.5) if f == 'top' else None))
    gold = K.plate(GOLD, 0.3, 0.64, seed=1079, line=0.4)
    for k_ in ('crest', 'browd', 'claw', 'beard', 'whisker0', 'whisker1', 'whisker2', 'horn0', 'horn1', 'hornb0'):
        s.box(k_, all=gold)
    fin = K.Pic(1.0, 1.2, 4)

    def finned(w, h, f):
        q = K.Pic(w, h, 4)
        if f in ('left', 'right'):
            tipx = q.w * (0.95 if f == 'right' else 0.05)
            m = q.poly([(0, h), (w, h), (tipx, 0)])
            q.fill(q.all if w < 0.6 else m, GOLD, 0.50 + 0.36 * (1 - q.y / h), 0.3)
        elif f in ('front', 'back'):
            q.fill(q.y > h * 0.3, GOLD, 0.55)
        return q
    s.box('fin', all=finned)
    q = s.pic(3.2, 4.2, seed=1080)
    for dx, ln in ((-0.8, 3.0), (0.8, 3.2), (0.0, 4.1)):
        K.feather(q, (1.6, 4.1), (1.6 + dx, 4.2 - ln), 1.2, GOLD, bend=0.10 * (1 if dx > 0 else -1), v0=0.5, v1=0.9, line=0.6, barbs=0.12)
    s.pane('tuft', q)
    q = s.pic(1.8, 4.4, seed=1081)
    for dx, ln in ((-0.5, 3.4), (0.5, 3.6), (0.0, 4.3)):
        K.feather(q, (0.9, 4.4), (0.9 + dx, 4.4 - ln), 0.95, GOLD, v0=0.45, v1=0.9, line=0.6, barbs=0.12)
    s.box('mane', top=q, bottom=q)
    s.box('eye', all=K.glowing(ramp('#a01404', '#ff4a10', '#ffb040', '#fff2c0'), v=0.62))
    for i in range(2):
        s.box(f'leg{i}', all=hide_of(JADE, 0.54, 1082, 0.5, None, None, 0.35))
    fire = ramp('#b04008', '#f07c14', '#ffb83a', '#ffe48a', '#fffbe0')
    pearls(s, 'pearl', fire, 0.62, True)
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), fire, 2, t))
    q = s.pic(4, 4)
    r = np.hypot(q.x - 2, q.y - 2) / 2
    q.light(r < 1, fire, 0.6, alpha=np.clip(1 - r, 0, 1) ** 1.5 * 0.7)
    s.cross('aura', q)
    paint_light(s, ramp('#12a088', '#48e0c0', '#b0ffe8', '#ffffff'), strong=0.42)


# ───────────────────────────── Zegarowa (new): a clockwork – a great brass wheel, small ones that mesh with it, two hands ─────────────────────────────
def haloclock():
    b = Build()
    y = -13.0
    n = 16
    w = seg(5.3, n)
    on = halo_ring(b, y, 0.9, n, lambda i: [box((-w / 2, -0.7, 4.5), (w, 1.4, 1.0), 'rim'), box((-0.62, -0.5, 5.4), (1.24, 1.0, 1.05), 'tooth')])
    halo_ring(b, y, 0.9, n, [box((-w / 2, -0.2, 4.42), (w, 0.4, 0.2), 'tube')], glow=True)
    # spokes that carry a dial of light, its marks
    for i in range(4):
        on_ring(b, on, y - 0.1, 0, i * 90 + 45, box((-0.35, -0.22, 0.9), (0.7, 0.44, 3.8), 'spoke'), box((-0.7, -0.35, 2.4), (1.4, 0.7, 0.7), 'boss'))
    halo_ring(b, y, 0.9, 12, lambda i: [box((-0.22 if i % 3 else -0.4, -0.3, 3.1 if i % 3 else 2.7), (0.44 if i % 3 else 0.8, 0.3, 0.9 if i % 3 else 1.4), 'mark')], glow=True)
    # upright wheels stand on it like the points of a crown
    for i in range(4):
        big = i % 2 == 0
        r = 2.7 if big else 2.0
        a = i * 90
        on_ring(b, on, y - 0.5 - r * 0.86, 5.0, a, box((-r, -r, -0.22), (2 * r, 2 * r, 0.44), 'gear' if big else 'gear2'), tilt=-8)
        on_ring(b, on, y - 0.5 - r * 0.86, 5.0, a, *ball((0, 0, 0), 1.25 if big else 0.95, 'hub'), tilt=-8)
        on_ring(b, on, y - 0.5 - r * 0.86, 5.0, a, box((-0.35, -0.35, 0.3), (0.7, 0.7, 0.5), 'ruby'), tilt=-8, glow=True)
        on_ring(b, on, y - 0.7, 4.95, a + 45, box((-0.55, -2.6, -0.45), (1.1, 2.6, 0.9), 'post'), box((-0.8, -3.2, -0.7), (1.6, 0.7, 1.4), 'cap'))
        on_ring(b, on, y - 0.7, 4.95, a + 45, box((-0.4, -4.6, -0.4), (0.8, 1.4, 0.8), 'lamp'), glow=True)
    # the hands turn over the dial, the long one faster
    b.at((0, y - 1.1, 0), box((-0.45, -0.15, -1.2), (0.9, 0.3, 5.4), 'hand'), anim='spin', rate=4.0)
    b.at((0, y - 1.6, 0), box((-0.6, -0.15, -0.9), (1.2, 0.3, 3.9), 'hand2'), anim='spin', rate=1.0)
    b.at((0, y - 1.5, 0), *ball((0, 0, 0), 1.9, 'hub'), anim='bob')
    # two little wheels that mesh with the great one and turn against it
    for a, rate in ((22, -3.2), (202, -3.2)):
        rad = math.radians(a)
        b.at((8.3 * math.sin(rad), y - 0.1, 8.3 * math.cos(rad)), box((-2.3, -0.3, -2.3), (4.6, 0.6, 4.6), 'flat'), *ball((0, -0.2, 0), 1.0, 'hub'), anim='spin', rate=rate)
    under_light(b, y, 15, 1.4)
    orbit(b, 3, 6.8, y - 3.0, (0.9, -0.7), 'star', 5, (0.4, 0.3), 1.4)
    return {'slot': 'halo', 'name': 'Zegarowa', 'nameEn': 'Clockwork', 'density': 4, 'parts': b.parts}


def paint_haloclock(s, t):
    brass = lambda v=0.58, mat=BRASS, then=None, seed=1091: K.plate(mat, 0.4, v, seed=seed, tex=0.10, line=0.45, then=then)  # noqa: E731
    s.box('rim', all=brass(0.56, then=lambda q, f: (q.relief(q.rect(-1, 0.42, 99, 0.98), BRASS, 0.36, 0.2, drop=0), K.rivets(q, [(q.w / 2, 0.7)], GOLD, 0.26)) if f in ('front', 'back') and q.w > 1.5 else None))
    s.box('tooth', all=brass(0.64))
    s.box('tube', all=K.glowing(TEAL, v=0.62, core=False))
    s.box('mark', all=K.glowing(TEAL, v=0.72, core=False))
    copper = ramp('#2a0c06', '#4c170a', '#7c2a10', '#ad451a', '#d66a2a', '#f29a4c', '#ffcf8e')
    for k_ in ('spoke', 'post'):
        s.box(k_, all=brass(0.52, copper))
    for k_ in ('boss', 'cap'):
        s.box(k_, all=brass(0.64, GOLD))
    pearls(s, 'hub', GOLD, 0.62)
    s.box('ruby', all=stone(RUBY, 0.40, 1092, None, True))
    s.box('lamp', all=K.glowing(TEAL, v=0.70))
    for k_, mat, teeth in (('gear', GOLD, 10), ('gear2', copper, 8)):
        w, h, _ = s.size(k_)
        g = s.pic(w, h, seed=1093)
        gear(g, w / 2, h / 2, w / 2 - 0.02, mat, teeth, v=0.62)
        rim = lambda ww, hh, f, w=w, mat=mat: (lambda q: (q.fill(np.abs((q.x if ww > hh else q.y) - w / 2) < w * 0.22, mat, 0.45), q)[1])(K.Pic(ww, hh, 4))  # noqa: E731
        s.box(k_, front=g, back=g.flip(), all=rim)
    g = s.pic(4.6, 4.6, seed=1094)
    gear(g, 2.3, 2.3, 2.28, SILVER, 8, v=0.62)
    s.box('flat', top=g, bottom=g, all=lambda w, h, f: (lambda q: (q.fill((np.abs(((q.x - w / 2) / 1.7) % 1 - 0.5) > 0.24) & (np.abs(q.x - w / 2) < 1.9), SILVER, 0.42), q)[1])(K.Pic(w, h, 4)))
    for k_ in ('hand', 'hand2'):
        w, _, d = s.size(k_)
        q = s.pic(w, d, seed=1095)
        # (the lower edge of a top is its front: the hand points to the back)
        m = q.poly([(w / 2, 0), (w * 0.92, d * 0.24), (w * 0.62, d * 0.34), (w * 0.62, d * 0.80), (w * 0.95, d * 0.92), (w / 2, d), (w * 0.05, d * 0.92), (w * 0.38, d * 0.80), (w * 0.38, d * 0.34), (w * 0.08, d * 0.24)])
        q.relief(m, STEEL if k_ == 'hand' else GOLD, 0.66, 0.3, line=0.5, drop=0)
        s.box(k_, top=q, bottom=q, left=lambda w, h, f: brass(0.3)(w, h, f), right=lambda w, h, f: brass(0.3)(w, h, f))
    paint_light(s, TEAL, strong=0.42)
    shine(s, mat=ramp('#8ff5e2', '#d8fff8', '#ffffff'))


# ═════════════════════════════ new hats ═════════════════════════════
SOUL = ramp('#043a30', '#087a62', '#14c496', '#5cf6c4', '#c2ffe8', '#f6fffb')


# ───────────────────────────── Czaszka smoka: an old dragon's skull worn as a helmet, a cold fire still in its eyes ─────────────────────────────
def dragonskull():
    b = Build()
    b.on(box((-4.9, -11.4, -3.2), (9.8, 5.0, 8.4), 'cranium'), box((-3.7, -12.4, -1.8), (7.4, 1.1, 6.2), 'vault'), box((-4.0, -6.6, 3.6), (8.0, 4.6, 1.7), 'nape'))
    # the long upper jaw reaches out over the brow
    b.at((0, -9.4, -3.0), box((-4.0, -2.2, -4.6), (8.0, 3.2, 4.9), 'muzzle'), box((-3.0, -1.6, -9.0), (6.0, 2.6, 4.5), 'snout'), box((-0.7, -2.8, -7.6), (1.4, 1.2, 7.2), 'ridge'), box((-2.3, -2.2, -9.3), (4.6, 1.1, 2.0), 'nose'), rot=(5, 0, 0))
    fang = lambda x, y, z, k: [box((round(x - 0.55 * k, 3), y, round(z - 0.5 * k, 3)), (round(1.1 * k, 3), round(1.1 * k, 3), round(1.0 * k, 3)), 'tooth0'), box((round(x - 0.33 * k, 3), round(y + 1.1 * k, 3), round(z - 0.3 * k, 3)), (round(0.66 * k, 3), round(1.0 * k, 3), round(0.6 * k, 3)), 'tooth1')]  # noqa: E731
    teeth = []
    for x in (-1, 1):
        for i, (tx, z, k) in enumerate(((2.45, -8.4, 1.1), (2.5, -7.0, 0.75), (2.6, -5.6, 0.9), (3.4, -3.4, 1.05), (3.5, -2.0, 0.75), (3.5, -0.8, 0.65))):
            teeth += fang(x * tx, 0.8, z, k)
    b.at((0, -9.4, -3.0), *teeth, *fang(-0.9, 0.8, -8.6, 0.7), *fang(0.9, 0.8, -8.6, 0.7), rot=(5, 0, 0))
    for x in (-1, 1):
        # a deep socket with fire in it, a heavy brow, the bone of the cheek
        b.on(box((x * 4.45 - 1.35, -11.4, -5.5), (2.7, 3.6, 3.0), 'socket', mirror=x < 0))
        b.on(box((x * 4.45 - 0.75, -10.5, -5.72), (1.5, 1.8, 0.25), 'glare'), box((x * 5.85 - 0.12, -10.5, -4.9), (0.25, 1.8, 1.8), 'glare2'), glow=True)
        b.at((x * 4.6, -11.7, -4.1), box((-1.6, -0.9, -2.3), (3.2, 1.5, 5.4), 'brow', mirror=x < 0), rot=(8, x * -6, x * -14))
        b.tube([(x * 5.1, -8.4, -3.6), (x * 5.5, -6.4, -1.6), (x * 5.4, -5.2, 1.4), (x * 4.9, -6.4, 4.2)], (1.3, 1.2, 1.2), 'cheek', lap=0.4)
        b.on(box((x * 5.1 - 0.55, -5.6, -0.6), (1.1, 3.6, 2.8), 'hinge', mirror=x < 0), box((x * 5.1 - 0.4, -2.2, -0.1), (0.8, 1.4, 1.7), 'hinge2', mirror=x < 0))
        b.add(flames('head', (x * 5.0, -9.6, -5.3), 0.78, 1.1 + 1.9 * x, 'soul'))
        # horns: a great pair that sweeps back and up, a small one under it
        b.tube([(x * 3.6, -11.2, 2.4), (x * 5.6, -13.0, 4.4), (x * 7.8, -13.8, 6.8), (x * 9.4, -15.8, 8.8), (x * 9.7, -18.8, 9.6), (x * 8.8, -21.4, 9.2)], (2.6, 2.3, 2.0, 1.6, 1.1), 'horn', lap=0.35)
        b.tube([(x * 4.6, -8.6, 3.6), (x * 6.6, -8.8, 5.6), (x * 8.0, -9.8, 7.8), (x * 8.4, -11.4, 9.2)], (1.7, 1.4, 1.0), 'hornb', lap=0.35)
        b.add(spike('head', (x * 2.4, -10.6, -4.6), 1.8, 0.9, 'spur', rot=(-24, 0, x * 10), steps=2))
    for z, ln in ((-0.8, 2.0), (1.2, 2.8), (3.2, 2.4)):
        b.add(spike('head', (0, -12.2, z), ln, 1.2, 'spur', rot=(-20 - 6 * z, 0, 0), steps=2))
    b.add(spike('head', (0, -11.4, -9.6), 2.6, 1.2, 'spur', rot=(-30, 0, 0), steps=2))
    b.parts += [q for q in lit([b.parts[0]]) if q]
    return {'slot': 'hat', 'name': 'Czaszka smoka', 'nameEn': 'Dragon skull', 'density': 4, 'frames': 6, 'fps': 7, 'parts': b.parts}


def old_bone(v=0.60, seed=1, then=None, line=0.45):
    """Bone that lay in the earth: worn edges, pits, dark in its hollows."""
    def fn(w, h, f):
        q = K.plate(BONE, 0.5, v + 0.12, seed=seed, tex=0.11, line=line, sy=0.7)(w, h, f)
        pit = q.noise(0.45, seed + 3, 1) > 0.90
        q.shade(pit, 0.66)
        q.shade(np.clip((q.y / max(h, 0.1) - 0.7) * 1.4, 0, 1) * (sides(f)), 0.80)
        if then:
            then(q, f)
        return q
    return fn


def paint_dragonskull(s, t):
    def cracked(q, f):
        only = q.noise(3.0, 9, 1) > 0.50
        K.cracks(q, q.all, max(5, int(q.w * q.h / 5)), 7 + len(f), SOUL, t, 0.11, halo=0.55, only=only)
    s.box('cranium', all=old_bone(0.58, 1101, cracked))
    for k_, v in (('vault', 0.62), ('nape', 0.54), ('muzzle', 0.62), ('snout', 0.65), ('ridge', 0.72), ('hinge', 0.56), ('hinge2', 0.52), ('brow', 0.66)):
        s.box(k_, all=old_bone(v, 1102 + len(k_), (lambda q, f: q.put(q.ell(q.w * 0.42, q.h * 0.45, 0.9, 0.55), '#1a120b')) if k_ == 'muzzle' else None) if k_ != 'muzzle' else old_bone(v, 1102, lambda q, f: (q.put(q.ell(q.w * 0.5, q.h * 0.44, 1.2, 0.62), '#1a120b'), q.shade(q.ell(q.w * 0.5, q.h * 0.62, 1.5, 0.3), 1.2)) if f in ('left', 'right') else None))
    s.box('nose', all=old_bone(0.70, 1110, lambda q, f: [q.put(q.line([(q.w * x, q.h * 0.75), (q.w * (x + (0.10 if x > 0.5 else -0.10)), q.h * 0.40)], 0.3), '#3a2c1e') for x in (0.30, 0.70)] if f == 'front' else None))

    def socket(q, f):
        if f in ('front', 'left', 'right'):
            q.put(q.rect(0.4, 0.4, q.w - 0.4, q.h - 0.4), '#0a0806')
            q.put(q.rect(0.4, q.h - 0.65, q.w - 0.4, q.h - 0.4), BONE[2])
    s.box('socket', all=old_bone(0.56, 1111, socket))
    for k_ in ('glare', 'glare2'):
        def glare(w, h, f):
            q = K.Pic(w, h, 4)
            d = np.hypot((q.x - w / 2) / max(w, 0.3), (q.y - h / 2) / h)
            q.light(d < 0.52, SOUL, 0.98 - 0.9 * d + 0.06 * math.sin(math.tau * t))
            return q
        s.box(k_, all=glare)
    for i in range(2):
        s.box(f'tooth{i}', all=K.plate(BONE, 0.3, 0.76 + 0.08 * i, seed=1112, tex=0.05, line=0.4))
        s.box(f'spur{i}', all=old_bone(0.58 + 0.12 * i, 1113))
    for i in range(3):
        s.box(f'cheek{i}', all=old_bone(0.60, 1114 + i))
    dark = K.blend(BONE, ramp('#0a090b', '#161317', '#262126', '#3a333a', '#544a50', '#7c6e70', '#b4a49c'), 0.86)
    horn(s, 'horn', dark, 0.30, 0.84, 1118, 0.85, 0.55)
    horn(s, 'hornb', dark, 0.34, 0.82, 1124, 0.8, 0.5)
    s.cross('soul', K.flame_pic(s.pic(5, 7, seed=8), SOUL, 2, t))


# ───────────────────────────── Krucza korona: long black feathers all round, a raven's skull in front with an ember in its eyes ─────────────────────────────
RAVEN = ramp('#040409', '#0a0a13', '#13131f', '#1f2033', '#30334f', '#4b5278', '#7a88b4')
GLOSS = ramp('#0c1440', '#1c2f86', '#3a56c8', '#7a92f4', '#c4d2ff')
CINDER = ramp('#3a0206', '#80060e', '#d0141c', '#ff4a34', '#ff9a68', '#ffe4cc')


def ravencrown():
    b = Build()
    b.on(box((-4, -9.1, -4), (8, 1.5, 8), 'band', inflate=0.72), box((-4, -9.9, -4), (8, 0.7, 8), 'edge', inflate=0.92))
    # three rows: long ones behind, shorter towards the brow, small ones over their roots
    for i in range(15):
        a = 180 + (i - 7) * 20.5
        far = 1 - abs(i - 7) / 7
        rad = math.radians(a)
        ln = 6.8 + 6.4 * far ** 0.8
        sq = 1 / max(abs(math.sin(rad)), abs(math.cos(rad))) ** 0.55
        b.at((4.75 * math.sin(rad) * sq, -9.4, -4.75 * math.cos(rad) * -1 * sq), box((-1.5, -ln, 0), (3.0, ln + 0.6, 0), f'long{0 if ln > 11 else 1 if ln > 8.6 else 2}'), rot=euler(around('y', a) @ around('x', -(14 + 13 * (1 - far))) @ around('z', 9 * (-1) ** i)))
    for i in range(12):
        a = i * 30 + 15
        rad = math.radians(a)
        sq = 1 / max(abs(math.sin(rad)), abs(math.cos(rad))) ** 0.6
        b.at((5.0 * math.sin(rad) * sq, -9.0, 5.0 * math.cos(rad) * sq), box((-1.3, -4.4, 0), (2.6, 4.8, 0), 'short'), rot=euler(around('y', a) @ around('x', -30) @ around('z', 7 * (-1) ** i)))
    # the skull: its beak ends over the eyes
    b.at((0, -9.2, -5.4), box((-1.7, -2.5, -1.6), (3.4, 3.1, 3.2), 'skull'), box((-1.2, -3.1, -1.0), (2.4, 0.7, 2.4), 'cap'), rot=(14, 0, 0))
    b.at((0, -9.2, -5.4), box((-1.7, -2.5, -1.6), (3.4, 3.1, 3.2), 'skull_g', 0.04), rot=(14, 0, 0), glow=True)
    b.at((0, -9.4, -6.8), box((-0.8, -0.7, -2.0), (1.6, 1.5, 2.3), 'beak0'), box((-0.55, -0.35, -3.8), (1.1, 1.2, 1.9), 'beak1'), rot=(20, 0, 0))
    b.at((0, -8.1, -10.1), box((-0.35, -0.4, -1.1), (0.7, 0.9, 1.4), 'beak2'), rot=(48, 0, 0))
    # stones that smoulder in the band, chains with a feather at both temples
    for x in (-1, 1):
        b.at((x * 3.3, -8.4, -4.75), box((-0.75, -0.75, -0.35), (1.5, 1.5, 0.7), 'ember'), rot=(0, 0, 45), glow=True)
        b.at((x * 4.8, -8.4, 0), box((-0.35, -0.75, -0.75), (0.7, 1.5, 1.5), 'embers'), rot=(45, 0, 0), glow=True)
        k = b.at((x * 4.9, -7.8, -2.8), box((-0.15, 0, -0.15), (0.3, 2.4, 0.3), 'chain'), *ball((0, 2.7, 0), 0.9, 'bead'), anim='dangle', rate=0.8, phase=1.0 + x)
        b.at((x * 4.9, -4.8, -2.8), box((-0.9, 0, 0), (1.8, 3.8, 0), 'loose'), parent=k, rot=(0, 40 * x, 0), anim='dangle', rate=0.5, phase=2.0 + x)
    b.at((0, -8.4, 4.75), box((-0.75, -0.75, -0.35), (1.5, 1.5, 0.7), 'ember'), rot=(0, 0, 45), glow=True)
    return {'slot': 'hat', 'name': 'Krucza korona', 'nameEn': 'Raven crown', 'density': 4, 'parts': b.parts}


def paint_ravencrown(s, t):
    def thorned(q, f):
        if sides(f):
            q.fill(q.line([(x, q.h / 2 + 0.34 * math.sin(x * 2.4)) for x in np.arange(0, q.w + 0.2, 0.2)], 0.32), STEEL, 0.62, 0)
            q.fill(q.line([(x, q.h / 2 - 0.34 * math.sin(x * 2.4)) for x in np.arange(0, q.w + 0.2, 0.2)], 0.32), STEEL, 0.42, 0)
    s.box('band', all=K.plate(STEEL, 0.35, 0.26, seed=1131, line=0.4, then=thorned))
    s.box('edge', all=K.plate(STEEL, 0.3, 0.50, seed=1132, line=0.45))
    for k_, bend, v1 in (('long0', 0.05, 0.62), ('long1', 0.05, 0.60), ('long2', 0.06, 0.60), ('short', 0.05, 0.66), ('loose', 0.06, 0.6)):
        names = [n for n in s.areas if n == k_ or n.startswith(k_ + '~')]
        for n in names:
            w, h, _ = s.areas[n]['size']
            q = s.pic(w, h, seed=1133)
            up = k_ != 'loose'
            m = K.feather(q, (w / 2, h - 0.02 if up else 0.02), (w * 0.56, 0.08 if up else h - 0.08), w * 0.96, RAVEN, bend=bend, v0=0.34, v1=v1, line=0.8, barbs=0.13, blunt=0.25, drop=0, shaft='#8a94c0')
            # the blue gloss of a raven's feather, one side of the shaft
            g = m & (q.x > w * 0.56) & (q.x < w * 0.80) & (q.noise(1.4, 3, 2, sy=2.0) > 0.42)
            q.fill(g & (((q.x + q.y) * 2 % 1) < 0.6), GLOSS, 0.42, 0.3, 0.62)
            if up:
                q.put(q.edge(m) & (q.y < h * 0.10), '#7a0a12')
            p = {'front': q, 'back': q.flip()}
            K.paste(s.px, s.areas[n], 4, p)
    bone = lambda v=0.62, seed=1141: old_bone(v, seed)  # noqa: E731

    def skull(w, h, f):
        q = bone(0.64)(w, h, f)
        if f in ('left', 'right'):
            x = w * (0.42 if f == 'left' else 0.58)
            q.put(q.ell(x, h * 0.48, 0.92, 0.86), '#0c0807')
            q.light(q.ell(x, h * 0.50, 0.42, 0.40), CINDER, 0.70, halo=0.8)
        elif f == 'front':
            for x in (0.5, w - 0.5):
                q.put(q.ell(x, h * 0.46, 0.50, 0.66), '#0c0807')
                q.light(q.ell(x, h * 0.48, 0.25, 0.32), CINDER, 0.72, halo=0.8)
        return q
    s.box('skull', all=skull)
    s.box('cap', all=bone(0.70))
    for i in range(3):
        s.box(f'beak{i}', all=K.plate(K.blend(RAVEN, BONE, 0.30 - 0.1 * i), 0.4, 0.62 - 0.05 * i, seed=1142, line=0.5, then=lambda q, f: q.put(q.rect(q.w * 0.45, 0.45, q.w * 0.80, 0.7), '#07060a') if f in ('left', 'right') and q.w > 1.5 else None))
    for k_ in ('ember', 'embers'):
        s.box(k_, all=stone(CINDER, 0.44, 1143, None, True))
    s.box('chain', all=K.plate(STEEL, 0.1, 0.56, seed=1144, then=lambda q, f: q.shade((q.y % 0.6) < 0.25, 0.5)))
    pearls(s, 'bead', CINDER, 0.5)


# ───────────────────────────── Ametystowa korona: a geode broken open – crystals as tall as a hand grow out of the rock ─────────────────────────────
GEODE = ramp('#0e0c12', '#1c1922', '#2d2935', '#43404c', '#5f5b69', '#858090', '#b2aebc')
VIOLET = ramp('#26065c', '#4a14a4', '#7a34e0', '#ae6cff', '#dcb0ff', '#f8e8ff', '#ffffff')
ROSEQ = ramp('#5a0a4a', '#9c1a80', '#e044b4', '#ff86d4', '#ffc4ec', '#fff0fb', '#ffffff')


def crystalcrown():
    b = Build()
    r = np.random.RandomState(12)
    # the crust: lumps of rock round the head, a seam of crystal on their upper edge
    for side in range(4):
        for i in range(4):
            w = 10.2 / 4
            hh, out = r.uniform(2.0, 3.0), r.uniform(0, 0.55)
            k = (side + i) % 3
            q = [box((round(-5.1 + i * w, 3), round(-8.4 - hh + 1.6, 3), 4.35), (round(w, 3), round(hh, 3), round(1.35 + out, 3)), f'rock{k}')]
            b.at((0, 0, 0), *q, rot=(0, side * 90, 0))
            b.at((0, 0, 0), box((round(-5.1 + i * w + 0.1, 3), round(-8.4 - hh + 1.25, 3), 4.5), (round(w - 0.2, 3), 0.5, round(1.0 + out, 3)), f'seam{k}'), rot=(0, side * 90, 0), glow=True)
    # the crystals: (degrees round the head from the front, how far out, long, thick, leaning, twist, stuff)
    big = ((0, 4.6, 11.5, 2.5, 6, 0, 'v'), (24, 5.0, 7.4, 1.9, 16, 14, 'p'), (-26, 5.0, 8.4, 2.0, 15, -12, 'v'), (52, 5.5, 5.4, 1.6, 26, 10, 'v'), (-54, 5.4, 6.0, 1.7, 24, -14, 'p'), (86, 5.0, 8.0, 2.0, 18, 8, 'v'), (-88, 5.0, 6.8, 1.9, 20, -6, 'v'),
           (120, 5.3, 5.6, 1.6, 24, -10, 'p'), (-122, 5.3, 7.0, 1.8, 20, 12, 'v'), (154, 5.0, 7.6, 1.9, 16, 10, 'v'), (-156, 5.0, 5.0, 1.5, 26, -8, 'p'), (180, 4.8, 8.8, 2.1, 12, 0, 'p'))
    for a, rad, ln, th, lean, tw, k in big:
        a2 = math.radians(180 - a)
        at = (rad * math.sin(a2), -8.6, rad * math.cos(a2))
        q = spike('head', at, ln, th, 'cry' + k, rot=euler(around('y', 180 - a) @ around('x', -lean) @ around('z', tw) @ around('y', 45)))
        b.add(q)
        b.add({**{k_: v for k_, v in q.items() if k_ != 'boxes'}, 'boxes': [{**x, 'tex': x['tex'] + '_g', 'inflate': 0.04} for x in q['boxes']], 'glow': True})
        # splinters round its foot
        for d in (-1, 1):
            b.add(spike('head', (at[0] + d * 1.2 * math.cos(a2), -8.8, at[2] - d * 1.2 * math.sin(a2)), ln * 0.36, th * 0.55, 'bit', rot=euler(around('y', 180 - a) @ around('x', -lean - 14) @ around('z', tw + d * -26)), steps=2))
    # pieces that float over it
    for i in range(5):
        a = i * math.tau / 5
        b.add({'bone': 'head', 'pivot': [0, round(-16.0 + (i % 3) * 1.3, 3), 7.0], 'scale': (0.8, 0.55, 0.65)[i % 3], 'anim': 'orbit', 'phase': round(a, 3), 'rate': (0.6, -0.5)[i % 2], 'glow': True, 'boxes': [box((-0.6, -1.0, -0.6), (1.2, 2.0, 1.2), 'chip'), box((-0.35, -1.7, -0.35), (0.7, 3.4, 0.7), 'chip2')]})
    b.add(star((0.6, -17.5, -5.8), 0.3, 1.2, 0.46))
    b.add(star((-4.2, -13.5, -5.4), 2.6, 1.7, 0.36))
    return {'slot': 'hat', 'name': 'Ametystowa korona', 'nameEn': 'Amethyst crown', 'density': 4, 'frames': 6, 'fps': 6, 'parts': b.parts}


def paint_crystalcrown(s, t):
    for i in range(3):
        def rock(w, h, f, i=i):
            q = K.plate(GEODE, 0.5, 0.48, seed=1151 + i, tex=0.18, line=0.5)(w, h, f)
            ids, e, own = q.cells(max(3, int(w * h / 1.6)), 3 + i)
            q.rgb = np.clip(q.rgb * (0.86 + 0.34 * own)[..., None], 0, 255)
            q.shade(e < 0.10, 0.5)
            g = q.noise(0.4, 5 + i, 1) > 0.90
            q.fill(g & (e > 0.2), VIOLET, 0.62, 0)
            return q
        s.box(f'rock{i}', all=rock)
        s.box(f'seam{i}', all=lambda w, h, f, i=i: (lambda q: (q.light(q.all, VIOLET, 0.42 + 0.4 * q.noise(0.5, 3 + i, 1) + 0.10 * math.sin(math.tau * (t + i / 3))), q)[1])(K.Pic(w, h, 4, seed=i)))
    for k, mat in (('v', VIOLET), ('p', ROSEQ)):
        for i in range(3):
            def facet(w, h, f, i=i, mat=mat):
                q = K.Pic(w, h, 4, seed=1155 + i)
                up = (i + 1 - q.y / max(h, 0.1)) / 3
                half = np.where(q.x < w / 2, 0.12, -0.14)
                face = {'front': 0.10, 'left': -0.06, 'right': 0.14, 'back': -0.10, 'top': 0.26, 'bottom': -0.2}[f]
                streak = np.where(((q.x * 1.2 + q.y * 0.5 + i * 0.7) % 2.1) < 0.35, 0.16, 0)
                q.fill(q.all, mat, 0.20 + 0.40 * up + half + face + streak * 0.7, 0.25)
                q.fill(q.edge_all() & (q.x < 0.3), mat, 0.74, 0, 0.8)
                q.fill(q.edge_all() & (q.x > w - 0.3), mat, 0.10, 0, 0.5)
                # the light inside climbs to the point and starts again
                run = np.clip(1 - np.abs(((up - t * 1.0) % 1) - 0.5) * 3.2, 0, 1)
                if sides(f):
                    q.light(np.abs(q.x - w * 0.5) < max(0.14, w * 0.13), mat, 0.52 + 0.44 * run, alpha=0.15 + 0.8 * run, dither=0.2)
                return q
            s.box(f'cry{k}{i}', all=facet)
    for i in range(2):
        s.box(f'bit{i}', all=K.plate(VIOLET, 0.35, 0.46 + 0.16 * i, seed=1159, tex=0.08, line=0.3, amp=0.6))
    for k_ in ('chip', 'chip2'):
        s.box(k_, all=lambda w, h, f: (lambda q: (q.light(q.all, VIOLET, 0.5 + 0.3 * (1 - q.y / h) + np.where(q.x < w / 2, 0.12, -0.12)), q)[1])(K.Pic(w, h, 4)))
    shine(s, mat=ramp('#d8a4ff', '#f0dcff', '#ffffff'))


# ───────────────────────────── Czapka błazna: three horns of cloth with golden bells, diamonds of violet and gold ─────────────────────────────
HARLEQ = ramp('#170426', '#2c0a48', '#4c1478', '#7024a8', '#9a48d4', '#c88af0')
MUSTARD = ramp('#4a2604', '#85500a', '#c48714', '#eeb42a', '#ffd65e', '#fff0ac')
MOTLEY = ramp('#2c0308', '#5a0812', '#96111e', '#cc2230', '#f04a48', '#ff9080')


def jester():
    b = Build()
    b.on(box((-4, -9.6, -4), (8, 2.6, 8), 'band', inflate=0.85), box((-4.4, -11.0, -4.4), (8.8, 1.4, 8.8), 'crownj'))
    # points of cloth hang from the band all round, a bell on each second one – over the eyes they stay short
    for side in range(4):
        for i in range(3):
            x = -3.25 + i * 3.25
            b.at((0, -6.4, 0), box((round(x - 1.65, 3), -0.7, 5.0), (3.3, 2.4 if side != 2 else 1.7, 0.35), f'point{(i + side) % 2}'), rot=(-7, side * 90, 0))
    horns = (([(-1.6, -10.4, 0), (-4.4, -13.6, 0.2), (-8.0, -14.6, 0.2), (-10.9, -12.9, 0), (-12.2, -9.8, -0.2)], 'ha', 0.4), ([(1.6, -10.4, 0), (4.4, -13.6, 0.2), (8.0, -14.6, 0.2), (10.9, -12.9, 0), (12.2, -9.8, -0.2)], 'hb', 1.9), ([(0, -10.6, 0.6), (0, -14.6, 1.6), (0, -17.0, 4.4), (0, -16.4, 7.8), (0, -13.4, 9.8)], 'hc', 3.1))
    for pts, tex, ph in horns:
        k = b.tube(pts, (5.8, 4.7, 3.5, 2.4), tex, lap=0.24, anim={'anim': 'dangle', 'rate': 0.20, 'phase': ph})
        x, y, z = pts[-1]
        b.at((x, y + 0.2, z), box((-0.75, 0, -0.75), (1.5, 0.7, 1.5), 'collar'), *[{**q, 'origin': [q['origin'][0], round(q['origin'][1] + 1.9, 3), q['origin'][2]]} for q in ball((0, 0, 0), 2.9, 'bell')], box((-1.6, 1.75, -1.6), (3.2, 0.4, 3.2), 'bellrim'), parent=k, anim='dangle', rate=0.8, phase=ph + 1)
    # a brooch in front: a sun with a smile would be a face – so a star of gold with a green stone
    b.at((0, -8.4, -5.2), box((-1.9, -1.9, -0.3), (3.8, 3.8, 0.6), 'brooch'))
    b.at((0, -8.4, -5.6), box((-0.7, -0.7, -0.3), (1.4, 1.4, 0.6), 'gem'), rot=(0, 0, 45), glow=True)
    b.add(star((1.2, -9.4, -6.2), 0.9, 1.4, 0.36))
    b.add(star((-12.6, -8.4, -1.8), 2.8, 1.7, 0.34))
    b.add(star((12.8, -7.6, -1.8), 4.6, 2.0, 0.34))
    return {'slot': 'hat', 'name': 'Czapka błazna', 'nameEn': 'Jester hat', 'density': 4, 'parts': b.parts}


def paint_jester(s, t):
    def motley(a, c, seed, size=1.5):
        """Broad diamonds of two cloths."""
        def fn(w, h, f, i=0):
            q = K.Pic(w, h, 4, seed=seed + i)
            fold = q.noise(2.4, seed + i + len(f), 3) - 0.5
            u, v = (q.x - w / 2) / size + (q.y - h / 2) / (size * 1.3) + 0.5, (q.x - w / 2) / size - (q.y - h / 2) / (size * 1.3) + 0.5
            which = (np.floor(u) + np.floor(v)) % 2 == 0
            val = 0.54 + fold * 0.40 + K.FACE_LIGHT[f] * 0.9 + (0.12 * np.cos((q.x / w - 0.38) * 3.0) - 0.06)
            q.fill(which, a, val, 0.35)
            q.fill(~which, c, val, 0.35)
            if sides(f):
                q.shade(q.y > h - 0.4, 0.72)
                q.shade((q.x < 0.25) | (q.x > w - 0.25), 0.82)
            return q
        return fn
    pairs = {'ha': (HARLEQ, MUSTARD), 'hb': (MOTLEY, HARLEQ), 'hc': (MUSTARD, MOTLEY)}
    for tex, (a, c) in pairs.items():
        for i in range(segments(s, tex)):
            fn = motley(a, c, 1161 + 7 * i, (3.0, 2.5, 1.9, 1.4)[i])
            s.box(f'{tex}{i}', all=fn)
    s.box('crownj', all=motley(HARLEQ, MOTLEY, 1170, 2.2))
    p = s.pic(32, 2.6, wrap=True, seed=1171)
    K.cloth(p, p.all, HARLEQ, 0.50, 3, 0.10, 0.3)
    p.relief(p.rect(-1, -1, 33, 0.5) | p.rect(-1, 2.1, 33, 9), GOLD, 0.62, 0.25, line=0.4)
    for i in range(16):
        x = 1 + 2 * i
        p.relief(p.poly([(x, 0.7), (x + 0.5, 1.3), (x, 1.9), (x - 0.5, 1.3)]), MUSTARD if i % 2 else MOTLEY, 0.7, 0.25, line=0.4)
    s.box('band', ring=p, all=stuff(HARLEQ, 0.4, 1172))
    for i, (mat, edge_) in enumerate(((HARLEQ, GOLD), (MOTLEY, GOLD))):
        names = [n for n in s.areas if n == f'point{i}' or n.startswith(f'point{i}~')]
        for n in names:
            w, h, d = s.areas[n]['size']
            q = s.pic(w, h, seed=1173 + i)
            m = q.poly([(0, 0), (w, 0), (w, 0.5), (w / 2 + 0.2, h), (w / 2 - 0.2, h), (0, 0.5)])
            q.fill(m, mat, 0.58 + 0.3 * (q.noise(1.6, 3, 2) - 0.5), 0.35)
            q.fill(m & ~q.poly([(0.42, -1), (w - 0.42, -1), (w - 0.42, 0.35), (w / 2, h - 0.5), (0.42, 0.35)]), edge_, 0.64, 0.2)
            K.paste(s.px, s.areas[n], 4, {'front': q, 'back': q.flip()})
    s.box('collar', all=K.plate(GOLD, 0.3, 0.52, seed=1175, line=0.4))
    pearls(s, 'bell', GOLD, 0.66)
    s.box('bellrim', all=K.plate(GOLD, 0.2, 0.44, seed=1176, line=0.5))
    g = s.pic(3.8, 3.8, seed=1177)
    g.relief(g.poly(K.star_pts(1.9, 1.9, 1.9, 1.05, 8)), GOLD, 0.62, 0.6, line=0.6, drop=0)
    s.box('brooch', front=g, back=g.flip())
    s.box('gem', all=stone(EMERALD, 0.40, 1178, None, True))
    shine(s)


# ───────────────────────────── Cyber kaptur: black technical cloth, a strip of light round the face, a glass before the eyes' brow ─────────────────────────────
TECH = ramp('#07080c', '#0f1118', '#191c26', '#262a38', '#384052', '#566178', '#8a97b0')
HOLO = ramp('#7a0a5c', '#c81898', '#ff48d0', '#ff96e8', '#ffd8f6', '#ffffff')


def cyberhood():
    b = Build()
    b.on(box((-4, -8, -4), (8, 8, 8), 'hood', inflate=1.0), box((-4.3, -10.4, -3.6), (8.6, 1.7, 8.2), 'roof'), box((-2.6, -11.2, -1.2), (5.2, 1.0, 5.4), 'peak'), box((-3.4, -9.4, 4.8), (6.8, 6.6, 1.5), 'rear'))
    b.on(box((-2.2, -8.2, 6.1), (4.4, 4.0, 0.9), 'unit'), box((-5.2, -0.4, -5.2), (10.4, 1.6, 10.4), 'collar'))
    b.on(box((-2.2, -8.2, 6.1), (4.4, 4.0, 0.9), 'unit_g', 0.03), glow=True)
    # the edge round the face: a thick hem, the light runs along it
    b.on(box((-5.7, -10.2, -6.4), (11.4, 1.7, 2.6), 'hem'), box((-6.0, -8.8, -6.2), (1.7, 9.2, 2.4), 'hemside'), box((4.3, -8.8, -6.2), (1.7, 9.2, 2.4), 'hemside', mirror=True))
    b.on(box((-5.0, -8.75, -6.5), (10.0, 0.5, 0.5), 'led'), box((-4.55, -8.3, -6.35), (0.5, 8.6, 0.5), 'ledside'), box((4.05, -8.3, -6.35), (0.5, 8.6, 0.5), 'ledside'), box((-5.4, -10.35, -5.4), (10.8, 0.4, 0.4), 'led2'), glow=True)
    # a strip of glass before the brow
    b.on(box((-4.1, -7.7, -6.1), (8.2, 2.3, 0.3), 'glass'), clear=True)
    b.on(box((-4.1, -7.7, -6.16), (8.2, 2.3, 0), 'show'), glow=True)
    for x in (-1, 1):
        # a round module on the side with a ring of light, fins under it
        c = (x * 5.0, -5.0, 0.4)
        b.at(c, *coin((0, 0), 2.4, -1.3, 1.3, 'mod'), rot=(0, -90 * x, 0))
        b.at(c, box((-2.0, -2.0, -1.5), (4, 4, 0), 'dial'), rot=(0, -90 * x, 0), glow=True)
        for i in range(3):
            b.at((x * 5.1, -8.8 + 0.9 * i, 2.9), box((0 if x > 0 else -1.4, -0.25, -0.2), (1.4, 0.5, 2.8), 'fin', mirror=x < 0), rot=(12, 0, x * -10), scale=1 - 0.12 * i)
        # ears of an aerial: two blades that lean back, light on their edge
        b.at((x * 3.9, -10.2, 1.4), box((-0.4, -4.6, -1.2), (0.8, 4.8, 2.6), 'blade'), rot=(-34, 0, x * 16))
        b.at((x * 3.9, -10.2, 1.4), box((-0.14, -4.7, -1.42), (0.28, 4.5, 0.3), 'bladelit'), rot=(-34, 0, x * 16), glow=True)
        # straps with lit ends
        b.at((x * 4.4, 0.0, -5.8), box((-0.4, 0, -0.14), (0.8, 3.4 + 0.7 * x, 0.28), 'strap' + ('a' if x > 0 else 'b')), anim='dangle', rate=0.8, phase=1.0 + x)
    return {'slot': 'hat', 'name': 'Cyber kaptur', 'nameEn': 'Cyber hood', 'density': 4, 'frames': 8, 'fps': 8, 'parts': b.parts}


def paint_cyberhood(s, t):
    def tech(v=0.44, seed=1, hexes=False, then=None):
        def fn(w, h, f):
            q = K.Pic(w, h, 4, seed=seed)
            ix, iy = np.floor(q.x * 4).astype(int), np.floor(q.y * 4).astype(int)
            q.fill(q.all, TECH, v + K.FACE_LIGHT[f] * 0.9 + 0.26 * (q.noise(2.6, seed + len(f), 3) - 0.5) + np.where((ix + iy) % 3 == 0, -0.05, 0.02), 0.35)
            if hexes and sides(f) and w > 3:
                # a field of hexagons that thins out
                a, c = q.x / 1.1, q.y / 0.95
                row = np.floor(c)
                u, g = (a + 0.5 * (row % 2)) % 1 - 0.5, c - row - 0.5
                e = np.maximum(np.abs(u) * 1.05 + np.abs(g) * 0.5, np.abs(g) * 0.95)
                q.fill((e > 0.40) & (q.noise(3.0, 5, 1) > 0.44), TECH, 0.62, 0)
            q._over(q.edge_all(), TECH[0], 0.6)
            if then:
                then(q, f)
            return q
        return fn

    def open_(q, f):
        if f == 'front':
            q.cut(q.rect(0.8, 0.6, q.w - 0.8, 99))
        elif f in ('left', 'right'):
            q.fill(q.line([(q.w * 0.2, 7.0), (q.w * 0.5, 7.0), (q.w * 0.62, 6.2), (q.w * 0.9, 6.2)], 0.3), TECH, 0.80, 0)
    s.box('hood', all=tech(0.42, 1181, True, open_))
    s.box('roof', all=tech(0.48, 1182, True))
    s.box('peak', all=tech(0.54, 1183))
    s.box('rear', all=tech(0.46, 1184, True))
    s.box('collar', all=tech(0.50, 1185, False, lambda q, f: (q.fill(q.y < 0.4, TECH, 0.72, 0), q.fill(q.y > q.h - 0.4, TECH, 0.24, 0)) if sides(f) else None))
    for k_ in ('hem', 'hemside'):
        s.box(k_, all=K.plate(TECH, 0.5, 0.56, seed=1186, tex=0.05, line=0.4, then=lambda q, f: K.stitches(q, [(0.35, q.h - 0.35), (q.w, q.h - 0.35)] if q.w > q.h else [(q.w - 0.35, 0.3), (q.w - 0.35, q.h)], '#8a97b0', 0.7, 0.4) if f in ('front', 'left', 'right') else None))
    # cyan on one side, magenta on the other, a brighter spot that runs round
    def run(q, u):
        mix = np.clip(u, 0, 1)[..., None]
        base = ramp('#10ccff')[0] * (1 - mix) + ramp('#ff22c4')[0] * mix
        k_ = np.clip(1 - np.abs(((u - t + 0.5) % 1) - 0.5) * 5, 0, 1)[..., None]
        c = base * 0.96 + (255 - base * 0.96) * 0.72 * k_ ** 2
        q._over(q.all, c, 1.0)
        q.g[..., :3], q.g[..., 3] = c, 255
    for k_, where in (('led', lambda q, f: 0.25 + 0.5 * (q.x / q.w if f != 'back' else 1 - q.x / q.w)), ('led2', lambda q, f: 0.25 + 0.5 * (q.x / q.w if f != 'back' else 1 - q.x / q.w)), ('ledside', lambda q, f: 0.02 + 0.2 * (1 - q.y / q.h)), ('bladelit', lambda q, f: 0.6 + 0.4 * q.y / q.h)):
        s.box(k_, all=lambda w, h, f, where=where: (lambda q: (run(q, np.broadcast_to(where(q, f), q.x.shape)), q)[1])(K.Pic(w, h, 4)))
    g = s.pic(8.2, 2.3, seed=1187)
    g.fill(g.all, HOLO, 0.22 + 0.3 * (1 - g.y / 2.3), 0.4, 0.55)
    g.fill(g.poly([(1.0, 2.3), (2.6, 0), (3.6, 0), (2.0, 2.3)]), HOLO, 0.8, 0, 0.45)
    s.box('glass', front=g, back=g, all=lambda w, h, f: (lambda q: (q.fill(q.all, TECH, 0.5), q)[1])(K.Pic(w, h, 4)))
    g = s.pic(8.2, 2.3, seed=1188)
    for x in range(3, g.W - 3, 2):
        hh = 0.25 + 0.75 * (0.5 + 0.5 * math.sin(math.tau * (t + x * 0.09)) * math.sin(x * 1.7))
        g.light((np.floor(g.x * 4) == x) & (np.abs(g.y - 1.15) < hh * 0.62), HOLO, 0.62, alpha=0.9, dither=0)
    g.light(g.rect(0.2, 0.2, 8.0, 0.42) | g.rect(0.2, 1.9, 8.0, 2.12), HOLO, 0.5, alpha=0.8, dither=0)
    s.pane('show', g)
    for i in range(3):
        s.box(f'mod{i}', all=K.plate(TECH, 0.45, 0.58, seed=1189, tex=0.04, line=0.45))
    g = s.pic(4, 4, seed=1190)
    d, a = np.hypot(g.x - 2, g.y - 2), np.arctan2(g.y - 2, g.x - 2) / math.tau
    m = (d > 1.25) & (d < 1.75)
    k_ = np.clip(1 - np.abs(((a - t) % 1) - 0.5) * 2.4, 0, 1)
    g.light(m, NEONC, 0.35 + 0.6 * k_, alpha=0.55 + 0.45 * k_)
    g.light(d < 0.55, NEONC, 0.75)
    s.pane('dial', g)
    s.box('fin', all=K.plate(TECH, 0.2, 0.60, seed=1191, line=0.4))
    s.box('blade', all=K.plate(TECH, 0.45, 0.56, seed=1192, tex=0.04, line=0.45, then=lambda q, f: q.fill(q.rect(q.w * 0.4, 0.8, q.w * 0.6, q.h - 1.4), TECH, 0.22, 0) if f in ('left', 'right') else None))

    def unit(w, h, f):
        q = K.plate(TECH, 0.4, 0.40, seed=1193, line=0.45)(w, h, f)
        if f == 'back':
            for i in range(5):
                on = 0.35 + 0.6 * (0.5 + 0.5 * math.sin(math.tau * (t - i / 5)))
                y = 0.55 + i * 0.6
                q.light(q.poly([(w / 2, y), (w / 2 + 1.5, y + 0.55), (w / 2 + 1.5, y + 0.85), (w / 2, y + 0.3), (w / 2 - 1.5, y + 0.85), (w / 2 - 1.5, y + 0.55)]), NEONC, on, halo=0.4)
        return q
    s.box('unit', all=unit)
    for k_ in ('strapa', 'strapb'):
        s.box(k_, all=tech(0.56, 1194, False, lambda q, f: q.fill(q.y > q.h - 0.55, NEONC, 0.6, 0) if sides(f) else None))


NEONC = ramp('#045a70', '#0a9cc0', '#22e6ff', '#92f6ff', '#e6fdff', '#ffffff')


# ───────────────────────────── Ośmiornica: it sits there, holds on with all eight arms and looks about ─────────────────────────────
OCTO = ramp('#3e0a1c', '#741430', '#b42642', '#e84a4e', '#ff7a5e', '#ffaa80', '#ffdcb8')
SUCKER = ramp('#a86a5c', '#d89a84', '#f6c8ac', '#ffe8d2', '#fffaf0')


def octohat():
    b = Build()
    # the mantle: a round sack that leans back and sways a little
    k = b.at((0, -9.0, 0.4), box((-4.6, -5.4, -4.4), (9.2, 5.8, 9.0), 'mantle'), box((-5.3, -4.4, -3.4), (10.6, 4.2, 7.0), 'wide'), box((-3.5, -8.1, -2.8), (7.0, 3.0, 7.2), 'top'), box((-2.2, -9.4, -1.0), (4.4, 1.5, 4.8), 'tip'), rot=(-9, 0, 0), anim='dangle', rate=0.10, phase=0.4)
    for x in (-1, 1):
        b.at((0, -9.0, 0.4), box((x * 2.75 - 1.55, -4.9, -5.4), (3.1, 3.4, 1.6), 'eye'), box((x * 2.75 - 1.75, -5.5, -5.5), (3.5, 0.9, 1.9), 'lid', mirror=x < 0), rot=(-9, 0, 0), parent=k)
    b.at((0, -9.0, 0.4), box((-0.75, -1.5, -5.6), (1.5, 1.3, 1.6), 'siphon'), rot=(-9, 0, 0), parent=k)
    # eight arms: over the brow and curled up, down the cheeks, down the back of the head
    arms = (([(1.7, -8.9, -4.2), (2.4, -8.2, -6.0), (4.0, -7.4, -6.6), (5.4, -8.0, -6.6), (5.6, -9.4, -6.8), (4.7, -10.0, -7.0)], (2.0, 1.7, 1.4, 1.1, 0.8)),
            ([(4.0, -8.8, -2.6), (5.6, -7.4, -3.2), (5.7, -4.8, -3.7), (5.5, -2.2, -3.9), (6.1, -0.4, -4.2), (7.2, -0.6, -4.3)], (2.1, 1.8, 1.5, 1.2, 0.8)),
            ([(4.2, -8.8, 1.2), (6.0, -7.2, 1.4), (6.2, -4.2, 1.6), (6.4, -1.6, 1.2), (7.4, 0.2, 0.8), (8.6, -0.6, 0.6)], (2.2, 1.9, 1.6, 1.2, 0.8)),
            ([(2.4, -8.8, 4.0), (3.0, -7.0, 5.7), (3.2, -4.2, 6.0), (2.9, -1.4, 6.0), (3.6, 0.4, 6.5), (4.8, 0.2, 6.8)], (2.2, 1.9, 1.6, 1.2, 0.8)))
    for i, (pts, wide) in enumerate(arms):
        for x in (-1, 1):
            q = [(x * px, py + (0.5 if x < 0 and i > 0 else 0), pz) for px, py, pz in pts]
            b.tube(q[:3], wide[:2], 'arm', lap=0.45)
            m = b.tube(q[2:], wide[2:], 'end', lap=0.45, anim={'anim': 'dangle', 'rate': 0.35, 'phase': round(1.3 * i + x, 2)})
    return {'slot': 'hat', 'name': 'Ośmiornica', 'nameEn': 'Octopus hat', 'density': 4, 'frames': 8, 'fps': 3, 'parts': b.parts}


def paint_octohat(s, t):
    def skin(v=0.52, seed=1, then=None, spots=True):
        def fn(w, h, f):
            q = K.Pic(w, h, 4, seed=seed)
            d = np.minimum(np.minimum(q.x, w - q.x), np.minimum(q.y, h - q.y))
            q.fill(q.all, OCTO, v + K.FACE_LIGHT[f] + 0.26 * (q.noise(2.4, seed + len(f), 3) - 0.5) + 0.14 * np.clip(d / 1.2, 0, 1) - 0.08 + 0.10 * (0.5 - q.y / max(h, 0.1)), 0.4)
            if spots and w > 3 and h > 2:
                r = np.random.RandomState(seed + len(f))
                for _ in range(int(w * h / 5)):
                    x, y, k_ = r.uniform(0.6, w - 0.6), r.uniform(0.6, h - 0.6), r.uniform(0.35, 0.75)
                    q.fill(q.ell(x, y, k_), OCTO, 0.80, 0.2)
                    q.fill(q.ell(x, y, k_) & ~q.ell(x, y, k_ - 0.27), OCTO, 0.36, 0, 0.6)
            q._over(q.edge_all(), OCTO[1], 0.45)
            if then:
                then(q, f)
            return q
        return fn
    s.box('mantle', all=skin(0.54, 1201))
    s.box('wide', all=skin(0.52, 1202, lambda q, f: [q.fill(q.ell(x, q.h * 0.80, 0.62, 0.42), ramp('#ff6a8a', '#ff9ab0'), 0.6, 0, 0.8) for x in (1.0, q.w - 1.0)] if f == 'front' else None))
    s.box('top', all=skin(0.60, 1203))
    s.box('tip', all=skin(0.66, 1204))
    s.box('siphon', all=skin(0.62, 1205, lambda q, f: q.put(q.ell(q.w / 2, q.h / 2, 0.42), OCTO[0]) if f == 'front' else None, False))
    s.box('lid', all=skin(0.44, 1206, None, False))
    # it looks ahead, to one side, to the other, and blinks (the game shuts only a pet's eyes, so these are pictures)
    look = (0, 0, 0, 0.5, 0.5, -0.5, -0.5, None)[int(t * 8 + 0.01) % 8]

    def eye(w, h, f):
        q = K.plate(ramp('#b8a888', '#e0d4b4', '#f8f0d8', '#ffffff'), 0.4, 0.72, seed=1208, tex=0.02, line=0.5)(w, h, f)
        if f == 'front' and look is None:
            q = skin(0.56, 1207, None, False)(w, h, f)
            q.put(q.rect(0.4, h * 0.60, w - 0.4, h * 0.60 + 0.27), OCTO[0])
        elif f == 'front':
            c = w / 2 + look
            q.fill(q.ell(c, h / 2 + 0.15, 1.12, 1.12) & q.rect(0.25, 0, w - 0.25, h), ramp('#5a3400', '#a86a08', '#ecb024', '#ffe07a'), 0.72 - 0.3 * (q.y / h - 0.4), 0.3)
            q.put(q.rect(c - 0.88, h / 2 - 0.15, c + 0.88, h / 2 + 0.48) & q.rect(0.25, 0, w - 0.25, h), '#140608')
            q.put(q.rect(c - 0.62, h / 2 - 0.62, c - 0.12, h / 2 - 0.12), '#ffffff')
        return q
    s.box('eye', all=eye)
    for tex in ('arm', 'end'):
        n = segments(s, tex)
        for i in range(n):
            def arm(w, h, f, i=i):
                q = skin(0.54 + 0.04 * i, 1210 + i, None, False)(w, h, f)
                if f in ('front', 'left', 'right') and w > 0.7:
                    # suckers down one edge of every side one sees
                    k_ = 0.5 if w > 1.3 else 0.25
                    for y in np.arange(0.25, h - k_, 1.0):
                        q.put(q.rect(w - k_ - 0.27, y, w - 0.23, y + k_), SUCKER[3])
                        q.put(q.rect(w - k_ - 0.27, y + k_, w - 0.23, y + k_ + 0.25), OCTO[1], 0.8)
                return q
            names = [k for k in s.areas if k == f'{tex}{i}' or k.startswith(f'{tex}{i}~')]
            for k in names:
                w, h, d = s.areas[k]['size']
                K.paste(s.px, s.areas[k], 4, {'all': arm})


# ───────────────────────────── Wulkan na głowie: a small island with palms and a mountain on it that never sleeps ─────────────────────────────
BASALT = ramp('#0e0a0a', '#1c1514', '#2e2320', '#45352f', '#614c43', '#87705f', '#b09a86')
MAGMA = ramp('#5a1004', '#a62406', '#e24a0a', '#ff7d14', '#ffb02e', '#ffdd6a', '#fffad0')
SAND = ramp('#7a5a2a', '#a88448', '#d0ac68', '#ecd094', '#fbeac0')
JUNGLE = ramp('#082410', '#0f421a', '#1c6a28', '#34963a', '#62c052', '#a6e47e')


def volcano():
    b = Build()
    tiers = ((6.1, -9.6, 1.4, 'isle'), (5.3, -11.0, 1.5, 'r0'), (4.5, -12.6, 1.7, 'r1'), (3.7, -14.4, 1.9, 'r2'), (2.9, -16.2, 1.85, 'r3'))
    for r, y, h, tex in tiers:
        b.on(*disc(r, y, h, tex, 3, same=True))
    # the crater: a broken rim, the lava in it
    b.on(box((-1.9, -16.35, -1.9), (3.8, 0.4, 3.8), 'lake'), glow=True)
    for i in range(8):
        a = math.radians(i * 45 + 10)
        b.at((2.45 * math.sin(a), -16.0, 2.45 * math.cos(a)), box((-0.95, -1.0 - 0.45 * (i % 3), -0.5), (1.9, 1.3 + 0.45 * (i % 3), 1.0), 'rim'), rot=(0, i * 45 + 10, 0))
    # streams run down four sides over the steps
    for a, x, wide in ((180, 0.3, 2.5), (90, 0.4, 2.0), (-90, -0.3, 2.1), (0, -0.4, 1.8)):
        q = around('y', a)
        steps = []
        for (r, y, h, _), (r2, y2, h2, _) in zip(tiers[::-1], tiers[-2::-1]):
            steps.append(box((x - wide / 2, y - 0.12, r - 0.3), (wide, h + 0.1, 0.55), 'fall'))
            steps.append(box((x - wide * 0.6, y2 - 0.16, r - 0.1), (wide * 1.2, 0.3, r2 - r + 0.35), 'pool'))
            wide *= 0.9
            x += 0.35 * (1 if len(steps) % 4 else -1)
        b.at((0, 0, 0), *[{**k, 'origin': [round(v, 3) for v in k['origin']], 'size': [round(v, 3) for v in k['size']]} for k in steps], rot=euler(q), glow=True)
    # fire over it, bombs, three clouds of smoke
    b.add(flames('head', (0, -16.0, 0), 0.92, 0.0, 'flame'))
    b.add(flames('head', (0.7, -16.0, 0.6), 0.62, 1.9, 'flame', rot=[0, 45, 0]))
    b.add(flames('head', (-0.8, -16.0, -0.5), 0.56, 3.3, 'flame', rot=[0, 20, 0]))
    orbit(b, 5, 3.6, -19.4, (2.0, -1.6, 2.4), 'bomb', 3, (0.42, 0.3, 0.36), 2.2)
    for i, (x, y, z, k) in enumerate(((0.8, -21.6, 0.6, 1.0), (-0.6, -23.8, 1.5, 0.82), (1.2, -25.6, 2.6, 0.6))):
        b.at((x, y, z), *[box((round(-w / 2, 3), round(-h / 2, 3), round(-d / 2, 3)), (w, h, d), 'smoke') for w, h, d in ((2.4, 1.6, 1.7), (1.7, 2.1, 1.8), (1.8, 1.6, 2.4))], clear=True, scale=round(k * 1.42, 3), anim='float', phase=1.4 * i, rate=0.7)
    # palms on the beach, a rock, a chest half in the sand
    for x, z, lean, ph in ((-4.7, -3.2, -16, 0.3), (4.9, 2.6, 18, 2.0), (-3.6, 4.4, -10, 3.4)):
        top = (x + math.sin(math.radians(lean)) * 3.6, -13.2, z - 0.4)
        b.tube([(x, -9.6, z), (x + math.sin(math.radians(lean)) * 1.4, -11.5, z - 0.1), top], (0.75, 0.6), 'trunk', lap=0.4)
        for i in range(6):
            b.at(top, box((-0.7, 0, 0), (1.4, 0, 3.0), 'palm'), rot=euler(around('y', i * 60 + 14) @ around('x', -24 + 6 * (i % 2))), anim='dangle', rate=0.25, phase=ph + i)
    b.at((3.5, -9.6, -4.4), box((-0.9, -0.9, -0.6), (1.8, 1.0, 1.2), 'chest'), box((-0.95, -1.5, -0.65), (1.9, 0.7, 1.3), 'chestlid'), rot=(-8, -22, 6))
    return {'slot': 'hat', 'name': 'Wulkan na głowie', 'nameEn': 'Volcano on the head', 'density': 4, 'frames': 8, 'fps': 7, 'parts': b.parts}


def paint_volcano(s, t):
    def rock(v, seed, glow=0.0, moss=0.0):
        def fn(w, h, f):
            q = K.Pic(w, h, 4, seed=seed)
            ids, e, own = q.cells(max(3, int(w * h / 1.7)), seed + len(f))
            gy, gx = np.gradient(np.minimum(e, 0.5), 0.25)
            q.fill(q.all, BASALT, v + (own - 0.5) * 0.30 + K.FACE_LIGHT[f] + np.clip(gx * -0.4 + gy * -0.62, -1, 1) * 0.40, 0.4)
            if glow and sides(f):
                K.cracks(q, q.all, max(3, int(w * h / 3)), seed + 3, MAGMA, t, 0.09, halo=0.45, only=q.noise(2.0, 4, 1) > 1 - glow)
            if moss and f in ('top', 'front', 'left', 'right', 'back'):
                q.fill((q.noise(1.0, 9, 2) > 1 - moss) & ((q.y < h * 0.5) | (f == 'top')), JUNGLE, 0.62 + 0.3 * (q.noise(0.5, 2, 1) - 0.5), 0.4)
            return q
        return fn
    for i in range(4):
        for j in range(segments(s, f'r{i}')):
            s.box(f'r{i}{j}', all=rock(0.44 + 0.03 * i, 1221 + i, 0.30 + 0.12 * i, 0.46 if i == 0 else 0.26 if i == 1 else 0))

    def isle(w, h, f):
        q = K.Pic(w, h, 4, seed=1230)
        q.fill(q.all, SAND, 0.62 + K.FACE_LIGHT[f] + 0.3 * (q.noise(0.8, 2, 3) - 0.5), 0.4)
        if sides(f):
            low = h * 0.62 + 0.14 * np.sin(q.x * 2.2)
            q.fill(q.y > low, BASALT, 0.42 + 0.3 * (q.noise(0.7, 3, 2) - 0.5), 0.4)
            q.fill((q.y < 0.3), SAND, 0.88, 0)
        else:
            q.fill(q.noise(0.8, 6, 2) > 0.64, JUNGLE, 0.62, 0.4)
        return q
    for j in range(segments(s, 'isle')):
        s.box(f'isle{j}', all=isle)
    s.box('rim', all=rock(0.50, 1231, 0.0))
    s.box('lake', all=K.glowing(MAGMA, v=0.72, t=t))
    for k_ in ('fall', 'pool'):
        def lava(w, h, f):
            q = K.Pic(w, h, 4, seed=1232)
            down = q.y if sides(f) else (h - q.y)
            n = q.noise(0.7, 3, 2, sy=1.6, dy=-t)
            q.light(q.all, MAGMA, 0.52 + 0.55 * (n - 0.5) + 0.16 * np.cos((q.x / max(w, 0.1) - 0.5) * 3) + 0.10 * np.sin(math.tau * (down * 0.5 - 2 * t)))
            return q
        s.box(k_, all=lava)
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), MAGMA, 1, t))
    q = s.pic(3, 3)
    d = np.hypot(q.x - 1.5, q.y - 1.5)
    q.light(d < 1.3, MAGMA, 0.95 - 0.5 * d, alpha=np.clip(1.5 - d, 0, 1))
    s.cross('bomb', q)
    s.box('smoke', all=lambda w, h, f: (lambda q: (q.fill(q.all, ramp('#2a262c', '#3e3840', '#575058', '#766e76', '#9a929a'), 0.52 + K.FACE_LIGHT[f] * 1.3 + 0.4 * (q.noise(1.0, 4 + len(f), 2) - 0.5), 0.4, 0.86), q)[1])(K.Pic(w, h, 4, seed=1233)))
    for i in range(2):
        s.box(f'trunk{i}', all=K.plate(LEATHER, 0.2, 0.62, seed=1234, then=lambda q, f: q.shade((q.y % 0.6) < 0.25, 0.62)))
    q = s.pic(1.4, 3.0, seed=1235)
    K.feather(q, (0.7, 3.0), (0.7, 0.05), 1.4, JUNGLE, v0=0.42, v1=0.80, line=0.6, barbs=0.24, drop=0, shaft='#a6e47e')
    s.box('palm', top=q, bottom=q)
    for k_ in ('chest', 'chestlid'):
        s.box(k_, all=K.plate(LEATHER, 0.25, 0.60, seed=1236, line=0.4, then=lambda q, f: (q.fill(q.edge_all(), GOLD, 0.56, 0), q.fill(q.rect(q.w / 2 - 0.26, -1, q.w / 2 + 0.26, 0.4), GOLD, 0.8, 0) if f == 'front' and k_ == 'chest' else None)))


# ───────────────────────────── Korona faraona: striped cloth of gold and lapis, a cobra on the brow, the sun between two tall plumes ─────────────────────────────
LAPIS = ramp('#04093a', '#0a1668', '#142a9e', '#2448d0', '#4a78f0', '#90b4ff', '#d8e6ff')


def pharaoh():
    b = Build()
    # the cloth: over the head, spread out behind the ears, two ends in front
    b.on(box((-4, -8, -4), (8, 8, 8), 'cloth', inflate=0.95), box((-4.2, -10.0, -3.6), (8.4, 1.3, 8.0), 'over'), box((-4.95, -9.0, -5.5), (9.9, 2.0, 1.3), 'browb'))
    for x in (-1, 1):
        b.at((x * 4.9, -8.2, -1.2), box((0 if x > 0 else -1.7, 0, -1.0), (1.7, 3.0, 2.0), 'spread0', mirror=x < 0), rot=(0, x * 16, 0))
        b.at((x * 4.9, -5.4, -1.2), box((0 if x > 0 else -2.8, 0, -1.1), (2.8, 3.2, 2.2), 'spread1', mirror=x < 0), rot=(0, x * 16, 0))
        b.at((x * 4.9, -2.4, -1.2), box((0 if x > 0 else -3.8, 0, -1.2), (3.8, 2.9, 2.4), 'spread2', mirror=x < 0), rot=(0, x * 16, 0))
        b.at((x * 5.0, -2.4, -4.3), box((-1.2, 0, -0.5), (2.4, 4.6, 1.0), 'lappet', mirror=x < 0), box((-1.35, 4.5, -0.6), (2.7, 0.8, 1.2), 'lappetend', mirror=x < 0), rot=(-3, 0, x * -4))
        # the plumes
        for k, at, lean in ((1.0, (x * 1.8, -9.8, 1.7), 5), (0.62, (x * 4.2, -9.8, 1.5), 21)):
            b.at(at, *[box((-w / 2, y, -d / 2), (w, h, d), f'plume{i}', mirror=x < 0) for i, (w, y, h, d) in enumerate(((2.6, -2.8, 3.2, 1.0), (3.4, -9.6, 6.8, 1.3), (2.6, -11.0, 1.4, 1.0), (1.5, -11.8, 0.8, 0.7)))], rot=(-4, 0, x * lean), scale=k)
    # the sun before them
    b.on(*coin((0, -13.8), 2.9, 0.1, 0.9, 'sun'))
    b.on(box((-1.9, -15.7, -0.1), (3.8, 3.8, 0.3), 'disc'), glow=True)
    b.at((0, -13.8, 0.9), box((-5.0, -5.0, 0), (10, 10, 0), 'rays'), glow=True, anim='pulse')
    # the cobra: it rises from the brow, its hood spread
    b.tube([(0, -9.0, -5.6), (0, -10.6, -6.7), (0, -12.2, -6.3), (0, -13.9, -6.5)], (1.5, 1.4, 1.2), 'snake', lap=0.4)
    b.at((0, -12.5, -6.3), *[box((-w / 2, y, -d / 2), (w, h, d), f'hoodc{i}') for i, (w, y, h, d) in enumerate(((3.0, -2.3, 0.8, 0.8), (4.6, -1.6, 1.9, 0.9), (3.6, 0.2, 1.2, 0.85), (2.3, 1.3, 1.1, 0.8)))], rot=(8, 0, 0))
    b.at((0, -14.4, -6.6), box((-1.15, -0.9, -2.0), (2.3, 1.5, 2.9), 'snakehead'), rot=(12, 0, 0))
    b.at((0, -14.4, -6.6), box((-1.22, -0.62, -1.4), (2.44, 0.62, 0.7), 'eyes'), rot=(10, 0, 0), glow=True)
    # a scarab of lapis on the band
    for x in (-1, 1):
        b.on(box((x * 2.9 - 1.3, -8.75, -5.8), (2.6, 1.4, 0.6), 'wingb', mirror=x < 0))
    b.on(box((-0.95, -9.0, -6.0), (1.9, 1.8, 0.9), 'scarab'))
    # the tail of the cloth, bound with gold
    b.at((0, -1.6, 5.2), box((-1.5, 0, -0.8), (3.0, 1.5, 1.7), 'bind'), box((-1.2, 1.4, -0.65), (2.4, 3.6, 1.3), 'tail'), anim='dangle', rate=0.3, phase=1.0)
    b.add(star((0.0, -13.6, -1.2), 0.5, 1.3, 0.6))
    return {'slot': 'hat', 'name': 'Korona faraona', 'nameEn': 'Pharaoh crown', 'density': 4, 'parts': b.parts}


def paint_pharaoh(s, t):
    def striped(seed, per=1.3, way_='y', v=0.58, slant=0.0):
        """Bands of gold and lapis, each a fold of its own."""
        def fn(w, h, f):
            q = K.Pic(w, h, 4, seed=seed)
            u = (q.y if way_ == 'y' or not sides(f) else q.x) + slant * np.abs(q.x - w / 2)
            k_ = (u / per) % 1
            bump = 0.16 * np.sin(np.where(k_ < 0.56, k_ / 0.56, (k_ - 0.56) / 0.44) * math.pi) - 0.06
            val = v + bump + K.FACE_LIGHT[f] + 0.12 * (q.noise(1.6, seed, 2) - 0.5)
            q.fill(k_ < 0.56, GOLD, val, 0.3)
            q.fill(k_ >= 0.56, LAPIS, val - 0.10, 0.3)
            q.shade(((k_ - 0.56) % 1) < 0.12, 0.62)
            return q
        return fn

    def cloth(w, h, f):
        q = striped(1241, 1.3)(w, h, f)
        if f == 'front':
            q.cut(q.rect(0.7, -1, w - 0.7, 99))
        return q
    s.box('cloth', all=cloth)
    s.box('over', all=striped(1242, 1.3))
    for i in range(3):
        s.box(f'spread{i}', all=striped(1243 + i, 1.0, 'y', 0.58, 0.12))
    s.box('lappet', all=striped(1246, 0.9))
    gold = lambda v=0.62, then=None, seed=1247: K.plate(GOLD, 0.4, v, seed=seed, tex=0.05, line=0.45, then=then)  # noqa: E731
    s.box('lappetend', all=gold())
    s.box('browb', all=gold(0.60, lambda q, f: (q.fill(q.rect(-1, 0.45, 99, 0.72) | q.rect(-1, q.h - 0.72, 99, q.h - 0.45), GOLD, 0.30, 0), [K.gem_pic(q, q.rect(x, 0.85, x + 0.6, q.h - 0.85), (LAPIS, CINDER, TURQUOISE)[i % 3], 0.5) for i, x in enumerate(np.arange(0.35, q.w - 0.5, 0.95))]) if f == 'front' else None))
    # one picture for the whole plume, each block takes its own piece of it
    p = s.pic(3.4, 12.2, seed=1248)
    u = np.abs(p.x - 1.7) / 3.4
    bar = ((p.y + u * 7.4) / 1.55) % 1
    p.fill(bar < 0.40, LAPIS, 0.56 - 0.4 * u + 0.15 * (bar < 0.1), 0.3)
    p.fill((bar >= 0.40) & (bar < 0.62), CINDER, 0.46 - 0.3 * u, 0.3)
    p.fill(bar >= 0.62, TURQUOISE, 0.52 - 0.4 * u, 0.3)
    p.fill(np.abs(p.x - 1.7) < 0.30, GOLD, 0.76, 0)
    for i, y in enumerate((9.0, 2.2, 0.8, 0.0)):
        w, h, d = s.size(f'plume{i}')

        def piece(ww, hh, f, i=i, w=w, y=y):
            if f in ('front', 'back'):
                q = crop(p, 1.7 - w / 2, y, w, hh)
                rim = (q.x < 0.38) | (q.x > w - 0.38) | ((q.y < 0.38) & (i > 0) & (np.abs(q.x - w / 2) > (0 if i == 3 else (3.4, 2.6, 1.5)[i - 1] / 2 - 0.4)))
                q.fill(rim, GOLD, 0.66 - 0.16 * (q.x > w / 2), 0)
                return q
            return gold(0.62 if f != 'top' else 0.74)(ww, hh, f)
        s.box(f'plume{i}', all=piece)
    for i in range(3):
        s.box(f'sun{i}', all=gold(0.60, None, 1249))
    q = s.pic(3.8, 3.8, seed=1250)
    d = np.hypot(q.x - 1.9, q.y - 1.9)
    q.light(d < 1.88, ramp('#a41c04', '#e24a0a', '#ff8420', '#ffba44', '#ffe48c', '#fffbe0'), 0.96 - 0.40 * np.hypot(q.x - 1.3, q.y - 1.2))
    s.box('disc', front=q, back=q)
    q = s.pic(10, 10, seed=1251)
    d, a = np.hypot(q.x - 5, q.y - 5) / 5, np.arctan2(q.y - 5, q.x - 5)
    al = np.clip(1.05 - d, 0, 1) * np.clip(np.cos(a * 12) * 1.4 + 0.2, 0, 1) * (d > 0.45)
    q.light(al > 0.04, SUNLIGHT, 0.5 + 0.4 * (1 - d), alpha=np.clip(al * 1.3, 0, 0.85))
    s.pane('rays', q)
    for i in range(3):
        s.box(f'snake{i}', all=gold(0.60, lambda q, f: q.fill((q.y % 0.75) < 0.26, LAPIS, 0.56, 0) if f in ('front', 'back') else None))

    def hoodc(q, f):
        if f == 'front':
            q.fill(q.rect(0.42, -1, q.w - 0.42, 99) & ((q.y + 0.1) % 0.62 < 0.32), LAPIS, 0.60, 0)
            q.fill(np.abs(q.x - q.w / 2) < 0.27, CINDER, 0.55, 0)
    for i in range(4):
        s.box(f'hoodc{i}', all=gold(0.64, hoodc))
    s.box('snakehead', all=gold(0.70, lambda q, f: [q.put(q.rect(x - 0.13, 0.75, x + 0.13, 1.0), GOLD[0]) for x in (0.7, q.w - 0.7)] if f == 'front' else None))
    s.box('eyes', all=K.glowing(CINDER, v=0.60, core=False))

    def wingb(q, f):
        if f == 'front':
            for i in range(4):
                q.fill(q.rect(0.3 + i * 0.6, 0.3, 0.62 + i * 0.6, q.h - 0.3), (TURQUOISE, LAPIS)[i % 2], 0.55, 0)
    s.box('wingb', all=gold(0.60, wingb))
    s.box('scarab', all=K.plate(LAPIS, 0.5, 0.60, seed=1253, tex=0.05, line=0.5, then=lambda q, f: (q.put(q.rect(q.w / 2 - 0.13, 0.6, q.w / 2 + 0.13, 9), LAPIS[0]), q.put(q.rect(-1, 0.5, 9, 0.75), GOLD[4])) if f == 'front' else None))
    s.box('bind', all=gold(0.62))
    s.box('tail', all=striped(1254, 0.8))
    shine(s)


MADE = {'crown': (crown, paint_crown), 'tophat': (tophat, paint_tophat), 'santa': (santa, paint_santa), 'wizard': (wizard, paint_wizard), 'viking': (viking, paint_viking),
        'pirate': (pirate, paint_pirate), 'cowboy': (cowboy, paint_cowboy), 'knighthelm': (knighthelm, paint_knighthelm), 'kabuto': (kabuto, paint_kabuto),
        'astronaut': (astronaut, paint_astronaut), 'devilhorns': (devilhorns, paint_devilhorns),
        'headphones': (headphones, paint_headphones), 'dinohood': (dinohood, paint_dinohood), 'antlers': (antlers, paint_antlers),
        'halo': (halo, paint_halo), 'halofrost': (halofrost, paint_halofrost), 'halofire': (halofire, paint_halofire), 'haloroyal': (haloroyal, paint_haloroyal),
        'halocyber': (halocyber, paint_halocyber), 'halovoid': (halovoid, paint_halovoid), 'halodragon': (halodragon, paint_halodragon), 'haloclock': (haloclock, paint_haloclock),
        'dragonskull': (dragonskull, paint_dragonskull), 'ravencrown': (ravencrown, paint_ravencrown), 'crystalcrown': (crystalcrown, paint_crystalcrown), 'jester': (jester, paint_jester),
        'cyberhood': (cyberhood, paint_cyberhood), 'octohat': (octohat, paint_octohat), 'volcano': (volcano, paint_volcano), 'pharaoh': (pharaoh, paint_pharaoh)}
PAINT = {iid: fn for iid, (_, fn) in MADE.items()}


def items(season):
    global box, part, lit, flames, glint, spike
    box, part, lit, flames, glint, spike = season.box, season.part, season.lit, season.flames, season.glint, season.spike
    return {iid: make() for iid, (make, _) in MADE.items()}
