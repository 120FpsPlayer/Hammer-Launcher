"""The seventh item skin („Skórki przedmiotów”): the fishing rod in the ten looks of the Sklep. Painted with the brushes of
gen_itemskins2.py (which takes these in: rod() there) – 64 × 64 pixels over the very diagonal of the game's own rod: the grip in the
lower left corner, the reel under it, the tip in the upper right one, where the game lets its line begin. Two pictures each:

    ''       the rod as it is carried: the line hangs from the tip, a lure at its end – every look has a lure of its own
    '_cast'  the line is out: no line and no lure (the bobber and the line in the world stay the game's)

The outline is one and the same in every frame, so what hangs from the tip does not swing: the light in it moves.

    python3 tools/gen_itemskins2.py out.png --slot rod     look at them
"""
import math

import numpy as np

import season_kit as K
from gen_itemskins2 import (ANTLER, BARK, BAT, BLOODLEATHER, BONE, CHAR, CRIMSON, CYAN, DEEPICE, DRAKE, EMERALD, FLAME, GHOST, GLASS, GLEAM, GOLD, GOTHIC, HORN, ICE, JADE, KATANA, LAVA, LEATHER,
                            MAGENTA, MANE, MOON, NAVY, NIGHT, PETAL, PLUM, RAG, RIMESTEEL, ROSE, ROSEGOLD, SILK, SILVER, SNOW, SPACE, STARLIGHT, STEEL, SUNSTEEL, TAU, VELVET, WHITE,
                            L, P, R, band, bat_face, bat_wing, blossom, bone, branch, bud, burn, core_hex, crack, crystal, drake_head, fields, fins, flake, ghost_line, glint, handle, horn,
                            ice_stone, knob, knuckle, leaf, local, lone, lumps, moon_rock, night, pane, petal, planet, ring_lights, rock, ruby, scaled, scroll, skull, slab, snow, star, stone,
                            tech_grip, tongue, tube, wave)
from season_kit import ramp, spline

TIP = 19.0                      # how far up the diagonal the rod reaches: the game's own tip
REEL = (6.75, 2.25)             # the middle of the reel (along the rod, to its side)
LURE = (13.6, 10.9)             # where the lure hangs (on the picture)
GUIDES = (9.8, 12.8, 15.6, 17.8)


# ───────────────────────────── what every rod has ─────────────────────────────
def pole(p, mat, w0=1.15, w1=0.62, u0=1.4, u1=TIP, v=0.52, tex=0.0, line=0.65):
    """The rod itself: thinner and thinner to its tip."""
    m = p.poly(L((u0, -w0 / 2), (u1, -w1 / 2), (u1 + 0.25, 0), (u1, w1 / 2), (u0, w0 / 2)))
    p.relief(m, mat, v, 0.4, amp=0.5, line=line, tex=tex, drop=0.35)
    return m


def thread(p, mat, t, side=0.85, w=0.22, speed=1.0, reel=REEL, guides=GUIDES):
    """The line along the rod: from the reel through the guides to the tip."""
    U, _ = fields(p)
    pts = [(reel[0] + 0.6, reel[1] - 0.4)] + [(u, side * (1.02 - 0.03 * u) + 0.62) for u in guides] + [(TIP - 0.1, 0.2)]
    m = p.line(L(*pts), w)
    p.light(m, mat, 0.55 + 0.35 * wave(U / 6 * speed, t))


def guide(p, u, mat, r=0.66, v=0.62, side=0.72):
    """A ring the line runs through, on the under side of the rod."""
    x, y = P(u, side * (1.02 - 0.03 * u) + 0.55)
    p.relief(p.ell(x, y, r) & ~p.ell(x, y, r * 0.42), mat, v, 0.3, amp=0.5, line=0.6, drop=0.3)
    band(p, u, 1.25 - 0.035 * u, mat, 0.55, v)


def reel_foot(p, mat, v=0.52):
    """What holds the reel to the rod."""
    p.relief(p.poly(L((REEL[0] - 0.75, 0.2), (REEL[0] + 0.75, 0.2), (REEL[0] + 0.45, REEL[1]), (REEL[0] - 0.45, REEL[1]))), mat, v, 0.3, line=0.6)


def crank(p, mat, deg=20.0, ln=2.35, v=0.60, knob_=None):
    """The handle of the reel."""
    x, y = P(*REEL)
    a = math.radians(deg)
    ex, ey = x + math.cos(a) * ln, y + math.sin(a) * ln
    p.relief(p.line([(x, y), (ex, ey)], 0.62, 0.5), mat, v, 0.3, line=0.6)
    p.relief(p.ell(ex, ey, 0.62), mat if knob_ is None else knob_, v + 0.06, 0.4, amp=0.5, line=0.6)


def hang(p, state, mat, t, to=None, w=0.26, bend=0.35):
    """The line that hangs from the tip down to the lure. False: it is out, nothing hangs here."""
    if state:
        return False
    x, y = P(TIP - 0.1, 0.1)
    lx, ly = to or (LURE[0], LURE[1] - 2.0)
    pts = spline([(x, y), (x + bend, y + 2.4), (x + bend * 0.6, (y + ly) / 2 + 1.2), (lx, ly)], n=8)
    m = p.line(pts, w)
    p._over(p.grow(m, 1) & ~m & (p.a > 0), mat[0] * 0.5, 0.6)
    p.light(m, mat, 0.58 + 0.34 * wave(p.y / 5, t))
    return True


def barb(p, x, y, mat, s=1.0, v=0.66, flip=1):
    """A fish hook: a bow with a barb, its shank up to (x, y)."""
    at = local(x, y, 0, s, flip)
    line_ = spline(at((0, 0), (0.05, 1.3), (-0.35, 2.15), (-1.15, 2.15), (-1.55, 1.35)), n=8)
    p.relief(p.line(line_, 0.62 * s, 0.40 * s), mat, v, 0.3, amp=0.5, line=0.65, drop=0.3)
    p.relief(p.poly(at((-1.95, 1.75), (-1.62, 0.55), (-1.02, 1.55))), mat, v + 0.1, 0.25, line=0.6, drop=0.3)


# ───────────────────────────── Hammer: a smith's rod, the reel a cog with the forge in it, a little hammer for a lure ─────────────────────────────
def ha_rod(p, t, state):
    U, V = fields(p)
    m = pole(p, STEEL, 1.35, 0.74, v=0.60, tex=np.where(V < 0, 0.10, -0.12))
    for a, b in ((8.4, 9.2), (10.6, 12.0), (13.6, 14.8), (16.4, 17.2)):       # the forge's heat, in cuts between the rings
        p.light(p.line(L((a, 0.02), (b, 0.02)), 0.26) & m, LAVA, 0.52 + 0.40 * wave(U / 6, t))
    for u in (9.9, 12.8, 15.6):
        slab(p, [(u - 0.65, -0.95 + u * 0.02), (u + 0.65, -0.9 + u * 0.02), (u + 0.65, 0.9 - u * 0.02), (u - 0.65, 0.95 - u * 0.02)], GOLD, 0.60, 0.3)
    handle(p, 2.0, 5.6, 1.35, LEATHER, rings=(2.2, 5.5))
    knob(p, 1.35, 1.05, GOLD, LAVA, t)
    reel_foot(p, STEEL)
    for u in GUIDES:
        guide(p, u, GOLD)
    # the reel: a cog of steel, gold round the fire in its middle
    x, y = P(*REEL)
    cog = p.ell(x, y, 1.85)
    for i in range(8):
        a = i * TAU / 8 + 0.2
        cog |= p.line([(x, y), (x + math.cos(a) * 2.35, y + math.sin(a) * 2.35)], 0.95)
    p.relief(cog, STEEL, 0.56, 0.5, amp=0.55, line=0.7, drop=0.5)
    p.relief(p.ell(x, y, 1.42), GOLD, 0.60, 0.4, line=0.6, drop=0.3)
    p.light(p.ell(x, y, 0.95), LAVA, np.clip(0.95 - np.hypot(p.x - x, p.y - y) * 0.55 + 0.12 * math.sin(TAU * t), 0, 0.98), halo=0.6)
    crank(p, GOLD, 24, 2.7)
    thread(p, LAVA, t)
    # the tip: a chisel's point in a gold ring
    band(p, 18.0, 1.25, GOLD, 0.7)
    if hang(p, state, LAVA, t):
        # a hammer on the line: its head across, a hook for a handle
        x, y = LURE
        barb(p, x, y - 0.2, STEEL, 1.05)
        p.relief(p.rect(x - 0.42, y - 2.1, x + 0.42, y + 0.6), LEATHER, 0.56, 0.3, line=0.6)
        for s in (-1, 1):
            p.relief(p.rect(min(x + s * 1.05, x + s * 1.95), y - 1.75, max(x + s * 1.05, x + s * 1.95), y + 0.35), STEEL, 0.62, 0.4, amp=0.5, line=0.65)
        p.relief(p.rect(x - 1.25, y - 1.45, x + 1.25, y + 0.05), GOLD, 0.60, 0.35, line=0.6)
        K.gem_pic(p, p.ell(x, y - 0.7, 0.5), LAVA, 0.6, lit=True, halo=0.5)


# ───────────────────────────── Ognisty: a branch that burns from the inside, a wheel of fire, an ember on the line ─────────────────────────────
def fi_rod(p, t, state):
    U, V = fields(p)
    # little flames along its back, taller towards the tip
    m = np.zeros((p.H, p.W), bool)
    for u, ln, b in ((8.6, 1.9, 0.2), (10.4, 2.4, 0.22), (12.4, 2.3, 0.2), (14.2, 2.7, 0.22), (16.2, 2.2, 0.2)):
        m |= p.poly(tongue(P(u, -0.2), P(u + 1.9, -ln), 1.35, b))
    burn(p, m, t, (R * 0.4, -R), seed=31, deep=0.9)
    r = pole(p, CHAR, 1.5, 0.84, v=0.56, tex=(lumps(U / 0.9, V / 0.5, 3) - 0.5) * 0.3)
    crack(p, p.shrink(r, 1), [(6.0, 0.1), (8.0, -0.16), (10.0, 0.18), (12.2, -0.14), (14.4, 0.12), (16.6, -0.08), (18.6, 0.0)], LAVA, t, 0.27, twigs=((0.3, (0.8, 0.5)), (0.6, (0.8, -0.5))), halo=0.15)
    handle(p, 2.0, 5.4, 1.4, CHAR, rings=(2.2, 5.4), trim=CHAR, v=0.46)
    knob(p, 1.35, 1.05, CHAR, LAVA, t, 0.8)
    reel_foot(p, CHAR)
    for u in GUIDES[1:]:
        guide(p, u, CHAR, v=0.60)
    # the reel: a wheel of fire in a ring of basalt
    x, y = P(*REEL)
    w = np.zeros((p.H, p.W), bool)
    for i in range(7):
        a = i * TAU / 7 + 0.5
        w |= p.poly(tongue((x + math.cos(a) * 1.3, y + math.sin(a) * 1.3), (x + math.cos(a + 0.55) * 2.75, y + math.sin(a + 0.55) * 2.75), 1.35, 0.24))
    burn(p, w | p.ell(x, y, 1.7), t, (0.0, -1.0), 0.04, seed=33, deep=1.0)
    rock(p, None, m=p.ell(x, y, 1.62) & ~p.ell(x, y, 0.62), seed=4)
    p.light(p.ell(x, y, 0.95), LAVA, np.clip(0.98 - np.hypot(p.x - x, p.y - y) * 0.5, 0, 0.98), halo=0.8)
    for i in range(3):
        a = i * TAU / 3 + 0.3
        p.light(p.line([(x + math.cos(a) * 0.9, y + math.sin(a) * 0.9), (x + math.cos(a) * 1.5, y + math.sin(a) * 1.5)], 0.3), LAVA, 0.5 + 0.3 * math.sin(TAU * (t - i / 3)))
    thread(p, FLAME[2:], t)
    # the tip glows white
    burn(p, p.poly(tongue(P(17.6, 0.0), P(20.4, 0.1), 1.5, 0.1)), t, (R, -R), 0.18, seed=35)
    if hang(p, state, FLAME[2:], t):
        # an ember with a flame of its own
        x, y = LURE
        f = p.poly(tongue((x, y + 1.5), (x + 0.2, y - 2.7), 3.6, -0.12)) | p.poly(tongue((x - 0.8, y + 0.9), (x - 1.7, y - 1.6), 1.7, 0.2)) | p.poly(tongue((x + 0.8, y + 0.9), (x + 1.75, y - 1.3), 1.6, -0.2))
        burn(p, f, t, (0.0, -1.0), 0.05, seed=37, deep=1.4)
        barb(p, x, y + 0.6, CHAR, 0.95)
        rock(p, None, m=p.ell(x, y + 0.7, 1.12), seed=6)
        p.light(p.ell(x, y + 0.7, 0.62), LAVA, 0.75 + 0.2 * math.sin(TAU * t), halo=0.8)


# ───────────────────────────── Lodowy: one long icicle, small ones hang from it, a snowflake for a reel ─────────────────────────────
def ic_rod(p, t, state):
    U, V = fields(p)
    for u, ln, w, m_ in ((8.9, 1.7, 0.95, DEEPICE), (10.4, 2.6, 1.1, ICE), (11.9, 1.8, 0.95, DEEPICE), (13.5, 2.3, 1.0, ICE), (15.0, 1.5, 0.85, DEEPICE), (16.5, 1.7, 0.8, ICE)):
        x, y = P(u, 0.35)
        crystal(p, (x, y), (x + 0.15, y + ln), w, m_, 0.60, 0.25, line=0.55, picture=True)
    m = pole(p, K.blend(ICE, DEEPICE, 0.25), 1.35, 0.66, v=0.58, tex=np.where(V < 0, 0.10, -0.12))
    ids, e, own = p.cells(40, 9)
    p.fill(m & (e < 0.10), ICE, 0.86, 0)
    # snow lies along its back
    snow(p, p.poly(L(*spline([(8.0, -0.42), (9.4, -1.05), (10.8, -0.62), (12.2, -0.98), (13.6, -0.55), (15.0, -0.85), (16.6, -0.42), (15.0, -0.12), (12.0, -0.10), (8.4, -0.12)], n=5))), seed=7)
    handle(p, 2.0, 5.6, 1.35, NAVY, rings=(2.2, 5.5), trim=RIMESTEEL)
    knob(p, 1.35, 1.0, RIMESTEEL)
    p.light(p.ell(*P(1.35), 0.55), DEEPICE, 0.62 + 0.15 * math.sin(TAU * t), halo=0.3)
    reel_foot(p, RIMESTEEL)
    for u in GUIDES[1:]:
        guide(p, u, RIMESTEEL, 0.56)
    x, y = P(*REEL)
    f = flake(p, x, y, 2.7, 0.62, 12, ((0.60, 0.34),))
    p._over(p.grow(f, 1) & ~f, DEEPICE[1], 1.0)
    p.relief(f, SNOW, 0.66, 0.3, amp=0.5, line=0, drop=0.3)
    p.light(p.shrink(f, 1), SNOW, 0.84 + 0.14 * np.sin(TAU * (t - np.hypot(p.x - x, p.y - y) / 4)))
    ice_stone(p, x, y, 1.2, t)
    thread(p, ICE[2:], t)
    crystal(p, (17.4, 0), (20.0, 0), 1.0, ICE, 0.66)
    glint(p, *P(18.6, 0), 1.2, t, 0.3)
    if hang(p, state, ICE[2:], t):
        # a snowflake that never melts
        x, y = LURE
        barb(p, x, y + 0.3, RIMESTEEL, 1.0)
        f = flake(p, x, y - 0.3, 2.15, 0.55, 30, ((0.58, 0.36),))
        p._over(p.grow(f, 1) & ~f, DEEPICE[1], 1.0)
        p.relief(f, SNOW, 0.70, 0.3, amp=0.5, line=0, drop=0)
        p.light(p.shrink(f, 1), SNOW, 0.86 + 0.12 * np.sin(TAU * (t - np.hypot(p.x - x, p.y - y) / 4)))
        ice_stone(p, x, y - 0.3, 0.95, t)


# ───────────────────────────── Neonowy: black glass, light in its core, a reel of lamps that run round ─────────────────────────────
def ne_rod(p, t, state):
    U, V = fields(p)
    m = pane(p, [(1.0, -0.66), (17.2, -0.46), (18.8, -0.2), (18.8, 0.2), (17.2, 0.46), (1.0, 0.66)], 0.54, 0.4)
    tube(p, L((6.0, -0.02), (18.4, 0.0)), CYAN, t, 0.30, m, halo=0.6)
    tech_grip(p, 1.9, 5.4, 1.4, t)
    for u, w in ((5.8, 1.9), (9.6, 1.6), (12.7, 1.45), (15.6, 1.3)):
        q = pane(p, [(u - 0.5, -w / 2), (u + 0.35, -w / 2 - 0.15), (u + 0.6, 0), (u + 0.35, w / 2 + 0.15), (u - 0.5, w / 2)], 0.62, 0.3)
        p.light(q & (np.abs(U - u) < 0.16), MAGENTA, 0.50 + 0.42 * math.sin(TAU * (t - u / 12)), halo=0.3)
    # fins at the back of the grip and behind the reel
    for a in ([(1.6, -0.5), (0.7, -1.7), (2.2, -1.9), (3.2, -0.6)], [(7.4, -0.5), (8.0, -1.9), (9.6, -1.9), (9.2, -0.5)]):
        q = pane(p, a, 0.52)
        p.light(p.edge(q) & (V < -1.2), MAGENTA, 0.8, halo=0.3)
    reel_foot(p, GLASS)
    x, y = P(*REEL)
    pane(p, [(x + math.cos(i * TAU / 8 + 0.2) * 2.35, y + math.sin(i * TAU / 8 + 0.2) * 2.35) for i in range(8)], 0.50, 0.4, picture=True)
    ring_lights(p, x, y, 1.98, 0.46, 10, t)
    core_hex(p, x, y, 1.2, t, 15)
    thread(p, MAGENTA[1:], t, speed=1.5)
    # the tip: a point of light between two prongs
    for s in (-1, 1):
        pane(p, [(17.2, s * 0.25), (17.8, s * 1.05), (19.3, s * 0.85), (18.4, s * 0.3)], 0.6, 0.3)
    p.light(p.ell(*P(18.9), 0.5), CYAN, 0.86 + 0.12 * math.sin(TAU * t), halo=0.8)
    if hang(p, state, MAGENTA[1:], t, bend=0.2):
        # a hologram of a fish in a frame of glass
        x, y = LURE
        fish = p.poly(spline([(x - 1.9, y), (x - 0.7, y - 1.05), (x + 0.6, y - 0.75), (x + 1.2, y), (x + 0.6, y + 0.75), (x - 0.7, y + 1.05)], closed=True, n=6)) | p.poly([(x + 0.9, y), (x + 2.2, y - 1.15), (x + 1.85, y), (x + 2.2, y + 1.15)])
        p._over(p.grow(fish, 1) & ~fish, GLASS[0], 1.0)
        p.light(fish, CYAN, np.clip(0.44 + 0.36 * wave(p.x / 3, t) + np.where((np.floor(p.y * 4) % 3) < 1, -0.22, 0.05), 0.05, 0.98), halo=0.6)
        p.light(p.edge(fish), CYAN, 0.94)
        p.light(p.ell(x - 1.0, y - 0.25, 0.26), MAGENTA, 0.8)
        pane(p, [(x - 0.55, y - 2.35), (x + 0.55, y - 2.35), (x + 0.35, y - 1.35), (x - 0.35, y - 1.35)], 0.62, 0.3, picture=True)
        barb(p, x - 0.2, y + 0.7, GLASS, 0.9, 0.7)


# ───────────────────────────── Szmaragdowy: a gold stem with leaves, a great stone for a reel, a drop of emerald ─────────────────────────────
def em_rod(p, t, state):
    U, V = fields(p)
    for u, s, ln, w in ((9.0, -1, 2.6, 1.25), (11.6, -1, 2.4, 1.15), (14.2, -1, 2.1, 1.0), (16.4, -1, 1.7, 0.85)):
        leaf(p, (u, s * 0.2), (u + ln * 0.86, s * (0.4 + ln * 0.62)), w, EMERALD, 0.60)
    pole(p, GOLD, 1.15, 0.62, v=0.58, tex=0.10 * np.sin(TAU * (U + V * 1.2) / 1.5))
    # a tendril wound round it
    for u in np.arange(8.2, 17.6, 1.55):
        p.relief(p.line(L((u - 0.42, -0.55), (u + 0.42, 0.55)), 0.42), EMERALD, 0.60, 0.25, line=0.55, drop=0.35)
    handle(p, 2.0, 5.6, 1.35, VELVET, rings=(2.2, 5.5))
    for u in (3.1, 3.9, 4.7):
        p.fill(p.line(L((u - 0.3, -0.66), (u + 0.3, 0.66)), 0.24), GOLD, 0.76, 0)
    p.relief(p.ell(*P(1.35), 1.1), GOLD, 0.6, 0.6, line=0.6)
    stone(p, K.star_pts(*P(1.35), 0.70, 0.64, 4), w=0.24, steps=1, picture=True, drop=0)
    reel_foot(p, GOLD)
    for u in GUIDES[1:]:
        guide(p, u, GOLD, 0.6)
    x, y = P(*REEL)
    p.relief(p.poly(K.star_pts(x, y, 2.55, 2.12, 8)), GOLD, 0.60, 0.5, line=0.65)
    stone(p, K.star_pts(x, y, 1.72, 1.6, 4, a0=0.39), w=0.42, steps=2, picture=True, drop=0, v=0.55)
    crank(p, GOLD, 30, 2.95, 0.62, GOLD)
    glint(p, x - 0.5, y - 0.6, 1.3, t, 0.2)
    thread(p, ramp('#7a4a10', '#d08a22', '#ffd973', '#fff6c8'), t)
    leaf(p, (17.2, 0), (20.0, -0.1), 1.0, GOLD, 0.66)
    if hang(p, state, ramp('#7a4a10', '#d08a22', '#ffd973', '#fff6c8'), t):
        x, y = LURE
        barb(p, x + 0.1, y + 0.7, GOLD, 1.0)
        for s in (-1, 1):
            leaf(p, (x, y - 1.7), (x + s * 2.0, y - 0.9), 0.95, GOLD, 0.62, picture=True)
        stone(p, [(x, y - 1.7), (x + 1.25, y - 0.2), (x + 0.95, y + 1.0), (x, y + 1.55), (x - 0.95, y + 1.0), (x - 1.25, y - 0.2)], w=0.36, steps=2, picture=True, setting=GOLD, v=0.56, sheen_=(t * 1.4) % 1.4)
        p.relief(p.ell(x, y - 1.9, 0.5), GOLD, 0.66, 0.3, line=0.55)


# ───────────────────────────── Kosmiczny: a piece of the night in silver, a planet for a reel, the crescent for a hook ─────────────────────────────
def co_rod(p, t, state):
    U, V = fields(p)
    m = pole(p, SILVER, 1.35, 0.70, v=0.60)
    inner = p.poly(L((6.0, -0.36), (17.6, -0.20), (17.6, 0.20), (6.0, 0.36)))
    p._over(p.grow(inner, 1) & m & ~inner, SPACE[0], 0.7)
    night(p, inner, t, 13, 14, 0.18)
    handle(p, 2.0, 5.6, 1.35, SPACE, rings=(2.2, 5.5), trim=SILVER, v=0.38)
    star(p, *P(1.4), 1.6, SILVER, ROSE, t, deg=45, thin=0.38)
    reel_foot(p, SILVER)
    for u in GUIDES:
        guide(p, u, SILVER, 0.6, 0.66)
    # little stars in its wake
    for u, v, r, k in ((10.2, -2.0, 0.85, 0.0), (13.4, -1.8, 1.05, 0.4), (16.0, -1.6, 0.75, 0.7)):
        star(p, *P(u, v), r, SILVER, STARLIGHT, t + k, deg=0, thin=0.36, drop=0)
    x, y = P(*REEL)
    planet(p, x, y, 1.75, t, tilt=-24, ring=1.62, flat_=0.30)
    thread(p, STARLIGHT, t)
    star(p, *P(18.6), 1.75, SILVER, ROSE, t, deg=45, thin=0.34, drop=0.2)
    glint(p, *P(18.6), 1.6, t, 0.5, STARLIGHT)
    if hang(p, state, STARLIGHT, t):
        # the moon is the hook
        x, y = LURE
        out = [(x + math.cos(a) * 2.25, y + math.sin(a) * 2.25) for a in np.linspace(-1.35, 2.75, 26)]
        in_ = [(x - 0.55 + math.cos(a) * 1.62, y - 0.62 + math.sin(a) * 1.62) for a in np.linspace(-1.05, 2.45, 26)]
        c = p.poly(out + in_[::-1])
        moon_rock(p, c, 0.64, 9, [(x + 1.5, y + 0.4, 0.34), (x + 0.5, y + 1.75, 0.38), (x - 0.9, y + 1.75, 0.26)], bevel=0.7)
        p.fill(p.edge(c) & p.shift(~c, 1, 1), MOON, 0.99, 0)
        star(p, x - 0.75, y - 0.55, 1.05, SILVER, ROSE, t, deg=0, thin=0.36, drop=0)


# ───────────────────────────── Wampirzy: black steel, a bat's wings behind the reel, a ruby in it, a bat on the line ─────────────────────────────
def va_rod(p, t, state):
    U, V = fields(p)
    # a wing opens behind the grip, over the rod
    bat_wing(p, P(7.4, -0.3), P(10.4, -2.4), [P(14.6, -3.0), P(12.2, -5.2), P(9.2, -5.2), P(7.0, -3.6)], t, 0.28, 0.62, back=P(6.0, -0.3))
    m = pole(p, NIGHT, 1.25, 0.66, v=0.54)
    p.light(p.shrink(m, 1) & (np.abs(V + 0.05) < 0.17) & (U > 6.4), CRIMSON, 0.44 + 0.46 * wave(U / 6, t), halo=0.4)
    for u in (11.0, 13.4, 15.6, 17.4):       # thorns
        p.relief(p.poly(L((u - 0.5, -0.3), (u + 0.8, -1.5 + (u - 11) * 0.06), (u + 0.45, -0.3))), NIGHT, 0.66, 0.3, amp=0.5, line=0.65)
    handle(p, 2.0, 5.6, 1.35, BLOODLEATHER, rings=(2.2, 5.5), trim=GOTHIC)
    p.relief(p.ell(*P(1.35), 1.05), GOTHIC, 0.6, 0.6, line=0.6)
    K.gem_pic(p, p.ell(*P(1.35), 0.6), CRIMSON, 0.55 + 0.05 * math.sin(TAU * t), lit=True, halo=0.5)
    reel_foot(p, GOTHIC)
    for u in GUIDES[1:]:
        guide(p, u, GOTHIC, 0.58)
    x, y = P(*REEL)
    ring = p.ell(x, y, 2.15) & ~p.ell(x, y, 1.35)
    for i in range(6):
        a = i * TAU / 6 + 0.35
        p.relief(p.poly([(x + math.cos(a - 0.28) * 1.8, y + math.sin(a - 0.28) * 1.8), (x + math.cos(a + 0.1) * 2.95, y + math.sin(a + 0.1) * 2.95), (x + math.cos(a + 0.32) * 1.8, y + math.sin(a + 0.32) * 1.8)]), GOTHIC, 0.62, 0.3, line=0.65)
    p.relief(p.ell(x, y, 2.15), GOTHIC, 0.54, 0.5, amp=0.5, line=0.7)
    p.fill(ring & (np.hypot(p.x - x, p.y - y) < 1.72), BAT, 0.45, 0.2)
    K.gem_pic(p, p.ell(x, y, 1.12), CRIMSON, 0.56 + 0.05 * math.sin(TAU * t), lit=True, halo=0.6)
    thread(p, CRIMSON[2:], t)
    p.relief(p.poly(L((17.6, -0.55), (20.2, 0.0), (17.6, 0.55))), GOTHIC, 0.68, 0.3, line=0.6)
    if hang(p, state, CRIMSON[2:], t, to=(LURE[0], LURE[1] - 1.7)):
        x, y = LURE
        for s in (-1, 1):
            bat_wing(p, (x + s * 0.4, y), (x + s * 1.5, y - 1.35), [(x + s * 2.35, y - 0.4), (x + s * 2.2, y + 1.0), (x + s * 1.2, y + 1.25)], t, 0.24, 0.42, claw=False, glow=False)
        barb(p, x + 0.1, y + 0.75, GOTHIC, 0.92)
        bat_face(p, x, y, 1.12, t)


# ───────────────────────────── Sakura: a bamboo rod in bloom, the reel a great blossom, petals fall from the line ─────────────────────────────
BAMBOO = ramp('#24170c', '#4a3316', '#7a5a24', '#ae8a3c', '#d8b964', '#f2dc98', '#fff6d4')


def sa_rod(p, t, state):
    U, V = fields(p)
    pole(p, BAMBOO, 1.25, 0.66, v=0.56, tex=0.10 * np.sin(V * 9) + (lumps(U / 2, V / 0.3, 4) - 0.5) * 0.2)
    for u in (8.4, 11.2, 13.9, 16.5):       # its joints
        band(p, u, 1.42 - 0.035 * u, BAMBOO, 0.5, 0.44)
        p.fill(p.line(L((u + 0.3, -0.5 + 0.012 * u), (u + 0.3, 0.5 - 0.012 * u)), 0.22), BAMBOO, 0.95, 0)
    # a twig in flower along it
    branch(p, [(8.8, -0.3), (10.6, -1.5), (12.8, -1.7), (14.6, -2.3)], 0.55, 0.32)
    blossom(p, *P(10.6, -1.7), 1.45, 10)
    blossom(p, *P(13.0, -1.9), 1.20, 40)
    bud(p, *P(14.8, -2.4), 0.45)
    bud(p, *P(9.4, -1.5), 0.40)
    blossom(p, *P(16.2, -0.7), 1.0, 22)
    handle(p, 2.0, 5.7, 1.4, ramp('#3a0e28', '#6a1c48', '#a83a70', '#e87aa8', '#ffc4da', '#fff0f6'), step=1.3, rings=(2.1, 5.7), trim=ROSEGOLD, style='diamond', v=0.46)
    p.relief(p.ell(*P(1.35), 0.95), ROSEGOLD, 0.6, 0.6, line=0.6)
    reel_foot(p, ROSEGOLD)
    for u in GUIDES[1:]:
        guide(p, u, ROSEGOLD, 0.56)
    x, y = P(*REEL)
    for i in range(5):
        p.relief(p.poly(petal(x, y, 2.85, i * 72 + 18, 0.82)), ROSEGOLD, 0.58, 0.45, line=0.65, drop=0.3)
    for i in range(5):
        p.relief(p.poly(petal(x, y, 2.35, i * 72 + 18, 0.74)), PLUM, 0.54, 0.4, line=0.5, drop=0)
    blossom(p, x, y, 1.95, 54)
    thread(p, GLEAM, t)
    band(p, 18.2, 1.05, ROSEGOLD, 0.7)
    if hang(p, state, GLEAM, t):
        # a paper lantern with a light in it
        x, y = LURE
        m = p.poly(spline([(x - 0.8, y - 1.45), (x - 1.75, y - 0.3), (x - 1.45, y + 1.0), (x - 0.7, y + 1.5), (x + 0.7, y + 1.5), (x + 1.45, y + 1.0), (x + 1.75, y - 0.3), (x + 0.8, y - 1.45)], closed=True, n=5))
        d = np.hypot((p.x - x) / 1.7, (p.y - y - 0.1) / 1.6)
        p.light(m, PETAL, np.clip(0.98 - 0.52 * d - np.where(np.abs(((p.y - y) * 1.35) % 1 - 0.5) < 0.18, 0.16, 0) + 0.05 * math.sin(TAU * t), 0.1, 0.98), halo=0.4)
        p._over(p.edge(m), PETAL[1], 0.7)
        blossom(p, x, y + 0.1, 1.0, -18, drop=0)
        p.relief(p.rect(x - 0.85, y - 1.95, x + 0.85, y - 1.3), PLUM, 0.6, 0.3, line=0.6)
        p.relief(p.rect(x - 0.75, y + 1.35, x + 0.75, y + 1.9), PLUM, 0.6, 0.3, line=0.6)
        for dx in (-0.4, 0.0, 0.4):
            p.relief(p.line([(x + dx, y + 1.9), (x + dx, y + 3.0)], 0.26), PETAL, 0.62, 0.2, line=0.3, drop=0)
    for u, v, a, r in ((14.6, 2.6, 60, 0.85), (10.6, 2.8, 130, 0.8)):
        lone(p, *P(u, v), a, r)


# ───────────────────────────── Smoczy: a dragon that lies along the rod, its head at the reel, a pearl on the line ─────────────────────────────
def dr_rod(p, t, state):
    U, V = fields(p)
    pole(p, SUNSTEEL, 1.05, 0.60, v=0.50)
    # its tail runs up the rod in coils, thinner and thinner
    for i, u in enumerate((9.6, 11.2, 12.7, 14.1, 15.4, 16.6, 17.6)):
        w = 1.25 - i * 0.10
        q = p.line(L((u - 0.52, -0.80 + i * 0.05), (u + 0.52, 0.80 - i * 0.05)), w)
        p.relief(q, DRAKE, 0.58, 0.45, amp=0.5, line=0.65, tex=np.where(np.abs((V * 1.7) % 1 - 0.5) < 0.2, -0.12, 0.06), drop=0.5)
        if i < 6:
            p.relief(p.poly(L((u - 0.75, -0.75), (u + 0.35, -1.75 + i * 0.13), (u + 0.15, -0.55))), MANE, 0.58, 0.3, amp=0.5, line=0.65)
    handle(p, 2.0, 5.4, 1.35, SILK, rings=(2.2,), trim=DRAKE)
    for u in (3.0, 3.8, 4.6):
        p.fill(p.line(L((u - 0.3, -0.66), (u + 0.3, 0.66)), 0.24), DRAKE, 0.82, 0)
    p.relief(p.ell(*P(1.35), 1.05), DRAKE, 0.62, 0.6, amp=0.5, line=0.65)
    K.gem_pic(p, p.ell(*P(1.35), 0.58), JADE, 0.56, lit=True, halo=0.5)
    # the reel: a disc of gold and jade held by its claw, the head over it looks up the rod
    reel_foot(p, DRAKE)
    x, y = P(REEL[0] - 0.5, REEL[1] + 0.35)
    p.relief(p.ell(x, y, 1.95), DRAKE, 0.60, 0.5, amp=0.5, line=0.7)
    d = np.hypot(p.x - x, p.y - y)
    p.light(d < 1.3, JADE, np.clip(0.92 - d * 0.42 + 0.10 * np.sin(TAU * (np.arctan2(p.y - y, p.x - x) / TAU * 3 - t)), 0.05, 0.98), halo=0.4)
    p.relief(p.ell(x, y, 0.55), DRAKE, 0.72, 0.4, line=0.6)
    drake_head(p, *P(8.2, -0.9), -45 + 6, 0.98, t, 1, 18, 'all', whisker=False)
    for u in GUIDES[2:]:
        guide(p, u, DRAKE, 0.56, 0.64)
    thread(p, ramp('#0a8674', '#22d4ac', '#90ffe0', '#f0fffa'), t, guides=GUIDES[1:])
    p.relief(p.poly(L((17.7, -0.5), (20.0, 0.0), (17.7, 0.5))), SUNSTEEL, 0.70, 0.3, line=0.6)
    if hang(p, state, ramp('#0a8674', '#22d4ac', '#90ffe0', '#f0fffa'), t):
        # the pearl dragons chase, in fire
        x, y = LURE
        f = p.ell(x, y + 0.2, 1.7)
        for a, ln in ((-2.6, 1.5), (-1.95, 2.3), (-1.2, 2.2), (-0.55, 1.5)):
            f |= p.poly(tongue((x + math.cos(a) * 0.8, y + math.sin(a) * 0.8), (x + math.cos(a) * (ln + 0.35), y + math.sin(a) * (ln + 0.35)), 1.3, 0.16))
        burn(p, f, t, (0.0, -1.0), 0.0, seed=41, deep=1.2)
        barb(p, x + 0.1, y + 0.8, SUNSTEEL, 0.92)
        q = p.ell(x, y + 0.2, 1.22)
        e = np.hypot(p.x - x + 0.4, p.y - y + 0.3)
        p.light(q, ramp('#8a7ab0', '#c8bce8', '#f0eaff', '#ffffff'), np.clip(1.02 - e * 0.45, 0.05, 0.99), halo=0.5)
        p._over(p.edge(q), DRAKE[1], 0.6)


# ───────────────────────────── Kościany: a spine for a rod, a skull for a reel, a fish's bones on the line ─────────────────────────────
def bo_rod(p, t, state):
    U, V = fields(p)
    m = p.poly(L((1.6, -0.55), (18.8, -0.30), (19.2, 0), (18.8, 0.30), (1.6, 0.55)))
    p.light(m, GHOST, 0.38 + 0.34 * wave(U / 5, t))
    p._over(p.edge(m), BONE[0], 0.8)
    # vertebrae, each with its thorn, green light between them
    for i, u in enumerate(np.arange(7.6, 18.6, 1.22)):
        w = 0.82 - i * 0.045
        q = p.poly(L((u - 0.46, -w), (u + 0.46, -w * 0.9), (u + 0.34, 0), (u + 0.46, w * 0.9), (u - 0.46, w), (u - 0.30, 0)))
        th = p.poly(L((u - 0.35, -w * 0.7), (u + 0.95, -w - 1.35 + i * 0.07), (u + 0.35, -w * 0.6)))
        bone(p, th, 0.66, 0.3, drop=0.35)
        bone(p, q, 0.64, 0.4, drop=0.4, seed=3 + i)
    handle(p, 2.0, 5.8, 1.3, RAG, step=0.8)
    x, y = P(1.45)
    knuckle(p, x, y, R, -R, 1.0)
    # the skull of something small is the reel, a horn its crank
    horn(p, [(7.4, 2.6), (8.6, 3.7), (10.0, 3.9)], 0.85, 0.3, mat_=K.blend(ANTLER, BONE, 0.4), step=0.6)
    bone(p, p.poly(L((6.0, 0.3), (7.6, 0.3), (7.3, 1.6), (6.3, 1.6))), 0.56, 0.4)
    skull(p, *P(REEL[0] - 0.1, REEL[1] + 0.15), 1.75, 22, t)
    thread(p, GHOST[2:], t, guides=GUIDES[1:])
    for u in (12.8, 17.8):
        guide(p, u, BONE, 0.58, 0.68)
    bone(p, p.poly(L((18.2, -0.5), (20.1, 0.0), (18.2, 0.5))), 0.74, 0.3, drop=0.2)
    if hang(p, state, GHOST[2:], t, to=(LURE[0], LURE[1] - 2.3)):
        # a fish that has been eaten: it hangs by its mouth
        x, y = LURE
        bone(p, p.line([(x, y - 1.2), (x + 0.1, y + 2.2)], 0.55), 0.82, 0.25, drop=0, line=0.4)
        for i, (dy, w) in enumerate(((-0.35, 1.35), (0.45, 1.15), (1.2, 0.85))):
            for s in (-1, 1):
                bone(p, p.line(spline([(x, y + dy), (x + s * w * 0.6, y + dy + 0.1), (x + s * w, y + dy + 0.62)], n=4), 0.52, 0.34), 0.84, 0.2, drop=0, line=0.35)
        bone(p, p.poly([(x + 0.1, y + 1.9), (x + 1.15, y + 3.2), (x + 0.1, y + 2.75), (x - 0.95, y + 3.2)]), 0.84, 0.3, drop=0, line=0.5)
        h = p.poly(spline([(x, y - 2.4), (x + 0.95, y - 1.6), (x + 0.85, y - 0.8), (x, y - 0.55), (x - 0.85, y - 0.8), (x - 0.95, y - 1.6)], closed=True, n=5))
        bone(p, h, 0.80, 0.5, drop=0)
        for s in (-1, 1):
            p.put(p.ell(x + s * 0.42, y - 1.4, 0.32), '#100b06')
        p.light(p.ell(x - 0.42, y - 1.4, 0.20) | p.ell(x + 0.42, y - 1.4, 0.20), GHOST, 0.72 + 0.2 * math.sin(TAU * t), halo=0.3)


RODS = {'hammer': ha_rod, 'fire': fi_rod, 'ice': ic_rod, 'neon': ne_rod, 'emerald': em_rod, 'cosmic': co_rod, 'vampire': va_rod, 'sakura': sa_rod, 'dragon': dr_rod, 'bone': bo_rod}
STATES = ('', 'cast')
