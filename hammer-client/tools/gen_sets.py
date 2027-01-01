"""What came with launcher 3.0.1 (the owner, 1 January: „dodaj jeszcze więcej kosmetyków”): things that belong together – a demon's, a hero's of light,
an inventor's, a pharaoh's, a monk's under the cherry trees, a player's from the age of pixels – and a few to hug. First of all where there was least to choose
from: hands and necks. Built and painted like the other big things (season_kit.Pic, gen_season's box, part and spike; slab, rod and hoop of
gen_big_extras, rings round arms and legs of gen_big_clothes, Build and the halo's rings of gen_big_hats, Wing of gen_wings).

gen_season.py takes them in after those (BIG: no season, the plain id).
    python3 tools/gen_season.py --sheet out.png demonfists catpaws … --solo --yaw 0,180,30     look at them
"""
import math

import numpy as np

import season_kit as K
import gen_big_clothes as C
import gen_big_extras as E
import gen_big_hats as H
import gen_wings as W
from season_kit import ramp, spline

box = part = lit = flames = glint = spike = Wing = None  # from gen_season, see items()

GOLD = ramp('#3a1c06', '#6b3a0c', '#a06416', '#cf9128', '#f0bd48', '#ffdf86', '#fff6cf')
STEEL = ramp('#12161e', '#262d3a', '#434d60', '#66738a', '#8f9db3', '#bccad9', '#e6eef6', '#ffffff')
DARK = ramp('#06070b', '#0e1017', '#191d27', '#282f3d', '#3b4558', '#56647c', '#8492aa', '#c0cbdb')
BASALT = ramp('#0a0708', '#171112', '#271d1d', '#3b2c2b', '#543f3b', '#755a52', '#a3857a')
LAVA = ramp('#6a0c04', '#c02a06', '#ff5a0c', '#ff9320', '#ffcd48', '#fff3a8', '#ffffff')
FIRE = ramp('#6a0c04', '#b82206', '#ee4c08', '#ff7f14', '#ffb02c', '#ffdc66', '#fff8d2')
BRASS = ramp('#241206', '#472809', '#754a12', '#a8751f', '#d2a13a', '#f0cd6c', '#fff0bc')
COPPER = ramp('#2a0c06', '#4c170a', '#7c2a10', '#ad451a', '#d66a2a', '#f29a4c', '#ffcf8e')
LEATHER = ramp('#1c0e07', '#35200f', '#54341a', '#784d28', '#9c6a3a', '#c18d56', '#e2b984')
LAPIS = ramp('#050b34', '#0a1a66', '#14349c', '#2a5ad0', '#5a8cf0', '#a8c8ff', '#eaf3ff')
TURQ = ramp('#02343a', '#06606a', '#0f949c', '#35c6c4', '#84ecdf', '#dcfff6')
CARNEL = ramp('#3c0a04', '#7a1a0a', '#bb3412', '#e85e2a', '#ff9a62', '#ffd8b4')
IVORY = ramp('#8592b2', '#a9b6d2', '#c6d1e6', '#dde5f2', '#eef3fa', '#f9fbfe', '#ffffff')
BONE = ramp('#2a231c', '#4a3f33', '#6f6251', '#978871', '#bcae94', '#ddd2ba', '#f6f0df')
VOLT = ramp('#0a2a8c', '#1660e8', '#3aa0ff', '#8cd8ff', '#dcf8ff', '#ffffff')
DAWN = ramp('#c98a3a', '#e8b45a', '#ffd98a', '#ffeebb', '#fffae6')
RUBY = ramp('#45030c', '#860918', '#cc1a2c', '#f84a4a', '#ff9a86', '#ffe2d2')
TEAL = ramp('#043a44', '#077a86', '#12c0c4', '#5cf0e2', '#b8fff2', '#f2fffc')
SIDES = lambda f: f not in ('top', 'bottom')  # noqa: E731


def hand(*boxes, arms, bone, **more):
    return part(bone, (0, 0, 0), *boxes, arms=arms, hide='chest', **more)


def each_hand():
    """(bone, which arms, the middle of the hand, half its width, outside: −1 the right arm, 1 the left one)."""
    for b, arms, x, w, _, m in C.ARMS:
        yield b, arms, x + w / 2, w / 2, 1 if m else -1


def rock(mat=BASALT, v=0.5, seed=1, glow=LAVA, t=0.0, n=5, width=0.16):
    """A lump of basalt: broken faces, a bright edge, lava in its cracks."""
    def face(w, h, name):
        p = K.Pic(w, h, 4, seed=seed + len(name))
        ids, e, own = p.cells(max(3, int(w * h / n) + 2), seed, 1, 1)
        p.fill(p.all, mat, v + K.FACE_LIGHT[name] + (own - 0.5) * 0.34 - 0.3 * np.clip(0.25 - e, 0, 0.25) * 4 + 0.16 * (p.noise(0.8, seed, 2) - 0.5), 0.35)
        if glow is not None:
            K.cracks(p, p.all, max(3, int(w * h / n) + 2), seed, glow, t, width, halo=0.55)
        p.fill(p.edge_all() & (p.y < 0.3), mat, v + 0.34, 0.2)
        return p
    return face


def cog(name, r, teeth, deep, at=(0, 0, 0), step=0.5):
    """A cog wheel cut out of blocks: it looks along z (turn it with `rot`), its middle at `at`."""
    n = max(4, round(2 * r / step))
    c = (np.arange(n) + 0.5) * step - n * step / 2
    x, y = np.meshgrid(c, c)
    d, a = np.hypot(x, y), np.arctan2(y, x)
    R = n * step / 2
    cells = (d < R * 0.78) | (d < R * 1.01) & (np.cos(a * teeth) > 0.05)
    return E.slab(name, n * step, n * step, deep, None, (at[0] - R, at[1] - R, at[2] - deep / 2), step=step, cells=cells)


def paint_cog(s, name, mat, hub=None, v=0.60):
    """Its face: a rim, a sunk ring with holes, spokes, a hub."""
    w, h = E.SLABS[E.NOW[0], name][:2]
    p = s.pic(w, h, seed=7)
    m = E.shape_of(name, p)
    c = w / 2
    d, a = np.hypot(p.x - c, p.y - c), np.arctan2(p.y - c, p.x - c)
    p.relief(m, mat, v, 0.35, amp=0.45, line=0.45, drop=0, tex=(p.noise(0.9, 4, 2) - 0.5) * 0.12)
    sunk = (d < c * 0.64) & (d > c * 0.34)
    p.relief(sunk, mat, v - 0.24, 0.25, amp=-0.4, line=0.3, drop=0)
    spokes = np.zeros(m.shape, bool)
    for i in range(4):
        q = i * math.pi / 2 + 0.4
        spokes |= p.line([(c, c), (c + c * 0.68 * math.cos(q), c + c * 0.68 * math.sin(q))], c * 0.2)
    p.relief(spokes & (d < c * 0.68), mat, v + 0.05, 0.2, line=0.35)
    p.relief(d < c * 0.32, hub if hub is not None else mat, v + 0.10, c * 0.2, line=0.5)
    E.cutout(s, name, p, edge=K.plate(mat, 0.15, v - 0.10, seed=8, line=0.3))


# ═════════════════════════════ hands ═════════════════════════════
def demonfists():
    base = C.hand_ring('fist', 3.0, 10.2, 0.60)
    more = C.arm_band('cuff', 2.4, 1.5, 1.15, same=True)
    for b, arms, cx, hw, out in each_hand():
        more.append(hand(box((cx - 1.9, 5.4, -3.5), (3.8, 3.2, 1.4), 'slab'), box((cx + out * (hw + 1.1) - 0.7, 4.6, -1.9), (1.4, 4.4, 3.8), 'side'), arms=arms, bone=b))
        for i in range(3):
            more.append(part(b, (cx + (i - 1) * 1.2, 9.3, -2.9), box((-0.6, -0.7, -0.7), (1.2, 1.5, 1.3), 'knuckle'), arms=arms, hide='chest', rot=[-12, 0, 0]))
            more.append(spike(b, (cx + (i - 1) * 1.2, 9.9, -3.0), 1.9 if i == 1 else 1.5, 0.75, 'claw', rot=(168, 0, (i - 1) * -6), arms=arms, hide='chest'))
        for y, ln, deg in ((3.0, 4.0, 28), (5.0, 3.2, 46), (7.0, 2.4, 62)):
            more.append(spike(b, (cx + out * (hw + 1.2), y, 0.2), ln, 1.3, 'horn', rot=(-10, 0, out * deg), arms=arms, hide='chest'))
        for j, (dx, y, dz, k) in enumerate(((0.0, 2.6, -2.6, 0.42), (out * 1.9, 2.4, 1.6, 0.5), (-out * 1.4, 2.8, 1.9, 0.36))):
            more.append(flames(b, (cx + dx, y, dz), k, round(j * 1.9 + (out > 0) * 0.8, 2), arms=arms, hide='chest'))
    return {'slot': 'hands', 'name': 'Płonące pięści', 'nameEn': 'Burning fists', 'density': 4, 'frames': 6, 'fps': 7, 'parts': base + more + lit(base + [p for p in more if p['boxes'][0]['tex'] in ('slab', 'cuff')])}


def paint_demonfists(s, t):
    p = s.pic(16, 6, wrap=True, seed=901)
    ids, e, own = p.cells(30, 3, 1.0, 1.0)
    p.fill(p.all, BASALT, 0.46 + (own - 0.5) * 0.30 + C.limb_form(p, 1.0) - np.clip(0.3 - e, 0, 0.3) * 1.2 + 0.16 * (p.noise(0.9, 2, 3) - 0.5), 0.35)
    K.cracks(p, p.all, 30, 3, LAVA, t, 0.17, halo=0.6)
    s.limbs('fist', p, rock(v=0.42, seed=5, t=t), rock(v=0.3, seed=6, t=t))
    s.box('cuff', all=rock(v=0.56, seed=11, t=t, n=4, width=0.13))
    s.box('slab', all=rock(v=0.60, seed=12, t=t, n=3))
    s.box('side', all=rock(v=0.54, seed=13, glow=None))
    s.box('knuckle', all=rock(v=0.66, seed=14, glow=None))
    for i in range(3):
        s.box(f'claw{i}', all=K.plate(DARK, 0.3, 0.50 + 0.16 * i, seed=15, line=0.35, amp=0.6))
        s.box(f'horn{i}', all=K.plate(BASALT, 0.4, 0.44 + 0.18 * i, seed=16, line=0.4, sy=2.0))
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), FIRE, 3, t))


def steamglove():
    base = C.hand_ring('glove', 4.4, 10.2, 0.5)
    more = C.arm_band('cuff', 2.2, 2.6, 0.9, same=True) + C.arm_band('rim', 1.9, 0.6, 1.15, same=True) + C.arm_band('rim', 4.6, 0.6, 1.15, same=True) + C.arm_band('palm', 7.6, 0.8, 0.75)
    for b, arms, cx, hw, out in each_hand():
        x = cx + out * (hw + 1.0)
        # the works on the outside: a great wheel, two small ones that mesh with it
        for dy, dz, r, name, n, rate, th in ((4.0, 0.0, 2.5, 'wheel', 8, 1.0, 0.6), (6.6, 1.9, 1.5, 'wheel2', 6, -1.7, 0.7), (1.5, -1.9, 1.5, 'wheel3', 6, -1.7, 0.7)):
            more.append(part(b, (x + out * 0.3, dy, dz), *cog(name, r, n, th), arms=arms, hide='chest', anim='roll', rate=rate, rot=[0, 90, 0]))
        more.append(hand(box((x + out * 0.55 - 0.4, 3.6, -0.4), (0.8, 0.8, 0.8), 'hub'), box((x + out * 0.5 - 0.35, 6.25, 1.45), (0.7, 0.7, 0.7), 'hub'), arms=arms, bone=b))
        # a gauge on the back of the hand, two pipes from the cuff
        more.append(hand(*H.coin((cx, 6.5), 1.45, -3.35, 0.9, 'gauge'), box((cx - 1.9, 3.0, -3.2), (0.7, 4.6, 0.7), 'pipe'), box((cx + 1.2, 3.0, -3.2), (0.7, 4.6, 0.7), 'pipe'), arms=arms, bone=b))
        more.append(hand(box((cx - 1.0, 5.5, -3.55), (2.0, 2.0, 0.25), 'dial'), arms=arms, bone=b, glow=True))
        for i in range(3):
            more.append(hand(box((cx + (i - 1) * 1.25 - 0.5, 8.6, -2.95), (1.0, 1.7, 0.6), 'finger'), arms=arms, bone=b))
        # a whistle that steams
        more.append(hand(box((cx + out * 0.8 - 0.5, 1.0, 2.2), (1.0, 2.0, 1.0), 'pipe2'), box((cx + out * 0.8 - 0.75, 0.5, 1.95), (1.5, 0.6, 1.5), 'hub2'), arms=arms, bone=b))
        more.append(part(b, (cx + out * 0.8, 0.2, 2.7), box((-1.5, -3.4, 0), (3, 3.6, 0), 'steam'), box((0, -3.4, -1.5), (0, 3.6, 3), 'steamside'), anim='flicker', glow=True, phase=1.0 + out, arms=arms, hide='chest'))
    return {'slot': 'hands', 'name': 'Rękawica wynalazcy', 'nameEn': 'Inventor’s gauntlet', 'density': 4, 'parts': base + more}


def paint_steamglove(s, t):
    p = s.pic(16, 5, wrap=True, seed=911)
    C.drape(p, p.all, LEATHER, 0.50, C.sleeve_folds(0.5, 3, 4.6), C.limb_form(p, 1.0), seed=1, gloss=0.3)
    for x in (4.3, 7.7, 12.3, 15.7):
        K.stitches(p, [(x, 0.2), (x, 4.8)], '#d9a866', 0.8, 0.45)
    s.limbs('glove', p, C.slab(LEATHER, 0.35), C.slab(LEATHER, 0.3))

    def riv(q, f):
        if SIDES(f) and q.h > 1.5:
            q.relief(q.rect(-1, q.h * 0.36, 99, q.h * 0.64), COPPER, 0.5, 0.25, line=0.4)
            K.rivets(q, [(x, y) for x in np.arange(0.7, q.w, 1.45) for y in (0.5, q.h - 0.5)], BRASS, 0.28)
    s.box('cuff', all=K.plate(BRASS, 0.4, 0.52, seed=912, line=0.4, tex=0.12, then=riv))
    s.box('rim', all=K.plate(COPPER, 0.3, 0.58, seed=913, line=0.45))
    s.box('palm', all=K.plate(BRASS, 0.3, 0.56, seed=914, line=0.4))
    paint_cog(s, 'wheel', BRASS, COPPER, 0.62)
    paint_cog(s, 'wheel2', COPPER, BRASS, 0.60)
    paint_cog(s, 'wheel3', STEEL, BRASS, 0.62)
    for k in ('hub', 'hub2', 'finger'):
        s.box(k, all=K.plate(BRASS, 0.35, 0.66, seed=915, line=0.45))
    for k in ('pipe', 'pipe2'):
        s.box(k, all=K.plate(COPPER, 0.3, 0.56, seed=916, line=0.35, sy=4))
    for i in range(3):
        s.box(f'gauge{i}', all=K.plate(BRASS, 0.3, 0.6, seed=917, line=0.35))

    def dial(w, h, f):
        q = s.pic(w, h, seed=918)
        if f in ('front', 'back'):
            m = q.ell(w / 2, h / 2, w / 2)
            q.light(m, DAWN, 0.74)
            for a in np.linspace(-2.4, 2.4, 7):
                q.put(q.line([(w / 2 + 0.66 * math.sin(a), h / 2 - 0.66 * math.cos(a)), (w / 2 + 0.9 * math.sin(a), h / 2 - 0.9 * math.cos(a))], 0.2), '#4a2a10')
            q.put(q.line([(w / 2, h / 2), (w / 2 + 0.45, h / 2 - 0.55)], 0.26), '#c01a1a')
        return q
    s.box('dial', all=dial)
    q = s.pic(3, 3.6, seed=919)
    d = np.hypot((q.x - 1.5) / 1.3, (q.y - 1.7) / 1.7)
    q.light(d < 1, ramp('#aab2c0', '#d8dee8', '#f4f7fb', '#ffffff'), 0.75 + 0.3 * (q.noise(1.0, 2, 2) - 0.5), alpha=np.clip(1 - d, 0, 1) ** 1.1 * 0.62)
    s.cross('steam', q)


def rabands():
    base = C.hand_ring('band', 2.6, 7.6, 0.56)
    more = C.arm_band('rim', 2.3, 0.75, 0.85) + C.arm_band('rim', 7.2, 0.75, 0.85) + C.arm_band('ring', 9.1, 0.5, 0.36)
    for b, arms, cx, hw, out in each_hand():
        # the sun disc between two wings on the front; a scarab on the outside
        more.append(hand(*E.slab('wing', 9, 4.5, 0.6, SUNWING, (cx - 4.5, 2.6, -3.3)), arms=arms, bone=b))
        more.append(hand(*H.coin((cx, 4.4), 1.5, -3.85, 1.0, 'sun'), arms=arms, bone=b))
        more.append(hand(box((cx - 0.8, 3.6, -4.02), (1.6, 1.6, 0.2), 'core'), arms=arms, bone=b, glow=True, anim='pulse'))
        x = cx + out * (hw + 0.9)
        more.append(hand(box((x - 0.5, 3.3, -1.3), (1.0, 3.0, 2.6), 'scarab'), box((x + out * 0.1 - 0.5, 2.5, -0.8), (1.0, 0.9, 1.6), 'head'), arms=arms, bone=b))
        for i in range(2):
            more.append(hand(box((cx + (i * 2 - 1) * 0.9 - 0.2, 7.9, -2.75), (0.4, 1.4, 0.35), 'chain'), arms=arms, bone=b))
        more.append(glint(b, (cx - 1.4, 3.2, -4.3), 0.6 + out, 1.5, 0.36, arms=arms, hide='chest'))
    return {'slot': 'hands', 'name': 'Bransolety Ra', 'nameEn': 'Bracers of Ra', 'density': 4, 'parts': base + more}


SUNWING = [(0.0, 0.4), (1.6, 0.0), (3.2, 0.6), (4.5, 1.4), (5.8, 0.6), (7.4, 0.0), (9.0, 0.4), (8.4, 1.6), (7.6, 2.6), (6.4, 3.4), (5.2, 3.6), (4.5, 4.4), (3.8, 3.6), (2.6, 3.4), (1.4, 2.6), (0.6, 1.6)]


def paint_rabands(s, t):
    p = s.pic(16, 4, wrap=True, seed=921)
    p.fill(p.all, GOLD, 0.52 + C.limb_form(p, 1.2) + 0.1 * (p.noise(1.2, 2, 2) - 0.5), 0.25)
    for i, (y0, y1, mat, n) in enumerate(((0.55, 1.35, LAPIS, 16), (1.6, 2.4, TURQ, 16), (2.65, 3.45, CARNEL, 16))):
        for j in range(n):
            x = (j + 0.5 * (i % 2)) * 16 / n
            m = p.rect(x + 0.08, y0, x + 16 / n - 0.10, y1)
            p.relief(m, mat, 0.56, 0.25, amp=0.5, line=0.4, drop=0.3)
    s.limbs('band', p, C.slab(GOLD, 0.5), C.slab(GOLD, 0.4))

    def beads(q, f):
        if SIDES(f):
            for x in np.arange(0.35, q.w, 0.62):
                q.relief(q.ell(x, q.h / 2, 0.25), GOLD, 0.74, 0.22, line=0.5, drop=0.4)
    s.box('rim', all=K.plate(GOLD, 0.3, 0.46, seed=922, line=0.4, then=beads))
    s.box('ring', all=K.plate(GOLD, 0.3, 0.64, seed=923, line=0.4))
    w = s.pic(9, 4.5, seed=924)
    m = E.shape_of('wing', w)
    w.fill(m, GOLD, 0.5, 0.2)
    d = np.hypot(w.x - 4.5, (w.y - 1.2) * 1.3)
    for r0, r1, mat in ((1.2, 2.2, LAPIS), (2.35, 3.3, TURQ), (3.45, 4.7, LAPIS)):
        a = np.arctan2(w.y + 1.5, w.x - 4.5)
        k = (d > r0) & (d < r1) & m
        w.fill(k, mat, 0.50 + 0.22 * (((a * 7.5) % 1) - 0.5) + 0.16 * (r1 - d), 0.25)
        w.fill(k & (((a * 7.5) % 1) < 0.16), GOLD, 0.66, 0)
    w.fill(w.edge(m), GOLD, 0.72, 0.2)
    E.cutout(s, 'wing', w)
    for i in range(3):
        s.box(f'sun{i}', all=K.plate(GOLD, 0.5, 0.64, seed=925, line=0.4))
    s.box('core', all=K.glowing(CARNEL, v=0.62))

    def shell(w_, h, f):
        q = K.plate(LAPIS, 0.5, 0.55, seed=926, line=0.5, amp=0.55)(w_, h, f)
        if f in ('left', 'right') and h > 2:
            q.fill(np.abs(q.x - w_ / 2) < 0.15, GOLD, 0.7, 0)
            q.fill(np.abs(q.y - h * 0.3) < 0.15, GOLD, 0.7, 0)
        return q
    s.box('scarab', all=shell)
    s.box('head', all=K.plate(GOLD, 0.35, 0.6, seed=927, line=0.45))
    s.box('chain', all=K.plate(GOLD, 0.2, 0.66, seed=928, line=0.4))
    E.star(s)


def catpaws():
    base = C.hand_ring('paw', 4.6, 10.6, 0.95)
    more = C.arm_band('fluff', 3.0, 2.4, 1.35, same=True)
    for b, arms, cx, hw, out in each_hand():
        for i, dx in enumerate((-1.9, 0.0, 1.9)):
            more.append(hand(*E.ball((cx + dx, 10.3, -2.2 if i != 1 else -2.7), 2.5, 'toe'), arms=arms, bone=b))
        # the pink side: a heart-shaped pad and three beans
        more.append(hand(box((cx - 1.5, 6.6, 2.75), (3.0, 2.2, 0.6), 'pad'), box((cx - 0.9, 8.6, 2.7), (1.8, 0.7, 0.6), 'pad2'), *[box((cx + dx - 0.6, 9.5 - 0.4 * (i == 1), 2.75), (1.2, 1.3, 0.6), 'bean') for i, dx in enumerate((-1.8, 0.0, 1.8))], arms=arms, bone=b))
        more.append(hand(*[box((cx + dx - 0.55, 11.3, -2.9), (1.1, 0.5, 1.2), 'bean') for dx in (-1.9, 0.0, 1.9)], arms=arms, bone=b))
        # a bell on a ribbon round the wrist
        more.append(hand(box((cx - hw - 1.0, 5.1, -3.05), (2 * hw + 2.0, 0.8, 6.1), 'ribbon'), arms=arms, bone=b))
        more.append(part(b, (cx, 5.9, -3.3), *E.ball((0, 0.8, -0.3), 1.6, 'bell'), anim='dangle', rate=1.3, phase=1.0 + out, arms=arms, hide='chest'))
    return {'slot': 'hands', 'name': 'Kocie łapki', 'nameEn': 'Cat paws', 'density': 4, 'parts': base + more}


PLUSH = ramp('#7a8097', '#a2a9be', '#c8cede', '#e4e8f1', '#f6f8fc', '#ffffff')
GINGER = ramp('#6a3410', '#9a5420', '#cc7c34', '#ee9f50', '#ffc07c', '#ffe0b4')
PINK = ramp('#a83a62', '#d85e86', '#f58aa8', '#ffb4c8', '#ffd8e2', '#fff2f6')


def tabby(p, mat=ramp('#8a5226', '#b87434', '#e09a4c', '#f8c07c'), y0=0.4, step=1.35):
    """The ginger stripes of a cat."""
    for i in range(4):
        y = y0 + i * step
        m = np.abs(p.y - y - 0.35 * np.abs(np.sin(p.x * math.pi / 8 + 0.4))) < 0.30 - 0.18 * np.abs(np.cos(p.x * math.pi / 8 + 0.4))
        p.fill(m, mat, 0.5 + 0.4 * (p.grain(i) - 0.5), 0.2)


def paint_catpaws(s, t):
    p = s.pic(16, 4.1, wrap=True, seed=931)
    K.fur(p, p.all, GINGER, 0.54, 3, 1.3, 1.3)
    tabby(p, ramp('#4a2008', '#7a3c14', '#a85a22'))
    p.shade(np.clip(-C.limb_form(p, 1.0) * 3, 0, 0.6), 0.6)
    fluff = H.fur(GINGER, 0.52, 932, 1.1, 1.2)
    s.limbs('paw', p, fluff, fluff)
    s.box('fluff', all=H.fur(PLUSH, 0.62, 933, 1.0, 1.0))
    s.box('toe', all=H.fur(PLUSH, 0.60, 934, 1.2, 1.1))
    for k in ('pad', 'pad2', 'bean'):
        s.box(k, all=K.plate(PINK, 0.5, 0.60, seed=935, line=0.25, amp=0.5, tex=0.05))
    s.box('ribbon', all=K.plate(ramp('#5a0618', '#980e2a', '#d81e40', '#ff5a6c', '#ff9ea4'), 0.25, 0.52, seed=936, line=0.4))

    def bell(w, h, f):
        q = K.plate(GOLD, 0.5, 0.64, seed=937, line=0.35, amp=0.55)(w, h, f)
        if f == 'front' and h > 0.9:
            q.put(q.rect(0.2, h * 0.55, w - 0.2, h * 0.55 + 0.25), '#3a1c06')
        return q
    s.box('bell', all=bell)


def stormgauntlets():
    base = C.hand_ring('mail', 3.4, 10.2, 0.52)
    more = C.arm_band('cuff', 2.2, 1.8, 1.0, same=True)
    for b, arms, cx, hw, out in each_hand():
        # plates that lie over one another towards the hand, a coil on the outside
        for i, (y, w, d) in enumerate(((3.6, 4.6, 1.0), (5.4, 4.2, 0.9), (7.1, 3.8, 0.8))):
            more.append(part(b, (cx, y, -2.6), box((-w / 2, 0, -d), (w, 2.1, d), f'lame{i}'), arms=arms, hide='chest', rot=[-9, 0, 0]))
        x = cx + out * (hw + 1.3)
        more.append(hand(box((x - 0.9, 2.6, -0.9), (1.8, 0.7, 1.8), 'coil'), box((x - 0.9, 6.9, -0.9), (1.8, 0.7, 1.8), 'coil'), *[box((x - 0.75, 3.55 + 0.85 * i, -0.75), (1.5, 0.5, 1.5), 'turn') for i in range(4)], arms=arms, bone=b))
        more.append(hand(box((x - 0.45, 3.2, -0.45), (0.9, 3.9, 0.9), 'core'), arms=arms, bone=b, glow=True))
        for i in range(3):
            more.append(hand(box((cx + (i - 1) * 1.25 - 0.55, 8.7, -3.1), (1.1, 1.6, 0.8), 'knuckle'), arms=arms, bone=b))
        # lightning that jumps over the fist and down from the coil
        for j, (at, size, tex) in enumerate((((cx, 6.0, -3.9), (6, 7), 'bolt'), ((x + out * 0.8, 6.0, 0), (6, 7), 'bolt'), ((cx, 11.6, 0), (6, 4), 'spark'))):
            w, h = size
            pane = box((-w / 2, -h / 2, 0), (w, h, 0), tex) if j != 1 else box((0, -h / 2, -w / 2), (0, h, w), tex + 'side')
            more.append(part(b, at, pane, anim='flicker', glow=True, phase=round(j * 2.1 + out, 2), arms=arms, hide='chest'))
    return {'slot': 'hands', 'name': 'Rękawice burzy', 'nameEn': 'Storm gauntlets', 'density': 4, 'frames': 6, 'fps': 10, 'parts': base + more + lit([p for p in more if p['boxes'][0]['tex'].startswith('lame')])}


def bolt(p, pts, mat, seed, w=0.42, t=0.0, jag=0.9, branches=2):
    """A stroke of lightning along a line, another one with every picture."""
    r = np.random.RandomState(seed * 31 + int(round(t * 6)))
    way = [pts[0]]
    for a, b in zip(pts, pts[1:]):
        n = max(2, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 1.1))
        for i in range(1, n + 1):
            f = i / n
            k = jag if i < n else 0
            way.append((a[0] + (b[0] - a[0]) * f + r.uniform(-k, k), a[1] + (b[1] - a[1]) * f + r.uniform(-k, k) * 0.6))
    p.light(p.line(way, w * 2.4, w * 1.6), mat, 0.30, alpha=0.42)
    p.light(p.line(way, w, w * 0.6), mat, 0.95)
    for _ in range(branches):
        i = r.randint(1, max(2, len(way) - 1))
        x, y = way[i]
        q = [(x, y)]
        a = r.uniform(0, math.tau)
        for _ in range(3):
            x, y = x + 0.9 * math.cos(a) + r.uniform(-0.4, 0.4), y + 0.9 * math.sin(a) + r.uniform(-0.4, 0.4)
            q.append((x, y))
        p.light(p.line(q, w * 0.6, 0.15), mat, 0.8)
    return way


def paint_stormgauntlets(s, t):
    p = s.pic(16, 5.8, wrap=True, seed=941)
    u, v = (p.x / 0.9 + 0.5 * (np.floor(p.y / 0.62) % 2)) % 1, (p.y / 0.62) % 1
    p.fill(p.all, DARK, 0.42 + C.limb_form(p, 1.1) + 0.22 * np.sin(u * math.pi) * (1 - v) - 0.16 * (v > 0.72), 0.3)
    s.limbs('mail', p, C.slab(DARK, 0.35), C.slab(DARK, 0.3))

    def trim(q, f):
        if SIDES(f):
            K.frame(q, VOLT[1:5], 0.3, 0.5, line=0.4)
    s.box('cuff', all=K.plate(DARK, 0.45, 0.50, seed=942, line=0.5, tex=0.12, then=lambda q, f: K.frame(q, STEEL, 0.34, 0.6) if SIDES(f) else None))

    def lame(q, f):
        if f == 'front':
            q.light(q.poly([(q.w / 2, 0.35), (q.w / 2 + 0.9, 1.0), (q.w / 2, 1.65), (q.w / 2 - 0.9, 1.0)]), VOLT, 0.45 + 0.35 * math.sin(math.tau * t), halo=0.7)
            q.fill(q.y > q.h - 0.3, STEEL, 0.72, 0)
    for i in range(3):
        s.box(f'lame{i}', all=K.plate(DARK, 0.5, 0.56, seed=943 + i, line=0.5, tex=0.10, then=lame))
    s.box('coil', all=K.plate(STEEL, 0.35, 0.55, seed=946, line=0.45))
    s.box('turn', all=K.plate(COPPER, 0.25, 0.60, seed=947, line=0.4))
    s.box('core', all=K.glowing(VOLT, v=0.74, t=t))
    s.box('knuckle', all=K.plate(STEEL, 0.4, 0.50, seed=948, line=0.45))
    q = s.pic(6, 7, seed=949)
    bolt(q, [(0.6, 0.6), (3.4, 2.8), (2.4, 4.4), (5.2, 6.4)], VOLT, 3, 0.4, t)
    s.pane('bolt', q)
    s.pane('boltside', q)
    q = s.pic(6, 4, seed=950)
    bolt(q, [(0.5, 2.0), (3.0, 1.4), (5.5, 2.4)], VOLT, 8, 0.34, t, 0.7)
    s.pane('spark', q)


def lightgauntlets():
    base = C.hand_ring('glove', 3.2, 10.2, 0.52)
    more = C.arm_band('cuff', 2.0, 1.6, 0.95, same=True) + C.arm_band('trim', 3.5, 0.5, 1.1, same=True)
    for b, arms, cx, hw, out in each_hand():
        more.append(part(b, (cx, 3.8, -2.7), *E.slab('guard', 5, 5.5, 0.9, GUARD, (-2.5, 0, -0.9)), arms=arms, hide='chest', rot=[-6, 0, 0]))
        more.append(part(b, (cx, 5.2, -3.9), *H.coin((0, 0), 0.85, -0.3, 0.7, 'stone'), arms=arms, hide='chest', glow=True, anim='pulse'))
        # a little wing at each wrist, swept back
        for i, (ln, deg, dz) in enumerate(((6.4, 18, 0.0), (5.2, 34, 0.35), (4.0, 50, 0.7))):
            more.append(part(b, (cx + out * (hw + 0.9), 4.6 - 0.2 * i, 0.4 + dz), box((-0.3, -ln, -1.0), (0.5, ln, 2.2), f'plume{i}'), arms=arms, hide='chest', rot=[-24 - 9 * i, 0, out * deg]))
        for i in range(3):
            more.append(hand(box((cx + (i - 1) * 1.25 - 0.55, 8.6, -3.0), (1.1, 1.7, 0.7), 'knuckle'), arms=arms, bone=b))
        more.append(glint(b, (cx + out * 1.4, 4.2, -4.3), 0.4 + out, 1.3, 0.42, arms=arms, hide='chest'))
    return {'slot': 'hands', 'name': 'Rękawice światła', 'nameEn': 'Gauntlets of light', 'density': 4, 'parts': base + more}


GUARD = [(0.2, 0.2), (2.5, 0.8), (4.8, 0.2), (5.0, 2.6), (4.2, 4.2), (2.5, 5.5), (0.8, 4.2), (0.0, 2.6)]


def paint_lightgauntlets(s, t):
    p = s.pic(16, 6, wrap=True, seed=951)
    C.drape(p, p.all, IVORY, 0.66, C.sleeve_folds(0.5, 5, 5.6), C.limb_form(p, 0.9), seed=1, gloss=0.25)
    C.up(p, p.rect(-1, 4.9, 17, 5.3), GOLD, 0.6, 0.2)
    s.limbs('glove', p, C.slab(IVORY, 0.5), C.slab(IVORY, 0.45))
    s.box('cuff', all=K.plate(IVORY, 0.5, 0.68, seed=952, line=0.3, tex=0.05, then=lambda q, f: [q.relief(q.ell(x, q.h / 2, 0.42), GOLD, 0.66, 0.35, line=0.45) for x in np.arange(1.0, q.w, 2.0)] if SIDES(f) else None))
    s.box('trim', all=K.plate(GOLD, 0.25, 0.64, seed=953, line=0.4))
    g = s.pic(5, 5.5, seed=954)
    m = E.shape_of('guard', g)
    g.relief(m, IVORY, 0.68, 0.7, amp=0.5, line=0.3, drop=0)
    g.relief(m & ~g.shrink(m, 2), GOLD, 0.64, 0.3, amp=0.5, line=0.3, drop=0.4)
    for q in (-1, 1):
        E.knot_line(g, spline([(2.5 + q * 0.5, 3.4), (2.5 + q * 1.4, 2.8), (2.5 + q * 1.5, 1.7)]), 0.32, GOLD)
    E.cutout(s, 'guard', g)
    for i in range(3):
        s.box(f'stone{i}', all=K.glowing(DAWN, v=0.66))

    def plume(w, h, f):
        q = s.pic(w, h, seed=955)
        if f in ('left', 'right'):
            m_ = q.poly([(0.1, h), (0.0, h * 0.35), (w * 0.45, 0.0), (w, h * 0.30), (w - 0.1, h)])
            x = q.x - w / 2
            q.fill(m_, IVORY, 0.72 - 0.16 * (x > 0) - 0.14 * (((q.y * 1.2 + np.abs(x)) % 1) < 0.3) + 0.14 * (1 - q.y / h), 0.25)
            q.fill(m_ & (np.abs(x) < 0.15), GOLD, 0.7, 0)
            q.fill(q.edge(m_), IVORY, 0.34, 0)
        else:
            q.fill(q.all, IVORY, 0.60 + K.FACE_LIGHT[f], 0.2)
        return q
    for i in range(3):
        s.box(f'plume{i}', all=plume)
    s.box('knuckle', all=K.plate(GOLD, 0.4, 0.62, seed=956, line=0.45))
    E.star(s)


# ═════════════════════════════ necks ═════════════════════════════
def collar_ring(tex, y, h, out=0.9, thick=0.9):
    """A ring that lies under the head, all round the neck: front, back and both sides."""
    w, d = 4.0 + out, 2.0 + out
    return [box((-w, y, -d), (2 * w, h, thick), tex), box((-w, y, d - thick), (2 * w, h, thick), tex), box((-w, y, -d + thick), (thick, h, 2 * (d - thick)), tex + 's'), box((w - thick, y, -d + thick), (thick, h, 2 * (d - thick)), tex + 's')]


def spikedcollar():
    parts = [E.breast(*collar_ring('belt', -0.3, 2.0))]
    for x in (-3.4, -1.7, 1.7, 3.4):
        parts.append(spike('body', (x, 0.7, -2.8), 2.4, 1.15, 'spike', rot=(90, 0, 0), hide='chest'))
        parts.append(spike('body', (x, 0.7, 2.8), 2.4, 1.15, 'spike', rot=(-90, 0, 0), hide='chest'))
    for q in (-1, 1):
        for z in (-1.1, 1.1):
            parts.append(spike('body', (q * 4.8, 0.7, z), 2.6, 1.15, 'spike', rot=(0, 0, q * 90), hide='chest'))
    # a ring in front, and from it a chain with a burning heart
    parts.append(E.breast(box((-1.1, 0.1, -3.3), (2.2, 1.3, 0.6), 'plate')))
    parts.append({'bone': 'body', 'pivot': [0, 1.2, -3.4], 'anim': 'dangle', 'rate': 0.6, 'phase': 0.4, 'hide': 'chest', 'boxes': [box((-0.9, 0.0, -0.3), (1.8, 0.45, 0.45), 'ring'), box((-0.9, 1.3, -0.3), (1.8, 0.45, 0.45), 'ring'), box((-0.9, 0.3, -0.3), (0.45, 1.2, 0.45), 'ring'), box((0.45, 0.3, -0.3), (0.45, 1.2, 0.45), 'ring'),
                  *[box((-0.3 if i % 2 else -0.45, 1.7 + i * 0.8, -0.35 if i % 2 else -0.2), (0.6 if i % 2 else 0.9, 1.0, 0.6 if i % 2 else 0.35), 'link') for i in range(3)], *E.slab('heart', 5, 4.5, 1.0, HEART, (-2.5, 4.0, -0.6))]})
    parts.append({'bone': 'body', 'pivot': [0, 1.2, -3.4], 'anim': 'dangle', 'rate': 0.6, 'phase': 0.4, 'hide': 'chest', 'glow': True, 'boxes': [{**b, 'tex': b['tex'] + '_g', 'inflate': 0.05} for b in E.slab('heart', 5, 4.5, 1.0, HEART, (-2.5, 4.0, -0.6))]})
    return {'slot': 'neck', 'name': 'Kolczasta obroża', 'nameEn': 'Spiked collar', 'density': 4, 'frames': 6, 'fps': 7, 'parts': parts}


HEART = [(2.5, 1.0), (3.2, 0.1), (4.2, 0.0), (5.0, 0.9), (4.9, 2.0), (3.8, 3.3), (2.5, 4.5), (1.2, 3.3), (0.1, 2.0), (0.0, 0.9), (0.8, 0.0), (1.8, 0.1)]


def paint_spikedcollar(s, t):
    def studs(q, f):
        if q.w > 5 or q.h > 1.5 and q.w > 3:
            K.stitches(q, [(0.1, 0.35), (q.w - 0.1, 0.35)], '#7a1620', 0.8, 0.5)
            K.stitches(q, [(0.1, q.h - 0.35), (q.w - 0.1, q.h - 0.35)], '#7a1620', 0.8, 0.5)
    for k_ in ('belt', 'belts'):
        s.box(k_, all=K.plate(DARK, 0.35, 0.34, seed=961, line=0.5, tex=0.14, then=studs))
    for i in range(3):
        s.box(f'spike{i}', all=K.plate(STEEL, 0.35, 0.46 + 0.20 * i, seed=962, line=0.35, amp=0.6))
    s.box('plate', all=K.plate(STEEL, 0.35, 0.62, seed=963, line=0.45, then=lambda q, f: q.relief(q.poly(K.star_pts(q.w / 2, q.h / 2, 0.5, 0.2, 4)), RUBY, 0.6, 0.3, line=0.4) if f == 'front' else None))
    for k_ in ('ring', 'link'):
        s.box(k_, all=K.plate(STEEL, 0.25, 0.60, seed=964, line=0.45))
    p = s.pic(5, 4.5, seed=965)
    m = E.shape_of('heart', p)
    p.relief(m, BASALT, 0.46, 0.7, amp=0.5, line=0.55, drop=0, tex=(p.noise(0.9, 2, 2) - 0.5) * 0.2)
    K.cracks(p, m, 9, 4, LAVA, t, 0.20, halo=0.8)
    E.cutout(s, 'heart', p)


def pharaohcollar():
    parts = [E.breast(*E.slab('front', 13, 7.5, 0.7, BROAD, (-6.5, -0.6, -3.1))), E.breast(*E.slab('back', 13, 5.5, 0.7, [(x, y * 0.73) for x, y in BROAD], (-6.5, -0.6, 2.4), behind=True))]
    for q in (-1, 1):
        parts.append(E.breast(box((-1.6, -0.4, -3.0), (3.4, 0.8, 6.0), 'over', mirror=q < 0), at=(q * 5.2, -0.3, 0), rot=[0, 0, q * 9]))
        parts.append(E.breast(*H.coin((q * 4.9, 0.6), 1.15, -3.75, 0.9, 'boss')))
    # drops all along its edge, a winged scarab in the middle
    for i in range(9):
        a = math.radians(-76 + i * 19)
        parts.append({'bone': 'body', 'pivot': list(E.r4(6.1 * math.sin(a), 0.2 + 6.4 * math.cos(a), -2.9)), 'anim': 'dangle', 'rate': 0.5, 'phase': round(i * 0.7, 2), 'hide': 'chest', 'boxes': [box((-0.35, 0, -0.3), (0.7, 1.3, 0.6), 'drop'), box((-0.5, 1.1, -0.4), (1.0, 0.9, 0.8), 'drop2')]})
    parts.append(E.breast(box((-1.1, 3.0, -4.0), (2.2, 2.6, 1.0), 'scarab'), box((-0.7, 2.3, -3.9), (1.4, 0.8, 0.8), 'head')))
    parts.append(E.breast(box((-0.5, 1.2, -3.75), (1.0, 1.0, 0.7), 'sun'), glow=True, anim='pulse'))
    parts.append(glint('body', (-3.4, 2.6, -3.8), 0.4, 1.3, 0.5, hide='chest'))
    parts.append(glint('body', (3.9, 1.0, -4.9), 2.6, 1.6, 0.42, hide='chest'))
    return {'slot': 'neck', 'name': 'Kołnierz faraona', 'nameEn': 'Pharaoh’s collar', 'density': 4, 'parts': parts}


BROAD = [(0.0, 0.0), (3.0, 0.0), (3.6, 1.0), (4.8, 1.9), (6.5, 2.2), (8.2, 1.9), (9.4, 1.0), (10.0, 0.0), (13.0, 0.0), (12.8, 2.4), (11.6, 4.8), (9.6, 6.6), (6.5, 7.5), (3.4, 6.6), (1.4, 4.8), (0.2, 2.4)]


def paint_pharaohcollar(s, t):
    for name, h, flat in (('front', 7.5, 1.0), ('back', 5.5, 0.73)):
        p = s.pic(13, h, seed=971)
        m = E.shape_of(name, p)
        p.fill(m, GOLD, 0.50, 0.2)
        x, y = p.x - 6.5, (p.y / flat + 0.4) * 0.97
        d, a = np.hypot(x * 1.02, y), np.arctan2(x, y)
        for r0, r1, mat, n in ((3.15, 3.85, LAPIS, 15), (4.0, 4.75, TURQ, 17), (4.9, 5.55, CARNEL, 19), (5.7, 6.5, LAPIS, 21), (6.65, 7.3, TURQ, 24)):
            u = (a / math.pi * n) % 1
            bead = (d > r0) & (d < r1) & m
            v = 0.56 + 0.30 * np.sin(u * math.pi) - 0.22 - 0.30 * ((d - r0) / (r1 - r0) - 0.5)
            p.fill(bead, mat, v + 0.12, 0.2)
            p.fill(bead & ((u < 0.14) | (u > 0.92)), GOLD, 0.36, 0)
        p.fill(p.edge(m), GOLD, 0.70, 0.2)
        E.cutout(s, name, p)

    def over(w, h, f):
        q = s.pic(w, h, seed=972)
        q.fill(q.all, GOLD, 0.52 + K.FACE_LIGHT[f], 0.2)
        if f == 'top':
            for i, mat in enumerate((LAPIS, TURQ, CARNEL, LAPIS)):
                k_ = (q.x > 0.2 + i * 0.8) & (q.x < 0.85 + i * 0.8)
                u = (q.y / 0.62 + 0.5 * (i % 2)) % 1
                q.fill(k_, mat, 0.40 + 0.34 * np.sin(u * math.pi), 0.2)
                q.fill(k_ & (u < 0.16), GOLD, 0.34, 0)
        return q
    s.box('over', all=over)
    for i in range(3):
        s.box(f'boss{i}', all=K.plate(GOLD, 0.4, 0.64, seed=973, line=0.4, then=lambda q, f: q.relief(q.ell(q.w / 2, q.h / 2, 0.5), CARNEL, 0.62, 0.4, line=0.4) if f == 'front' else None))
    s.box('drop', all=K.plate(GOLD, 0.25, 0.62, seed=974, line=0.4))
    s.box('drop2', all=E.gem(TURQ, 0.56))
    s.box('scarab', all=K.plate(LAPIS, 0.5, 0.58, seed=975, line=0.5, amp=0.55, then=lambda q, f: (q.fill(np.abs(q.x - q.w / 2) < 0.15, GOLD, 0.72, 0), q.fill(np.abs(q.y - 0.8) < 0.15, GOLD, 0.72, 0)) if f == 'front' else None))
    s.box('head', all=K.plate(GOLD, 0.35, 0.62, seed=976, line=0.45))
    s.box('sun', all=K.glowing(CARNEL, v=0.66))
    E.star(s)


WOLF = ramp('#16181f', '#2a2e3a', '#434a5a', '#626b7e', '#8a94a6', '#b6bfcc', '#dfe5ec', '#f8fafc')


def wolfpelt():
    parts = [E.breast(box((-5.6, -1.4, 1.5), (11.2, 6.2, 1.8), 'mantle'), box((-4.2, 4.6, 1.6), (8.4, 2.4, 1.4), 'mantle2'), box((-4.9, -1.9, -2.6), (9.8, 1.6, 5.2), 'ruff'))]
    for q in (-1, 1):
        parts.append(E.breast(box((-2.0, -1.2, -3.3), (4.0, 2.8, 6.8), 'shoulder', mirror=q < 0), at=(q * 5.9, -0.9, 0), rot=[0, 0, q * 7]))
        # the forelegs are tied on the breast
        for i, (a, b) in enumerate((((q * 4.4, 0.6, -2.9), (q * 2.2, 3.6, -3.3)), ((q * 2.2, 3.6, -3.3), (q * 0.4, 5.6, -3.5)))):
            parts.append(E.rod('body', a, b, 2.3 - 0.4 * i, f'leg{i}', over=0.3, hide='chest'))
        parts.append(E.breast(box((-0.9, -0.3, -0.9), (1.8, 2.2, 1.8), 'paw'), *[box((-0.75 + 0.55 * i, 1.7, -0.95), (0.4, 0.9, 0.5), 'nail') for i in range(3)], at=(q * -0.9, 6.0, -3.6 - 0.25 * (q > 0)), rot=[0, 0, q * 22]))
    parts.append(E.breast(*H.coin((0, 4.9), 1.25, -5.0, 0.9, 'brooch')))
    parts.append(E.breast(box((-0.45, 4.45, -5.2), (0.9, 0.9, 0.3), 'stone'), glow=True, anim='pulse'))
    # its head lies on the left shoulder and still looks
    hx, hy, hz = 6.2, -2.6, -1.4
    head = [box((-2.3, -2.6, -2.4), (4.6, 3.8, 4.6), 'skull'), box((-1.3, -0.8, -5.4), (2.6, 2.0, 3.2), 'snout'), box((-0.7, -1.1, -5.7), (1.4, 0.9, 0.8), 'nose'), box((-1.15, 1.0, -5.0), (2.3, 0.7, 2.7), 'jaw'), *[box((q * 0.95 - 0.25, 0.9, -5.3), (0.5, 0.9, 0.5), 'nail') for q in (-1, 1)]]
    parts.append(E.breast(*head, at=(hx, hy, hz), rot=[6, -10, 9]))
    for q in (-1, 1):
        parts.append(E.breast(box((q * 1.5 - 0.8, -3.7, 0.0), (1.6, 1.3, 0.9), 'ear', mirror=q < 0), box((q * 1.6 - 0.45, -4.7, 0.1), (0.9, 1.1, 0.7), 'ear2', mirror=q < 0), at=(hx, hy, hz), rot=[6, -10, 9]))
        parts.append(E.breast(box((q * 1.25 - 0.55, -1.5, -2.55), (1.1, 0.7, 0.3), 'eye'), at=(hx, hy, hz), rot=[6, -10, 9], glow=True))
    # and its tail hangs down the back
    first = len(parts)
    for i, (w, ln) in enumerate(((2.2, 3.4), (2.6, 3.2), (1.9, 3.0))):
        parts.append({'bone': 'body', 'pivot': [-1.4, 5.8 + i * 3.1, 3.2 + 0.25 * i], 'anim': 'dangle', 'rate': 0.8 + 0.2 * i, 'phase': round(0.6 * i, 2), 'hide': 'chest', **({'parent': first + i - 1} if i else {}), 'boxes': [box((-w / 2, -0.2, -w / 2), (w, ln + 0.4, w), f'tail{i}')]})
    return {'slot': 'neck', 'name': 'Wilcza skóra', 'nameEn': 'Wolf pelt', 'density': 4, 'parts': parts}


def paint_wolfpelt(s, t):
    for k_, v, sz, ln in (('mantle', 0.46, 1.5, 1.9), ('mantle2', 0.40, 1.4, 1.8), ('ruff', 0.66, 1.3, 1.5), ('shoulder', 0.56, 1.5, 1.8), ('leg0', 0.52, 1.1, 1.3), ('leg1', 0.58, 1.0, 1.2), ('paw', 0.72, 0.9, 1.0), ('tail0', 0.50, 1.2, 1.5), ('tail1', 0.56, 1.2, 1.5), ('tail2', 0.80, 1.1, 1.3)):
        s.box(k_, all=H.fur(WOLF, v, 980, sz, ln))

    def skull(w, h, f):
        q = H.fur(WOLF, 0.50, 981, 1.0, 1.2)(w, h, f)
        if f == 'front':
            K.fur(q, q.poly([(0, h), (0, h * 0.62), (w * 0.3, h * 0.45), (w / 2, h * 0.7), (w * 0.7, h * 0.45), (w, h * 0.62), (w, h)]), WOLF, 0.78, 3, 0.8, 0.9)
            for x in (w * 0.23, w * 0.77):
                q.put(q.ell(x, 1.5, 0.85, 0.6), '#0b0c11')
        return q
    s.box('skull', all=skull)
    s.box('snout', all=H.fur(WOLF, 0.68, 982, 0.8, 0.8))
    s.box('nose', all=K.plate(DARK, 0.4, 0.34, seed=983, line=0.2, amp=0.7))
    s.box('jaw', all=H.fur(WOLF, 0.74, 984, 0.8, 0.8))
    s.box('nail', all=K.plate(BONE, 0.2, 0.74, seed=985, line=0.3))

    def ear(w, h, f):
        q = H.fur(WOLF, 0.42, 986, 0.7, 0.7)(w, h, f)
        if f == 'front':
            q.fill(q.rect(w * 0.28, 0.25 if w < 1.2 else 0, w * 0.72, h), ramp('#3a1c20', '#6e3a3e', '#a8686a', '#d8a09c'), 0.5, 0.3)
        return q
    s.box('ear', all=ear)
    s.box('ear2', all=ear)
    s.box('eye', all=K.glowing(ramp('#a86a00', '#f0b020', '#ffe070', '#fffbe0'), v=0.72))
    for i in range(3):
        s.box(f'brooch{i}', all=K.plate(STEEL, 0.4, 0.56, seed=987, line=0.45, then=lambda q, f: q.relief(K.ring_band(q, q.w / 2, 0.6, 0.85), GOLD, 0.62, 0.2, line=0.3) if f == 'front' and q.w == q.h else None))
    s.box('stone', all=K.glowing(ramp('#a86a00', '#f0b020', '#ffe070', '#fffbe0'), v=0.66))


def pocketwatch():
    parts = E.necklace([(3.6, -0.3), (3.1, 2.2), (1.5, 4.6), (0.0, 5.6)], 1.0, 0.75, 0.5, 'link', z=-2.9) + E.over_shoulders('chain', 0.8, 0.7, 3.5)
    at = [0, 5.9, -3.2]
    more = dict(anim='dangle', rate=0.7, phase=0.5, hide='chest')
    parts.append({'bone': 'body', 'pivot': at, **more, 'boxes': [box((-0.7, -0.4, -0.35), (1.4, 0.5, 0.5), 'crown'), box((-0.45, 0.0, -0.5), (0.9, 0.9, 0.8), 'crown'), *H.coin((0, 3.5), 2.75, -0.75, 1.3, 'case')]})
    parts.append({'bone': 'body', 'pivot': at, **more, 'glow': True, 'boxes': [box((-2.1, 1.4, -0.95), (4.2, 4.2, 0.2), 'face')]})
    # the lid stands open to the side
    parts.append({'bone': 'body', 'pivot': [2.7, 9.4, -3.5], 'anim': 'dangle', 'rate': 0.7, 'phase': 0.5, 'hide': 'chest', 'rot': [0, 74, 0], 'boxes': H.coin((2.6, 0), 2.6, -0.25, 0.5, 'lid')})
    parts.append(glint('body', (-1.6, 7.8, -4.4), 0.8, 1.2, 0.46, hide='chest'))
    return {'slot': 'neck', 'name': 'Zegarek na łańcuchu', 'nameEn': 'Pocket watch', 'density': 4, 'frames': 12, 'fps': 2, 'parts': parts}


def paint_pocketwatch(s, t):
    for k_ in ('link', 'link2', 'chain', 'chainback'):
        s.box(k_, all=K.plate(BRASS, 0.25, 0.62, seed=991, line=0.45))
    s.box('crown', all=K.plate(BRASS, 0.3, 0.68, seed=992, line=0.4))

    def case(q, f):
        if f == 'back' and q.w > 3 and q.h > 3:
            K.gem_pic(q, q.ell(q.w / 2, q.h / 2, 0.8), RUBY, 0.55)
    for i in range(3):
        s.box(f'case{i}', all=K.plate(BRASS, 0.5, 0.58, seed=993, line=0.45, tex=0.08, then=case))
        s.box(f'lid{i}', all=K.plate(BRASS, 0.5, 0.64, seed=994, line=0.4, tex=0.05))

    def face(w, h, f):
        q = s.pic(w, h, seed=995)
        if f != 'front':
            return q
        c = w / 2
        m = q.ell(c, c, c)
        q.light(m, ramp('#c9a86a', '#f0dcae', '#fff6df', '#ffffff'), 0.62 - 0.14 * np.hypot(q.x - c, q.y - c) / c)
        for i in range(12):
            a = i * math.tau / 12
            r0 = 0.72 if i % 3 else 0.6
            q.put(q.line([(c + c * r0 * math.sin(a), c - c * r0 * math.cos(a)), (c + c * 0.88 * math.sin(a), c - c * 0.88 * math.cos(a))], 0.26 if i % 3 == 0 else 0.16), '#3a2008')
        for a, ln, wd, col in ((math.tau * 0.17, 0.50, 0.34, '#241206'), (math.tau * (0.62 + t / 12), 0.74, 0.26, '#241206'), (math.tau * t, 0.80, 0.16, '#c01a1a')):
            q.put(q.line([(c - 0.3 * math.sin(a), c + 0.3 * math.cos(a)), (c + c * ln * math.sin(a), c - c * ln * math.cos(a))], wd), col)
        q.put(q.ell(c, c, 0.26), '#c01a1a')
        return q
    s.box('face', all=face)
    E.star(s)


SANDAL = ramp('#1c0a06', '#3a160c', '#612814', '#8c4322', '#b4683a', '#d8965e', '#f4c898')
JADE = ramp('#04301c', '#0a5c38', '#1c9058', '#4cc488', '#9cecc0', '#e6fff0')


def bead(at, d, tex):
    """A round bead: three blocks through one another and one between them, none of their sides in one plane."""
    out = []
    for w, h, q in ((d, d - 0.75, d - 1.0), (d - 1.0, d, d - 0.75), (d - 0.75, d - 1.0, d), (d - 0.5, d - 0.5, d - 0.5)):
        out.append(box((round(at[0] - w / 2, 3), round(at[1] - h / 2, 3), round(at[2] - q / 2, 3)), (w, h, q), tex))
    return out


def monkbeads():
    line = [(4.5, -1.0), (4.6, 2.0), (3.4, 5.2), (1.3, 7.4), (0.0, 7.9)]
    pts = np.array(spline(line, n=16))
    seg = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))])
    n, parts = 7, []
    for i in range(n - 1):        # (the last place is the great bead's)
        d = (i + 0.35) / n * seg[-1]
        x, y = (float(np.interp(d, seg, pts[:, c])) for c in (0, 1))
        for q in (1, -1):
            parts.append(E.breast(*bead((q * x, y, -3.0 - 0.17 * (i % 2) - 0.045 * i), 2.25 if i % 2 else 2.0, 'jade' if i == 3 else 'bead')))
    # the great bead in the middle with a tassel under it
    parts.append(E.breast(*bead((0, 8.2, -3.66), 3.25, 'great')))
    parts.append(E.breast(box((-0.55, 7.85, -5.15), (1.1, 1.1, 0.3), 'light'), glow=True, anim='pulse'))
    parts.append({'bone': 'body', 'pivot': [0, 9.8, -3.5], 'anim': 'dangle', 'rate': 0.9, 'phase': 0.3, 'hide': 'chest', 'boxes': [box((-0.5, 0, -0.5), (1.0, 0.8, 1.0), 'knot'), box((-0.7, 0.7, -0.7), (1.4, 0.7, 1.4), 'cap'), box((-0.9, 1.3, -0.9), (1.8, 3.0, 1.8), 'tassel')]})
    # round behind the neck, smaller ones
    for i in range(5):
        a = math.radians(-60 + i * 30)
        parts.append(E.breast(*bead((4.3 * math.sin(a), -0.9 + 0.5 * math.cos(a) + 0.07 * (i % 2), 1.2 + 2.0 * math.cos(a)), 2.0, 'bead')))
    for q in (-1, 1):
        for z in (-1.3, 0.6):
            parts.append(E.breast(*bead((q * (4.6 + 0.06 * (z > 0)), -1.1 + 0.05 * (z > 0), z), 2.0, 'bead')))
    return {'slot': 'neck', 'name': 'Korale mnicha', 'nameEn': 'Monk’s beads', 'density': 4, 'parts': parts}


def wood_bead(mat, seed, v=0.52, ringed=False):
    def face(w, h, f):
        q = K.Pic(w, h, 4, seed=seed)
        u, r = (q.x / w - 0.36) * 1.5, (q.y / h - 0.30) * 1.5
        d = np.hypot(u, r)
        q.fill(q.all, mat, v + 0.34 - 0.46 * d + K.FACE_LIGHT[f] * 0.6 + 0.16 * np.sin((q.y + 0.4 * q.noise(1.2, seed, 2)) * 5.0) * 0.5, 0.3)
        q.fill(d < 0.2, mat, 0.98, 0)
        if ringed and SIDES(f):
            q.fill(np.abs(q.y - h / 2) < 0.18, GOLD, 0.7, 0)
        q.shade(q.edge_all(), 0.72)
        return q
    return face


def paint_monkbeads(s, t):
    s.box('bead', all=wood_bead(SANDAL, 1001))
    s.box('jade', all=wood_bead(JADE, 1002, 0.56))
    s.box('great', all=wood_bead(SANDAL, 1003, 0.58, True))
    s.box('light', all=K.glowing(DAWN, v=0.7))
    s.box('knot', all=K.plate(ramp('#4a0410', '#8c0a1e', '#cc1c30', '#f4505a', '#ff9c98'), 0.3, 0.5, seed=1004, line=0.4))
    s.box('cap', all=K.plate(GOLD, 0.3, 0.64, seed=1005, line=0.4))

    def tassel(w, h, f):
        q = s.pic(w, h, seed=1006)
        i = np.floor(q.x * 4).astype(int)
        r = np.random.RandomState(4).uniform(-0.16, 0.16, 32)[i % 32]
        ln = h - 0.1 - np.random.RandomState(6).uniform(0, 0.7, 32)[i % 32]
        q.fill((q.y < ln) if SIDES(f) else q.all, ramp('#4a0410', '#8c0a1e', '#cc1c30', '#f4505a', '#ff9c98'), 0.52 + r - 0.12 * q.y / h + K.FACE_LIGHT[f], 0.2)
        return q
    s.box('tassel', all=tassel)


# ═════════════════════════════ halos ═════════════════════════════
SUN = ramp('#a84a04', '#e88410', '#ffb42a', '#ffd968', '#fff2b4', '#ffffff')


def halosun():
    b = H.Build()
    c = (0, -7.0, 5.6)
    b.at(c, *H.coin((0, 0), 5.4, -0.5, 1.3, 'disc'), anim='float', rate=0.35)
    b.at(c, *[{**q, 'tex': q['tex'] + '_g', 'inflate': 0.05} for q in H.coin((0, 0), 5.4, -0.5, 1.3, 'disc')], parent=0, glow=True)
    n = 16
    for i in range(n):
        a = i * 360 / n
        long_ = i % 2 == 0
        rad = math.radians(a)
        at = (c[0] + 5.5 * math.sin(rad), c[1] - 5.5 * math.cos(rad), c[2] + 0.1)
        if long_:
            b.at(at, *E.slab('ray', 2.5, 7, 0.8, [(0.0, 7.0), (0.5, 3.4), (1.25, 0.0), (2.0, 3.4), (2.5, 7.0)], (-1.25, -6.8, -0.4)), rot=(0, 0, a), parent=0)
        else:
            b.at(at, *E.slab('wave', 2.5, 5, 0.6, [(0.2, 5.0), (0.1, 3.4), (1.0, 2.2), (0.5, 1.0), (1.7, 0.0), (1.5, 1.2), (2.3, 2.6), (1.9, 3.8), (2.4, 5.0)], (-1.25, -4.8, -0.3)), rot=(0, 0, a), parent=0)
    # a ring of beads round the disc, a light behind all of it
    w = 2 * 6.0 * math.tan(math.pi / 20)
    for i in range(20):
        b.at(c, box((-w / 2, -6.3, 0.55), (w, 0.8, 0.5), 'rim'), rot=(0, 0, i * 18), parent=0)
    b.at((c[0], c[1], c[2] + 0.9), box((-9, -9, 0), (18, 18, 0), 'glowback'), parent=0, glow=True)
    for i, (x, y) in enumerate(((-7.0, -14.0), (8.0, -12.4), (0.4, -18.6))):
        b.add(H.star((x, y, 4.8), i * 1.9, 1.2 + 0.2 * i, 0.5))
    return {'slot': 'halo', 'name': 'Słoneczna', 'nameEn': 'Sun', 'density': 4, 'frames': 6, 'fps': 6, 'parts': b.parts}


def paint_halosun(s, t):
    def disc(w, h, f):
        q = s.pic(w, h, seed=1011)
        if f in ('front', 'back'):
            x, y = q.x - w / 2, q.y - h / 2
            r, a = np.hypot(x, y), np.arctan2(y, x)
            q.fill(q.all, GOLD, 0.58 + 0.16 * np.cos(a * 16) * (r > 3.4) - 0.05 * r + 0.10 * (q.noise(1.4, 3, 2) - 0.5), 0.25)
            for r0 in (2.3, 3.5, 4.9):
                q.relief(np.abs(r - r0) < 0.28, GOLD, 0.72, 0.25, line=0.35)
            run = 0.5 + 0.5 * np.sin(a * 2 - math.tau * t)
            q.light(r < 2.0, SUN, 0.74 - 0.14 * r + 0.14 * run, halo=0.9)
            k_ = (np.abs(r - 2.9) < 0.36) & (np.cos(a * 8) > 0.1)
            q.light(k_, SUN, 0.5 + 0.4 * run, halo=0.5)
        else:
            q.fill(q.all, GOLD, 0.48 + K.FACE_LIGHT[f], 0.2)
        return q
    for i in range(3):
        s.box(f'disc{i}', all=disc)
    for name, h in (('ray', 7), ('wave', 5)):
        p = s.pic(2.5, h, seed=1012)
        m = E.shape_of(name, p)
        side = np.where(p.x < 1.25, 0.16, -0.14) if name == 'ray' else 0.10 * np.sin(p.y * 1.8)
        p.fill(m, GOLD, 0.52 + side + 0.18 * (1 - p.y / h), 0.25)
        p.fill(m & (np.abs(p.x - 1.25) < 0.15) & (name == 'ray'), GOLD, 0.95, 0)
        p.fill(p.edge(m), GOLD, 0.32, 0)
        E.cutout(s, name, p)
    s.box('rim', all=K.plate(GOLD, 0.3, 0.66, seed=1013, line=0.45, then=lambda q, f: q.relief(q.ell(q.w / 2, q.h / 2, 0.3), CARNEL, 0.66, 0.25, line=0.3) if f in ('front', 'back') else None))
    q = s.pic(18, 18, seed=1014)
    x, y = q.x - 9, q.y - 9
    r, a = np.hypot(x, y), np.arctan2(y, x)
    beam = 0.55 + 0.45 * np.cos(a * 16)
    q.light(r < 9, SUN, 0.62, alpha=np.clip(1 - r / (6.6 + 2.3 * beam), 0, 1) ** 0.9 * 0.62)
    s.pane('glowback', q)
    H.shine(s)


VOID = ramp('#000000', '#020106', '#06040f', '#0d0a1c', '#18132e')
ACCRETION = ramp('#4a0c02', '#a82c04', '#f4680c', '#ffa83a', '#ffdf8c', '#fffbe8', '#ffffff')


def haloblackhole():
    b = H.Build()
    y = -15.0
    b.at((0, y, 0), *E.ball((0, 0, 0), 4.4, 'hole'), anim='bob')
    # the ring of light bent round it, standing upright both ways; the disc of glowing gas
    for rot in ((0, 0, 0), (0, 90, 0), (0, 45, 0), (0, 135, 0)):
        b.at((0, y, 0), box((-3.4, -3.4, 0), (6.8, 6.8, 0), 'photon'), rot=rot, anim='bob', glow=True)
    for tilt, size, tex in ((11, 17, 'gas'), (11, 17, 'gas')):
        b.at((0, y + (0.1 if tex == 'gas' else 0), 0), box((-size / 2, 0, -size / 2), (size, 0, size), tex), rot=(tilt, 0, 0), anim='bob', glow=True)
        break
    # stars that fall in
    H.orbit(b, 6, 7.4, y - 0.6, (1.4, 1.1, -1.2), 'star', 5, (0.5, 0.34, 0.42), 1.4)
    for i, (r, k) in enumerate(((9.4, 0.9), (10.4, 0.6), (8.6, 0.7))):
        b.add({'bone': 'head', 'pivot': [0, y + 1.0 - i, r], 'anim': 'orbit', 'phase': round(i * 2.1, 2), 'rate': 0.8 + 0.2 * i, 'scale': k, 'boxes': [box((-0.9, -0.7, -0.8), (1.8, 1.5, 1.6), 'rock'), box((-0.6, -1.2, -0.5), (1.1, 0.7, 1.0), 'rock')]})
    return {'slot': 'halo', 'name': 'Czarna dziura', 'nameEn': 'Black hole', 'density': 4, 'frames': 8, 'fps': 10, 'parts': b.parts}


def paint_haloblackhole(s, t):
    s.box('hole', all=lambda w, h, f: (lambda q: q.fill(q.all, VOID, 0.10 + 0.16 * q.edge_all(), 0))(s.pic(w, h, seed=1021)))
    q = s.pic(6.8, 6.8, seed=1022)
    x, y = q.x - 3.4, q.y - 3.4
    r, a = np.hypot(x, y), np.arctan2(y, x)
    hot = 0.5 + 0.5 * np.sin(a + math.tau * t)
    q.light((r > 2.45) & (r < 3.35), ACCRETION, 0.60 + 0.34 * hot, alpha=np.clip(1 - np.abs(r - 2.72) / 0.55, 0, 1) ** 0.8)
    s.pane('photon', q)
    q = s.pic(17, 17, seed=1023)
    x, y = q.x - 8.5, q.y - 8.5
    r, a = np.hypot(x, y), np.arctan2(y, x)
    swirl = a + 2.6 * np.log(np.maximum(r, 0.5)) - math.tau * t / 2
    arms = 0.5 + 0.5 * np.cos(swirl * 2)
    fine = 0.5 + 0.5 * np.cos(swirl * 8 + 3 * q.noise(2.4, 3, 2))
    m = (r > 2.7) & (r < 8.4)
    v = 0.98 - (r - 2.7) / 5.9 * 0.74 + 0.22 * (arms - 0.5) + 0.14 * (fine - 0.5)
    q.light(m, ACCRETION, np.clip(v, 0.05, 0.99), alpha=np.clip((8.4 - r) / 4.2, 0, 1) ** 0.8 * np.clip(0.50 + 0.42 * arms + 0.16 * fine, 0, 1))
    s.pane('gas', q)
    s.box('rock', all=rock(ramp('#14101e', '#272038', '#40365a', '#5e5280', '#8678ac'), 0.5, 1024, None))
    H.shine(s, mat=ramp('#ffb04a', '#ffe6b0', '#ffffff'))


BLOSSOM = ramp('#b03a6a', '#dc6a94', '#f898b8', '#ffc0d4', '#ffe0ea', '#fff6fa')
BARK = ramp('#170c0a', '#2e1a14', '#4a2c20', '#6c4430', '#926046', '#bd8664')


def blossom_pic(p, cx, cy, r, seed=0, v=0.0):
    """A cherry blossom: five notched petals, a dark heart, golden stamens."""
    for i in range(5):
        a = seed * 0.7 + i * math.tau / 5
        u = [(0.0, 0.0), (0.38, 0.34), (0.44, 0.74), (0.20, 1.0), (0.0, 0.86), (-0.20, 1.0), (-0.44, 0.74), (-0.38, 0.34)]
        pts = [(cx + r * (x * math.cos(a) - y * math.sin(a)), cy + r * (x * math.sin(a) + y * math.cos(a))) for x, y in u]
        m = p.poly(pts)
        d = np.hypot(p.x - cx, p.y - cy) / r
        p.fill(m, BLOSSOM, 0.44 + 0.46 * d + v + 0.10 * (i % 2), 0.15)
        p.fill(p.edge(m), BLOSSOM, 0.46 + 0.2 * d, 0)
    p.fill(p.ell(cx, cy, r * 0.20), ramp('#7a1038', '#b0285a'), 0.5, 0)
    for i in range(5):
        a = seed * 0.7 + (i + 0.5) * math.tau / 5
        p.put(p.ell(cx + r * 0.34 * math.sin(a), cy + r * 0.34 * math.cos(a), 0.14), '#ffd868')


def halosakura():
    b = H.Build()
    y, n = -13.2, 14
    w = H.seg(5.3, n)
    r_ = np.random.RandomState(5)
    thick = [1.25 + 0.5 * math.sin(i * 2.1) * 0.6 for i in range(n)]
    on = H.halo_ring(b, y, 0.55, n, lambda i: [box((-w / 2, -thick[i] / 2 + 0.35 * math.sin(i * 1.7), 5.0 - thick[i] / 2), (w, thick[i], thick[i]), f'bark{i % 3}')])
    for i, a in enumerate((12, 58, 96, 147, 190, 231, 276, 322)):
        up = (i % 3) * 0.8
        # a twig, a bunch of blossoms at its end
        H.on_ring(b, on, y, 5.2, a, box((-0.35, -2.4 - up, -0.35), (0.7, 2.6 + up, 0.7), 'twig'), tilt=-26 + 18 * (i % 3))
        for j in range(3):
            da, dy, out, size = (j - 1) * 11 + r_.uniform(-3, 3), -2.6 - up - 0.9 * (j == 1) + r_.uniform(-0.3, 0.3), 5.8 + 0.7 * (j == 1) + r_.uniform(-0.3, 0.3), 3.2 if j == 1 else 2.6
            H.on_ring(b, on, y + dy, out, a + da, box((-size / 2, -size / 2, 0), (size, size, 0), f'flower{j % 2}'), tilt=14 + 16 * (j % 2))
            H.on_ring(b, on, y + dy, out - 0.35, a + da, box((-0.55, -0.55, -0.5), (1.1, 1.1, 0.8), 'bud'), tilt=-20)
        if i % 2:
            H.on_ring(b, on, y + 0.5, 5.4, a + 20, box((-1.0, 0, 0), (2.0, 2.6, 0), 'leaf'), tilt=18)
    # petals that the wind takes
    H.orbit(b, 7, 7.6, y + 1.4, (0.7, 0.55, -0.6), 'petal', 2.5, (1.0, 0.8, 0.9), 2.2)
    for p in b.parts[-7:]:
        p['glow'] = False
    H.under_light(b, y, 15, 1.4)
    return {'slot': 'halo', 'name': 'Kwiaty wiśni', 'nameEn': 'Cherry blossom', 'density': 4, 'parts': b.parts}


def paint_halosakura(s, t):
    for i in range(3):
        s.box(f'bark{i}', all=lambda w, h, f, i=i: (lambda q: q.fill(q.all, BARK, 0.48 + K.FACE_LIGHT[f] + 0.34 * (q.noise(0.7, i, 2, sx=3.0) - 0.5), 0.35))(s.pic(w, h, seed=1031 + i)))
    s.box('twig', all=K.plate(BARK, 0.25, 0.44, seed=1034, line=0.3, sy=3))
    s.box('bud', all=K.plate(BLOSSOM, 0.3, 0.52, seed=1035, line=0.15))
    for j in range(2):
        for key in [k for k in s.areas if k.split('~')[0] == f'flower{j}']:
            w, h, _ = s.areas[key]['size']
            q = s.pic(w, h, seed=1036 + j)
            blossom_pic(q, w / 2, h / 2, w / 2 - 0.02, j + 1, 0.04 * j)
            s.pane(key, q)
    q = s.pic(2, 2.6, seed=1038)
    m = q.poly([(1.0, 0), (1.9, 1.1), (1.0, 2.6), (0.1, 1.1)])
    LEAF_ = ramp('#0c3a16', '#1c6a2a', '#3c9c40', '#7cc862', '#c4f09a')
    q.fill(m, LEAF_, 0.56 + 0.2 * (q.x < 1) - 0.1 * q.y / 2.6, 0.2)
    q.fill(m & (np.abs(q.x - 1) < 0.15), LEAF_, 0.9, 0)
    s.pane('leaf', q)
    q = s.pic(2.5, 2.5, seed=1039)
    m = q.poly([(1.25, 0.2), (2.2, 1.0), (1.9, 2.1), (1.25, 1.8), (0.6, 2.1), (0.3, 1.0)])
    q.fill(m, BLOSSOM, 0.62 + 0.2 * (q.y / 2.5), 0.2)
    q.fill(q.edge(m), BLOSSOM, 0.46, 0)
    s.cross('petal', q)
    H.paint_light(s, BLOSSOM, strong=0.42)


PIXELS = {
    'heart': ('.##.##.', '#hh#h##', '#h#####', '#######', '.#####.', '..###..', '...#...'),
    'coin': ('..###..', '.#hhh#.', '#h#.##d', '#h#.##d', '#h#.##d', '.#h##d.', '..ddd..'),
    'star': ('...#...', '...h...', '##hh###', '.#h###.', '..###d.', '.##.#d.', '.#...d.'),
    'gem': ('.#####.', '#hh#h##', '#######', '.##h##d', '..###d.', '...#d..', '...d...')}
PIXEL_MAT = {'heart': ('#e81e3c', '#ff8a9a', '#8c0a20'), 'coin': ('#f4b41e', '#fff0a0', '#a8640a'), 'star': ('#ffd83a', '#fffbd0', '#c07a10'), 'gem': ('#28b8f0', '#c8f6ff', '#0a5a9c')}


def halopixel():
    b = H.Build()
    y = -14.6
    on = H.halo_ring(b, y + 3.0, 0.9, 8, [box((-0.6, -0.5, 5.6), (1.2, 1.0, 1.0), 'dot')], a0=22.5)
    for i in range(8):
        name = ('heart', 'coin', 'star', 'gem')[i % 4]
        cells = np.array([[c != '.' for c in row] for row in PIXELS[name]])
        E.NOW[0] = 'halopixel'
        H.on_ring(b, on, y, 6.4, i * 45, *E.slab(name, 5.25, 5.25, 1.1, None, (-2.625, -2.625, -0.55), step=0.75, cells=cells), tilt=-6)
    for i in range(6):
        b.add({'bone': 'head', 'pivot': [0, round(y + 3.4 - 1.5 * (i % 4), 2), 8.2], 'anim': 'orbit', 'glow': True, 'phase': round(i * 1.05, 3), 'rate': -0.9 if i % 2 else 1.1, 'boxes': [box((-0.4, -0.4, -0.4), (0.8, 0.8, 0.8), f'bit{i % 3}')]})
    H.under_light(b, y + 2.4, 15, 1.4)
    return {'slot': 'halo', 'name': 'Pikselowa', 'nameEn': 'Pixel', 'density': 4, 'parts': b.parts}


def paint_halopixel(s, t):
    for name, rows in PIXELS.items():
        main_, hi, lo = PIXEL_MAT[name]
        p = s.pic(5.25, 5.25, seed=1041)
        for j, row in enumerate(rows):
            for i, c in enumerate(row):
                if c == '.':
                    continue
                m = p.rect(i * 0.75, j * 0.75, (i + 1) * 0.75, (j + 1) * 0.75)
                p.put(m, {'#': main_, 'h': hi, 'd': lo}[c])
        E.cutout(s, name, p, deepen=0.66)
    s.box('dot', all=lambda w, h, f: (lambda q: (q.put(q.all, {'top': '#ffffff', 'bottom': '#8a90a6'}.get(f, '#d8dcea')), q)[1])(s.pic(w, h)))
    for i, col in enumerate(('#ff4a6a', '#ffd83a', '#4ad0ff')):
        s.box(f'bit{i}', all=K.glowing(ramp(col, col, '#ffffff'), v=0.5, core=True))
    H.paint_light(s, ramp('#7a5cff', '#c0a8ff', '#ffffff'), strong=0.36)


# ═════════════════════════════ wings ═════════════════════════════
def fan(p, along, n, angles, lengths, width, mat, o=(0, 0), phase=0.0, **kw):
    """Feathers along a line (its root first), the outermost under the next one; angles (0 – outwards, 90 – down) and lengths: at the root, at the tip."""
    for i in range(n - 1, -1, -1):
        f = (i + 0.5) / n
        x, y = W.curve(along, f)
        a = math.radians(angles[0] + (angles[1] - angles[0]) * f)
        ln = lengths[0] + (lengths[1] - lengths[0]) * f
        K.feather(p, (x + o[0], y + o[1]), (x + o[0] + ln * math.cos(a), y + o[1] + ln * math.sin(a)), width, mat, phase=phase + i * 0.11, **kw)


# ───────────────────────────── Demoniczne: black bones, a skin that is burning away ─────────────────────────────
CHAR = ramp('#060305', '#10080a', '#1e0e10', '#331518', '#4f1d1e', '#742a26', '#a04234')
DEMON = (0, 8, 16, 24, 33)


def demonwings():
    w = Wing(33, 46, -20, DEMON[1:-1])
    w.layer('w')
    w.layer('w', inflate=0.05, glow=True)
    W.arm(w, [(0.0, 1.6, 3.2), (8.0, -7.0, 2.8), (16.0, -15.0, 2.6)])
    wrist, elbow = (16.0, -15.0), (8.0, -7.0)
    for i, (a, b, c, th) in enumerate(((wrist, (24.4, -15.4), (32.2, -8.6), 1.7), (wrist, (23.6, -4.4), (28.8, 9.4), 1.5), (wrist, (18.6, 2.0), (20.8, 19.0), 1.5), (wrist, (11.6, 4.6), (11.2, 23.0), 1.4))):
        W.stick(w, a, b, th, f'finger{i}', z=0.05 * i)
        W.stick(w, b, c, th - 0.5, f'tip{i}')
        deg = math.degrees(math.atan2(c[1] - b[1], c[0] - b[0])) + 90
        w.more.append((*c, 0, spike('body', (0, 0, 0), 3.0, 1.2, 'claw', steps=2)['boxes'], (0, 0, deg), None, {}))
    W.stick(w, elbow, (3.2, 15.0), 1.3, 'finger4')
    for x, y, r in ((*elbow, 3.5), (*wrist, 3.9), (24.4, -15.4, 2.4)):
        w.on(x, y, 0, box((-r / 2, -r / 2, -r / 2), (r, r, r), f'knuckle{r}'), rot=(0, 0, 45))
    # a crest of thorns along the top, the longest at the wrist
    for x, y, ln, th, deg in ((16.2, -16.6, 8.6, 2.1, 22), (13.4, -14.4, 5.6, 1.6, -20), (19.6, -16.4, 5.0, 1.4, 40), (10.4, -10.6, 4.4, 1.4, -28), (7.2, -8.4, 5.2, 1.6, -34), (4.2, -4.0, 3.8, 1.3, -38), (25.0, -16.4, 4.2, 1.3, 48)):
        w.more.append((x, y, 0, spike('body', (0, 0, 0), ln, th, 'thorn')['boxes'], (0, 0, deg), None, {}))
    # chains it once tore
    for i, (x, y, n) in enumerate(((7.6, -5.0, 6), (15.0, -12.8, 4))):
        w.on(x, y, 1.3, *[box((-0.55 if j % 2 else -0.3, 0.9 * j, -0.3 if j % 2 else -0.55), (1.1 if j % 2 else 0.6, 1.2, 0.6 if j % 2 else 1.1), 'chain') for j in range(n)], anim='dangle', rate=1.3, phase=round(i * 2.2, 2))
    w.on(1.0, 1.4, 0, box((-2.0, -2.0, -2.0), (4.0, 4.0, 4.0), 'root'), rot=(0, 0, 45))
    w.on(1.0, 1.4, 0, box((-1.1, -1.1, -2.3), (2.2, 2.2, 4.6), 'ember'), rot=(0, 0, 45), glow=True, anim='pulse')
    for i, (x, y, k_) in enumerate(((16.0, -16.6, 0.9), (8.0, -8.4, 0.8), (24.4, -16.4, 0.6))):
        w.on(x, y, 0.9, box((-2.5, -7, 0), (5, 7, 0), 'flame'), box((0, -7, -2.5), (0, 7, 5), 'flameside'), scale=k_, anim='flicker', glow=True, phase=round(i * 1.7, 2))
    return {'slot': 'wings', 'name': 'Demoniczne', 'nameEn': 'Demonic', 'density': 4, 'frames': 6, 'fps': 7, 'parts': w.parts(),
            'wing': {'rest': 25, 'spread': 5, 'idle': 4.5, 'beat': 34, 'tempo': 0.76, 'lag': 0.66, 'curl': 1.35, 'lift': 0.66, 'shape': 1, 'shiver': 0, 'tuck': 31}}


def paint_demonwings(s, t):
    p = s.pic(33, 46, seed=1101)
    o = 20
    w, e = (16.0, o - 15.0), (8.0, o - 7.0)
    fingers = [[w, (24.4, o - 15.4), (32.4, o - 8.2)], [w, (23.6, o - 4.4), (29.0, o + 10.2)], [w, (18.6, o + 2.0), (21.0, o + 20.2)], [w, (11.6, o + 4.6), (11.2, o + 24.4)], [e, (5.4, o + 4.0), (3.0, o + 16.4)]]
    whole = W.membrane(p, fingers, [0.24, 0.22, 0.24, 0.26], CHAR, 7, v=0.44, fold=0.20, line=0.5)
    near = np.zeros(whole.shape, bool)
    for f in fingers:
        near |= p.line(spline(f, n=8), 2.6, 1.2)
    # where the skin has burnt away: holes with glowing rims, more of them towards the hem; the rim runs with light
    far = np.clip((np.hypot(p.x - w[0], p.y - w[1]) - 9) / 22, 0, 1)
    n = p.noise(4.2, 11, 3) + 0.16 * far - 0.07
    run = 0.5 + 0.5 * np.sin(math.tau * (t + p.noise(4.5, 5, 1) * 2))
    hole = whole & ~near & (n > 0.655)
    hot = whole & ~hole & (n > 0.56) & ~near
    f = np.clip((n - 0.56) / 0.095, 0, 1)
    p.light(hot, LAVA, 0.10 + 0.72 * f ** 1.3 + 0.14 * run * f, alpha=np.clip(f * 1.5, 0, 1), halo=0.5)
    p.cut(hole)
    inner = p.shrink(whole, 2)
    hem = whole & ~inner & ~near & ~hole & (far > 0.2)
    p.light(hem, LAVA, 0.34 + 0.52 * run, halo=0.7)
    K.cracks(p, whole & ~hole & ~hot & (far < 0.9), 60, 9, FIRE, t, 0.10, halo=0.0)
    s.wing('w', p, DEMON)
    bone = lambda v, seed: K.plate(DARK, bevel=0.5, v=v, seed=seed, line=0.5, tex=0.16, sy=1.5)  # noqa: E731
    for i in range(2):
        s.box(f'arm{i}', all=rock(BASALT, 0.42, 1102 + i, LAVA, t, 6, 0.14))
    for i in range(5):
        s.box(f'finger{i}', all=bone(0.44, 1110 + i))
        if i < 4:
            s.box(f'tip{i}', all=bone(0.52, 1120 + i))
    for r in (3.5, 3.9, 2.4):
        s.box(f'knuckle{r}', all=rock(BASALT, 0.56, 1130, LAVA, t, 3, 0.13))
    for i in range(3):
        s.box(f'thorn{i}', all=K.plate(BASALT, bevel=0.4, v=0.42 + 0.20 * i, seed=1131, line=0.4, sy=3.0))
        if i < 2:
            s.box(f'claw{i}', all=K.plate(DARK, bevel=0.3, v=0.5 + 0.2 * i, seed=1132, line=0.4))
    s.box('chain', all=K.plate(STEEL, 0.2, 0.40, seed=1133, line=0.5))
    s.box('root', all=rock(BASALT, 0.5, 1134, None))
    s.box('ember', all=K.glowing(LAVA, v=0.62, t=t))
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), FIRE, 5, t))


# ───────────────────────────── Serafina: six wings full of eyes, as in the old books ─────────────────────────────
SERA2 = ramp('#7c4c14', '#b07c2c', '#dcaa4e', '#f4d284', '#ffeaba', '#fff8e4', '#ffffff')
SERA3 = ramp('#7a1e14', '#b4401e', '#e46e30', '#ff9e50', '#ffcb8c', '#ffeccc', '#fffaf0')
SIX = (0, 7, 14, 22, 32)
SIX_ARMS = (((0.4, -1.0), (6.0, -9.6), (11.6, -16.4), (17.0, -20.4), (21.6, -21.4)), ((0.4, 1.2), (6.6, -1.6), (12.8, -3.0), (18.4, -2.8), (22.4, -1.4)), ((0.4, 3.4), (4.6, 8.0), (7.6, 12.6), (9.6, 16.6)))


def seraphwings():
    w = Wing(32, 55, -28, SIX[1:-1])
    w.layer('w')
    w.layer('w', inflate=0.05, glow=True)
    w.layer('c', depth=1.6, top=-28, height=50)
    for i, (line, th) in enumerate(zip(SIX_ARMS, (1.8, 2.0, 1.7))):
        W.arm(w, [(x, y, round(th * (1 - 0.1 * j), 2)) for j, (x, y) in enumerate(line)], f'arm{i}_')
    # the eyes: a golden lid, an iris of light – they look about
    for i, (x, y, k_, deg) in enumerate(((6.0, -8.2, 1.0, -54), (11.8, -15.0, 1.1, -44), (17.2, -18.9, 0.9, -16), (6.8, -0.4, 1.0, -14), (12.9, -1.7, 1.15, 0), (18.4, -1.5, 0.9, 14), (4.9, 9.4, 0.9, 54), (8.0, 14.0, 0.8, 60))):
        w.on(x, y, 0, box((-1.7, -1.05, -1.1), (3.4, 2.1, 2.2), 'lid'), scale=k_, rot=(0, 0, deg))
        w.on(x, y, 0, box((-0.95, -0.65, -1.3), (1.9, 1.3, 2.6), 'iris'), scale=k_, rot=(0, 0, deg), glow=True, anim='pulse', phase=round(i * 0.8, 2))
    w.on(0.9, 1.2, 0, box((-2.0, -2.0, -1.5), (4.0, 4.0, 3.0), 'root'), rot=(0, 0, 45))
    w.on(0.9, 1.2, 0, box((-1.1, -1.1, -1.85), (2.2, 2.2, 3.7), 'iris'), rot=(0, 0, 45), glow=True, anim='pulse')
    for i, (x, y, k_) in enumerate(((29.6, -22.6, 0.55), (28.0, 2.6, 0.5), (13.0, 23.0, 0.5), (22.0, -15.0, 0.42), (16.0, 8.0, 0.4))):
        w.on(x, y, 0.4, box((-3.5, -3.5, 0), (7, 7, 0), 'star'), box((0, -3.5, -3.5), (0, 7, 7), 'starside'), scale=k_, anim='glint', glow=True, phase=round(i * 1.4, 2), rate=1.2)
    return {'slot': 'wings', 'name': 'Serafina', 'nameEn': 'Seraph', 'density': 4, 'frames': 6, 'fps': 6, 'parts': w.parts(),
            'wing': {'rest': 20, 'spread': 3, 'idle': 4, 'beat': 27, 'tempo': 0.7, 'lag': 0.6, 'curl': 1.2, 'lift': 0.56, 'shape': 1, 'shiver': 0, 'tuck': 30}}


def paint_seraphwings(s, t):
    p = s.pic(32, 55, seed=1141)
    c = s.pic(32, 50, seed=1142)
    lines = [spline([(x, y + 28) for x, y in a], n=12) for a in SIX_ARMS]
    for i, mat, n, ang, ln, wd in ((2, SERA3, 9, (118, 62), (8.6, 11.0), 3.5), (1, SERA2, 11, (96, 22), (9.4, 10.2), 3.8), (0, IVORY, 12, (82, -12), (9.0, 10.4), 3.8)):
        fan(p, lines[i], n, ang, ln, wd, mat, bend=-0.08, v0=0.94, v1=0.46, line=0.6, lit=DAWN, t=t, phase=i * 0.3, tipglow=0.30, barbs=0.10, drop=0.62)
        for r, (m, off, l2, w2) in enumerate(((n + 1, 1.2, 0.56, 3.0), (n + 3, 0.2, 0.34, 2.5))):
            fan(c, lines[i], m, ang, (ln[0] * l2, ln[1] * l2 * 0.9), w2, mat, o=(0.1, off - 0.7), v0=0.98, v1=0.74, line=0.30, barbs=0.04, blunt=0.5, drop=0.22, shaft='#ffd98a')
    s.wing('w', p, SIX)
    s.wing('c', c, SIX)
    gold = K.plate(GOLD, bevel=0.5, v=0.62, seed=1143, tex=0.06, line=0.35)
    for i, a in enumerate(SIX_ARMS):
        for j in range(len(a) - 1):
            s.box(f'arm{i}_{j}', all=gold)
    s.box('lid', all=lambda w, h, f: (lambda q: (q.put(q.ell(w / 2, h / 2, w * 0.40, h * 0.36), '#1c0f06') if f in ('front', 'back') else None, q)[1])(gold(w, h, f)))
    EYE = ramp('#0a4a9c', '#1c8ae0', '#6cd0ff', '#d4f6ff', '#ffffff')

    def iris(w, h, f):
        q = s.pic(w, h, seed=1144)
        if f in ('front', 'back'):
            r = np.hypot((q.x - w / 2) / (w / 2), (q.y - h / 2) / (h / 2))
            q.light(r < 1, EYE, 0.95 - 0.7 * r, halo=0.7)
            q.put(q.ell(w / 2, h / 2, w * 0.14, h * 0.24), '#04122c')
        return q
    s.box('iris', all=iris)
    s.box('root', all=gold)
    s.cross('star', K.star_pic(K.Pic(7, 7, 4), 3.5, 3.5, 3.3, DAWN))


# ───────────────────────────── Izydy: rows of inlaid stone set in gold ─────────────────────────────
ISIS = (0, 8, 16, 24, 33)
ISIS_ARM = ((0.0, 1.6), (8.0, -3.6), (16.0, -6.8), (24.0, -7.4), (31.0, -5.0))


def isiswings():
    w = Wing(33, 36, -12, ISIS[1:-1])
    w.layer('w', depth=0.5)
    w.layer('w', depth=0.5, inflate=0.05, glow=True)
    w.layer('c', depth=1.5, top=-12, height=24)
    W.arm(w, [(x, y, th) for (x, y), th in zip(ISIS_ARM, (2.8, 2.6, 2.3, 1.9, 1.4))])
    # bands of lapis round the arm, a sun at the shoulder, a falcon's eye further out
    for i in range(4):
        (x, y), (x2, y2) = ISIS_ARM[i], ISIS_ARM[i + 1]
        deg = math.degrees(math.atan2(y2 - y, x2 - x))
        for f in (0.3, 0.72):
            th = 3.3 - 0.45 * i
            w.on(x + (x2 - x) * f, y + (y2 - y) * f, 0, box((-0.55, -th / 2, -th / 2), (1.1, th, th), f'band{i % 2}'), rot=(0, 0, deg))
    w.on(2.2, -0.4, 0, *H.coin((0, 0), 3.0, -1.5, 3.0, 'sun'))
    w.on(2.2, -0.4, 0, box((-1.5, -1.5, -1.8), (3.0, 3.0, 3.6), 'core'), glow=True, anim='pulse')
    for i, (x, y) in enumerate(((16.0, -7.0), (24.0, -7.6))):
        w.on(x, y, 0, *H.coin((0, 0), 1.9 - 0.3 * i, -1.5, 3.0, 'boss'))
        w.on(x, y, 0, box((-0.7, -0.7, -1.75), (1.4, 1.4, 3.5), 'core2'), glow=True, anim='pulse', phase=1.0 + i)
    for i, (x, y, k_) in enumerate(((29.0, 3.0, 0.5), (20.0, 12.0, 0.45), (9.0, 17.0, 0.5))):
        w.on(x, y, 0.6, box((-3.5, -3.5, 0), (7, 7, 0), 'star'), box((0, -3.5, -3.5), (0, 7, 7), 'starside'), scale=k_, anim='glint', glow=True, phase=round(i * 1.9, 2), rate=1.2)
    return {'slot': 'wings', 'name': 'Izydy', 'nameEn': 'Isis', 'density': 4, 'frames': 6, 'fps': 6, 'parts': w.parts(),
            'wing': {'rest': 20, 'spread': 3, 'idle': 4, 'beat': 28, 'tempo': 0.74, 'lag': 0.55, 'curl': 1.15, 'lift': 0.55, 'shape': 1, 'shiver': 0, 'tuck': 30}}


def quill(p, base, tip, width, mat, band, t=0.0, phase=0.0, lit=None):
    """A feather cut from stone and set in gold: a long bar with a round end, a band of another stone before its end."""
    bx, by = base
    ln = math.hypot(tip[0] - bx, tip[1] - by)
    ux, uy = (tip[0] - bx) / ln, (tip[1] - by) / ln
    s_ = (p.x - bx) * ux + (p.y - by) * uy
    d = -(p.x - bx) * uy + (p.y - by) * ux
    half = width / 2 * np.clip(0.62 + 0.38 * s_ / ln, 0.5, 1)
    end = ln - half
    m = (s_ > 0) & (np.where(s_ > end, np.hypot(s_ - end, d), np.abs(d)) < half)
    p.shade((p.shift(m, 1, 1) | p.shift(m, 0, 1)) & ~m & (p.a > 0), 0.45)
    p.fill(m, GOLD, 0.62 - 0.2 * (d > 0), 0.2)
    inner = m & (np.where(s_ > end, np.hypot(s_ - end, d), np.abs(d)) < half - 0.34)
    v = 0.56 + 0.16 * (d < 0) - 0.10 * (d > 0) + 0.10 * np.sin(s_ * 2.2) + 0.12 * (s_ / ln)
    p.fill(inner, mat, v, 0.25)
    b0, b1 = ln * 0.74, ln * 0.90
    p.fill(inner & (s_ > b0) & (s_ < b1), band, 0.60 + 0.16 * (d < 0), 0.2)
    p.fill(inner & ((np.abs(s_ - b0) < 0.17) | (np.abs(s_ - b1) < 0.17)), GOLD, 0.78, 0)
    p.fill(inner & (np.abs(d) < 0.14) & (s_ < b0), GOLD, 0.74, 0)
    if lit is not None:
        run = np.clip(np.sin(math.tau * (t - s_ / ln * 0.8 + phase)), 0, 1) ** 2
        p.light(inner & (s_ > b1), lit, 0.30 + 0.6 * run, halo=0.35)
    return m


def paint_isiswings(s, t):
    p = s.pic(33, 36, seed=1151)
    c = s.pic(33, 24, seed=1152)
    line = spline([(x, y + 12) for x, y in ISIS_ARM], n=12)

    def row(q, n, ang, ln, wd, mats, bands, off, lit=None):
        for i in range(n - 1, -1, -1):
            f = (i + 0.5) / n
            x, y = W.curve(line, f)
            a = math.radians(ang[0] + (ang[1] - ang[0]) * f ** 1.3)
            k_ = ln[0] + (ln[1] - ln[0]) * f
            quill(q, (x, y + off), (x + k_ * math.cos(a), y + off + k_ * math.sin(a)), wd, mats[i % len(mats)], bands[i % len(bands)], t, i * 0.09, lit)
    row(p, 15, (97, 30), (19.6, 7.8), 3.0, (LAPIS, TURQ), (CARNEL,), 0.0, TEAL)
    row(c, 16, (96, 40), (11.4, 5.2), 2.7, (TURQ, LAPIS), (GOLD, CARNEL), 0.0)
    row(c, 18, (95, 52), (5.8, 3.4), 2.3, (CARNEL, LAPIS), (TURQ,), 0.0)
    s.wing('w', p, ISIS)
    s.wing('c', c, ISIS)
    for i in range(4):
        s.box(f'arm{i}', all=K.plate(GOLD, 0.5, 0.62, seed=1153 + i, line=0.35, tex=0.06))
    s.box('band0', all=K.plate(LAPIS, 0.3, 0.56, seed=1157, line=0.45))
    s.box('band1', all=K.plate(CARNEL, 0.3, 0.56, seed=1158, line=0.45))
    for i in range(3):
        s.box(f'sun{i}', all=K.plate(GOLD, 0.5, 0.64, seed=1159, line=0.4, then=lambda q, f: q.relief(K.ring_band(q, q.w / 2, 1.7, 2.3), LAPIS, 0.56, 0.3, line=0.4) if f in ('front', 'back') and q.w > 4 and q.h > 4 and q.w == q.h else None))
        s.box(f'boss{i}', all=K.plate(GOLD, 0.4, 0.62, seed=1160, line=0.4))
    s.box('core', all=K.glowing(CARNEL, v=0.66, t=t))
    s.box('core2', all=K.glowing(TEAL, v=0.62, t=t))
    s.cross('star', K.star_pic(K.Pic(7, 7, 4), 3.5, 3.5, 3.3, DAWN))


# ───────────────────────────── Skrzydła wynalazcy: wood, canvas and brass from an old notebook ─────────────────────────────
WOOD = ramp('#1c0e06', '#3a1e0c', '#5c3314', '#824d20', '#aa6c34', '#cf9454', '#edc088')
CANVAS = ramp('#4a3824', '#76603e', '#a48a5e', '#cbb284', '#e6d3a8', '#f6e9c8', '#fffaea')
STEAM = (0, 8, 16, 24, 33)


def steamwings():
    w = Wing(33, 38, -15, STEAM[1:-1])
    w.layer('w')
    w.layer('w', inflate=0.05, glow=True)
    joints = [(0.0, 1.0, 2.6), (8.0, -5.6, 2.4), (16.0, -9.6, 2.2), (24.0, -9.0, 1.8), (31.8, -4.6, 1.2)]
    W.arm(w, joints)
    # ribs with brass shoes; ropes from a mast
    for i, (a, b, th) in enumerate((((24.0, -9.0), (29.4, 6.0), 1.0), ((16.0, -9.6), (22.6, 13.8), 1.1), ((16.0, -9.6), (14.4, 19.0), 1.1), ((8.0, -5.6), (7.2, 20.4), 1.1), ((1.0, 1.0), (1.6, 15.6), 1.0))):
        W.stick(w, a, b, th, f'rib{i}', z=0.04 * i)
        w.on(*b, 0, box((-0.8, -0.9, -0.8), (1.6, 1.8, 1.6), 'shoe'), rot=(0, 0, math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])) - 90))
    w.on(8.0, -5.6, 0, box((-0.5, -9.0, -0.5), (1.0, 9.0, 1.0), 'mast'), box((-0.9, -9.8, -0.9), (1.8, 1.1, 1.8), 'shoe'), rot=(0, 0, -12), piece=0)
    for (x2, y2) in ((16.0, -9.8), (24.0, -9.2)):
        W.stick(w, (6.3, -14.0), (x2, y2), 0.3, 'rope', z=0.3, piece=0)
    # a copper pipe along the arm that steams at the elbow
    for i in range(3):
        (x, y, _), (x2, y2, _) = joints[i], joints[i + 1]
        W.stick(w, (x + 0.4, y - 1.9 + 0.2 * i), (x2 + 0.4, y2 - 1.7 + 0.2 * i), 0.9, 'pipe', z=0.9)
    w.on(12.0, -9.0, 0.9, box((-0.9, -2.6, -0.9), (1.8, 2.8, 1.8), 'stack'), box((-1.2, -3.1, -1.2), (2.4, 0.7, 2.4), 'shoe'))
    w.on(12.0, -12.0, 0.9, box((-2.0, -4.6, 0), (4, 4.8, 0), 'steam'), box((0, -4.6, -2.0), (0, 4.8, 4), 'steamside'), anim='flicker', glow=True, phase=0.6)
    # the works: wheels that turn at every joint
    for x, y, r, k_, tex, rate in ((8.0, -5.6, 3.25, 1.0, 'wheel', 0.8), (11.6, -2.4, 2.25, 1.0, 'wheel2', -1.2), (16.0, -9.6, 2.75, 1.0, 'wheel3', 0.9), (24.0, -9.0, 2.25, 1.0, 'wheel2', -1.2)):
        w.on(x, y, 0, *cog(tex, r, {'wheel': 10, 'wheel2': 8, 'wheel3': 9}[tex], 2.9), anim='turn', rate=rate)
        w.on(x, y, 0, box((-0.75, -0.75, -1.85), (1.5, 1.5, 3.7), 'hub'))
    # a lamp at the tip, a little propeller under the arm
    w.on(31.6, -4.8, 0, box((-0.9, -0.6, -0.9), (1.8, 2.4, 1.8), 'lamp'), glow=True, anim='pulse')
    w.on(31.6, -4.8, 0, box((-1.15, -1.3, -1.15), (2.3, 0.8, 2.3), 'shoe'), box((-1.15, 1.7, -1.15), (2.3, 0.6, 2.3), 'shoe'))
    w.on(19.8, -8.6, 1.5, box((-3.6, -0.55, 0.3), (7.2, 1.1, 0.35), 'blade'), box((-0.55, -3.6, 0.3), (1.1, 7.2, 0.35), 'bladeup'), anim='turn', rate=7)
    w.on(19.8, -8.6, 1.5, box((-0.7, -0.7, -0.4), (1.4, 1.4, 1.5), 'hub'))
    w.on(1.0, 0.8, 0, box((-1.9, -1.9, -1.8), (3.8, 3.8, 3.6), 'root'), rot=(0, 0, 45))
    return {'slot': 'wings', 'name': 'Wynalazcy', 'nameEn': 'Inventor’s', 'density': 4, 'frames': 6, 'fps': 7, 'parts': w.parts(),
            'wing': {'rest': 21, 'spread': 3, 'idle': 3.5, 'beat': 28, 'tempo': 0.88, 'lag': 0.45, 'curl': 1.05, 'lift': 0.5, 'shape': 1, 'shiver': 0.12, 'tuck': 30}}


def paint_steamwings(s, t):
    p = s.pic(33, 38, seed=1161)
    o = 15
    ribs = [[(31.8, o - 4.6), (32.2, o - 1.0), (32.4, o + 1.0)], [(24.0, o - 9.0), (29.6, o + 6.6)], [(16.0, o - 9.6), (22.8, o + 14.6)], [(16.0, o - 9.6), (14.4, o + 20.0)], [(8.0, o - 5.6), (7.2, o + 21.4)], [(1.0, o + 1.0), (1.6, o + 16.4)]]
    whole = np.zeros((p.H, p.W), bool)
    whole |= W.membrane(p, [[(24.0, o - 9.0), (31.8, o - 4.6)], ribs[1]], 0.16, CANVAS, 3, v=0.60, fold=0.10, line=0.35)
    whole |= W.membrane(p, ribs[1:], [0.12, 0.16, 0.14, 0.14], CANVAS, 5, v=0.60, fold=0.12, line=0.35)
    p.shade(whole & ((np.floor(p.x * 4) + np.floor(p.y * 4)) % 2 == 0), 0.93)
    for f in ribs[1:]:
        for q in (-0.85, 0.85):
            K.stitches(p, [(f[0][0] + q, f[0][1] + 1), (f[-1][0] + q, f[-1][1] - 1)], '#5a3c1c', 0.7, 0.6)
    # patches sewn on, drawings of the man who built it: a compass rose and circles in brown ink
    for (x, y, w_, h_, mat) in ((18.6, o + 3.4, 3.4, 3.0, LEATHER), (9.4, o + 12.0, 3.0, 3.4, ramp('#3a2a1a', '#6e5436', '#a07c4e', '#c9a46c')), (25.8, o - 3.6, 2.4, 2.6, LEATHER)):
        m = p.rect(x, y, x + w_, y + h_) & whole
        p.relief(m, mat, 0.56, 0.2, amp=0.3, line=0.5, drop=0.4, tex=(p.noise(1.2, 3, 2) - 0.5) * 0.2)
        K.stitches(p, [(x + 0.3, y + 0.3), (x + w_ - 0.3, y + 0.3), (x + w_ - 0.3, y + h_ - 0.3), (x + 0.3, y + h_ - 0.3), (x + 0.3, y + 0.3)], '#e6d3a8', 0.6, 0.5)
    ink = np.zeros((p.H, p.W), bool)
    cx, cy = 11.6, o + 4.6
    d = np.hypot(p.x - cx, p.y - cy)
    ink |= (np.abs(d - 2.9) < 0.13) | (np.abs(d - 1.9) < 0.13)
    for i in range(4):
        a = i * math.pi / 4
        ink |= p.line([(cx - 3.3 * math.cos(a), cy - 3.3 * math.sin(a)), (cx + 3.3 * math.cos(a), cy + 3.3 * math.sin(a))], 0.2)
    p._over(ink & whole, K.rgb('#6a4420') if hasattr(K, 'rgb') else np.array([106, 68, 32]), 0.55)
    s.wing('w', p, STEAM)
    for i in range(4):
        s.box(f'arm{i}', all=K.plate(WOOD, 0.4, 0.52, seed=1162 + i, line=0.45, tex=0.18, sy=0.4, then=lambda q, f: [q.relief(q.rect(x, -1, x + 0.9, 99), BRASS, 0.60, 0.2, line=0.45, drop=0) for x in (1.2, q.w - 2.4)] if SIDES(f) or f in ('top', 'bottom') else None))
    for i in range(5):
        s.box(f'rib{i}', all=K.plate(WOOD, 0.3, 0.56, seed=1170 + i, line=0.35, tex=0.14))
    s.box('mast', all=K.plate(WOOD, 0.3, 0.50, seed=1176, line=0.35))
    s.box('rope', all=K.plate(CANVAS, 0.1, 0.5, seed=1177, line=0.2))
    s.box('shoe', all=K.plate(BRASS, 0.35, 0.62, seed=1178, line=0.45))
    s.box('hub', all=K.plate(COPPER, 0.35, 0.62, seed=1179, line=0.45))
    s.box('pipe', all=K.plate(COPPER, 0.3, 0.58, seed=1180, line=0.35))
    s.box('stack', all=K.plate(COPPER, 0.35, 0.54, seed=1181, line=0.45))
    s.box('root', all=K.plate(BRASS, 0.5, 0.56, seed=1182, line=0.45, tex=0.1))
    for k_, mat in (('wheel', BRASS), ('wheel2', COPPER), ('wheel3', BRASS)):
        paint_cog(s, k_, mat, COPPER if mat is BRASS else BRASS, 0.62)
    for k_ in ('blade', 'bladeup'):
        s.box(k_, all=K.plate(WOOD, 0.3, 0.64, seed=1183, line=0.35))
    s.box('lamp', all=K.glowing(DAWN, v=0.66, t=t))
    paint_steam(s)


# ═════════════════════════════ the back ═════════════════════════════
def drum(cx, cz, y, h, r, tex, grow=0.0):
    """Something round that stands upright: three boxes, each a hair lower than the one before (their tops never fight)."""
    return [box((round(cx - a * r, 3), round(y + e, 3), round(cz - b * r, 3)), (round(2 * a * r, 3), round(h - 2 * e, 3), round(2 * b * r, 3)), f'{tex}{i}', grow) for i, (a, b, e) in enumerate(((1.0, 0.48, 0.0), (0.48, 1.0, 0.05), (0.8, 0.8, 0.10)))]


def steam(at, k=1.0, phase=0.0, bone='body', **more):
    return {'bone': bone, 'pivot': list(E.r4(*at)), 'scale': k, 'anim': 'flicker', 'glow': True, 'phase': phase, **more, 'boxes': [box((-2.0, -4.6, 0), (4, 4.8, 0), 'steam'), box((0, -4.6, -2.0), (0, 4.8, 4), 'steamside')]}


def paint_steam(s):
    q = s.pic(4, 4.8, seed=1184)
    d = np.hypot((q.x - 2.0) / 1.7, (q.y - 2.3) / 2.2)
    q.light(d < 1, ramp('#aab2c0', '#d8dee8', '#f4f7fb', '#ffffff'), 0.75 + 0.3 * (q.noise(1.0, 2, 2) - 0.5), alpha=np.clip(1 - d, 0, 1) ** 1.1 * 0.55)
    s.cross('steam', q)


# ───────────────────────────── Młot burzy: runes, a storm shut up in the steel ─────────────────────────────
RUNE = ramp('#062a8a', '#1560e0', '#36a4ff', '#8ce0ff', '#e0faff', '#ffffff')
SIGNS = ('..#../.#.#./#.#.#/.#.#./..#..', '..#../.#.#./#...#/..#../.#.#.', '...##/..##./.###./.##../##...', '.###./#####/.###./..#../..#..', '#...#/.###./##.##/.###./#...#', '..#../.###./#####/..#../.###.')


def sign(p, i, x, y, size, mat, v=0.8, halo=0.7):
    """A sign of our own (a stone, a mountain, lightning, a hammer, a sun, a tree – never a letter), its middle at x, y."""
    for yy, row in enumerate(SIGNS[i % 6].split('/')):
        for xx, ch in enumerate(row):
            if ch == '#':
                p.light(p.rect(x + (xx - 2.5) * size, y + (yy - 2.5) * size, x + (xx - 1.5) * size, y + (yy - 1.5) * size), mat, v, halo=halo)


def stormhammer():
    up = [E.bodypart((0, 0, 0), box((-6.6, -13.6, -3.5), (13.2, 7.0, 7.0), 'head'), box((-7.5, -12.8, -2.7), (1.0, 5.4, 5.4), 'face'), box((6.5, -12.8, -2.7), (1.0, 5.4, 5.4), 'face', mirror=True), box((-5.4, -14.3, -2.7), (10.8, 0.8, 5.4), 'top'), box((-5.4, -6.7, -2.7), (10.8, 0.8, 5.4), 'top')),
          E.bodypart((0, 0, 0), box((-6.6, -13.6, -3.5), (13.2, 7.0, 7.0), 'head_g', 0.05), glow=True),
          E.bodypart((0, 0, 0), *[box((x - 0.6, -14.0, -3.8), (1.2, 7.8, 7.6), 'hoop') for x in (-4.6, 4.6)], box((-1.6, -6.2, -1.5), (3.2, 2.0, 3.0), 'collar')),
          E.bodypart((0, 0, 0), box((-0.9, -4.4, -0.9), (1.8, 8.6, 1.8), 'haft0'), box((-0.9, 4.2, -0.9), (1.8, 8.6, 1.8), 'haft1'), box((-1.15, 3.7, -1.15), (2.3, 0.9, 2.3), 'collar'), box((-1.4, 12.6, -1.4), (2.8, 1.8, 2.8), 'butt')),
          E.bodypart((0, 0, 0), box((-0.9, 14.4, -0.3), (1.8, 0.5, 0.6), 'ring'), box((-0.9, 16.0, -0.3), (1.8, 0.5, 0.6), 'ring'), box((-0.9, 14.9, -0.3), (0.5, 1.1, 0.6), 'ring'), box((0.4, 14.9, -0.3), (0.5, 1.1, 0.6), 'ring')),
          E.bodypart((0, -10.1, 0), *[box((-1.2, -1.2, z), (2.4, 2.4, 0.6), 'stone') for z in (3.2, -3.8)], glow=True, anim='pulse')]
    lay, at = E.turned(0, 0, -38), (-0.4, 6.4, 5.9)
    parts = E.laid(up, at, lay)
    for i, (x, y, z, w, h, deg, tex) in enumerate(((0.0, -10.0, 3.9, 9, 6, 0, 'bolt'), (-7.9, -10.0, 0, 9, 6, 90, 'bolt'), (7.9, -10.0, 0, 9, 6, 90, 'bolt'), (0.0, -14.9, 0.6, 9, 6, 0, 'bolt'))):
        m = lay @ E.turned(0, deg, 0)
        parts.append({'bone': 'body', 'pivot': list(E.r4(*(np.array(at) + lay @ np.array([x, y, z])))), 'rot': E.angles(m), 'anim': 'flicker', 'glow': True, 'phase': round(i * 1.9, 2), 'rate': 1.5, 'boxes': [box((-w / 2, -h / 2, 0), (w, h, 0), tex)]})
    tie = np.array(at) + lay @ np.array([0, 16.2, 0])
    parts.append({'bone': 'body', 'pivot': list(E.r4(*tie)), 'anim': 'dangle', 'rate': 1.0, 'phase': 0.4, 'boxes': [box((-0.6, 0, -0.1), (1.2, 4.6, 0.2), 'strip')]})
    parts.append(glint('body', E.r4(*(np.array(at) + lay @ np.array([5.0, -12.6, 4.2]))), 1.2, 1.5, 0.7))
    parts.append(E.strap_part())
    return {'slot': 'back', 'name': 'Młot burzy', 'nameEn': 'Storm hammer', 'density': 4, 'tall': True, 'frames': 6, 'fps': 9, 'parts': parts}


def paint_stormhammer(s, t):
    def head(w, h, f):
        q = K.plate(STEEL, 0.75, 0.44, seed=1201, line=0.55, tex=0.16)(w, h, f)
        if f in ('front', 'back'):
            # a sunk field with a braid of bright steel round it, two runes that burn
            q.relief(q.rect(1.6, 1.1, w - 1.6, h - 1.1), DARK, 0.46, 0.35, amp=-0.5, line=0.4, drop=0)
            K.frame(q, STEEL, 0.5, 1.5, line=0.35)
            for x in np.arange(2.6, w - 2.2, 1.1):
                for y in (1.55, h - 1.55):
                    q.relief(q.ell(x, y, 0.36, 0.26, 35 if int(x * 10) % 2 else -35), GOLD, 0.60, 0.2, line=0.4, drop=0.3)
            run = 0.5 + 0.5 * math.sin(math.tau * t)
            for i, x in enumerate((w * 0.29, w * 0.71)):
                sign(q, i * 2 + 2 + (f == 'back'), x, h / 2, 0.52, RUNE, 0.50 + 0.38 * (run if i else 1 - run))
        elif f in ('top', 'bottom'):
            q.relief(q.rect(1.2, h * 0.3, w - 1.2, h * 0.7), DARK, 0.4, 0.3, amp=-0.4, line=0.4, drop=0)
        return q
    s.box('head', all=head)
    s.box('face', all=K.plate(STEEL, 0.7, 0.60, seed=1202, line=0.5, tex=0.12, then=lambda q, f: [q.fill(q.line([(a, b), (a + 0.8, b + 0.5)], 0.15), STEEL, 0.30, 0) for a, b in ((1.1, 1.4), (3.2, 3.6), (2.2, 2.3), (3.6, 1.2))] if f in ('left', 'right') else None))
    s.box('top', all=K.plate(STEEL, 0.5, 0.56, seed=1203, line=0.45, tex=0.1))
    s.box('hoop', all=K.plate(GOLD, 0.35, 0.58, seed=1204, line=0.5, tex=0.06, then=lambda q, f: K.rivets(q, [(q.w / 2, y) for y in np.arange(0.9, q.h, 1.5)], GOLD, 0.26) if f in ('front', 'back') else None))
    s.box('collar', all=K.plate(GOLD, 0.4, 0.60, seed=1205, line=0.45))
    s.box('butt', all=K.plate(STEEL, 0.5, 0.52, seed=1206, line=0.45))
    s.box('ring', all=K.plate(GOLD, 0.2, 0.62, seed=1207, line=0.4))

    def haft(w, h, f, low=0.0):
        q = s.pic(w, h, seed=1208)
        y = q.y + low
        c_ = ((y + q.x * 0.8 * (1 if f in ('front', 'left') else -1)) / 1.05) % 1
        q.fill(q.all, ramp('#0a0f1e', '#141d36', '#233256', '#384c7c', '#5a74a6'), 0.40 + K.FACE_LIGHT[f] + 0.40 * np.sin(c_ * math.pi) - 0.24 * (c_ < 0.14), 0.3)
        return q
    s.box('haft0', all=haft)
    s.box('haft1', all=lambda w, h, f: haft(w, h, f, 8.6))
    s.box('stone', all=K.glowing(RUNE, v=0.70, t=t))
    s.box('strip', all=lambda w, h, f: (lambda q: (q.fill(q.all, LEATHER, 0.5 + K.FACE_LIGHT[f], 0.2), q)[1])(s.pic(w, h)))
    for key in [k for k in s.areas if k.split('~')[0] == 'bolt']:
        q = s.pic(9, 6, seed=1209)
        bolt(q, [(0.5, 1.2), (3.6, 3.4), (5.4, 2.2), (8.6, 4.8)], RUNE, 5, 0.40, t, 0.9, 3)
        s.pane(key, q)
    E.sling(s, LEATHER, STEEL, seed=1210)
    E.star(s, RUNE)


# ───────────────────────────── Parasolka z papieru: red paper, white blossoms, a hundred ribs ─────────────────────────────
PAPER = ramp('#4a0612', '#86101e', '#c0202c', '#e84444', '#ff7e6c', '#ffc2ae', '#fff0e4')


def parasol():
    m = E.turned(0, 0, 11) @ E.turned(-61, 0, 0)
    apex = np.array([1.0, -2.6, 13.6])
    n, r, slope = 12, 12.4, 15
    wide = round(2 * r * math.cos(math.radians(slope)) * math.tan(math.pi / n) * 1.01, 3)
    parts = []
    for i in range(n):
        mm = m @ E.turned(0, i * 360 / n, 0) @ E.turned(-(90 - slope), 0, 0)
        parts.append(E.bodypart(E.r4(*apex), box((-wide / 2, 0, 0), (wide, r, 0), f'paper{i % 3}'), rot=E.angles(mm)))
        # a bamboo rib under every seam, a bead where it ends
        rib = m @ E.turned(0, (i + 0.5) * 360 / n, 0) @ E.turned(-(90 - slope), 0, 0)
        parts.append(E.bodypart(E.r4(*apex), box((-0.2, 0.8, 0.05), (0.4, r * 1.03 - 0.6, 0.35), 'rib'), box((-0.4, r * 1.03 - 0.1, -0.2), (0.8, 0.7, 0.8), 'bead'), rot=E.angles(rib)))
    # the black cap, the ring that holds it open with its struts, the pole that runs into a brass holder on the back
    axis = E.angles(m)
    parts.append(E.bodypart(E.r4(*apex), *drum(0, 0, -1.3, 1.8, 1.5, 'cap'), *drum(0, 0, -2.3, 1.1, 0.8, 'cap'), rot=axis))
    parts.append(E.bodypart(E.r4(*apex), box((-0.45, 0.2, -0.45), (0.9, 12.8, 0.9), 'pole'), *drum(0, 0, 4.9, 1.0, 1.1, 'hub'), rot=axis))
    for i in range(6):
        a = m @ E.turned(0, i * 60, 0)
        foot, out = apex + a @ np.array([0, 5.3, 0.8]), apex + a @ np.array([0, 2.2, 6.6])
        parts.append(E.rod('body', foot, out, 0.35, 'strut'))
    parts.append(E.bodypart(E.r4(*(apex + m @ np.array([0, 11.4, 0]))), *drum(0, 0, 0, 2.2, 1.0, 'hub'), rot=axis))
    # petals that fall past it
    for i, (x, y, z, k_) in enumerate(((-9.0, -6.0, 9.0, 1.0), (10.5, 1.0, 10.0, 0.8), (-6.0, 8.0, 15.0, 0.9), (7.0, -11.0, 9.0, 0.75))):
        parts.append({'bone': 'body', 'pivot': [x, y, z], 'scale': k_, 'anim': 'float', 'rate': 1.6, 'phase': round(i * 1.7, 2), 'boxes': [box((-1.25, -1.25, 0), (2.5, 2.5, 0), 'petal'), box((0, -1.25, -1.25), (0, 2.5, 2.5), 'petalside')]})
    parts.append(E.strap_part())
    return {'slot': 'back', 'name': 'Parasolka z papieru', 'nameEn': 'Paper parasol', 'density': 4, 'parts': parts}


def paint_parasol(s, t):
    wide, r, _ = s.areas[[k for k in s.areas if k.split('~')[0] == 'paper0'][0]]['size']
    for i in range(3):
        q = s.pic(wide, r, seed=1211 + i)
        half = (wide / 2) * (q.y / r) + 0.12
        m = np.abs(q.x - wide / 2) < half
        d = q.y / r
        fold = np.abs(q.x - wide / 2) / np.maximum(half, 0.1)
        q.fill(m, PAPER, 0.50 + 0.12 * (1 - fold) - 0.06 * fold + 0.08 * (q.noise(1.6, i, 2) - 0.5), 0.2)
        # rings of white and gold, blossoms between them
        for d0, d1, mat, v in ((0.30, 0.335, GOLD, 0.66), (0.79, 0.83, GOLD, 0.66), (0.86, 0.965, ramp('#c9b4a8', '#efe2d6', '#fffaf2', '#ffffff'), 0.66)):
            q.fill(m & (d > d0) & (d < d1), mat, v - 0.1 * fold, 0.1)
        b = s.pic(wide, r, seed=1)
        blossom_pic(b, wide / 2 + (-0.5, 0.4, 0.1)[i], r * (0.60, 0.53, 0.66)[i], (1.9, 1.6, 1.5)[i], i, 0.14)
        if i != 1:
            blossom_pic(b, wide / 2 + (0.9, 0, -0.9)[i], r * (0.42, 0.5, 0.47)[i], 0.95, i + 3, 0.14)
        k_ = m & (b.a > 0)
        q.rgb[k_], q.a[k_] = b.rgb[k_], 1
        q.fill(m & (fold > 0.93) & (d > 0.06), PAPER, 0.24, 0)
        s.pane(f'paper{i}', q)
    for k_ in ('rib', 'strut'):
        s.box(k_, all=K.plate(ramp('#4a3414', '#7c5c26', '#b08c40', '#dcbc70', '#f8e6ae'), 0.15, 0.55, seed=1215, line=0.25))
    s.box('bead', all=K.plate(GOLD, 0.25, 0.66, seed=1216, line=0.35))
    for i in range(3):
        s.box(f'cap{i}', all=K.plate(DARK, 0.3, 0.42, seed=1217, line=0.4, amp=0.6))
        s.box(f'hub{i}', all=K.plate(GOLD, 0.3, 0.58, seed=1218, line=0.4))
    s.box('pole', all=K.plate(DARK, 0.25, 0.44, seed=1219, line=0.35, amp=0.6))
    q = s.pic(2.5, 2.5, seed=1039)
    m = q.poly([(1.25, 0.2), (2.2, 1.0), (1.9, 2.1), (1.25, 1.8), (0.6, 2.1), (0.3, 1.0)])
    q.fill(m, BLOSSOM, 0.66 + 0.2 * (q.y / 2.5), 0.2)
    q.fill(q.edge(m), BLOSSOM, 0.46, 0)
    s.cross('petal', q)
    E.sling(s, ramp('#14060a', '#2a0c14', '#4a1522', '#742436', '#a23c4c'), GOLD, seed=1220, thread='#e8b070')


# ───────────────────────────── Kocioł parowy: a boiler one carries, its fire seen through the grate ─────────────────────────────
def steamengine():
    parts = [E.bodypart((0, 0, 0), *drum(0, 6.6, -2.0, 11.6, 4.3, 'boiler'), *drum(0, 6.6, -3.6, 1.8, 3.2, 'dome'), *drum(0, 6.6, -4.4, 1.0, 1.5, 'cap'))]
    for y in (-1.2, 3.4, 8.0):
        parts.append(E.bodypart((0, 0, 0), *drum(0, 6.6, y, 0.9, 4.6, 'hoop')))
    parts.append(E.bodypart((0, 0, 0), box((-4.0, 9.4, 2.5), (8.0, 3.6, 8.0), 'furnace'), box((-4.5, 12.6, 2.3), (9.0, 0.9, 8.6), 'plinth')))
    parts.append(E.bodypart((0, 0, 0), box((-2.5, 9.9, 10.4), (5.0, 2.6, 0.5), 'door')))
    parts.append(E.bodypart((0, 0, 0), box((-1.9, 10.2, 10.55), (3.8, 2.0, 0.5), 'grate'), glow=True))
    # two chimneys with collars, the left one higher; they smoke in turns
    for q, top, ph in ((-1, -12.0, 0.0), (1, -9.4, 1.7)):
        parts.append(E.bodypart((0, 0, 0), *drum(q * 3.4, 4.6, top, 9.0 - top, 1.05, 'pipe'), *drum(q * 3.4, 4.6, top - 0.9, 1.3, 1.5, 'cap'), *drum(q * 3.4, 4.6, -2.6, 0.8, 1.35, 'cap')))
        parts.append(steam((q * 3.4, top - 1.2, 4.6), 1.15, ph))
        parts.append(steam((q * 3.9, top - 4.6, 5.0), 0.8, ph + 0.9))
    # the gauge, a wheel to turn, a pipe with a tap that runs round
    parts.append(E.bodypart((0, 1.0, 11.2), *H.coin((0, 0), 1.9, -0.6, 1.0, 'gauge')))
    parts.append(E.bodypart((0, 1.0, 11.55), box((-1.35, -1.35, 0), (2.7, 2.7, 0.2), 'dial'), glow=True))
    c = (np.arange(7) + 0.5) * 0.5 - 1.75
    x, y = np.meshgrid(c, c)
    d, a = np.hypot(x, y), np.arctan2(y, x)
    parts.append(E.bodypart((0, 5.7, 11.4), *E.slab('wheel', 3.5, 3.5, 0.6, None, (-1.75, -1.75, -0.3), cells=(d < 1.8) & (d > 1.15) | (np.abs(x) < 0.3) | (np.abs(y) < 0.3)), anim='turn', rate=0.5))
    parts.append(E.bodypart((0, 5.7, 11.4), box((-0.45, -0.45, -1.2), (0.9, 0.9, 1.9), 'hub')))
    for q in (-1, 1):
        parts.append(E.rod('body', (q * 4.8, 1.2, 7.2), (q * 5.4, 8.8, 7.2), 1.0, 'tube', over=0.5))
        parts.append(E.bodypart((q * 5.0, 1.0, 7.0), box((-0.9, -0.8, -0.9), (1.8, 1.6, 1.8), 'joint')))
        parts.append(E.bodypart((q * 5.4, 8.9, 7.2), box((-0.9, -0.8, -0.9), (1.8, 1.6, 1.8), 'joint')))
    parts.append(glint('body', (-2.6, -0.4, 11.3), 0.6, 1.4, 0.5))
    parts.append(E.strap_part())
    return {'slot': 'back', 'name': 'Kocioł parowy', 'nameEn': 'Steam boiler', 'density': 4, 'tall': True, 'frames': 6, 'fps': 8, 'parts': parts}


def paint_steamengine(s, t):
    def rows(q, f):
        if SIDES(f) and q.h > 6:
            K.rivets(q, [(x, y) for x in np.arange(0.7, q.w, 1.5) for y in (1.9, 6.5, 11.0) if y < q.h], COPPER, 0.26)
            q.fill(np.abs(q.x - q.w / 2) < 0.14, COPPER, 0.24, 0)
    for i in range(3):
        s.box(f'boiler{i}', all=K.plate(COPPER, 0.5, 0.52, seed=1231 + i, line=0.4, tex=0.16, sy=0.5, then=rows))
        s.box(f'dome{i}', all=K.plate(COPPER, 0.5, 0.60, seed=1234, line=0.4, tex=0.1))
        s.box(f'hoop{i}', all=K.plate(BRASS, 0.3, 0.60, seed=1235, line=0.45))
        s.box(f'cap{i}', all=K.plate(BRASS, 0.3, 0.64, seed=1236, line=0.45))
        s.box(f'pipe{i}', all=K.plate(ramp('#17130f', '#2b241d', '#453a2f', '#665746', '#8d7a62', '#b8a486'), 0.3, 0.46, seed=1237, line=0.35, tex=0.14))
        s.box(f'gauge{i}', all=K.plate(BRASS, 0.35, 0.62, seed=1238, line=0.4))
    for k_ in ('furnace', 'plinth'):
        s.box(k_, all=K.plate(DARK, 0.5, 0.42, seed=1239, line=0.5, tex=0.16, then=lambda q, f: K.rivets(q, [(0.6, 0.6), (q.w - 0.6, 0.6), (0.6, q.h - 0.6), (q.w - 0.6, q.h - 0.6)], STEEL, 0.28) if SIDES(f) and q.h > 2 else None))
    s.box('door', all=K.plate(BRASS, 0.4, 0.54, seed=1240, line=0.5))

    def grate(w, h, f):
        q = s.pic(w, h, seed=1241)
        if f == 'back':
            n = q.noise(1.3, 3, 2)
            q.light(q.all, LAVA, 0.34 + 0.5 * q.y / h + 0.5 * (n - 0.5) + 0.12 * math.sin(math.tau * t), halo=0.5)
            for x in np.arange(0.35, w, 0.75):
                q.put(q.rect(x, -1, x + 0.25, 9), '#120a08')
        else:
            q.light(q.all, LAVA, 0.5)
        return q
    s.box('grate', all=grate)

    def dial(w, h, f):
        q = s.pic(w, h, seed=1242)
        if f == 'back':
            q.light(q.ell(w / 2, h / 2, w / 2), DAWN, 0.76)
            for a in np.linspace(-2.3, 2.3, 8):
                q.put(q.line([(w / 2 + 0.85 * math.sin(a), h / 2 - 0.85 * math.cos(a)), (w / 2 + 1.2 * math.sin(a), h / 2 - 1.2 * math.cos(a))], 0.2), '#4a2a10')
            a = 0.7 + 0.35 * math.sin(math.tau * t)
            q.put(q.line([(w / 2, h / 2), (w / 2 + 1.0 * math.sin(a), h / 2 - 1.0 * math.cos(a))], 0.26), '#c01a1a')
            q.put(q.ell(w / 2, h / 2, 0.26), '#3a1c08')
        return q
    s.box('dial', all=dial)

    red = ramp('#3a0808', '#701010', '#b02018', '#e0443a', '#ff8a78')
    q = s.pic(3.5, 3.5, seed=1243)
    q.relief(E.shape_of('wheel', q), red, 0.56, 0.25, line=0.45, drop=0)
    E.cutout(s, 'wheel', q, edge=K.plate(red, 0.1, 0.46, seed=2, line=0.3))
    for k_ in ('hub', 'joint'):
        s.box(k_, all=K.plate(BRASS, 0.35, 0.60, seed=1244, line=0.45))
    s.box('tube', all=K.plate(BRASS, 0.3, 0.54, seed=1245, line=0.35))
    paint_steam(s)
    E.star(s)
    E.harness(s, LEATHER, BRASS, seed=1246)


# ───────────────────────────── Automat do gier: a whole arcade cabinet, and the game on it runs ─────────────────────────────
CAB = ramp('#0c0826', '#1a1046', '#2c1a70', '#4428a0', '#6440cc', '#9a78f0', '#d8c8ff')


def arcade():
    side = [(0.0, 0.6), (5.4, 0.0), (6.0, 0.6), (5.8, 3.0), (3.9, 4.0), (3.9, 9.4), (6.6, 10.6), (6.6, 11.8), (5.6, 12.6), (5.6, 19.0), (0.0, 19.0)]
    parts = [E.bodypart((0, 0, 0), box((-4.4, 5.6, 2.5), (8.8, 7.0, 5.0), 'base'), box((-4.4, -3.0, 2.5), (8.8, 8.8, 3.0), 'mid'), box((-4.4, -6.2, 2.5), (8.8, 3.2, 5.0), 'crown'))]
    parts.append(E.bodypart((0, -4.6, 7.5), box((-4.1, -1.3, -0.3), (8.2, 2.6, 0.7), 'marquee'), glow=True))
    parts.append(E.bodypart((0, 1.0, 5.4), box((-3.9, -3.4, -0.3), (7.8, 6.2, 0.6), 'bezel')))
    parts.append(E.bodypart((0, 0.7, 5.7), box((-3.25, -2.5, -0.1), (6.5, 5.0, 0.4), 'screen'), glow=True))
    # the two walls stand over the rest, with its stripes on them
    for q in (-1, 1):
        for b in E.slab('wall', 7, 19, 0.7, side, (0, 0, -0.35)):
            x, y, z = b['origin']
            w, h, d = b['size']
            parts.append({'bone': 'body', 'pivot': [q * 4.75, -6.4, 2.4], 'rot': [0, -90, 0], 'boxes': [b]}) if not parts or parts[-1].get('pivot') != [q * 4.75, -6.4, 2.4] else parts[-1]['boxes'].append(b)
    # the desk: a stick with a red ball, buttons that light up one after another
    desk = dict(rot=[-14, 0, 0])
    parts.append(E.bodypart((0, 4.6, 6.6), box((-4.4, -0.5, -2.2), (8.8, 1.2, 4.4), 'desk'), **desk))
    parts.append({'bone': 'body', 'pivot': [-2.2, 4.3, 7.2], 'anim': 'dangle', 'rate': 2.6, 'phase': 0.3, 'boxes': [box((-0.25, -2.0, -0.25), (0.5, 2.2, 0.5), 'stick'), *E.ball((0, -2.5, 0), 1.3, 'knob')]})
    for i, (x, z) in enumerate(((0.2, -0.3), (1.7, -0.7), (3.2, -0.5), (0.7, 1.0), (2.3, 0.8))):
        parts.append(E.bodypart((0, 4.6, 6.6), box((x - 0.5, -0.95, z - 0.5), (1.0, 0.5, 1.0), f'button{i % 3}'), glow=True, **desk))
    parts.append(E.bodypart((0, 0, 0), box((-1.8, 7.2, 7.4), (3.6, 3.6, 0.35), 'coins')))
    parts.append(E.bodypart((0, 0, 0), *[box((x - 0.3, 8.0, 7.6), (0.6, 1.0, 0.3), 'slot') for x in (-0.8, 0.8)], glow=True))
    parts.append(E.strap_part())
    return {'slot': 'back', 'name': 'Automat na plecach', 'nameEn': 'Arcade machine', 'density': 4, 'tall': True, 'frames': 8, 'fps': 7, 'parts': parts}


def little_game(q, x0, y0, w, h, t):
    """What is played on it: somebody runs under the stars and jumps over what comes (our own; 8 pictures)."""
    px = 1 / q.k
    X = np.floor((q.x - x0) / px).astype(int)
    Y = np.floor((q.y - y0) / px).astype(int)
    W_, H_ = round(w / px), round(h / px)
    i = int(round(t * 8)) % 8
    in_ = (X >= 0) & (X < W_) & (Y >= 0) & (Y < H_)
    LIT = lambda m, col, v=0.5: q.light(m & in_, ramp(col, col), v)  # noqa: E731
    LIT(q.all, '#0c0a34')
    LIT(Y > H_ - 9, '#1a1660')
    for sx, sy in ((3, 3), (9, 6), (15, 2), (20, 7), (24, 4), (6, 9)):
        LIT((X == (sx - i // 4) % W_) & (Y == sy), '#8a9cff' if (sx + i) % 3 else '#ffffff')
    LIT((X - 20) ** 2 + (Y - 4) ** 2 < 6, '#ffe08a')
    # hills that go by, the ground in tiles
    LIT((Y > H_ - 8) & (Y > H_ - 5 - 3 * np.abs(np.sin((X + i) * math.pi / 8))), '#3a2a9a')
    LIT(Y >= H_ - 4, '#26c878')
    LIT(Y >= H_ - 3, '#8a4a22')
    LIT((Y >= H_ - 3) & ((X + 2 * i) % 8 == 0), '#5c2e12')
    # the runner: up in the middle of the round, over a spike and under a coin
    up = (0, 2, 5, 7, 7, 5, 2, 0)[i]
    gx, gy = 8, H_ - 4 - up
    for yy, row in enumerate(('.rrr.', '.sss.', 'bbbbb', '.bbb.', '.k.k.' if i in (0, 7) else 'k...k')):
        for xx, c in enumerate(row):
            if c != '.':
                LIT((X == gx - 2 + xx) & (Y == gy - 5 + yy), {'r': '#ff4a3a', 's': '#ffcf9a', 'b': '#3a8cff', 'k': '#ffffff'}[c])
    ex = 24 - 4 * i
    for d in range(3):
        LIT((np.abs(X - ex) <= d) & (Y == H_ - 7 + d), '#ff5ad8')
    if i not in (3, 4):
        cx = (18 - 2 * i) % W_
        LIT((np.abs(X - cx) <= 1) & (np.abs(Y - (H_ - 14)) <= 1), '#ffd23a')
    for h_ in range(3):
        LIT((X == 1 + 3 * h_) & (Y == 1) | (X == 2 + 3 * h_) & (Y == 1), '#ff4a5a')


def paint_arcade(s, t):
    dark = K.plate(CAB, 0.4, 0.34, seed=1251, line=0.5, tex=0.08)
    for k_ in ('base', 'mid', 'crown'):
        s.box(k_, all=dark)
    w = s.pic(7, 19, seed=1252)
    m = E.shape_of('wall', w)
    w.fill(m, CAB, 0.42 + 0.06 * (w.noise(2.0, 2, 2) - 0.5), 0.15)
    for d, col in ((0.0, '#ff3a8c'), (1.5, '#ff9a2a'), (3.0, '#ffe04a'), (4.5, '#3ae0d0')):
        k_ = m & (np.abs(w.y - 6.4 - d - 0.9 * w.x + 0.06 * (w.y - 9) ** 2) < 0.62)
        w.put(k_, col, 0.95)
    w.fill(m & ~w.shrink(m, 2), ramp('#3a3a4a', '#7c7c92', '#b8b8cc', '#f0f0fa'), 0.60, 0)
    E.cutout(s, 'wall', w)

    def marquee(w_, h, f):
        q = s.pic(w_, h, seed=1253)
        q.light(q.all, ramp('#2a0a5a', '#5a1a9c', '#9a3ad0'), 0.45 + 0.25 * math.sin(math.tau * t) - 0.3 * np.abs(q.y / h - 0.5))
        if f == 'back':
            for j, (name, x) in enumerate((('heart', 1.5), ('star', 4.1), ('gem', 6.7))):
                main_, hi, lo = PIXEL_MAT[name]
                for yy, row in enumerate(PIXELS[name]):
                    for xx, c in enumerate(row):
                        if c != '.':
                            q.light(q.rect(x - 0.875 + xx * 0.25, h / 2 - 0.875 + yy * 0.25, x - 0.625 + xx * 0.25, h / 2 - 0.625 + yy * 0.25), ramp({'#': main_, 'h': hi, 'd': lo}[c], '#ffffff'), 0.15 if int(t * 8) % 3 != j else 0.45)
            lamp = (np.floor((q.x + (q.y < h / 2) * 0.5) / 0.5) % 2) == int(t * 8) % 2
            q.light(((q.y < 0.25) | (q.y > h - 0.25)) & lamp, DAWN, 0.9)
        return q
    s.box('marquee', all=marquee)
    s.box('bezel', all=K.plate(DARK, 0.4, 0.26, seed=1254, line=0.5))

    def screen(w_, h, f):
        q = s.pic(w_, h, seed=1255)
        if f == 'back':
            little_game(q, 0, 0, w_, h, t)
        else:
            q.light(q.all, ramp('#0c0a34', '#26246a'), 0.3)
        return q
    s.box('screen', all=screen)
    s.box('desk', all=K.plate(CAB, 0.35, 0.50, seed=1256, line=0.5, then=lambda q, f: q.fill(q.rect(0.3, 0.3, q.w - 0.3, q.h - 0.3), DARK, 0.36 + 0.1 * ((np.floor(q.x * 2) + np.floor(q.y * 2)) % 2), 0) if f == 'top' else None))
    s.box('stick', all=K.plate(STEEL, 0.15, 0.6, seed=1257, line=0.3))
    s.box('knob', all=K.plate(ramp('#4a0408', '#9a0c14', '#e02a2a', '#ff6a5a', '#ffc4b4'), 0.35, 0.56, seed=1258, line=0.3, amp=0.6))
    for i, col in enumerate((('#1a6aff', '#8cc4ff'), ('#ffb01a', '#ffeaa0'), ('#1ad06a', '#a8ffcc'))):
        s.box(f'button{i}', all=lambda w_, h, f, col=col, i=i: (lambda q: (q.light(q.all, ramp(*col, '#ffffff'), (0.55 if int(t * 8) % 3 == i else 0.12) + 0.14 * (f == 'top')), q)[1])(s.pic(w_, h)))
    s.box('coins', all=K.plate(STEEL, 0.35, 0.40, seed=1259, line=0.5, tex=0.08, then=lambda q, f: q.relief(q.rect(0.7, 2.3, q.w - 0.7, 3.0), DARK, 0.3, 0.2, amp=-0.5, line=0.5, drop=0) if f == 'back' else None))
    s.box('slot', all=K.glowing(ramp('#a82a04', '#ff6a1a', '#ffc06a', '#ffffff'), v=0.5))
    E.harness(s, ramp('#0e0c1c', '#1c1a34', '#302c54', '#4a447c', '#7068a8'), STEEL, seed=1260, thread='#a89cff')


# ═════════════════════════════ auras ═════════════════════════════
GROUND = E.GROUND


def hellgate():
    parts = E.disc(28, 'gate', GROUND, 2, rate=0.16)
    # the ground has burst: slabs of it stand round the hole, chains come up out of it, its fire licks between them
    for i in range(9):
        a = i * math.tau / 9 + 0.15
        r = 11.6 + 0.9 * (i % 2)
        k_ = (1.0, 0.76, 0.9)[i % 3]
        slab_ = E.ground((r * math.sin(a), GROUND + 0.4, r * math.cos(a)), '', box((-2.0, -4.6, -0.9), (4.0, 5.0, 1.8), 'slab'), box((-1.2, -6.4, -0.7), (2.5, 2.0, 1.4), 'slab2'), parent=0, rot=[-24 - 8 * (i % 2), math.degrees(a), 9 * (i % 3 - 1)], scale=k_)
        parts.append(slab_)
        parts += lit([slab_], 0.05)
        b = a + math.tau / 18
        parts.append(E.ground((10.2 * math.sin(b), GROUND + 0.4, 10.2 * math.cos(b)), 'flicker', box((-2.5, -7, 0), (5, 7, 0), 'flame'), box((0, -7, -2.5), (0, 7, 5), 'flameside'), parent=0, scale=1.0 + 0.35 * (i % 3), phase=round(i * 1.3, 2), glow=True))
    for i in range(3):
        a = i * math.tau / 3 + 0.5
        at = (12.6 * math.sin(a), GROUND - 1.0, 12.6 * math.cos(a))
        lean = E.turned(0, math.degrees(a), 0) @ E.turned(14, 0, 0)
        first = len(parts)
        for j in range(5):
            links = [box((-0.9 if (n + j) % 2 else -0.45, -1.35 * n - 1.7, -0.45 if (n + j) % 2 else -0.9), (1.8 if (n + j) % 2 else 0.9, 1.8, 0.9 if (n + j) % 2 else 1.8), 'chain') for n in range(3)]
            off = lean @ np.array([0, -4.05 * j, 0])
            parts.append(E.ground(np.array(at) + off, 'dangle' if j else '', *links, rot=E.angles(lean), **({'parent': first + j - 1, 'rate': 0.7, 'phase': round(i * 2 + j * 0.5, 2)} if j else {'parent': 0})))
        top = np.array(at) + lean @ np.array([0, -4.05 * 5 - 0.6, 0])
        parts.append(E.ground(top, '', box((-1.9, -2.6, -0.6), (0.8, 2.4, 1.2), 'cuff'), box((1.1, -2.6, -0.6), (0.8, 2.4, 1.2), 'cuff'), box((-1.9, -3.2, -0.6), (3.8, 0.8, 1.2), 'cuff'), box((-1.9, -0.6, -0.6), (3.8, 0.8, 1.2), 'cuff'), rot=E.angles(lean), parent=first + 4))
    # stones that hang in the heat, sparks
    for i, (y, r, k_, rate) in enumerate(((16, 9.5, 0.8, 0.5), (8, 12.5, 0.6, -0.4), (0, 10.5, 0.7, 0.45), (-6, 12.0, 0.5, -0.5))):
        stone_ = E.ground((0, y, r), 'orbit', box((-1.5, -1.3, -1.4), (3.0, 2.6, 2.8), 'stone'), box((-1.0, -2.0, -0.9), (1.9, 0.9, 1.8), 'stone'), phase=round(i * 1.6, 2), rate=rate, scale=k_)
        parts += [stone_, *lit([stone_], 0.05)]
    parts += E.sparks(((18, 11, 0.30, 0.9), (12, 8, 0.24, -0.8), (5, 12, 0.32, 0.7), (-3, 9, 0.26, -1.0), (-8, 11, 0.24, 0.8), (14, 13, 0.22, -0.6)))
    return {'slot': 'aura', 'name': 'Brama piekieł', 'nameEn': 'Hell gate', 'density': 4, 'frames': 6, 'fps': 7, 'parts': parts}


def paint_hellgate(s, t):
    # (the pattern comes again after half a turn: two quarters are on the texture)
    p = s.pic(28, 28, seed=1301)
    x, y = p.x - 14, p.y - 14
    r, a = np.hypot(x, y), np.arctan2(y, x)
    a2 = (a % math.pi)
    rough = 1.1 * np.sin(a2 * 10) + 0.7 * np.sin(a2 * 16 + 1.0) + 0.4 * np.sin(a2 * 26 + 2)
    hole = r < 8.6 + rough * 0.55
    swirl = np.sin(2 * (a + 0.34 * r) - math.tau * t) * 0.5 + 0.5
    n = 0.5 + 0.5 * np.sin(6 * a + 2.2 * np.sin(2 * a) + 1.4 * r - math.tau * t)
    p.light(hole, LAVA, np.clip(0.16 + 0.11 * r * 0.55 + 0.42 * swirl * (r / 8.6) + 0.16 * n, 0, 0.97), alpha=0.96)
    ring = (r > 8.0 + rough * 0.55) & (r < 9.2 + rough * 0.55)
    p.light(ring, LAVA, 0.90)
    # cracks that run out from it over the ground
    for i in range(14):
        b = i * math.pi / 7 + 0.1 * math.sin(i % 7 * 2.0)
        rr, pts = 8.4, []
        ln = (4.6, 2.8, 5.2, 3.4, 4.0, 2.4, 4.8)[i % 7]
        for j in range(5):
            f = j / 4
            w = b + 0.16 * math.sin((i % 7) * 2.3 + j * 1.9)
            pts.append((14 + (rr + ln * f) * math.cos(w), 14 + (rr + ln * f) * math.sin(w)))
        p.light(p.line(pts, 1.5, 0.4), LAVA, 0.24, alpha=0.5)
        p.light(p.line(pts, 0.62, 0.14), LAVA, 0.78)
    d = np.clip((13.8 - r) / 5.4, 0, 1)
    p.light(~hole & (r < 13.8), FIRE, 0.22, alpha=d ** 1.5 * 0.5)
    E.lay_disc(s, 'gate', p)
    s.box('slab', all=rock(BASALT, 0.50, 1302, LAVA, t, 4, 0.15))
    s.box('slab2', all=rock(BASALT, 0.56, 1303, None))
    s.box('stone', all=rock(BASALT, 0.50, 1304, LAVA, t, 3, 0.16))
    s.box('chain', all=K.plate(STEEL, 0.25, 0.36, seed=1305, line=0.5, tex=0.14))
    s.box('cuff', all=K.plate(STEEL, 0.3, 0.44, seed=1306, line=0.5, tex=0.12))
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), FIRE, 7, t))
    E.star(s, ramp('#ff6a14', '#ffb84a', '#ffffff'))


def gears():
    parts = []
    # a great wheel on the ground, small ones that mesh with it and turn against it, others that stand upright in the air
    n = 20
    w = H.seg(10.6, n)
    for i in range(n):
        parts.append(E.ground((0, GROUND - 0.5, 0), 'spin', box((-w / 2, -0.7, 9.0), (w, 1.4, 2.6), 'rim'), box((-0.85, -0.55, 11.5), (1.7, 1.1, 1.5), 'tooth'), rot=[0, i * 360 / n, 0], rate=0.35))
    for i in range(5):
        parts.append(E.ground((0, GROUND - 0.5, 0), 'spin', box((-0.8, -0.5, 3.0), (1.6, 1.0, 6.2), 'spoke'), box((-1.3, -0.8, 5.0), (2.6, 1.5, 1.6), 'boss'), rot=[0, i * 72, 0], rate=0.35))
    parts.append(E.ground((0, GROUND - 0.5, 0), 'spin', *drum(0, 0, -0.9, 1.7, 3.4, 'hub'), rate=0.35))
    small = []
    for i, (deg, size, tex) in enumerate(((40, 7.5, 'flat'), (160, 6.5, 'flat2'), (280, 7.5, 'flat'))):
        r = 13.0 + size / 2 - 1.1
        n_ = {'flat': 12, 'flat2': 10}[tex]
        a = math.radians(deg)
        at = (r * math.sin(a), GROUND - 0.5, r * math.cos(a))
        small.append(E.ground(at, 'spin', *cog(tex, size / 2, n_, 1.2), rate=-0.35 * 24 / size, rot=[90, 0, 0]))
        small.append(E.ground(at, 'spin', *drum(0, 0, -1.1, 0.8, 1.2, 'hub'), rate=-0.35 * 24 / size))
    parts += small
    for i, (y, r, rr, tex, ph, rate) in enumerate(((13, 11.5, 2.75, 'wheel', 0.0, 0.42), (5, 12.5, 2.25, 'wheel2', 1.5, 0.42), (-3, 11.0, 2.75, 'wheel', 3.1, 0.42), (-9, 12.0, 2.0, 'wheel3', 4.7, 0.42), (9, 13.0, 2.0, 'wheel3', 3.9, -0.3), (0, 13.4, 2.25, 'wheel2', 0.8, -0.3))):
        parts.append(E.ground((0, y, r), 'orbit', box((-0.6, -0.6, -0.7), (1.2, 1.2, 1.4), 'pin'), phase=ph, rate=rate))
        parts.append(E.ground((0, y, r), 'turn', *cog(tex, rr, {'wheel': 9, 'wheel2': 8, 'wheel3': 7}[tex], 0.9), parent=len(parts) - 1, rate=(1.4, -1.8)[i % 2] * 2.7 / rr))
    # a ring of light with marks of a clock; steam from the ground
    parts += E.disc(19, 'dial', GROUND - 1.5, 4, rate=-0.2)
    for i, (x, z, k_) in enumerate(((9.0, 7.0, 1.3), (-10.0, 4.0, 1.1), (1.0, -11.0, 1.4))):
        parts.append({'bone': 'root', 'pivot': [x, GROUND - 1.0, z], 'scale': k_, 'anim': 'flicker', 'glow': True, 'phase': round(i * 2.0, 2), 'boxes': [box((-2.0, -4.6, 0), (4, 4.8, 0), 'steam'), box((0, -4.6, -2.0), (0, 4.8, 4), 'steamside')]})
    return {'slot': 'aura', 'name': 'Wirujące zębatki', 'nameEn': 'Whirling gears', 'density': 4, 'parts': parts}


def paint_gears(s, t):
    brass = lambda v, mat=BRASS, then=None: K.plate(mat, 0.4, v, seed=1311, tex=0.12, line=0.45, then=then)  # noqa: E731
    s.box('rim', all=brass(0.54, then=lambda q, f: (q.relief(q.rect(-1, 0.8, 99, 1.7), BRASS, 0.34, 0.25, amp=-0.3, drop=0), K.rivets(q, [(q.w / 2, 1.25)], COPPER, 0.32)) if f == 'top' else None))
    s.box('tooth', all=brass(0.62))
    s.box('spoke', all=brass(0.50, COPPER))
    s.box('boss', all=brass(0.62))
    for i in range(3):
        s.box(f'hub{i}', all=brass(0.58, COPPER))
    s.box('pin', all=brass(0.64, COPPER))

    for k_, mat, hub in (('flat', BRASS, COPPER), ('flat2', COPPER, BRASS), ('wheel', BRASS, COPPER), ('wheel2', COPPER, BRASS), ('wheel3', STEEL, BRASS)):
        paint_cog(s, k_, mat, hub, 0.62)
    q = s.pic(19, 19, seed=1312)
    GLOW = ramp('#b05a10', '#f0982a', '#ffc860', '#ffeab0', '#ffffff')
    E.halo_of(q, 9.5, 8.6, 3.0, GLOW, 0.3, 0.45)
    E.rings(q, 9.5, GLOW, (9.1, 0.16, 0.66), (6.9, 0.12, 0.5))
    for i in range(24):
        a = i * math.tau / 24
        r0, w_ = (7.3, 0.42) if i % 6 == 0 else (7.9, 0.24) if i % 2 == 0 else (8.3, 0.18)
        q.light(q.line([(9.5 + r0 * math.cos(a), 9.5 + r0 * math.sin(a)), (9.5 + 8.8 * math.cos(a), 9.5 + 8.8 * math.sin(a))], w_), GLOW, 0.72)
    E.lay_disc(s, 'dial', q, 4)
    paint_steam(s)


WATER = ramp('#02283e', '#064a68', '#0c7898', '#2aaec4', '#78dce0', '#c8f8f4', '#ffffff')
KOI = (ramp('#a83a14', '#e0581c', '#ff8038', '#ffb078', '#ffe0c8'), ramp('#8a94a8', '#bcc6d4', '#e2e8f0', '#f8fafc', '#ffffff'), ramp('#14141c', '#2a2a36', '#484858', '#747488', '#b0b0c4'), ramp('#a86a08', '#e0a020', '#ffcc48', '#ffe898', '#fffbe4'))


def koi(first, at, phase, rate, k_, tex):
    """A carp that swims round: its head leads, its tail beats after it. first: how many parts the aura has already."""
    way = 1 if rate > 0 else -1  # (forwards the way goes towards +x)
    b = lambda o, s_, name: box((round(o[0] if way < 0 else -(o[0] + s_[0]), 3), o[1], o[2]), s_, name, mirror=way > 0)  # noqa: E731
    body = E.ground(at, 'orbit', b((-3.4, -1.2, -1.15), (2.2, 2.3, 2.3), tex + 'head'), b((-1.3, -1.45, -1.35), (3.2, 2.8, 2.7), tex + 'body'), b((1.8, -1.05, -0.9), (2.0, 2.0, 1.8), tex + 'rear'), b((-0.6, -2.5, -0.05), (2.4, 1.2, 0.1), tex + 'fin'),
                    b((-1.4, 0.2, 1.2), (1.6, 0.1, 1.8), tex + 'flap'), b((-1.4, 0.2, -3.0), (1.6, 0.1, 1.8), tex + 'flap'), phase=phase, rate=rate, scale=k_)
    tail = E.ground((-3.6 * way, at[1] - 0.05, at[2]), 'sway', b((0, -1.5, -0.05), (2.6, 3.0, 0.1), tex + 'tail'), parent=first, phase=phase, rate=1.0)
    return [body, tail]


def koipond():
    parts = E.disc(28, 'water', GROUND, 4, rate=0.07)
    # a stream that winds up round the player, the carps swim along it
    parts += E.wall(GROUND - 2.0, 11.6, 12, 3.4, 'wave', 6, 0.5) + E.wall(GROUND - 12.0, 10.4, 12, 2.6, 'wave2', 6, -0.42, 0.3)
    for i, (y, r, ph, rate, k_, tex) in enumerate(((GROUND - 2.6, 11.0, 0.0, 0.5, 1.15, 'a'), (GROUND - 3.4, 11.8, 2.2, 0.5, 1.0, 'b'), (GROUND - 2.2, 10.6, 4.3, 0.5, 0.9, 'd'), (GROUND - 13.2, 10.4, 1.2, -0.42, 0.95, 'c'), (GROUND - 13.6, 10.8, 3.4, -0.42, 1.05, 'a'), (GROUND - 12.8, 10.0, 5.3, -0.42, 0.85, 'b'))):
        parts += koi(len(parts), (0, y, r), ph, rate, k_, tex)
    # lilies on the water, a lantern of paper that floats among them
    for i, (deg, r, k_) in enumerate(((20, 12.0, 1.0), (95, 12.8, 0.8), (170, 11.8, 0.95), (250, 12.6, 0.85), (320, 12.2, 0.75))):
        a = math.radians(deg)
        at = (r * math.sin(a), GROUND - 0.15, r * math.cos(a))
        parts.append(E.ground(at, '', box((-2.5, -0.3, -2.5), (5, 0.3, 5), 'pad'), parent=0, rot=[0, deg, 0], scale=k_))
        if i % 2 == 0:
            parts.append(E.ground((at[0], at[1] - 0.3, at[2]), '', *[box((-0.9, -1.1, -0.9), (1.8, 1.1, 1.8), 'bloom')], parent=0, rot=[0, deg + 45, 0], scale=k_))
            for j in range(4):
                parts.append(E.ground((at[0], at[1] - 0.3, at[2]), '', box((-0.9, -2.3, 0.5), (1.8, 2.3, 0.2), 'petal_'), parent=0, rot=[24, deg + j * 90, 0], scale=k_))
    for i, (deg, r) in enumerate(((60, 9.6), (215, 9.2))):
        a = math.radians(deg)
        at = (r * math.sin(a), GROUND - 0.4, r * math.cos(a))
        parts.append(E.ground(at, '', box((-1.7, -0.4, -1.7), (3.4, 0.6, 3.4), 'raft'), parent=0, rot=[0, deg, 0]))
        parts.append(E.ground(at, '', box((-1.2, -3.2, -1.2), (2.4, 2.9, 2.4), 'lantern'), parent=0, rot=[0, deg, 0], glow=True))
    parts += E.sparks(((18, 9, 0.26, 0.4), (11, 11, 0.22, -0.35), (4, 9, 0.28, 0.45), (-2, 12, 0.22, -0.4), (-7, 9, 0.24, 0.35)))
    return {'slot': 'aura', 'name': 'Karpie koi', 'nameEn': 'Koi carps', 'density': 4, 'frames': 6, 'fps': 6, 'parts': parts}


def paint_koipond(s, t):
    p = s.pic(28, 28, seed=1321)
    x, y = p.x - 14, p.y - 14
    d, a = np.hypot(x, y), np.arctan2(y, x)
    p.light(d < 13.8, WATER, 0.34 + 0.10 * np.sin(4 * a + d * 0.9) + 0.05 * np.sin(8 * a - 1.7 * d), alpha=np.clip((13.8 - d) / 3.6, 0, 1) * 0.62)
    for i, (r0, w, v, al) in enumerate(((13.2, 0.16, 0.66, 0.55), (11.3, 0.20, 0.76, 0.75), (8.9, 0.18, 0.66, 0.7), (6.2, 0.16, 0.62, 0.6), (3.4, 0.16, 0.6, 0.5))):
        rr = r0 + 0.30 * np.sin(a * 8 + i * 1.3 + math.tau * t * (1 if i % 2 else -1))
        p.light(np.abs(d - rr) < w, WATER, v, alpha=al)
    E.lay_disc(s, 'water', p, 4)
    for tex, r, high, seed in (('wave', 11.6, 3.4, 1322), ('wave2', 10.4, 2.6, 1323)):
        z, wide = E.ribbon(s, tex, r, 12, high, 6, seed)
        u = z.x / z.w * math.tau
        top = high * (0.24 + 0.13 * np.sin(u * 3 + math.tau * t) + 0.07 * np.sin(u * 7 - math.tau * t))
        low = high * (0.92 + 0.06 * np.sin(u * 4 - math.tau * t))
        m = (z.y > top) & (z.y < low)
        z.light(m, WATER, 0.38 + 0.18 * np.sin(u * 5 + z.y * 2.2 + math.tau * t), alpha=0.52)
        z.light(m & (z.y < top + 0.34), WATER, 0.95, alpha=0.95)
        z.light(m & (np.abs(z.y - (top + low) / 2 - 0.3 * np.sin(u * 6)) < 0.14), WATER, 0.80, alpha=0.7)
        E.hang_ribbon(s, tex, z, wide, 6)
    names = {k.split('~')[0] for k in s.areas}
    for j, (tex, base, spot) in enumerate((('a', KOI[1], KOI[0]), ('b', KOI[0], KOI[1]), ('c', KOI[1], KOI[2]), ('d', KOI[3], KOI[1]))):
        if tex + 'body' not in names:
            continue

        def skin(w, h, f, base=base, spot=spot, j=j):
            q = K.Pic(w, h, 4, seed=1330 + j)
            sc = 0.10 * np.sin(q.x * 7) * np.sin(q.y * 7)
            q.fill(q.all, base, 0.62 + K.FACE_LIGHT[f] + sc - (0.12 * q.y / max(h, 0.1) if SIDES(f) else 0), 0.3)
            n = q.noise(1.7, 1331 + j * 3 + len(f), 2)
            q.fill((n > 0.54) & (f != 'bottom'), spot, 0.56 + K.FACE_LIGHT[f] + sc, 0.3)
            return q

        def head(w, h, f, skin=skin):
            q = skin(w, h, f)
            if f in ('front', 'back'):
                q.put(q.ell(w * (0.34 if f == 'front' else 0.66), h * 0.38, 0.34), '#0c0c12')
                q.put(q.ell(w * (0.34 if f == 'front' else 0.66) - 0.1, h * 0.34, 0.13), '#ffffff')
            return q
        s.box(tex + 'body', all=skin)
        s.box(tex + 'rear', all=skin)
        s.box(tex + 'head', all=head)
        for part_ in ('fin', 'tail', 'flap'):
            def fin(w, h, f, part_=part_, base=base, spot=spot):
                q = K.Pic(w, h, 4, seed=1340)
                if min(w, h) < 0.5:
                    return q
                if part_ == 'tail':
                    m = q.poly([(0, h * 0.5 - 0.5), (w, 0), (w * 0.62, h / 2), (w, h), (0, h * 0.5 + 0.5)])
                elif part_ == 'fin':
                    m = q.poly([(0, h), (w * 0.3, 0), (w, h)])
                else:
                    m = q.ell(w / 2, h / 2, w / 2, h / 2)
                q.fill(m, base, 0.72 + 0.2 * np.sin(q.x * 9 + q.y * 3) * 0.4, 0.2)
                q.fill(q.edge(m), spot, 0.5, 0)
                return q
            s.box(tex + part_, all=fin)

    def pad(w, h, f):
        q = s.pic(w, h, seed=744)
        LEAF_ = ramp('#06281a', '#0e4a2c', '#1c7a42', '#48ac5c', '#9cdc86', '#e0ffc4')
        if SIDES(f):
            return q
        u, v = q.x - 2.5, q.y - 2.5
        r_, a_ = np.hypot(u, v), np.arctan2(v, u)
        m = (r_ < 2.45) & ~((np.abs(a_ - 0.8) < 0.22) & (r_ > 0.4))
        q.fill(m, LEAF_, 0.60 - 0.10 * r_ + 0.10 * (np.abs(((a_ / math.tau * 12) % 1) - 0.5) < 0.12), 0.4)
        q.fill(m & (r_ > 2.1), LEAF_, 0.84, 0)
        return q
    s.box('pad', all=pad)
    s.box('bloom', all=K.plate(ramp('#b06a10', '#f0b030', '#ffe080', '#fffbe0'), 0.3, 0.62, seed=1341, line=0.2))
    s.box('petal_', all=lambda w, h, f: (lambda q: (q.fill(q.poly([(0.2, h), (0, h * 0.4), (w / 2, 0), (w, h * 0.4), (w - 0.2, h)]) if f in ('front', 'back') else q.all & False, BLOSSOM, 0.44 + 0.5 * (1 - q.y / h), 0.2), q)[1])(s.pic(w, h)))
    s.box('raft', all=K.plate(WOOD, 0.3, 0.46, seed=1342, line=0.4))

    def paper(w, h, f):
        q = s.pic(w, h, seed=1343)
        q.light(q.all, ramp('#e0701a', '#ffb04a', '#ffe09a', '#fffbe6'), 0.66 - 0.5 * np.hypot(q.x - w / 2, q.y - h * 0.6) / h)
        if SIDES(f):
            q.put((q.x < 0.25) | (q.x > w - 0.25) | (q.y < 0.25) | (q.y > h - 0.25) | (np.abs(q.y - h / 2) < 0.13), '#4a1c0c')
        return q
    s.box('lantern', all=paper)
    E.star(s, ramp('#ffd070', '#fff0b8', '#ffffff'))


def runestones():
    parts = E.disc(28, 'circle', GROUND, 2, rate=0.14)
    parts += E.disc(15, 'inner', GROUND - 0.35, 4, rate=-0.4)
    n = 5
    for i in range(n):
        a = i * math.tau / n
        r = 11.8
        k_ = (1.0, 0.84, 0.94, 0.8, 0.9)[i]
        at = (r * math.sin(a), GROUND - 3.6, r * math.cos(a))
        # a standing stone in the air, its foot broken off; the sign on it burns
        st = E.ground(at, 'float', box((-2.3, -7.4, -1.1), (4.6, 7.4, 2.2), f'menhir{i}'), box((-1.7, -9.0, -0.95), (3.5, 1.7, 1.9), 'crown'), box((-1.5, -0.1, -0.8), (3.0, 1.4, 1.6), 'foot'), parent=0, rate=0.8, phase=round(i * 1.25, 2), rot=[0, math.degrees(a), 0], scale=k_)
        parts += [st, {**st, 'glow': True, 'boxes': [{**st['boxes'][0], 'tex': f'menhir{i}_g', 'inflate': 0.05}]}]
        parts.append(E.ground((at[0], GROUND, at[2]), '', box((-1.2, -4.6, 0), (2.4, 4.6, 0), 'beam'), box((0, -4.6, -1.2), (0, 4.6, 2.4), 'beamside'), parent=0, rot=[0, math.degrees(a), 0], glow=True))
        for j, (dx, dy, dz, q_) in enumerate(((2.6, 0.9, 0.4, 0.6), (-2.2, 1.6, -0.6, 0.5))):
            parts.append(E.ground((at[0] + dx, GROUND - 1.6 + dy * 0.4, at[2] + dz), 'float', box((-0.8, -0.7, -0.7), (1.6, 1.4, 1.4), 'chip'), parent=0, rate=1.3, phase=round(i + j * 1.7, 2), scale=q_))
    # lightning from stone to stone
    for i in range(3):
        parts.append(E.ground((0, GROUND - 9.0 - i * 2.5, 0), 'flicker', box((-7.0, -3, 9.6), (14, 6, 0), 'arc'), rot=[0, i * 144 + 36, 0], parent=0, rate=1.6, phase=round(i * 2.1, 2), glow=True))
    parts += E.sparks(((18, 12, 0.34, 0.9), (11, 9, 0.28, -0.8), (4, 12, 0.34, 0.7), (-4, 10, 0.28, -1.0), (-8, 12, 0.3, 0.8)))
    return {'slot': 'aura', 'name': 'Kamienie runiczne', 'nameEn': 'Runestones', 'density': 4, 'frames': 6, 'fps': 8, 'parts': parts}


def paint_runestones(s, t):
    p = s.pic(28, 28, seed=1351)
    E.halo_of(p, 14, 11.2, 3.2, RUNE, 0.30, 0.5)
    E.rings(p, 14, RUNE, (13.6, 0.20, 0.80), (12.9, 0.10, 0.5), (9.6, 0.10, 0.5), (9.1, 0.20, 0.76))
    for i in range(16):
        a = (i + 0.5) * math.tau / 16
        q = s.pic(4, 4)
        x, y = 14 + 11.25 * math.cos(a), 14 + 11.25 * math.sin(a)
        ca, sa = math.cos(a + math.pi / 2), math.sin(a + math.pi / 2)
        u, v = ((p.x - x) * ca + (p.y - y) * sa) / 0.48 + 2.5, (-(p.x - x) * sa + (p.y - y) * ca) / 0.48 + 2.5
        rows = SIGNS[(i % 8) % 6].split('/')
        m = np.zeros((p.H, p.W), bool)
        ok = (u >= 0) & (u < 5) & (v >= 0) & (v < 5)
        tb = np.array([[c == '#' for c in row] for row in rows])
        m[ok] = tb[v[ok].astype(int), u[ok].astype(int)]
        p.light(m, RUNE, 0.66 + 0.24 * math.sin(math.tau * t + (i % 8) * 0.8))
    E.outline(p, K.star_pts(14, 14, 9.0, 4.6, 8), 0.26, RUNE, 0.52)
    E.lay_disc(s, 'circle', p)
    q = s.pic(15, 15, seed=1352)
    d = np.hypot(q.x - 7.5, q.y - 7.5)
    q.light(d < 7.2, RUNE, 0.26, alpha=np.clip(1 - d / 7.2, 0, 1) ** 1.4 * 0.5)
    E.rings(q, 7.5, RUNE, (7.1, 0.18, 0.74), (3.0, 0.16, 0.7))
    E.outline(q, K.star_pts(7.5, 7.5, 7.0, 3.0, 4), 0.28, RUNE, 0.62)
    E.lay_disc(s, 'inner', q, 4)
    STONE = ramp('#14171f', '#262b37', '#3e4655', '#5b6577', '#808c9e', '#a9b4c3', '#d3dbe5')

    def menhir(w, h, f, i=0):
        q = K.plate(STONE, 0.6, 0.50, seed=1353 + i, line=0.5, tex=0.30)(w, h, f)
        K.cracks(q, q.all, 10, 1360 + i, STONE, 0, 0.0)
        if f in ('front', 'back'):
            run = 0.5 + 0.5 * math.sin(math.tau * t + i * 1.3)
            sign(q, i, w / 2, h * 0.46, 0.66, RUNE, 0.42 + 0.48 * run, 0.9)
            q.fill((q.y > h - 1.2) & (q.noise(0.9, 4, 2) > 0.52), ramp('#1a3a1c', '#2e6a30', '#58a04a', '#98d074'), 0.5, 0.5)
        return q
    for i in range(5):
        s.box(f'menhir{i}', all=lambda w, h, f, i=i: menhir(w, h, f, i))
    for k_ in ('crown', 'foot', 'chip'):
        s.box(k_, all=rock(STONE, 0.52, 1365, None))

    def beam(w, h, f):
        z = s.pic(w, h, seed=1366)
        if max(w, h) < 2 or f in ('top', 'bottom'):
            return z
        mid = np.clip(1 - np.abs(z.x - w / 2) / (w / 2), 0, 1)
        z.light(z.all, RUNE, 0.42 + 0.4 * mid, alpha=mid ** 1.2 * (z.y / h) ** 1.2 * 0.7)
        return z
    s.box('beam', front=beam, back=beam)
    s.box('beamside', left=beam, right=beam)
    q = s.pic(14, 6, seed=1367)
    bolt(q, [(0.4, 2.0), (4.5, 3.8), (9.0, 2.0), (13.6, 3.4)], RUNE, 9, 0.38, t, 1.0, 3)
    s.pane('arc', q)
    E.star(s, RUNE)


# ═════════════════════════════ hats ═════════════════════════════
def face_hole(q, f, top=3.4, side=0.0):
    """The opening of a hood or a helmet: cut out of its front."""
    if f == 'front':
        q.cut(q.rect(side, top, q.w - side, q.h + 1))


FLEECE = ramp('#7a6244', '#a68a64', '#cbb28c', '#e6d4b4', '#f6ead2', '#fffaee')


def aviator():
    b = H.Build()
    b.on(box((-4, -8, -4), (8, 8, 8), 'cap', inflate=0.95), box((-4.3, -9.9, -4.3), (8.6, 1.2, 8.6), 'roof'), box((-3.3, -10.7, -3.4), (6.6, 1.0, 6.8), 'peak'))
    # fleece that looks out round the face and under the flaps
    b.on(box((-4.9, -5.9, -5.35), (9.8, 1.0, 1.2), 'fleece'), box((-5.3, -5.9, -5.2), (1.1, 6.6, 1.5), 'fleece2'), box((4.2, -5.9, -5.2), (1.1, 6.6, 1.5), 'fleece2', mirror=True), box((-5.1, -0.4, -4.4), (10.2, 1.1, 9.6), 'fleece3'))
    b.on(box((-4, -8.1, -4), (8, 1.5, 8), 'strap', inflate=1.25))
    for x in (-1, 1):
        # goggles pushed up on the brow
        c = (x * 2.35, -7.6)
        b.on(*H.coin(c, 2.15, -6.9, 1.9, 'rim'))
        b.on(box((c[0] - 1.35, c[1] - 1.35, -7.15), (2.7, 2.7, 0.5), 'lens', mirror=x < 0))
        b.on(box((c[0] - 1.35, c[1] - 1.35, -7.15), (2.7, 2.7, 0.5), 'lens_g', 0.03, x < 0), glow=True)
        b.on(box((x * 4.7 - 0.5, -8.3, -6.1), (1.0, 1.5, 1.6), 'rivet'))
        # a round leather ear with a grille, its strap swings loose
        b.at((x * 5.0, -3.4, 0.3), *H.coin((0, 0), 2.2, -0.9, 0.9, 'ear'), rot=(0, -90 * x, 0))
        b.at((x * 5.3, 0.3, -2.6), box((-0.4, 0, -0.75), (0.6, 3.6, 1.5), 'tie'), box((-0.55, 3.0, -0.95), (0.9, 1.0, 1.9), 'buckle'), anim='dangle', rate=0.8, phase=1.0 + x)
    b.on(box((-0.5, -8.0, -6.9), (1.0, 0.8, 1.0), 'rivet'))
    # brass wings over the goggles, a little propeller that turns in the middle
    for x in (-1, 1):
        for i, (ln, deg) in enumerate(((3.6, 8), (3.0, 24), (2.3, 42))):
            b.at((x * 0.7, -10.2, -5.5), box((0 if x > 0 else -ln, -0.45, -0.3), (ln, 0.8, 0.5), 'feather', mirror=x < 0), rot=(0, 0, -x * deg))
    b.at((0, -10.3, -5.9), box((-2.0, -0.3, -0.3), (4.0, 0.6, 0.3), 'blade'), anim='turn', rate=6)
    b.at((0, -10.3, -5.9), *H.ball((0, 0, -0.2), 1.3, 'hub'))
    b.add(H.star((-3.2, -8.9, -7.3), 1.0, 1.4, 0.4))
    b.add(H.star((3.1, -6.9, -7.3), 3.4, 1.8, 0.32))
    return {'slot': 'hat', 'name': 'Pilotka', 'nameEn': 'Aviator cap', 'density': 4, 'parts': b.parts}


def paint_aviator(s, t):
    def hide_(v, seams=True):
        def fn(w, h, f):
            q = K.Pic(w, h, 4, seed=1401)
            g = q.noise(2.4, 1401 + len(f), 3) - 0.5
            q.fill(q.all, LEATHER, v + K.FACE_LIGHT[f] + 0.34 * g - 0.10 * (np.abs(q.noise(1.2, 9 + len(f), 2) - 0.5) < 0.03), 0.3)
            if seams and min(w, h) > 5:
                for x in ((w / 2,) if f != 'top' else (w * 0.3, w * 0.7)):
                    q.fill(np.abs(q.x - x) < 0.14, LEATHER, 0.16, 0)
                    K.stitches(q, [(x - 0.5, 0.2), (x - 0.5, h - 0.2)], '#e2b984', 0.8, 0.5)
                    K.stitches(q, [(x + 0.5, 0.2), (x + 0.5, h - 0.2)], '#e2b984', 0.8, 0.5)
            return q
        return fn

    def cap_(w, h, f):
        q = hide_(0.46)(w, h, f)
        face_hole(q, f, 3.9)
        return q
    s.box('cap', all=cap_)
    s.box('roof', all=hide_(0.52))
    s.box('peak', all=hide_(0.58))
    for k_ in ('fleece', 'fleece2', 'fleece3'):
        s.box(k_, all=H.fur(FLEECE, 0.62, 1402, 0.8, 0.9))
    s.box('strap', all=K.plate(ramp('#0e0805', '#20130b', '#382314', '#563820', '#7a5432'), 0.25, 0.5, seed=1403, line=0.45))
    for i in range(3):
        s.box(f'rim{i}', all=K.plate(BRASS, 0.4, 0.60, seed=1404, line=0.45))
        s.box(f'ear{i}', all=K.plate(LEATHER, 0.4, 0.56, seed=1405, line=0.4, then=lambda q, f: [q.put(q.ell(q.w / 2 + 0.8 * math.cos(a), q.h / 2 + 0.8 * math.sin(a), 0.2), '#160b05') for a in np.arange(6) * math.tau / 6] if f == 'front' and q.w == q.h else None))

    def lens(w, h, f):
        q = s.pic(w, h, seed=1406)
        m = q.ell(w / 2, h / 2, w / 2, h / 2) if f == 'front' else q.all
        q.fill(m, ramp('#1a2a10', '#35591c', '#62902c', '#a0c84c', '#e0f49a', '#ffffff'), 0.22 + 0.34 * q.y / h, 0.3)
        q.light(m & (np.abs(q.x + q.y * 0.9 - w * 0.72) < 0.34), ramp('#c8e878', '#f4ffd0', '#ffffff'), 0.8)
        q.light(m & (np.abs(q.x + q.y * 0.9 - w * 1.02) < 0.16), ramp('#c8e878', '#f4ffd0', '#ffffff'), 0.5)
        return q
    s.box('lens', all=lens)
    s.box('rivet', all=K.plate(BRASS, 0.3, 0.58, seed=1407, line=0.45))
    s.box('tie', all=K.plate(LEATHER, 0.2, 0.44, seed=1408, line=0.4))
    s.box('buckle', all=K.plate(BRASS, 0.25, 0.64, seed=1409, line=0.45))
    s.box('feather', all=K.plate(GOLD, 0.25, 0.64, seed=1410, line=0.4))
    s.box('blade', all=K.plate(STEEL, 0.2, 0.66, seed=1411, line=0.35))
    H.pearls(s, 'hub', GOLD, 0.62)
    H.shine(s)


def wolfhood():
    b = H.Build()
    b.on(box((-5.0, -11.8, -3.6), (10.0, 5.2, 9.4), 'skull'), box((-3.9, -12.8, -2.2), (7.8, 1.2, 7.0), 'crown'), box((-5.0, -7.0, 4.1), (10.0, 8.4, 1.8), 'rear'), box((-5.3, -7.4, -3.0), (1.5, 8.2, 7.6), 'side'), box((3.8, -7.4, -3.0), (1.5, 8.2, 7.6), 'side', mirror=True))
    # the muzzle over one's brow, its teeth hang down before the eyes' corners
    b.at((0, -9.0, -3.2), box((-3.0, -1.9, -4.6), (6.0, 2.9, 5.0), 'muzzle'), box((-2.1, -1.4, -7.4), (4.2, 2.2, 3.2), 'snout'), box((-1.2, -2.0, -8.0), (2.4, 1.3, 1.6), 'nose'), rot=(4, 0, 0))
    teeth = []
    for x in (-1, 1):
        for tx, z, k_ in ((1.6, -6.9, 1.25), (1.75, -5.6, 0.75), (2.5, -3.9, 0.95), (2.6, -2.8, 0.7)):
            teeth += [box((round(x * tx - 0.45 * k_, 3), 0.7, round(z - 0.4 * k_, 3)), (round(0.9 * k_, 3), round(1.0 * k_, 3), round(0.8 * k_, 3)), 'tooth0'), box((round(x * tx - 0.26 * k_, 3), round(0.7 + 1.0 * k_, 3), round(z - 0.24 * k_, 3)), (round(0.52 * k_, 3), round(0.8 * k_, 3), round(0.48 * k_, 3)), 'tooth1')]
    b.at((0, -9.0, -3.2), *teeth, rot=(4, 0, 0))
    for x in (-1, 1):
        b.at((x * 2.7, -10.5, -3.6), box((-1.0, -0.55, -0.3), (2.0, 1.1, 0.5), 'eye', mirror=x < 0), rot=(0, 0, x * -16), glow=True)
        b.at((x * 2.6, -11.5, -3.9), box((-1.7, -0.6, -0.5), (3.4, 1.0, 1.6), 'brow', mirror=x < 0), rot=(6, 0, x * -18))
        # ears that listen
        b.at((x * 3.5, -11.9, 1.2), box((-1.5, -2.8, -0.6), (3.0, 3.0, 1.3), 'ear', mirror=x < 0), box((-0.9, -4.4, -0.4), (1.8, 1.7, 0.9), 'ear2', mirror=x < 0), rot=(-4, 0, x * 13), anim='twitch', rate=1.0, phase=0.6 if x > 0 else 2.0)
        # tufts on the cheeks, the forelegs hang over the shoulders in front
        b.at((x * 5.2, -5.0, -1.6), box((0 if x > 0 else -1.5, -1.2, -1.4), (1.5, 2.8, 2.8), 'tuft', mirror=x < 0), rot=(0, 0, x * 16))
        b.at((x * 5.3, -1.0, 2.2), box((0 if x > 0 else -1.3, -1.2, -1.4), (1.3, 2.6, 2.8), 'tuft', mirror=x < 0), rot=(0, 0, x * 20))
        b.at((x * 4.4, 0.4, -3.5), box((-1.1, 0, -1.0), (2.2, 3.8, 2.0), 'leg', mirror=x < 0), box((-1.3, 3.6, -1.3), (2.6, 1.9, 2.5), 'paw', mirror=x < 0), *[box((-1.05 + 0.75 * i, 5.3, -1.45), (0.5, 0.9, 0.6), 'claw') for i in range(3)], anim='dangle', rate=0.7, phase=1.0 + x)
    return {'slot': 'hat', 'name': 'Kaptur wilka', 'nameEn': 'Wolf hood', 'density': 4, 'parts': b.parts}


def paint_wolfhood(s, t):
    for k_, v, sz, ln in (('crown', 0.42, 1.5, 1.8), ('rear', 0.48, 1.6, 2.1), ('side', 0.54, 1.4, 1.9), ('brow', 0.40, 0.9, 1.0), ('tuft', 0.70, 1.0, 1.4), ('leg', 0.54, 1.0, 1.3), ('paw', 0.74, 0.9, 1.0)):
        s.box(k_, all=H.fur(WOLF, v, 1421, sz, ln))

    def skull(w, h, f):
        q = H.fur(WOLF, 0.50, 1422, 1.3, 1.6)(w, h, f)
        if f == 'front':
            # a light mask round dark eyes
            K.fur(q, q.poly([(0, h), (0, h * 0.50), (w * 0.24, h * 0.34), (w / 2, h * 0.62), (w * 0.76, h * 0.34), (w, h * 0.50), (w, h)]), WOLF, 0.76, 5, 0.9, 1.0)
            for x in (w * 0.23, w * 0.77):
                q.put(q.ell(x, 1.5, 1.5, 0.95), '#0b0c11', 0.9)
        return q
    s.box('skull', all=skull)
    s.box('muzzle', all=H.fur(WOLF, 0.64, 1423, 0.9, 1.0))
    s.box('snout', all=H.fur(WOLF, 0.72, 1424, 0.7, 0.8))
    s.box('nose', all=K.plate(DARK, 0.5, 0.34, seed=1425, line=0.25, amp=0.7, then=lambda q, f: [q.put(q.ell(x, 0.75, 0.28), '#000000') for x in (0.7, 1.7)] if f == 'front' else None))
    for k_ in ('tooth0', 'tooth1', 'claw'):
        s.box(k_, all=K.plate(BONE, 0.25, 0.80, seed=1426, line=0.25))

    def eye(w, h, f):
        q = s.pic(w, h, seed=1427)
        if f == 'front':
            q.light(q.ell(w / 2, h / 2, w / 2, h / 2), ramp('#b06a00', '#f8b020', '#ffe070', '#fffbe0'), 0.66, halo=0.9)
            q.put(q.ell(w / 2, h / 2, 0.2, h * 0.42), '#1a0c00')
        return q
    s.box('eye', all=eye)

    def ear(w, h, f):
        q = H.fur(WOLF, 0.44, 1428, 0.8, 0.9)(w, h, f)
        if f == 'front':
            q.fill(q.rect(w * 0.24, 0.3 if w < 2.4 else -1, w * 0.76, h + 1), ramp('#3a1c20', '#6e3a3e', '#a8686a', '#d8a09c'), 0.46 + 0.2 * (1 - q.y / h), 0.3)
        return q
    s.box('ear', all=ear)
    s.box('ear2', all=ear)


BRONZE = ramp('#1e0f06', '#40230c', '#6e4216', '#a06a26', '#cb963e', '#eec26a', '#ffeab4')
CREST = [(0.6, 7.0), (0.0, 4.4), (1.0, 2.0), (3.2, 0.5), (6.0, 0.0), (9.2, 0.4), (12.0, 1.8), (14.0, 4.2), (15.0, 7.2), (15.4, 10.6), (15.0, 13.6), (13.0, 13.8), (12.6, 10.4), (11.8, 7.6), (9.6, 5.4), (6.6, 4.4), (3.6, 4.8), (2.4, 6.0), (2.2, 7.4)]


def spartan():
    b = H.Build()
    b.on(box((-4, -8, -4), (8, 8, 8), 'helm', inflate=1.0), box((-4.4, -9.9, -4.2), (8.8, 1.2, 8.8), 'roof'), box((-3.4, -10.7, -3.2), (6.8, 1.0, 7.0), 'top'))
    # thick rims round the eyes, a long nose guard, cheeks that come forward
    b.on(box((-4.9, -6.3, -5.6), (9.8, 1.1, 0.9), 'browrim'), box((-0.65, -6.2, -5.85), (1.3, 5.2, 1.1), 'nose'))
    for x in (-1, 1):
        b.on(box((x * 3.05 - 2.05, -3.2, -5.5), (4.1, 4.6, 0.9), 'cheek', mirror=x < 0), box((x * 5.0 - 0.45, -3.4, -5.0), (0.9, 4.9, 6.0), 'wall', mirror=x < 0))
        b.at((x * 2.7, -5.9, -5.7), box((-1.8, -0.4, -0.35), (3.6, 0.8, 0.7), 'lid', mirror=x < 0), rot=(0, 0, x * -9))
        b.at((x * 5.15, -6.6, 1.2), *H.coin((0, 0), 1.7, -0.7, 0.8, 'disc'), rot=(0, -90 * x, 0))
    b.on(box((-5.1, -1.2, 3.0), (10.2, 2.4, 2.4), 'nape'))
    # the crest: a bronze holder along the crown, red horsehair that falls down the back
    b.at((0, -16.2, -5.6), *E.slab('crest', 16, 14, 1.7, CREST, (0, 0, -0.85)), rot=(0, -90, 0))
    b.on(box((-0.7, -11.9, -4.4), (1.4, 1.6, 8.6), 'holder'), box((-0.7, -10.8, 3.6), (1.4, 6.0, 2.0), 'holder2'))
    b.add(H.star((-3.4, -9.4, -5.4), 1.0, 1.5, 0.4))
    return {'slot': 'hat', 'name': 'Hełm Spartanina', 'nameEn': 'Spartan helmet', 'density': 4, 'parts': b.parts}


def paint_spartan(s, t):
    def bronze(v=0.52, then=None, seed=1431, tex=0.2):
        return K.plate(BRONZE, 0.5, v, seed=seed, tex=tex, line=0.45, amp=0.5, then=then)

    def helm(q, f):
        if f == 'front':
            # eyes and the slot between the cheeks
            for x in (-1, 1):
                q.cut(q.poly([(5 + x * 0.6, 3.3), (5 + x * 3.9, 3.0), (5 + x * 4.0, 4.6), (5 + x * 2.2, 5.6), (5 + x * 0.6, 5.4)]))
            q.cut(q.rect(4.1, 5.0, 5.9, 11))
        elif f in ('left', 'right'):
            E.knot_line(q, spline([(1.6, 7.6), (3.6, 6.2), (6.2, 6.4), (7.8, 8.0), (6.6, 9.0)]), 0.3, BRONZE, 0.80)
        elif f == 'back':
            q.relief(q.rect(-1, 6.0, 11, 6.5), BRONZE, 0.66, 0.2, line=0.3)
    s.box('helm', all=bronze(0.50, helm))
    s.box('roof', all=bronze(0.56))
    s.box('top', all=bronze(0.60))
    s.box('browrim', all=bronze(0.66, lambda q, f: K.rivets(q, [(x, q.h / 2) for x in np.arange(0.7, q.w, 1.05)], BRONZE, 0.24) if f == 'front' else None))
    s.box('nose', all=bronze(0.64))
    s.box('cheek', all=bronze(0.54, lambda q, f: (q.cut(q.poly([(4.1, 2.6), (4.1, 5), (2.6, 5)]) | q.poly([(0, 3.8), (0, 5), (0.9, 5)])), E.knot_line(q, spline([(0.7, 1.0), (1.9, 0.8), (2.9, 1.6), (2.6, 3.0), (1.5, 3.5)]), 0.28, BRONZE, 0.80)) if f == 'front' else None))
    s.box('wall', all=bronze(0.48))
    s.box('lid', all=bronze(0.72))
    s.box('nape', all=bronze(0.50))
    for i in range(3):
        s.box(f'disc{i}', all=bronze(0.64, lambda q, f: q.relief(q.ell(q.w / 2, q.h / 2, 0.7), BRONZE, 0.34, 0.4, amp=-0.5, line=0.4) if f == 'front' and q.w == q.h else None))
    for k_ in ('holder', 'holder2'):
        s.box(k_, all=bronze(0.60))
    HAIR = ramp('#22020a', '#4e0612', '#8a0c1a', '#c41a24', '#ee4038', '#ff8670')
    p = s.pic(16, 14, seed=1432)
    m = E.shape_of('crest', p)
    # strands that stand up from the holder; their direction turns with the crest
    a = np.arctan2(p.y - 7.5, p.x - 6.6)
    d = np.hypot(p.x - 6.6, p.y - 7.5)
    u = (a / math.tau * 62) % 1
    n = p.noise(0.8, 3, 2)
    p.fill(m, HAIR, 0.34 + 0.055 * d + 0.30 * (np.abs(u - 0.5) - 0.25) + 0.24 * (n - 0.5), 0.3)
    p.fill(m & (np.floor(a / math.tau * 62) % 9 == 0), HAIR, 0.18, 0.2)
    p.fill(p.edge(m), HAIR, 0.66, 0.3)
    E.cutout(s, 'crest', p)
    H.shine(s)


def ramhorns():
    b = H.Build()
    first = 0
    b.on(box((-4, -8, -4), (8, 2.2, 8), 'band', inflate=0.85), *[box((x * 3.9 - 1.6, -9.3, -3.4), (3.2, 2.6, 5.4), 'base', mirror=x < 0) for x in (-1, 1)])
    n = 11
    for x in (-1, 1):
        pts = []
        for i in range(n + 1):
            f = i / n
            a = math.radians(-128 + 372 * f)
            r = 4.9 - 2.9 * f
            pts.append((x * (3.4 + 5.0 * f ** 0.85), -6.4 + r * math.sin(a), 2.4 + r * math.cos(a)))
        b.tube(pts, [3.2 - 2.1 * (i / (n - 1)) ** 1.1 for i in range(n)], 'ram' if x > 0 else 'ram', lap=0.34)
    horns = b.parts[1:]
    b.parts += lit(b.parts[first:1] + horns, 0.05)
    # a heart of fire on the brow, embers that rise between the horns
    b.at((0, -7.6, -5.2), *H.coin((0, 0), 1.5, -0.6, 0.9, 'seat'))
    b.at((0, -7.6, -5.9), box((-0.9, -0.9, -0.2), (1.8, 1.8, 0.5), 'heart'), rot=(0, 0, 45), glow=True, anim='pulse')
    for i, (x, y, z, k_) in enumerate(((0.0, -9.0, -3.4, 0.62), (-2.2, -9.0, -1.0, 0.5), (2.2, -9.0, -0.6, 0.54), (0.4, -9.0, 2.4, 0.66))):
        b.add(flames('head', (x, y, z), k_, round(i * 1.7, 2)))
    H.orbit(b, 5, 4.6, -12.0, (1.3, 1.0), 'star', 5, (0.3, 0.22), 1.6)
    return {'slot': 'hat', 'name': 'Rogi władcy ognia', 'nameEn': 'Horns of the fire lord', 'density': 4, 'frames': 6, 'fps': 7, 'parts': b.parts}


def paint_ramhorns(s, t):
    n = H.segments(s, 'ram')
    for i in range(n):
        def horn_(w, h, f, i=i):
            q = K.Pic(w, h, 4, seed=1441 + i)
            ring = ((q.y + 0.25 * np.sin(q.x * 2.2 + i)) % 1.0)
            side = np.cos((q.x / w - 0.40) * math.pi * 0.9) * 0.22 - 0.10
            q.fill(q.all, BASALT, 0.34 + 0.30 * i / n + side + np.where(ring < 0.30, -0.20, 0.05) + K.FACE_LIGHT[f] * 0.7 + 0.14 * (q.noise(1.0, i, 2) - 0.5), 0.35)
            if i < n - 2:
                run = 0.5 + 0.5 * np.sin(math.tau * (t - (i + 1 - q.y / h) / n * 2))
                q.light((ring < 0.16) & (q.noise(1.5, 30 + i, 2) > 0.44), LAVA, 0.28 + 0.56 * run, halo=0.55)
            return q
        s.box(f'ram{i}', all=horn_)
    b_ = s.pic(32, 2.2, wrap=True, seed=1452)
    b_.fill(b_.all, BASALT, 0.46 + 0.3 * (b_.noise(1.2, 3, 3) - 0.5), 0.3)
    K.cracks(b_, b_.all, 34, 23, LAVA, t, 0.13, halo=0.5)
    b_.fill((b_.y < 0.25) | (b_.y > 1.95), BASALT, 0.72, 0.2)
    s.box('band', ring=b_)
    s.box('base', all=rock(BASALT, 0.5, 1453, LAVA, t, 4, 0.13))
    for i in range(3):
        s.box(f'seat{i}', all=K.plate(DARK, 0.35, 0.5, seed=1454, line=0.5))
    s.box('heart', all=K.glowing(LAVA, v=0.6, t=t))
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), FIRE, 11, t))
    H.shine(s, mat=ramp('#ff6a14', '#ffb84a', '#ffffff'))


# ═════════════════════════════ the face ═════════════════════════════
JET = ramp('#040408', '#0a0a12', '#14141e', '#22222f', '#363648', '#585870', '#9494ae', '#dcdcf0')
JACKAL = [(5, 0.6), (3.0, 0.2), (1.2, 1.0), (0.2, 3.0), (0.3, 5.4), (1.2, 7.4), (2.4, 8.8), (5, 9.4)]


def anubis():
    parts = [part('head', (0, 0, 0), *E.slab('mask', 10, 9.5, 0.8, E.wings_of(JACKAL, 10), (-5, -9.0, -5.2)))]
    # a long muzzle, a gold band over its nose, its jaw
    parts.append(E.worn(box((-2.1, -5.2, -8.6), (4.2, 2.9, 3.8), 'muzzle'), box((-1.7, -4.7, -11.4), (3.4, 2.1, 3.2), 'snout'), box((-1.0, -5.0, -12.0), (2.0, 1.1, 1.3), 'nose'), box((-1.5, -2.7, -10.6), (3.0, 1.0, 5.6), 'jaw'), box((-0.55, -6.6, -6.2), (1.1, 1.8, 1.2), 'ridge')))
    for q in (1, -1):
        parts.append(E.worn(box((-1.5, -0.5, -0.45), (3.0, 1.0, 0.6), 'eye'), at=(q * 2.5, -5.9, -5.35), rot=[0, 0, -q * 14], glow=True))
        parts.append(E.worn(box((-1.9, -0.9, -0.3), (3.8, 0.5, 0.7), 'kohl'), box((-1.9, 0.5, -0.3), (3.8, 0.4, 0.7), 'kohl'), box((1.6 if q > 0 else -3.0, 0.1, -0.3), (1.4, 0.45, 0.6), 'kohl'), at=(q * 2.5, -5.9, -5.35), rot=[0, 0, -q * 14]))
        # tall ears lined with gold, they turn a little
        parts.append({**E.worn(box((-1.35, -4.4, -0.55), (2.7, 4.6, 1.1), 'ear', mirror=q < 0), box((-0.95, -7.0, -0.45), (1.9, 2.7, 0.9), 'ear2', mirror=q < 0), box((-0.45, -8.4, -0.35), (0.9, 1.5, 0.7), 'ear3', mirror=q < 0), at=(q * 3.0, -8.4, -4.7), rot=[-7, q * 12, q * 9]), 'anim': 'twitch', 'rate': 1.1, 'phase': 0.5 if q > 0 else 2.2})
        # striped cloth at its sides, a bead at the end
        parts.append(E.worn(box((-0.75, 0, -0.9), (1.5, 6.6, 1.8), 'lappet', mirror=q < 0), box((-0.9, 6.4, -1.05), (1.8, 0.8, 2.1), 'clasp', mirror=q < 0), at=(q * 5.1, -5.2, -4.4), rot=[0, 0, -q * 3]))
    parts.append(E.worn(box((-1.2, -9.9, -5.6), (2.4, 2.4, 0.9), 'sunseat')))
    parts.append(E.worn(box((-0.7, -9.4, -5.85), (1.4, 1.4, 0.5), 'sun'), glow=True, anim='pulse'))
    parts.append(E.band(y=-6.2))
    parts += E.cords()
    parts.append(glint('head', (-3.4, -7.4, -5.9), 1.0, 1.7, 0.5, hide='head'))
    return {'slot': 'face', 'name': 'Maska Anubisa', 'nameEn': 'Mask of Anubis', 'density': 4, 'parts': parts}


def paint_anubis(s, t):
    jet = lambda v=0.40, then=None, seed=1461: K.plate(JET, 0.45, v, seed=seed, line=0.3, amp=0.6, tex=0.06, then=then)  # noqa: E731
    p = s.pic(10, 9.5, seed=1460)
    m = E.shape_of('mask', p)
    p.relief(m, JET, 0.40, 0.8, amp=0.6, line=0.3, drop=0)
    for q in (-1, 1):
        X = lambda x: 5 + q * x  # noqa: E731, B023
        E.knot_line(p, spline([(X(0.9), 1.2), (X(2.6), 1.0), (X(4.0), 2.4), (X(4.4), 4.4), (X(3.8), 6.6), (X(2.4), 8.0)]), 0.34, GOLD, 0.66)
        for i in range(3):
            y = 5.6 + 0.8 * i
            p.relief(p.poly([(X(2.0), y), (X(3.7 - 0.3 * i), y - 0.5), (X(3.5 - 0.3 * i), y + 0.05), (X(2.0), y + 0.45)]), (LAPIS, TURQ, CARNEL)[i], 0.58, 0.2, line=0.35)
    E.cutout(s, 'mask', p)
    s.box('muzzle', all=jet(0.42, lambda q, f: q.relief(q.rect(-1, q.h - 1.0, 99, q.h - 0.55), GOLD, 0.66, 0.2, line=0.35) if SIDES(f) else (q.relief(q.rect(q.w / 2 - 0.35, -1, q.w / 2 + 0.35, 99), GOLD, 0.66, 0.2, line=0.35) if f == 'top' else None)))
    s.box('snout', all=jet(0.46, lambda q, f: q.relief(q.rect(-1, q.h - 0.75, 99, q.h - 0.35), GOLD, 0.66, 0.2, line=0.35) if SIDES(f) else None))
    s.box('jaw', all=jet(0.34))
    s.box('nose', all=K.plate(GOLD, 0.4, 0.60, seed=1462, line=0.4))
    for k_ in ('ridge', 'kohl', 'clasp', 'sunseat'):
        s.box(k_, all=K.plate(GOLD, 0.3, 0.64, seed=1463, line=0.4))

    def eye(w, h, f):
        q = s.pic(w, h, seed=1464)
        if f == 'front':
            q.light(q.all, TEAL, 0.72, halo=0.8)
            q.put(q.ell(w / 2, h / 2, 0.42, 0.46), '#02161a')
        return q
    s.box('eye', all=eye)

    def ear(w, h, f):
        q = jet(0.40)(w, h, f)
        if f == 'front':
            q.relief(q.rect(w * 0.24, 0.25 if w < 2.5 else -1, w * 0.76, h + 1), GOLD, 0.58, 0.3, line=0.35, drop=0)
            q.fill(np.abs(q.x - w / 2) < 0.14, GOLD, 0.34, 0)
        return q
    for k_ in ('ear', 'ear2', 'ear3'):
        s.box(k_, all=ear)

    def lappet(w, h, f):
        q = s.pic(w, h, seed=1465)
        u = (q.y / 1.1) % 1
        q.fill(q.all, GOLD, 0.60 + K.FACE_LIGHT[f], 0.2)
        q.fill(u < 0.5, LAPIS, 0.54 + K.FACE_LIGHT[f], 0.2)
        return q
    s.box('lappet', all=lappet)
    s.box('sun', all=K.glowing(CARNEL, v=0.66))
    E.paint_band(s, JET, GOLD)
    E.paint_cords(s, ramp('#050b34', '#0a1a66', '#14349c', '#2a5ad0', '#5a8cf0'), GOLD)
    E.star(s)


SHADES = ('##############', '######..######', '.#####..#####.', '..###....###..')


def pixelshades():
    step = 0.75
    cells = np.array([[c == '#' for c in row] for row in SHADES])
    w, h = 14 * step, 4 * step
    parts = [E.worn(*E.slab('shades', w, h, 0.9, None, (-w / 2, -5.6, -5.6), step=step, cells=cells))]
    parts.append({**parts[0], 'boxes': [{**b, 'tex': b['tex'] + '_g', 'inflate': 0.04} for b in parts[0]['boxes']], 'glow': True})
    for q in (1, -1):
        parts.append(E.worn(box((q * 4.875 - 0.375, -5.6, -4.8), (0.75, 0.75, 3.75), 'arm'), box((q * 4.875 - 0.375, -4.85, -1.35), (0.75, 0.75, 3.75), 'arm'), box((q * 4.875 - 0.375, -4.1, 2.1), (0.75, 1.5, 0.75), 'arm')))
    # a few loose pixels that still have to fall into place
    for i, (x, y, z) in enumerate(((-6.6, -7.4, -4.8), (6.9, -3.6, -4.2), (5.9, -8.0, -5.2), (-6.2, -2.4, -5.0))):
        parts.append({'bone': 'head', 'pivot': [x, y, z], 'anim': 'float', 'rate': 1.5, 'phase': round(i * 1.6, 2), 'hide': 'head', 'glow': True, 'boxes': [box((-0.375, -0.375, -0.375), (0.75, 0.75, 0.75), f'bit{i % 2}')]})
    return {'slot': 'face', 'name': 'Pikselowe okulary', 'nameEn': 'Pixel shades', 'density': 4, 'frames': 8, 'fps': 7, 'parts': parts}


def paint_pixelshades(s, t):
    step = 0.75
    p = s.pic(14 * step, 4 * step, seed=1471)
    m = E.shape_of('shades', p)
    X, Y = np.floor(p.x / step), np.floor(p.y / step)
    p.put(m, '#0c0c12')
    p.put(m & (Y == 0), '#1c1c28')
    p.put(p.edge(m), '#46466a')
    # the light goes over both lenses, pixel by pixel; a rainbow runs along the top
    i = int(round(t * 8)) % 8
    for x0 in (1, 9):
        for dx, dy in ((0, 1), (1, 1), (1, 2), (3, 1), (2, 2)):
            x = (dx + i) % 8
            if x < 5:
                p.light(m & (X == x0 + x - 1 + (x0 == 9)) & (Y == dy), ramp('#ffffff', '#ffffff'), 0.5, alpha=0.95)
    for j, col in enumerate(('#ff4a6a', '#ffb030', '#ffe84a', '#4ae07a', '#40b0ff', '#a06aff')):
        p.light(m & (Y == 0) & (((X - i * 2) % 16) == j), ramp(col, col), 0.5)
    E.cutout(s, 'shades', p)
    s.box('arm', all=lambda w, h, f: (lambda q: (q.put(q.all, '#1c1c28' if f == 'top' else '#0c0c12'), q)[1])(s.pic(w, h)))
    for j, col in enumerate(('#ff4a6a', '#40b0ff')):
        s.box(f'bit{j}', all=K.glowing(ramp(col, col, '#ffffff'), v=0.5))


PLAGUE = [(5, 0.0), (2.8, 0.2), (1.0, 1.2), (0.1, 3.2), (0.2, 5.8), (1.0, 7.8), (2.4, 9.2), (5, 9.8)]
HIDE = ramp('#0d0806', '#1e130d', '#352217', '#523724', '#765338', '#a07a56', '#ccaa82')


def plaguemask():
    parts = [part('head', (0, 0, 0), *E.slab('mask', 10, 10, 0.9, E.wings_of(PLAGUE, 10), (-5, -9.2, -5.3)))]
    # the beak, stuffed with herbs: it bends down to a point
    pts = [(0, -3.9, -5.0), (0, -3.5, -7.4), (0, -2.7, -9.7), (0, -1.5, -11.7), (0, 0.0, -13.2)]
    for i, (a, b_) in enumerate(zip(pts, pts[1:])):
        w = (4.4, 3.5, 2.6, 1.7)[i]
        parts.append(onface(E.rod('head', a, b_, w, f'beak{i}', deep=w * 0.95, over=0.35)))
    # seams, a brass tip, breathing holes with smoke
    parts.append(onface(E.rod('head', (0, -0.2, -13.1), (0, 1.0, -13.8), 1.0, 'tip')))
    for q in (1, -1):
        c = (q * 2.5, -5.9)
        parts.append(E.worn(*H.coin(c, 1.75, -6.5, 1.5, 'rim')))
        parts.append(E.worn(box((c[0] - 1.05, c[1] - 1.05, -6.7), (2.1, 2.1, 0.4), 'lens', mirror=q < 0), glow=True))
        parts.append(E.worn(box((q * 4.9 - 0.3, -6.5, -5.2), (0.6, 1.3, 9.8), 'strap'), box((q * 4.9 - 0.45, -6.7, -1.4), (0.9, 1.7, 1.5), 'buckle'), box((q * 4.8 - 0.3, -2.9, -5.0), (0.6, 1.2, 9.6), 'strap'), box((q * 4.8 - 0.45, -3.1, -1.0), (0.9, 1.6, 1.4), 'buckle')))
        parts.append({'bone': 'head', 'pivot': [q * 2.0, -4.0, -9.0], 'scale': 0.55, 'anim': 'flicker', 'glow': True, 'hide': 'head', 'phase': 1.0 + q, 'rot': [0, 0, q * 34], 'boxes': [box((-2.0, -4.6, 0), (4, 4.8, 0), 'steam'), box((0, -4.6, -2.0), (0, 4.8, 4), 'steamside')]})
    parts.append(E.worn(box((-4.9, -6.5, 4.5), (9.8, 1.3, 0.6), 'strap'), box((-4.8, -2.9, 4.4), (9.6, 1.2, 0.6), 'strap')))
    return {'slot': 'face', 'name': 'Maska doktora plagi', 'nameEn': 'Plague doctor’s mask', 'density': 4, 'parts': parts}


def onface(p):
    return {**p, 'hide': 'head'}


def paint_plaguemask(s, t):
    def hide_(v, seed, then=None):
        def fn(w, h, f):
            q = K.Pic(w, h, 4, seed=seed)
            g = q.noise(1.8, seed + len(f), 3) - 0.5
            q.fill(q.all, HIDE, v + K.FACE_LIGHT[f] * 1.1 + 0.36 * g - 0.12 * (np.abs(q.noise(1.0, seed + 7, 2) - 0.5) < 0.035), 0.3)
            if then:
                then(q, f)
            return q
        return fn
    p = s.pic(10, 10, seed=1481)
    m = E.shape_of('mask', p)
    p.relief(m, HIDE, 0.46, 0.8, amp=0.5, line=0.5, drop=0, tex=(p.noise(1.6, 4, 3) - 0.5) * 0.34)
    for q in (-1, 1):
        X = lambda x: 5 + q * x  # noqa: E731, B023
        way = spline([(X(0.4), 0.6), (X(1.2), 1.6), (X(3.6), 2.0), (X(4.4), 3.8)])
        p.fill(p.line(way, 0.25), HIDE, 0.12, 0)
        K.stitches(p, way, '#caa878', 0.6, 0.6)
        way = spline([(X(2.2), 5.6), (X(3.4), 6.6), (X(2.8), 8.4), (X(1.4), 9.2)])
        p.fill(p.line(way, 0.25), HIDE, 0.12, 0)
        K.stitches(p, way, '#caa878', 0.6, 0.6)
    E.cutout(s, 'mask', p)

    def seams(q, f):
        if SIDES(f):
            q.fill(np.abs(q.x - q.w / 2) < 0.13, HIDE, 0.14, 0)
            K.stitches(q, [(q.w / 2, 0.1), (q.w / 2, q.h - 0.1)], '#caa878', 0.6, 0.7)
            if f in ('left', 'right') and q.w > 2.4:
                for y in (0.9, 1.7):
                    q.put(q.ell(q.w * 0.28, y, 0.24), '#050302')
    for i in range(4):
        s.box(f'beak{i}', all=hide_(0.52 - 0.02 * i, 1482 + i, seams))
    s.box('tip', all=K.plate(BRASS, 0.3, 0.62, seed=1486, line=0.4))
    for i in range(3):
        s.box(f'rim{i}', all=K.plate(BRASS, 0.35, 0.58, seed=1487, line=0.45))

    def lens(w, h, f):
        q = s.pic(w, h, seed=1488)
        if f == 'front':
            GREEN = ramp('#0a4a12', '#1c9a24', '#5ce04a', '#c8ffa0', '#ffffff')
            d = np.hypot(q.x - w / 2, q.y - h / 2)
            q.light(d < w / 2, GREEN, 0.66 - 0.3 * d, halo=0.9)
            q.light((np.abs(q.x + q.y - w * 0.72) < 0.2) & (d < w / 2), GREEN, 0.98)
        return q
    s.box('lens', all=lens)
    s.box('strap', all=hide_(0.30, 1489))
    s.box('buckle', all=K.plate(BRASS, 0.25, 0.60, seed=1490, line=0.45))
    q = s.pic(4, 4.8, seed=1184)
    d = np.hypot((q.x - 2.0) / 1.7, (q.y - 2.3) / 2.2)
    q.light(d < 1, ramp('#3a8a3c', '#7ad070', '#c8f8b8', '#ffffff'), 0.55 + 0.4 * (q.noise(1.0, 2, 2) - 0.5), alpha=np.clip(1 - d, 0, 1) ** 1.1 * 0.5)
    s.cross('steam', q)


# ═════════════════════════════ shoes ═════════════════════════════
POP = ramp('#8a1a5a', '#d83a8c', '#ff6ab0', '#ffa8d0', '#ffdcec')
CREAM = ramp('#8a8698', '#b8b4c4', '#dcd8e4', '#f2eff6', '#fcfbfe', '#ffffff')


def rollerskates():
    more = C.on_foot(lambda: [box((-2.6, 9.5, -4.0), (4.55, 1.6, 6.7), 'hull'), box((-2.35, 8.6, -3.6), (4.25, 1.1, 1.9), 'toe'), box((-1.0, 3.4, -3.15), (2.0, 5.4, 0.8), 'tongue')] + C.laces(5, y0=4.4, step=0.95, z=-3.4, lean=0.05))
    more += C.leg_band('cuff', 2.9, 1.3, 1.05, hide='feet') + C.leg_band('stripe', 6.2, 0.9, 0.85, hide='feet')
    # an axle before and behind, two fat wheels on each: they turn
    for z in (-2.5, 1.7):
        more += C.on_foot(lambda: [box((-3.3, 10.75, -0.35), (4.9, 0.7, 0.7), 'axle')], at=(0, 0, z))
        for side, x in ((-1, -3.05), (1, 1.15)):
            more += C.on_foot(lambda: cog_wheel(1.35, 1.3), at=(x, 11.05, z), anim='roll', rate=-2.4)
            more += C.on_foot(lambda: [box((-0.75, -0.45, -0.45), (1.5, 0.9, 0.9), 'hub')], at=(x, 11.05, z), glow=True)
    more += C.on_foot(lambda: [box((-0.8, 9.9, -5.0), (1.6, 1.5, 1.4), 'stopper')])
    more += C.on_foot(lambda: [box((-1.4, -0.35, -0.3), (2.8, 0.7, 0.5), 'bow'), box((-1.9, -0.9, -0.25), (1.4, 0.7, 0.4), 'bow'), box((0.5, -0.9, -0.25), (1.4, 0.7, 0.4), 'bow'), box((-1.3, 0.2, -0.2), (0.4, 1.7, 0.3), 'end'), box((0.9, 0.2, -0.2), (0.4, 1.4, 0.3), 'end')], at=(0, 4.1, -3.6), anim='dangle', rate=0.4)
    return {'slot': 'shoes', 'name': 'Wrotki', 'nameEn': 'Roller skates', 'density': 4, 'parts': C.shoe(8.5) + more}


def cog_wheel(r, deep):
    """A fat round wheel at the side: three boxes, each a hair narrower."""
    return [box((round(-deep / 2 + e, 3), round(-a * r, 3), round(-b * r, 3)), (round(deep - 2 * e, 3), round(2 * a * r, 3), round(2 * b * r, 3)), f'wheel{i}') for i, (a, b, e) in enumerate(((1.0, 0.48, 0.0), (0.48, 1.0, 0.05), (0.8, 0.8, 0.10)))]


def paint_rollerskates(s, t):
    p = s.pic(16, 8.5, wrap=True, seed=1501)
    C.drape(p, p.all, CREAM, 0.66, [([(4.2, 5.4), (2.4, 4.4), (0.6, 4.7)], 0.5, 0.2), ([(8.4, 5.2), (10.0, 4.4), (11.6, 4.8)], 0.5, 0.2)], C.limb_form(p, 0.9), seed=1, gloss=0.3)
    # stripes of a sunset down both sides, a star on the ankle
    for i, mat in enumerate((ramp('#9a2a10', '#e8581c', '#ff9450'), ramp('#a86a08', '#f0a820', '#ffd860'), POP, ramp('#0a5a8a', '#1c9cd8', '#7cd4ff'))):
        for x0 in (0.0, 8.0):
            C.up(p, p.poly([(x0 - 0.2, 6.9 - i * 0.62), (x0 + 4.2, 4.9 - i * 0.62), (x0 + 4.2, 5.4 - i * 0.62), (x0 - 0.2, 7.4 - i * 0.62)]), mat, 0.56, 0.15, line=0.25)
    for x in (2.0, 10.0):
        C.up(p, p.poly(K.star_pts(x, 2.3, 1.25, 0.55, 5)), GOLD, 0.70, 0.25, line=0.4)
    p.fill(p.rect(5.0, -1, 7.0, 7.0), CREAM, 0.30, 0)
    for x in (4.5, 7.5):
        for y in np.arange(1.4, 6.6, 0.95):
            C.up(p, p.ell(x, y, 0.26), GOLD, 0.7, 0.2, drop=0.3)
    s.box('shoe', ring=p, bottom=C.slab(DARK, 0.4), top=C.slab(CREAM, 0.6))
    s.box('hull', all=K.plate(CREAM, 0.45, 0.60, seed=1502, line=0.35, then=lambda q, f: (q.fill(q.y > 1.2, POP, 0.50 + K.FACE_LIGHT[f], 0.1), q.fill((q.y > 1.1) & (q.y < 1.35), GOLD, 0.7, 0)) if SIDES(f) else None))
    s.box('toe', all=K.plate(CREAM, 0.4, 0.68, seed=1503, line=0.3))
    s.box('tongue', all=K.plate(POP, 0.3, 0.56, seed=1504, line=0.35))
    s.box('cuff', all=K.plate(POP, 0.4, 0.58, seed=1505, line=0.35))
    s.box('stripe', all=K.plate(GOLD, 0.25, 0.62, seed=1506, line=0.35))
    for k_ in ('lace', 'bow', 'end'):
        s.box(k_, all=K.plate(ramp('#0a5a8a', '#1c9cd8', '#7cd4ff', '#d8f4ff'), 0.15, 0.66, seed=1507, line=0.25))
    s.box('axle', all=K.plate(STEEL, 0.2, 0.52, seed=1508, line=0.45))

    def wheel(w, h, f):
        q = K.Pic(w, h, 4, seed=1509)
        mat = ramp('#0a6a72', '#18b0b0', '#4ce4d4', '#a8fff0', '#ffffff')
        q.fill(q.all, mat, 0.44 + K.FACE_LIGHT[f], 0.2)
        if f in ('left', 'right'):
            d = np.hypot(q.x - w / 2, q.y - h / 2)
            q.fill(d < 0.82, CREAM, 0.7, 0)
            a = np.arctan2(q.y - h / 2, q.x - w / 2)
            q.fill((d < 0.82) & (np.cos(a * 3) > 0.6), POP, 0.5, 0)
        else:
            q.fill(np.abs(q.x - w / 2) < 0.2, mat, 0.80, 0)
        return q
    for i in range(3):
        s.box(f'wheel{i}', all=wheel)
    s.box('hub', all=K.glowing(ramp('#d83a8c', '#ff8ac0', '#ffe0f0', '#ffffff'), v=0.6))
    s.box('stopper', all=K.plate(POP, 0.35, 0.50, seed=1510, line=0.35))


def pawslippers():
    more = C.on_foot(lambda: [box((-3.2, 9.4, -4.2), (5.15, 3.0, 7.4), 'plush'), box((-2.8, 8.5, -2.6), (4.7, 1.2, 5.4), 'plush2')])
    for dx, dz in ((-2.25, -4.2), (-0.62, -4.8), (1.0, -4.2)):
        more += C.on_foot(lambda: E.ball((dx, 10.9, dz), 2.0, 'toe'))
        # a pink bean under each toe, turned up where one sees it
        more += C.on_foot(lambda: [box((dx - 0.5, 11.0, dz - 1.2), (1.0, 1.0, 0.5), 'bean')])
    more += C.on_foot(lambda: [box((-3.3, 7.0, -3.3), (5.2, 1.8, 6.6), 'fluff')])
    more += C.on_foot(lambda: [box((-1.9, 11.95, -2.4), (2.6, 0.6, 2.4), 'bean')])
    more += C.on_foot(lambda: E.ball((0, 0, 0.7), 1.9, 'pom'), at=(0, 8.6, 3.0), anim='dangle', rate=0.8)
    return {'slot': 'shoes', 'name': 'Kapcie łapki', 'nameEn': 'Paw slippers', 'density': 4, 'parts': C.shoe(5) + more}


def paint_pawslippers(s, t):
    p = s.pic(16, 5, wrap=True, seed=1521)
    K.fur(p, p.all, GINGER, 0.56, 3, 1.3, 1.3)
    tabby(p, ramp('#4a2008', '#7a3c14', '#a85a22'), y0=0.3, step=1.2)
    s.box('shoe', ring=p, bottom=H.fur(GINGER, 0.5, 1522), top=H.fur(GINGER, 0.5, 1523))

    def plush(w, h, f):
        q = H.fur(GINGER, 0.56, 1524, 1.3, 1.3)(w, h, f)
        if f in ('left', 'right', 'top', 'back'):
            for i in range(3):
                x = w * (0.30 + 0.24 * i) if f != 'top' else 0
                m = (np.abs(q.x - x - 0.3 * np.sin(q.y * 1.4)) < 0.26) & (q.y < h * 0.7) if f != 'top' else np.abs(q.y - h * (0.34 + 0.22 * i) - 0.3 * np.sin(q.x * 1.2)) < 0.26
                q.fill(m, ramp('#4a2008', '#7a3c14', '#a85a22'), 0.5, 0.3)
        return q
    s.box('plush', all=plush)
    s.box('plush2', all=plush)
    s.box('toe', all=H.fur(PLUSH, 0.64, 1525, 1.2, 1.1))
    s.box('bean', all=K.plate(PINK, 0.4, 0.60, seed=1526, line=0.25, amp=0.5, tex=0.05))
    s.box('fluff', all=H.fur(PLUSH, 0.68, 1527, 1.0, 1.0))
    s.box('pom', all=H.fur(ramp('#8a5226', '#b87434', '#e09a4c', '#f8c07c', '#ffe4c0'), 0.6, 1528, 0.9, 0.9))


def demonhooves():
    more = C.on_foot(lambda: [box((-3.0, 9.4, -3.9), (2.35, 3.0, 4.4), 'hoof'), box((-0.45, 9.4, -3.9), (2.4, 3.0, 4.4), 'hoof', mirror=True), box((-2.8, 9.25, 0.3), (4.7, 3.1, 2.9), 'heel'), box((-2.7, 8.3, -3.2), (4.6, 1.3, 5.6), 'top')])
    more += C.leg_band('tuft', 7.0, 1.7, 0.95, hide='feet') + C.leg_band('tuft2', 4.2, 1.6, 0.7, hide='feet')
    # an iron shackle with a broken chain, thorns behind, fire at the heels
    more += C.leg_band('shackle', 5.9, 1.2, 1.15, hide='feet')
    more += C.on_foot(lambda: [box((-0.5, 0.0, -0.3), (1.0, 1.3, 0.6), 'chain'), box((-0.3, 1.0, -0.5), (0.6, 1.3, 1.0), 'chain'), box((-0.5, 2.0, -0.3), (1.0, 1.3, 0.6), 'chain')], at=(-3.4, 6.8, 0.6), anim='dangle', rate=1.1)
    for b, sgn, _ in C.LEGS:
        for y, ln, deg in ((4.6, 2.6, -46), (7.4, 3.2, -58)):
            more.append(spike(b, (0, y, 2.7), ln, 1.0, 'thorn', rot=(deg, 0, 0), hide='feet'))
        more.append(flames(b, (sgn * 1.2, 11.4, 3.0), 0.62, 0.6 + sgn, hide='feet'))
        more.append(flames(b, (sgn * 2.9, 11.6, 0.8), 0.46, 2.2 + sgn, hide='feet'))
    base = C.shoe(8.5)
    glow_ = [m for m in more if m['boxes'][0]['tex'] in ('hoof',)]
    return {'slot': 'shoes', 'name': 'Płonące kopyta', 'nameEn': 'Burning hooves', 'density': 4, 'frames': 6, 'fps': 7, 'parts': base + more + lit(glow_, 0.05)}


def paint_demonhooves(s, t):
    RED = ramp('#140305', '#2e070b', '#521014', '#7e1e1e', '#a8342c', '#cc5a48')
    p = s.pic(16, 8.5, wrap=True, seed=1531)
    K.fur(p, p.all, RED, 0.50, 3, 1.5, 1.8)
    s.box('shoe', ring=p, bottom=C.slab(DARK, 0.3), top=H.fur(RED, 0.4, 1532))
    s.box('tuft', all=H.fur(RED, 0.62, 1533, 1.1, 1.5))
    s.box('tuft2', all=H.fur(RED, 0.56, 1534, 1.1, 1.5))
    s.box('hoof', all=rock(BASALT, 0.46, 1535, LAVA, t, 5, 0.14))
    s.box('heel', all=rock(BASALT, 0.40, 1536, None))
    s.box('top', all=H.fur(RED, 0.58, 1537, 1.0, 1.2))
    s.box('shackle', all=K.plate(STEEL, 0.3, 0.38, seed=1538, line=0.5, tex=0.14, then=lambda q, f: K.rivets(q, [(x, q.h / 2) for x in (1.0, q.w - 1.0)], STEEL, 0.28) if SIDES(f) else None))
    s.box('chain', all=K.plate(STEEL, 0.2, 0.42, seed=1539, line=0.5))
    for i in range(3):
        s.box(f'thorn{i}', all=K.plate(BASALT, 0.3, 0.46 + 0.16 * i, seed=1540, line=0.4))
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), FIRE, 13, t))


MADE = {'demonfists': (demonfists, paint_demonfists), 'steamglove': (steamglove, paint_steamglove), 'rabands': (rabands, paint_rabands), 'catpaws': (catpaws, paint_catpaws),
        'stormgauntlets': (stormgauntlets, paint_stormgauntlets), 'lightgauntlets': (lightgauntlets, paint_lightgauntlets),
        'spikedcollar': (spikedcollar, paint_spikedcollar), 'pharaohcollar': (pharaohcollar, paint_pharaohcollar), 'wolfpelt': (wolfpelt, paint_wolfpelt), 'pocketwatch': (pocketwatch, paint_pocketwatch), 'monkbeads': (monkbeads, paint_monkbeads),
        'halosun': (halosun, paint_halosun), 'haloblackhole': (haloblackhole, paint_haloblackhole), 'halosakura': (halosakura, paint_halosakura), 'halopixel': (halopixel, paint_halopixel),
        'demonwings': (demonwings, paint_demonwings), 'seraphwings': (seraphwings, paint_seraphwings), 'isiswings': (isiswings, paint_isiswings), 'steamwings': (steamwings, paint_steamwings),
        'stormhammer': (stormhammer, paint_stormhammer), 'parasol': (parasol, paint_parasol), 'steamengine': (steamengine, paint_steamengine), 'arcade': (arcade, paint_arcade),
        'hellgate': (hellgate, paint_hellgate), 'gears': (gears, paint_gears), 'koipond': (koipond, paint_koipond), 'runestones': (runestones, paint_runestones),
        'aviator': (aviator, paint_aviator), 'wolfhood': (wolfhood, paint_wolfhood), 'spartan': (spartan, paint_spartan), 'ramhorns': (ramhorns, paint_ramhorns),
        'anubis': (anubis, paint_anubis), 'pixelshades': (pixelshades, paint_pixelshades), 'plaguemask': (plaguemask, paint_plaguemask),
        'rollerskates': (rollerskates, paint_rollerskates), 'pawslippers': (pawslippers, paint_pawslippers), 'demonhooves': (demonhooves, paint_demonhooves)}


def _now(iid, fn):
    def go(*a):
        E.NOW[0] = iid
        return fn(*a)
    return go


PAINT = {iid: _now(iid, fn) for iid, (_, fn) in MADE.items()}


def items(season):
    global box, part, lit, flames, glint, spike, Wing
    box, part, lit, flames, glint, spike, Wing = season.box, season.part, season.lit, season.flames, season.glint, season.spike, season.Wing
    return {iid: E.snapped(_now(iid, make)()) for iid, (make, _) in MADE.items()}
