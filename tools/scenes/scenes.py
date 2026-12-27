"""
Every background of the launcher, one function each. python scenes.py <name> [size] → out/<name>.png + -dist.png + .json (anchors);
finish.py grades them and writes hammer-launcher/src/renderer/assets/scenes/. See README.md.
"""
from kit import *
import json, os
OUT = os.environ.get('SCENES_OUT', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out'))
INFO = {}
def go(light_, figures=None, exposure=.12, **more):
    INFO.update(light=light_, figures=figures or {}, **more); INFO['exposure'] = exposure
def grow(w, n, kinds, on=('grass', 'green')):
    for (x, y, z), b in list(w.items()):
        if b in on and (x, y, z+1) not in w and RN.random() < n: w[(x, y, z+1)] = RN.choice(kinds)
def mats(lava=.85, lamp=1.9, win=1.3): start(); return materials(lava=lava, lamp=lamp, win=win)
def far_isles(m, places):
    for cx, cy, cz, r, sd in places:
        f = {}; island(f, 0, 0, r, 'grass', 10, sd, glow='lava'); tree(f, -3, 1, 0, 4, 2.6, 'lo' if sd % 2 else 'ly', sd)
        if sd % 3: box(f, 2, 0, 0, 4, 2, 8, 'dbrick'); box(f, 1, -1, 9, 5, 3, 9, 'roof'); box(f, 2, 0, 10, 4, 2, 10, 'lamp'); f[(3, 0, 4)] = 'win'; f[(3, 0, 6)] = 'win'
        else: small_house(f, 1, -1, 0, 4, 4, 3)
        mesh('far', f, m, 1, (cx, cy, cz))
def world_picture(isle, colors, ratio):
    """one of the isles (out/isles) over a two-colour sky → a file for picture()"""
    from PIL import Image
    f = os.path.join(OUT, 'isles', isle+'.png'); W = 700; H_ = int(W/ratio); a, b = hx(colors[0]), hx(colors[1])
    y = np.linspace(0, 1, H_)[:, None, None]**1.3; im = Image.fromarray(np.uint8((a*(1-y)+b*y)*np.ones((H_, W, 1))*255)).convert('RGBA')
    if os.path.exists(f): p = Image.open(f).convert('RGBA'); s = int(min(W, H_)*1.12); p = p.resize((s, s), Image.LANCZOS); im.alpha_composite(p, (max(0, (W-s)//2), max(0, int((H_-s)*.6)))) if s <= W and s <= H_ else im.paste(p, ((W-s)//2, int((H_-s)*.6)), p)
    out = os.path.join(OUT, f'pic-{isle}-{int(ratio*100)}.png'); im.convert('RGB').convert('RGBA').save(out); return out
SKY2 = [(0, '5a2c3c'), (.18, 'a8563c'), (.26, 'f0903e'), (.295, 'ffb65c'), (.335, 'e88048'), (.385, 'a8505a'), (.45, '663a62'), (.56, '3a2850'), (.75, '1f1838'), (1, '120f28')]
NIGHT = [(0, '141426'), (.24, '2b2a4c'), (.28, '6a4a70'), (.31, 'b86a5a'), (.36, '5c4276'), (.46, '2e2a5c'), (.65, '181a3e'), (1, '0a0c22')]

def graj():
    m = mats(lamp=2.4, win=1.35); w = {}
    island(w, 0, 3, 23, 'grass', 12, 4, glow='lava', sx=1.2)
    for (x, y, z), b in list(w.items()):
        if z == -1 and abs(x-(.35*max(0, y+2)*.9)+1.2*math.sin(y*.5)) < 1.9 and y < 8 and RN.random() < .88: w[(x, y, z)] = 'path' if RN.random() < .75 else 'cobble'
        if z == -1 and b == 'grass' and y > -3 and n2(x*.4, y*.4, 9) > .80: w[(x, y, 0)] = 'lo' if RN.random() < .5 else 'ly'
    for x in range(3, 14):
        for y in range(7, 15): w[(x, y, -1)] = 'sbrick'; w.pop((x, y, 0), None)
    box(w, 3, 7, 0, 13, 14, 4, 'sbrick', True)
    for x in (3, 8, 13):
        for y in (7, 14): box(w, x, y, 0, x, y, 5, 'log')
    for x in range(4, 8):
        for z in range(0, 4): w.pop((x, 7, z), None)
    for x in range(3, 14): w[(x, 7, 5)] = 'dark'; w[(x, 14, 5)] = 'dark'; w[(x, 7, 4)] = 'dark'
    box(w, 4, 10, 0, 7, 13, 3, 'deep')
    for x in (5, 6):
        for z in (1, 2): w[(x, 10, z)] = 'lava'
    for x, z in ((10, 1), (10, 2), (11, 1), (11, 2)): w[(x, 7, z)] = 'win'
    w[(4, 8, 3)] = 'lamp'; w[(7, 8, 3)] = 'lamp'
    for i in range(5):
        for x in range(2, 15):
            for y in (6+i, 15-i): w[(x, y, 5+i)] = 'roof'
        for y in range(7+i, 15-i):
            for x in (3, 13): w[(x, y, 5+i)] = 'spruce'
    box(w, 11, 12, 5, 12, 13, 11, 'dbrick'); w[(11, 12, 12)] = 'lava'; w[(12, 13, 12)] = 'lava'; w[(11, 13, 12)] = 'coal'; w[(12, 12, 12)] = 'coal'
    for x, y in ((14, 8), (15, 8), (16, 7), (16, 6), (17, 5), (17, 4), (18, 3), (18, 2), (18, 1), (19, 0), (19, -1)):
        for d in (0, 1): w[(x+d, y, -1)] = 'lava'; w.pop((x+d, y, 0), None)
    for x in range(6, 12):
        for y in range(-1, 5):
            if not (x in (6, 11) and y in (-1, 4)): w[(x, y, 0)] = 'dbrick'
    for x in (6, 11): w[(x, 1, 0)] = 'gold'; w[(x, 2, 0)] = 'gold'
    for y in (-1, 4): w[(8, y, 0)] = 'gold'; w[(9, y, 0)] = 'gold'
    box(w, 8, 1, 1, 9, 2, 1, 'anvil'); box(w, 7, 1, 2, 10, 2, 2, 'anvil')
    tree(w, -11, 5, 0, 6, 3.9, 'lo', 2, 'ly'); tree(w, -17, 12, 0, 5, 3.3, 'ly', 5, 'lo'); tree(w, 19, 13, 0, 6, 3.4, 'lo', 11, 'ly'); tree(w, 0, 19, 0, 4, 2.6, 'ly', 8, 'lo')
    for x, y, b in ((-9, 0, 'oak'), (-8, 0, 'oak'), (12, 5, 'hay'), (13, 5, 'hay'), (13, 4, 'hay'), (2, 8, 'gold'), (-10, 0, 'dark'), (4, 5, 'coal')): w[(x, y, 0)] = b
    w[(-9, 0, 1)] = 'hay'; w[(12, 5, 1)] = 'hay'
    for (x, y, z), b in list(w.items()):
        if z == -1 and b == 'grass' and (x, y, 0) not in w and RN.random() < .2 and not (abs(x+1.9) < 1.6 and abs(y+11.9) < 1.6): w[(x, y, 0)] = 'flo' if RN.random() < .13 else 'tuft'
    for x, y, a_, h in ((-5.2, -6, 1, 2.8), (3.2, -6.4, 0, 1.6), (-6.5, 4, 1, 2.6), (1.2, 7, 0, 1.5), (14, -1, -1, 2.6)): lantern(m, x, y, 0, h, a_)
    mesh('isle', w, m)
    colored('hammer', hammer_vox(), .27, (8.6, 1.4, 5.5), (R_(8), R_(24), R_(-14)), .35, .3)
    far_isles(m, ((-38, 46, 5, 8, 21), (36, 55, 9, 9, 22), (-12, 78, 13, 10, 23), (62, 80, 2, 12, 24), (-70, 85, 10, 12, 25)))
    ridge(m, 170, 7, -5, 31, 5); ridge(m, 240, 11, -5, 41, 7)
    clouds(m, [(-26, 30, 9, 4), (20, 28, 10, 4), (2, 44, 12, 6), (-44, 40, 11, 5), (40, 40, 9, 5)], 3, 4)
    sunblock((-14, 200, 19), 20, power=4); world_sky(DUSK, 2.6)
    light('SUN', (0, 0, 0), 'ffb166', 9, look=(1, -.32, -.40), angle=.03)
    light('AREA', (-7, -17, 5.5), 'ffdcb4', 520, 4, (-1.9, -11.2, 1.2)); light('AREA', (9, -16, 11), '93a8ff', 1500, 10, (3, 4, 2)); light('AREA', (-14, -10, 14), 'ffc58a', 1500, 10, (0, 2, 1))
    light('POINT', (5.5, 8.2, 2), 'ff8a2a', 800, .7); light('POINT', (8.9, -2.4, 4.2), 'ffc070', 300, .6); light('POINT', (16, 3, 1.5), 'ff7a22', 300, .8)
    camera((-.6, -18.6, 2.35), (.95, -8.6, 1.42), 25, dof=7.6, fstop=4.5)
    go('#ffb066', {'main': anchor((-1.9, -11.9, 0), 1, R_(10))}, sun=(.36, .30), start=26)

def instancje():
    m = mats(); far_isles(m, ((-44, 60, 9, 8, 21), (47, 66, 12, 9, 22), (-14, 100, 22, 9, 24), (24, 120, 26, 9, 25), (-80, 110, 20, 11, 26), (84, 120, 24, 12, 27)))
    clouds(m, [(-14, 12, -5, 5), (0, 9, -6, 6), (14, 12, -5, 5), (-30, 20, -3, 6), (30, 22, -3, 6), (0, 26, -3, 8), (-46, 34, -2, 7), (46, 36, -2, 7), (-22, 44, 9, 4), (24, 46, 11, 4)], 3, 3)
    sunblock((58, 200, 1), 20, power=5); world_sky(SKY2, 1.75); light('SUN', (0, 0, 0), 'ffb166', 7.5, look=(.9, .45, -.55), angle=.04)
    camera((0, -33, 8.6), (0, 0, 1.9), 31); go('#ffb066', sun=(.76, .26), start=44, density=190., horizon=.30, embers=90)

def sklep():
    m = mats(lamp=2.2, win=1.5); w = {}; X, Y0, Y1, H = 17, -9, 13, 15
    for x in range(-X, X+1):
        for y in range(Y0, Y1+1):
            t = 'dbrick' if (x//2+y//2) % 2 else 'deep'
            if abs(x) <= 2 and y < 9: t = 'red' if abs(x) < 2 else 'gold'
            w[(x, y, -1)] = t
    for x in range(-X, X+1):
        for z in range(H):
            r = math.hypot(x, z-7.5)
            if r < 4.7: continue
            w[(x, Y1, z)] = 'gold' if r < 5.8 else 'dbrick' if z % 5 else 'sbrick'
    for y in range(Y0, Y1+1):
        for s in (-1, 1):
            for z in range(H): w[(s*X, y, z)] = 'dbrick'
            if y % 6 == 3:
                for z in range(H): w[(s*(X-1), y, z)] = 'log'; w[(s*(X-2), y, z)] = 'dark' if z in (0, H-1, H-2) else 'log'
    for x, y, h in ((0, 2, 1), (-8, 3, 0), (8, 3, 0)):
        for a in range(-3, 4):
            for b in range(-3, 4):
                r = math.hypot(a, b)
                if r < 3.5: w[(x+a, y+b, 0)] = 'sbrick' if r < 2.9 else 'gold'
                if h and r < 2.4: w[(x+a, y+b, 1)] = 'dbrick' if r < 1.9 else 'gold'
    for x, y, b in ((-13, 8, 'gold'), (-13, 9, 'gold'), (-12, 9, 'gold'), (12, 9, 'gold'), (13, 9, 'dgold'), (13, 8, 'gold'), (12, 8, 'gold'), (-12, 8, 'dgold')): w[(x, y, 0)] = b
    w[(-13, 9, 1)] = 'gold'; w[(13, 9, 1)] = 'gold'
    for s in (-1, 1):
        for z in range(1, 9):
            for y in (9, 10): w[(s*15, y, z)] = 'book' if z % 3 else 'dark'
    mesh('hall', w, m)
    for x in (-11.4, 11.0): lantern(m, x, -1.2, 0, 2.1)
    for x in (-4.6, 4.2): lantern(m, x, 6.5, 0, 2.6)
    far_isles(m, ((3, 60, 8, 8, 22),)); world_sky(DUSK, 2.2); light('SUN', (0, 0, 0), 'ffb166', 10, look=(.10, -1, -.42), angle=.03)
    for x, e in ((0, 900), (-8, 620), (8, 620)): light('AREA', (x*.9, -5, 10), 'ffe2bd', e, 2.2, (x, 3, 2.5))
    light('AREA', (-12, -8, 9), '8fa6ff', 600, 6, (0, 3, 2)); light('AREA', (12, -8, 9), 'ffb36b', 500, 6, (0, 3, 2)); light('POINT', (0, 11, 3), 'ff9a40', 500, .8)
    camera((0, -14.5, 4.7), (0, 2, 3.45), 27, dof=16.2, fstop=2.6)
    go('#ffb878', {'main': anchor((0, 2, 2), 1.5), 'left': anchor((-8, 3, 1), 1.5, R_(18)), 'right': anchor((8, 3, 1), 1.5, R_(-18))}, exposure=.25, sun=(.5, .36), start=30, density=140., rays=.34, bloom=.36)

def room_end(at, look, lens, figs, sky=DUSK, sun=(.5, .34), light_='#ffb878', far=((2, 62, 8, 8, 22),), m=None, **o):
    if m and far: far_isles(m, far)
    world_sky(sky, 2.1); light('SUN', (0, 0, 0), 'ffb166', o.pop('sunpower', 8), look=o.pop('sunlook', (.05, -1, -.46)), angle=.03)
    camera(at, look, lens, dof=o.pop('dof', 16), fstop=o.pop('fstop', 3), shift=o.pop('shift', 0))
    go(light_, {k: anchor(*v) for k, v in figs.items()}, exposure=.22, sun=sun, start=30, density=140., rays=.32, bloom=.35, **o)

def szafa():
    m = mats(lamp=1.7); w = {}; hall(w, 14, -10, 9, 14, (-3, 7.0, 4.7)); podium(w, -3, 0, 2.9, 2)
    for z in range(8):
        for y in (4, 5, 6): w[(-13, y, z)] = 'dark' if z % 3 == 0 else 'book'
    for x in range(-8, 3):
        for y in range(-9, -3):
            if abs(x+3) < 2.4: w[(x, y, -1)] = 'red' if abs(x+3) < 1.6 else 'gold'
    for x, y, b in ((-9, 6, 'oak'), (-10, 6, 'oak'), (-9, 7, 'oak'), (4, 7, 'oak'), (5, 7, 'oak'), (-10, 7, 'gold'), (5, 6, 'gold')): w[(x, y, 0)] = b
    w[(-9, 6, 1)] = 'gold'; w[(4, 7, 1)] = 'gold'; tree(w, -11, 2, 0, 2, 1.7, 'lp', 4); w[(-11, 2, -1)] = 'grass'
    mesh('room', w, m)
    for x, y in ((-7.6, -2.6), (1.2, -2.6)): lantern(m, x, y, 0, 1.7)
    light('AREA', (-6, -7, 8), 'ffe6c8', 620, 2.4, (-2.6, 0, 3.2)); light('AREA', (5, -7, 7), '9db4ff', 420, 5, (-2, 0, 3)); light('AREA', (8, -6, 9), 'ffb878', 700, 6, (4, 4, 2)); light('POINT', (-3, 7, 3), 'ff9a40', 420, .8)
    room_end((1.35, -10.6, 3.95), (1.2, 0, 3.35), 31, {'main': ((-2.5, .3, 2), 1.42, R_(12)), 'pet': ((-.95, -.75, 2), .6, R_(-22))}, sun=(.33, .34), far=((-14, 62, 6, 8, 22), (9, 70, 16, 5, 24)), m=m, sunpower=9, sunlook=(.16, -1, -.46), dof=11.4, fstop=2.8, shift=-.05)

def przekuwanie():
    m = mats(lamp=1.7); w = {}; hall(w, 16, -10, 10, 15, (0, 8.0, 4.6)); podium(w, -7, 2, 2.7, 1); podium(w, 7, 2, 2.7, 1)
    for x in range(-2, 3):
        for y in range(5): w[(x, y, 0)] = 'dbrick' if abs(x) < 2 else 'gold'
    box(w, -1, 2, 1, 1, 2, 1, 'anvil'); box(w, -2, 2, 2, 2, 2, 2, 'anvil')
    for x in (-1, 0, 1): w[(x, 6, 0)] = 'lava'; w[(x, 7, 0)] = 'lava'
    for x in (-2, 2):
        for y in (6, 7): w[(x, y, 0)] = 'dbrick'; w[(x, y, 1)] = 'gold'
    mesh('room', w, m)
    for x in (-3.6, 3.2): lantern(m, x, -2, 0, 1.7)
    colored('hammer', hammer_vox(), .19, (0.4, 1.6, 5.6), (R_(6), R_(24), R_(-10)), .35, .3); colored('ring', ring_vox(9, (120, 220, 255)), .17, (7.4, 2.2, 1.12), (0, 0, 0), 0, .4, 2.4)
    light('AREA', (-6, -7, 8), 'ffe6c8', 800, 2.4, (-6.6, 2, 3)); light('AREA', (7, -7, 8), 'e6f0ff', 800, 2.4, (7, 2, 3)); light('AREA', (0, -9, 10), 'ffc890', 500, 7, (0, 3, 2)); light('POINT', (0, 5, 2.4), 'ff8a30', 420, .6); light('POINT', (7.4, -.6, 2.2), '6fd8ff', 160, .5)
    room_end((0, -14.6, 4.5), (0, 2, 3.25), 30, {'left': ((-6.6, 2.2, 1), 1.5, R_(14)), 'right': ((7.4, 2.2, 1), 1.5, R_(-14))}, m=m, dof=16.6)

# ───────────── the pages with a lot on them: the scene speaks from the edges and the middle distance ─────────────

def serwery():
    """a harbour in the sky: islands tied by bridges, a tall beacon sending beams"""
    m = mats(lamp=2.4, win=1.6); w = {}
    island(w, -9, 8, 9, 'sbrick', 11, 91, ('sbrick', 'dbrick', 'deep'), glow='lava'); island(w, 13, 12, 7, 'grass', 9, 92, glow='lava'); island(w, 2, 26, 6, 'grass', 8, 93, glow='lava')
    for i in range(11): box(w, -10+i//6, 8, i, -7-i//6, 11, i, 'sbrick' if i % 4 else 'gold', True)
    box(w, -11, 7, 11, -6, 12, 11, 'gold'); box(w, -10, 8, 12, -7, 11, 14, 'lava'); box(w, -11, 7, 15, -6, 12, 15, 'dbrick'); box(w, -10, 8, 16, -7, 11, 16, 'roof'); w[(-9, 9, 17)] = 'gold'; w[(-8, 9, 17)] = 'gold'
    for z in (2, 5, 9):
        for x in (-9, -8): w[(x, 8, z)] = 'win'
    for i in range(12):
        x = -1+i; y = 9+i//4
        for d in (0, 1, 2): w[(x, y+d, -1-(1 if 3 < i < 8 else 0))] = 'oak'
        if i % 3 == 0: w[(x, y, 0)] = 'dark'; w[(x, y+2, 0)] = 'dark'
    small_house(w, 12, 12, 0, 4, 4, 3); tree(w, 17, 9, 0, 4, 2.5, 'lo', 3, 'ly'); tree(w, 1, 27, 0, 5, 2.8, 'ly', 5)
    for x, y in ((-15, 4), (-4, 3)): box(w, x, y, 0, x, y, 1, 'dbrick'); w[(x, y, 2)] = 'lamp'
    grow(w, .3, ['tuft', 'tuft', 'flo']); mesh('w', w, m)
    for x, y in ((9, 7.5), (19, 14)): lantern(m, x, y, 0, 1.8)
    far_isles(m, ((-40, 60, 6, 9, 21), (44, 64, 10, 9, 22), (10, 90, 18, 9, 25))); ridge(m, 240, 10, -7, 41, 7)
    clouds(m, [(-10, 5, -6, 6), (8, 8, -7, 7), (-28, 16, -4, 6), (30, 18, -4, 6), (-20, 34, 9, 4), (22, 32, 11, 4)], 3, 3)
    sunblock((40, 200, 10), 20, power=5); world_sky(SKY2, 1.9); light('SUN', (0, 0, 0), 'ffb166', 8, look=(-.8, -.35, -.45), angle=.04)
    light('POINT', (-8.5, 5.4, 13.5), 'ff9a40', 2400, 1.2); light('AREA', (-6, -14, 14), 'ffdcb4', 1800, 9, (0, 8, 3)); light('AREA', (18, -10, 12), '93a8ff', 1500, 10, (6, 10, 2))
    camera((0, -21, 9.5), (1, 8, 7.2), 26); go('#ffb066', sun=(.66, .40), start=34, density=170., horizon=.42)

def moj_serwer():
    """a cave with racks of humming machines and a window to the dusk"""
    m = mats(lamp=2.0, win=2.2); w = {}; hall(w, 15, -10, 12, 12, (0, 6.6, 4.4), 'deep', 'dbrick')
    for x in range(-15, 16):
        for y in range(-10, 13): w[(x, y, -1)] = 'iron' if (x+y) % 7 == 0 else 'dbrick'
    q = random.Random(4)
    for s in (-1, 1):
        for k in range(3):
            y = -4+k*5; x0 = s*10+(1 if s > 0 else 0)
            for x in range(x0-2, x0+2):
                for z in range(0, 8):
                    for d in range(2): w[(x, y+d, z)] = 'coal'
                    w[(x, y, z)] = 'anvil'
            box(w, x0-2, y, 8, x0+1, y+3, 8, 'gold')
            for z in range(0, 8):
                for d in range(4):
                    f = x0+1 if s < 0 else x0-2; edge = d in (0, 3) or z in (0, 7); w[(f, y+d, z)] = 'iron' if edge else q.choice(['coal']*7+['anvil']*3+['win', 'ice', 'purple', 'win', 'lava'])
                    for x in range(x0-2, x0+2): w.setdefault((x, y+d, z), 'coal')
    for y in range(-8, 9): w[(-6, y, -1)] = 'win' if y % 2 else 'dbrick'; w[(6, y, -1)] = 'win' if y % 2 else 'dbrick'
    podium(w, 0, 3, 2.4, 2); box(w, -1, 3, 2, 1, 4, 3, 'anvil'); w[(0, 3, 4)] = 'lava'; w[(-1, 3, 4)] = 'gold'; w[(1, 3, 4)] = 'gold'
    mesh('room', w, m)
    for x, y in ((-5, -3), (4.4, -3)): lantern(m, x, y, 0, 2)
    light('AREA', (0, -8, 9), 'ffe0b8', 700, 5, (0, 3, 2)); light('POINT', (0, 2, 5.6), 'ff9a40', 800, .6); light('AREA', (-4, 1, 7), '7fd0ff', 900, 5, (-12, 2, 3)); light('AREA', (4, 1, 7), 'b08cff', 900, 5, (12, 2, 3)); light('AREA', (0, -10, 11), '8fc2ff', 900, 8, (0, 6, 2))
    room_end((0, -14, 4.9), (0, 3, 3.6), 26, {}, m=m)

def znajomi():
    """a camp fire on a hill at night fall – places for the figures of friends round it"""
    m = mats(lamp=2.2, win=1.5); w = {}; island(w, 0, 5, 18, 'grass', 10, 101, glow='lava', sx=1.3)
    for a in range(12):
        x, y = round(3.1*math.cos(a*math.pi/6)), round(3+2.6*math.sin(a*math.pi/6)); w[(x, y, 0)] = 'cobble'
    for x in range(-2, 3):
        for y in range(1, 6): w.pop((x, y, 0), None); w[(x, y, -1)] = 'path'
    w[(0, 3, 0)] = 'log'; w[(1, 3, 0)] = 'log'; w[(0, 4, 0)] = 'log'; w[(-1, 3, 0)] = 'coal'
    for x, y in ((-7, 1), (-7, 2), (-7, 3), (7, 1), (7, 2), (7, 3)): w[(x, y, 0)] = 'log'
    for s, c in ((-1, 'red'), (1, 'blue')):
        cx = s*11
        for i in range(4):
            for y in range(6, 11): w[(cx-3+i, y, i)] = c; w[(cx+3-i, y, i)] = c
            if i < 3:
                for x in range(cx-2+i, cx+3-i): w[(x, 10, i)] = 'white'
    tree(w, -15, 12, 0, 7, 4, 'lo', 2, 'ly'); tree(w, 16, 14, 0, 7, 3.9, 'lo', 5, 'ly'); tree(w, -4, 17, 0, 6, 3.4, 'ly', 7, 'lo'); tree(w, 5, 19, 0, 7, 3.6, 'lo', 9)
    grow(w, .24, ['tuft', 'tuft', 'tuft', 'flo']); mesh('w', w, m)
    fl = {}
    q = random.Random(2)
    for i in range(260):
        z = q.random()**1.5*19; r = (1-z/20)*6.4; fl[(int(q.uniform(-r, r)), int(q.uniform(-r, r)), int(z))] = q.choice([(255, 190, 70), (255, 140, 40), (255, 226, 130), (255, 96, 24)])
    colored('fire', fl, .15, (.5, 3.5, .8), (0, 0, 0), 0, .5, 2.6)
    for x, y in ((-8.6, -3), (8.2, -3.2), (-3, 11), (4, 12)): lantern(m, x, y, 0, 1.9)
    far_isles(m, ((-40, 52, 8, 8, 21), (42, 60, 12, 9, 22), (6, 84, 16, 9, 25))); ridge(m, 170, 7, -5, 31, 5)
    clouds(m, [(-24, 32, 12, 4), (18, 30, 13, 4), (0, 46, 15, 6)], 3, 4); world_sky(NIGHT, 2.4)
    light('SUN', (0, 0, 0), '9db0ff', 1.6, look=(.5, .6, -.7), angle=.05); light('POINT', (.5, 3.3, 2.2), 'ff8f35', 1900, .7); light('AREA', (0, -13, 8), 'ffc890', 420, 8, (0, 3, 1)); light('AREA', (-14, -8, 12), '8fa6ff', 900, 9, (0, 5, 1))
    camera((0, -14.6, 5.2), (0, 3, 2.6), 26, dof=17, fstop=4)
    go('#ff9f50', {'a': anchor((-5.0, 1.6, 0), 1.15, R_(38)), 'b': anchor((-2.6, 6.0, 0), 1.15, R_(16)), 'c': anchor((3.4, 6.0, 0), 1.15, R_(-16)), 'd': anchor((5.6, 1.6, 0), 1.15, R_(-38))}, exposure=.3, start=26, density=190., haze=[[.62, .36, .42], [.12, .11, .26]], horizon=.38, embers=120, bloom=.5)

def mody():
    """a workshop: shelves, chests, a bench, glowing books"""
    m = mats(lamp=1.9, win=1.4); w = {}; hall(w, 15, -10, 9, 13, (6, 7.2, 3.6), 'spruce', 'dark')
    for x in range(-14, 1):
        for z in range(0, 10): w[(x, 8, z)] = 'dark' if z % 3 == 0 or x % 5 == 0 else 'book'
        if x % 5 not in (0,) and x % 4 == 1: w[(x, 7, 4)] = 'purple' if x % 8 == 1 else 'win'
    q = random.Random(6)
    for x, y, h in ((-12, 2, 2), (-10, 3, 1), (-12, -2, 1), (11, 4, 2), (12, 1, 1), (9, 6, 1), (12, 5, 3), (-6, 5, 1), (-5, 5, 2)):
        for i in range(h): box(w, x, y, i, x+1, y+1, i, q.choice(['oak', 'oak', 'gold', 'iron', 'red', 'blue']))
    box(w, -2, 3, 0, 2, 4, 0, 'dark'); box(w, -3, 3, 1, 3, 4, 1, 'oak'); w[(-3, 3, 2)] = 'anvil'; w[(2, 4, 2)] = 'gold'; w[(0, 4, 2)] = 'purple'; w[(1, 3, 2)] = 'iron'
    for x in range(-4, 5):
        for y in range(-7, 1): w[(x, y, -1)] = 'red' if abs(x) < 4 and -7 < y < 0 else 'gold'
    mesh('room', w, m)
    for x, y in ((-8, -1), (6.4, -1.4)): lantern(m, x, y, 0, 2)
    for i, (n, x, z) in enumerate((('pickaxe_hammer', -3.4, 6.6), ('axe_emerald', 0, 7.2), ('sword_ice', 3.0, 6.8))): extrude(A+f'itemskins/{n}.png', .14, (x, 5.4, z), (0, R_(-20+i*20), R_(8)), 0, .4, .3, .2)
    light('AREA', (0, -8, 9), 'ffdcae', 900, 4, (0, 4, 2)); light('POINT', (-6, 5, 5), 'ffa550', 420, .6); light('POINT', (0, 3, 3.4), 'b07bff', 260, .4); light('AREA', (-10, -8, 8), '9db4ff', 420, 5, (-4, 4, 2))
    room_end((0, -13.6, 4.7), (0, 3, 3.7), 26, {}, m=m, sun=(.68, .3), far=((16, 62, 8, 8, 22),), sunlook=(-.25, -1, -.5))

def swiaty():
    """three portals: the world, the Nether, the End"""
    m = mats(lamp=1.8, win=1.7); w = {}; hall(w, 17, -10, 11, 14, (0, 40, 1), 'dbrick', 'sbrick')
    for cx, fr, sh in ((-9, 'sbrick', 'gr'), (0, 'obs', 'lava'), (9, 'white', 'purple')):
        for x in range(cx-3, cx+4):
            for z in range(0, 9):
                e = x in (cx-3, cx+3) or z in (0, 8)
                if e: w[(x, 8, z)] = 'gold' if (x in (cx-3, cx+3) and z in (0, 8)) else fr; w[(x, 9, z)] = fr
        picture(world_picture({'gr': 'survival', 'lava': 'nether', 'purple': 'end'}[sh], {'gr': ('5a8fd0', 'ffd9a0'), 'lava': ('5a1420', 'ff8a3a'), 'purple': ('1c1238', 'a878e8')}[sh], 5/7), (cx+.5, 8.6, 4.5), 5.05, 0, .32)
        for x in range(cx-2, cx+3):
            for y in range(3, 8): w[(x, y, -1)] = {'gr': 'gr_top', 'lava': 'red', 'purple': 'obs'}[sh]
        podium(w, cx, 4, 1.6, 1)
    tree(w, -14, 5, 0, 4, 2.4, 'lg', 3); w[(-6, 6, 0)] = 'flr'; w[(-12, 6, 0)] = 'flw'
    for x in (13, 14, 15): 
        for h in range(x-11): w[(x, 7, h)] = 'obs'
    mesh('room', w, m)
    for x in (-5.0, 4.6): lantern(m, x, 1, 0, 2.2)
    for x, c in ((-9, 'a8ffb0'), (0, 'ff7a30'), (9, 'b07bff')): light('AREA', (x, 7.4, 4.5), c, 900, 4, (x, -4, 1.5)); light('POINT', (x, 5, 4), c, 420, .8)
    light('AREA', (0, -9, 11), 'ffd9ac', 1100, 8, (0, 5, 3)); light('AREA', (-14, -9, 9), '9db4ff', 500, 7, (-2, 5, 2))
    room_end((0, -14.4, 4.8), (0, 4, 4.0), 25, {}, m=m, sun=None, far=())

def galeria():
    """a gallery: big frames with little worlds, light from above"""
    m = mats(lamp=1.9, win=1.4); w = {}; hall(w, 16, -10, 9, 12, (0, 40, 1), 'dark', 'gold')
    for x in range(-16, 17):
        for y in range(-10, 10): w[(x, y, -1)] = 'dbrick' if (x//2+y//2) % 2 else 'sbrick'
    for x in range(-2, 3):
        for y in range(-10, 7): w[(x, y, -1)] = 'red' if abs(x) < 2 else 'gold'
    pic = ((-11, 4, 5, ('winter', '4a78b8', 'e8c8e8')), (-3.5, 8, 6, ('hammer', '5a3a78', 'ffa860')), (5, 5, 5, ('magic', '2a1a58', 'e88ac8')), (11, 4, 5, ('ocean', '2a88b8', 'ffd8a0')))
    q = random.Random(3)
    for cx, wd, ht, c in pic:
        x0 = int(cx-wd/2)
        for x in range(x0-1, x0+wd+1):
            for z in range(2, 4+ht):
                e = x in (x0-1, x0+wd) or z in (2, 3+ht)
                if e: w[(x, 7, z)] = 'gold'
        picture(world_picture(c[0], (c[1], c[2]), wd/ht), (x0+wd/2, 7.7, 3+ht/2), wd+.05, 0, .12)
    for x in (-13, -6, 1, 8, 13): podium(w, x, 3, .7, 1); w[(x, 3, 1)] = 'gold'
    mesh('room', w, m)
    for i, (n, x) in enumerate((('sword_fire', -13), ('shield_hammer', -6), ('bow_neon', 1), ('trident_ice', 8), ('axe_cosmic', 13))):
        if os.path.exists(A+f'itemskins/{n}.png'): extrude(A+f'itemskins/{n}.png', .1, (x+.5, 3.4, 3.1), (0, R_(-30), R_(20)), 0, .5, .3, .15)
    for cx, wd, ht, c in pic: light('AREA', (cx, 3.5, 10.5), 'ffe2b8', 520, 1.6, (cx, 8, 5))
    light('AREA', (0, -9, 9), 'ffcf9a', 900, 7, (0, 5, 3)); light('AREA', (12, -9, 8), '93a8ff', 500, 6, (2, 5, 2)); light('POINT', (0, 2, 3), 'ffa050', 260, .8)
    room_end((0, -14, 4.6), (0, 4, 4.2), 25, {}, m=m, sun=None, far=())

def fps():
    """a rocket on its pad above the clouds, engines lit"""
    m = mats(lava=1.3, lamp=2.4, win=1.7); w = {}; island(w, 0, 8, 13, 'dbrick', 12, 111, ('dbrick', 'deep', 'deep'), glow='lava', sx=1.35); podium(w, 6, 9, 4.6, 2)
    r = {}
    for z in range(0, 17):
        R0 = 2.4 if z < 11 else 2.4-(z-10)*.42
        for x in range(-3, 4):
            for y in range(-3, 4):
                d = math.hypot(x, y)
                if d <= R0: r[(x, y, z)] = 'white' if z not in (3, 10) else 'red'
                if z >= 14 and d <= R0: r[(x, y, z)] = 'red'
    for a, b in ((-3, 0), (3, 0), (0, -3), (0, 3)):
        for i in range(4):
            for z in range(-1, 4-i): r[(a+(1 if a > 0 else -1 if a < 0 else 0)*i, b+(1 if b > 0 else -1 if b < 0 else 0)*i, z)] = 'red' if i < 3 else 'gold'
    r[(0, -2, 8)] = 'ice'; r[(0, -2, 7)] = 'ice'
    mesh('rocket', r, m, .82, (6.5, 9.5, 5.2)); q = random.Random(5); fl = {}
    for i in range(420):
        z = q.random(); R1 = 2+z*9; a = q.random()*6.28; d = R1*q.random()**.6; fl[(int(d*math.cos(a)), int(d*math.sin(a)), -int(z*22))] = q.choice([(255, 210, 90), (255, 150, 40), (255, 240, 180), (255, 96, 20), (120, 200, 255)] if z < .5 else [(255, 120, 30), (190, 90, 60), (120, 80, 90), (90, 70, 90)])
    colored('flame', fl, .2, (6.9, 9.9, 4.6), (0, 0, 0), 0, .5, 2.2)
    for i, (x, y) in enumerate(((-9, 4), (-6, 4), (-3, 4))): box(w, x, y, 0, x, y, 2+i*2, 'win'); w[(x, y, 3+i*2)] = 'gold'
    for z in range(0, 17):
        for x in (12, 14): w[(x, 12, z)] = 'red' if z % 2 else 'white'
        if z % 3 == 0: w[(13, 12, z)] = 'iron'
    for x in range(9, 13): w[(x, 12, 14)] = 'iron'
    mesh('pad', w, m)
    for x, y in ((-10, -1), (0, 0)): lantern(m, x, y, 0, 2)
    far_isles(m, ((-42, 56, 5, 9, 21), (46, 70, 12, 9, 22), (-10, 92, 20, 9, 25))); clouds(m, [(-14, 6, -5, 6), (4, 4, -6, 7), (20, 10, -5, 6), (-26, 30, 9, 5), (8, 40, 13, 5)], 3, 3)
    sunblock((-46, 200, 14), 20, power=5); world_sky(SKY2, 1.9); light('SUN', (0, 0, 0), 'ffb166', 8, look=(.8, -.35, -.45), angle=.04)
    light('POINT', (6.9, 9.6, 3.2), 'ff8a30', 3200, 1.4); light('AREA', (-4, -12, 12), 'ffdcb4', 1700, 8, (4, 9, 6)); light('AREA', (18, -8, 12), '93a8ff', 1500, 9, (6, 9, 6))
    camera((-1, -17.5, 7.2), (2.2, 8, 7.0), 26); go('#ffb066', sun=(.22, .40), start=34, density=170., horizon=.42, bloom=.5, embers=130)

def ustawienia():
    """a clockwork: great golden wheels on the wall"""
    m = mats(lamp=1.9, win=1.4); w = {}; hall(w, 15, -10, 9, 13, (0, 40, 1), 'dbrick', 'iron'); mesh('room', w, m)
    def gear(R0, teeth, c, at, turn, sc=.2):
        g = {}; q = random.Random(R0)
        for x in range(-R0-4, R0+5):
            for z in range(-R0-4, R0+5):
                d = math.hypot(x, z); t = math.atan2(z, x)+turn; spoke = abs(math.sin(t*2.5)) < 2.2/max(d, 1)
                if d <= R0*.22 or R0*.70 < d <= R0 or (d <= R0 and spoke) or (R0 < d <= R0+3 and math.sin(t*teeth) > .1):
                    f = q.uniform(.9, 1.08)*(1.12 if R0*.93 < d <= R0 or d <= R0*.22 else 1)
                    for y in range(3 if d > R0*.22 else 5): g[(x, -y, z)] = tuple(min(255, int(v*f)) for v in c)
        colored('gear', g, sc, at, (0, 0, 0), .75, .34)
    G1, G2, ST = (240, 160, 42), (190, 104, 34), (120, 118, 134)
    gear(24, 20, G1, (-6.4, 8.4, 7.2), .1); gear(14, 12, ST, (1.5, 8.2, 9.8), .35); gear(18, 15, G2, (8.4, 8.4, 5.6), .2); gear(9, 8, G1, (2.6, 8.0, 3.3), .1); gear(10, 9, G2, (-13.2, 8.2, 2.9), .3); gear(8, 8, ST, (13.0, 8.0, 11.0), .2)
    w = {}
    for x in range(-3, 4): w[(x, 2, 0)] = 'dark'; w[(x, 3, 0)] = 'dark'; w[(x, 3, 1)] = 'anvil'; w[(x, 2, 1)] = 'win' if x % 2 else 'iron'
    for x in (-9, 9): podium(w, x, 1, 1.4, 1); w[(x, 1, 1)] = 'iron'; w[(x, 1, 2)] = 'lava'
    mesh('desk', w, m)
    for x, y in ((-6, -2), (5.4, -2)): lantern(m, x, y, 0, 2)
    light('AREA', (-3, -7, 12), 'ffdcae', 1500, 5, (0, 8, 6)); light('AREA', (-13, -8, 6), '93a8ff', 900, 7, (0, 8, 6)); light('AREA', (12, -6, 5), 'ff9a50', 700, 5, (4, 8, 6)); light('POINT', (-9, 0, 3.6), 'ff8a30', 160, .5); light('POINT', (9.5, 0, 3.6), 'ff8a30', 160, .5)
    room_end((0, -13.6, 4.9), (0, 4, 4.5), 25, {}, m=m, sun=None, far=())

def konsola():
    """deep down: a dark hall with teal lights and screens of green"""
    m = mats(lamp=1.2, win=1.6); w = {}; hall(w, 15, -10, 11, 12, (0, 40, 1), 'deep', 'obs'); q = random.Random(9)
    for x in range(-15, 16):
        for y in range(-10, 12): w[(x, y, -1)] = 'deep' if q.random() < .8 else 'dbrick'
    for cx in (-9, 0, 9):
        for x in range(cx-3, cx+4):
            for z in range(2, 8): e = x in (cx-3, cx+3) or z in (2, 7); w[(x, 9, z)] = 'anvil' if e else 'coal'
    mesh('room', w, m)
    g = {}
    for cx in (-9, 0, 9):
        for row in range(9):
            n = q.randint(5, 17)
            for i in range(n):
                if q.random() < .82: g[(cx*4-9+i, 0, 30-row*2)] = q.choice([(90, 255, 170), (70, 220, 200), (160, 255, 210)])
    colored('text', g, .25, (.6, 8.9, .4), (0, 0, 0), 0, .5, 3)
    for x, y in ((-6, 1), (5.4, 1)): lantern(m, x, y, 0, 1.8)
    for x in (-9, 0, 9): light('AREA', (x+.5, 7.6, 5), '4fe0c0', 420, 3.4, (x, -4, 0)); light('AREA', (x*.9, 1, 9), 'ffb878', 160, 2, (x, 9, 5))
    light('AREA', (0, -9, 9), '8fb4ff', 420, 7, (0, 5, 3)); light('AREA', (10, -8, 8), 'ffb878', 260, 5, (3, 5, 2))
    room_end((0, -14, 4.8), (0, 4, 4.1), 25, {}, m=m, sun=None, far=(), light_='#7fe8d0', haze=[[.18, .42, .42], [.05, .08, .14]])

def _sezon(theme):
    fire = theme == 1; ice = theme == 2
    A1, A2, trim, glow, sky = (('dbrick', 'sbrick', 'gold', 'lava', DUSK) if fire else ('deep', 'dbrick', 'ice', 'ice', [(0, '101c3c'), (.24, '28508a'), (.29, '6ac8d8'), (.33, '58e0b8'), (.40, '3a70b8'), (.5, 'a060c8'), (.64, '2c2a70'), (1, '0c1034')]) if ice else ('deep', 'dbrick', 'white', 'purple', [(0, '04202c'), (.24, '0a4a5c'), (.30, '2a9aa0'), (.38, '1a7090'), (.55, '0c3a60'), (1, '04142c')]))
    m = mats(lava=.95, lamp=2.0, win=1.6); w = {}; hall(w, 16, -11, 16, 17, (0, 9.2, 5.8), A1, A2)
    for x in range(-16, 17):
        for y in range(-11, 17): w[(x, y, -1)] = A1 if (x//2+y//2) % 2 else A2
        for z in range(26):
            if w.get((x, 16, z)) == 'gold': w[(x, 16, z)] = trim
    rug = 'red' if fire else 'lp' if ice else 'blue'
    for i in range(4):                          # four broad steps up to the winner's place
        for x in range(-4-(3-i), 5+(3-i)):
            for y in range(1+i, 12): w[(x, y, i)] = rug if abs(x) < 2 else trim if abs(x) == 2 or abs(x) == 4+(3-i) or (i == 3 and y == 4) else 'snow' if ice else A2
    for y in range(-11, 1):
        for x in range(-1, 2): w[(x, y, -1)] = rug
        for x in (-2, 2): w[(x, y, -1)] = trim
    for s in (-1, 1):                           # two more prizes to its sides
        for x in range(-2, 3):
            for y in range(-2, 3):
                r = abs(x)+abs(y)
                if r < 4: w[(s*10+x, 5+y, 0)] = trim if r == 3 else A2
                if r < 3:
                    for z in (1, 2): w[(s*10+x, 5+y, z)] = A1 if z < 2 else trim
        for y, h in ((11, 8), (14, 10)):
            for z in range(h): box(w, s*7-(1 if s < 0 else 0), y, z, s*7+(1 if s > 0 else 0), y+1, z, A1 if z % 4 else trim)
            w[(s*7, y, h)] = glow; w[(s*7+s, y, h)] = glow; w[(s*7, y+1, h)] = glow; w[(s*7+s, y+1, h)] = glow
        for z in range(3, 14):
            for y in (3, 4, 5): w[(s*15, y, z)] = rug
    mesh('hall', w, m)
    if not fire:
        q = random.Random(theme); c = {}
        for i in range(22 if ice else 28):
            bx, by = q.choice((-1, 1))*q.randint(12, 15), q.randint(-4, 14); h = q.randint(2, 8)
            for z in range(h): c[(bx, by, z)] = ('ice' if ice else q.choice(['purple', 'red', 'lp']))
        mesh('deco', c, m, 1, (0, 0, 0))
    for x in (-5.6, 5.0): lantern(m, x, -2.5, 0, 2.2)
    if fire: far_isles(m, ((5, 66, 9, 9, 22), (-13, 84, 14, 9, 25)))
    world_sky(sky, 2.4 if fire else 1.5); col = 'ffb166' if fire else 'cfe8ff' if ice else '7fe0e0'
    light('SUN', (0, 0, 0), col, 10 if not ice else 4, look=(.04, -1, -.52), angle=.03); light('AREA', (0, -7, 11), 'ffe2bd' if fire else 'cfe4ff', 1200 if not ice else 520, 4, (0, 6, 5)); light('POINT', (0, 12, 7), 'ff9a40' if fire else 'a8d8ff' if ice else '50e0d0', 1200 if fire else 600, 1)
    for s in (-1, 1): light('AREA', (s*9, -5, 9), 'ffe2bd' if fire else 'cfe4ff', 420, 2, (s*10, 5, 4))
    light('AREA', (-13, -9, 10), '8fa6ff' if fire else 'ff9fd8' if ice else '6a7bff', 700, 7, (0, 5, 4)); light('AREA', (13, -9, 10), 'ffb36b' if fire else '9fe0ff' if ice else '50d8c8', 700, 7, (0, 5, 4))
    camera((0, -15.5, 6.2), (0, 5.5, 5.75), 27, dof=21, fstop=4)
    go({1: '#ffb878', 2: '#cfe8ff', 3: '#8fe8e0'}[theme], {'main': anchor((.5, 6, 4), 1.9), 'left': anchor((-9.5, 5.5, 3), 1.25, R_(18)), 'right': anchor((10.5, 5.5, 3), 1.25, R_(-18))}, exposure=.2, sun=(.5, .34) if fire else None, start=34, density=150., rays=.36, bloom=.42 if fire else .30, haze=None if fire else [[.26, .44, .66], [.10, .12, .30]] if ice else [[.10, .42, .48], [.02, .10, .22]], horizon=.36)
def sezon_1(): _sezon(1)
def sezon_2(): _sezon(2)
def sezon_3(): _sezon(3)

SCENES = {n: f for n, f in list(globals().items()) if n in ('graj', 'instancje', 'sklep', 'szafa', 'przekuwanie', 'serwery', 'moj_serwer', 'znajomi', 'mody', 'swiaty', 'galeria', 'fps', 'ustawienia', 'konsola', 'sezon_1', 'sezon_2', 'sezon_3')}
if __name__ == '__main__':
    size = float(sys.argv[2]) if len(sys.argv) > 2 else 1; os.makedirs(OUT, exist_ok=True)
    for name in sys.argv[1].split(','):
        INFO.clear(); SCENES[name](); n = os.path.join(OUT, name.replace('_', '-'))
        render(n, int(1600*size), int(900*size), 96 if size >= .9 else 20, INFO.pop('exposure'), 300); json.dump(INFO, open(n+'.json', 'w'))
