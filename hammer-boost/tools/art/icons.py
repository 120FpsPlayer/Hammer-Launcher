"""The app's icons as real objects: thick pieces of brushed titanium (at rest) or hot gold (chosen), standing a little turned in the studio's light.

    python icons.py [name,name]        → out/icon-<name>.png and out/icon-<name>-on.png
Outlines: Font Awesome Free (CC BY 4.0) – its shapes only; the metal, the light and the depth are ours.
"""
from kit import *
from svgelements import SVG, Path, Move, Close, Line

FA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'node_modules', '@fortawesome', 'fontawesome-free', 'svgs', 'solid')
ICONS = {
    'start': 'bolt', 'games': 'gamepad', 'tweaks': 'microchip', 'ping': 'satellite-dish', 'clean': 'broom', 'fps': 'gauge-high', 'history': 'clock-rotate-left', 'settings': 'gear',
    'monitor': 'desktop', 'mouse': 'computer-mouse', 'net': 'ethernet', 'wifi': 'wifi', 'ram': 'memory', 'gpu': 'fan', 'disk': 'hard-drive', 'battery': 'battery-quarter', 'shield': 'shield-halved', 'power': 'power-off', 'rocket': 'rocket', 'trash': 'trash-can', 'globe': 'earth-europe', 'warning': 'triangle-exclamation', 'check': 'check', 'home': 'house', 'route': 'route', 'server': 'server', 'myth': 'mask',
}


def loops(name):
    svg = SVG.parse(os.path.join(FA, name + '.svg')); box_ = svg.viewbox
    w, h = float(box_.width), float(box_.height); k = 2.0 / max(w, h); out = []
    for e in svg.elements():
        if not isinstance(e, Path): continue
        for sub in e.as_subpaths():
            pts = []
            for seg in Path(sub):
                if isinstance(seg, Move): continue
                n = 1 if isinstance(seg, (Line, Close)) else 14
                for i in range(1, n + 1):
                    p = seg.point(i / n)
                    q = ((float(p.x) - w / 2) * k, -(float(p.y) - h / 2) * k)
                    if not pts or math.dist(pts[-1], q) > 1e-3: pts.append(q)
            if len(pts) > 2:
                if math.dist(pts[0], pts[-1]) < 1e-3: pts.pop()
                out.append(pts)
    return out


def one(name, on):
    s = reset(110, True)
    shape = loops(ICONS[name])
    body = mat('body', (.62, .60, .58), 1, .24, rough_var=.08, bump=.02, scale=40, aniso=.6, stretch=(1, 14, 1)) if not on else mat('body', (1.0, .42, .08), 1, .34, rough_var=.05, scale=30)
    o = outline(shape, .34, body, 'glyph', .035, 4)
    glow = outline(shape, .02, hot(16 if on else 2.6, 'back', (1, .3, .04)), 'glow', .004, 1)
    glow.location = (0, .27, 0)
    g = group([o, glow], 'icon'); g.rotation_euler = (math.radians(-9), 0, math.radians(-24))
    area((-2.5, -5, 5), (0, 0, 0), 3, 330, (1, .96, .92))
    area((-5, -1.5, .5), (0, 0, 0), .8, 170, (.62, .76, 1), 4)
    area((5, -.6, -.5), (0, 0, 0), 1, 420 if on else 330, (1, .52, .2), 4)
    area((0, -6, -1), (0, 0, 0), 2.5, 60, (1, .85, .7))
    if on: area((-5.4, -5.6, 2.6), (0, 0, 0), 2.6, 120, (1, .8, .55))  # what the gold's face mirrors
    camera((0, -8.4, .4), (0, 0, 0), 116)
    render(f'icon-{name}{"-on" if on else ""}', 192, 192)


if __name__ == '__main__':
    a = args(); names = a[0].split(',') if a else list(ICONS)
    for n in names:
        for on in (False, True): one(n, on)
