"""What a horse wears („Koń”, a place of its own from Hammer Client 3.0.6): caparisons, armour, wings, bags – on the body of the horse, donkey
or mule its rider sits on. Clay like the boats' things (gen_big_boats.Ride), four texture pixels to a pixel.

The space of a horse is the one of the game's own model (AbstractEquineModel), before it is made 1.1 × as big: the ground is y 24, −z is
where it looks. The body is a box x −5…5, y 3…13, z −12…10; the game's saddle lies over z −4…5, half a pixel thick (so ours begin
at 0.75 and hide it); the neck grows out of the front at y 3, the tail out of the back at x −1.5…1.5; legs swing under x ±5. The
rider's legs reach forward over both shoulders – a pommel is narrow. Nothing hangs on the head: it moves on its own.

gen_season.py takes these in (BIG_FILES).
    python3 tools/gen_big_horses.py out.png [id …]      look at them on a plain horse
"""
import math
import os
import sys

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_big_boats as B  # noqa: E402
import gen_big_pets as P  # noqa: E402
import season_kit as K  # noqa: E402
from gen_big_boats import BRASS, CANDLE, CARBON, FIRE, GOLD, IRON, SNOW, STEEL, VELVET, WHITE, Ride, lamp, metal, noise, scales, stuff, timber  # noqa: E402
from gen_big_pets import gloss, shell  # noqa: E402
from season_kit import ramp  # noqa: E402

TAU = math.tau
LEATHER = ramp('#1a0c06', '#331a0c', '#542c14', '#784220', '#9c5e32', '#c28550', '#e4b480')
INK = ramp('#0a0608', '#1a1014', '#2c1c22', '#443038', '#655058')


# ───────────────────────────── what several of them share ─────────────────────────────
def saddle(c, high=True, skin='saddle', trim='trim'):
    """Our own saddle over the game's: a seat, a narrow pommel, a cantle, flaps and stirrups."""
    s = c.part((0, 0, 0))
    c.box(s, (-4.5, 1.0, -4.0), (4.5, 3.0, 5.0), skin)
    c.box(s, (-5.0, 1.5, -4.5), (5.0, 3.0, 5.5), trim)
    c.box(s, (-1.5, -1.5, -5.5), (1.5, 2.0, -4.0), skin)
    c.box(s, (-1.0, -2.5, -6.0), (1.0, -1.0, -4.5), trim)
    c.box(s, (-4.0, -1.0 if high else 0.0, 4.5), (4.0, 2.0, 6.0), skin)
    c.box(s, (-3.0, -2.0 if high else -0.5, 5.0), (3.0, -0.5, 6.5), skin)
    c.box(s, (-3.5, -2.5 if high else -1.0, 5.25), (3.5, -1.5 if high else 0.0, 6.25), trim)
    for q in (1, -1):
        me = c.part((q * 5.0, 2.0, 0.0), rot=(0, 0, -5 * q), own=True)
        c.box(me, (q * 0.75, 0.0, -3.5), (q * 1.75, 7.5, 3.5), skin)
        c.box(me, (q * 0.75, 6.5, -2.5), (q * 1.75, 9.0, 2.5), skin)
        c.box(me, (q * 1.25, 1.0, -0.5), (q * 2.25, 12.0, 0.5), 'strap')
        c.box(me, (q * 1.0, 11.5, -1.75), (q * 2.5, 12.25, 1.75), 'iron')
        c.box(me, (q * 1.0, 14.5, -2.0), (q * 2.5, 15.25, 2.0), 'iron')
        for z in (-2.0, 1.25):
            c.box(me, (q * 1.25, 12.0, z), (q * 2.25, 15.0, z + 0.75), 'iron')
    return s


def leather(mat=LEATHER, thread='#d8b07a', v=0.50, quilt=False):
    """Waxed leather, a seam round every piece."""
    def fn(c):
        q = c.q
        u, w = B.over(c)
        q.fill(q.all, mat, v + c.lit * 1.2 + (noise(u / 0.7, w / 0.7, 5) - 0.5) * 0.14, 0.35)
        if quilt and c.w > 3 and c.h > 3:
            d = np.minimum(np.abs(((u + w) / 2.2 + 50) % 1 - 0.5), np.abs(((u - w) / 2.2 + 50) % 1 - 0.5))
            q._over(d < 0.045, mat[0], 0.6)
        if c.w > 2 and c.h > 2:
            e = (q.x > 0.4) & (q.x < c.w - 0.4) & (q.y > 0.4) & (q.y < c.h - 0.4)
            seam = e & ((q.x < 0.65) | (q.x > c.w - 0.65) | (q.y < 0.65) | (q.y > c.h - 0.65)) & (((q.x + q.y) * 1.3) % 1 < 0.6)
            q.put(seam, thread, 0.85)
        return c
    return fn


BASE = {'saddle': leather(), 'trim': metal(GOLD, 0.52), 'strap': leather(v=0.42), 'iron': metal(STEEL, 0.60)}


def drapes(c, skin='cloth', y1=18.0, flare=4.0, thin=0.75, front=True, split=True, step=0):
    """Cloth all round: over the shoulders and the croup and down the sides (a joint at the girth, so nothing hides the stirrup),
    the hem cut by its painter. Everything hangs a little outwards."""
    top = c.part((0, 0, 0))
    c.box(top, (-5.75, 1.75, -12.75), (5.75, 3.5, -4.0), skin)
    c.box(top, (-5.75, 1.75, 5.0), (5.75, 3.5, 11.0), skin)
    for q in (1, -1):
        me = c.part((q * 5.25, 2.0, 0), rot=(0, 0, -flare * q), own=True)
        c.box(me, (0, 0, -13.0), (q * thin, y1 - 2 - step, -2.5), skin)
        c.box(me, (0, 0, -2.5), (q * thin, y1 - 2 - step, 11.25), skin)
        rear = c.part((0, 2.0, 11.0), rot=(flare, 0, 0), own=True)
        if q > 0 or split:
            c.box(rear, (q * 1.75, 0, -thin), (q * 5.75, y1 - 2, 0), skin)
        if front:
            f = c.part((0, 5.5, -12.5), rot=(-flare * 0.7, 0, 0), own=True)
            c.box(f, (0, 0, -thin), (q * 5.75, y1 - 5.5, 0), skin)
    return top


def place(c):
    """Where a piece of cloth is: (which side: 'side', 'front', 'rear', 'top'; along it, down it – both in pixels of the horse)."""
    if c.face in ('left', 'right'):
        return 'side', c.Z, c.Y
    if c.face in ('top', 'bottom'):
        if c.face == 'bottom':
            c.q.a[:] = 0        # (nobody sees a cloth from below, and a cut hem would leave a line in the air)
        return 'top', c.X, c.Z
    return 'front' if c.Z.mean() < 0 else 'rear', c.X, c.Y


def hem(c, y, u, line, cut=True):
    """Cuts the cloth along a line (its lower edge by the place along it)."""
    if c.face == 'bottom':
        c.q.a[:] = 0
    if cut and c.face in ('left', 'right', 'front', 'back'):
        c.q.a[y > line] = 0
        c.q.g[y > line] = 0


# ───────────────────────────── Rycerski kropierz: red and gold in quarters, a hammer on each, a hem cut in tongues ─────────────────────────────
SCARLET = ramp('#2a0306', '#52080e', '#841018', '#b81c22', '#de3c34', '#f8705a', '#ffb49a')
OCHRE = ramp('#5a2e04', '#8e520a', '#c07e14', '#e8a828', '#fccc4c', '#ffe68c', '#fff8d6')


def knight():
    c = Ride('horse')
    drapes(c, 'cloth', 19.0, 5.0)
    saddle(c)
    # plates of steel over the breast and the croup
    top = c.part((0, 0, 0))
    c.box(top, (-5.0, 1.0, 6.25), (5.0, 2.5, 10.5), 'plate')
    c.box(top, (-3.5, 0.25, 6.75), (3.5, 1.5, 11.25), 'plate')
    for z in (7.5, 9.5):
        c.box(top, (-0.75, -0.75, z), (0.75, 0.75, z + 1.0), 'trim')
    f = c.part((0, 5.0, -13.0), rot=(8, 0, 0), own=True)
    c.box(f, (-5.0, 0, -1.0), (5.0, 4.5, 0.5), 'plate')
    c.box(f, (-3.5, 4.0, -1.0), (3.5, 6.0, 0.25), 'plate')
    c.box(f, (-1.5, 1.0, -2.0), (1.5, 4.0, -0.5), 'boss')
    c.box(f, (-1.0, 1.5, -2.75), (1.0, 3.5, -1.5), 'boss')
    # tassels at the corners
    for q in (1, -1):
        for z in (-12.0, 10.0):
            me = c.part((q * 6.4, 3.0, z), 'dangle', -1, own=True, phase=z, rate=0.5)
            c.box(me, (-0.25, 0, -0.25), (0.25, 2.0, 0.25), 'cord')
            c.box(me, (-0.75, 1.5, -0.75), (0.75, 3.0, 0.75), 'cord')
            c.box(me, (-0.75, 3.0, -0.75), (0.75, 6.0, 0.75), 'tassel')
    return c


def hammer_sign(q, x, y, cx, cy, s, mat=OCHRE, dark=None):
    """The hammer of our mark, upright, its head s pixels wide."""
    head = (np.abs(x - cx) < s * 0.40) & (np.abs(y - cy + s * 0.28) < s * 0.17)
    faces = (np.abs(np.abs(x - cx) - s * 0.46) < s * 0.10) & (np.abs(y - cy + s * 0.28) < s * 0.27)
    stick = (np.abs(x - cx) < s * 0.10) & (y > cy - s * 0.1) & (y < cy + s * 0.60)
    m = head | faces | stick | (np.abs(x - cx) < s * 0.17) & (np.abs(y - cy - s * 0.60) < s * 0.09)
    if dark is not None:
        q._over(q.grow(m, 2) & ~m, dark, 0.8)
    q.relief(m, mat, 0.60, 0.25, amp=0.5, line=0.55, drop=0.5)
    return m


def paint_knight():
    def cloth(c):
        q = c.q
        where, u, y = place(c)
        fold = 0.09 * np.sin(u * 1.25 + 0.4 * np.sin(u * 0.4)) * np.clip((y - 4) / 8, 0, 1) if where != 'top' else 0
        weave = np.where((np.floor(q.x * 4) + np.floor(q.y * 4)) % 2 == 0, 0.025, -0.025)
        # quarters: the change of colour at the middle of each side
        if where == 'side':
            a = (u < -1.0) ^ (y > 9.5)
            tongue = np.abs(((u + 40.0) / 3.45) % 1 - 0.5) * 2
            line = 18.4 - 3.0 * tongue ** 1.6
            border = (line - y) / np.sqrt(1 + (3.6 * tongue ** 0.6) ** 2 * 0.35)
        elif where == 'top':
            a = u > 0
            line, border = 99, np.full_like(y, 9.0)
        else:
            a = (u > 0) ^ (y > 9.5)
            tongue = np.abs(((u + 40.0) / 2.9) % 1 - 0.5) * 2
            line = 18.2 - 2.8 * tongue ** 1.6
            border = (line - y) / np.sqrt(1 + (3.6 * tongue ** 0.6) ** 2 * 0.35)
        q.fill(q.all, SCARLET, 0.50 + c.lit * 1.1 + fold + weave, 0.35)
        q.fill(np.broadcast_to(a, q.a.shape), OCHRE, 0.50 + c.lit * 1.1 + fold + weave, 0.35)
        if where == 'side':
            for cx, cy, on in ((-7.4, 6.2, True), (-7.4, 13.0, False), (5.4, 6.2, False), (5.4, 13.0, True)):
                hammer_sign(q, u, y, cx, cy, 4.4, SCARLET if on else OCHRE, (OCHRE if on else SCARLET)[1])
            seam = (np.abs(u + 1.0) < 0.35) | (np.abs(y - 9.5) < 0.35)
            q.relief(seam & (y < line - 0.8), OCHRE, 0.74, 0.2, line=0.5, drop=0.4)
        gold = (border < 0.95) & (border > -0.2) & np.broadcast_to(where != 'top', q.a.shape)
        q._over(q.grow(gold, 1) & ~gold, SCARLET[0], 0.75)
        q.relief(gold, OCHRE, 0.68 + fold, 0.25, line=0.35, drop=0)
        hem(c, y, u, line)
        return c

    def plate(c):
        metal(STEEL, 0.60)(c)
        q = c.q
        q.relief(q.edge_all() | q.edge(q.all, 1), GOLD, 0.58 + np.clip(c.lit, -0.2, 0.2), 0.2, line=0.3, drop=0)
        return c

    def tassel(c):
        c.q.fill(c.q.all, OCHRE, 0.52 + c.lit + 0.18 * np.sin((c.x + c.z) * 9), 0.3)
        return c
    return {**BASE, 'cloth': cloth, 'plate': plate, 'boss': metal(GOLD, 0.60), 'cord': stuff(OCHRE, 0.6), 'tassel': tassel, 'saddle': leather(SCARLET, '#ffe08a', 0.40)}


# ───────────────────────────── Smocza zbroja: plates like a dragon's hide, thorns along the back, embers between them ─────────────────────────────
WYRM = ramp('#080609', '#160d12', '#2a151c', '#45202a', '#6a303a', '#9a4a4c', '#d08070')
THORN = ramp('#1a120e', '#3a2a20', '#6a5040', '#a08468', '#d2ba98', '#f6ead2')
EMBER = ramp('#5a0c02', '#b42a04', '#f05a0a', '#ff9a24', '#ffd45e', '#fff6c8')


def dragon():
    c = Ride('horse')
    back = c.part((0, 0, 0))
    # the croup: rows of plates that overlap towards the tail
    for i, (z, w, y) in enumerate(((5.5, 5.75, 1.5), (7.5, 5.5, 1.75), (9.5, 5.0, 2.25))):
        c.box(back, (-w, y, z), (w, y + 2.0, z + 2.75), 'scale')
        for q in (1, -1):
            for k in range(4):
                me = c.part((q * (5.25 + 0.15 * k), y + 1.4 + 2.5 * k, z), rot=(0, 0, -(6 + 2 * k) * q), own=True)
                c.box(me, (0, 0, -0.25), (q * 1.25, 3.5, 2.75), 'scale')
    # the shoulders and the flanks
    for i, z in enumerate((-12.5, -9.75, -7.0)):
        c.box(back, (-5.75, 1.5, z), (5.75, 3.5, z + 3.0), 'scale')
        for q in (1, -1):
            for k in range(4 if i < 2 else 3):
                me = c.part((q * (5.25 + 0.15 * k), 3.0 + 2.5 * k, z), rot=(0, 0, -(6 + 2 * k) * q), own=True)
                c.box(me, (0, 0, 0), (q * 1.25, 3.5, 3.0), 'scale')
    # the breast: a horned skull of iron
    f = c.part((0, 6.0, -12.75), rot=(6, 0, 0), own=True)
    c.box(f, (-5.5, 0, -1.0), (5.5, 7.0, 0.5), 'scale')
    c.box(f, (-3.5, 0.5, -2.5), (3.5, 4.5, -0.5), 'mask')
    c.box(f, (-2.5, 4.0, -2.75), (2.5, 7.5, -0.75), 'mask')
    c.both(f, (0.75, 1.75, -2.75), (2.75, 3.25, -2.25), 'eye')
    c.both(f, (1.0, 7.0, -2.75), (1.75, 8.75, -2.0), 'thorn')
    c.both(f, (2.0, 6.75, -2.5), (2.5, 7.75, -2.0), 'thorn')
    c.shine(f, ('eye',))
    for q in (1, -1):
        for (x, y, z), rot_, ln in (((3.2, 6.6, -14.4), (-34, 0, 62), 6.0), ((4.8, 8.6, -13.8), (-30, 0, 96), 4.5), ((4.6, 11.2, -13.4), (-30, 0, 118), 3.5)):
            me = c.part((q * x, y, z), rot=(rot_[0], 0, rot_[2] * q), own=True)
            c.box(me, (-1.0, -ln * 0.4, -1.0), (1.0, 0.5, 1.0), 'thorn')
            c.box(me, (-0.75, -ln * 0.75, -0.75), (0.75, -ln * 0.4, 0.75), 'thorn')
            c.box(me, (-0.25, -ln, -0.25), (0.25, -ln * 0.75, 0.25), 'thorn')
    # thorns along the back, the longest in the middle of the croup
    for z, ln in ((-11.5, 2.5), (-9.0, 3.5), (-6.8, 2.5), (7.0, 3.5), (8.8, 5.0), (10.6, 4.5)):
        me = c.part((0, 2.0, z), rot=(-26, 0, 0), own=True)
        c.box(me, (-1.0, -ln * 0.45, -1.0), (1.0, 0.5, 1.25), 'thorn')
        c.box(me, (-0.75, -ln * 0.8, -0.5), (0.75, -ln * 0.45, 1.0), 'thorn')
        c.box(me, (-0.25, -ln, 0.0), (0.25, -ln * 0.8, 0.5), 'thorn')
    # small wings of iron on the flanks, folded
    for q in (1, -1):
        for i, (y, deg, ln) in enumerate(((3.5, 14, 13.0), (5.0, 24, 12.0), (6.5, 35, 10.5))):
            me = c.part((q * (6.9 + 0.35 * i), y, 3.5), rot=(-deg, 6 * q, 0), own=True)
            c.box(me, (0, -1.0, 0), (q * 0.75, 1.0, ln * 0.6), 'finger')
            c.box(me, (0, -0.75, ln * 0.55), (q * 0.75, 0.5, ln * 0.85), 'finger')
            c.box(me, (q * 0.25, -0.25, ln * 0.8), (q * 0.75, 0.25, ln), 'thorn')
            if i < 2:
                c.box(me, (q * 0.25, 0.75, 0.5), (q * 0.5, 3.0, ln * 0.55), 'skin')
    saddle(c)
    return c


def paint_dragon():
    def scale(c):
        q = c.q
        u, w = (c.X, c.Z) if c.face in ('top', 'bottom') else (c.X, c.y) if c.face in ('front', 'back') else (c.Z, c.y)
        s = scales(u, w + 20.2, 1.75, 0.9)
        q.fill(q.all, WYRM, 0.50 + c.lit * 1.2 + 0.17 * s, 0.3)
        # what glows between the plates: along the rim of each one
        low = c.face in ('left', 'right') and 'rot' in c.p
        root = (c.y > 3.12) if low else np.zeros_like(c.y, bool)
        q.light(np.broadcast_to(root, q.a.shape), EMBER, np.clip(0.42 + 0.30 * np.sin(TAU * (c.t - c.Z / 22 - c.Y / 30)) + 0.3 * (noise(c.Z / 0.7, c.Y, 3) - 0.5), 0.05, 0.95), halo=0.7)
        if low:
            q.fill((c.y > 2.75) & ~root, WYRM, 0.80 + c.lit, 0.2)
        return c

    def mask(c):
        q = c.q
        metal(IRON, 0.52)(c)
        if c.face == 'front':
            q.put((np.abs(c.x) < 0.5 + 0.12 * (c.y - 3)) & (c.y > 3.6) & (c.y < 5.2), '#040305')
            for x in (-1.6, -0.55, 0.55, 1.6):
                q.fill((np.abs(c.x - x) < 0.36) & (c.y > 5.9), THORN, 0.72 - 0.1 * (c.y - 6), 0.2)
            crack = np.abs(c.x - 0.9 + 0.35 * np.sin(c.y * 3.1)) < 0.16
            q.light(crack & (c.y < 1.9), EMBER, 0.55 + 0.3 * math.sin(TAU * c.t), halo=0.5)
        return c

    def skin(c):
        q = c.q
        q.fill(q.all, SCARLET, 0.40 + 0.10 * np.sin(c.z * 1.7) + c.lit, 0.35)
        q.a[c.y > 3.0 - 0.9 * np.abs(np.sin(c.z * 0.8))] = 0
        return c
    return {**BASE, 'scale': scale, 'thorn': shell(lambda c: [(None, THORN, -0.05 * c.y), (np.abs((c.y + 20) % 1.0 - 0.5) < 0.14, THORN, -0.12)], 0.50), 'mask': mask, 'eye': lamp(EMBER, 0.8), 'finger': metal(IRON, 0.56), 'skin': skin,
            'saddle': leather(INK, '#c8742a', 0.52), 'trim': metal(IRON, 0.60)}


# ───────────────────────────── Skrzydła pegaza ─────────────────────────────
DOWN = ramp('#7a86aa', '#a2aecc', '#c8d2e8', '#e6ecf8', '#fafcff', '#ffffff')
AZURE = ramp('#062a6a', '#0c56b8', '#1e8cf0', '#54bcff', '#a4e2ff', '#e6f9ff', '#ffffff')
WING_W, WING_H, WING_TOP, WING_CUTS = 27, 24, -14, (9, 18)


def pegasus():
    c = Ride('horse')
    top = c.part((0, 0, 0))
    # a small cloth of azure under a white saddle, a collar of gold across the breast
    c.box(top, (-5.75, 1.75, -5.5), (5.75, 3.25, 6.0), 'cloth')
    for q in (1, -1):
        me = c.part((q * 5.25, 2.0, 0.25), rot=(0, 0, -4 * q), own=True)
        c.box(me, (0, 0, -5.75), (q * 0.75, 9.5, 5.75), 'cloth')
        c.box(top, (q * 5.0, 4.0, -13.0), (q * 5.75, 6.5, -4.5), 'collar')
        c.box(top, (q * 5.0, 3.0, -5.5), (q * 6.25, 7.0, -4.25), 'gold')
        # where a wing grows: a boss with a stone
        c.box(top, (q * 5.0, 1.5, -10.0), (q * 7.0, 6.5, -5.0), 'gold')
        c.box(top, (q * 6.5, 2.5, -9.0), (q * 7.5, 5.5, -6.0), 'gem')
    c.shine(top, ('gem',))
    f = c.part((0, 6.0, -12.5), rot=(5, 0, 0), own=True)
    c.box(f, (-5.5, -1.5, -0.75), (5.5, 1.0, 0.25), 'collar')
    c.box(f, (-2.5, -2.5, -1.25), (2.5, 3.0, -0.25), 'gold')
    c.box(f, (-1.5, -1.5, -2.0), (1.5, 1.75, -1.0), 'gem')
    c.box(f, (-1.0, 3.0, -1.0), (1.0, 5.0, -0.25), 'gold')
    c.shine(f, ('gem',))
    saddle(c, high=False)
    return c


def pegasus_item(about):
    out = _clay['horse_pegasus'].item(**about)
    G = SEASON[0]
    w = G.Wing(WING_W, WING_H, WING_TOP, WING_CUTS, root=(6.4, 3.0, -7.5))
    w.layer('plume', 0.0, 1.0)
    w.layer('plume', 0.0, 1.0, 0.05, glow=True)
    w.on(0, -3.0, 0.0, G.box((-1.0, -1.5, -1.0), (7.0, 3.0, 2.0), 'arm'))
    w.on(6.0, -4.5, 0.0, G.box((-1.0, -1.25, -0.75), (6.0, 2.5, 1.5), 'arm2'), rot=(0, 0, -18))
    at = len(out['parts'])
    for p in w.parts():
        p['bone'] = 'root'
        if p.get('parent', -1) >= 0:
            p['parent'] += at
        out['parts'].append(p)
    for p in out['parts']:
        for b in p['boxes']:
            if b['tex'].startswith('plume') and p.get('glow') and not b['tex'].endswith('_g'):
                b['tex'] += '_g'
    out['wing'] = {'rest': 62, 'spread': 26, 'idle': 4, 'beat': 24, 'tempo': 0.8, 'lag': 0.6, 'curl': 1.0, 'lift': 0.9, 'shape': 1}
    return out


def paint_pegasus():
    def cloth(c):
        q = c.q
        where, u, y = place(c)
        q.fill(q.all, AZURE, 0.34 + c.lit * 1.1 + 0.06 * np.sin(u * 1.4), 0.35)
        if where == 'side':
            line = 11.4 - 0.9 * np.abs(((u + 40.2) / 2.3) % 1 - 0.5) * 2
            d = np.minimum(np.minimum(line - y, u + 5.4), 5.9 - u)
            q.relief((d < 0.75) & (d > -1), GOLD, 0.66, 0.2, line=0.45, drop=0.4)
            r, an = np.hypot(u - 0.2, y - 9.2), np.arctan2(y - 9.2, u - 0.2)
            hem(c, y, u, line)
            del r, an
        return c

    def gem(c):
        q = c.q
        r = np.maximum(np.abs(q.x / c.w - 0.5), np.abs(q.y / c.h - 0.5)) * 2
        q.light(q.all, AZURE, np.clip(np.where(r > 0.6, 0.55 + 0.3 * (0.5 - q.y / c.h) + 0.2 * (0.5 - q.x / c.w), 0.74) + 0.08 * math.sin(TAU * c.t), 0.05, 0.98), dither=0.2)
        return c

    def sheets(s, t):
        edges = [0, *WING_CUTS, WING_W]
        p = s.pic(WING_W, WING_H, seed=91)
        gold = {'lit': GOLD[3:], 't': t}
        o = -WING_TOP       # the wing's pivot in the picture is at (0, o)
        fw = lambda i, n: i / (n - 1)  # noqa: E731
        # primaries spread from the wrist, secondaries along the arm, two rows of short ones
        wrist, elbow = (12.0, o - 9.0), (6.0, o - 4.5)
        n = 9
        for i in range(n):
            f = fw(i, n)
            K.feather(p, (wrist[0] - 1 + 1.5 * (1 - f), wrist[1] + 2.4 * f), (26.6 - 9.5 * f ** 1.2, 1.4 + 20.5 * f ** 0.85), 3.0, DOWN, 0.10, 0.60, 0.90, 0.55, barbs=0.07, tipglow=0.25, phase=f, **gold)
        n = 8
        for i in range(n):
            f = fw(i, n)
            a = (elbow[0] + (wrist[0] - elbow[0]) * (1 - f) * 0.9 - 4.5 * f * 0.9, elbow[1] + (wrist[1] - elbow[1]) * (1 - f) + 4.0 * f)
            K.feather(p, a, (16.4 - 15.0 * f, 22.9 - 1.2 * f), 3.1, DOWN, 0.06, 0.58, 0.88, 0.55, barbs=0.07, tipglow=0.22, phase=f + 0.4, **gold)
        arm = K.spline([(0.5, o + 0.5), (3.2, o - 2.4), (6.0, o - 5.0), (9.4, o - 8.4), (12.8, o - 10.4), (16.6, o - 11.6)], n=10)
        for row, (long, wide, v) in enumerate(((7.4, 2.4, 0.66), (4.6, 1.9, 0.74))):
            n = 12
            for i in range(n):
                f = fw(i, n)
                x, y = arm[int((1 - f) * 0.94 * (len(arm) - 1))]
                an = math.radians(24 + 62 * f)
                K.feather(p, (x - 0.4, y + 0.6), (x + math.cos(an) * long * 0.9, y + math.sin(an) * long), wide, K.blend(DOWN, OCHRE, 0.10 + 0.10 * row), 0.05, v, v + 0.18, 0.5, shaft=GOLD[4], barbs=0.06)
        m = p.line(arm, 2.4, 1.0)
        p.relief(m, DOWN, 0.74, 0.8, amp=0.4, line=0.5, tex=(p.noise(0.8, 5) - 0.5) * 0.16, drop=0.5)
        for f in (0.12, 0.42, 0.70):
            x, y = arm[int(f * (len(arm) - 1))]
            p.relief(p.ell(x, y, 0.85), GOLD, 0.66, 0.5, line=0.55)
            p.light(p.ell(x, y, 0.42), AZURE, 0.66 + 0.2 * math.sin(TAU * (t + f)), halo=0.5)
        s.wing('plume', p, edges)
        down = K.plate(DOWN, 0.6, 0.62, 0.10, 7)
        s.box('arm', all=down)
        s.box('arm2', all=down)
    return {**BASE, 'cloth': cloth, 'collar': metal(GOLD, 0.50), 'gold': metal(GOLD, 0.60), 'gem': gem, '_sheets': sheets, 'saddle': leather(ramp('#8a7a6a', '#b4a694', '#d8ccba', '#f0e8da', '#fffaf0'), '#c89a3a', 0.62)}


# ───────────────────────────── Królewski czaprak: purple velvet, crowns in gold thread, tassels, a chain with a stone ─────────────────────────────
PURPLE = ramp('#12041e', '#260a3e', '#411464', '#61228e', '#8638b6', '#b265dc', '#e4b4ff')
ERMINE = ramp('#9a94a2', '#c4bfca', '#e4e0e8', '#f8f6fa', '#ffffff')
RUBY = ramp('#3a040a', '#7e0a16', '#c81c28', '#f64a48', '#ff9a86', '#ffe2d4')


def royal():
    c = Ride('horse')
    drapes(c, 'velvet', 15.0, 5.0, 0.75, front=False)
    top = c.part((0, 0, 0))
    # ermine round the saddle and over the croup
    c.box(top, (-6.25, 1.25, 5.75), (6.25, 3.75, 8.0), 'ermine')
    c.box(top, (-6.25, 1.25, -7.0), (6.25, 3.75, -5.0), 'ermine')
    c.box(top, (-2.5, 0.5, 8.0), (2.5, 2.0, 10.5), 'gold')
    c.box(top, (-1.5, -0.5, 8.5), (1.5, 1.0, 10.0), 'ruby')
    c.shine(top, ('ruby',))
    for q in (1, -1):
        me = c.part((q * 5.6, 3.0, 0), rot=(0, 0, -5 * q), own=True)
        c.box(me, (0, 0, 5.75), (q * 1.25, 4.0, 8.0), 'ermine')
        c.box(me, (0, 0, -7.0), (q * 1.25, 4.0, -5.0), 'ermine')
        for i, z in enumerate((-12.0, -8.4, -4.6, -0.8, 3.0, 6.8, 10.4)):
            t = c.part((q * 6.85, 14.6, z), 'dangle', -1, own=True, phase=round(i * 0.9 + (q > 0), 2), rate=0.6)
            c.box(t, (-0.5, -0.5, -0.5), (0.5, 0.5, 0.5), 'gold')
            c.box(t, (-0.75, 0.5, -0.75), (0.75, 3.25, 0.75), 'tassel')
        # the chain across the breast: plates of gold
        for k, (x, y, z) in enumerate(((5.6, 5.0, -12.2), (4.2, 6.4, -12.9), (2.4, 7.4, -13.1))):
            me = c.part((q * x, y, z), rot=(0, 0, -30 * q), own=True)
            c.box(me, (-1.0, -1.0, -0.5), (1.0, 1.0, 0.5), 'gold')
            c.box(me, (-0.5, -0.5, -0.75), (0.5, 0.5, 0.0), 'ruby' if k == 1 else 'gold')
    b = c.part((0, 8.0, -13.0), own=True)
    c.box(b, (-2.0, -1.5, -1.0), (2.0, 2.5, 0.25), 'gold')
    c.box(b, (-1.5, -2.5, -0.75), (1.5, 3.5, 0.0), 'gold')
    c.box(b, (-1.0, -0.75, -1.75), (1.0, 1.75, -0.75), 'ruby')
    c.shine(b, ('ruby',))
    t = c.part((0, 11.25, -13.25), 'dangle', -1, own=True, phase=2.0, rate=0.5)
    c.box(t, (-0.75, 0, -0.5), (0.75, 1.0, 0.5), 'gold')
    c.box(t, (-1.0, 1.0, -0.75), (1.0, 4.5, 0.75), 'tassel')
    saddle(c)
    return c


def paint_royal():
    def crown(q, x, y, cx, cy, s):
        x, y = (x - cx) / s, (y - cy) / s
        m = (np.abs(x) < 1) & (y > 0.35) & (y < 0.8)
        up = np.abs(((x + 1) * 1.5) % 1 - 0.5) * 2
        m |= (np.abs(x) < 1) & (y <= 0.35) & (y > -0.75 + 1.05 * up)
        for k in (-0.67, 0, 0.67):
            m |= np.hypot(x - k, y + 0.85) < 0.19
        q.relief(m, GOLD, 0.66, 0.25, amp=0.5, line=0.5, drop=0.5)
        q.light((np.abs(y - 0.58) < 0.12) & (np.abs(np.abs(x) - 0.45) < 0.12) | (np.abs(y - 0.58) < 0.14) & (np.abs(x) < 0.14), RUBY, 0.7)

    def velvet(c):
        q = c.q
        where, u, y = place(c)
        fold = 0.08 * np.sin(u * 1.1 + 0.5 * np.sin(u * 0.5)) * (np.clip((y - 4) / 7, 0, 1) if where != 'top' else 0)
        nap = (noise(u / 0.5, y / 0.5, 7) - 0.5) * 0.10
        q.fill(q.all, PURPLE, 0.48 + c.lit * 1.1 + fold + nap, 0.4)
        # a lattice of gold thread with a dot in each field
        a, b = ((u + y) / 4.6 + 50) % 1, ((u - y) / 4.6 + 50) % 1
        thread = (np.abs(a - 0.5) < 0.030) | (np.abs(b - 0.5) < 0.030)
        q._over(thread, GOLD[4], 0.55)
        q.relief(np.hypot(np.abs(a - 0.5), np.abs(b - 0.5)) < 0.085, GOLD, 0.74, 0.2, line=0.4, drop=0.4)
        if where == 'side':
            line = np.where(True, 14.6, 0)
            for cx in (-9.2, 8.6):
                d = np.hypot((u - cx) / 3.3, (y - 9.0) / 3.5)
                q.fill(d < 1, PURPLE, 0.30 + fold, 0.3)
                q.relief((d < 1) & (d > 0.86), GOLD, 0.64, 0.2, line=0.45, drop=0.4)
                crown(q, u, y, cx, 9.1, 2.1)
        else:
            line = np.full_like(y, 14.6) if where != 'top' else np.full_like(y, 99.0)
        d = line - y
        q.relief((d < 1.7) & (d > 1.0), GOLD, 0.66, 0.2, line=0.45, drop=0.4)
        q.fill(d <= 1.0, GOLD, 0.54 + 0.22 * np.sin(u * 11), 0.3)       # the fringe
        hem(c, y, u, line)
        return c

    def ermine(c):
        q = c.q
        q.fill(q.all, ERMINE, 0.62 + c.lit * 1.1 + c.strands(1.6, 0.6) * 0.12, 0.35)
        u, w = B.over(c)
        a, b = ((u / 2.0 + 0.5 * (np.floor(w / 1.9 + 50) % 2)) % 1 - 0.5) * 2.0, ((w / 1.9 + 50) % 1 - 0.5) * 1.9
        q._over((np.abs(a) < 0.24 * (0.7 + b)) & (np.abs(b) < 0.62), np.array([22, 16, 26.0]), 0.9)
        return c

    def tassel(c):
        c.q.fill(c.q.all, GOLD, 0.54 + c.lit + 0.18 * np.sin((c.x + c.z) * 9) - 0.03 * c.y, 0.3)
        return c

    def gem(c):
        q = c.q
        r = np.maximum(np.abs(q.x / c.w - 0.5), np.abs(q.y / c.h - 0.5)) * 2
        q.light(q.all, RUBY, np.clip(np.where(r > 0.6, 0.50 + 0.35 * (0.5 - q.y / c.h) + 0.2 * (0.5 - q.x / c.w), 0.66), 0.05, 0.98), dither=0.2)
        return c
    return {**BASE, 'velvet': velvet, 'ermine': ermine, 'gold': metal(GOLD, 0.60), 'ruby': gem, 'tassel': tassel, 'saddle': leather(PURPLE, '#ffd973', 0.36, quilt=True)}


# ───────────────────────────── Neonowy rumak ─────────────────────────────
CYAN = ramp('#04425e', '#0880a8', '#12c4ec', '#66ecff', '#c8fbff', '#ffffff')
MAGENTA = ramp('#560848', '#a00f8a', '#ee22c6', '#ff74e2', '#ffc8f4', '#ffffff')


def neon():
    c = Ride('horse')
    top = c.part((0, 0, 0))
    # shells of black glass over shoulders and croup, cut at angles
    c.box(top, (-5.75, 1.25, -12.75), (5.75, 3.5, -5.0), 'glass')
    c.box(top, (-4.0, 0.5, -11.5), (4.0, 1.75, -5.5), 'glass')
    c.box(top, (-5.75, 1.25, 5.75), (5.75, 3.5, 11.0), 'glass')
    c.box(top, (-4.0, 0.5, 6.25), (4.0, 1.75, 11.75), 'glass')
    for q in (1, -1):
        c.box(top, (q * 5.25, 2.0, -12.5), (q * 6.75, 9.5, -5.0), 'glass')
        c.box(top, (q * 5.25, 5.0, -10.5), (q * 7.25, 12.0, -5.5), 'glass')
        c.box(top, (q * 5.25, 2.0, 5.0), (q * 6.75, 9.0, 11.0), 'glass')
        c.box(top, (q * 5.25, 4.0, 4.5), (q * 7.25, 12.5, 9.0), 'glass')
        c.box(top, (q * 5.0, 9.5, -5.5), (q * 6.0, 12.5, 5.0), 'glass')
        # rails of light along the flanks
        c.box(top, (q * 5.75, 10.5, -5.75), (q * 6.5, 11.25, 4.75), 'cyan')
        # hoverpads: discs that shine downwards
        for z in (-8.0, 7.0):
            me = c.part((q * 6.6, 13.0, z), own=True)
            c.box(me, (-1.5, -0.75, -2.5), (1.5, 0.5, 2.5), 'glass')
            c.box(me, (-2.0, -0.5, -2.0), (2.0, 0.25, 2.0), 'glass')
            c.box(me, (-1.25, 0.25, -1.75), (1.25, 0.75, 1.75), 'magenta')
            c.shine(me, ('magenta',))
            r = c.part((q * 6.6, 15.5, z), 'glow', -1, own=True, glow=True, phase=0.6 if z < 0 else 2.4)
            c.parts[r]['boxes'] = [{'origin': [-3.0, 0, -3.0], 'size': [6, 0, 6], 'tex': 'ring', 'inflate': 0.0, 'mirror': False, '_bake': False}]
        # fins that sweep back from the croup
        for i, (x, y, deg, ln) in enumerate(((3.0, 1.5, 30, 11.0), (5.5, 4.0, 14, 9.0))):
            me = c.part((q * x, y, 8.5), rot=(deg, 8 * q, -14 * q), own=True)
            c.box(me, (-0.5, -1.0, 0), (0.5, 1.5, ln * 0.55), 'glass')
            c.box(me, (-0.5, -0.5, ln * 0.5), (0.5, 1.0, ln), 'glass')
            c.box(me, (-0.25, -1.25, 0.5), (0.25, -0.75, ln - 0.5), 'cyan' if i else 'magenta')
            c.shine(me, ('cyan', 'magenta'))
    c.shine(top, ('cyan',))
    f = c.part((0, 5.0, -12.75), rot=(7, 0, 0), own=True)
    c.box(f, (-5.5, 0, -1.0), (5.5, 7.5, 0.5), 'glass')
    c.box(f, (-3.5, 1.0, -2.0), (3.5, 6.0, -0.5), 'glass')
    c.box(f, (-1.75, 1.75, -2.5), (1.75, 5.25, -1.5), 'core')
    c.shine(f, ('core',))
    saddle(c, high=False)
    return c


def paint_neon():
    def glass(c):
        q = c.q
        q.fill(q.all, B.LACQUER, 0.42 + c.lit * 1.3 + np.where(((q.x + q.y * 0.5) % 3.1) < 0.5, 0.10, 0), 0.3)
        q.fill(q.edge_all(), B.LACQUER, 0.80 + c.lit, 0.2)
        if c.w >= 3 and c.h >= 3 and c.face != 'bottom':
            # one tube round each pane, cut at two corners, light runs in it
            i = 0.75
            d = np.minimum(np.minimum(q.x, c.w - q.x), np.minimum(q.y, c.h - q.y))
            corner = np.minimum(q.x + q.y, (c.w - q.x) + (c.h - q.y))
            tube = (np.abs(d - i) < 0.16) & (corner > 2.4) | (np.abs(corner - 2.4) < 0.2) & (d > i)
            an = np.arctan2(q.y - c.h / 2, q.x - c.w / 2) / TAU
            mat = CYAN if (int(abs(c.Z.mean()) + abs(c.Y.mean())) % 2 == 0) else MAGENTA
            run = np.clip(1 - np.abs(((an - c.t) % 1) - 0.5) * 4, 0, 1)
            q._over(q.grow(tube, 1) & ~tube, B.LACQUER[0], 0.8)
            q.light(tube, mat, 0.42 + 0.55 * run, halo=0.6)
        return c

    def core(c):
        q = c.q
        if c.face == 'front':
            r = np.hypot(c.x, c.y - 3.5)
            an = np.arctan2(c.y - 3.5, c.x) / TAU
            q.fill(q.all, B.LACQUER, 0.3, 0.2)
            q.light((r < 1.6) & (r > 1.05) & (np.abs((an * 8) % 1 - 0.5) < 0.36), MAGENTA, 0.36 + 0.6 * np.clip(np.cos(TAU * (np.floor(an * 8) / 8 - c.t)), 0, 1))
            q.light(r < 0.8, CYAN, 0.98 - r * 0.4 + 0.05 * math.sin(TAU * c.t), halo=0.7)
        else:
            q.fill(q.all, B.LACQUER, 0.4 + c.lit, 0.2)
        return c

    def sheets(s, t):
        p = s.pic(6, 6)
        r = np.hypot(p.x - 3, p.y - 3)
        al = np.clip(1 - np.abs(r - 2.2 - 0.3 * math.sin(TAU * t)) / 0.7, 0, 1)
        p.light(al > 0.05, MAGENTA, np.clip(0.4 + al * 0.5, 0, 0.98), alpha=al * 0.85)
        s.box('ring', top=p, bottom=p)
    return {**BASE, 'glass': glass, 'cyan': lamp(CYAN, 0.72, way=lambda c: c.Z / 12), 'magenta': lamp(MAGENTA, 0.72, way=lambda c: c.z / 12), 'core': core, '_sheets': sheets, 'saddle': leather(CARBON, '#12c4ec', 0.48), 'trim': metal(CARBON, 0.62)}


# ───────────────────────────── Sakwy podróżnika ─────────────────────────────
CANVAS = ramp('#2a2416', '#4a4028', '#70623e', '#988658', '#bea97a', '#dec9a0', '#f6e8c8')
MOSS = ramp('#0e1a0c', '#1c3018', '#304c28', '#4a6e3c', '#6c9456', '#9cbe80')
BLANKET = ramp('#1c2a34', '#2c4454', '#446478', '#6488a0', '#92b2c6', '#c8dce8')


def travel():
    c = Ride('horse')
    top = c.part((0, 0, 0))
    c.box(top, (-5.75, 1.75, -6.0), (5.75, 3.25, 11.0), 'rug')
    for q in (1, -1):
        c.box(top, (q * 5.0, 2.0, -6.0), (q * 5.75, 9.0, 11.0), 'rug')
        # a bag on each side behind the leg: a body, a lid, two buckles, a pocket
        bag = c.part((q * 5.75, 4.0, 7.5), rot=(0, 0, -5 * q), own=True)
        c.box(bag, (0, 0.5, -3.5), (q * 4.0, 9.0, 3.5), 'leather')
        c.box(bag, (0, 0.0, -4.0), (q * 4.5, 3.5, 4.0), 'lid')
        c.box(bag, (q * 3.5, 4.5, -2.5), (q * 5.0, 8.5, 2.5), 'leather')
        c.box(bag, (q * 3.5, 4.0, -2.75), (q * 5.25, 5.5, 2.75), 'lid')
        for z in (-2.25, 1.5):
            c.box(bag, (q * 4.25, 1.5, z), (q * 5.0, 4.25, z + 0.75), 'strap')
            c.box(bag, (q * 4.75, 3.0, z - 0.25), (q * 5.25, 4.0, z + 1.0), 'brass')
        # saddle roll in front of the knee
        roll = c.part((q * 5.75, 5.5, -8.0), rot=(0, 0, 0), own=True)
        c.box(roll, (0, -1.5, -3.0), (q * 3.0, 1.5, 3.0), 'moss')
        c.box(roll, (q * 0.5, -2.0, -3.0), (q * 2.5, 2.0, 3.0), 'moss')
        for z in (-2.0, 1.25):
            c.box(roll, (-q * 0.25, -2.25, z), (q * 3.25, 2.25, z + 0.75), 'strap')
    # the bedroll across the croup, a rolled map on it, a pan
    c.soft(top, (-7.5, -2.5, 6.5), (7.5, 2.0, 11.0), 'bed', 0.75, ways='yz')
    c.both(top, (3.5, -2.75, 6.25), (4.5, 2.25, 11.25), 'strap')
    m = c.part((-1.0, -3.4, 8.2), rot=(0, 14, 0), own=True)
    c.box(m, (-5.0, -0.75, -0.75), (5.0, 0.75, 0.75), 'map')
    c.box(m, (-5.5, -1.0, -1.0), (-4.5, 1.0, 1.0), 'brass')
    c.box(m, (4.5, -1.0, -1.0), (5.5, 1.0, 1.0), 'brass')
    pan = c.part((-9.6, 7.5, 12.4), 'dangle', -1, own=True, phase=1.0, rate=0.6)
    c.box(pan, (-0.25, 0, -0.5), (0.25, 3.0, 0.5), 'iron')
    c.box(pan, (-0.75, 3.0, -2.0), (0.5, 7.0, 2.0), 'iron')
    c.box(pan, (-0.75, 3.5, -2.5), (0.5, 6.5, 2.5), 'iron')
    # a lantern swings on the left, a coil of rope on the right
    c.beam(0, (7.5, 1.0, 11.0), (9.5, -1.5, 13.0), 0.75, 'iron')
    lan = c.part((9.5, -1.5, 13.0), 'dangle', -1, own=True, phase=0.0, rate=1.0)
    c.box(lan, (-0.25, 0, -0.25), (0.25, 1.5, 0.25), 'iron')
    c.box(lan, (-1.5, 1.5, -1.5), (1.5, 2.25, 1.5), 'brass')
    c.box(lan, (-1.0, 2.25, -1.0), (1.0, 5.0, 1.0), 'candle')
    c.box(lan, (-1.5, 5.0, -1.5), (1.5, 5.75, 1.5), 'brass')
    c.shine(lan, ('candle',))
    rope = c.part((-6.6, 3.5, -4.6), own=True)
    for a, b in (((-1.0, 0, -2.0), (0, 1.0, 2.0)), ((-1.0, 4.5, -2.0), (0, 5.5, 2.0)), ((-1.0, 0.75, -2.75), (0, 4.75, -1.75)), ((-1.0, 0.75, 1.75), (0, 4.75, 2.75))):
        c.box(rope, a, b, 'rope')
    # a shovel under the right bag strap, a horseshoe on the breast collar
    f = c.part((0, 7.0, -12.5), rot=(5, 0, 0), own=True)
    c.box(f, (-5.5, -1.0, -0.75), (5.5, 1.0, 0.25), 'strap')
    c.box(f, (-1.5, -1.5, -1.25), (1.5, 1.75, -0.5), 'brass')
    c.both(top, (5.0, 6.0, -13.0), (5.75, 8.0, -6.0), 'strap')
    saddle(c, high=False)
    return c


def paint_travel():
    def rug(c):
        q = c.q
        where, u, y = place(c)
        z = u if where == 'side' else c.Z
        q.fill(q.all, BLANKET, 0.40 + c.lit * 1.1 + 0.05 * np.where((np.floor(q.x * 4) + np.floor(q.y * 4)) % 2 == 0, 1, -1), 0.35)
        i = (z + 40) % 4.25
        q.fill(i < 0.8, SCARLET, 0.52 + c.lit, 0.35)
        q.fill((i > 1.2) & (i < 1.6), CANVAS, 0.74 + c.lit, 0.35)
        saw = np.abs(((y if where == 'side' else c.X) / 1.4 + 40) % 1 - 0.5) * 1.4
        q.fill((i > 2.3 + saw * 0.8) & (i < 2.9 + saw * 0.8), OCHRE, 0.60 + c.lit, 0.3)
        if where == 'side':
            fr = y > 8.2
            q.fill(fr, CANVAS, 0.60 + 0.2 * np.sin(u * 10), 0.3)
            q.a[fr & (np.abs((u * 1.6) % 1 - 0.5) < 0.22)] = 0
        return c

    def lid_(c):
        leather(LEATHER, '#e0b884', 0.60)(c)
        return c

    def roll(mat, v=0.5):
        def fn(c):
            q = c.q
            if c.face in ('front', 'back', 'left', 'right') and c.w < 5.5 and c.h < 5.5 and (c.face in ('left', 'right')) == (abs(c.X.mean()) > 6.5):
                r = np.hypot(q.x - c.w / 2, q.y - c.h / 2)
                q.fill(q.all, mat, v + 0.20 * np.sin(r * 7) + c.lit, 0.3)
            else:
                u, w = B.over(c)
                q.fill(q.all, mat, v + c.lit * 1.2 + (noise(u / 2, w / 0.5, 6) - 0.5) * 0.16, 0.35)
            return c
        return fn

    def rope(c):
        c.q.fill(c.q.all, CANVAS, 0.56 + c.lit + 0.18 * np.sin((c.Y + c.Z) * 6), 0.3)
        return c

    def paper(c):
        c.q.fill(c.q.all, CANVAS, 0.80 + c.lit * 0.8 - 0.1 * (np.abs(c.x) > 3.6), 0.3)
        c.q.fill(np.abs(c.x) < 0.5, SCARLET, 0.6 + c.lit, 0.2)
        return c
    return {**BASE, 'rug': rug, 'leather': leather(v=0.48), 'lid': lid_, 'moss': roll(MOSS), 'bed': roll(CANVAS, 0.54), 'map': paper, 'brass': metal(BRASS, 0.60), 'candle': lamp(CANDLE, 0.74), 'rope': rope, 'iron': metal(IRON, 0.62)}


# ───────────────────────────── Zimowy kulig: a red plaid under fur, garlands of fir, golden bells, snow on the croup ─────────────────────────────
FIR = ramp('#04140c', '#0a2818', '#134426', '#1f6638', '#38904e', '#6cbc74', '#b0e4a8')
FUR = ramp('#8e8478', '#b6ada0', '#d8d0c4', '#f0eae0', '#fffcf6')


def winter():
    c = Ride('horse')
    drapes(c, 'plaid', 14.0, 4.0, 0.75, front=False)
    top = c.part((0, 0, 0))
    # fur at the hem and round the saddle
    for q in (1, -1):
        me = c.part((q * 5.25, 2.0, 0), rot=(0, 0, -4 * q), own=True)
        c.box(me, (-q * 0.25, 10.5, -13.5), (q * 1.75, 13.0, -2.0), 'fur')
        c.box(me, (-q * 0.25, 10.5, -2.0), (q * 1.75, 13.0, 11.75), 'fur')
        c.box(me, (q * 0.25, 0.5, -13.5), (q * 1.5, 11.0, -12.0), 'fur')
        # a garland from the withers to the croup in two bows, berries and ribbons in it
        for i, (z0, z1) in enumerate(((-12.5, -4.5), (5.5, 11.0))):
            n = 5 if i == 0 else 4
            for k in range(n):
                t0 = k / (n - 1)
                z, y = z0 + (z1 - z0) * t0, 3.4 + 3.4 * math.sin(math.pi * t0)
                g = c.part((q * 6.5, y, z), rot=(14 * (k % 3 - 1), 0, (18 if k % 2 else -14) * q), own=True)
                c.box(g, (-1.0, -1.25, -1.5), (1.0, 1.25, 1.5), 'fir')
                c.box(g, (-1.25, -0.75, -1.0), (1.25, 0.75, 1.0), 'fir')
                if k % 2 == 1:
                    c.box(g, (q * 0.75, -0.5, -0.5), (q * 1.75, 0.5, 0.5), 'berry')
            b = c.part((q * 7.2, 7.6, (z0 + z1) / 2), 'dangle', -1, own=True, phase=i * 1.4 + (q > 0), rate=1.1)
            c.box(b, (-0.25, 0, -0.25), (0.25, 1.0, 0.25), 'ribbon')
            c.box(b, (-1.0, 1.0, -1.0), (1.0, 3.0, 1.0), 'bell')
            c.box(b, (-1.25, 2.25, -1.25), (1.25, 3.25, 1.25), 'bell')
            c.box(b, (-0.5, 0.5, -0.5), (0.5, 1.25, 0.5), 'bell')
            c.box(b, (-0.25, 3.0, -0.25), (0.25, 3.75, 0.25), 'clapper')
    # the collar with bells
    f = c.part((0, 6.0, -12.5), rot=(5, 0, 0), own=True)
    c.box(f, (-5.75, -1.25, -1.0), (5.75, 1.0, 0.25), 'red')
    c.both(top, (5.0, 4.75, -13.25), (6.0, 7.0, -12.0), 'red')
    for i, x in enumerate((-4.4, -2.2, 0.0, 2.2, 4.4)):
        s = 1.25 if x == 0 else 1.0
        b = c.part((x, 7.0, -13.4), 'dangle', -1, own=True, phase=round(i * 0.8, 2), rate=1.0)
        c.box(b, (-s * 0.75, 0, -s * 0.75), (s * 0.75, 1.5 * s, s * 0.75), 'bell')
        c.box(b, (-s, 1.0 * s, -s), (s, 2.0 * s, s), 'bell')
        c.box(b, (-0.25, 1.75 * s, -0.25), (0.25, 2.5 * s, 0.25), 'clapper')
    # snow that stayed on the croup, a bow with long ends, a sprig of holly
    c.box(top, (-5.0, 0.75, 7.0), (5.0, 2.0, 11.25), 'snow')
    c.box(top, (-3.5, 0.0, 7.75), (3.0, 1.25, 10.75), 'snow')
    c.both(top, (0.75, -1.75, 8.0), (4.0, 0.75, 9.5), 'red')
    c.box(top, (-1.0, -1.5, 7.75), (1.0, 0.75, 9.75), 'red')
    c.box(top, (-6.0, 1.25, -13.0), (6.0, 3.0, -11.0), 'fur')
    # a small lantern on a pole at the croup
    c.beam(0, (4.8, 2.0, 10.6), (6.6, -4.5, 12.2), 0.75, 'pole')
    lan = c.part((6.6, -4.5, 12.6), 'dangle', -1, own=True, phase=0.6, rate=0.9)
    c.box(lan, (-1.25, 0.75, -1.25), (1.25, 1.5, 1.25), 'iron')
    c.box(lan, (-1.0, 1.5, -1.0), (1.0, 4.0, 1.0), 'candle')
    c.box(lan, (-1.25, 4.0, -1.25), (1.25, 4.75, 1.25), 'iron')
    c.box(lan, (-0.25, 0, -0.25), (0.25, 1.0, 0.25), 'iron')
    c.shine(lan, ('candle',))
    saddle(c, high=False)
    return c


def paint_winter():
    def plaid(c):
        q = c.q
        where, u, y = place(c)
        w = y if where != 'top' else c.Z
        tw = np.where((np.floor(q.x * 4) + np.floor(q.y * 4)) % 4 < 2, 0.05, -0.05)
        q.fill(q.all, SCARLET, 0.52 + c.lit * 1.1 + tw, 0.35)
        a, b = (u + 40) % 5.0, (w + 40.8) % 5.0
        dark = ((a < 1.6).astype(int) + (b < 1.6).astype(int))
        q.fill(dark == 1, SCARLET, 0.30 + c.lit * 1.1 + tw, 0.35)
        q.fill(dark == 2, FIR, 0.36 + c.lit * 1.1 + tw, 0.35)
        q._over((np.abs(a - 3.2) < 0.16) | (np.abs(b - 3.2) < 0.16), OCHRE[5], 0.7)
        q._over((np.abs(a - 0.8) < 0.13) | (np.abs(b - 0.8) < 0.13), WHITE[3], 0.6)
        if c.face == 'bottom':
            q.a[:] = 0
        return c

    def fur(c):
        c.q.fill(c.q.all, FUR, 0.60 + c.lit * 1.1 + c.strands(1.5, 0.55) * 0.16, 0.35)
        return c

    def fir(c):
        q = c.q
        u, w = B.over(c)
        n = np.sin((u * 1.5 + w) * 6.5) * 0.5 + np.sin((u - w * 1.6) * 7.7) * 0.5
        q.fill(q.all, FIR, 0.44 + c.lit * 1.2 + 0.22 * n, 0.3)
        cap = (c.face == 'top') & (noise(u / 0.7, w / 0.7, 4) > 0.52)
        q.fill(np.broadcast_to(cap, q.a.shape), SNOW, 0.76, 0.3)
        return c

    def bell(c):
        q = c.q
        metal(GOLD, 0.62)(c)
        if c.h > 1.2 and c.face in ('left', 'right', 'front', 'back'):
            q.put((np.abs(q.x - c.w / 2) < 0.16) & (q.y > c.h * 0.55), GOLD[0], 0.9)
        return c

    def snow(c):
        c.q.fill(c.q.all, SNOW, 0.70 + c.lit * 1.0 + (noise((c.X + c.Z) / 0.8, (c.Y + c.Z) / 0.8, 3) - 0.5) * 0.16, 0.3)
        return c
    red = leather(SCARLET, '#ffe08a', 0.52)
    return {**BASE, 'plaid': plaid, 'fur': fur, 'fir': fir, 'berry': gloss(RUBY, 0.55, spot=0.8), 'ribbon': stuff(SCARLET, 0.5), 'bell': bell, 'clapper': metal(IRON, 0.5), 'red': red, 'snow': snow, 'candle': lamp(CANDLE, 0.74), 'pole': timber(B.WOOD, 0.5, 9, 'y')}


# ───────────────────────────── Kwitnąca wiśnia: silk, boughs in bloom from the withers to the croup, a paper lantern ─────────────────────────────
SILK = ramp('#5a1c40', '#8e3a66', '#c0668e', '#e494b2', '#f8c2d4', '#ffe4ec', '#fffafc')
PETAL = ramp('#7c1c4a', '#b83c74', '#ea6c9e', '#ff9ec2', '#ffc8dc', '#ffe8f0', '#ffffff')
BARK = ramp('#160b0d', '#2a1719', '#432728', '#613d39', '#83584e', '#ac8272')
ROSEGOLD = ramp('#4a1a18', '#803a2a', '#ba6c42', '#e4a066', '#f8d09a', '#ffeed0', '#ffffff')
STAMEN = ramp('#c8681c', '#ffb43c', '#ffe48a', '#fffbe0')


def sakura():
    c = Ride('horse')
    drapes(c, 'silk', 15.5, 5.0, 0.75, front=False)
    top = c.part((0, 0, 0))

    def bough(a, b, w):
        return c.beam(0, a, b, w, 'bark', over=0.25)

    def flower(at, rot, r, k=0):
        me = c.part(at, rot=rot, own=True)
        c.box(me, (-r, -r, -0.25), (r, r, 0.25), 'bloom' if r > 1.6 else 'bloomlet')
        c.box(me, (-0.5, -0.5, -0.75), (0.5, 0.5, 0.0), 'heart')
        return me
    # boughs along both flanks, from the breast over the shoulder and from the saddle over the croup
    for q in (1, -1):
        for a, b, w in (((q * 5.6, 9.5, -13.2), (q * 6.8, 5.0, -9.0), 1.25), ((q * 6.8, 5.0, -9.0), (q * 5.0, 1.2, -5.8), 1.0), ((q * 6.8, 5.0, -9.0), (q * 7.4, 8.0, -5.4), 0.75), ((q * 6.4, 3.0, 4.6), (q * 6.6, 4.4, 9.0), 1.0),
                        ((q * 6.6, 4.4, 9.0), (q * 5.6, 0.6, 12.6), 0.75), ((q * 6.6, 4.4, 9.0), (q * 7.4, 8.6, 11.6), 0.75)):
            bough(a, b, w)
        side_ = -90 * q
        for (x, y, z), r, tilt in (((7.4, 5.0, -9.4), 2.5, 10), ((7.0, 8.6, -12.2), 2.0, -14), ((6.4, 2.0, -6.6), 1.75, 24), ((7.9, 8.0, -5.6), 1.5, 40), ((7.3, 3.8, 6.2), 2.0, -8), ((7.4, 4.6, 9.6), 2.5, 22), ((7.9, 8.6, 11.4), 1.75, 50), ((6.4, 0.8, 12.0), 1.5, 0)):
            flower((q * x, y, z), (0, side_ + tilt * 0.35, tilt), r)
        t = c.part((q * 6.9, 14.6, 2.0), 'dangle', -1, own=True, phase=0.5 + (q > 0), rate=0.5)
        c.box(t, (-0.5, 0, -0.5), (0.5, 1.0, 0.5), 'gold')
        c.box(t, (-0.75, 1.0, -0.75), (0.75, 4.0, 0.75), 'tassel')
    # a crown of flowers on the croup, a knot of silk
    for x, z, r, a in ((-3.0, 7.6, 1.75, 10), (0.4, 9.2, 2.5, 33), (3.4, 7.4, 2.0, 60), (-3.4, 10.6, 1.5, 24), (3.8, 10.8, 1.5, 5)):
        flower((x, 1.1, z), (90, 0, a), r)
    # the breast: a bow of silk with a big blossom
    f = c.part((0, 7.0, -12.75), rot=(6, 0, 0), own=True)
    c.box(f, (-5.75, -1.0, -0.75), (5.75, 1.0, 0.25), 'sash')
    c.both(f, (0.5, -1.75, -1.25), (4.0, 1.75, -0.25), 'sash')
    c.both(f, (0.5, 1.0, -1.0), (2.25, 6.5, -0.5), 'sash')
    flower((0, 6.6, -14.4), (6, 0, 12), 2.25)
    # the lantern
    c.beam(0, (-4.0, 1.5, 10.6), (-5.4, -5.5, 12.6), 0.75, 'bark')
    lan = c.part((-5.4, -5.5, 13.2), 'dangle', -1, own=True, phase=1.6, rate=0.9)
    c.box(lan, (-0.25, 0, -0.25), (0.25, 1.0, 0.25), 'gold')
    c.box(lan, (-1.0, 0.75, -1.0), (1.0, 1.25, 1.0), 'gold')
    c.box(lan, (-1.75, 1.25, -1.75), (1.75, 5.0, 1.75), 'paper')
    c.box(lan, (-1.0, 5.0, -1.0), (1.0, 5.5, 1.0), 'gold')
    c.box(lan, (-0.5, 5.5, -0.5), (0.5, 8.0, 0.5), 'tassel')
    c.shine(lan, ('paper',))
    # petals in the air behind it
    for i, (x, y, z) in enumerate(((7.0, 1.0, 15.0), (-6.5, 4.0, 17.0), (3.0, -2.5, 17.5), (-1.5, 6.5, 19.5), (9.0, 7.0, 18.0))):
        me = c.part((x, y, z), 'float', -1, (20 * i, 35 * i, 50 * i), own=True, phase=round(1.3 * i, 2), rate=1.6)
        c.box(me, (-0.75, -0.75, 0), (0.75, 0.75, 0), 'petal', bake=False)
    saddle(c, high=False)
    del top
    return c


def paint_sakura():
    from gen_elytra import petal as leaf

    def silk(c):
        q = c.q
        where, u, y = place(c)
        fold = 0.09 * np.sin(u * 1.0 + 0.5 * np.sin(u * 0.45)) * (np.clip((y - 4) / 7, 0, 1) if where != 'top' else 0)
        q.fill(q.all, SILK, 0.56 + c.lit * 1.1 + fold - (0.022 * (y - 8) if where != 'top' else 0), 0.4)
        # waves of a pattern in the weave, petals strewn over it
        d = np.minimum.reduce([np.hypot(((u + 40 + 1.6 * k) % 3.2) - 1.6, ((y + 40.0 + 0.8 * k) % 1.6) - 1.6 + 0.0) for k in (0, 1)])
        q._over(np.abs(d % 0.55 - 0.28) < 0.055, SILK[5], 0.30)
        r = np.random.RandomState(int(abs(c.Z.mean()) * 7 + abs(c.X.mean())))
        for _ in range(int(c.w * c.h / 9)):
            m = q.poly(leaf(r.uniform(0, c.w), r.uniform(0, c.h), 0.9, r.uniform(0, 360), 0.8))
            q.fill(m, PETAL, 0.86, 0.2)
            q._over(q.edge(m), PETAL[2], 0.5)
        if where != 'top':
            line = 15.2 - 0.9 * np.abs(((u + 40.5) / 3.6) % 1 - 0.5) * 2
            d = line - y
            q.fill(d < 1.2, PETAL, 0.40 + fold, 0.3)
            q.relief((d < 1.5) & (d > 1.05), ROSEGOLD, 0.66, 0.15, line=0.4, drop=0.4)
            hem(c, y, u, line)
        elif c.face == 'bottom':
            q.a[:] = 0
        return c

    def bloom(c):
        q = c.q
        if c.face not in ('front', 'back'):
            q.a[:] = 0
            return c
        x, y, r0 = q.x - c.w / 2, q.y - c.h / 2, min(c.w, c.h) / 2
        d = np.hypot(x, y)
        q.a[:] = 0
        for i in range(5):
            a = -90 + i * 72
            m = q.poly(leaf(c.w / 2, c.h / 2, r0 * 1.03, a, 0.80))
            side_ = -x * math.sin(math.radians(a)) + y * math.cos(math.radians(a))
            q.fill(m, PETAL, np.clip(0.30 + 0.58 * d / r0 + np.where(side_ > 0, -0.05, 0.05) - 0.08 * math.sin(math.radians(a)), 0.1, 0.98), 0.3)
            q._over(q.edge(m), PETAL[1], 0.6)
        for i in range(5):
            a = math.radians(-54 + i * 72)
            q.put(q.line([(c.w / 2, c.h / 2), (c.w / 2 + math.cos(a) * r0 * 0.40, c.h / 2 + math.sin(a) * r0 * 0.40)], 0.18), PETAL[1], 0.8)
            q.light(q.ell(c.w / 2 + math.cos(a) * r0 * 0.42, c.h / 2 + math.sin(a) * r0 * 0.42, 0.18), STAMEN, 0.75)
        return c

    def paper(c):
        q = c.q
        d = np.abs(q.x / c.w - 0.5)
        q.light(q.all, PETAL, np.clip(0.96 - 0.5 * d - 0.16 * (np.abs((c.y * 1.3) % 1 - 0.5) < 0.16) + 0.03 * math.sin(TAU * c.t), 0.1, 0.98), dither=0.3)
        return c

    def petal_(c):
        q = c.q
        if c.face in ('front', 'back'):
            m = q.poly(leaf(0.05, c.h / 2, c.w * 0.95, 0, 0.8))
            q.fill(m, PETAL, 0.55 + 0.35 * q.x / c.w, 0.2)
        return c

    def tassel(c):
        c.q.fill(c.q.all, PETAL, 0.56 + c.lit + 0.18 * np.sin((c.x + c.z) * 9), 0.3)
        return c
    return {**BASE, 'silk': silk, 'bark': stuff(BARK, 0.54, grain=0.4, cell=0.5, sy=2.0), 'bloom': bloom, 'bloomlet': bloom, 'heart': lamp(STAMEN, 0.55), 'gold': metal(ROSEGOLD, 0.58), 'tassel': tassel, 'sash': stuff(PETAL, 0.44, lambda c: 0.08 * np.sin(c.X * 2 + c.Y)), 'paper': paper, 'petal': petal_,
            'saddle': leather(ramp('#1c0a14', '#3a1428', '#5e2442', '#883e64', '#b4668c', '#e0a0be'), '#ffd6a0', 0.46), 'trim': metal(ROSEGOLD, 0.56)}


# ───────────────────────────── all of them ─────────────────────────────
MADE = {
    'horse_knight': (knight, paint_knight, dict(name='Rycerski kropierz', name_en="Knight's caparison")),
    'horse_dragon': (dragon, paint_dragon, dict(name='Smocza zbroja na konia', name_en='Dragon horse armour', frames=6, fps=6)),
    'horse_pegasus': (pegasus, paint_pegasus, dict(name='Skrzydła pegaza', name_en='Pegasus wings')),
    'horse_royal': (royal, paint_royal, dict(name='Królewski czaprak', name_en='Royal saddlecloth')),
    'horse_neon': (neon, paint_neon, dict(name='Neonowy rumak', name_en='Neon steed', frames=6, fps=8)),
    'horse_travel': (travel, paint_travel, dict(name='Sakwy podróżnika', name_en="Traveller's saddlebags")),
    'horse_winter': (winter, paint_winter, dict(name='Zimowy kulig', name_en='Winter sleigh ride')),
    'horse_sakura': (sakura, paint_sakura, dict(name='Gałęzie wiśni', name_en='Cherry boughs')),
}
SEASON = [None]
_clay = {}


def _paint(iid):
    def fn(s, t):
        _clay[iid].paint(s, MADE[iid][1](), t)
    return fn


PAINT = {iid: _paint(iid) for iid in MADE}


def items(season):
    SEASON[0] = season
    out = {}
    for iid, (make, _, about) in MADE.items():
        _clay[iid] = make()
        out[iid] = pegasus_item(about) if iid == 'horse_pegasus' else _clay[iid].item(**about)
    return out


def horse_quads(coat=(150, 104, 70), mane=(58, 40, 32), hoof=(70, 60, 54)):
    """The game's horse by its measures, in a plain coat of our own."""
    o = (0, 0, 0)
    head = (30, 0, 0)
    at = (0, 4, -12)
    dark = tuple(round(v * 0.86) for v in coat)
    out = [((-5, 3, -12), (5, 13, 10), coat, o, o, None),
           ((-2.05, -6, -2), (1.95, 6, 5), coat, head, at, None), ((-3, -11, -2), (3, -6, 5), coat, head, at, None), ((-2, -11, -7), (2, -6, -2), dark, head, at, None), ((-1, -11, 5.01), (1, 5, 7), mane, head, at, None),
           ((0.55, -13, 4), (2.55, -10, 5), coat, head, at, None), ((-2.55, -13, 4), (-0.55, -10, 5), coat, head, at, None), ((-1.5, 0, 0), (1.5, 14, 4), mane, (30, 0, 0), (0, 6, 7), None)]
    for x in (1, -1):
        for z in (-11.9, 6):
            out += [((x * 3 - 2, 13, z), (x * 3 + 2, 21, z + 4), dark, o, o, None), ((x * 3 - 2, 21, z), (x * 3 + 2, 24, z + 4), hoof, o, o, None)]
        out.append(((x * 3 - 0.45, -9.4, -2.1), (x * 3 + 0.45, -8.2, -0.9), (20, 14, 14), head, at, None))
    return B.stand_in(out)


if __name__ == '__main__':
    if '--sheet' not in sys.argv:
        sys.argv.append('--sheet')
    a_ = [v for v in sys.argv[1:] if not v.startswith('--')]
    B.show(a_[0], [v if v.startswith('horse_') else 'horse_' + v for v in a_[1:]] or list(MADE), (560, 520), (32, 150, 90), 10, 11.0, (0, 5, 0), horse_quads)
