"""A real switch: a slot milled into black steel, a knurled thumb of titanium, a strip of light that is seen when it is on.

    python switches.py            → out/switch-0 … switch-7 (off → on)
"""
from kit import *


def capsule(w, h, depth, m, at=0.0, bev=.02, name='caps'):
    r = h / 2; pts = []
    for k in range(33): a = -math.pi / 2 + math.pi * k / 32; pts.append((w / 2 - r + r * math.cos(a), r * math.sin(a)))
    for k in range(33): a = math.pi / 2 + math.pi * k / 32; pts.append((-w / 2 + r + r * math.cos(a), r * math.sin(a)))
    o = outline([pts], depth, m, name, bev, 5); o.location = (0, at, 0); return o


def ring(w, h, t, depth, m, at=0.0, bev=.02):
    def c(w, h):
        r = h / 2; p = []
        for k in range(33): a = -math.pi / 2 + math.pi * k / 32; p.append((w / 2 - r + r * math.cos(a), r * math.sin(a)))
        for k in range(33): a = math.pi / 2 + math.pi * k / 32; p.append((-w / 2 + r + r * math.cos(a), r * math.sin(a)))
        return p
    o = outline([c(w, h), c(w - 2 * t, h - 2 * t)], depth, m, 'ring', bev, 4); o.location = (0, at, 0); return o


N = 8
for f in range(N):
    t = f / (N - 1); e = t * t * (3 - 2 * t)
    reset(90, True)
    ring(3.9, 2.1, .16, .34, steel(), 0, .05)
    floor = mat('floor', (.015, .013, .013), .2, .35)
    capsule(3.66, 1.86, .06, floor, .2, .01)
    if e > .02: capsule(3.5, 1.7, .04, hot(1.15 * e, 'strip', (1, .2, .018)), .15, .01)
    x = -.88 + 1.76 * e
    parts = [cyl(.78, .5, (x, -.12, 0), mat('thumb', (.56, .54, .52), 1, .3, rough_var=.06, scale=60, aniso=.7), 'thumb', 'Y', 96, .09), cyl(.5, .06, (x, -.37, 0), titan(), 'dish', 'Y', 96, .03)]
    for k in range(3): parts.append(box((.05, .06, .42), (x + (k - 1) * .16, -.41, 0), titan(), 'rib', .02, 3))
    area((-2, -6, 6), (0, 0, 0), 4, 420, (1, .96, .92)); area((-6, -2, 0), (0, 0, 0), 1, 160, (.65, .78, 1), 4); area((6, -2, -1), (0, 0, 0), 1, 240, (1, .55, .25), 4)
    area((-1.2, -9, 4.5), (0, 0, 0), 4.5, 620, (1, .97, .93)); area((2.5, -9, -2), (0, 0, 0), 3, 160, (1, .8, .6))  # what the metal's face mirrors
    camera((0, -14, 1.6), (0, 0, 0), 116)
    render(f'switch-{f}', 176, 104)
