"""
The floating islands an instance can have (Instancje) – transparent pictures. python isles.py <id> [size] → out/isles/<id>.png
"""
from scenes import *
def base(m): pass
def shot(m, w, name, size, look=(0, 0, .6), at=(-13, -25, 13), lens=40, energy=9, tone='ffb166', fill='93a8ff', sky=DUSK):
    mesh('isle', w, m); world_sky(sky, 1.7)
    light('SUN', (0, 0, 0), tone, energy, look=(.82, .42, -.62), angle=.05); light('AREA', (-10, -16, 15), 'ffe0ba', 1500, 8, (0, 0, 3)); light('AREA', (16, -12, 6), fill, 1300, 9, (0, 0, 1))
    camera(at, look, lens); s = int(1000*size); render(os.path.join(OUT, 'isles', name), s, s, 72 if size >= .9 else 24, .16, 300, alpha=True)

def hammer(m, w):
    island(w, 0, 0, 9, 'grass', 9, 4, glow='lava')
    for x in range(-3, 4):
        for y in range(-3, 4):
            if abs(x)+abs(y) < 6: w[(x, y, 0)] = 'dbrick' if abs(x)+abs(y) < 5 else 'gold'
    box(w, -1, 0, 1, 1, 0, 1, 'anvil'); box(w, -2, 0, 2, 2, 0, 2, 'anvil'); colored('h', hammer_vox(), .3, (.5, .5, 7.2), (R_(6), R_(24), R_(-12)), .35, .3)
    for i in range(6): w[(6, -4+i, -1)] = 'lava'; w[(7, -4+i, -1)] = 'lava'
    tree(w, -6, 4, 0, 4, 2.5, 'lo', 2, 'ly'); lantern(m, -5, -4, 0, 1.8); lantern(m, 4, 5, 0, 1.8); grow(w, .22, ['tuft', 'tuft', 'flo'])
def survival(m, w):
    island(w, 0, 0, 9.5, 'grass', 10, 11, glow=None); small_house(w, -2, 0, 0, 5, 5, 3); tree(w, -6, -2, 0, 5, 3, 'lg', 3, 'lg'); tree(w, 5, 6, 0, 4, 2.4, 'lg', 4)
    for x in range(4, 8):
        for y in range(-4, 0): w[(x, y, -1)] = 'dirt'; w[(x, y, 0)] = 'wheat' if 'wheat' in CROSS else 'tuft'
    for x in range(-1, 2):
        for y in range(-7, 0): w[(x, y, -1)] = 'path'
    w[(4, 2, 0)] = 'hay'; w[(4, 3, 0)] = 'hay'; w[(4, 2, 1)] = 'hay'; lantern(m, -2, -3, 0, 1.6); grow(w, .3, ['tuft', 'tuft', 'flr', 'flw'])
def pvp(m, w):
    island(w, 0, 0, 9.5, 'sbrick', 9, 13, ('sbrick', 'dbrick', 'deep'), glow='lava')
    for x in range(-10, 11):
        for y in range(-10, 11):
            r = math.hypot(x, y)
            if r < 6.4: w[(x, y, -1)] = 'red' if (x+y) % 2 else 'dbrick'
            if 6.4 <= r < 7.6 and y > -3: w[(x, y, 0)] = 'dbrick'; w[(x, y, 1)] = 'sbrick' if (x+y) % 2 else 'dbrick'
    for x, y in ((-7, 0), (7, 0), (-5, 5), (5, 5), (0, 7)):
        for i in range(6): w[(x, y, i)] = 'dbrick'
        w[(x, y, 6)] = 'lava'; w[(x, y, 7)] = 'gold'
    for n, x, r in (('sword_fire', -.9, 45), ('sword_ice', .9, -45)): extrude(A+f'itemskins/{n}.png', .42, (x, 0, 4.6), (0, R_(r+45 if r > 0 else r-45+90), 0), 0, .5, .25, .25)
def creative(m, w):
    island(w, 0, 0, 9.5, 'grass', 9, 15); q = random.Random(4); C = ['red', 'gold', 'ly', 'green', 'ice', 'blue', 'purple', 'lp']
    C = [c for c in C if c in NAMES or c in FACE]
    for i, c in enumerate(C):
        a = i/len(C)*6.283; x, y = round(6*math.cos(a)), round(6*math.sin(a)); h = 2+(i*3) % 5
        for z in range(h): box(w, x, y, z, x+1, y+1, z, c)
    for i in range(7):
        for x in range(-3+i//2, 4-i//2):
            for y in range(-3+i//2, 4-i//2): w[(x, y, i)] = C[(i+x+y) % len(C)]
    w[(0, 0, 7)] = 'gold'; w[(0, 0, 8)] = 'lamp'; grow(w, .25, ['tuft', 'flr', 'flw', 'flo'])
def skyblock(m, w):
    island(w, -2, 0, 5.4, 'grass', 6, 17); tree(w, -3, 1, 0, 5, 3, 'lg', 3); island(w, 8, 3, 2.6, 'sand', 4, 18, ('sand', 'sand', 'stone')); island(w, 6, -6, 2.2, 'sbrick', 4, 19, ('sbrick', 'dbrick', 'deep'))
    for i in range(5): w[(3+i, 1+i//3, -1)] = 'oak'
    w[(1, -2, 0)] = 'oak'; w[(1, -1, 0)] = 'gold'; w[(6, -6, 0)] = 'lava'; w[(8, 3, 0)] = 'lg'; w[(8, 3, 1)] = 'lg'; w[(8, 3, 2)] = 'lg'; lantern(m, 0, -3, 0, 1.5); grow(w, .3, ['tuft', 'flr'])
def tech(m, w):
    island(w, 0, 0, 9.5, 'iron', 9, 21, ('iron', 'anvil', 'deep'), glow='win')
    for x, y, h in ((-4, 2, 7), (3, 3, 9), (5, -3, 4)):
        for z in range(h):
            for a in range(3):
                for b in range(3): w[(x+a, y+b, z)] = 'win' if (z % 3 == 1 and (a == 1 or b == 1)) else 'anvil' if z % 3 else 'iron'
        box(w, x, y, h, x+2, y+2, h, 'gold')
    for i in range(8): w[(-3+i, -2, 0)] = 'gold' if i % 3 == 0 else 'iron'; w[(-3+i, -2, 1)] = 'win' if i % 2 else 'anvil'
    for y in range(-8, 9): w[(0, y, -1)] = 'win' if y % 2 else 'red'
    colored('r', ring_vox(8, (120, 220, 255)), .22, (4.5, 4.5, 11.5), (R_(18), 0, 0), 0, .4, 2.4)
def magic(m, w):
    island(w, 0, 0, 9.3, 'grass', 10, 23, glow='purple')
    for i in range(13): R1 = 2; box(w, -2, 1, i, 2, 5, i, 'purple' if i % 4 == 3 else 'dbrick', True)
    box(w, -3, 0, 13, 3, 6, 13, 'gold')
    for i in range(6): box(w, -3+i//2, 0+i//2, 14+i, 3-i//2, 6-i//2, 14+i, 'purple')
    for z in (4, 5, 9, 10): w[(0, 1, z)] = 'win'
    w[(0, 1, 0)] = 'dark'; w[(0, 1, 1)] = 'dark'
    for i, (x, y, z) in enumerate(((-6, -2, 5), (6, 0, 7), (5, -5, 3.4), (-6, 5, 9))): colored('g', {(a, b, c): ((190, 120, 255), (120, 220, 255), (255, 150, 230), (255, 214, 110))[i] for a in range(-3, 4) for b in range(-3, 4) for c in range(-4, 5) if abs(a)+abs(b)+abs(c)*.8 < 3.6}, .2, (x, y, z), (R_(12), R_(20*i), 0), .2, .2, 1.6)
    tree(w, -6, 2, 0, 4, 2.4, 'lp', 5); lantern(m, 3, -3, 0, 1.8); grow(w, .25, ['tuft', 'flw', 'flr'])
def nether(m, w):
    island(w, 0, 0, 9.5, 'red', 10, 25, ('red', 'dbrick', 'deep'), glow='lava')
    for x in range(-3, 4):
        for z in range(0, 9):
            e = x in (-3, 3) or z in (0, 8); w[(x, 2, z)] = 'obs' if e else 'purple'
            if e: w[(x, 3, z)] = 'obs'
    for (x, y, z), b in list(w.items()):
        if z == -1 and b == 'red' and (n2(x*.5, y*.5, 6) > .55 or RN.random() < .14): w[(x, y, z)] = 'dbrick' if RN.random() < .8 else 'coal'
    for z in range(4): w[(-4, -1, z)] = 'spruce'
    for a in range(-2, 3):
        for b in range(-2, 3):
            if abs(a)+abs(b) < 4: w[(-4+a, -1+b, 4)] = 'red'
            if abs(a)+abs(b) < 3: w[(-4+a, -1+b, 5)] = 'red' if (a+b) % 2 else 'lava'
    for i in range(9):
        for d in (0, 1): w[(5+d, -6+i, -1)] = 'lava'; w[(-7+d, 5-i, -1)] = 'lava'
    for x, y, h in ((-6, 5, 5), (6, 5, 7), (-5, -5, 3)):
        for z in range(h): w[(x, y, z)] = 'dbrick'; w[(x+1, y, z)] = 'dbrick' if z < h-2 else 'red'
        w[(x, y, h)] = 'lava'
def end(m, w):
    island(w, 0, 0, 9.5, 'sand', 9, 27, ('sand', 'sand', 'white'), glow='purple')
    for x, y, h in ((-6, 3, 9), (5, 5, 12), (6, -3, 7)):
        box(w, x, y, 0, x+1, y+1, h, 'obs'); w[(x, y, h+1)] = 'purple'; w[(x+1, y+1, h+1)] = 'purple'
    for x in range(-2, 3):
        for y in range(-2, 3): w[(x, y, 0)] = 'obs' if abs(x) == 2 or abs(y) == 2 else 'purple'
    colored('egg', {(a, b, c): (40, 20, 60) if (a+b+c) % 5 else (190, 90, 255) for a in range(-5, 6) for b in range(-5, 6) for c in range(-6, 8) if (a/4.6)**2+(b/4.6)**2+((c+1)/6.6)**2 < 1}, .28, (.5, .5, 3.6), (0, 0, 0), .2, .3, .7)
def winter(m, w):
    island(w, 0, 0, 9.5, 'snow', 9, 29, ('snow', 'ice', 'stone')); small_house(w, -1, 1, 0, 5, 5, 3, roof='snow'); 
    for x, y, h, r in ((-6, 0, 6, 3), (6, -3, 5, 2.4), (-4, 7, 5, 2.4)):
        for i in range(h+2):
            R1 = max(0, r*(1-(i-1)/(h+1))) if i > 1 else 0
            for a in range(-3, 4):
                for b in range(-3, 4):
                    if abs(a)+abs(b) <= R1+.3 and i > 1: w[(x+a, y+b, i)] = 'snow' if i % 2 else 'lg'
            w.setdefault((x, y, i), 'log')
    for x in range(1, 6):
        for y in range(-7, -3): w[(x, y, -1)] = 'ice'
    lantern(m, -2, -3, 0, 1.8)
def desert(m, w):
    island(w, 0, 0, 9.6, 'sand', 9, 31, ('sand', 'sand', 'stone'), glow='gold')
    for i in range(7): box(w, -6+i, -2+i, i, 6-i, 10-i, i, 'sand' if i % 3 else 'gold')
    box(w, -1, -2, 0, 1, -1, 2, 'dark'); w[(0, 4, 7)] = 'gold'; w[(0, 4, 8)] = 'lamp'
    for x, y in ((-7, -3), (7, -2)):
        for z in range(4): w[(x, y, z)] = 'lg'
        w[(x+1, y, 2)] = 'lg'; w[(x+1, y, 3)] = 'lg'
def ocean(m, w):
    island(w, 0, 0, 9.6, 'sand', 9, 33, ('sand', 'stone', 'deep'), glow='ice'); q = random.Random(8)
    for x in range(-10, 11):
        for y in range(-10, 11):
            if (x, y, -1) in w and math.hypot(x+3, y) > 4.6 and (x, y, -2) in w: w[(x, y, -1)] = 'water'
    for i in range(30):
        x, y = q.randint(-8, 8), q.randint(-8, 8)
        if w.get((x, y, -1)) == 'water': w[(x, y, -2)] = q.choice(['purple', 'red', 'lp', 'gold'])
    for i in range(6): w[(-3+(i*i)//14, 0, i)] = 'log'
    for a, b in ((0, 0), (1, 0), (2, 0), (3, -1), (-1, 0), (-2, 0), (-3, -1), (0, 1), (0, 2), (0, -1), (0, -2)): w[(-1+a, b, 6 if abs(a)+abs(b) < 3 else 5)] = 'lg'
    for x in range(3, 9): w[(x, 4, 0)] = 'oak'; w[(x, 5, 0)] = 'oak'
    for z in range(1, 6): w[(6, 4, z)] = 'log'
    for z in range(2, 6):
        for x in range(4, 9): w[(x, 4, z)] = 'white' if x != 6 else 'log'
ISLES = dict(hammer=hammer, survival=survival, pvp=pvp, creative=creative, skyblock=skyblock, tech=tech, magic=magic, nether=nether, end=end, winter=winter, desert=desert, ocean=ocean)
VIEW = dict(magic=dict(look=(0, 0, 5.2), lens=33, at=(-14, -28, 15)), hammer=dict(look=(0, 0, 1.2), lens=39), tech=dict(look=(0, 0, 2.4), lens=37), end=dict(look=(0, 0, 2.4), lens=36, tone='d8c0ff', fill='c08aff'), nether=dict(look=(0, 0, 1.2), tone='ff9a60', fill='ff7a5a'), winter=dict(tone='ffd9b8', fill='9fc8ff', energy=6), skyblock=dict(look=(1.5, 0, 1.6), lens=44), desert=dict(energy=7), pvp=dict(look=(0, 0, .8)))
if __name__ == '__main__':
    size = float(sys.argv[2]) if len(sys.argv) > 2 else 1; os.makedirs(os.path.join(OUT, 'isles'), exist_ok=True)
    for name in sys.argv[1].split(','):
        m = mats(lamp=2, win=1.5); w = {}; ISLES[name](m, w); shot(m, w, name, size, **VIEW.get(name, {}))
