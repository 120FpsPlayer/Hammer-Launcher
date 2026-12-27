"""The graffiti of the seasons, two a month (gen_sprays.py draws them with the others and puts them where they belong)."""
import math

import numpy as np

import gen_sprays as G
from gen_sprays import INK, Paint, back_shape, blob, both, cloud, ell, eye_shine, finish, grown, heart_mask, minus, noise, poly, shift, shrunk, spline, splat, star, stroke, turned, union

SEASON = {'spray_s1phoenix': 1, 'spray_s1forge': 1, 'spray_s2heart': 2, 'spray_s2wolf': 2, 'spray_s3kraken': 3, 'spray_s3shell': 3}


def mirror(pts):
    return pts + [(512 - x, y) for x, y in reversed(pts)]


def X(x, s):
    return 256 + s * (x - 256)


def flame_shape(cx, base, w, h, lean=0.0, wob=0.0):
    """A tongue of fire standing on (cx, base)."""
    return blob([(cx - w * 0.36, base), (cx - w * 0.5, base - h * 0.28), (cx - w * 0.30 + lean * 0.3, base - h * 0.52), (cx - w * 0.22 + lean * 0.6, base - h * 0.74 + wob), (cx + lean, base - h),
                 (cx + w * 0.16 + lean * 0.7, base - h * 0.70), (cx + w * 0.40 + lean * 0.4, base - h * 0.50 - wob), (cx + w * 0.5, base - h * 0.22), (cx + w * 0.34, base)])


def quill(f, x0, y0, x1, y1, w, cols, bend=0.0, shade='#7a0c10', line=9, eye=None):
    """One big painted feather."""
    ln = math.hypot(x1 - x0, y1 - y0)
    ux, uy = (x1 - x0) / ln, (y1 - y0) / ln
    nx, ny = -uy, ux
    mx, my = (x0 + x1) / 2 + nx * bend * ln, (y0 + y1) / 2 + ny * bend * ln
    at = lambda t: ((1 - t) ** 2 * x0 + 2 * t * (1 - t) * mx + t * t * x1, (1 - t) ** 2 * y0 + 2 * t * (1 - t) * my + t * t * y1)  # noqa: E731
    left, right = [], []
    for i in range(13):
        t = i / 12
        x, y = at(t)
        q = w / 2 * (0.45 + 0.55 * math.sin(min(1, t * 1.35) * math.pi / 2)) * (1 if t < 0.6 else math.cos((t - 0.6) / 0.4 * math.pi / 2) ** 0.7)
        left.append((x + nx * q, y + ny * q))
        right.append((x - nx * q, y - ny * q))
    m = poly(left + right[::-1])
    ang = math.degrees(math.atan2(uy, ux))
    f.shape(m, cols, w=line, shade=shade, amt=0.42, by=(6, 8), shine=0, angle=ang)
    f.put(both(m, stroke([at(t) for t in (0.02, 0.35, 0.65, 0.92)], 6, 2)), '#fff2b0', 0.9)
    for t in (0.42, 0.62, 0.8):      # a few splits in its edge
        x, y = at(t)
        f.put(both(m, stroke([(x + nx * w * 0.10, y + ny * w * 0.10), (x + nx * w * 0.52 + ux * 16, y + ny * w * 0.52 + uy * 16)], 5, 4, smooth=False)), INK, 0.75)
    if eye:
        x, y = at(0.80)
        f.shape(ell(x, y, w * 0.30, w * 0.22, ang), ['#fff6b0', '#ffc21a'], w=5, amt=0, shine=0)
        f.put(ell(x, y, w * 0.17, w * 0.13, ang), '#c01a1a')
        f.put(ell(x - 3, y - 3, w * 0.06), '#ffffff')


def spray_s1phoenix():
    """A phoenix flying up out of the fire."""
    f = Paint()
    hot = ['#fff08a', '#ffb01e', '#ff5a14', '#d01418']
    # the tail: long plumes with an eye on each, down into the flames
    for x1, y1, b, w in ((122, 470, -0.16, 40), (390, 470, 0.16, 40), (188, 496, -0.08, 44), (324, 496, 0.08, 44), (256, 508, 0.0, 48)):
        quill(f, 256 + (x1 - 256) * 0.10, 300, x1, y1, w, hot, bend=b, eye=True)
    # the wings, both up, feathers from the point inwards
    for s in (-1, 1):
        fan = [(24, 52, 116, 104), (12, 104, 108, 128), (12, 158, 112, 152), (28, 208, 122, 176), (58, 250, 140, 200), (98, 282, 162, 220), (144, 304, 188, 236)]
        for i, (tx, ty, bx, by) in enumerate(fan):
            quill(f, X(bx, s), by, X(tx, s), ty, 52, hot, bend=0.12 * s)
        for i, (tx, ty, bx, by) in enumerate(((84, 88, 150, 120), (80, 128, 158, 142), (92, 166, 170, 166), (118, 198, 184, 188), (152, 224, 200, 204))):
            quill(f, X(bx, s), by, X(tx, s), ty, 40, ['#fffac0', '#ffd23a', '#ff9a1c'], bend=0.10 * s, shade='#c23a08', line=7)
        arm = [(X(238, s), 222), (X(196, s), 176), (X(150, s), 118), (X(112, s), 74), (X(66, s), 46)]
        f.shape(stroke(arm, 30, 13), ['#fff6b0', '#ffc62a', '#ff9414'], w=9, shade='#c23a08', amt=0.4, by=(5, 6), shine=0.6, rim=5)
    # the body, the neck, the head looking to the left
    body = blob([(256, 172), (298, 212), (304, 272), (282, 322), (256, 342), (230, 322), (208, 272), (214, 212)])
    f.shape(body, ['#ffe060', '#ff9a1c', '#ee3c14'], w=12, shade='#8a0c14', amt=0.5, by=(12, 12), shine=0.6, rim=10, tone=11)
    for y, n in ((226, 2), (254, 3), (282, 2)):
        for i in range(n):
            x = 256 + (i - (n - 1) / 2) * 32
            f.put(stroke([(x - 13, y - 6), (x, y + 8), (x + 13, y - 6)], 6), '#8a1410', 0.8)
    head = blob([(232, 192), (222, 152), (226, 116), (252, 96), (282, 104), (296, 134), (292, 166), (284, 198), (256, 212)])
    for x1, y1, b in ((338, 14, 0.2), (296, 0, 0.14), (366, 50, 0.22), (258, 14, 0.06)):
        quill(f, 270, 112, x1, y1, 28, ['#ffb01e', '#ff5a14', '#ffe070'], bend=-b, line=8)
    f.shape(head, ['#fff08a', '#ffb42a', '#ff7a1a'], w=12, shade='#b0280c', amt=0.45, by=(10, 11), shine=0.8, rim=9)
    f.shape(blob([(230, 124), (196, 128), (176, 148), (182, 162), (204, 156), (230, 160)]), ['#ffffff', '#ffe08a', '#e09a20'], w=10, amt=0.35, shade='#7a3a00', by=(5, 7), shine=0.6, rim=5)
    f.put(stroke([(188, 149), (228, 144)], 5, smooth=False), '#7a3a00')
    f.shape(poly([(234, 120), (268, 112), (270, 136), (246, 142)]), ['#ffffff', '#d8f6ff'], w=6, amt=0, shine=0)
    f.put(both(poly([(234, 120), (268, 112), (270, 136), (246, 142)]), ell(250, 128, 8, 11)), INK)
    f.gloss(ell(247, 123, 3.5, 3.5))
    f.put(poly([(226, 113), (274, 98), (278, 111), (236, 123)]), '#b01c10')
    # fire below and behind
    b = Paint()
    fire = union(flame_shape(92, 470, 130, 190, -18), flame_shape(420, 470, 130, 190, 18), flame_shape(170, 484, 130, 150, -6), flame_shape(344, 484, 130, 150, 6), flame_shape(256, 494, 150, 170), G.box(40, 440, 432, 44, 22))
    b.shape(fire, ['#ff8a1c', '#f03416', '#a80a28'], ink='#5a0418', w=10, shade='#5a0418', amt=0.3, by=(10, 12), shine=0, tone=11)
    glow = union(flame_shape(100, 470, 74, 110, -10), flame_shape(412, 470, 74, 110, 10), flame_shape(180, 484, 70, 84), flame_shape(334, 484, 70, 84))
    b.put(glow, '#ffc22a')
    for x, y, r in ((150, 24, 9), (372, 20, 11), (476, 292, 10), (36, 300, 12), (212, 40, 6)):
        b.shape(ell(x, y, r), '#ffd23a', ink='#a01a10', w=5, amt=0, shine=0)
    return finish(f, b, halo='#ff5a14', white='#fff6dc', seed=81, drip=(120, 206, 318, 402), length=(10, 26), fog='#ff8a2a', haze=0.65, w1=8, w2=8)


def spray_s1forge():
    """The crest of the forge: an anvil, a hammer over it, sparks, a ribbon."""
    f = Paint()
    steel = ['#f0eefa', '#a49cc0', '#5a5078']
    # the shield behind it
    sh = poly(spline([(256, 26), (330, 52), (430, 58), (436, 180), (420, 300), (356, 398), (256, 470), (156, 398), (92, 300), (76, 180), (82, 58), (182, 52)], steps=10))
    f.shape(sh, ['#ffe27a', '#ffb01e', '#c86a0a'], w=14, shade='#6a2a00', amt=0.5, by=(12, 14), shine=0.9, rim=9)
    inner = shrunk(sh, 24)
    f.shape(inner, ['#5a1030', '#3a0a24', '#1c0616'], w=7, amt=0, shine=0)
    f.put(both(inner, star(256, 226, 330, 70, 16, rot=-90)), '#8a1a34', 0.8)
    f.put(both(inner, star(256, 226, 200, 60, 16, rot=-79)), '#d8401a', 0.6)
    # the anvil
    anvil = poly([(122, 262), (178, 246), (386, 246), (392, 268), (386, 300), (330, 310), (306, 330), (304, 356), (344, 382), (352, 408), (160, 408), (168, 382), (208, 356), (206, 330), (182, 312), (146, 300)])
    f.shape(anvil, steel, w=13, shade='#221a3e', amt=0.55, by=(10, 13), shine=0.9, rim=8, tone=10)
    f.put(both(anvil, poly([(178, 246), (386, 246), (388, 262), (170, 264)])), '#ffffff', 0.8)
    f.shape(poly([(204, 244), (330, 244), (340, 228), (196, 230)]), ['#fff6c0', '#ffc22a', '#ff6a14'], w=8, amt=0, shine=0)
    # the hammer coming down
    hm = Paint()
    hm.shape(G.box(238, 96, 34, 190, 10), ['#c8884a', '#8a4e22', '#5a2e12'], w=12, shade='#2a1006', amt=0.4, by=(7, 6), shine=0.5, rim=5)
    for y in (232, 252, 272):
        hm.put(G.box(238, y, 34, 7), '#3a1a0a', 0.8)
    hm.shape(poly([(160, 42), (352, 42), (366, 60), (366, 122), (352, 140), (160, 140), (146, 122), (146, 60)]), steel, w=13, shade='#221a3e', amt=0.55, by=(10, 13), shine=0.9, rim=8, tone=10)
    hm.shape(G.box(190, 38, 26, 106, 5), ['#fff08a', '#ffb01e', '#c86a0a'], w=7, amt=0.3, shine=0.7, rim=4)
    hm.shape(G.box(296, 38, 26, 106, 5), ['#fff08a', '#ffb01e', '#c86a0a'], w=7, amt=0.3, shine=0.7, rim=4)
    hm.shape(flame_shape(256, 126, 50, 70), ['#fff08a', '#ff8a1c', '#ff4a14'], w=6, amt=0, shine=0)
    for name in ('c', 'a'):
        pass
    deg, scale = 32, 0.86
    a = turned((hm.a > 0.5).astype(np.float32), deg, 256, 180, 62, -26, scale)
    cols = np.dstack([_turn(hm.c[..., k], deg, 256, 180, 62, -26, scale) for k in range(3)])
    f.put(a, cols)
    # sparks where it strikes
    for x, y, r, d in ((190, 196, 46, 10), (140, 170, 22, 0), (226, 160, 18, 30), (118, 220, 16, 20), (330, 214, 20, 0), (92, 128, 14, 0), (176, 120, 13, 40)):
        f.shape(star(x, y, r, r * 0.3, 4 if r < 40 else 8, rot=-90 + d), ['#ffffff', '#ffe27a', '#ffa01e'], w=6, amt=0, shine=0)
    # a ribbon with three nails
    f.shape(poly([(40, 392), (118, 376), (132, 430), (110, 470), (30, 476), (62, 436)]), ['#c81a2a', '#7a0a1e'], w=11, amt=0.35, shade='#3a0010', shine=0)
    f.shape(poly([(472, 392), (394, 376), (380, 430), (402, 470), (482, 476), (450, 436)]), ['#c81a2a', '#7a0a1e'], w=11, amt=0.35, shade='#3a0010', shine=0)
    rib = poly(spline([(84, 414), (170, 440), (256, 448), (342, 440), (428, 414), (434, 456), (346, 484), (256, 494), (166, 484), (78, 456)], steps=10))
    f.shape(rib, ['#ff6a4a', '#e8242a', '#a80a24'], w=12, amt=0.4, shade='#4a0014', by=(8, 9), shine=0.7, rim=7)
    for x, y in ((166, 461), (256, 471), (346, 461)):
        f.shape(star(x, y, 17, 8, 5), ['#fffbd0', '#ffc62a'], w=6, amt=0, shine=0)
    b = back_shape(union(splat(83, 256, 250, 190, 18, 1.28)), ['#ffb42a', '#ff5a14', '#c81428'], '#5a0418')
    return finish(f, b, halo='#ff7a1c', white='#fff6dc', seed=82, drip=(120, 256, 392), length=(8, 20), fog='#ff8a2a', haze=0.6, w1=8, w2=8)


def _turn(a, deg, cx, cy, dx, dy, scale):
    """Like gen_sprays.turned, for a picture's colours."""
    from scipy import ndimage as ndi
    r = math.radians(-deg)
    c, s = math.cos(r) / scale, math.sin(r) / scale
    mat = np.array([[c, s], [-s, c]])
    centre = np.array([(cy + G.OFF) * G.K, (cx + G.OFF) * G.K])
    return ndi.affine_transform(a, mat, offset=centre - mat @ (centre + np.array([dy * G.K, dx * G.K])), order=1)


def crystal(f, x0, y0, x1, y1, w, cols=('#ffffff', '#9ae4ff', '#3a8af0'), dark='#0c2a8a', line=11):
    """A cut crystal from (x0, y0) to its point."""
    ln = math.hypot(x1 - x0, y1 - y0)
    ux, uy = (x1 - x0) / ln, (y1 - y0) / ln
    nx, ny = -uy, ux
    at = lambda t, o: (x0 + ux * ln * t + nx * o, y0 + uy * ln * t + ny * o)  # noqa: E731
    out = [at(0, -w * 0.36), at(0.62, -w * 0.5), at(1, 0), at(0.62, w * 0.5), at(0, w * 0.36)]
    m = poly(out)
    f.shape(m, list(cols), w=line, amt=0, shine=0, angle=math.degrees(math.atan2(uy, ux)) + 180)
    dark_side = poly([at(0, 0.02 * w), at(0.62, 0.10 * w), at(1, 0), at(0.62, w * 0.5), at(0, w * 0.36)])
    if ny * 0.8 + nx * 0.5 < 0:
        dark_side = poly([at(0, -0.02 * w), at(0.62, -0.10 * w), at(1, 0), at(0.62, -w * 0.5), at(0, -w * 0.36)])
    f.put(both(m, dark_side), dark, 0.42)
    f.put(both(m, stroke([at(0.04, 0), at(0.62, 0.06 * w), at(0.97, 0)], 5, 3, smooth=False)), '#ffffff', 0.85)
    f.put(both(m, stroke([at(0.14, -0.22 * w), at(0.5, -0.30 * w)], 7, 4, smooth=False)), '#ffffff', 0.95)
    return m


def spray_s2heart():
    """A heart caught in ice, still burning pink."""
    f = Paint()
    vio = ('#ffffff', '#c8b0ff', '#6a4af0')
    for x1, y1, w, c in ((256, 4, 88, None), (150, 34, 70, vio), (362, 34, 70, vio), (62, 104, 66, None), (450, 104, 66, None), (12, 214, 60, vio), (500, 214, 60, vio), (30, 344, 56, None), (482, 344, 56, None), (104, 446, 58, vio), (408, 446, 58, vio), (256, 508, 74, None)):
        d = math.hypot(x1 - 256, y1 - 250)
        crystal(f, 256 + (x1 - 256) * 70 / d, 250 + (y1 - 250) * 70 / d, x1, y1, w, **({'cols': c, 'dark': '#2a0c8a'} if c else {}))
    h = heart_mask(256, 236, 9.6)
    f.put(grown(h, 24), INK)
    f.put(grown(h, 13), G.ramp(grown(h, 13), ['#ffffff', '#c8f2ff', '#6ac0ff']))
    f.shape(h, ['#ffb0d8', '#ff3f98', '#c40a6a'], w=7, shade='#5c0050', amt=0.5, by=(17, 17), shine=0, tone=11)
    # facets: the heart is cut like a stone
    for tri, c, a in (([(256, 180), (180, 128), (128, 190), (196, 236)], '#ffffff', 0.42), ([(256, 180), (332, 128), (384, 190), (316, 236)], '#ffd0ea', 0.28), ([(196, 236), (316, 236), (256, 372)], '#7a0060', 0.22), ([(128, 190), (196, 236), (256, 372), (150, 262)], '#ffffff', 0.14), ([(384, 190), (316, 236), (256, 372), (362, 262)], '#5c0050', 0.30)):
        f.put(both(h, poly(tri)), c, a)
    for ln in ([(256, 180), (196, 236), (256, 372)], [(256, 180), (316, 236), (256, 372)], [(196, 236), (316, 236)], [(196, 236), (118, 186)], [(316, 236), (394, 186)], [(256, 180), (180, 118)], [(256, 180), (332, 118)]):
        f.put(both(h, stroke(ln, 5, 4, smooth=False)), '#ffe6f4', 0.85)
    f.gloss(ell(162, 160, 15, 30, 40), ell(134, 206, 8, 13, 12))
    # frost creeping over it from below, icicles from its upper edge
    frost = both(h, union(blob([(120, 260), (190, 268), (230, 300), (268, 284), (320, 300), (392, 246), (420, 420), (100, 420)])))
    f.put(both(frost, minus(h, shift(h, -10, -14))), '#c8f4ff', 0.8)
    for x, y, r in ((256, 262, 34),):
        for k in range(6):
            a = math.radians(30 + k * 60)
            f.put(stroke([(x, y), (x + math.cos(a) * r, y + math.sin(a) * r)], 8, 6, smooth=False), '#ffffff')
            for q in (-1, 1):
                p0 = (x + math.cos(a) * r * 0.6, y + math.sin(a) * r * 0.6)
                f.put(stroke([p0, (p0[0] + math.cos(a + q * 1.05) * r * 0.36, p0[1] + math.sin(a + q * 1.05) * r * 0.36)], 6, 5, smooth=False), '#ffffff')
    for x, y, r in ((66, 40, 22), (452, 46, 18), (470, 446, 22), (44, 440, 16), (330, 480, 10)):
        f.shape(star(x, y, r, r * 0.3, 4), '#ffffff', w=6, amt=0, shine=0)
    b = back_shape(union(splat(91, 256, 250, 170, 17, 1.36)), ['#8a5aff', '#4a5aff', '#1a9af0'], '#120a5a')
    return finish(f, b, halo='#ff4fa8', white='#ffffff', seed=84, drip=(130, 300, 384), length=(14, 36), fog='#7ac8ff', haze=0.7, w1=8, w2=8)


def spray_s2wolf():
    """A white wolf howling at the northern lights."""
    f = Paint()
    fur, dark = ['#ffffff', '#dce8ff', '#9ab4ec'], '#1a2a7a'
    # the neck and the chest: three rows of big tufts, the lowest first
    chest = poly([(150, 512), (128, 476), (96, 478), (112, 430), (78, 420), (108, 368), (80, 344), (122, 306), (104, 276), (150, 246), (196, 214), (300, 232), (330, 262), (340, 300), (366, 322), (352, 352), (392, 384), (366, 402), (404, 446), (372, 456), (392, 512)])
    f.shape(chest, fur, w=14, shade=dark, amt=0.45, by=(15, 12), shine=0, tone=12)
    for pts in ([(126, 330), (150, 372), (134, 384), (166, 430), (150, 440), (176, 492)], [(214, 372), (222, 410), (206, 420), (230, 470), (222, 500)], [(300, 340), (290, 384), (312, 396), (298, 440), (318, 452), (308, 498)], [(180, 300), (192, 336), (178, 348), (200, 390)]):
        f.put(both(shrunk(chest, 6), stroke(pts, 9, 4, smooth=False)), '#6a84d0', 0.75)
    # the head, thrown back: drawn looking to the right and turned up
    at = lambda pts, deg=-47, x0=226, y0=196, s_=1.18: [(x0 + (x * math.cos(math.radians(deg)) - y * math.sin(math.radians(deg))) * s_, y0 + (x * math.sin(math.radians(deg)) + y * math.cos(math.radians(deg))) * s_) for x, y in pts]  # noqa: E731
    far_ear = poly(at([(-44, -60), (-14, -72), (-74, -124), (-110, -122)]))
    f.shape(far_ear, ['#9ab4ec', '#5a76c8'], w=11, shade=dark, amt=0.4, shine=0)
    jaw = blob(at([(30, 24), (84, 44), (138, 60), (148, 70), (138, 82), (92, 80), (40, 70), (10, 56)]))
    f.shape(jaw, fur, w=12, shade=dark, amt=0.45, by=(7, 9), shine=0)
    mouth = poly(at([(28, 14), (96, 14), (162, 4), (142, 62), (88, 50), (34, 34)]))
    f.shape(mouth, ['#8a0f4a', '#3a0628'], w=9, amt=0, shine=0)
    f.shape(blob(at([(46, 32), (84, 28), (118, 36), (132, 50), (108, 54), (74, 50)])), ['#ff9ac8', '#ff4f98'], w=5, amt=0.25, shine=0.6, rim=4)
    for x, y, ln in ((124, 58, 24), (108, 54, 15), (92, 50, 12)):       # the lower teeth
        f.shape(poly(at([(x - 7, y + 2), (x + 7, y + 4), (x + 1, y - ln)])), '#ffffff', w=4, amt=0, shine=0)
    skull = blob(at([(-150, 30), (-128, -22), (-86, -58), (-40, -78), (4, -76), (34, -58), (52, -38), (96, -30), (140, -26), (166, -20), (174, -6), (164, 8), (118, 18), (72, 24), (42, 40), (20, 74), (-40, 88), (-110, 74)]))
    f.shape(skull, fur, w=14, shade=dark, amt=0.40, by=(12, 14), shine=0, tone=12)
    # the coat over the brow and the bridge of the nose is darker
    f.put(both(shrunk(skull, 4), poly(at([(-160, 10), (-120, -40), (-80, -70), (-30, -90), (20, -86), (50, -54), (150, -36), (150, -20), (92, -18), (58, -22), (34, -12), (22, 4), (4, -8), (-20, 2), (-34, 24), (-58, 14), (-80, 42), (-104, 30), (-130, 56)]))), '#7a96e0', 0.95)
    f.put(both(shrunk(skull, 10), stroke(at([(-96, -44), (-40, -70), (4, -68), (36, -46), (92, -26), (140, -22)]), 8, 4)), '#c2d4ff', 0.9)
    for x, y, ln in ((148, 8, 30), (128, 12, 16), (112, 14, 13), (96, 16, 11)):       # and the upper ones
        f.shape(poly(at([(x - 8, y - 5), (x + 8, y - 7), (x - 1, y + ln)])), '#ffffff', w=4, amt=0, shine=0)
    f.put(stroke(at([(164, 8), (118, 17), (74, 23), (44, 38)]), 7, 5), INK)
    nose = blob(at([(146, -32), (170, -30), (182, -12), (172, 2), (156, -4)]))
    f.shape(nose, ['#5a4a9a', '#120a2c'], w=8, amt=0, shine=0)
    f.gloss(ell(*at([(168, -20)])[0], 7, 4, -47))
    # the eye, shut while it sings; the ear laid back
    f.put(stroke(at([(18, -26), (34, -16), (54, -22)]), 11, 6), INK)
    f.put(stroke(at([(8, -42), (30, -44), (48, -34)]), 9, 5), '#3a4ea8')
    ear = poly(at([(-76, -50), (-30, -66), (-66, -112), (-138, -136), (-112, -84)]))
    f.shape(ear, ['#ffffff', '#b4c8f4', '#7a96e0'], w=12, shade=dark, amt=0.4, by=(6, 8), shine=0.5, rim=6)
    f.put(poly(at([(-72, -62), (-46, -70), (-74, -102), (-116, -120), (-98, -84)])), '#ff8ac4')
    # tufts of the cheek over the neck
    f.shape(poly(at([(18, 30), (30, 78), (4, 70), (0, 112), (-26, 84), (-44, 122), (-62, 84), (-92, 108), (-92, 66), (-130, 70), (-96, 26), (-40, 10)])), ['#ffffff', '#eaf2ff', '#b0c6f4'], w=10, shade=dark, amt=0.32, by=(7, 9), shine=0, tone=11)
    for pts in ([(-8, 34), (-14, 62)], [(-40, 36), (-48, 66)], [(-72, 36), (-82, 58)]):
        f.put(stroke(at(pts), 7, 4, smooth=False), '#6a84d0', 0.8)
    # a heart of ice on a ribbon
    f.shape(stroke([(112, 356), (168, 400), (244, 408), (318, 382), (350, 340)], 21, 19), ['#ff8ac8', '#e01a7a'], w=9, amt=0.3, shade='#5a0040', by=(4, 5), shine=0.6, rim=4)
    f.shape(heart_mask(238, 436, 3.0), ['#ffd0ea', '#ff4fa4', '#c01070'], w=10, amt=0.35, by=(5, 6), shine=0.9, rim=6)
    b = Paint()
    moon = ell(256, 236, 224)
    b.shape(moon, ['#0c1a5a', '#142a86', '#2a4ac0'], ink='#060c34', w=11, amt=0, shine=0)
    for y0, col, a, seed in ((118, '#2af0a4', 0.95, 0), (196, '#4ac8ff', 0.8, 1.2), (74, '#b06aff', 0.85, 2.2)):
        top = [(x, y0 + 26 * math.sin(x / 58 + seed) + 14 * math.sin(x / 23 + seed * 2)) for x in range(10, 512, 14)]
        ribbon = poly(top + [(x, y + 74 + 12 * math.sin(x / 31)) for x, y in reversed(top)])
        fade = np.clip(1 - (G.YY - np.interp(G.XX[0], [p[0] for p in top], [p[1] for p in top])[None, :]) / 84, 0, 1)
        b.put(both(both(ribbon, shrunk(moon, 4)) * fade * (0.62 + 0.38 * np.sin(G.XX / 7.0 + seed)), 1), col, a)
    for x, y, r in ((92, 150, 9), (420, 300, 12), (150, 86, 7), (446, 200, 7), (330, 40, 6), (84, 250, 6)):
        b.put(star(x, y, r, r * 0.3, 4), '#ffffff')
    for i in range(20):
        r = np.random.RandomState(300 + i)
        x, y = r.uniform(40, 472), r.uniform(30, 470)
        f_ = ell(x, y, r.uniform(3, 6.5))
        b.put(both(f_, moon), '#ffffff', 0.95)
    return finish(f, b, halo='#3ae0ff', white='#ffffff', seed=85, drip=(170, 256, 340), length=(8, 20), fog='#6ae0ff', haze=0.7, w1=8, w2=8)


def spray_s3kraken():
    """The kraken, its arms round the edge of the picture, one eye on whoever looks."""
    f = Paint()
    skin, dark = ['#d08aff', '#8a3af0', '#4a1ab4'], '#1c0660'

    def arm(pts, w0, w1, front=True):
        m = stroke(pts, w0, w1)
        f.shape(m, skin if front else ['#8a4ae0', '#5a22b8', '#34108a'], w=12, shade=dark, amt=0.45, by=(8, 10), shine=0.55, rim=6)
        path = spline(pts, closed=False, steps=24)
        seg = np.cumsum([0] + [math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(path, path[1:])])
        total, d = seg[-1], w0 * 0.35
        while d < total * 0.95:      # suckers on its inner side
            i = int(np.searchsorted(seg, d))
            i = min(max(1, i), len(path) - 1)
            (x0, y0), (x1, y1) = path[i - 1], path[i]
            ln = math.hypot(x1 - x0, y1 - y0) or 1
            w = w0 + (w1 - w0) * d / total
            side = 1 if (256 - x1) * -(y1 - y0) + (256 - y1) * (x1 - x0) > 0 else -1
            x, y = x1 - (y1 - y0) / ln * w * 0.27 * side, y1 + (x1 - x0) / ln * w * 0.27 * side
            r = max(3.2, w * 0.17)
            f.put(ell(x, y, r + 2.6), '#3a0c8a')
            f.put(ell(x, y, r), '#ffc4e6')
            f.put(ell(x + r * 0.16, y + r * 0.2, r * 0.48), '#e04a9a')
            d += r * 3.1
    # arms behind the head
    arm([(170, 300), (90, 250), (70, 160), (116, 92), (172, 104), (160, 146), (134, 138)], 56, 14, False)
    arm([(342, 300), (424, 250), (444, 160), (396, 92), (340, 104), (352, 146), (378, 138)], 56, 14, False)
    head = blob([(256, 34), (330, 52), (380, 108), (392, 180), (368, 250), (330, 304), (256, 326), (182, 304), (144, 250), (120, 180), (132, 108), (182, 52)])
    f.shape(head, ['#eaa8ff', '#a04aff', '#5a1ec8'], w=14, shade=dark, amt=0.5, by=(18, 18), shine=0.85, rim=13, tone=12)
    for x, y, r in ((190, 96, 13), (226, 72, 9), (322, 92, 15), (344, 136, 9), (170, 134, 8), (290, 66, 7)):
        f.put(ell(x, y, r), '#5a1ec8', 0.75)
        f.put(ell(x - 2, y - 2, r * 0.6), '#c07aff', 0.9)
    # the eyes: big, golden, a slit in each, the brows angry
    for s in (1, -1):
        eye = blob([(X(158, s), 206), (X(190, s), 172), (X(232, s), 186), (X(240, s), 222), (X(212, s), 250), (X(174, s), 242)])
        f.shape(eye, ['#fffbc0', '#ffd21a', '#ff8a00'], w=11, amt=0.25, shade='#c24a00', by=(6, 6), shine=0)
        f.put(both(eye, ell(X(204, s), 212, 11, 34, 8 * s)), INK)
        f.gloss(ell(X(204, s) - 12, 196, 9, 9), ell(X(204, s) + 10, 230, 4, 4))
        f.shape(poly([(X(138, s), 178), (X(176, s), 150), (X(246, s), 186), (X(244, s), 206), (X(182, s), 180)]), ['#a04aff', '#5a1ec8'], w=8, shade=dark, amt=0.3, shine=0.5, rim=4)
    f.shape(blob([(226, 266), (256, 256), (286, 266), (278, 300), (256, 318), (234, 300)]), ['#ffcf6a', '#d8801a'], w=9, amt=0.35, shade='#5a2a00', shine=0.7, rim=5)
    f.put(stroke([(232, 280), (256, 290), (280, 280)], 6), '#5a2a00')
    # arms in front, curling round a ship's wheel of light and out over the edge
    arm([(182, 288), (112, 312), (56, 372), (68, 444), (132, 462), (160, 420), (128, 398), (112, 420)], 62, 14)
    arm([(330, 288), (400, 312), (456, 372), (444, 444), (380, 462), (352, 420), (384, 398), (400, 420)], 62, 14)
    arm([(226, 306), (196, 372), (214, 444), (176, 486), (128, 500)], 60, 16)
    arm([(286, 306), (316, 372), (298, 444), (336, 486), (384, 500)], 60, 16)
    # a trident snapped in its grip? no: a pearl it guards
    f.shape(ell(256, 424, 40), ['#ffffff', '#e4f4ff', '#a8b8f0'], w=11, shade='#5a4ab0', amt=0.4, by=(9, 10), shine=0)
    f.gloss(ell(240, 406, 12, 8, -30), ell(272, 442, 5, 4, -30))
    b = Paint()
    sea = union(cloud([(256, 250, 170), (120, 190, 76), (392, 190, 76), (84, 316, 72), (428, 316, 72), (150, 412, 80), (362, 412, 80), (256, 90, 90), (256, 440, 90)]))
    b.shape(sea, ['#3af0f0', '#1492d8', '#0a3a9a'], ink='#04124a', w=11, shade='#04124a', amt=0.3, by=(12, 14), shine=0.4, tone=11)
    for x, y, r in ((66, 118, 16), (446, 112, 20), (470, 250, 12), (38, 246, 12), (474, 420, 15), (36, 410, 11), (200, 26, 9), (420, 60, 9)):
        b.shape(ell(x, y, r), ['#eaffff', '#5ae0ff'], ink='#04124a', w=5, amt=0, shine=0)
        b.put(ell(x - r * 0.3, y - r * 0.35, r * 0.3), '#ffffff')
    return finish(f, b, halo='#1ae8ff', white='#ffffff', seed=86, drip=(108, 200, 316, 404), length=(10, 26), fog='#3ad8ff', haze=0.65, w1=8, w2=8)


def spray_s3shell():
    """A pearl in its shell, in a light of its own."""
    f = Paint()
    # the upper half: ribs like a fan
    cx, cy = 256, 336
    n = 9
    ribs = []
    for i in range(n):
        a = math.radians(-90 + (i - (n - 1) / 2) * 20.5)
        ln = 292 - 5.0 * abs(i - (n - 1) / 2) ** 1.7
        ribs.append((a, ln))
    whole = union(*[stroke([(cx + math.cos(a) * 40, cy + math.sin(a) * 40), (cx + math.cos(a) * ln * 0.86, cy + math.sin(a) * ln * 0.86)], 44, 92, smooth=False) for a, ln in ribs])
    f.put(grown(whole, 14), INK)
    for j in sorted(range(n), key=lambda i: -abs(i - (n - 1) / 2)):
        a, ln = ribs[j]
        m = stroke([(cx + math.cos(a) * 40, cy + math.sin(a) * 40), (cx + math.cos(a) * ln * 0.86, cy + math.sin(a) * ln * 0.86)], 40, 86, smooth=False)
        f.put(grown(m, 5), '#8a1a5a')
        f.put(m, G.radial(cx, cy, 300, ['#c81a5a', '#ff4f7a', '#ff8a8a', '#ffc8b0', '#fff2e4']))
        nx, ny = -math.sin(a), math.cos(a)
        f.put(minus(m, shift(m, -11 * (1 if nx > 0 else 1), -4)), '#8a1a6a', 0.35)
        f.put(both(shrunk(m, 7), stroke([(cx + math.cos(a) * 120 - nx * 12, cy + math.sin(a) * 120 - ny * 12), (cx + math.cos(a) * ln * 0.86 - nx * 20, cy + math.sin(a) * ln * 0.86 - ny * 20)], 9, 16, smooth=False)), '#ffffff', 0.7)
    for r in (150, 206, 250):    # growth rings
        ring = both(whole, minus(ell(cx, cy, r + 4), ell(cx, cy, r - 4)))
        f.put(ring, '#c83a8a', 0.40)
    # the light in it
    glow = np.exp(-((G.XX - 256) ** 2 + (G.YY - 316) ** 2) / (2 * 74 ** 2)).astype(np.float32)
    f.put(both(glow, whole), '#bff6ff', 0.95)
    rays = (np.cos(np.arctan2(G.YY - 316, G.XX - 256) * 14) > 0.35).astype(np.float32) * np.clip(1.2 - np.hypot(G.XX - 256, G.YY - 316) / 170, 0, 1).astype(np.float32)
    f.put(both(rays, whole), '#eaffff', 0.55)
    # the lower half, a bowl with its own ribs
    bowl = blob([(56, 330), (92, 316), (156, 344), (256, 360), (356, 344), (420, 316), (456, 330), (446, 384), (392, 444), (318, 478), (256, 486), (194, 478), (120, 444), (66, 384)])
    f.shape(bowl, ['#ffd8c8', '#ff7a8a', '#c8246a'], w=14, shade='#6a0a4a', amt=0.45, by=(10, 14), shine=0.8, rim=9, tone=11)
    for x in (112, 160, 208, 256, 304, 352, 400):
        f.put(both(shrunk(bowl, 5), stroke([(x, 338 + (1 - ((x - 256) / 200) ** 2) * 24), (256 + (x - 256) * 0.72, 430), (256 + (x - 256) * 0.45, 486)], 8, 5)), '#a81a5e', 0.65)
        f.put(both(shrunk(bowl, 8), stroke([(x - 14, 342 + (1 - ((x - 256) / 200) ** 2) * 24), (256 + (x - 14 - 256) * 0.74, 424)], 7, 3)), '#fff0e4', 0.7)
    lip = minus(bowl, shift(bowl, 0, 17))
    f.put(lip, '#fff6ea', 0.95)
    # the pearl
    f.shape(ell(256, 306, 78), ['#ffffff', '#fdeafc', '#c4b8f4', '#8a8ae0'], w=13, shade='#5a48b0', amt=0.32, by=(16, 18), shine=0)
    p_ = ell(256, 306, 78)
    f.put(both(p_, minus(ell(262, 316, 66), ell(250, 298, 68))), '#ff9ad8', 0.45)
    f.put(both(p_, minus(ell(256, 306, 70), ell(262, 300, 70))), '#7af0ff', 0.6)
    f.gloss(ell(226, 272, 24, 15, -35), ell(206, 306, 7, 11, 10), ell(294, 346, 8, 5, -35))
    K_ = ((150, 246, 24), (372, 224, 20), (330, 408, 0), (256, 206, 15))
    for x, y, r in K_:
        if r:
            f.shape(star(x, y, r * 1.5, r * 0.42, 4), '#ffffff', w=6, amt=0, shine=0)
    # weeds and bubbles at its sides
    b = Paint()
    for s in (1, -1):
        for x, top, c in ((34, 250, ['#7af0b0', '#12a47a']), (66, 170, ['#5ae0d0', '#0a7a9a']), (12, 340, ['#5ae0d0', '#0a7a9a'])):
            pts = [(X(x + 34, s), 480), (X(x + 6, s), 420), (X(x + 40, s), 350), (X(x + 10, s), top + 40), (X(x + 34, s), top)]
            b.shape(stroke(pts, 34, 10), c, ink='#04324a', w=9, amt=0.3, shade='#04324a', by=(5, 5), shine=0.5, rim=4)
    b.shape(cloud([(256, 280, 210), (90, 400, 70), (422, 400, 70), (256, 440, 110)]), ['#5af0f0', '#1aa0e4', '#1a4ac0'], ink='#04124a', w=10, shade='#04124a', amt=0.25, by=(12, 14), shine=0.4, tone=11)
    for x, y, r in ((64, 96, 20), (110, 46, 12), (446, 84, 24), (398, 34, 12), (488, 162, 12), (24, 176, 11), (256, 14, 9)):
        b.shape(ell(x, y, r), ['#f4ffff', '#6ae8ff'], ink='#04124a', w=6, amt=0, shine=0)
        b.put(ell(x - r * 0.32, y - r * 0.36, r * 0.32), '#ffffff')
    return finish(f, b, halo='#ff6ab0', white='#ffffff', seed=87, drip=(130, 256, 380), length=(10, 26), fog='#5ae8ff', haze=0.65, w1=8, w2=8)
