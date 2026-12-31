"""The app's icon: a forged gold hammer on a plate of black steel, hot metal glowing behind it.   python appicon.py → out/app.png (512)"""
from kit import *
from core import hammer


def squircle(r, n=160, p=4.6):
    return [(r * abs(math.cos(a)) ** (2 / p) * (1 if math.cos(a) >= 0 else -1), r * abs(math.sin(a)) ** (2 / p) * (1 if math.sin(a) >= 0 else -1)) for a in (2 * math.pi * k / n for k in range(n))]


reset(220, True)
rim = outline([squircle(2.0), squircle(1.83)], .5, titan(), 'rim', .05, 5); rim.location = (0, .1, 0)
plate = outline([squircle(1.86)], .2, black(), 'plate', .02, 3); plate.location = (0, .34, 0)
ring = outline([[(1.6 * math.cos(2 * math.pi * k / 120), 1.6 * math.sin(2 * math.pi * k / 120)) for k in range(120)], [(1.47 * math.cos(2 * math.pi * k / 120), 1.47 * math.sin(2 * math.pi * k / 120)) for k in range(120)]], .06, hot(4.2, 'ring', (1, .22, .02)), 'ring', .01, 2); ring.location = (0, .2, 0)
metal = mat('gold2', (1.0, .46, .10), 1, .24, rough_var=.05, scale=20); dark = mat('dark2', (.16, .15, .15), 1, .3, rough_var=.06)
g = group(hammer(metal, dark, metal, 1.42), 'mark'); g.location = (-.17, -.36, -.17); g.rotation_euler = (0, math.radians(42), math.radians(-10))
area((-3, -6, 6), (0, 0, 0), 4, 520, (1, .96, .92)); area((-6, -2, 0), (0, 0, 0), 1, 240, (.62, .78, 1), 5); area((6, -1.5, -1), (0, 0, 0), 1.2, 420, (1, .5, .2), 5)
area((1.5, -9, 1), (0, 0, 0), 4, 260, (1, .9, .75)); area((-5, -7, -1), (0, 0, 0), 3, 160, (1, .85, .65)); point((0, -.1, 0), 40, (1, .35, .08), .5)
camera((0, -14, 0), (0, 0, 0), 122)
render('app', 512, 512)
