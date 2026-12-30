"""What is worn on the back, on the face and round the neck, and the auras of the Sklep made big (30 December, players: the old ones are
„małe, płaskie i tanie”): the weakest of the first ones made anew under their old ids, and new ones beside them. Built and painted
like the wings (gen_wings.py) and the things of the seasons: real bodies, several stuffs, a light that moves only where it means something.

Three ways of building stand here beside the season's own box, part and spike:
    slab    a flat thing cut out along its outline and as thick as it is deep, the way the game cuts its own items – an axe's
            blade, a mask, a guitar has a true silhouette from every side (`cutout` paints it, its edges too)
    rod     a bone, a pole, a chain's link from one point to another, however it leans
    hoop    a ring round a point out of straight pieces, tilted as one likes
Things on the back are drawn as one sees them: from behind (x to the right there is −x of the model).

gen_season.py takes them in with the seasons' things (BIG: no season, the plain id).
    python3 tools/gen_season.py --sheet out.png katana jetpack … --solo --yaw 0,180,30     look at them
"""
import math

import numpy as np

import season_kit as K
from season_kit import ramp, spline

box = part = lit = flames = glint = spike = None  # from gen_season, see items()

GOLD = ramp('#3a1c06', '#6b3a0c', '#a06416', '#cf9128', '#f0bd48', '#ffdf86', '#fff6cf')
STEEL = ramp('#12161e', '#262d3a', '#434d60', '#66738a', '#8f9db3', '#bccad9', '#e6eef6', '#ffffff')
IRON = ramp('#08090d', '#12151c', '#1f242e', '#303745', '#465063', '#64708a', '#93a1b8')
LEATHER = ramp('#1c0e07', '#35200f', '#54341a', '#784d28', '#9c6a3a', '#c18d56', '#e2b984')
BONE = ramp('#2a231c', '#4a3f33', '#6f6251', '#978871', '#bcae94', '#ddd2ba', '#f6f0df')
CRIMSON = ramp('#2a0408', '#520a10', '#86141c', '#bb2428', '#e24a3c', '#ff8a6c', '#ffc9ae')
NIGHT = ramp('#04040a', '#0b0b16', '#151626', '#22243a', '#343854', '#505678', '#7c84a8')
WOOD = ramp('#1a0d06', '#331c0d', '#523017', '#754825', '#996437', '#bf8a53', '#e0b680')
FIRE = ramp('#6a0c04', '#b82206', '#ee4c08', '#ff7f14', '#ffb02c', '#ffdc66', '#fff8d2')
AZURE = ramp('#062a6a', '#0c56b8', '#1e8cf0', '#54bcff', '#a4e2ff', '#e6f9ff', '#ffffff')
SPARK = ramp('#a9d8ff', '#e6f4ff', '#ffffff')
GILT = ramp('#ffd98a', '#fff0c4', '#ffffff')

# ───────────────────────────── building ─────────────────────────────
SLABS = {}  # (thing, name) → width, height, its rectangles, seen from behind?, its cells, how big they are
NOW = ['']  # which thing is being built or painted


def r4(*v):
    return tuple(round(float(c), 4) for c in v)


def piece_of(r, n):
    """How wide each of the n straight pieces of a ring is – whole texture pixels –, and how far out they then stand."""
    wide = round(2 * r * math.tan(math.pi / n) * 4) / 4
    return wide, wide / 2 / math.tan(math.pi / n)


def turned(rx=0.0, ry=0.0, rz=0.0):
    """The game's order: x first, then y, then z (degrees)."""
    a, b, c = (math.radians(v) for v in (rx, ry, rz))
    x = np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])
    y = np.array([[math.cos(b), 0, math.sin(b)], [0, 1, 0], [-math.sin(b), 0, math.cos(b)]])
    z = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
    return z @ y @ x


def angles(m):
    """The three angles of a rotation – `turned` the other way round."""
    ry = -math.asin(max(-1, min(1, m[2, 0])))
    if abs(math.cos(ry)) < 1e-6:
        return [round(math.degrees(math.atan2(-m[1, 2], m[1, 1])), 3), round(math.degrees(ry), 3), 0]
    return [round(math.degrees(v), 3) for v in (math.atan2(m[2, 1], m[2, 2]), ry, math.atan2(m[1, 0], m[0, 0]))]


def rod(bone, a, b, wide, tex, deep=None, over=0.0, roll=0.0, grow=0.0, **more):
    """A straight piece from a to b (x, y, z), `wide` × `deep` thick; over: how much longer at both ends."""
    a, b = np.array(a, float), np.array(b, float)
    deep = wide if deep is None else deep
    d = b - a
    ln = float(np.linalg.norm(d))
    y = d / ln
    x = np.cross(y, (0, 0, 1.0))
    x = np.array([1.0, 0, 0]) if np.linalg.norm(x) < 1e-3 else x / np.linalg.norm(x)
    m = np.stack([x, y, np.cross(x, y)], 1) @ turned(0, roll, 0)
    return {'bone': bone, 'pivot': list(r4(*a)), 'rot': angles(m), 'boxes': [box(r4(-wide / 2, -over, -deep / 2), r4(wide, ln + 2 * over, deep), tex, grow)], **more}


def hoop(bone, at, r, n, high, deep, tex, tilt=None, step=1, first=0, **more):
    """A ring of n straight pieces round `at` (its own texture tex0 … each `step` pieces: the pattern comes again), tilted by a matrix."""
    tilt = np.eye(3) if tilt is None else tilt
    wide, out = piece_of(r + deep / 2, n)
    r = out - deep / 2
    return [{'bone': bone, 'pivot': list(at), 'rot': angles(tilt @ turned(0, i * 360 / n + first, 0)), 'boxes': [box(r4(-wide / 2, -high / 2, r - deep / 2), (wide, high, deep), f'{tex}{i % step}' if step > 1 else tex)], **more} for i in range(n)]


def grid(shapes, w, h, step, holes=()):
    """Which cells of a w × h field the outlines cover (a cell counts when its middle does); mirrored ones are given whole."""
    f = 4
    p = K.Pic(w, h, f / step)
    m = np.zeros((p.H, p.W), bool)
    for s in shapes:
        m |= p.poly(s)
    for s in holes:
        m &= ~p.poly(s)
    ny, nx = p.H // f, p.W // f
    return m[:ny * f, :nx * f].reshape(ny, f, nx, f).mean((1, 3)) >= 0.5


def pieces(cells):
    """The cells as few rectangles that do not overlap (x, y, w, h): always the biggest one that still fits."""
    left, out = cells.copy(), []
    ny, nx = left.shape
    while left.any():
        best, high = (0,), np.zeros(nx + 1, int)
        for y in range(ny):
            high[:nx] = np.where(left[y], high[:nx] + 1, 0)
            stack = []
            for x in range(nx + 1):
                start = x
                while stack and stack[-1][1] > high[x]:
                    start, hh = stack.pop()
                    if hh * (x - start) > best[0]:
                        best = (hh * (x - start), start, y - hh + 1, x - start, hh)
                stack.append((start, high[x]))
        _, x, y, w, h = best
        left[y:y + h, x:x + w] = False
        out.append((x, y, w, h))
    return out


def slab(name, w, h, deep, shapes, at=(0, 0, 0), step=0.5, holes=(), behind=False, grow=0.0, cells=None):
    """The boxes of a flat thing: its outline (point lists on a w × h field, or the `cells` themselves), its field's upper left
    corner at (x, y), its front at z. behind: drawn as seen from the back."""
    if cells is None:
        cells = grid([shapes] if isinstance(shapes[0][0], (int, float)) else shapes, w, h, step, holes)
    SLABS[NOW[0], name] = (w, h, [tuple(c * step for c in r) for r in pieces(cells)], behind, cells, step)
    out = []
    for i, (x, y, rw, rh) in enumerate(SLABS[NOW[0], name][2]):
        ox = at[0] + x if not behind else -(at[0] + x + rw)
        out.append(box(r4(ox, at[1] + y, at[2]), r4(rw, rh, deep), f'{name}.{i}', grow))
    return out


def shape_of(name, p, edge=0):
    """Where the thing really is on its picture (the cells it was cut into)."""
    m = np.zeros((p.H, p.W), bool)
    for x, y, w, h in SLABS[NOW[0], name][2]:
        m |= (p.x > x) & (p.x < x + w) & (p.y > y) & (p.y < y + h)
    return m


def bit(p, x, y, w, h):
    """A part of a picture as a picture."""
    out = K.Pic(w, h, p.k, False, p.seed)
    a, b = round(x * p.k), round(y * p.k)
    for f in ('rgb', 'a', 'g'):
        v = getattr(p, f)[b:b + out.H, a:a + out.W]
        getattr(out, f)[:v.shape[0], :v.shape[1]] = v
    return out


def cutout(s, name, pic, other=None, edge=None, deepen=0.72):
    """Paints a slab: its picture on the side one looks at, mirrored on the other one (or `other`, drawn from that side), and
    along its thickness the colours of its rim – like the game's own items – or `edge`, a K.plate. Where a piece of it goes on
    in the next one its hidden side has the very colours of the picture: no seam shows between them."""
    w, h, rects, behind, cells, step = SLABS[NOW[0], name]
    k = pic.k
    solid = np.kron(cells, np.ones((round(step * k),) * 2, bool))
    if other is None:
        other = pic.flip()
    for i, (x, y, rw, rh) in enumerate(rects):
        near = bit(pic, x, y, rw, rh)
        x0, y0, x1, y1 = (round(c * k) for c in (x, y, x + rw, y + rh))

        def side(ww, hh, face, x0=x0, y0=y0, x1=x1, y1=y1):
            # the sides as named by the model: seen from behind its left is our right
            way = {'right': 'left', 'left': 'right'}.get(face, face) if not behind else face
            q = K.Pic(ww, hh, k, seed=5)
            upright = face in ('left', 'right')
            if upright:
                c, out, inn = (x0, x0 - 1, min(x0 + 1, x1 - 1)) if way == 'left' else (x1 - 1, x1, max(x1 - 2, x0))
                joined = solid[y0:y1, out] if 0 <= out < solid.shape[1] else np.zeros(y1 - y0, bool)
                take = lambda f, j: getattr(pic, f)[y0:y1, j]  # noqa: E731
                f_ = deepen
            else:
                c, out, inn = (y0, y0 - 1, min(y0 + 1, y1 - 1)) if face == 'top' else (y1 - 1, y1, max(y1 - 2, y0))
                joined = solid[out, x0:x1] if 0 <= out < solid.shape[0] else np.zeros(x1 - x0, bool)
                take = lambda f, j: getattr(pic, f)[j, x0:x1]  # noqa: E731
                f_ = 1.12 if face == 'top' else deepen * 0.78
            if behind and not upright:
                joined = joined[::-1]
            rim = edge(ww, hh, face) if edge else None
            for f in ('rgb', 'g'):
                a, b = take(f, inn), take(f, c)
                if behind and not upright:
                    a, b = a[::-1], b[::-1]
                a = np.clip(a * (f_ if f == 'rgb' else 1), 0, 255)
                j = joined[:, None]
                if upright:
                    v = np.where(j, b, a)[:, None]
                    v = np.broadcast_to(v, getattr(q, f).shape) if rim is None else np.where(j[:, None], v, getattr(rim, f)[:q.H, :q.W])
                else:
                    v = np.where(j, b, a)[None]
                    v = np.broadcast_to(v, getattr(q, f).shape) if rim is None else np.where(j[None], v, getattr(rim, f)[:q.H, :q.W])
                getattr(q, f)[:] = v
            q.a[:] = 1
            return q
        far = bit(other, w - x - rw, y, rw, rh)
        s.box(f'{name}.{i}', front=far if behind else near, back=near if behind else far, top=side, bottom=side, left=side, right=side)


def shine(parts, *names, grow=0.045):
    """The glowing twins of only those boxes whose picture shines (by the beginning of their name)."""
    out = []
    for p in parts:
        bs = [b for b in p['boxes'] if b['tex'].startswith(names)]
        if bs:
            out += lit([{**p, 'boxes': bs}], grow)
    return out


def mirrored(p):
    """A part's twin on the other side."""
    q = {**p, 'pivot': [-p['pivot'][0], *p['pivot'][1:]], 'boxes': [{**b, 'origin': [-(b['origin'][0] + b['size'][0]), *b['origin'][1:]], 'mirror': not b['mirror']} for b in p['boxes']]}
    if 'rot' in p:
        q['rot'] = [p['rot'][0], -p['rot'][1], -p['rot'][2]]
    return q


def both(p):
    return [p, mirrored(p)]


def ball(at, d, tex, coarse=False):
    """A round thing out of blocks: three bars and what fills their corners."""
    out = []
    for f in ((1.0, 0.58, 0.58), (0.58, 1.0, 0.58), (0.58, 0.58, 1.0), (0.82, 0.82, 0.82)) if not coarse else ((1.0, 0.66, 0.84), (0.66, 1.0, 0.84)):
        w, h, q = (round(v * d, 3) for v in f)
        out.append(box(r4(at[0] - w / 2, at[1] - h / 2, at[2] - q / 2), (w, h, q), tex))
    return out


# ───────────────────────────── painting ─────────────────────────────
def sides(f):
    return f not in ('top', 'bottom')


def strap_part(tex='strap', grow=0.36):
    """A shell round the chest for a strap: over the shoulder, across the breast, round the hip and up the back."""
    return part('body', (0, 0, 0), box((-4, 0, -2), (8, 12, 4), tex, grow), hide='chest')


def leather(p, m, mat, v=0.5, seed=0, bevel=0.4, line=0.55, **kw):
    """Smooth, waxed leather: calmer than K.hide – on a narrow strap its grain is only noise."""
    p.relief(m, mat, v, bevel, tex=(p.noise(1.6, seed + 3, 2) - 0.5) * 0.12, line=line, **kw)


def sling(s, mat=LEATHER, metal=GOLD, wide=1.6, tex='strap', right=True, boss=None, thread='#c39a62', seed=11):
    """One strap over a shoulder (right: the figure's right one) down to the other hip; boss(pic, x, y): what sits on the breast."""
    p = s.pic(24, 12, wrap=True, seed=seed)
    f = (lambda x: 8 + x) if right else (lambda x: 8 - x)   # on the front (its middle at 8), on the back (20)
    b = (lambda x: 20 - x) if right else (lambda x: 20 + x)
    lines = [[(f(-2.3), -0.6), (f(4.0), 8.4), (f(4.6), 9.0)], [(b(-2.3), -0.6), (b(4.0), 8.4), (b(4.6), 9.0)]]
    m = p.line([(12, 8.6), (16, 8.6)] if right else [(0, 8.6), (4, 8.6)], wide)
    for ln in lines:
        m |= p.line(ln, wide)
    leather(p, m, mat, 0.52, seed)
    for ln in lines:
        (x0, y0), (x1, y1) = ln[0], ln[1]
        n = 7
        for i in range(n):   # one row of stitches down its middle
            u, w = (i + 0.3) / n, (i + 0.72) / n
            p.put(p.line([(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u), (x0 + (x1 - x0) * w, y0 + (y1 - y0) * w)], 0.27) & m, thread, 0.85)
    # a buckle on the breast
    x, y = f(1.1), 4.3
    deg = math.degrees(math.atan2(9.0, 6.3)) if right else 180 - math.degrees(math.atan2(9.0, 6.3))
    if boss:
        boss(p, x, y)
    else:
        rect = lambda a, c: p.poly(K.turn([(x - a, y - c), (x + a, y - c), (x + a, y + c), (x - a, y + c)], deg, x, y))  # noqa: E731
        p.relief(rect(1.05, 1.35) & ~rect(0.5, 0.75), metal, 0.62, 0.35, line=0.55)
        p.relief(p.line(K.turn([(x - 0.7, y), (x + 0.7, y)], deg, x, y), 0.32), metal, 0.8, 0.2)
    top = s.pic(8, 4, seed=seed)
    x = 1.7 if right else 6.3
    leather(top, top.rect(x - wide / 2, -1, x + wide / 2, 5), mat, 0.58, seed)
    s.box(tex, ring=p, top=top)


def harness(s, mat=LEATHER, metal=GOLD, wide=1.7, tex='strap', seed=12, thread='#c39a62', then=None):
    """The straps of a rucksack: over both shoulders, down the breast to a belt round the waist."""
    p = s.pic(24, 12, wrap=True, seed=seed)
    leather(p, p.rect(-1, 8.6, 25, 10.4), mat, 0.42, seed + 1)
    for c in (8, 20):
        for q in (-1, 1):
            x = c + q * 2.75
            leather(p, p.rect(x - wide / 2, -1, x + wide / 2, 9.6), mat, 0.55, seed, drop=0.55)
            K.stitches(p, [(x, 0.5), (x, 5.2)], thread, 0.95, 0.5)
            if c == 8:   # a slide on each strap, a stud where it meets the belt
                p.relief(p.rect(x - 1.05, 5.5, x + 1.05, 6.7) & ~p.rect(x - 0.55, 5.85, x + 0.55, 6.35), metal, 0.62, 0.3, line=0.55)
            p.relief(p.ell(x, 9.5, 0.5), metal, 0.68, 0.45, line=0.5)
    p.relief(p.rect(6.6, 8.2, 9.4, 10.8) & ~p.rect(7.25, 8.85, 8.75, 10.15), metal, 0.62, 0.4, line=0.55)
    p.relief(p.rect(7.8, 8.6, 8.2, 10.4), metal, 0.8, 0.2, line=0.3)
    if then:
        then(p)
    top = s.pic(8, 4, seed=seed)
    for x in (1.25, 6.75):
        leather(top, top.rect(x - wide / 2, -1, x + wide / 2, 5), mat, 0.58, seed)
    s.box(tex, ring=p, top=top)


def star(s, mat=GILT, tex='star'):
    s.cross(tex, K.star_pic(s.pic(7, 7), 3.5, 3.5, 3.4, mat))


def gem(mat, v=0.5, lit_=False, seed=9):
    """A whole box as a cut stone: a frame of slanted sides – the upper ones bright –, a table with a gleam on it."""
    def fn(w, h, f):
        q = K.Pic(w, h, 4, seed=seed)
        b = min(w, h) * 0.27
        l_, r_, u_, d_ = q.x, w - q.x, q.y, h - q.y
        near = np.minimum(np.minimum(l_, r_), np.minimum(u_, d_))
        val = np.where(near > b, 0.52 + 0.20 * (1 - q.x / w) + 0.16 * (1 - q.y / h), np.where(u_ <= near + 1e-6, 0.80, np.where(l_ <= near + 1e-6, 0.66, np.where(r_ <= near + 1e-6, 0.30, 0.14))))
        val = val + v - 0.5 + K.FACE_LIGHT[f] * 0.5
        (q.light if lit_ else q.fill)(q.all, mat, val, dither=0.25)
        g = q.line([(w * 0.34, h * 0.46), (w * 0.52, h * 0.30)], min(0.36, w * 0.16)) & (near > b * 0.8)
        (q.light if lit_ else q.fill)(g, mat, 0.98, dither=0)
        return q
    return fn


def laid(parts, at, m):
    """Parts built upright round (0, 0, 0), laid as a whole: turned by a matrix, then put at a place."""
    out = []
    for p in parts:
        q = {**p, 'pivot': list(r4(*(np.array(at, float) + m @ np.array(p['pivot'], float)))), 'rot': angles(m @ turned(*p.get('rot', (0, 0, 0))))}
        out.append(q)
    return out


def bodypart(at, *boxes, **more):
    return part('body', at, *boxes, **more)


# ───────────────────────────── the back: a master's sword ─────────────────────────────
LACQUER = ramp('#140206', '#300509', '#590a10', '#8a141a', '#bb2a2a', '#ea6a56', '#ffd2bc')
SILK = ramp('#3c0408', '#73090f', '#b0161c', '#e23a34', '#ff7a62', '#ffc4ac')
SAYA = [(0.0, 0.6), (0.12, 3.6), (0.42, 6.6), (0.92, 9.6), (1.62, 12.6), (2.52, 15.6), (3.4, 18.0)]  # the curve of the scabbard


def katana():
    lay = turned(0, 0, -40)
    at = (-3.0, 2.0, 3.75)
    up = []
    for i, (a, b) in enumerate(zip(SAYA, SAYA[1:])):
        up.append(rod('body', (*a, 0), (*b, 0), 2.5, f'saya{i}', 1.75, over=0.08))
    x, y = SAYA[-1]
    up += [rod('body', (x - 0.1, y - 0.2, 0), (x + 0.42, y + 1.4, 0), 2.9, 'cap', 2.3),
           bodypart((0, 0, 0), box((-1.5, 0.0, -1.2), (3.0, 1.2, 2.4), 'mouth'), box((-1.75, 8.6, -1.15), (2.9, 0.9, 2.3), 'band', 0.02)),
           # drawn by a finger's breadth: the steel looks out between the scabbard and the guard
           bodypart((0, 0, 0), box((-0.75, -1.3, -0.35), (1.5, 1.5, 0.7), 'steel'), glow=True, anim='pulse'),
           bodypart((0, 0, 0), box((-2.3, -2.0, -1.5), (4.6, 0.75, 3.0), 'guard'), box((-1.7, -2.02, -2.0), (3.4, 0.79, 4.0), 'guard'), box((-0.95, -2.5, -0.8), (1.9, 0.6, 1.6), 'collar'),
                    box((-0.85, -10.6, -0.7), (1.7, 8.2, 1.4), 'hilt'), box((-1.0, -11.7, -0.85), (2.0, 1.3, 1.7), 'pommel'), box((-1.02, -6.9, -0.55), (2.04, 1.7, 1.1), 'charm'))]
    parts = laid(up, at, lay)
    # the red cord: wound round the scabbard, tied in a bow, its two ends hang
    knot = at + lay @ np.array([0.1, 4.9, 1.0])
    parts += laid([bodypart((0, 0, 0), box((-1.2, 4.45, -0.95), (2.4, 1.6, 1.9), 'cord'))], at, lay)
    for sgn, ln, deg in ((-1, 3.4, 24), (1, 3.4, -14)):
        parts.append(bodypart(r4(*knot), box((0, -0.95, 0.0), (ln, 1.9, 0.75), 'loop', mirror=False) if sgn > 0 else box((-ln, -0.95, 0.0), (ln, 1.9, 0.75), 'loop', mirror=True), rot=[0, 0, deg]))
    parts.append(bodypart(r4(*knot), box((-0.75, -0.75, -0.1), (1.5, 1.5, 1.25), 'knot')))
    for i, (dx, ln, deg) in enumerate(((-0.4, 7.0, 7), (0.5, 5.4, -10))):
        parts.append({'bone': 'body', 'pivot': list(r4(knot[0] + dx, knot[1] + 0.3, knot[2] + 0.55)), 'rot': [4, 0, deg], 'anim': 'dangle', 'rate': 0.8 + 0.2 * i, 'phase': i * 1.6,
                      'boxes': [box((-0.45, 0, -0.18), (0.9, ln, 0.36), f'tail{i}'), box((-0.6, ln - 0.1, -0.35), (1.2, 0.8, 0.7), 'bead'), box((-0.7, ln + 0.6, -0.3), (1.4, 2.4, 0.6), 'tassel')]})
    end = at + lay @ np.array([0, -11.4, 0])
    parts.append({'bone': 'body', 'pivot': list(r4(*end)), 'anim': 'dangle', 'rate': 1.3, 'phase': 0.7, 'boxes': [box((-0.15, 0, -0.15), (0.3, 1.8, 0.3), 'thread'), box((-0.6, 1.6, -0.35), (1.2, 0.8, 0.7), 'bead'), box((-0.7, 2.3, -0.3), (1.4, 2.4, 0.6), 'tassel')]})
    parts.append(glint('body', r4(*(at + lay @ np.array([0, -0.6, 1.3]))), 0.4, 1.5, 0.75))
    parts.append(strap_part())
    return {'slot': 'back', 'name': 'Miecz na plecach', 'nameEn': 'Sword on the back', 'density': 4, 'tall': True, 'parts': parts}


def paint_katana(s, t):
    # one picture as long as the scabbard, cut into its lengths: lacquer with a gloss, golden waves on its lower half
    per, long = 2 * (2.5 + 1.75), 19.0
    p = s.pic(per, long, wrap=True, seed=21)
    u = np.where(p.x < 1.75, p.x / 1.75, np.where(p.x < 4.25, (p.x - 1.75) / 2.5, np.where(p.x < 6.0, (p.x - 4.25) / 1.75, (p.x - 6.0) / 2.5)))
    p.fill(p.all, LACQUER, 0.46 - 0.62 * np.abs(u - 0.4) ** 1.5 + 0.08 * (p.noise(1.6, 2, 2, sy=5) - 0.5), 0.3)
    p.fill((np.abs(u - 0.3) < 0.08), LACQUER, 0.88, 0, 0.8)
    # the lower half: black lacquer, two golden lines that wind down it, a petal between them now and then
    p.fill(p.y > 10.0, NIGHT, 0.42 - 0.5 * np.abs(u - 0.4) ** 1.5 + 0.30 * (np.abs(u - 0.3) < 0.08), 0.2)
    for off, wd, v in ((0.0, 0.26, 0.62), (0.16, 0.13, 0.46)):
        c = ((p.y - 10.0) / 3.4 - p.x / per + off) % 1
        p.fill((p.y > 10.2) & (np.minimum(c, 1 - c) * 3.4 < wd), GOLD, v + 0.12 - 0.3 * np.abs(u - 0.4), 0.2)
    p.relief(p.rect(-1, 9.7, 99, 10.2), GOLD, 0.62, 0.2, drop=0)
    for i in range(5):
        p.fill(p.poly(K.star_pts((i + 0.6) * per / 5, 2.4 + (i * 2 % 5) * 1.35, 0.62, 0.24, 4)), GOLD, 0.62, 0)
    y = 0.0
    for i, (a, b) in enumerate(zip(SAYA, SAYA[1:])):
        h = s.size(f'saya{i}')[1]
        s.box(f'saya{i}', ring=bit(p, 0, y, per, h))
        y += h - 0.16
    gold = K.plate(GOLD, 0.5, 0.58, seed=22, line=0.45, tex=0.10)
    for k_ in ('mouth', 'cap', 'band', 'collar', 'bead'):
        s.box(k_, all=gold)

    def guard(w, h, f):
        q = K.plate(GOLD, 0.35, 0.5, seed=23, line=0.5)(w, h, f)
        if f in ('top', 'bottom'):
            for x in (0.8, w - 0.8):
                q.put(q.ell(x, h / 2, 0.42, h * 0.26), '#1a0d05')
        return q
    s.box('guard', all=guard)
    s.box('pommel', all=K.plate(GOLD, 0.5, 0.56, seed=24, line=0.5, then=lambda q, f: q.relief(q.ell(q.w / 2, q.h / 2, 0.42), LACQUER, 0.7, 0.4, line=0.4)))
    s.box('steel', all=lambda w, h, f: (lambda q: q.light(q.all, ramp('#7ac8ff', '#c4eaff', '#ffffff'), 0.5 + 0.5 * np.sin(q.x * 3 + q.y)))(s.pic(w, h, seed=2)))
    s.box('charm', all=K.plate(GOLD, 0.4, 0.62, seed=25, line=0.4))

    def hilt(w, h, f):
        # silk wound crosswise over ray skin: an ivory diamond between two dark bands, again and again
        q = s.pic(w, h, seed=26)
        dx, dy = np.abs(q.x - w / 2) / (w / 2), np.abs((q.y + 0.2) % 2.05 - 1.025) / 1.025
        d = dx * 0.92 + dy
        q.fill(q.all, NIGHT, 0.56 + K.FACE_LIGHT[f] + 0.22 * np.sin(d * 9), 0.2)
        q.fill(d < 0.56, BONE, 0.88 + K.FACE_LIGHT[f] - 0.3 * d, 0.2)
        q.fill((d >= 0.56) & (d < 0.74), NIGHT, 0.08, 0)
        return q
    s.box('hilt', all=hilt)

    def twist(mat, v, seed, pitch=0.8):
        def fn(w, h, f):
            q = s.pic(w, h, seed=seed)
            c = ((q.x * 0.55 + q.y) / pitch) % 1
            q.fill(q.all, mat, v + K.FACE_LIGHT[f] + 0.34 * np.sin(c * math.pi) - 0.24 * (c < 0.16), 0.35)
            return q
        return fn
    s.box('cord', all=twist(SILK, 0.40, 27))
    s.box('knot', all=K.plate(SILK, 0.5, 0.56, seed=28, line=0.45, tex=0.08))
    s.box('thread', all=K.plate(SILK, 0.1, 0.5, seed=1))
    for i in (0, 1):
        s.box(f'tail{i}', all=twist(SILK, 0.40, 29, 0.6))

    def loop(w, h, f):
        q = K.plate(SILK, 0.5, 0.5, seed=30, line=0.4, tex=0.06)(w, h, f)
        if f in ('front', 'back'):
            q.put(q.ell(w * 0.56, h / 2, w * 0.26, h * 0.20), '#2a0306')
            for y in (0.32, 0.72):
                q.fill(q.line([(0.1, h / 2), (w * 0.4, h * y * 0.7 + h * 0.15)], 0.16), SILK, 0.2, 0, 0.7)
        return q
    s.box('loop', all=loop)

    def tassel(w, h, f):
        q = s.pic(w, h, seed=31)
        q.fill(q.all, SILK, 0.50 + K.FACE_LIGHT[f] + 0.22 * np.sin(q.x * 9.5) - 0.12 * q.y / h, 0.4)
        q.cut((q.y > h - 0.55) & (np.sin(q.x * 9.5) < 0))
        return q
    s.box('tassel', all=tassel, top=K.plate(SILK, 0.3, 0.5))
    star(s, SPARK)
    sling(s, LEATHER, GOLD, seed=32)


# ───────────────────────────── a battle axe of two blades ─────────────────────────────
RUBY = ramp('#3c0010', '#7a0418', '#c01428', '#f4485a', '#ffa0a4', '#ffeceb')


def knot_line(p, pts, w, mat, v=0.62):
    p.relief(p.line(pts, w), mat, v, w * 0.55, amp=0.5, line=0.35, drop=0.55)


def wings_of(right, w):
    """An outline given for its right half (from the middle outwards), and its mirror."""
    return [right, [(w - x, y) for x, y in right]]


AXE = [(10.4, 5.0), (12.6, 4.4), (14.6, 2.6), (16.0, 0.0), (18.0, 1.4), (19.2, 4.2), (19.6, 7.5), (19.2, 10.8), (18.0, 13.6), (16.0, 15.0), (14.6, 12.4), (12.6, 10.6), (10.4, 10.0), (9.5, 10.0), (9.5, 5.0)]
CHEEK = [(9.5, 5.0), (12.4, 5.2), (14.6, 3.8), (15.9, 2.4), (17.0, 4.6), (17.4, 7.5), (17.0, 10.4), (15.9, 12.6), (14.6, 11.2), (12.4, 9.8), (9.5, 10.0)]


def battleaxe():
    blade = slab('axe', 20, 15, 0.6, wings_of(AXE, 20), (-10, -14.5, -0.3), behind=True)
    cheek = slab('cheek', 20, 15, 1.5, wings_of(CHEEK, 20), (-10, -14.5, -0.75), behind=True)
    up = [bodypart((0, 0, 0), *blade), bodypart((0, 0, 0), *cheek),
          bodypart((0, 0, 0), box((-0.75, -11.5, -0.75), (1.5, 13.25, 1.5), 'haft0'), box((-0.75, 1.75, -0.75), (1.5, 13.25, 1.5), 'haft1'), box((-1.7, -10.4, -1.45), (3.4, 6.8, 2.9), 'socket'), box((-1.25, -11.6, -1.2), (2.5, 1.4, 2.4), 'ring'), box((-1.15, -3.4, -1.1), (2.3, 1.0, 2.2), 'ring'),
                   box((-1.1, 1.6, -1.05), (2.2, 0.8, 2.1), 'ring'), box((-1.1, 9.4, -1.05), (2.2, 0.8, 2.1), 'ring'), box((-1.5, 14.0, -1.4), (3.0, 1.0, 2.8), 'ring'), box((-1.2, 14.8, -1.2), (2.4, 2.0, 2.4), 'butt')),
          spike('body', (0, -11.4, 0), 6.2, 1.9, 'point'), spike('body', (0, 16.6, 0), 3.2, 1.7, 'point', rot=(0, 0, 180)),
          bodypart((0, -7.0, 0), box((-1.0, -1.35, 1.15), (2.0, 2.7, 0.75), 'gem'), box((-1.0, -1.35, -1.9), (2.0, 2.7, 0.75), 'gem'), glow=True, anim='pulse')]
    lay, at = turned(0, 0, 34), (0.6, 6.0, 4.0)
    parts = laid(up, at, lay)
    # what it has been through: strips of red cloth tied under the head
    tie = at + lay @ np.array([0, -2.4, 0])
    parts += laid([bodypart((0, 0, 0), box((-1.3, -2.6, -1.25), (2.6, 1.3, 2.5), 'cloth'))], at, lay)
    for i, (dx, ln, deg) in enumerate(((0.8, 7.2, -9), (-0.5, 5.4, 8))):
        parts.append({'bone': 'body', 'pivot': list(r4(tie[0] + dx, tie[1], tie[2] + 1.1 + 0.3 * i)), 'rot': [6, 0, deg], 'anim': 'dangle', 'rate': 1.0 + 0.2 * i, 'phase': i * 1.9, 'boxes': [box((-0.9, 0, 0), (1.8, ln, 0), f'strip{i}')]})
    parts.append(glint('body', r4(*(at + lay @ np.array([9.2, -9.8, 0.8]))), 1.4, 1.8, 0.8))
    parts.append(strap_part())
    return {'slot': 'back', 'name': 'Topór na plecach', 'nameEn': 'Battle axe on the back', 'density': 4, 'tall': True, 'parts': parts}


def paint_battleaxe(s, t):
    p = s.pic(20, 15, seed=41)
    m = shape_of('axe', p)
    far = np.hypot((p.x - 10) / 9.6, (p.y - 7.5) / 9.0)
    p.relief(m, STEEL, 0.60 + 0.10 * (far - 0.8), 0.5, amp=0.5, line=0.55, drop=0, tex=(p.noise(1.8, 2, 3, sx=0.6) - 0.5) * 0.16)
    # ground bright along the edge, with nicks
    d = p.inside(m)
    edge = m & (d < 0.8) & (np.abs(p.x - 10) > 7.0)
    p.fill(edge, STEEL, 0.94 - d * 0.22, 0.2)
    p.fill(p.edge(m) & (np.abs(p.x - 10) > 7.0), STEEL, 0.99, 0)
    r = np.random.RandomState(8)
    for i in range(16):
        q = r.choice([-1, 1])
        x, y, a, ln = 10 + q * r.uniform(5, 9), r.uniform(1, 14), r.uniform(-0.5, 0.5), r.uniform(0.6, 1.6)
        p.fill(p.line([(x, y), (x + math.cos(a) * ln * q, y + math.sin(a) * ln)], 0.15) & p.shrink(m, 1), STEEL, 0.34, 0, 0.6)
    s_ = cutout(s, 'axe', p)
    c = s.pic(20, 15, seed=42)
    m = shape_of('cheek', c)
    c.relief(m, IRON, 0.62, 0.5, line=0.6, drop=0, tex=(c.noise(1.3, 3, 3) - 0.5) * 0.22)
    rim = m & ~c.shrink(m, 2)
    c.relief(rim, GOLD, 0.60, 0.3, amp=0.5, line=0.3, drop=0.5)
    for q in (-1, 1):
        X = lambda x: 10 + q * x  # noqa: E731, B023
        # a knot of golden bands, engraved
        knot_line(c, spline([(X(2.0), 6.3), (X(3.4), 6.0), (X(4.9), 5.0), (X(6.0), 5.4), (X(5.7), 7.0), (X(4.4), 7.9), (X(4.6), 9.2), (X(5.9), 9.8)]), 0.42, GOLD)
        knot_line(c, spline([(X(2.0), 8.7), (X(3.4), 9.0), (X(4.9), 10.0), (X(6.2), 9.4), (X(5.9), 8.0), (X(4.4), 7.1), (X(4.6), 5.8), (X(5.9), 5.2)]), 0.42, GOLD, 0.7)
        c.relief(c.poly(K.star_pts(X(6.3), 7.5, 0.62, 0.3, 4)), RUBY, 0.6, 0.4, line=0.4)
    cutout(s, 'cheek', c)

    def haft(w, h, f, low=0.0):
        q = s.pic(w, h, seed=43)
        y = q.y + low
        q.fill(q.all, WOOD, 0.46 + K.FACE_LIGHT[f] + 0.22 * (q.noise(0.6, 2, 2, sy=7) - 0.5) - 0.3 * (q.x / w - 0.42) ** 2 * 4, 0.4)
        grip = (y > 14.0) & (y < 21.0) | (y > 22.0) & (y < 25.6)
        c_ = ((y + q.x * 0.7) / 0.95) % 1
        q.fill(grip, LEATHER, 0.36 + K.FACE_LIGHT[f] + 0.36 * np.sin(c_ * math.pi) - 0.2 * (c_ < 0.14), 0.35)
        return q
    s.box('haft0', all=haft)
    s.box('haft1', all=lambda w, h, f: haft(w, h, f, 13.25))
    s.box('ring', all=K.plate(GOLD, 0.45, 0.58, seed=44, line=0.45, tex=0.08))
    s.box('butt', all=K.plate(STEEL, 0.6, 0.45, seed=45, line=0.45))

    def socket(q, f):
        if sides(f):
            K.frame(q, GOLD, 0.45)
            if f in ('front', 'back'):
                q.relief(q.ell(q.w / 2, q.h / 2, 1.35, 1.75), GOLD, 0.62, 0.45, line=0.5)
                K.rivets(q, [(0.8, 0.85), (q.w - 0.8, 0.85), (0.8, q.h - 0.85), (q.w - 0.8, q.h - 0.85)], STEEL, 0.32)
    s.box('socket', all=K.plate(STEEL, 0.55, 0.42, seed=46, line=0.5, tex=0.12, then=socket))
    s.box('gem', all=gem(RUBY, 0.6, lit_=True))
    for i in range(3):
        s.box(f'point{i}', all=K.plate(STEEL, 0.5, 0.62 + 0.08 * i, seed=47, line=0.4, amp=0.6))
    s.box('cloth', all=lambda w, h, f: (lambda q: (K.cloth(q, q.all, CRIMSON, 0.5 + K.FACE_LIGHT[f], 5), q)[1])(s.pic(w, h, seed=48)))
    for i, ln in enumerate((7.2, 5.4)):
        q = s.pic(1.8, ln, seed=49 + i)
        m = q.poly([(0.05, 0), (1.75, 0), (1.7, ln - 1.4), (1.25, ln - 0.7), (1.1, ln), (0.75, ln - 1.1), (0.4, ln - 0.3), (0.1, ln - 1.6)])
        K.cloth(q, m, CRIMSON, 0.52, 6 + i)
        q._over(q.edge(m), CRIMSON[0], 0.6)
        s.pane(f'strip{i}', q)
    star(s, SPARK)
    sling(s, LEATHER, GOLD, right=False, seed=50)


# ───────────────────────────── fire and ice: two swords crossed ─────────────────────────────
ICE = ramp('#06224e', '#0c3f7e', '#1a66b0', '#3793d8', '#6fbcee', '#aedff8', '#e2f6fe', '#ffffff')
RIME = ramp('#2f8fe0', '#6cc4f8', '#b4ecff', '#e8fcff', '#ffffff')
EMBER = ramp('#7a1204', '#d2380a', '#ff7c14', '#ffbe3c', '#ffec9c', '#ffffff')
CHAR = ramp('#0a0607', '#170e0e', '#281917', '#3d2723', '#5a3c34', '#7e584a')
#: signs of nobody's alphabet (never a letter on a thing), a dot of light each
RUNES = (['...#', '..##', '.#.#', '####'], ['..#.', '.#.#', '#.#.', '.#..'], ['.#.#', '####', '.#.#', '#.#.'], ['.##.', '####', '####', '.##.'], ['#.##', '#.#.', '.#.#', '##.#'], ['.##.', '####', '.##.', '#..#'])
BLADE_F = [(1.0, 0.0), (4.0, 0.0), (4.2, 3.0), (5.0, 4.6), (4.1, 6.0), (4.3, 9.0), (5.0, 10.8), (4.1, 12.2), (4.2, 15.0), (3.6, 17.0), (2.5, 19.4), (1.4, 17.0), (0.8, 15.0), (0.9, 12.2), (0.0, 10.8), (0.7, 9.0), (0.9, 6.0), (0.0, 4.6), (0.8, 3.0)]
BLADE_I = [(1.0, 0.0), (4.0, 0.0), (4.6, 2.4), (4.0, 3.4), (4.4, 8.0), (4.9, 12.6), (4.1, 13.6), (4.0, 15.6), (2.5, 19.4), (1.0, 15.6), (0.9, 13.6), (0.1, 12.6), (0.6, 8.0), (1.0, 3.4), (0.4, 2.4)]


def twinblades():
    parts = []
    for i, (key, shape, deg, x, z) in enumerate((('fire', BLADE_F, 38, 2.4, 3.6), ('ice', BLADE_I, -38, -2.4, 5.4))):
        up = [bodypart((0, 0, 0), *slab(key, 5, 19.5, 0.9, shape, (-2.5, 0.5, -0.45), behind=True)),
              bodypart((0, 0, 0), *slab(key + 'guard', 9, 4.5, 1.7, GUARDS[key], (-4.5, -3.0, -0.85), behind=True)),
              bodypart((0, 0, 0), box((-0.75, -8.4, -0.75), (1.5, 6.4, 1.5), key + 'grip'), box((-0.95, -5.6, -0.95), (1.9, 0.6, 1.9), key + 'ring'), box((-1.2, -10.2, -1.2), (2.4, 2.2, 2.4), key + 'pommel')),
              bodypart((0, -0.6, 0), box((-0.9, -0.9, -1.25), (1.8, 1.8, 2.5), key + 'gem'), rot=[0, 0, 45], glow=True, anim='pulse', phase=5 * i)]
        up += shine(up[:1], key + '.')
        lay, at = turned(0, 0, deg), (x, 3.0, z)
        parts += laid(up, at, lay)
        if key == 'fire':
            for j, (yy, dx, k_) in enumerate(((4.4, -1.6, 0.42), (9.0, 1.4, 0.5), (13.4, -1.0, 0.44), (17.4, 0.2, 0.5))):
                parts.append(flames('body', r4(*(at + lay @ np.array([dx, yy, 0.75]))), k_, round(j * 1.7, 2)))
        else:
            for j, (yy, dx, ln, th, a) in enumerate(((3.4, 1.7, 3.4, 1.1, 64), (3.8, -1.7, 2.6, 0.9, -58), (9.4, 1.9, 2.8, 0.9, 52), (12.6, -1.9, 3.2, 1.0, -48))):
                parts += laid([spike('body', (dx, yy, 0), ln, th, 'shard', rot=(0, 0, a), clear=True)], at, lay)
            parts.append(glint('body', r4(*(at + lay @ np.array([0.4, 6.0, 1.2]))), 1.0, 1.4, 0.7))
            parts.append(glint('body', r4(*(at + lay @ np.array([-0.4, 15.0, 1.2]))), 3.0, 1.7, 0.55))
    parts.append(strap_part())
    parts.append(strap_part('strap2', 0.42))
    return {'slot': 'back', 'name': 'Ogień i lód', 'nameEn': 'Fire and ice', 'density': 4, 'tall': True, 'frames': 6, 'fps': 7, 'parts': parts}


GUARDS = {'fire': wings_of([(4.5, 0.6), (5.8, 0.8), (7.4, 0.0), (9.0, 0.4), (8.4, 1.4), (8.8, 2.6), (7.4, 2.4), (6.4, 3.4), (5.2, 3.2), (4.5, 4.4)], 9),
          'ice': wings_of([(4.5, 0.8), (6.0, 1.4), (7.4, 1.0), (9.0, 2.2), (8.0, 2.8), (7.6, 4.4), (6.2, 3.2), (5.2, 3.2), (4.5, 4.2)], 9)}


def paint_twinblades(s, t):
    for key, mat, hot, dark in (('fire', CHAR, EMBER, CHAR), ('ice', ICE, RIME, ICE)):
        p = s.pic(5, 19.5, seed=61 if key == 'fire' else 62)
        m = shape_of(key, p)
        d = p.inside(m)
        if key == 'fire':
            p.relief(m, CHAR, 0.52, 0.7, line=0.5, drop=0, tex=(p.noise(1.1, 2, 3) - 0.5) * 0.34)
            K.cracks(p, m & (d > 0.3), 20, 5, EMBER, t, 0.11, halo=0.5)
            run = 0.5 + 0.5 * np.sin(math.tau * (t - p.y / 9))
            p.light(m & (d < 0.36), EMBER, 0.42 + 0.46 * run, halo=0.6)
        else:
            q = p.x - 2.5
            p.fill(m, ICE, 0.60 - 0.24 * np.sign(q) * np.minimum(1, np.abs(q) * 3) + 0.14 * np.sin(p.y * 1.5 + np.abs(q) * 2.2) + 0.1 * (p.noise(0.9, 4, 2) - 0.5), 0.3)
            p.fill(m & (np.abs(q) < 0.16), ICE, 0.98, 0)
            run = np.clip(np.sin(math.tau * (p.y / 13 - t)), 0, 1) ** 2
            p.light(m & (d < 0.30), RIME, 0.45 + 0.5 * run, alpha=0.55 + 0.4 * run)
        # the fuller: a groove full of light with runes in it
        g = p.poly([(1.75, 1.2), (3.25, 1.2), (3.1, 13.6), (2.5, 15.2), (1.9, 13.6)]) & m
        p.relief(g, dark, 0.16, 0.3, amp=-0.4, line=0.5, drop=0)
        for i in range(6):
            tb, y0 = RUNES[(i * 5 + (key == 'ice') * 3) % 6], 1.9 + i * 1.95
            beat = 0.62 + 0.36 * math.sin(math.tau * (t - i / 6))
            for yy, row in enumerate(tb):
                for xx, ch in enumerate(row):
                    if ch == '#':
                        p.light(p.rect(2.0 + xx * 0.25, y0 + yy * 0.3, 2.25 + xx * 0.25, y0 + yy * 0.3 + 0.3), hot, beat, halo=0.5)
        cutout(s, key, p)
        metal = GOLD if key == 'fire' else ramp('#1a2c4e', '#34507e', '#5b80b2', '#8fb4d8', '#c8e2f4', '#ffffff')
        q = s.pic(9, 4.5, seed=63)
        m = shape_of(key + 'guard', q)
        q.relief(m, metal, 0.56, 0.6, amp=0.5, line=0.55, drop=0, tex=(q.noise(1.0, 3, 2) - 0.5) * 0.14)
        for sg in (-1, 1):
            q.relief(q.line([(4.5 + sg * 1.6, 1.9), (4.5 + sg * 2.8, 1.6), (4.5 + sg * 3.7, 1.0 if key == 'fire' else 2.2)], 0.4, 0.2), metal, 0.78, 0.2, line=0.4)
        cutout(s, key + 'guard', q)
        s.box(key + 'gem', all=K.glowing(hot, v=0.62, t=t))
        s.box(key + 'ring', all=K.plate(metal, 0.4, 0.62, seed=64, line=0.45))
        s.box(key + 'pommel', all=K.plate(metal, 0.6, 0.54, seed=65, line=0.5, then=lambda z, f, hot=hot: z.light(z.poly(K.star_pts(z.w / 2, z.h / 2, 0.75, 0.3, 4)), hot, 0.72, halo=0.6)))
        wrap = LEATHER if key == 'fire' else ramp('#0a1226', '#16244a', '#243c74', '#3e62a4', '#7ba0d6')

        def grip(w, h, f, wrap=wrap):
            z = s.pic(w, h, seed=66)
            c = ((z.y + z.x * 0.7) / 0.9) % 1
            z.fill(z.all, wrap, 0.40 + K.FACE_LIGHT[f] + 0.36 * np.sin(c * math.pi) - 0.2 * (c < 0.16), 0.35)
            return z
        s.box(key + 'grip', all=grip)
    for i in range(3):
        s.box(f'shard{i}', all=K.plate(ICE, 0.4, 0.62 + 0.1 * i, seed=67, line=0.2, amp=0.6))
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), FIRE, 3, t))
    star(s, ramp('#b4ecff', '#e8fcff', '#ffffff'))
    sling(s, LEATHER, GOLD, seed=68, boss=lambda p, x, y: None)

    def heart(p, x, y):
        p.relief(p.ell(8, 5.2, 1.55), GOLD, 0.6, 0.5, line=0.55)
        p.light(p.ell(8, 5.2, 0.95) & (p.x < 8), EMBER, 0.62, halo=0.4)
        p.light(p.ell(8, 5.2, 0.95) & (p.x >= 8), RIME, 0.5, halo=0.4)
    sling(s, LEATHER, GOLD, tex='strap2', right=False, seed=69, boss=heart)


# ───────────────────────────── a reaper's scythe with a captured soul ─────────────────────────────
SOUL = ramp('#043a44', '#077a86', '#12c0c4', '#5cf0e2', '#b8fff2', '#f2fffc')
BLACKSTEEL = ramp('#05060a', '#0d1018', '#181d29', '#28303f', '#3f4a5e', '#64738c', '#9fb0c6')
SICKLE = [(1.4, 7.6), (1.0, 4.6), (2.6, 2.0), (6.0, 0.4), (10.4, 0.2), (14.6, 1.6), (17.8, 4.4), (19.8, 8.2), (20.6, 12.6), (18.8, 9.8), (16.2, 7.4), (13.0, 6.0), (9.6, 5.6), (8.6, 7.4), (7.6, 5.8), (5.2, 6.6), (4.4, 8.4)]


def soulscythe():
    up = [bodypart((0, 0, 0), *slab('sickle', 21, 13, 0.8, SICKLE, (-3.4, -16.6, -0.4), behind=True))]
    pts = [(0.5, -13.4), (0.0, -8.0), (0.0, 0.0), (-0.3, 7.0), (0.5, 14.6)]
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        up.append(rod('body', (*a, 0), (*b, 0), 1.5, f'staff{i}', over=0.12))
    up += [bodypart((0, 0, 0), box((-1.15, -8.6, -1.1), (2.3, 1.1, 2.2), 'ring'), box((-1.1, -0.6, -1.05), (2.2, 1.0, 2.1), 'ring'), box((-1.3, 6.4, -1.05), (2.2, 1.0, 2.1), 'ring', 0.02)),
           # the skull that holds the blade
           bodypart((0.4, -12.6, 0), box((-2.2, -2.6, -1.9), (4.4, 3.8, 3.8), 'skull'), box((-1.5, 1.2, -1.6), (3.0, 1.3, 3.2), 'jaw')),
           spike('body', (0.4, -15.0, 0), 3.6, 1.4, 'horn', rot=(0, 0, 26)), spike('body', (0.5, 14.4, 0), 4.2, 1.5, 'horn', rot=(0, 0, 176))]
    lay, at = turned(0, 0, 36), (1.4, 6.0, 3.9)
    parts = laid(up, at, lay)
    parts += shine(parts[:1], 'sickle') + shine(parts, 'skull')
    # souls that will not stay in it
    for j, (x, y, k_) in enumerate(((0.4, -15.6, 0.62), (-7.0, -16.4, 0.5), (-12.6, -13.4, 0.46), (-16.4, -7.4, 0.4))):
        parts.append(flames('body', r4(*(at + lay @ np.array([x, y, 0.2]))), k_, round(j * 1.63, 2)))
    # a cage with one in it hangs from the staff
    hang = at + lay @ np.array([0, 7.4, 1.0])
    parts.append({'bone': 'body', 'pivot': list(r4(*hang)), 'anim': 'dangle', 'rate': 0.9, 'phase': 1.0, 'boxes': [box((-0.15, 0, -0.15), (0.3, 1.8, 0.3), 'chain'), box((-1.2, 1.7, -1.2), (2.4, 0.5, 2.4), 'lid'), box((-1.2, 4.6, -1.2), (2.4, 0.5, 2.4), 'lid'),
                  *[box((x, 2.2, z), (0.35, 2.4, 0.35), 'bar') for x in (-1.15, 0.8) for z in (-1.15, 0.8)]]})
    parts.append({'bone': 'body', 'pivot': list(r4(*hang)), 'anim': 'dangle', 'rate': 0.9, 'phase': 1.0, 'glow': True, 'boxes': [box((-0.75, 2.4, -0.75), (1.5, 2.0, 1.5), 'soul')]})
    parts.append(strap_part())
    return {'slot': 'back', 'name': 'Kosa dusz', 'nameEn': 'Soul scythe', 'density': 4, 'tall': True, 'frames': 6, 'fps': 7, 'parts': parts}


def paint_soulscythe(s, t):
    p = s.pic(21, 13, seed=81)
    m = shape_of('sickle', p)
    d = p.inside(m)
    p.relief(m, BLACKSTEEL, 0.46, 0.8, amp=0.5, line=0.55, drop=0, tex=(p.noise(1.6, 3, 3, sx=1.6) - 0.5) * 0.22)
    # the inner edge burns; a line of runes runs with the back of the blade
    inner = m & (d < 0.75) & (p.y > 0.4 + 0.022 * (p.x - 9) ** 2 + 2.6) & (p.x > 8.6)
    run = 0.5 + 0.5 * np.sin(math.tau * (t - p.x / 13))
    p.light(inner, SOUL, np.clip(0.95 - d * 0.7, 0, 1) * (0.62 + 0.38 * run), alpha=np.clip(1.15 - d * 0.7, 0, 1), halo=0.8)
    for i in range(7):
        x = 5.0 + i * 1.75
        y = 1.3 + 0.0245 * (x - 9.4) ** 2 + (0.5 if x < 9 else 0.35)
        beat = 0.50 + 0.42 * math.sin(math.tau * (t - i / 7))
        for yy, row in enumerate(RUNES[(i * 5 + 1) % 6]):
            for xx, ch in enumerate(row):
                if ch == '#':
                    p.light(p.rect(x + xx * 0.27, y + yy * 0.32, x + xx * 0.27 + 0.27, y + yy * 0.32 + 0.32) & m, SOUL, beat, halo=0.4)
    p.fill(p.edge(m) & (p.y < 3.4 + 0.02 * (p.x - 9) ** 2), BLACKSTEEL, 0.9, 0, 0.8)
    cutout(s, 'sickle', p)

    def staff(w, h, f):
        q = s.pic(w, h, seed=82)
        q.fill(q.all, BLACKSTEEL, 0.40 + K.FACE_LIGHT[f] + 0.30 * (q.noise(0.7, 2, 2, sy=5) - 0.5) + 0.16 * np.sin((q.y + q.x * 0.5) * 2.2), 0.4)
        return q
    for i in range(4):
        s.box(f'staff{i}', all=staff)
    s.box('ring', all=K.plate(BONE, 0.45, 0.62, seed=83, line=0.45, tex=0.12))
    for i in range(3):
        s.box(f'horn{i}', all=K.plate(BONE, 0.4, 0.52 + 0.1 * i, seed=84, line=0.4, sy=2.0))

    def skull(w, h, f):
        q = K.plate(BONE, 0.7, 0.62, seed=85, line=0.45, tex=0.14)(w, h, f)
        if f in ('front', 'back'):
            for x in (1.15, 3.25):
                q.put(q.ell(x, 2.05, 0.82, 0.78), '#07090c')
                q.light(q.ell(x, 2.15, 0.44), SOUL, 0.66 + 0.24 * math.sin(math.tau * t), halo=0.7)
            q.put(q.poly([(2.2, 2.6), (2.55, 3.35), (1.85, 3.35)]), '#07090c')
        elif sides(f):
            q.put(q.ell(1.9, 2.2, 0.7, 0.6), '#14100c')
        return q
    s.box('skull', all=skull)

    def jaw(w, h, f):
        q = K.plate(BONE, 0.35, 0.56, seed=86, line=0.4)(w, h, f)
        if sides(f):
            for x in np.arange(0.45, w, 0.52):
                q.put(q.rect(x - 0.13, 0, x + 0.13, h * 0.55), '#1a140e')
        return q
    s.box('jaw', all=jaw)
    iron = K.plate(BLACKSTEEL, 0.35, 0.6, seed=87, line=0.4)
    for k_ in ('chain', 'lid', 'bar'):
        s.box(k_, all=iron)
    s.box('soul', all=K.glowing(SOUL, v=0.72, t=t))
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), SOUL, 3, t))
    sling(s, ramp('#07070c', '#12131c', '#20222f', '#343848', '#525870', '#8088a2'), BONE, right=False, seed=88, thread='#5a627c')


# ───────────────────────────── a jetpack ─────────────────────────────
HULL = ramp('#5a6070', '#858da0', '#aeb6c6', '#d0d6e2', '#e8ecf3', '#f8fafd', '#ffffff')
ORANGE = ramp('#5a1804', '#93300a', '#cf5210', '#f57a1c', '#ffa648', '#ffd08c')
PLASMA = ramp('#0a2aa0', '#1c62f0', '#3aa4ff', '#8ad6ff', '#dcf6ff', '#ffffff')


def jetpack():
    parts = [bodypart((0, 0, 0), box((-3.6, 1.2, 2.4), (7.2, 8.6, 1.2), 'plate'), box((-1.5, 1.6, 3.4), (3.0, 7.4, 2.4), 'core'), box((-1.1, 9.0, 3.5), (2.2, 1.6, 1.8), 'pump'))]
    # the reactor in the middle: a ring of steel round a light that runs
    parts.append(bodypart((0, 4.4, 5.8), box((-1.25, -1.25, -0.2), (2.5, 2.5, 0.8), 'eye')))
    tank = [bodypart((3.6, 0, 5.1), box((-2.2, -0.4, -1.55), (4.4, 9.8, 3.1), 'tank'), box((-1.55, -0.45, -2.2), (3.1, 9.9, 4.4), 'tank'), box((-1.6, -1.5, -1.6), (3.2, 1.2, 3.2), 'dome'), box((-0.95, -2.2, -0.95), (1.9, 0.9, 1.9), 'tip'),
                     box((-2.35, 6.4, -1.7), (4.7, 0.9, 3.4), 'hoop'), box((-1.7, 6.35, -2.35), (3.4, 1.0, 4.7), 'hoop'), box((-2.35, 0.9, -1.7), (4.7, 0.6, 3.4), 'hoop'), box((-1.7, 0.85, -2.35), (3.4, 0.7, 4.7), 'hoop'),
                     box((-1.2, 9.4, -1.2), (2.4, 1.0, 2.4), 'neck'), box((-1.7, 10.2, -1.7), (3.4, 1.6, 3.4), 'nozzle')),
            bodypart((3.6, 0, 5.1), box((-1.35, 11.55, -1.35), (2.7, 0.4, 2.7), 'hot'), glow=True),
            # a swept fin and the lamp on it
            {**bodypart((5.7, 5.2, 5.1), *slab('fin', 4, 7.5, 0.7, [(0.0, 0.0), (1.6, 1.8), (3.2, 4.6), (4.0, 7.5), (2.2, 6.6), (0.0, 5.6)], (0, 0, -0.35))), 'rot': [0, -28, 0]},
            {**flames('body', (3.6, 11.6, 5.1), 1.0, 0.0, 'flame', (5, 9)), 'rot': [180, 0, 0]},
            {**flames('body', (3.6, 11.6, 5.1), 0.6, 1.3, 'flame', (5, 9)), 'rot': [180, 45, 0]}]
    for p in tank:
        parts += both(p)
    parts[-1]['phase'], parts[-3]['phase'] = 2.4, 3.6
    # hoses from the pump into the tanks, an aerial with a lamp
    for a, b in (((0.9, 9.8, 4.9), (2.4, 9.0, 6.6)), ((0.9, 2.6, 5.4), (2.2, 1.6, 6.9))):
        for q in (-1, 1):
            parts.append(rod('body', (a[0] * q, a[1], a[2]), (b[0] * q, b[1], b[2]), 0.7, 'hose', over=0.2))
    parts += [bodypart((-0.9, 1.6, 4.4), box((-0.15, -5.4, -0.15), (0.3, 5.4, 0.3), 'aerial')), bodypart((-0.9, -4.2, 4.4), box((-0.45, -0.45, -0.45), (0.9, 0.9, 0.9), 'lamp'), glow=True, anim='pulse')]
    parts.append(strap_part())
    parts += shine(parts, 'core', 'eye')
    return {'slot': 'back', 'name': 'Plecak odrzutowy', 'nameEn': 'Jetpack', 'density': 4, 'frames': 6, 'fps': 10, 'parts': parts}


def paint_jetpack(s, t):
    def tank(w, h, f):
        q = K.plate(HULL, 0.5, 0.56, seed=101, line=0.25, tex=0.05)(w, h, f)
        if sides(f):
            q.fill(q.rect(-1, 2.0, 99, 5.6), ORANGE, 0.60 + K.FACE_LIGHT[f] + 0.10 * (1 - q.x / w), 0.3)
            for y in (2.0, 5.35):
                q.put(q.rect(-1, y, 99, y + 0.25), '#2a2e38')
            # warning stripes at the foot, a seam, screws, a gleam all the way down
            hz = q.rect(-1, 7.4, 99, 8.6)
            q.fill(hz, ramp('#16181e', '#22252e'), 0.6)
            q.fill(hz & (((q.x + q.y) / 1.5) % 1 < 0.5), ramp('#c88a0a', '#f4bc2a', '#ffdf70'), 0.55 + K.FACE_LIGHT[f])
            K.rivets(q, [(0.6, 9.2), (w - 0.6, 9.2), (0.6, 1.6), (w - 0.6, 1.6)], IRON, 0.24)
            q.shade(q.rect(w * 0.20, 0.3, w * 0.20 + 0.28, 7.2), 1.6)
            q.shade(q.rect(w * 0.82, 0.3, 99, h), 0.86)
        return q
    s.box('tank', all=tank)
    s.box('dome', all=K.plate(ORANGE, 0.7, 0.62, seed=102, line=0.35))
    s.box('tip', all=K.plate(IRON, 0.45, 0.6, seed=103, line=0.4))
    steel = K.plate(IRON, 0.45, 0.52, seed=104, line=0.45, tex=0.10)
    for k_ in ('hoop', 'pump', 'neck'):
        s.box(k_, all=steel)
    s.box('plate', all=K.plate(IRON, 0.6, 0.40, seed=105, line=0.5))

    def nozzle(q, f):
        if sides(f):
            for x in np.arange(0.5, q.w, 0.75):
                q.put(q.rect(x, 0.45, x + 0.25, q.h - 0.3), '#08090c', 0.75)
        elif f == 'bottom':
            q.put(q.rect(0.35, 0.35, q.w - 0.35, q.h - 0.35), '#05060a')
    s.box('nozzle', all=K.plate(IRON, 0.5, 0.60, seed=106, line=0.5, then=nozzle))
    s.box('hot', all=K.glowing(PLASMA, v=0.66, t=t))

    def core(q, f):
        if f != 'back':
            return
        q.relief(q.rect(0.35, 4.6, 2.65, 7.0), IRON, 0.2, 0.3, amp=-0.4, line=0.5)
        for i in range(5):   # a gauge that fills and empties
            on = (t * 6 + i) % 6 < 3.6
            y = 6.5 - i * 0.42
            q.light(q.rect(0.7, y, 1.5, y + 0.25), ramp('#0c5a2c', '#26d06a', '#b0ffd0') if i < 3 else ORANGE, 0.8 if on else 0.2)
        for i, c in enumerate((RUBY, ORANGE, PLASMA)):
            q.light(q.rect(1.9, 5.0 + i * 0.62, 2.3, 5.4 + i * 0.62), c, 0.55 + 0.35 * math.sin(math.tau * (t + i / 3)))
    s.box('core', all=K.plate(HULL, 0.5, 0.40, seed=107, line=0.35, then=core))

    def eye(q, f):
        if f == 'back':
            r = np.hypot(q.x - 1.25, q.y - 1.25)
            a = np.arctan2(q.y - 1.25, q.x - 1.25)
            q.put(r < 0.95, '#061030')
            q.light(r < 0.9, PLASMA, np.clip(0.95 - r * 0.72 + 0.22 * np.cos(3 * a + math.tau * t), 0, 1), halo=0.6)
    s.box('eye', all=K.plate(IRON, 0.4, 0.66, seed=108, line=0.5, then=eye))
    p = s.pic(4, 7.5, seed=109)
    m = shape_of('fin', p)
    p.relief(m, HULL, 0.52, 0.45, line=0.45, drop=0)
    p.relief(m & (p.y > 1.5 + p.x * 1.05) & (p.x > 1.3), ORANGE, 0.62, 0.3, line=0.0, drop=0)
    cutout(s, 'fin', p)
    s.box('hose', all=lambda w, h, f: (lambda q: (q.fill(q.all, IRON, 0.34 + K.FACE_LIGHT[f] + 0.36 * ((q.y / 0.5) % 1 < 0.5)), q)[1])(s.pic(w, h, seed=110)))
    s.box('aerial', all=K.plate(IRON, 0.1, 0.6, seed=1))
    s.box('lamp', all=K.glowing(ramp('#a00810', '#f02a2a', '#ff8a7a', '#ffe4dc'), v=0.6))
    s.cross('flame', K.flame_pic(s.pic(5, 9, seed=8), PLASMA, 2, t, w=0.8))
    harness(s, ramp('#101218', '#1c2029', '#2c323f', '#3e4656', '#565f72', '#78839a'), ORANGE, seed=111, thread='#c06a20')


# ───────────────────────────── a guitar that has been on fire ─────────────────────────────
MAPLE = ramp('#1a0602', '#4a1204', '#8c280a', '#d05014', '#f28a28', '#ffc452', '#fff0a4')
IVORY = ramp('#8c8272', '#b8ae9c', '#dcd4c4', '#f2ece0', '#fffdf6')
GUITAR = [(4.6, 2.6), (3.4, 0.9), (2.0, 0.0), (0.9, 0.5), (1.4, 2.6), (2.0, 4.6), (1.6, 6.8), (0.3, 9.0), (0.2, 11.4), (1.6, 13.2), (4.4, 14.0), (7.2, 13.7), (10.0, 14.0), (12.2, 12.8), (12.9, 10.6), (12.0, 8.4), (10.6, 6.6), (10.9, 4.8), (12.0, 3.0), (12.0, 1.7), (10.6, 1.6), (9.0, 2.8), (8.2, 4.2), (5.2, 4.2)]
HEADSTOCK = [(1.0, 5.4), (0.7, 3.4), (0.0, 1.6), (0.6, 0.0), (2.0, 0.9), (3.6, 0.3), (4.6, 1.4), (3.7, 2.6), (3.0, 4.2), (2.8, 5.4)]


def backguitar():
    up = [bodypart((0, 0, 0), *slab('gbody', 13, 14, 1.7, GUITAR, (-6.6, -4.4, -0.85), behind=True)),
          bodypart((0, 0, 0), *slab('guard', 13, 14, 0.35, [(6.0, 3.9), (8.0, 3.9), (9.0, 5.4), (10.0, 7.6), (11.4, 9.6), (11.0, 11.6), (8.8, 12.2), (7.6, 10.4), (5.0, 10.2), (5.2, 6.0)], (-6.6, -4.4, 0.75), behind=True)),
          bodypart((0, 0, 0), box((-0.95, -15.2, -0.1), (1.9, 15.6, 0.7), 'neck'), box((-0.95, -15.2, 0.6), (1.9, 16.2, 0.55), 'frets')),
          bodypart((0, 0, 0), *slab('stock', 5, 5.5, 0.9, HEADSTOCK, (-1.9, -20.4, 0.0), behind=True)),
          bodypart((0, 0, 0), box((-1.35, 2.2, 1.05), (2.7, 1.0, 0.5), 'pickup'), box((-1.35, 4.3, 1.05), (2.7, 1.0, 0.5), 'pickup'), box((-1.5, 6.4, 0.95), (3.0, 1.2, 0.8), 'bridge'), box((-1.1, 0.5, 0.95), (2.2, 0.5, 0.45), 'nut')),
          bodypart((0, 0, 0), *[box((-x - 0.45, y, 1.05), (0.9, 0.9, 0.7), 'knob') for x, y in ((3.0, 4.4), (3.9, 6.2), (3.2, 7.6))]),
          bodypart((0, 0, 0), *[box((x, -19.0 + i * 1.25, 0.2), (0.9, 0.55, 0.55), 'peg') for i in range(3) for x in (1.7 - 0.25 * i, -2.9 + 0.25 * i)]),
          bodypart((0, 0, 0), box((-0.625, -15.4, 1.42), (1.25, 22.4, 0), 'strings'))]
    parts = laid(up, (-2.4, 8.4, 3.6), turned(0, 0, 33))
    parts.append(glint('body', r4(*(np.array([-2.4, 8.4, 3.6]) + turned(0, 0, 33) @ np.array([4.0, 6.4, 1.6]))), 0.7, 2.0, 0.7))
    parts.append(strap_part())
    return {'slot': 'back', 'name': 'Gitara na plecach', 'nameEn': 'Guitar on the back', 'density': 4, 'tall': True, 'parts': parts}


def paint_backguitar(s, t):
    p = s.pic(13, 14, seed=121)
    m = shape_of('gbody', p)
    d = p.inside(m)
    # a sunburst over flamed maple: gold in the middle, red, a black rim – and licks of flame painted over it
    grain = 0.07 * np.sin(p.y * 3.4 + 0.8 * np.sin(p.x * 0.9)) + 0.05 * (p.noise(1.2, 3, 2, sx=0.5, sy=3) - 0.5)
    p.relief(m, MAPLE, 0.10 + 0.27 * np.minimum(d, 3.2) + grain, 0.5, amp=0.34, line=0.7, drop=0)
    for i, (x, y, h, w, lean) in enumerate(((2.0, 13.6, 5.4, 1.9, 0.5), (4.4, 14.0, 6.6, 2.0, 0.2), (7.6, 14.0, 4.2, 1.8, -0.3), (10.6, 13.6, 5.6, 2.0, -0.5), (2.0, 4.6, 3.2, 1.0, 0.0), (11.4, 4.2, 2.4, 0.9, 0.2))):
        tongue_ = p.poly(spline([(x - w / 2, y), (x - w * 0.42, y - h * 0.4), (x + lean - w * 0.05, y - h * 0.68), (x + lean * 1.8, y - h), (x + lean + w * 0.18, y - h * 0.55), (x + w * 0.5, y - h * 0.3), (x + w / 2, y)])) & p.shrink(m, 1)
        p.fill(tongue_, MAPLE, 0.72 + 0.2 * (y - p.y) / h, 0.2)
        p._over(p.edge(tongue_), MAPLE[1], 0.75)
    p.shade(p.line([(2.4, 1.4), (3.4, 2.6), (3.2, 5.2)], 0.34) & m, 1.55)
    cutout(s, 'gbody', p, edge=K.plate(MAPLE, 0.3, 0.16, seed=122, line=0.4))
    q = s.pic(13, 14, seed=123)
    m = shape_of('guard', q)
    q.relief(m, NIGHT, 0.34, 0.25, amp=0.5, line=0.0, drop=0)
    q.fill(q.edge(m), IVORY, 0.8, 0)
    q.shade(q.poly([(8.6, 5), (9.6, 5), (7.0, 12), (6.0, 12)]) & q.shrink(m, 1), 1.18)
    cutout(s, 'guard', q)
    s.box('neck', all=K.plate(WOOD, 0.3, 0.7, seed=124, line=0.35, sy=5))

    def frets(w, h, f):
        z = s.pic(w, h, seed=125)
        z.fill(z.all, WOOD, 0.22 + K.FACE_LIGHT[f] + 0.12 * (z.noise(0.6, 2, 2, sy=6) - 0.5))
        if f in ('front', 'back'):
            y, step = 0.4, 1.32
            for i in range(17):
                z.fill(z.rect(-1, y, 9, y + 0.25), STEEL, 0.52, 0)
                if i in (2, 4, 6, 8, 11, 14):
                    z.fill(z.ell(w / 2, y + step / 2 + 0.1, 0.3), IVORY, 0.9, 0)
                y += step
                step *= 0.955
        return z
    s.box('frets', all=frets)
    q = s.pic(5, 5.5, seed=126)
    m = shape_of('stock', q)
    q.relief(m, NIGHT, 0.40, 0.35, amp=0.5, line=0.5, drop=0)
    q.relief(q.edge(m), GOLD, 0.62, 0.2, drop=0)
    q.fill(q.poly(K.star_pts(2.1, 2.5, 0.95, 0.42, 5)), GOLD, 0.72, 0)
    cutout(s, 'stock', q)
    s.box('peg', all=K.plate(IVORY, 0.25, 0.62, seed=127, line=0.4))
    s.box('nut', all=K.plate(IVORY, 0.2, 0.7, seed=1))

    def pickup(z, f):
        if f == 'back':
            for i in range(6):
                z.fill(z.ell(0.35 + i * 0.4, z.h / 2, 0.16), STEEL, 0.9, 0)
    s.box('pickup', all=K.plate(NIGHT, 0.25, 0.30, seed=128, line=0.4, then=pickup))
    s.box('bridge', all=K.plate(STEEL, 0.35, 0.62, seed=129, line=0.45, then=lambda z, f: [z.put(z.rect(0.35 + i * 0.42, 0.3, 0.6 + i * 0.42, 0.9), '#1a1e28') for i in range(6)] if f == 'back' else None))
    s.box('knob', all=K.plate(GOLD, 0.35, 0.6, seed=130, line=0.45))
    z = s.pic(1.25, 22.4, seed=131)
    for i in range(3):
        z.fill(z.rect(i * 0.5, 0, i * 0.5 + 0.25, 22.4), STEEL, 0.72 + 0.1 * (i == 1), 0)
    s.pane('strings', z)
    star(s, SPARK)
    sling(s, ramp('#0c0c12', '#1a1a24', '#2a2a38', '#3c3c50', '#56566e', '#7a7a96'), STEEL, right=False, seed=132, thread='#d04a1c')


# ───────────────────────────── a knight's shield ─────────────────────────────
ENAMEL = ramp('#050c2a', '#0a184c', '#112a78', '#1b45ac', '#3068d8', '#649af2', '#b0d0ff')
SHIELD = [(8.5, 1.2), (6.6, 0.3), (4.4, 0.9), (2.0, 1.0), (0.4, 0.0), (0.2, 3.0), (0.4, 7.0), (1.4, 11.0), (3.6, 14.6), (6.4, 17.2), (8.5, 18.6)]
CREST = [(8.5, 3.2), (5.4, 3.2), (5.0, 3.6), (4.6, 3.2), (3.9, 3.5), (3.9, 7.1), (4.6, 7.4), (5.0, 7.0), (5.4, 7.4), (7.5, 7.4), (7.5, 13.2), (7.0, 13.6), (7.0, 14.6), (8.5, 15.4)]


def backshield():
    whole = grid(wings_of(SHIELD, 17), 17, 19, 0.5)
    cut = lambda x0, x1: whole[:, round(x0 * 2):round(x1 * 2)]  # noqa: E731
    z = 3.8
    parts = [bodypart((0, 0, 0), *slab('mid', 8, 19, 1.1, None, (-4, -3.4, z - 1.1), behind=True, cells=cut(4.5, 12.5))),
             bodypart((4, -3.4, z), *slab('wingl', 4.5, 19, 1.0, None, (-4.5, 0, -1.0), behind=True, cells=cut(0, 4.5)), rot=[0, 19, 0]),
             bodypart((-4, -3.4, z), *slab('wingr', 4.5, 19, 1.0, None, (0, 0, -1.0), behind=True, cells=cut(12.5, 17)), rot=[0, -19, 0]),
             # the crest stands out: a hammer in gold, a stone in it
             bodypart((0, 0, 0), *slab('crest', 17, 19, 0.7, wings_of(CREST, 17), (-8.5, -3.4, z - 0.02), behind=True)),
             bodypart((0, 1.9, z + 0.6), box((-1.3, -1.3, -0.2), (2.6, 2.6, 0.6), 'set'), rot=[0, 0, 45]),
             bodypart((0, 1.9, z + 0.6), box((-0.85, -0.85, 0.0), (1.7, 1.7, 0.75), 'gem'), rot=[0, 0, 45], glow=True, anim='pulse')]
    for x, y, zz in ((7.6, -2.0, z - 1.4), (3.3, -2.0, z - 0.1), (7.4, 4.6, z - 1.4), (5.0, 10.4, z - 0.5)):
        parts += both(bodypart((x, y, zz), box((-0.65, -0.65, -0.3), (1.3, 1.3, 0.8), 'stud'), rot=[0, 19 if x > 4 else 0, 45]))
    parts.append(glint('body', (4.6, -0.6, z + 0.9), 0.9, 2.1, 0.8))
    parts.append(strap_part())
    return {'slot': 'back', 'name': 'Tarcza na plecach', 'nameEn': 'Shield on the back', 'density': 4, 'tall': True, 'parts': parts}


def paint_backshield(s, t):
    p = s.pic(17, 19, seed=141)
    m = np.kron(grid(wings_of(SHIELD, 17), 17, 19, 0.5), np.ones((2, 2), bool))
    d = p.inside(m)
    # the field: four quarters of enamel, blue and night, with a fine pattern under the glaze
    q4 = ((p.x < 8.5) == (p.y < 7.6))
    dia = np.abs(((p.x * 0.5 + p.y * 0.5) % 1.4) - 0.7) + np.abs(((p.x * 0.5 - p.y * 0.5) % 1.4) - 0.7)
    val = 0.46 + 0.05 * np.where(dia < 0.42, 1, -0.4) - 0.012 * (p.y - 8) + 0.10 * (1 - np.abs(p.x - 6) / 9)
    p.fill(m, ENAMEL, val, 0.05)
    p.fill(m & ~q4, CRIMSON, val - 0.04, 0.05)
    sh = m & (np.abs((p.x * 0.86 + p.y * 0.5) - 6.2) < 0.75)
    p.shade(sh, 1.16)
    p.shade(m & (np.abs((p.x * 0.86 + p.y * 0.5) - 7.8) < 0.25), 1.16)
    # a band of gold along both arms of the cross, a thick rim of steel with rivets, a gold line inside it
    for band in (p.rect(8.0, 0, 9.0, 19), p.rect(0, 7.1, 17, 8.1)):
        p.relief(band & m, GOLD, 0.56, 0.4, amp=0.45, line=0.45, drop=0.5)
    p.relief(m & (d < 1.75) & (d > 1.2), GOLD, 0.60, 0.25, line=0.0, drop=0.5)
    p.relief(m & (d < 1.3), STEEL, 0.56, 0.6, amp=0.55, line=0.5, drop=0.4, tex=(p.noise(1.3, 4, 3) - 0.5) * 0.14)
    ys, xs = np.nonzero(np.abs(d - 0.65) < 0.13)
    done = []
    for y, x in sorted(zip(p.y[ys, xs], p.x[ys, xs]), key=lambda c: math.atan2(c[0] - 8, c[1] - 8.5)):
        if all(math.hypot(x - a, y - b) > 2.1 for a, b in done):
            done.append((x, y))
    K.rivets(p, done, GOLD, 0.32)
    dents = np.random.RandomState(6)
    for i in range(9):
        x, y, a = dents.uniform(2, 15), dents.uniform(2, 14), dents.uniform(-0.9, 0.9)
        p.fill(p.line([(x, y), (x + 1.2 * math.cos(a), y + 1.2 * math.sin(a))], 0.16) & m, STEEL, 0.75, 0, 0.55)
    inner = s.pic(17, 19, seed=143)
    inner.fill(inner.all, WOOD, 0.42 + 0.2 * (inner.noise(0.9, 3, 3, sy=6) - 0.5) - 0.2 * (inner.x % 2.1 < 0.25))
    for key, x0, w in (('mid', 4.5, 8), ('wingl', 0, 4.5), ('wingr', 12.5, 4.5)):
        cutout(s, key, bit(p, x0, 0, w, 19), bit(inner, x0, 0, w, 19), edge=K.plate(STEEL, 0.3, 0.52, seed=144, line=0.3))
    q = s.pic(17, 19, seed=145)
    m = shape_of('crest', q)
    q.relief(m, GOLD, 0.62, 0.5, amp=0.55, line=0.6, drop=0, tex=(q.noise(1.8, 3, 2) - 0.5) * 0.14, dither=0.1)
    for sg in (-1, 1):
        q.relief(q.rect(8.5 + sg * 3.55 - 0.42, 3.9, 8.5 + sg * 3.55 + 0.42, 6.8), GOLD, 0.40, 0.3, amp=-0.4, line=0.35, drop=0)
    for y in (9.0, 10.4, 11.8):
        q.relief(q.poly([(7.6, y), (9.4, y - 0.7), (9.4, y - 0.1), (7.6, y + 0.6)]) & m, GOLD, 0.34, 0.2, line=0.3, drop=0)
    cutout(s, 'crest', q)
    s.box('set', all=K.plate(GOLD, 0.4, 0.62, seed=146, line=0.5))
    s.box('gem', all=gem(ramp('#04285c', '#0c5cb8', '#2a9cf4', '#86d4ff', '#e4f8ff'), 0.5, lit_=True))
    s.box('stud', all=K.plate(GOLD, 0.4, 0.62, seed=147, line=0.5))
    star(s, SPARK)
    harness(s, LEATHER, GOLD, seed=148)


# ───────────────────────────── a samurai's banner that waves ─────────────────────────────
FLAG = (0, 3.0, 6.0, 9.0)


def banner():
    # (the game lifts a wing's root by 7° – so much the whole banner leans, cloth and pole alike)
    m = turned(0, 0, -7)
    foot = np.array([5.2, 9.0, 4.6])
    at = lambda x, y, z=0.0: r4(*(foot + m @ np.array([x, y, z])))  # noqa: E731
    parts = [rod('body', at(0, 1.4), at(0, -12.0), 1.0, 'pole'), rod('body', at(0, -12.0), at(0, -25.4), 1.0, 'pole'),
             bodypart((0, 0, 0), box((-4.2, 3.4, 2.36), (8.4, 4.6, 0.9), 'plate')),
             *laid([bodypart((0, 0, 0), box((-1.25, -4.6, -1.3), (2.5, 4.6, 2.6), 'holder'), box((-1.45, -5.0, -1.5), (2.9, 0.9, 3.0), 'ring'), box((-1.45, -0.5, -1.5), (2.9, 0.9, 3.0), 'ring'))], foot, m)]
    # the head of the pole: a ball, a blade, a tassel
    parts += laid([bodypart((0, -25.4, 0), box((-0.8, -0.9, -0.8), (1.6, 1.4, 1.6), 'ball'), box((-1.4, -1.6, -0.45), (2.8, 0.8, 0.9), 'ball'), *slab('blade', 4, 5.5, 0.7, wings_of([(2.0, 0.0), (2.8, 1.8), (3.4, 3.4), (2.9, 4.4), (2.5, 5.5), (2.0, 5.5)], 4), (-2, -6.9, -0.35), behind=True))], foot, m)
    parts.append({'bone': 'body', 'pivot': list(at(-0.6, -25.8, 0.6)), 'anim': 'dangle', 'rate': 1.4, 'boxes': [box((-0.5, 0, -0.3), (1.0, 0.8, 0.6), 'ball'), box((-0.65, 0.7, -0.3), (1.3, 3.0, 0.6), 'tassel')]})
    # the cloth: three strips, each hangs on the one before it and trails behind, like a wing
    first, x0, y0 = len(parts), 0.45, -24.2
    root = np.array(at(x0, y0))
    for i in range(3):
        parts.append({'bone': 'body', 'pivot': list(r4(root[0] + FLAG[i], root[1], root[2])), 'anim': 'foldL' if i else 'flapL', **({'parent': first + i - 1, 'phase': i} if i else {}),
                      'boxes': [box((0, 0, 0), (FLAG[i + 1] - FLAG[i], 18, 0), f'cloth{i}')]})
    parts += laid([bodypart((0, 0, 0), *[box((-0.75, y0 + 0.2 + i * 4.1, -0.75), (1.6, 0.6, 1.5), 'ring') for i in range(5)])], foot, m)
    parts.append(strap_part())
    return {'slot': 'back', 'name': 'Sztandar samuraja', 'nameEn': 'Samurai banner', 'density': 4, 'tall': True, 'parts': parts,
            'wing': {'rest': 22, 'spread': 60, 'idle': 13, 'beat': 16, 'tempo': 0.9, 'lag': 1.15, 'curl': 1.5, 'lift': 0.05, 'shape': 0, 'shiver': 0.6, 'tuck': 6}}


def paint_banner(s, t):
    p = s.pic(9, 18, seed=161)
    out = [(0, 0), (9, 0), (9, 14.6), (8.4, 15.6), (7.6, 14.9), (6.9, 16.9), (5.9, 15.8), (5.0, 18), (4.0, 16.0), (3.0, 17.4), (2.0, 15.8), (1.0, 16.8), (0, 15.4)]
    m = p.poly(out)
    K.cloth(p, m, CRIMSON, 0.50, 3, folds=0.10)
    p.shade(m & (((p.x + 0.12 * p.y) % 3.1) < 0.7), 0.84)
    dark = m & (p.rect(-1, 1.5, 10, 2.9) | p.rect(-1, 12.4, 10, 13.8))
    K.cloth(p, dark, NIGHT, 0.42, 4, folds=0.12)
    for y in (1.25, 2.9, 12.15, 13.8):
        p.relief(p.rect(-1, y, 10, y + 0.35) & m, GOLD, 0.62, 0.2, drop=0.4)
    p.relief(p.edge(m, 1) & (p.y < 14.6) & (p.x > 8), GOLD, 0.62, 0.2, drop=0)
    # the crest: a golden ring, in it a mountain, a moon and two waves
    cx, cy = 4.6, 7.6
    d = np.hypot(p.x - cx, p.y - cy)
    p.fill(d < 3.6, NIGHT, 0.30, 0.3)
    p.relief((d < 3.75) & (d > 3.1), GOLD, 0.60, 0.4, line=0.5, drop=0.5)
    inside = d < 2.95
    p.fill(p.ell(cx + 1.0, cy - 1.3, 0.85) & inside, IVORY, 0.72, 0)
    peak = p.poly([(cx - 3.2, cy + 1.6), (cx - 0.7, cy - 1.9), (cx + 0.1, cy - 0.7), (cx + 0.8, cy - 1.3), (cx + 3.2, cy + 1.6)]) & inside
    p.relief(peak, CRIMSON, 0.52, 0.4, line=0.5, drop=0.4)
    p.fill(p.poly([(cx - 1.4, cy - 0.9), (cx - 0.7, cy - 1.9), (cx + 0.05, cy - 0.75), (cx - 0.35, cy - 0.45), (cx - 0.75, cy - 0.85), (cx - 1.1, cy - 0.4)]) & inside, IVORY, 0.8, 0)
    for i, y in enumerate((1.4, 2.3)):
        w = inside & (p.y > cy + y + 0.35 * np.sin((p.x - cx) * 2.6 + i * 1.6))
        p.fill(w, GOLD, 0.62 - 0.22 * i, 0)
        p.fill(w & (p.y < cy + y + 0.35 + 0.35 * np.sin((p.x - cx) * 2.6 + i * 1.6)), GOLD, 0.86, 0)
    # three little petals above and below it
    for x in (2.3, 4.6, 6.9):
        p.fill(p.poly([(x, 1.65), (x + 0.75, 2.2), (x, 2.75), (x - 0.75, 2.2)]), GOLD, 0.72, 0)
        p.fill(p.poly([(x, 12.55), (x + 0.75, 13.1), (x, 13.65), (x - 0.75, 13.1)]), GOLD, 0.72, 0)
    p._over(p.edge(m) & (p.y > 14.4), CRIMSON[0], 0.7)
    s.wing('cloth', p, FLAG)

    def pole(w, h, f):
        q = s.pic(w, h, seed=162)
        q.fill(q.all, NIGHT, 0.40 + K.FACE_LIGHT[f] + 0.36 * (np.abs(q.x / w - 0.3) < 0.14), 0.3)
        q.fill((q.y % 4.1) < 0.35, GOLD, 0.55, 0)
        return q
    s.box('pole', all=pole)
    gold = K.plate(GOLD, 0.4, 0.58, seed=163, line=0.45)
    s.box('ring', all=gold)
    s.box('ball', all=gold)
    s.box('holder', all=K.plate(LACQUER, 0.5, 0.42, seed=164, line=0.5))
    s.box('plate', all=K.plate(NIGHT, 0.5, 0.46, seed=165, line=0.5, then=lambda q, f: (K.frame(q, GOLD, 0.4), K.rivets(q, [(1.0, 1.0), (q.w - 1.0, 1.0), (1.0, q.h - 1.0), (q.w - 1.0, q.h - 1.0)], GOLD, 0.3)) if f == 'back' else None))
    q = s.pic(4, 5.5, seed=166)
    m = shape_of('blade', q)
    K.shard(q, [(2, 0), (2.8, 1.8), (3.5, 3.4), (2.9, 4.4), (2.5, 5.5), (1.5, 5.5), (1.1, 4.4), (0.5, 3.4), (1.2, 1.8)], GOLD, ((2, 0), (2, 5.5)), v=0.62, drop=0)
    q.fill(m & (q.a < 0.5), GOLD, 0.5)
    cutout(s, 'blade', q)

    def tassel(w, h, f):
        q = s.pic(w, h, seed=31)
        q.fill(q.all, SILK, 0.50 + K.FACE_LIGHT[f] + 0.22 * np.sin(q.x * 9.5) - 0.12 * q.y / h, 0.4)
        q.cut((q.y > h - 0.55) & (np.sin(q.x * 9.5) < 0))
        return q
    s.box('tassel', all=tassel, top=K.plate(SILK, 0.3, 0.5))
    harness(s, NIGHT, GOLD, seed=167, thread='#c23030')


# ───────────────────────────── a rucksack for a long way ─────────────────────────────
CANVAS = ramp('#1a2412', '#2b3a1c', '#40532a', '#596f3b', '#768d51', '#9bb073', '#c8d6a2')
WOOL = ramp('#4a1410', '#7a241a', '#ac3a28', '#d45a3c', '#ee8a62', '#ffc49c')
CANDLE = ramp('#8a3a06', '#d8780e', '#ffb02c', '#ffdc70', '#fff6cc')


def backpack():
    parts = [bodypart((0, 0, 0), box((-4.0, 1.6, 2.4), (8.0, 9.6, 4.4), 'bag'), box((-4.3, 0.8, 2.36), (8.6, 4.4, 5.0), 'flap'), box((-2.7, 6.3, 6.7), (5.4, 4.2, 1.6), 'pocket'), box((-2.9, 5.7, 6.65), (5.8, 1.7, 2.0), 'pocketflap'),
                      box((-5.6, 5.8, 3.0), (1.8, 4.6, 3.0), 'side'), box((3.8, 5.8, 3.0), (1.8, 4.6, 3.0), 'side')),
             # a rolled blanket on top, held by two belts
             bodypart((0, -1.3, 4.7), box((-5.0, -1.75, -1.125), (10.0, 3.5, 2.25), 'roll'), box((-5.0, -1.125, -1.75), (10.0, 2.25, 3.5), 'roll'), box((-3.5, -1.9, -1.3), (1.0, 3.8, 2.6), 'belt'), box((-3.5, -1.3, -1.9), (1.0, 2.6, 3.8), 'belt'),
                      box((2.5, -1.9, -1.3), (1.0, 3.8, 2.6), 'belt'), box((2.5, -1.3, -1.9), (1.0, 2.6, 3.8), 'belt')),
             # two belts with buckles down the flap
             bodypart((0, 0, 0), *[box((x - 0.55, 1.2, 7.2), (1.1, 5.4, 0.5), 'tongue') for x in (-2.4, 2.4)], *[box((x - 0.85, 4.1, 7.4), (1.7, 1.5, 0.6), 'buckle') for x in (-2.4, 2.4)])]
    # a map rolled up in the left pocket, a bottle in the right one (as one sees them from behind)
    parts += [bodypart((4.7, 6.2, 4.4), box((-0.75, -5.75, -0.75), (1.5, 6.0, 1.5), 'map'), box((-0.8, -3.4, -0.8), (1.6, 0.7, 1.6), 'ribbon'), rot=[4, 0, 9]),
              bodypart((-4.7, 6.2, 4.5), box((-0.95, -2.6, -0.95), (1.9, 3.0, 1.9), 'flask'), box((-0.5, -3.7, -0.5), (1.0, 1.2, 1.0), 'cork'))]
    # a lantern that swings beside it, a pick behind the straps
    parts += [bodypart((-4.3, 2.0, 6.0), box((-2.6, -0.2, -0.3), (2.8, 0.5, 0.6), 'hook')),
              {'bone': 'body', 'pivot': [-6.5, 2.2, 6.0], 'anim': 'dangle', 'rate': 1.2, 'phase': 0.8, 'boxes': [box((-0.2, 0, -0.2), (0.4, 1.0, 0.4), 'iron'), box((-0.8, 0.9, -0.8), (1.6, 0.6, 1.6), 'iron'), box((-1.3, 1.4, -1.3), (2.6, 0.6, 2.6), 'iron'), box((-1.3, 4.6, -1.3), (2.6, 0.7, 2.6), 'iron'),
                                                                                                         *[box((x, 1.9, z), (0.4, 2.8, 0.4), 'iron') for x in (-1.25, 0.85) for z in (-1.25, 0.85)]]},
              {'bone': 'body', 'pivot': [-6.5, 2.2, 6.0], 'anim': 'dangle', 'rate': 1.2, 'phase': 0.8, 'glow': True, 'boxes': [box((-0.85, 2.0, -0.85), (1.7, 2.6, 1.7), 'light')]}]
    parts += laid([bodypart((0, 0, 0), *[box((-0.5, y, -0.5), (1.0, 5.0, 1.0), 'handle') for y in (-9.0, -4.0, 1.0)], *slab('pick', 10, 4, 0.9, [(0.0, 3.2), (1.4, 1.2), (3.6, 0.2), (6.4, 0.2), (8.6, 1.2), (10.0, 3.2), (9.6, 3.6), (7.6, 2.4), (6.0, 2.2), (6.0, 3.2), (4.0, 3.2), (4.0, 2.2), (2.4, 2.4), (0.4, 3.6)], (-5, -10.6, -0.45), behind=True))], (2.6, 4.0, 3.0), turned(0, 0, 24))
    parts.append(strap_part())
    return {'slot': 'back', 'name': 'Plecak', 'nameEn': 'Backpack', 'density': 4, 'tall': True, 'parts': parts}


def paint_backpack(s, t):
    def canvas(v, seed, seam=True):
        def fn(w, h, f):
            q = s.pic(w, h, seed=seed)
            K.cloth(q, q.all, CANVAS, v + K.FACE_LIGHT[f], seed, twill=0.07, folds=0.16)
            if sides(f):
                q.shade(q.rect(-1, h - 0.8, 99, h), 0.72)
            q._over(q.edge_all(), CANVAS[0], 0.5)
            if seam and w > 2 and h > 2:
                K.stitches(q, [(0.55, 0.55), (w - 0.55, 0.55), (w - 0.55, h - 0.55), (0.55, h - 0.55), (0.55, 0.55)], '#93a062', 0.95, 0.5)
            return q
        return fn
    s.box('bag', all=canvas(0.46, 181))
    s.box('flap', all=canvas(0.60, 182))
    s.box('pocket', all=canvas(0.52, 183))
    s.box('side', all=canvas(0.44, 184))
    lth = lambda v, seed, then=None: (lambda w, h, f: (lambda q: (K.hide(q, q.all, LEATHER, v + K.FACE_LIGHT[f], seed, bevel=0.4), then and then(q, f), q)[2])(s.pic(w, h, seed=seed)))  # noqa: E731
    s.box('pocketflap', all=lth(0.58, 185, lambda q, f: (K.stitches(q, [(0.45, q.h - 0.5), (q.w - 0.45, q.h - 0.5)], '#e0b678', 0.8, 0.42), q.relief(q.ell(q.w / 2, q.h - 0.75, 0.42), GOLD, 0.66, 0.35, line=0.4)) if f == 'back' else None))
    for k_ in ('belt', 'tongue'):
        s.box(k_, all=lth(0.46, 186))
    s.box('buckle', all=K.plate(GOLD, 0.35, 0.62, seed=187, line=0.5, then=lambda q, f: q.put(q.rect(0.5, 0.45, q.w - 0.5, q.h - 0.45), '#2a1608') and q.relief(q.rect(q.w / 2 - 0.15, 0.2, q.w / 2 + 0.15, q.h - 0.2), GOLD, 0.75, 0.2) if f == 'back' else None))

    def roll(w, h, f):
        q = s.pic(w, h, seed=188)
        if f in ('left', 'right'):   # the end of the roll: a spiral
            r = np.hypot(q.x - w / 2, q.y - h / 2)
            a = np.arctan2(q.y - h / 2, q.x - w / 2)
            q.fill(q.all, WOOL, 0.55 + 0.34 * np.sin((r * 1.35 - a / math.tau) * math.tau), 0.3)
            return q
        K.cloth(q, q.all, WOOL, 0.56 + K.FACE_LIGHT[f], 189, twill=0.12, folds=0.14)
        for x in (0.9, 5.4 - 0.45, w - 1.8):
            q.fill(q.rect(x, -1, x + 0.9, 99), IVORY, 0.62 + K.FACE_LIGHT[f], 0.4)
            q.fill(q.rect(x + 0.3, -1, x + 0.6, 99), WOOL, 0.18, 0.2)
        return q
    s.box('roll', all=roll)
    s.box('map', all=lambda w, h, f: (lambda q: (q.fill(q.all, IVORY, 0.60 + K.FACE_LIGHT[f] + 0.16 * (q.noise(0.8, 2, 2) - 0.5), 0.4), q.put(np.abs(np.hypot(q.x - w / 2, q.y - h / 2) - 0.35) < 0.14, '#8a6a3a') if not sides(f) else q.fill(q.line([(0.2, 1.0), (w - 0.2, 1.9)], 0.18), CRIMSON, 0.5, 0), q)[2])(s.pic(w, h, seed=190)))
    s.box('ribbon', all=K.plate(CRIMSON, 0.25, 0.6, seed=191, line=0.4))
    s.box('flask', all=K.plate(AZURE, 0.5, 0.42, seed=192, line=0.4, amp=0.7, then=lambda q, f: q.shade(q.rect(0.45, 0.4, 0.75, q.h - 0.8), 1.7) if sides(f) else None))
    s.box('cork', all=K.plate(WOOD, 0.3, 0.75, seed=193, line=0.35))
    for k_ in ('iron', 'hook'):
        s.box(k_, all=K.plate(IRON, 0.35, 0.55, seed=194, line=0.4))
    s.box('light', all=K.glowing(CANDLE, v=0.72))
    s.box('handle', all=K.plate(WOOD, 0.3, 0.60, seed=195, line=0.35, sy=6))
    q = s.pic(10, 4, seed=196)
    m = shape_of('pick', q)
    q.relief(m, STEEL, 0.52, 0.45, amp=0.5, line=0.5, drop=0, tex=(q.noise(0.9, 3, 2) - 0.5) * 0.2)
    q.fill(q.edge(m) & ((q.x < 2) | (q.x > 8)), STEEL, 0.92, 0)
    cutout(s, 'pick', q)
    harness(s, LEATHER, GOLD, seed=197)


# ───────────────────────────── a quiver, and the bow that goes with it ─────────────────────────────
PLUMES = (ramp('#5a0a10', '#96161c', '#d2302c', '#f4685a', '#ffb8a4'), ramp('#7a8094', '#a8b0c4', '#d2d8e6', '#f2f5fb', '#ffffff'), ramp('#0a3c6a', '#1468ac', '#2c9ce6', '#78c8fa', '#cceeff'))
ARROWS = ((-1.1, 0.35, 5.4, 0, -4), (0.05, -0.45, 6.6, 1, 1), (1.15, 0.4, 5.0, 2, 5), (-0.55, 0.9, 4.2, 1, -7), (0.7, 0.95, 4.6, 0, 6))


def quiver():
    up = [bodypart((0, 0, 0), *[box((-1.875, y, -1.375), (3.75, 6.75, 2.75), f'case{i}') for i, y in enumerate((-6.0, 0.75))], *[box((-1.375, y, -1.875), (2.75, 6.75, 3.75), f'case{i}') for i, y in enumerate((-6.0, 0.75))], box((-2.15, -6.6, -1.6), (4.3, 1.8, 3.2), 'rim'), box((-1.6, -6.65, -2.15), (3.2, 1.9, 4.3), 'rim'),
                   box((-2.1, 1.6, -1.55), (4.2, 1.1, 3.1), 'rim'), box((-1.55, 1.55, -2.1), (3.1, 1.2, 4.2), 'rim'), box((-2.1, 6.8, -1.55), (4.2, 1.6, 3.1), 'foot'), box((-1.5, 6.9, -2.0), (3.0, 1.9, 4.0), 'foot'))]
    for i, (x, z, ln, c, deg) in enumerate(ARROWS):
        up.append(bodypart((x, -6.0, z), box((-0.22, -ln, -0.22), (0.44, ln, 0.44), 'shaft'), box((-1.0, -ln - 0.6, 0), (2.0, 3.6, 0), f'vane{c}'), box((0, -ln - 0.6, -1.0), (0, 3.6, 2.0), f'vane{c}side'), box((-0.3, -ln - 1.0, -0.3), (0.6, 0.6, 0.6), 'nock'), rot=[0, 0, deg]))
    lay, at = turned(0, 0, -30), (-1.6, 5.2, 5.2)
    parts = laid(up, at, lay)
    # the bow lies the other way, under it: two limbs that curve twice, a grip, a string
    bow = []
    half = [(0.0, -1.4), (0.9, -4.0), (0.9, -7.0), (-0.4, -10.0), (-1.7, -12.0), (-1.5, -13.8)]
    for q in (1, -1):
        for i, ((x, y), (x2, y2)) in enumerate(zip(half, half[1:])):
            bow.append(rod('body', (x, y * q, 0), (x2, y2 * q, 0), (1.5, 1.35, 1.2, 1.0, 0.8)[i], f'limb{i}', 0.9, over=0.14))
    bow += [bodypart((0, 0, 0), box((-0.75, -1.7, -0.65), (1.5, 3.4, 1.3), 'grip'), box((-0.95, -2.2, -0.75), (1.9, 0.7, 1.5), 'rim'), box((-0.95, 1.5, -0.75), (1.9, 0.7, 1.5), 'rim')),
            bodypart((0, 0, 0), box((-1.7, -13.2, -0.1), (0.25, 26.4, 0.25), 'string'))]
    parts += laid(bow, (0.4, 4.6, 3.1), turned(0, 0, 38))
    # a feather and two beads on a cord at the rim
    tie = np.array(at) + lay @ np.array([1.9, -5.0, 1.4])
    parts.append({'bone': 'body', 'pivot': list(r4(*tie)), 'anim': 'dangle', 'rate': 1.2, 'phase': 0.6, 'boxes': [box((-0.15, 0, -0.15), (0.3, 1.8, 0.3), 'string'), box((-0.5, 1.5, -0.5), (1.0, 1.0, 1.0), 'bead'), box((-0.9, 2.4, 0), (1.8, 4.0, 0), 'plume')]})
    parts.append(strap_part())
    return {'slot': 'back', 'name': 'Kołczan', 'nameEn': 'Quiver', 'density': 4, 'tall': True, 'parts': parts}


def paint_quiver(s, t):
    def case(w, h0, f):
        h = 13.5
        q = s.pic(w, h if sides(f) else h0, seed=201)
        leather(q, q.all, LEATHER, 0.44 + K.FACE_LIGHT[f], 201, bevel=0.5, line=0.4)
        if f == 'back':
            # tooled into it: a spray of leaves, each lit from above, on a golden stalk; three golden lines below the band
            c = w / 2
            q.fill(q.line([(c, 2.0), (c, 7.2)], 0.24), GOLD, 0.6, 0)
            for i in range(3):
                for g in (-1, 1):
                    y = 3.0 + i * 1.5
                    leaf = q.poly([(c, y + 0.9), (c + g * 0.3, y), (c + g * 1.1, y - 0.7), (c + g * 0.95, y + 0.4), (c + g * 0.4, y + 0.95)])
                    q.fill(leaf, GOLD, 0.62 if g < 0 else 0.44, 0)
            for y in (9.6, 10.9, 12.2):
                q.fill(q.line([(0.3, y - 0.5), (c, y + 0.3), (w - 0.3, y - 0.5)], 0.24), GOLD, 0.5, 0)
        return q
    for i in (0, 1):   # (one picture, two lengths)
        s.box(f'case{i}', all=lambda w, h, f, i=i: bit(case(w, h, f), 0, i * 6.75, w, h) if sides(f) else case(w, h, f))

    def rim(q, f):
        if sides(f):
            for x in np.arange(0.55, q.w, 1.05):
                q.relief(q.ell(x, q.h / 2, 0.3), GOLD, 0.72, 0.28, line=0.4, drop=0.5)
        else:
            q.put(q.rect(0.45, 0.45, q.w - 0.45, q.h - 0.45), '#120a05') if f == 'top' and q.w > 2 else None
    s.box('rim', all=K.plate(GOLD, 0.35, 0.50, seed=202, line=0.45, then=rim))
    s.box('foot', all=K.plate(GOLD, 0.5, 0.54, seed=203, line=0.45))
    s.box('shaft', all=K.plate(WOOD, 0.15, 0.72, seed=204))
    s.box('nock', all=K.plate(GOLD, 0.2, 0.62, seed=205, line=0.3))
    for i, mat in enumerate(PLUMES):
        q = s.pic(2, 3.6, seed=206 + i)
        for g in (-1, 1):
            m = q.poly([(1, 0.2), (1 + g * 0.55, 0.0), (1 + g * 0.98, 0.7), (1 + g * 0.98, 2.4), (1 + g * 0.3, 3.5), (1, 3.5)])
            q.fill(m, mat, 0.62 + g * -0.1 + 0.16 * np.sin((q.y + np.abs(q.x - 1) * 0.9) * 8), 0.2)
            q.fill(m & (np.abs(q.y - 1.0) < 0.2), PLUMES[(i + 1) % 3], 0.5, 0)
        q._over(q.edge(q.a > 0), mat[0], 0.5)
        s.cross(f'vane{i}', q)
    for i in range(5):
        s.box(f'limb{i}', all=K.plate(WOOD if i < 4 else BONE, 0.35, 0.56, seed=209 + i, line=0.45, sy=5, then=lambda q, f, i=i: q.relief(q.rect(-1, 0.1, 9, 0.6), GOLD, 0.6, 0.2, line=0.3) if i in (1, 3) and sides(f) else None))
    s.box('grip', all=K.plate(LEATHER, 0.35, 0.44, seed=214, line=0.4, then=lambda q, f: [q.fill(q.rect(-1, y, 9, y + 0.25), LEATHER, 0.1, 0) for y in np.arange(0.4, 3.4, 0.6)] and None))
    s.box('string', all=K.plate(IVORY, 0.1, 0.7, seed=1))
    s.box('bead', all=K.plate(ramp('#0a4a52', '#128a90', '#34c8c4', '#9af4e6'), 0.4, 0.6, seed=215, line=0.4))
    q = s.pic(1.8, 4.0, seed=216)
    K.feather(q, (0.9, 0.1), (0.95, 3.9), 1.7, PLUMES[1], v0=0.8, v1=0.35, line=0.6, shaft='#6a6f80', drop=0)
    q.fill((q.a > 0) & (q.y > 3.0), PLUMES[0], 0.4, 0.3)
    s.pane('plume', q)
    sling(s, LEATHER, GOLD, seed=217)


# ───────────────────────────── a dragon's egg in a cage of claws ─────────────────────────────
SCALES = ramp('#12072e', '#2a1262', '#4a2298', '#7038cc', '#985cf0', '#c496ff', '#eedcff')
WARM = ramp('#5a0a30', '#c01a4a', '#ff4a5a', '#ff9a5e', '#ffd890', '#fff6d8')
EGG = ((-5.6, 1.1, 2.4), (-4.6, 1.4, 4.2), (-3.3, 1.9, 5.8), (-1.5, 3.4, 7.0), (1.8, 1.7, 6.2), (3.4, 1.2, 4.6))  # where a tier begins, how high, how wide


def only_light(p):
    """What shines on a picture, alone."""
    out = K.Pic(p.w, p.h, p.k)
    out.rgb, out.a, out.g = p.g[..., :3].copy(), p.g[..., 3] / 255, p.g.copy()
    return out


def dragonegg():
    cx, cy, cz = 0, 4.4, 6.7
    egg = []
    for i, (y, h, w) in enumerate(EGG):
        egg += [box(r4(-w / 2, y, -w * 0.36), r4(w, h, w * 0.72), f'egg{i}a'), box(r4(-w * 0.36, y - 0.01, -w / 2), r4(w * 0.72, h + 0.02, w), f'egg{i}b')]
    parts = [bodypart((cx, cy, cz), *egg)]
    parts.append({**bodypart((cx, cy, cz), *[box(r4(-w * 0.36, y, w / 2 + 0.05), r4(w * 0.72, h, 0), f'crack{i}') for i, (y, h, w) in enumerate(EGG)]), 'glow': True})
    # the foot it stands in, and what fastens it to the back
    parts.append(bodypart((cx, cy, cz), box((-3.4, 4.3, -2.5), (6.8, 1.5, 5.0), 'foot'), box((-2.5, 4.25, -3.4), (5.0, 1.6, 6.8), 'foot'), box((-1.7, 5.7, -1.7), (3.4, 1.2, 3.4), 'foot2'), box((-0.8, 6.8, -0.8), (1.6, 1.0, 1.6), 'foot2')))
    parts.append(bodypart((0, 0, 0), box((-2.9, 1.2, 2.36), (5.8, 8.4, 0.9), 'plate'), box((-1.4, 8.2, 3.0), (2.8, 1.6, 1.8), 'arm')))
    # four golden claws that hold it, each of four joints, their points over its top; between them one sees all of it
    line = [(3.0, 4.8), (4.75, 2.0), (4.75, -1.8), (3.3, -5.0), (1.9, -6.7)]
    for i, deg in enumerate((56, -56, 128, -128)):
        a = math.radians(deg)
        flat = 0.80 if i > 1 else 1.0
        at = lambda r, y, a=a, flat=flat: (cx + math.sin(a) * r, cy + y, cz + math.cos(a) * r * flat)  # noqa: E731
        for j, ((r, y), (r2, y2)) in enumerate(zip(line, line[1:])):
            parts.append(rod('body', at(r, y), at(r2, y2), (1.15, 1.05, 0.95, 0.65)[j], f'claw{j}', over=0.12))
        if i < 2:
            parts.append(bodypart(r4(*at(4.85, 0.0)), box((-0.75, -0.75, -0.75), (1.5, 1.5, 1.5), 'knuckle'), rot=[45, deg, 0]))
    # little fires in the foot, sparks that rise
    for i, (x, z, k_) in enumerate(((-2.7, 2.7, 0.5), (2.8, 2.6, 0.46))):
        parts.append(flames('body', (cx + x, cy + 4.5, cz + z), k_, round(i * 1.9, 2)))
    # a chain at each side with a charm
    for q in (-1, 1):
        parts.append({'bone': 'body', 'pivot': [q * 3.4, cy + 5.4, cz + 1.0], 'anim': 'dangle', 'rate': 1.2, 'phase': 1.0 + q, 'boxes': [box((-0.35, 0, -0.12), (0.7, 0.9, 0.24), 'link'), box((-0.12, 0.7, -0.35), (0.24, 0.9, 0.7), 'link'), box((-0.35, 1.4, -0.12), (0.7, 0.9, 0.24), 'link'), box((-0.6, 2.2, -0.35), (1.2, 1.5, 0.7), 'charm')]})
    parts.append(strap_part())
    return {'slot': 'back', 'name': 'Smocze jajo', 'nameEn': 'Dragon egg', 'density': 4, 'tall': True, 'frames': 6, 'fps': 6, 'parts': parts}


def paint_dragonegg(s, t):
    beat = 0.5 + 0.5 * math.sin(math.tau * t)
    for i, (y0, h, w) in enumerate(EGG):
        def tier(ww, hh, f, i=i, y0=y0):
            q = s.pic(ww, hh, seed=221 + i + (3 if f in ('left', 'right') else 0))
            r = q.w / 2
            if not sides(f):
                q.fill(q.all, SCALES, (0.72 if f == 'top' else 0.12) - 0.16 * np.hypot(q.x - r, q.y - q.h / 2) / r, 0.4)
                return q
            # great scales that lie over one another; the light comes from above
            yy = (q.y + y0 + 6) / 1.5
            row = np.floor(yy)
            u = ((q.x - r) / 2.0 + 0.5 * (row % 2)) % 1 - 0.5
            deep = yy - row
            tip = np.hypot(u * 1.15, deep * 0.80)
            v = 0.74 - (q.y + y0 + 5.6) / 10.4 * 0.36 - 0.20 * ((q.x - r * 0.8) / r) ** 2 + (0.0 if f == 'back' else -0.05)
            q.fill(q.all, SCALES, np.where(tip > 0.66, v - 0.34, v + 0.16 * (1 - deep) - 0.05), 0.25)
            q.fill((tip < 0.66) & (tip > 0.54) & (deep > 0.2) & (u < 0.05), SCALES, v + 0.26, 0)
            if f != 'back' or w < 3:
                return q
            # it is cracked: something alive in it shines through
            y = q.y + y0
            way = -0.2 + 1.0 * np.sin(y * 0.95 + 0.6) + 0.42 * np.sin(y * 2.7)
            c = np.abs(q.x - r - way)
            wide = 0.52 - 0.055 * np.abs(y + 1.5)
            arm1 = np.abs((q.x - r) - (0.9 + (y + 2.6) * -1.3)) * 0.62
            arm2 = np.abs((q.x - r) - (-0.6 + (y - 0.4) * 1.2)) * 0.62
            hot = (c < wide) | ((arm1 < 0.17) & (q.x > r) & (y < -1.2) & (y > -4.4)) | ((arm2 < 0.17) & (q.x < r) & (y < 0.6) & (y > -2.0))
            q.put(q.grow(hot, 1) & ~hot, '#1a0630', 0.8)
            q.light(hot, WARM, 0.42 + 0.40 * beat + 0.45 * np.clip(0.5 - c / np.maximum(wide, 0.1), -0.4, 0.5) + 0.10 * np.sin(math.tau * (t + y / 7)), halo=0.9)
            return q
        s.box(f'egg{i}a', all=tier)
        s.box(f'egg{i}b', all=tier)
        s.box(f'crack{i}', back=lambda ww, hh, f: only_light(tier(ww, hh, 'back')))
    dark = lambda v, seed: K.plate(IRON, 0.45, v, seed=seed, line=0.45, tex=0.12)  # noqa: E731
    for j in range(4):
        s.box(f'claw{j}', all=K.plate(GOLD, 0.45, 0.50 + 0.05 * j, seed=231 + j, line=0.5, tex=0.08))
    s.box('knuckle', all=gem(WARM, 0.44))

    def foot(q, f):
        if sides(f):
            q.relief(q.rect(-1, 0, 99, 0.4), GOLD, 0.62, 0.2, drop=0.4)
            for x in np.arange(0.8, q.w, 1.3):
                q.relief(q.ell(x, 0.95, 0.3), GOLD, 0.7, 0.28, line=0.4)
    s.box('foot', all=K.plate(IRON, 0.45, 0.48, seed=236, line=0.5, then=foot))
    s.box('foot2', all=dark(0.44, 237))
    s.box('arm', all=dark(0.44, 238))
    s.box('plate', all=K.plate(LEATHER, 0.5, 0.40, seed=239, line=0.5))
    s.box('link', all=K.plate(GOLD, 0.2, 0.58, seed=240, line=0.4))
    s.box('charm', all=gem(WARM, 0.46))
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), FIRE, 3, t))
    harness(s, ramp('#120b1c', '#221534', '#362250', '#503670', '#72529a', '#9c7cc4'), GOLD, seed=241, thread='#ff9a5e')


# ───────────────────────────── an aquarium one carries about ─────────────────────────────
SEA = ramp('#04304a', '#07577e', '#0f86b4', '#2cb6dc', '#7fe0f4', '#d8faff', '#ffffff')
BRASS = ramp('#2c1606', '#5a3110', '#91591c', '#c28734', '#e4b45c', '#f9dc98', '#fff6da')
CORAL = ramp('#5c0f2c', '#a01e44', '#e23c5c', '#ff7a7a', '#ffb8a6', '#ffe9de')
WEED = ramp('#06301c', '#0c5a30', '#1c8c46', '#46c064', '#98ea8e')
CLOWN = ramp('#8a2404', '#d84a08', '#ff7c1a', '#ffa648', '#ffd690')
TANG = ramp('#08186a', '#1234b0', '#2a62ec', '#66a0ff', '#c0dcff')


def aquarium():
    # x −4.6…4.6, y 0.6…9.4, z 2.5…8.7
    parts = [bodypart((0, 0, 0), box((-4.9, 8.6, 2.42), (9.8, 2.0, 6.5), 'base'), box((-4.9, -0.4, 2.42), (9.8, 1.2, 6.5), 'lid'), box((-3.0, -1.2, 3.8), (6.0, 0.9, 3.6), 'lamp'),
                      *[box((x, 0.7, z), (0.7, 8.0, 0.7), 'post') for x in (-4.75, 4.05) for z in (2.5, 8.1)],
                      box((-4.2, 7.4, 2.9), (8.4, 1.3, 5.5), 'sand'))]
    parts.append(bodypart((0, 0, 0), box((-3.6, 0.82, 3.6), (7.2, 0.2, 4.0), 'tube'), glow=True))
    # on the bottom: a castle, coral, a shell; weeds that sway
    parts.append(bodypart((-2.2, 7.5, 6.2), box((-1.5, -2.6, -1.0), (3.0, 2.7, 2.0), 'keep'), box((-1.8, -3.9, -0.9), (1.4, 4.0, 1.4), 'tower'), box((-2.0, -4.4, -1.1), (1.8, 0.6, 1.8), 'crown'), box((0.5, -3.3, -0.6), (1.2, 3.4, 1.2), 'tower'), box((0.3, -3.8, -0.8), (1.6, 0.6, 1.6), 'crown')))
    for x, z, a, k_ in ((2.9, 6.9, 20, 1.0), (1.0, 7.5, -30, 0.6)):
        parts.append({**bodypart((x, 7.6, z), box((-1.9, -3.6, 0), (3.8, 3.6, 0), 'coral'), box((0, -3.6, -1.9), (0, 3.6, 3.8), 'coralside'), rot=[0, a, 0]), 'scale': k_})
    for i, (x, z, h) in enumerate(((3.9, 5.0, 5.4), (3.0, 4.2, 4.2), (-3.7, 7.7, 4.6), (0.4, 4.4, 5.0))):
        parts.append({'bone': 'body', 'pivot': [x, 7.6, z], 'anim': 'dangle', 'rate': 1.5, 'phase': round(i * 1.7, 2), 'boxes': [box((-0.6, -h, 0), (1.2, h, 0), f'weed{i % 2}'), box((0, -h, -0.6), (0, h, 1.2), f'weed{i % 2}side')]})
    # three fish that swim their rounds, each at its own height and pace
    for i, (y, r, rate, ph, k_) in enumerate(((3.0, 1.75, 2.1, 0.0, 'clown'), (5.0, 1.55, -1.7, 2.0, 'tang'), (2.0, 1.2, -2.6, 4.2, 'gold'))):
        side = -1 if rate > 0 else 1   # (it swims forwards)
        parts.append({'bone': 'body', 'pivot': [0.5, y, 5.6], 'anim': 'spin', 'rate': rate, 'phase': ph, 'boxes': [box((r - 0.45, -0.75, -1.1), (0.9, 1.5, 2.2), k_), box((r - 0.15, -1.3, -0.5), (0.3, 0.6, 1.1), k_ + 'fin'), box((r - 0.15, -0.8, 1.0 if side < 0 else -2.1), (0.3, 1.6, 1.1), k_ + 'tail')]})
    for i, (x, y, z, k_) in enumerate(((2.0, 3.0, 7.2, 0.16), (2.3, 4.6, 7.0, 0.12), (1.8, 6.0, 7.3, 0.1), (-3.2, 2.2, 4.4, 0.13))):
        parts.append({'bone': 'body', 'pivot': [x, y, z], 'scale': k_, 'anim': 'float', 'rate': 1.4, 'phase': round(i * 1.9, 2), 'glow': True, 'boxes': [box((-3.5, -3.5, 0), (7, 7, 0), 'bubble')]})
    parts.append(bodypart((0, 0, 0), box((-4.55, 0.7, 2.6), (9.1, 8.0, 6.05), 'glass'), clear=True))
    # the pump: a dial, a pipe, a tap
    parts.append(bodypart((0, 0, 0), box((-1.5, 8.9, 8.8), (3.0, 1.4, 0.6), 'panel'), box((4.8, 6.4, 3.4), (0.9, 3.4, 0.9), 'pipe'), box((4.8, -0.2, 3.4), (0.9, 6.7, 0.9), 'pipe', -0.12)))
    parts.append(strap_part())
    return {'slot': 'back', 'name': 'Akwarium na plecach', 'nameEn': 'Aquarium on the back', 'density': 4, 'tall': True, 'parts': parts}


def paint_aquarium(s, t):
    def base(q, f):
        if sides(f):
            K.frame(q, BRASS, 0.4, 0.66)
            K.rivets(q, [(0.75, q.h / 2), (q.w - 0.75, q.h / 2)], BRASS, 0.32)
    s.box('base', all=K.plate(BRASS, 0.45, 0.46, seed=251, line=0.5, then=base))
    s.box('lid', all=K.plate(BRASS, 0.45, 0.52, seed=252, line=0.5, then=lambda q, f: [q.put(q.rect(1.2, y, q.w - 1.2, y + 0.28), '#241204', 0.8) for y in (1.3, 5.0)] and None if f == 'top' else None))
    s.box('lamp', all=K.plate(BRASS, 0.5, 0.58, seed=253, line=0.45))
    s.box('post', all=K.plate(BRASS, 0.3, 0.60, seed=254, line=0.45))
    s.box('pipe', all=K.plate(BRASS, 0.35, 0.50, seed=255, line=0.45, then=lambda q, f: [q.relief(q.rect(-1, y, 9, y + 0.5), BRASS, 0.72, 0.2, line=0.35) for y in (0.3, 2.6, 5.4) if y < q.h - 0.5] and None if sides(f) else None))
    s.box('tube', all=lambda w, h, f: (lambda q: q.light(q.all, ramp('#bff4ff', '#eaffff', '#ffffff'), 0.7))(s.pic(w, h, seed=1)))

    def sand(w, h, f):
        q = s.pic(w, h, seed=256)
        q.fill(q.all, ramp('#7a5a34', '#a98350', '#d2ae74', '#eed6a2', '#fff2cc'), 0.60 + K.FACE_LIGHT[f] + 0.4 * (q.noise(0.7, 3, 3) - 0.5), 0.5)
        r = np.random.RandomState(4)
        for i in range(round(w * h * 0.5)):
            x, y = r.uniform(0, w), r.uniform(0, h)
            q.fill(q.ell(x, y, 0.2), (CORAL, SEA, IVORY)[i % 3], 0.6, 0)
        return q
    s.box('sand', all=sand)

    def stone(q, f):
        if not sides(f):
            return
        for j in range(int(q.h / 0.75) + 1):
            q.put(q.rect(-1, j * 0.75, 9, j * 0.75 + 0.25), '#5c4c60', 0.55)
        q.put(q.ell(q.w / 2, q.h - 0.55, min(0.7, q.w * 0.26), 0.9) | q.rect(q.w / 2 - min(0.7, q.w * 0.26), q.h - 0.55, q.w / 2 + min(0.7, q.w * 0.26), 99) if q.w > 1.6 else q.ell(q.w / 2, q.h * 0.36, 0.26, 0.45), '#181024')
    tower = ramp('#5c4c60', '#86728a', '#b09ab2', '#d6c4d4', '#f4eaf0')
    for k_ in ('keep', 'tower'):
        s.box(k_, all=K.plate(tower, 0.35, 0.58, seed=257, line=0.35, then=stone))
    s.box('crown', all=K.plate(tower, 0.3, 0.66, seed=258, line=0.4, then=lambda q, f: [q.put(q.rect(x, -1, x + 0.25, 0.3), '#5c4c60') for x in np.arange(0.3, q.w, 0.6)] and None if sides(f) else None))
    q = s.pic(3.8, 3.6, seed=259)
    for pts, w0, w1 in (([(1.9, 3.7), (1.9, 2.4), (1.2, 1.5), (0.9, 0.4)], 0.8, 0.42), ([(1.9, 2.6), (2.6, 1.7), (2.7, 0.5)], 0.7, 0.42), ([(1.3, 1.7), (0.4, 1.4)], 0.5, 0.36), ([(2.6, 1.8), (3.4, 1.3)], 0.5, 0.36), ([(1.9, 2.4), (1.9, 0.8)], 0.5, 0.34)):
        q.relief(q.line(pts, w0, w1), CORAL, 0.60, 0.3, line=0.45, drop=0.3)
    s.cross('coral', q)
    for i in range(2):
        for key, h in ((f'weed{i}', None),):
            def weed(w, hh, f, i=i):
                z = s.pic(w, hh, seed=260 + i)
                if min(w, hh) < 0.1:
                    return z
                y = 1 - z.y / hh
                x = w / 2 + 0.24 * np.sin(y * 9 + i * 2)
                z.fill(np.abs(z.x - x) < 0.42 * (1.05 - y) + 0.10, WEED, 0.36 + 0.5 * y + 0.12 * (z.x > x), 0.3)
                return z
            s.box(key, front=weed, back=weed)
            s.box(key + 'side', left=weed, right=weed)

    def fish(mat, bands, eye='#0a0a14'):
        def fn(w, h, f):
            z = s.pic(w, h, seed=262)
            z.fill(z.all, mat, 0.62 + K.FACE_LIGHT[f] - 0.14 * z.y / h, 0.3)
            if f in ('left', 'right'):
                for c in (0.55, 1.35):
                    z.fill(np.abs(z.x - w / 2 - (c - 0.95)) < 0.16, bands, 0.85, 0)
            return z
        return fn
    for k_, mat, bands in (('clown', CLOWN, IVORY), ('tang', TANG, GOLD), ('gold', GOLD, CLOWN)):
        way = -1 if k_ == 'clown' else 1

        def head(w, h, f, mat=mat, bands=bands, way=way):
            z = fish(mat, bands)(w, h, f)
            # its eye: in front, on both flanks (a flank's picture runs towards the front on the right side, away from it on the left)
            if f in ('left', 'right'):
                ahead = (f == 'right') == (way < 0)
                x = w - 0.45 if ahead else 0.45
                z.fill(z.ell(x, 0.55, 0.3), IVORY, 0.95, 0)
                z.put(z.rect(x - 0.13, 0.42, x + 0.13, 0.68), '#0a0a14')
            return z
        s.box(k_, all=head)
        s.box(k_ + 'fin', all=K.plate(mat, 0.15, 0.40, seed=263))
        s.box(k_ + 'tail', all=K.plate(mat, 0.2, 0.48, seed=264, line=0.3))

    def glass(w, h, f):
        z = s.pic(w, h, seed=265)
        if f in ('top', 'bottom'):
            return z
        z.fill(z.all, SEA, 0.50 - 0.16 * z.y / h, 0.2, 0.26)
        z.fill(z.y < 0.7, SEA, 0.92, 0, 0.18)
        z.fill(np.abs(z.y - 0.8 - 0.14 * np.sin(z.x * 2.1)) < 0.15, SEA, 0.98, 0, 0.8)
        for x, ww in ((w * 0.14, 0.9), (w * 0.14 + 1.5, 0.35), (w * 0.72, 0.6)):
            z._over(z.poly([(x + 1.6, 1.2), (x + ww + 1.6, 1.2), (x + ww - 0.6, h - 1.0), (x - 0.6, h - 1.0)]), np.array([236, 253, 255.]), 0.20)
        return z
    s.box('glass', all=glass)

    def panel(q, f):
        if f == 'back':
            q.relief(q.ell(0.75, 0.7, 0.5), IVORY, 0.8, 0.2, line=0.5)
            q.put(q.line([(0.75, 0.7), (1.0, 0.4)], 0.2), '#a01818')
            for i, c in enumerate(((94, 240, 140), (255, 190, 70))):
                q.put(q.rect(1.6 + i * 0.6, 0.5, 1.95 + i * 0.6, 0.9), np.array(c, float))
    s.box('panel', all=K.plate(IRON, 0.3, 0.5, seed=266, line=0.45, then=panel))
    b = s.pic(7, 7, seed=267)
    d = np.hypot(b.x - 3.5, b.y - 3.5)
    b.light(d < 3.2, SEA, 0.7, alpha=0.25)
    b.light((d < 3.3) & (d > 2.4), SEA, 0.86, alpha=0.9)
    b.light(b.ell(2.6, 2.4, 0.8), SEA, 0.98)
    s.pane('bubble', b)
    harness(s, ramp('#0a1e30', '#12344e', '#1d4f72', '#30719a', '#5b9cc2', '#a0cce4'), BRASS, seed=268, thread='#d8f4ff')


# ───────────────────────────── the face ─────────────────────────────
def worn(*boxes, at=(0, 0, 0), **more):
    """A piece of a mask that stands out: gone under a helmet."""
    return part('head', at, *boxes, hide='head', **more)


def onhead(p):
    return {**p, 'bone': 'head', 'hide': 'head'}


def cords(x=0.55, y=-4.6, tex='cord', lengths=(6.4, 5.2), wide=1.0):
    """The knot behind the head and the two ends of the cord that swing from it."""
    parts = [part('head', (0, y, 4.75), box((-0.95, -0.95, -0.2), (1.9, 1.9, 1.3), tex + 'knot'))]
    for i, (q, ln) in enumerate(zip((1, -1), lengths)):
        parts.append({'bone': 'head', 'pivot': [q * x, y + 0.6, 5.3], 'anim': 'dangle', 'rate': 1.0 + 0.2 * i, 'phase': i * 1.6, 'rot': [12, 0, -q * 12], 'boxes': [box((-wide / 2, 0, -0.15), (wide, ln, 0.3), f'{tex}{i}'), box((-wide / 2 - 0.1, ln - 0.1, -0.3), (wide + 0.2, 0.7, 0.6), tex + 'tip'), box((-wide / 2 - 0.05, ln + 0.5, -0.25), (wide + 0.1, 1.7, 0.5), tex + 'tassel')]})
    return parts


def paint_cords(s, mat, metal=GOLD, tex='cord', seed=300):
    s.box(tex + 'knot', all=K.plate(mat, 0.45, 0.55, seed=seed, line=0.5, then=lambda q, f: q.relief(q.ell(q.w / 2, q.h / 2, 0.4), mat, 0.75, 0.35, line=0.4)))
    s.box(tex + 'tip', all=K.plate(metal, 0.25, 0.6, seed=seed + 1, line=0.4))

    def twist(w, h, f):
        q = s.pic(w, h, seed=seed + 2)
        c = ((q.x * 0.55 + q.y) / 0.7) % 1
        q.fill(q.all, mat, 0.40 + K.FACE_LIGHT[f] + 0.34 * np.sin(c * math.pi) - 0.24 * (c < 0.16), 0.3)
        return q
    for i in (0, 1):
        s.box(f'{tex}{i}', all=twist)

    def tassel(w, h, f):
        q = s.pic(w, h, seed=seed + 3)
        q.fill(q.all, mat, 0.52 + K.FACE_LIGHT[f] + 0.2 * np.sin(q.x * 9.5) - 0.12 * q.y / h, 0.3)
        q.cut((q.y > h - 0.5) & (np.sin(q.x * 9.5) < 0))
        return q
    s.box(tex + 'tassel', all=tassel)


def band(tex='band', y=-5.4, high=1.4, grow=0.55):
    return part('head', (0, 0, 0), box((-4, y, -4), (8, high, 8), tex, grow))


def paint_band(s, mat, metal=GOLD, tex='band', high=1.4, seed=310, open_=True):
    b = s.pic(32, high, wrap=True, seed=seed)
    leather(b, b.rect(-1, 0, 33, high), mat, 0.5, seed)
    for x in (2, 6, 18, 22, 26, 30):
        b.relief(b.ell(x, high / 2, 0.36), metal, 0.7, 0.32, line=0.45)
    if open_:
        b.cut(b.rect(8.0, -1, 16.0, 9))
    s.box(tex, ring=b)


HAIR = ramp('#4c4a58', '#7c7b8c', '#a9aabb', '#d0d2de', '#ecedf4', '#ffffff')
ONI = [(5, 0.2), (2.6, 0.0), (0.8, 1.2), (0.2, 3.4), (0.5, 5.6), (1.2, 7.4), (2.0, 9.0), (3.4, 10.0), (5, 10.2)]
MANE = [(9, 1.6), (7.6, 0.2), (7.0, 2.0), (5.2, 0.4), (5.0, 2.6), (2.8, 1.6), (3.2, 4.0), (0.8, 3.8), (2.2, 6.0), (0.0, 6.8), (2.0, 8.2), (0.2, 9.8), (2.6, 10.2), (1.2, 12.4), (3.4, 12.0), (3.0, 14.0), (5.0, 12.6), (5.6, 13.6), (9, 12.0)]


def onimask():
    parts = [part('head', (0, 0, 0), *slab('oni', 10, 10.5, 0.55, wings_of(ONI, 10), (-5, -9.4, -5.05))),
             part('head', (0, 0, 0), *slab('mane', 18, 14.5, 0.7, wings_of(MANE, 18), (-9, -13.0, -4.35), holes=[[(5.2, 5.4), (12.8, 5.4), (12.8, 14.5), (5.2, 14.5)]]), hide='head'),
             worn(box((-1.0, -5.4, -7.0), (2.0, 2.4, 2.2), 'nose'), box((-1.7, -3.7, -6.7), (3.4, 1.0, 1.8), 'nostril'), box((-3.2, -2.5, -6.0), (6.4, 2.0, 1.1), 'mouth'), box((-2.0, -0.7, -6.3), (4.0, 1.2, 1.5), 'chin'),
                  box((-0.8, -8.6, -5.8), (1.6, 1.8, 0.9), 'crest'))]
    for p in ({**worn(box((-0.4, -0.75, -0.7), (3.9, 1.5, 1.5), 'brow'), at=(0.8, -5.9, -5.6)), 'rot': [0, 0, -20]}, {**worn(box((-1.2, -1.0, -0.5), (2.4, 2.0, 1.1), 'cheek'), at=(3.2, -3.2, -5.4)), 'rot': [0, -18, 14]}):
        parts += both(p)
    # horns: out, up and in again, a ring of gold at the root
    line = [(2.6, -8.0, -5.2), (4.6, -9.8, -5.5), (5.8, -12.2, -5.4), (5.6, -14.6, -5.0), (4.6, -16.6, -4.4)]
    for q in (1, -1):
        for j, (a, b) in enumerate(zip(line, line[1:])):
            parts.append(onhead(rod('head', (a[0] * q, *a[1:]), (b[0] * q, *b[1:]), (2.0, 1.65, 1.2, 0.7)[j], f'horn{j}', over=0.15)))
        parts.append(onhead(rod('head', (2.45 * q, -7.85, -5.2), (3.2 * q, -8.5, -5.3), 2.5, 'ring')))
        # tusks: two up from the lower jaw, two small ones down
        parts += [onhead(spike('head', (q * 2.55, -0.9, -6.4), 3.4, 1.05, 'tusk', rot=(8, 0, q * 14))), onhead(spike('head', (q * 1.35, -2.2, -6.3), 1.5, 0.7, 'tusk', rot=(180, 0, 0), steps=2))]
    parts.append(band())
    parts += cords()
    parts += shine(parts[:1], 'oni')
    return {'slot': 'face', 'name': 'Maska oni', 'nameEn': 'Oni mask', 'density': 4, 'parts': parts}


def paint_onimask(s, t):
    lac = ramp('#22040a', '#4a0810', '#7e0f18', '#b81c22', '#e23c32', '#ff7a60', '#ffd0b8')
    p = s.pic(10, 10.5, seed=301)
    m = shape_of('oni', p)
    p.relief(m, lac, 0.54, 1.0, amp=0.4, line=0.6, drop=0)
    for q in (-1, 1):
        X = lambda x: 5 + q * x  # noqa: E731, B023
        # furrows, gold round a black eye, the eye itself
        for pts in ([(X(0.5), 1.2), (X(1.8), 2.0), (X(3.6), 1.6)], [(X(0.5), 2.0), (X(1.6), 2.7), (X(2.6), 2.6)], [(X(4.2), 6.0), (X(3.4), 7.4), (X(2.6), 8.6)], [(X(3.6), 6.0), (X(2.9), 7.0)]):
            p.fill(p.line(pts, 0.32, 0.2) & m, lac, 0.16, 0)
            p.fill(p.line([(x, y + 0.27) for x, y in pts], 0.2, 0.16) & m, lac, 0.82, 0)
        eye = p.poly([(X(0.7), 5.3), (X(1.5), 4.2), (X(3.6), 3.6), (X(3.4), 4.9), (X(2.2), 5.7)])
        p.relief(p.grow(eye, 2) & m, GOLD, 0.62, 0.35, line=0.5)
        p.put(eye, '#0c0204')
        p.light(eye & (np.hypot(p.x - X(2.1), (p.y - 4.7) * 1.2) < 0.85), EMBER, 0.95 - 0.55 * np.hypot(p.x - X(2.1), (p.y - 4.7) * 1.2), halo=0.7)
        p.put(p.rect(X(2.1) - 0.13, 4.2, X(2.1) + 0.13, 5.2) & eye, '#1c0402')
    cutout(s, 'oni', p)
    h = s.pic(18, 14.5, seed=302)
    m = shape_of('mane', h)
    ang, r = np.arctan2(h.y - 7.6, h.x - 9), np.hypot(h.x - 9, h.y - 7.6)
    lock = np.sin(ang * 21 + 0.9 * np.sin(r * 0.9)) * 0.5 + 0.5
    h.fill(m, HAIR, 0.34 + 0.07 * (r - 4) + 0.30 * lock, 0.35)
    h._over(h.edge(m), HAIR[0], 0.55)
    cutout(s, 'mane', h)
    red = lambda v, seed, then=None: K.plate(lac, 0.6, v, seed=seed, line=0.45, tex=0.06, then=then)  # noqa: E731
    s.box('nose', all=red(0.56, 303))
    s.box('nostril', all=red(0.50, 304, lambda q, f: [q.put(q.ell(x, 0.62, 0.36, 0.26), '#1a0306') for x in (0.85, 2.55)] and None if f == 'front' else None))
    s.box('cheek', all=red(0.60, 305))
    s.box('chin', all=red(0.52, 306, lambda q, f: q.relief(q.poly([(1.4, 1.2), (2.0, 0.1), (2.6, 1.2)]), GOLD, 0.62, 0.25, line=0.4) if f == 'front' else None))
    s.box('brow', all=K.plate(GOLD, 0.5, 0.58, seed=307, line=0.5, tex=0.10))

    def mouth(q, f):
        if f == 'front':
            q.put(q.rect(0.35, 0.3, q.w - 0.35, q.h - 0.3), '#16030a')
            for x in np.arange(0.5, q.w - 0.8, 0.9):
                q.relief(q.rect(x, 0.35, x + 0.75, 0.95), GOLD, 0.72, 0.2, line=0.35, drop=0)
                q.relief(q.rect(x + 0.2, 1.1, x + 0.95, 1.65), GOLD, 0.62, 0.2, line=0.35, drop=0)
    s.box('mouth', all=red(0.46, 308, mouth))
    s.box('crest', all=K.plate(GOLD, 0.4, 0.62, seed=309, line=0.5, then=lambda q, f: q.light(q.ell(q.w / 2, q.h / 2, 0.42, 0.6), RUBY, 0.6) if f == 'front' else None))
    for j in range(4):
        s.box(f'horn{j}', all=K.plate(BONE, 0.45, 0.42 + 0.12 * j, seed=311 + j, line=0.45, tex=0.10, then=lambda q, f: [q.fill(q.rect(-1, y, 9, y + 0.25), BONE, 0.22, 0, 0.7) for y in np.arange(0.7, q.h, 0.95)] and None if sides(f) else None))
    s.box('ring', all=K.plate(GOLD, 0.45, 0.6, seed=315, line=0.5))
    for i in range(3):
        s.box(f'tusk{i}', all=K.plate(IVORY if i < 2 else GOLD, 0.35, 0.62 + 0.06 * i, seed=316, line=0.45))
    paint_band(s, CRIMSON)
    paint_cords(s, SILK)


# ───────────────────────────── a ninja's mask ─────────────────────────────
SHADOW = ramp('#06070d', '#0e1019', '#191c2a', '#272b3e', '#383e58', '#505877', '#7680a4')


def ninjamask():
    parts = [part('head', (0, 0, 0), box((-4, -2.3, -4), (8, 2.0, 8), 'cloth', 0.6)),
             part('head', (0, 0, 0), box((-4, -7.2, -4), (8, 2.4, 8), 'wrap', 0.62)),
             # a plate over the brow, a half mask of steel over the mouth
             worn(*slab('brow', 8, 3.5, 0.8, [(0.4, 0.2), (7.6, 0.2), (8, 1.0), (7.6, 2.6), (4.8, 2.7), (4, 3.4), (3.2, 2.7), (0.4, 2.6), (0, 1.0)], (-4, -7.8, -5.4))),
             worn(*slab('jaw', 8, 4, 0.75, [(0.0, 1.2), (3.0, 1.2), (3.4, 0.0), (4.6, 0.0), (5.0, 1.2), (8.0, 1.2), (8, 2.4), (6.6, 3.6), (5.2, 4.0), (2.8, 4.0), (1.4, 3.6), (0, 2.4)], (-4, -3.9, -5.4))),
             worn(*slab('muzzle', 5, 3, 0.8, [(0.6, 0.6), (1.8, 0.0), (3.2, 0.0), (4.4, 0.6), (4.8, 1.6), (3.6, 2.9), (1.4, 2.9), (0.2, 1.6)], (-2.5, -2.8, -6.0))),
             part('head', (0, 0, 0), box((-0.95, -7.0, 4.6), (1.9, 1.9, 1.2), 'knot'))]
    parts += shine(parts, 'muzzle')
    for q in (-1, 1):   # studs that hold the plates at the temples
        parts.append(worn(box((-0.4, -0.7, -0.7), (0.8, 1.4, 1.4), 'stud'), at=(q * 4.85, -1.4, -3.2), rot=[45, 0, 0]))
        parts.append(worn(box((-0.4, -0.7, -0.7), (0.8, 1.4, 1.4), 'stud'), at=(q * 4.95, -6.0, -3.2), rot=[45, 0, 0]))
    # the ends of the band: long, in two lengths, they stream behind the head
    for i, (x, ln, rx, rz) in enumerate(((0.6, 5.4, 34, -16), (-0.6, 6.2, 26, 14))):
        a = turned(rx, 0, rz)
        root = np.array([x, -5.9, 5.4])
        me = len(parts)
        parts.append({'bone': 'head', 'pivot': list(r4(*root)), 'anim': 'dangle', 'rate': 1.2, 'phase': i * 1.7, 'rot': [rx, 0, rz], 'boxes': [box((-1.0, 0, 0), (2.0, ln, 0), f'tail{i}')]})
        parts.append({'bone': 'head', 'pivot': list(r4(*(root + a @ np.array([0, ln, 0])))), 'anim': 'dangle', 'rate': 1.6, 'phase': i * 1.7 + 0.8, 'parent': me, 'rot': [rx - 16, 0, rz * 0.6], 'boxes': [box((-1.0, 0, 0), (2.0, ln, 0), f'end{i}')]})
    parts.append(glint('head', (2.6, -7.2, -5.8), 0.5, 2.1, 0.5, hide='head'))
    return {'slot': 'face', 'name': 'Maska ninja', 'nameEn': 'Ninja mask', 'density': 4, 'frames': 6, 'fps': 5, 'parts': parts}


def paint_ninjamask(s, t):
    p = s.pic(32, 2.0, wrap=True, seed=321)
    # cloth wound round the face: two turns, the upper one over the lower
    for i, y in enumerate((0.85, -0.15)):
        w = y + 0.18 * np.sin(p.x / 32 * math.tau * 2 + i * 2)
        m = (p.y > w) & (p.y < w + 1.3)
        p.relief(m, SHADOW, 0.46 + 0.04 * i, 0.5, amp=0.5, line=0.4, drop=0.4, tex=(p.noise(1.4, 3 + i, 2, sx=2.5) - 0.5) * 0.22)
    s.box('cloth', ring=p)
    b = s.pic(32, 2.4, wrap=True, seed=322)
    K.cloth(b, b.all, CRIMSON, 0.48, 3, folds=0.18)
    for y in (0.0, 2.15):
        b.fill(b.rect(-1, y, 33, y + 0.25), CRIMSON, 0.16, 0)
    b.fill(np.abs(b.y - 0.9 - 0.2 * np.sin(b.x * 0.9)) < 0.13, CRIMSON, 0.24, 0)
    s.box('wrap', ring=b)
    for key, w, h, seed in (('brow', 8, 3.5, 323), ('jaw', 8, 4, 324)):
        q = s.pic(w, h, seed=seed)
        m = shape_of(key, q)
        q.relief(m, STEEL, 0.50, 0.5, amp=0.5, line=0.55, drop=0, tex=(q.noise(1.6, 3, 3, sy=0.5) - 0.5) * 0.18)
        if key == 'brow':
            q.relief(m & ~q.shrink(m, 2), STEEL, 0.70, 0.3, line=0.3, drop=0.4)
            # a cut stone set into the plate, and a cut across it
            q.relief(q.poly([(4, 0.3), (5.3, 1.45), (4, 2.6), (2.7, 1.45)]), GOLD, 0.60, 0.3, line=0.55)
            q.fill(q.poly([(4, 0.8), (4.75, 1.45), (4, 2.1), (3.25, 1.45)]), RUBY, 0.46, 0)
            q.fill(q.poly([(4, 0.8), (4, 1.45), (3.25, 1.45)]), RUBY, 0.78, 0)
            K.rivets(q, [(0.95, 1.4), (7.05, 1.4)], GOLD, 0.34)
            q.fill(q.line([(5.6, 0.5), (6.3, 2.4)], 0.2), STEEL, 0.12, 0)
            q.fill(q.line([(5.85, 0.5), (6.55, 2.4)], 0.16), STEEL, 0.95, 0)
        else:
            for g in (-1, 1):
                q.fill(q.line([(4 + g * 3.7, 1.6), (4 + g * 2.5, 2.8), (4 + g * 1.6, 4.2)], 0.24), STEEL, 0.16, 0)
                q.fill(q.line([(4 + g * 3.7, 1.86), (4 + g * 2.6, 3.0)], 0.2), STEEL, 0.9, 0)
        cutout(s, key, q)
    q = s.pic(5, 3, seed=325)
    m = shape_of('muzzle', q)
    q.relief(m, IRON, 0.52, 0.6, amp=0.5, line=0.6, drop=0, tex=(q.noise(1.2, 3, 2) - 0.5) * 0.14)
    breath = 0.5 + 0.5 * math.sin(math.tau * t)
    for g in (-1, 1):   # gills that glow with every breath
        for i in range(3):
            ln = [(2.5 + g * (0.45 + i * 0.6), 0.6 + i * 0.18), (2.5 + g * (0.6 + i * 0.55), 2.2 - i * 0.12)]
            q.put(q.line(ln, 0.5), '#0a0406')
            q.light(q.line(ln, 0.25), EMBER, 0.20 + 0.42 * breath - 0.05 * i, halo=0.5)
    cutout(s, 'muzzle', q)
    s.box('stud', all=K.plate(GOLD, 0.35, 0.60, seed=326, line=0.5))
    s.box('knot', all=K.plate(CRIMSON, 0.5, 0.52, seed=327, line=0.5))
    for i, ln in enumerate((5.4, 6.2)):
        for key, last in ((f'tail{i}', False), (f'end{i}', True)):
            z = s.pic(2, ln, seed=328 + i)
            m = z.all if not last else z.poly([(0, -0.1), (2, -0.1), (2, ln - 1.2), (1.5, ln - 0.5), (1.2, ln), (0.8, ln - 0.9), (0.4, ln - 0.4), (0, ln - 1.4)])
            K.cloth(z, m, CRIMSON, 0.50, 5 + i, folds=0.20)
            z._over(m & ((z.x < 0.25) | (z.x > 1.75)), CRIMSON[1], 0.7)
            s.pane(key, z)
    star(s, SPARK)


# ───────────────────────────── a respirator from the year after next ─────────────────────────────
CARBON = ramp('#07080c', '#10131a', '#1c212c', '#2c3342', '#40495c', '#5d6980', '#8896ae')
CYAN = ramp('#04485a', '#0a8aa6', '#1cc8e8', '#7aeefc', '#d6fbff', '#ffffff')
PINKN = ramp('#5a0a52', '#a8128e', '#f02ac8', '#ff7ae4', '#ffc8f6', '#ffffff')


def respirator():
    parts = [part('head', (0, 0, 0), box((-4, -2.4, -4), (8, 2.1, 8), 'under', 0.56)),
             worn(*slab('shell', 8, 4.5, 1.2, [(0.4, 1.4), (2.8, 1.2), (3.2, 0.0), (4.8, 0.0), (5.2, 1.2), (7.6, 1.4), (8, 2.4), (7.0, 3.8), (5.4, 4.5), (2.6, 4.5), (1.0, 3.8), (0, 2.4)], (-4, -4.2, -5.9))),
             worn(box((-2.3, -2.9, -6.5), (4.6, 2.2, 1.0), 'grille'), box((-1.5, -0.8, -6.4), (3.0, 1.1, 1.4), 'chin'), box((-0.6, -4.5, -6.3), (1.2, 1.6, 0.8), 'ridge'))]
    # a filter on each cheek: a can, a rim that glows, a fan behind it
    for q in (1, -1):
        c = (q * 4.1, -1.4, -5.2)
        parts += [worn(box((-1.7, -1.2, -1.7), (3.4, 2.4, 2.8), 'can'), box((-1.2, -1.7, -1.72), (2.4, 3.4, 2.84), 'can'), box((-1.3, -1.3, -2.1), (2.6, 2.6, 0.5), 'fan'), at=c, rot=[8, -q * 38, 0])]
        # a pipe round the head to the pack behind it
        way = [(q * 4.9, -1.2, -3.8), (q * 5.25, -1.7, -0.4), (q * 4.9, -1.9, 3.0), (q * 2.6, -1.8, 5.1)]
        for a, b in zip(way, way[1:]):
            parts.append(onhead(rod('head', a, b, 0.95, 'pipe', over=0.25)))
        # a blade along the jaw
        f = worn(*slab('fin' + 'LR'[q < 0], 6, 3.5, 0.45, [(0.0, 1.6), (2.2, 0.8), (6.0, 0.0), (4.6, 1.6), (5.2, 2.4), (2.4, 3.0), (0.2, 3.4)], (0, -1.6, -0.22)), at=(q * 5.35, -3.0, -3.6), rot=[0, -90, 0])
        parts.append(f)
    parts.append(worn(box((-1.9, -3.5, 4.5), (3.8, 3.4, 1.3), 'pack')))
    parts += shine(parts, 'grille', 'fan', 'pack', 'shell', 'finL', 'finR')
    return {'slot': 'face', 'name': 'Cyber maska', 'nameEn': 'Cyber respirator', 'density': 4, 'frames': 8, 'fps': 9, 'parts': parts}


def paint_respirator(s, t):
    u = s.pic(32, 2.1, wrap=True, seed=341)
    leather(u, u.all, CARBON, 0.40, 341, bevel=0.5)
    u.fill(((u.x + u.y) % 1.0 < 0.5) & u.shrink(u.all, 1), CARBON, 0.30, 0.2, 0.8)
    u.relief(u.rect(-1, 0, 33, 0.5), CARBON, 0.62, 0.25, drop=0)
    s.box('under', ring=u)
    q = s.pic(8, 4.5, seed=342)
    m = shape_of('shell', q)
    q.relief(m, CARBON, 0.56, 0.6, amp=0.5, line=0.6, drop=0)
    for g, mat in ((-1, CYAN), (1, PINKN)):
        X = lambda x: 4 + g * x  # noqa: E731, B023
        q.relief(q.poly([(X(1.3), 1.5), (X(3.0), 1.8), (X(3.4), 2.6), (X(2.7), 3.2), (X(1.4), 3.0)]), CARBON, 0.72, 0.35, line=0.5)
        run = 0.5 + 0.5 * np.sin(math.tau * (t - np.abs(q.x - 4) / 4))
        q.light(q.line([(X(0.9), 0.5), (X(1.6), 1.2), (X(3.4), 1.7)], 0.28) & m, mat, 0.42 + 0.45 * run, halo=0.7)
        q.light(q.line([(X(1.6), 4.2), (X(2.9), 3.6), (X(3.5), 2.8)], 0.25) & m, mat, 0.42 + 0.45 * run, halo=0.5)
    cutout(s, 'shell', q)
    level = [0.5 + 0.5 * math.sin(math.tau * (t * (1 + i % 2) + i * 0.37)) * math.cos(i * 1.9 + math.tau * t) for i in range(8)]

    def grille(z, f):
        if f != 'front':
            return
        z.put(z.rect(0.3, 0.3, z.w - 0.3, z.h - 0.3), '#04060a')
        for i in range(8):   # a voice: eight bars that jump
            high = 0.35 + 1.25 * abs(level[i])
            x = 0.5 + i * 0.46
            z.light((np.abs(z.x - x - 0.13) < 0.15) & (np.abs(z.y - z.h / 2) < high / 2), K.blend(CYAN, PINKN, i / 7), 0.62, halo=0.4)
    s.box('grille', all=K.plate(CARBON, 0.35, 0.58, seed=343, line=0.5, then=grille))
    s.box('chin', all=K.plate(CARBON, 0.45, 0.50, seed=344, line=0.5, then=lambda z, f: [z.put(z.rect(x, 0.3, x + 0.25, 0.8), '#04060a') for x in np.arange(0.5, z.w - 0.4, 0.5)] and None if f == 'front' else None))
    s.box('ridge', all=K.plate(CARBON, 0.4, 0.70, seed=345, line=0.45))

    def can(z, f):
        if sides(f):
            for x in np.arange(0.5, z.w, 0.75):
                z.put(z.rect(x, 0.3, x + 0.25, z.h - 0.3), '#05070b', 0.7)
    s.box('can', all=K.plate(CARBON, 0.4, 0.58, seed=346, line=0.5, then=can))

    def fan(z, f):
        if f == 'front':
            r, a = np.hypot(z.x - 1.3, z.y - 1.3), np.arctan2(z.y - 1.3, z.x - 1.3)
            z.put(r < 1.15, '#04060a')
            z.fill((r < 0.95) & (np.sin(a * 5 + math.tau * t) > 0.1), CARBON, 0.66, 0)
            z.light((r > 0.92) & (r < 1.22), CYAN, 0.55 + 0.4 * np.sin(a + math.tau * t), halo=0.5)
            z.light(r < 0.32, PINKN, 0.7)
    s.box('fan', all=K.plate(CARBON, 0.3, 0.62, seed=347, line=0.45, then=fan))
    s.box('pipe', all=lambda w, h, f: (lambda z: (z.fill(z.all, CARBON, 0.40 + K.FACE_LIGHT[f] + 0.36 * ((z.y / 0.5) % 1 < 0.5)), z)[1])(s.pic(w, h, seed=348)))
    for k_, mat in (('finL', CYAN), ('finR', PINKN)):
        z = s.pic(6, 3.5, seed=349)
        m = shape_of(k_, z)
        z.relief(m, CARBON, 0.60, 0.4, line=0.5, drop=0)
        run = 0.5 + 0.5 * np.sin(math.tau * (t - z.x / 6))
        z.light(z.line([(0.6, 2.0), (2.6, 1.6), (4.8, 0.7)], 0.3) & m, mat, 0.40 + 0.5 * run, halo=0.6)
        cutout(s, k_, z)

    def pack(z, f):
        if f == 'back':
            z.relief(z.rect(0.5, 0.5, z.w - 0.5, z.h - 0.5), CARBON, 0.7, 0.3, line=0.5)
            for i in range(4):
                on = int(t * 8 + i) % 4 < 2
                z.light(z.rect(0.9 + i * 0.55, 1.0, 1.25 + i * 0.55, 1.5), CYAN if i % 2 else PINKN, 0.7 if on else 0.15)
            for y in (1.9, 2.4):
                z.put(z.rect(0.9, y, z.w - 0.9, y + 0.25), '#04060a')
    s.box('pack', all=K.plate(CARBON, 0.45, 0.50, seed=350, line=0.5, then=pack))


# ───────────────────────────── a visor of light ─────────────────────────────
VISOR = [(0.0, 1.0), (2.0, 0.2), (8.0, 0.2), (10.0, 1.0), (9.8, 2.8), (7.8, 3.4), (6.2, 3.4), (5.6, 2.6), (4.4, 2.6), (3.8, 3.4), (2.2, 3.4), (0.2, 2.8)]


VIOLET = ramp('#1c1070', '#3c28c8', '#6a50f8', '#a08cff', '#d8ceff', '#ffffff')


def cybervisor():
    parts = [worn(*slab('glass', 10, 4, 0.9, VISOR, (-5, -6.3, -5.9))), worn(*slab('frame', 11, 2.5, 1.3, [(0, 0.8), (1.6, 0.0), (4.6, 0.0), (5.5, 0.6), (6.4, 0.0), (9.4, 0.0), (11, 0.8), (10.6, 1.8), (6.6, 1.3), (5.5, 1.9), (4.4, 1.3), (0.4, 1.8)], (-5.5, -7.2, -6.15))),
             part('head', (0, 0, 0), box((-4, -6.0, -4), (8, 1.6, 8), 'band', 0.58))]
    for q in (1, -1):
        # the sides of the glass that bend back to the temples, a pod over each ear, a blade that stands up from it
        parts.append(worn(*slab('side' + 'LR'[q < 0], 4, 3, 0.7, [(0, 0.2), (4, 0.6), (4, 2.0), (0, 2.6)], (0, -1.3, -0.35)), at=(q * 5.0, -4.6, -5.5), rot=[0, -90 + q * 0, 0]))
        parts.append(worn(box((-0.75, -1.9, -1.4), (1.5, 3.8, 2.8), 'pod'), box((-0.76, -1.4, -1.9), (1.52, 2.8, 3.8), 'pod'), box((0.55 if q > 0 else -0.85, -1.15, -1.15), (0.3, 2.3, 2.3), 'ring', 0.12), at=(q * 5.15, -4.4, -0.4)))
        parts.append(worn(*slab('blade' + 'LR'[q < 0], 7, 8, 0.5, [(0.4, 8.0), (0.0, 5.6), (2.2, 3.4), (4.6, 0.0), (4.2, 3.0), (6.8, 1.8), (4.8, 4.8), (3.0, 8.0)], (-1.4, -7.4, -0.25)), at=(q * 5.4, -5.0, 0.2), rot=[0, -90, 0]))
    parts += shine(parts, 'glass', 'side', 'ring', 'blade')
    return {'slot': 'face', 'name': 'Cyber wizjer', 'nameEn': 'Cyber visor', 'density': 4, 'frames': 8, 'fps': 9, 'parts': parts}


def paint_cybervisor(s, t):
    def glassy(q, m, u):
        """u: 0…1 across the whole visor, one temple to the other."""
        spot = (t * 1.0) % 1
        scan = np.clip(1 - np.abs(u - (0.5 + 0.55 * math.sin(math.tau * spot))) / 0.10, 0, 1)
        lines = 0.10 * ((q.y / 0.5) % 1 < 0.5)
        v = 0.40 + 0.18 * (1 - q.y / q.h) - lines + 0.5 * scan
        q.light(m, CYAN, v)
        for edge_, mat in ((0.36, K.blend(CYAN, VIOLET, 0.6)), (0.45, VIOLET), (0.55, K.blend(VIOLET, PINKN, 0.6)), (0.64, PINKN)):
            q.light(m & (u + 0.05 * q.dither > edge_), mat, v)
        q.fill(q.edge(m), CARBON, 0.2, 0)
    q = s.pic(10, 4, seed=361)
    m = shape_of('glass', q)
    glassy(q, m, 0.12 + 0.76 * q.x / 10)
    # what its owner sees: a sight, ticks, a few bars
    q.light((np.abs(np.hypot(q.x - 7.4, q.y - 1.6) - 0.8) < 0.14) & m, CYAN, 0.98, alpha=0.9)
    for i in range(4):
        q.light(q.rect(1.6 + i * 0.5, 2.4 - 0.25 * ((i * 3 + int(t * 8)) % 4), 1.85 + i * 0.5, 2.6) & m, CYAN, 0.98)
    cutout(s, 'glass', q, edge=K.plate(CARBON, 0.25, 0.4, seed=362, line=0.4))
    for k_, base, way in (('sideL', 0.88, 1), ('sideR', 0.12, -1)):
        z = s.pic(4, 3, seed=363)
        m = shape_of(k_, z)
        glassy(z, m, np.clip(base + way * z.x / 4 * 0.12, 0, 1))
        cutout(s, k_, z, edge=K.plate(CARBON, 0.25, 0.4, seed=362, line=0.4))
    f_ = s.pic(11, 2.5, seed=364)
    m = shape_of('frame', f_)
    f_.relief(m, CARBON, 0.60, 0.45, amp=0.5, line=0.6, drop=0)
    f_.relief(f_.poly([(4.9, 0.4), (6.1, 0.4), (5.5, 1.5)]), CARBON, 0.8, 0.25, line=0.4)
    for x in (1.6, 9.4):
        K.rivets(f_, [(x, 0.75)], STEEL, 0.28)
    cutout(s, 'frame', f_)
    paint_band(s, CARBON, STEEL, high=1.6, seed=365)
    s.box('pod', all=K.plate(CARBON, 0.5, 0.58, seed=366, line=0.5))

    def ring(w, h, f):
        z = K.plate(CARBON, 0.3, 0.4, seed=367, line=0.4)(w, h, f)
        if f in ('left', 'right'):
            r, a = np.hypot(z.x - w / 2, z.y - h / 2), np.arctan2(z.y - h / 2, z.x - w / 2)
            z.light((r < 1.1) & (r > 0.62), PINKN if f == 'left' else CYAN, 0.45 + 0.45 * np.sin(2 * a + math.tau * t), halo=0.5)
            z.fill(r < 0.4, STEEL, 0.8, 0)
        return z
    s.box('ring', all=ring)
    for k_, mat in (('bladeL', PINKN), ('bladeR', CYAN)):
        z = s.pic(7, 8, seed=368)
        m = shape_of(k_, z)
        z.relief(m, CARBON, 0.60, 0.45, line=0.55, drop=0)
        run = 0.5 + 0.5 * np.sin(math.tau * (t + z.y / 8))
        z.light(z.line([(1.6, 6.6), (3.0, 4.2), (4.2, 1.6)], 0.36, 0.22) & m, mat, 0.40 + 0.5 * run, halo=0.7)
        z.light(z.line([(3.0, 6.0), (4.6, 3.8), (6.0, 2.5)], 0.25) & m, mat, 0.35 + 0.4 * run, halo=0.4)
        cutout(s, k_, z)


# ───────────────────────────── sunglasses for somebody famous ─────────────────────────────
SUNSET = ramp('#1a0a4a', '#4a1680', '#a42490', '#ec4a72', '#ff8a4e', '#ffc45c', '#fff0b4')
LENS = [(0.3, 0.3), (2.4, 0.0), (4.7, 0.4), (5.0, 1.4), (4.5, 2.9), (3.2, 3.9), (1.6, 3.8), (0.5, 2.6), (0.0, 1.2)]


def sunglasses():
    parts = []
    for q in (1, -1):   # each side leans back a little, like the real ones
        big = [(x if q > 0 else 5 - x, y) for x, y in LENS]
        hole = K.turn(big, 0, 2.5, 1.9, s=0.76)
        k_ = 'LR'[q < 0]
        parts.append(worn(*slab('rim' + k_, 5, 4, 0.8, big, (-0.2 if q > 0 else -4.8, 0, -0.4), step=0.25, holes=[hole]), at=(q * 0.4, -5.6, -5.5), rot=[0, -q * 7, 0]))
        parts.append(worn(*slab('lens' + k_, 5, 4, 0.3, [hole], (-0.2 if q > 0 else -4.8, 0, -0.05), step=0.25), at=(q * 0.4, -5.6, -5.5), rot=[0, -q * 7, 0]))
        parts.append(worn(box((q * 4.75 - 0.3, -5.4, -5.1), (0.6, 0.95, 7.6), 'arm'), box((q * 4.75 - 0.35, -5.1, 2.3), (0.7, 1.7, 0.8), 'tip'), box((q * 5.0 - 0.4, -5.5, -5.5), (0.8, 1.15, 1.2), 'hinge')))
        parts.append(worn(box((q * 0.75 - 0.2, -3.6, -5.2), (0.4, 0.9, 0.5), 'pad')))
    parts.append(worn(box((-1.0, -5.5, -5.75), (2.0, 0.45, 0.5), 'bar'), box((-0.8, -4.6, -5.65), (1.6, 0.45, 0.5), 'bar')))
    parts += [glint('head', (3.4, -5.0, -6.0), 0.5, 1.7, 0.6, hide='head'), glint('head', (-2.2, -4.6, -5.9), 2.7, 2.3, 0.42, hide='head')]
    return {'slot': 'face', 'name': 'Okulary przeciwsłoneczne', 'nameEn': 'Sunglasses', 'density': 4, 'parts': parts}


def paint_sunglasses(s, t):
    for k_ in 'LR':
        p = s.pic(5, 4, seed=381)
        m = shape_of('rim' + k_, p)
        p.fill(p.all, GOLD, 0.6)
        p.relief(m, GOLD, 0.60, 0.35, amp=0.6, line=0.45, drop=0)
        cutout(s, 'rim' + k_, p)
        q = s.pic(5, 4, seed=382)
        m = shape_of('lens' + k_, q)
        # an evening in each lens: the sky, a low sun, the sea; two streaks of light over it
        q.fill(q.all, SUNSET, np.clip(0.06 + q.y / 4 * 0.98, 0, 0.99), 0.5)
        q.fill(q.y > 2.75, SUNSET, 0.12 + 0.22 * ((q.y / 0.5) % 1 < 0.5), 0.2)
        sun = q.ell(2.5, 2.5, 0.72) & (q.y < 2.75)
        q.fill(sun, SUNSET, 0.97, 0)
        q.fill((np.abs(q.x - 2.5) < 0.5) & (q.y > 2.75) & ((q.y / 0.5) % 1 < 0.5), SUNSET, 0.84, 0)
        for x, w in ((3.3, 0.55), (4.2, 0.25)):
            q._over(q.poly([(x, 0), (x + w, 0), (x + w - 2.0, 4), (x - 2.0, 4)]) & m, np.array([255, 246, 250.]), 0.55)
        cutout(s, 'lens' + k_, q, edge=K.plate(SUNSET, 0.1, 0.2, seed=383))
    s.box('arm', all=K.plate(NIGHT, 0.3, 0.42, seed=384, line=0.4, amp=0.6, then=lambda q, f: q.fill(q.rect(0.6, 0.4, 2.0, 0.65), GOLD, 0.66, 0) if f in ('left', 'right') and q.w > 3 else None))
    s.box('tip', all=K.plate(NIGHT, 0.3, 0.36, seed=385, line=0.4))
    for k_ in ('hinge', 'bar'):
        s.box(k_, all=K.plate(GOLD, 0.3, 0.62, seed=386, line=0.45, amp=0.6))
    s.box('pad', all=K.plate(IVORY, 0.15, 0.7, seed=1))
    star(s, SPARK)


# ───────────────────────────── a fox's mask from a night festival ─────────────────────────────
PORCELAIN = ramp('#8a7f92', '#b8b0be', '#dcd6de', '#f2eef2', '#fcfafc', '#ffffff')
VERMILION = ramp('#4a0408', '#8c0c12', '#cc1e1e', '#f04a34', '#ff8c6a', '#ffcab0')
FOXFIRE = ramp('#0a2a9a', '#1c5cf0', '#3ca4ff', '#90dcff', '#e0f8ff', '#ffffff')
FOX = [(5, 1.2), (3.4, 0.6), (1.4, 0.8), (0.2, 2.4), (0.0, 4.4), (0.8, 6.2), (1.0, 7.4), (2.6, 8.2), (3.8, 9.4), (5, 9.6)]
FOXEAR = [(0.2, 6.4), (0.0, 3.4), (1.0, 0.0), (2.6, 2.0), (3.8, 4.2), (4.2, 6.4)]


def kitsune():
    parts = [part('head', (0, 0, 0), *slab('fox', 10, 10, 0.6, wings_of(FOX, 10), (-5, -9.2, -5.1))),
             # the snout in three steps, a black nose; the cheeks and the brow stand out
             worn(box((-2.0, -3.9, -6.2), (4.0, 3.4, 1.3), 'snout'), box((-1.45, -3.2, -7.4), (2.9, 2.5, 1.4), 'snout'), box((-1.0, -2.7, -8.2), (2.0, 1.8, 1.0), 'snout'), box((-0.55, -2.95, -8.5), (1.1, 0.8, 0.7), 'nose')),
             worn(box((-0.8, -8.2, -5.75), (1.6, 2.6, 0.8), 'mark')), band()]
    for q in (1, -1):
        k_ = 'LR'[q < 0]
        ear = [(x if q > 0 else 4.5 - x, y) for x, y in FOXEAR]
        parts.append(worn(*slab('ear' + k_, 4.5, 6.5, 1.0, ear, (-0.4 if q > 0 else -4.1, -6.0, -0.5)), at=(q * 1.1, -8.0, -4.7), rot=[-8, -q * 14, q * 10]))
        parts.append({**worn(box((-1.2, -0.75, -0.5), (2.4, 1.5, 0.9), 'cheek'), at=(q * 3.1, -2.8, -5.3)), 'rot': [0, -q * 20, -q * 14]})
        # a cord on each side with a golden bell and a tassel
        parts.append({'bone': 'head', 'pivot': [q * 5.0, -4.6, -4.2], 'anim': 'dangle', 'rate': 1.3, 'phase': 1.0 + q, 'boxes': [box((-0.4, -0.4, -0.4), (0.8, 0.8, 0.8), 'cordknot'), box((-0.18, 0.2, -0.18), (0.36, 2.4, 0.36), 'string'), box((-0.75, 2.4, -0.75), (1.5, 1.4, 1.5), 'bell'), box((-0.55, 2.2, -0.55), (1.1, 1.9, 1.1), 'bell'), box((-0.45, 4.0, -0.25), (0.9, 2.6, 0.5), 'cordtassel')]})
        parts.append(flames('head', (q * 6.4, -7.6, -1.5), 0.62, 1.0 + q, hide='head'))
    parts += cords(tex='tie')
    parts += shine(parts[:1], 'fox')
    return {'slot': 'face', 'name': 'Maska lisa', 'nameEn': 'Fox mask', 'density': 4, 'frames': 6, 'fps': 7, 'parts': parts}


def paint_kitsune(s, t):
    p = s.pic(10, 10, seed=401)
    m = shape_of('fox', p)
    p.relief(m, PORCELAIN, 0.66, 0.9, amp=0.34, line=0.6, drop=0)
    red = lambda pts, w0=0.5, w1=0.2, v=0.50: p.fill(p.line(spline(pts) if len(pts) > 2 else pts, w0, w1) & m, VERMILION, v, 0)  # noqa: E731
    for q in (-1, 1):
        X = lambda x: 5 + q * x  # noqa: E731, B023
        # eyes that laugh: a slit with a light in it, vermilion drawn round and away from it
        lid = p.poly(spline([(X(0.8), 5.7), (X(1.6), 4.7), (X(2.8), 4.0), (X(4.3), 3.4), (X(3.7), 4.9), (X(2.5), 5.8), (X(1.4), 6.2)], closed=True))
        p.fill(lid & m, VERMILION, 0.52, 0)
        eye = p.poly(spline([(X(1.1), 5.7), (X(1.8), 5.0), (X(2.8), 4.5), (X(3.6), 4.2), (X(3.2), 5.0), (X(2.3), 5.6)], closed=True))
        p.put(eye, '#14040a')
        p.light(eye & p.ell(X(2.3), 5.05, 0.55, 0.42), ramp('#ff9a1c', '#ffd24c', '#fff6c4'), 0.6, halo=0.6)
        red([(X(3.0), 3.0), (X(3.8), 2.2), (X(4.2), 1.4)], 0.5, 0.2)
        red([(X(2.0), 3.4), (X(2.4), 2.4), (X(2.5), 1.4)], 0.42, 0.2)
        for i in range(3):   # whiskers painted in gold
            p.fill(p.line([(X(2.4), 6.8 + i * 0.55), (X(3.8 - i * 0.3), 6.5 + i * 0.72)], 0.24, 0.16) & m, GOLD, 0.52, 0)
    p.fill(p.edge(m) & (p.y < 7), VERMILION, 0.45, 0)
    cutout(s, 'fox', p)
    por = lambda v, seed, then=None: K.plate(PORCELAIN, 0.6, v, seed=seed, line=0.4, tex=0.04, then=then)  # noqa: E731

    def snout(q, f):
        if f == 'front' and q.w < 2.4:
            q.put(q.line([(1.0, 0.7), (1.0, 1.1), (0.45, 1.45)], 0.25) | q.line([(1.0, 1.1), (1.55, 1.45)], 0.25), '#7a1418')
        elif f in ('left', 'right') and q.h > 2 and q.h < 3:
            q.fill(q.rect(-1, 1.75, 9, 2.0), VERMILION, 0.4, 0)
        elif f == 'top':
            q.fill(np.abs(q.x - q.w / 2) < 0.26, VERMILION, 0.5, 0)
    s.box('snout', all=por(0.68, 402, snout))
    s.box('nose', all=K.plate(NIGHT, 0.35, 0.36, seed=403, line=0.4, amp=0.7))
    s.box('cheek', all=por(0.72, 404))
    fire = 0.5 + 0.5 * math.sin(math.tau * t)
    s.box('mark', all=K.plate(GOLD, 0.4, 0.60, seed=405, line=0.5, then=lambda q, f: q.fill(q.poly(spline([(0.8, 0.2), (1.25, 1.0), (1.3, 1.8), (0.8, 2.4), (0.3, 1.8), (0.4, 1.2), (0.65, 1.0)], closed=True)), VERMILION, 0.55 + 0.1 * fire, 0) if f == 'front' else None))
    for k_ in 'LR':
        z = s.pic(4.5, 6.5, seed=406)
        m = shape_of('ear' + k_, z)
        z.relief(m, PORCELAIN, 0.66, 0.6, amp=0.34, line=0.6, drop=0)
        inner = [(1.0, 6.6), (0.9, 4.0), (1.3, 2.0), (2.4, 3.6), (3.1, 5.0), (3.2, 6.6)]
        z.fill(z.poly([(x if k_ == 'L' else 4.5 - x, y) for x, y in inner]) & m, VERMILION, 0.36 + 0.05 * z.y, 0.3)
        z.fill(m & (z.y < 1.1), NIGHT, 0.3, 0)
        cutout(s, 'ear' + k_, z)
    s.box('bell', all=K.plate(GOLD, 0.45, 0.64, seed=407, line=0.45, amp=0.6, then=lambda q, f: q.put(q.rect(0.2, 0.85, q.w - 0.2, 1.1), '#2a1404') if sides(f) and q.w > 1.2 else None))
    s.box('string', all=K.plate(VERMILION, 0.1, 0.5, seed=1))
    s.box('cordknot', all=K.plate(VERMILION, 0.3, 0.55, seed=408, line=0.4))

    def tassel(w, h, f):
        q = s.pic(w, h, seed=409)
        q.fill(q.all, VERMILION, 0.50 + K.FACE_LIGHT[f] + 0.2 * np.sin(q.x * 9.5) - 0.12 * q.y / h, 0.3)
        q.cut((q.y > h - 0.5) & (np.sin(q.x * 9.5) < 0))
        return q
    s.box('cordtassel', all=tassel)
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), FOXFIRE, 3, t))
    paint_band(s, VERMILION)
    paint_cords(s, VERMILION, tex='tie')


# ───────────────────────────── a skull mended with gold ─────────────────────────────
SKULL = [(5, 0.0), (2.6, 0.2), (0.8, 1.6), (0.2, 3.6), (0.4, 5.4), (1.2, 6.4), (1.4, 7.4), (2.4, 7.8), (5, 7.8)]
VENOM = ramp('#0a3a08', '#1c7a12', '#3cc81e', '#8cff4a', '#d8ffa0', '#ffffff')


def skullmask():
    parts = [part('head', (0, 0, 0), *slab('skull', 10, 8, 0.6, wings_of(SKULL, 10), (-5, -9.0, -5.1), holes=[])),
             worn(box((-3.4, -8.8, -5.9), (6.8, 1.9, 1.0), 'front'), box((-2.6, -2.5, -6.0), (5.2, 1.4, 1.2), 'upper'), box((-2.9, -1.5, -5.5), (5.8, 1.4, 0.9), 'gap'), box((-0.65, -5.6, -5.9), (1.3, 1.5, 1.0), 'bridge')),
             # the jaw on two pins, hanging a little open
             worn(box((-2.8, -0.65, -6.1), (5.6, 1.1, 1.4), 'lower'), box((-3.8, -2.0, -5.6), (1.1, 2.3, 1.6), 'hinge'), box((2.7, -2.0, -5.6), (1.1, 2.3, 1.6), 'hinge')),
             band()]
    for q in (1, -1):
        parts.append({**worn(box((-1.7, -0.6, -0.6), (3.4, 1.2, 1.2), 'brow'), at=(q * 2.5, -6.5, -5.7)), 'rot': [0, 0, -q * 17]})
        parts.append({**worn(box((-1.2, -0.55, -0.6), (2.4, 1.1, 1.2), 'cheek'), at=(q * 3.1, -3.2, -5.6)), 'rot': [0, -q * 16, -q * 16]})
        # fire in the sockets that licks up over the brow
        parts.append(flames('head', (q * 2.2, -3.9, -5.9), 0.62, 1.0 + 1.4 * q, hide='head'))
        # three spines on each side of the crown
        for i, (x, y, ln, deg) in enumerate(((1.2, -8.8, 3.6, 8), (2.8, -8.3, 3.0, 26), (4.2, -7.2, 2.4, 48))):
            parts.append(onhead(spike('head', (q * x, y, -4.9), ln, 1.1, 'spine', rot=(-10, 0, q * deg))))
    parts.append(onhead(spike('head', (0, -8.8, -5.2), 4.4, 1.3, 'spine', rot=(-10, 0, 0))))
    parts += cords()
    parts += shine(parts[:1], 'skull')
    return {'slot': 'face', 'name': 'Maska czaszki', 'nameEn': 'Skull mask', 'density': 4, 'frames': 6, 'fps': 8, 'parts': parts}


def paint_skullmask(s, t):
    p = s.pic(10, 8, seed=421)
    m = shape_of('skull', p)
    old = 0.10 * (p.noise(1.4, 3, 3) - 0.5)
    p.relief(m, BONE, 0.72, 1.0, amp=0.36, line=0.6, drop=0, tex=old * 1.6)
    for q in (-1, 1):
        X = lambda x: 5 + q * x  # noqa: E731, B023
        hole = p.poly(spline([(X(1.0), 4.7), (X(1.2), 3.4), (X(2.6), 2.9), (X(3.9), 3.3), (X(4.0), 4.6), (X(3.0), 5.7), (X(1.6), 5.6)], closed=True))
        p.fill(p.grow(hole, 1) & m, BONE, 0.18, 0)
        p.put(hole, '#0a0908')
        d = np.hypot(p.x - X(2.4), (p.y - 4.6) * 1.1)
        p.light(hole & (d < 1.15), VENOM, 0.98 - d * 0.62 + 0.12 * math.sin(math.tau * t + q), halo=0.8)
        p.fill(p.line([(X(4.4), 5.8), (X(3.4), 6.6), (X(2.4), 6.9)], 0.3) & m, BONE, 0.30, 0)
    p.put(p.poly([(5, 4.9), (5.85, 6.3), (5.3, 6.5), (5, 6.2), (4.7, 6.5), (4.15, 6.3)]), '#0a0908')
    # it was broken once: the cracks are filled with gold
    for pts in ([(6.0, 0.2), (6.6, 1.2), (6.2, 2.0), (7.4, 2.9)], [(6.6, 1.2), (8.2, 1.5)], [(2.2, 6.0), (1.2, 5.2), (1.0, 4.0)]):
        p.put(p.line(pts, 0.42) & m, BONE[0], 0.8)
        p.fill(p.line(pts, 0.24) & m, GOLD, 0.74, 0)
    cutout(s, 'skull', p)
    bone = lambda v, seed, then=None: K.plate(BONE, 0.55, v, seed=seed, line=0.45, tex=0.10, then=then)  # noqa: E731

    def front(q, f):
        if f == 'front':
            q.put(q.line([(4.3, 0), (4.8, 1.0), (4.5, 1.9)], 0.42), BONE[0], 0.8)
            q.fill(q.line([(4.3, 0), (4.8, 1.0), (4.5, 1.9)], 0.24), GOLD, 0.74, 0)
            q.fill(q.line([(1.0, 1.1), (2.6, 0.8), (3.6, 1.0)], 0.2), BONE, 0.42, 0)
    s.box('front', all=bone(0.72, 422, front))
    s.box('brow', all=bone(0.76, 423))
    s.box('cheek', all=bone(0.74, 424))
    s.box('bridge', all=bone(0.70, 425))
    s.box('gap', all=lambda w, h, f: (lambda q: q.put(q.all, '#0a0806'))(s.pic(w, h)))

    def teeth(up):
        def fn(q, f):
            if not sides(f):
                return
            n = max(2, round(q.w / 0.85))
            w = q.w / n
            for i in range(n):
                gold = up and f == 'front' and i == n - 2
                q.relief(q.rect(i * w + 0.1, 0.35 if up else -0.1, (i + 1) * w - 0.1, q.h + 0.1 if up else q.h - 0.35), GOLD if gold else IVORY, 0.72 if gold else 0.66, 0.25, line=0.3, drop=0)
                q.put(q.rect(i * w - 0.13, 0.4 if up else 0, i * w + 0.13, q.h if up else q.h - 0.4), '#17120d')
        return fn
    s.box('upper', all=bone(0.60, 426, teeth(True)))
    s.box('lower', all=bone(0.56, 427, teeth(False)))
    s.box('hinge', all=bone(0.62, 428, lambda q, f: q.relief(q.ell(q.w / 2, 0.6, 0.4), GOLD, 0.62, 0.35, line=0.45) if sides(f) else None))
    for i in range(3):
        s.box(f'spine{i}', all=K.plate(BONE, 0.4, 0.62 + 0.10 * i, seed=429, line=0.45))
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), VENOM, 3, t))
    paint_band(s, NIGHT)
    paint_cords(s, NIGHT)


# ───────────────────────────── a mask with a screen for a face ─────────────────────────────
PIXELS = {   # the faces it makes, a letter a lamp: # on, h a heart's red, p pink
    'open': ('................', '................', '..###.....###...', '..###.....###...', '..###.....###...', '..###.....###...', '................', '.p............p.', '.....#....#.....', '......####......', '................'),
    'shut': ('................', '................', '................', '................', '..###.....###...', '................', '................', '.p............p.', '.....#....#.....', '......####......', '................'),
    'happy': ('................', '................', '...#.......#....', '..#.#.....#.#...', '.#...#...#...#..', '................', '................', '.p...######...p.', '.....#hhhh#.....', '......####......', '................'),
    'love': ('................', '.hh.hh...hh.hh..', '.hhhhh...hhhhh..', '.hhhhh...hhhhh..', '..hhh.....hhh...', '...h.......h....', '................', '................', '.....#....#.....', '......####......', '................'),
    'wink': ('................', '................', '..###...........', '..###....#####..', '..###...........', '..###...........', '................', '.p............p.', '.....#...##.....', '......####......', '................'),
}
SHOW = ('open', 'open', 'open', 'shut', 'open', 'open', 'happy', 'happy', 'happy', 'open', 'wink', 'wink', 'open', 'love', 'love', 'love')


def ledmask():
    out = wings_of([(5, 0.0), (1.8, 0.0), (0.6, 0.6), (0.0, 1.8), (0.0, 7.0), (0.6, 8.6), (2.0, 9.6), (5, 9.6)], 10)
    parts = [part('head', (0, 0, 0), *slab('case', 10, 10, 1.0, out, (-5, -9.0, -5.2))),
             worn(box((-4.2, -7.9, -5.9), (8.4, 6.2, 1.0), 'screen')), worn(box((-3.0, -1.7, -5.75), (6.0, 1.2, 1.0), 'vent')), band('band', -5.4, 1.6)]
    for q in (1, -1):
        k_ = 'LR'[q < 0]
        parts.append(worn(box((-0.8, -2.0, -1.5), (1.6, 4.0, 3.0), 'pod'), box((-0.81, -1.5, -2.0), (1.62, 3.0, 4.0), 'pod'), box((0.6 if q > 0 else -0.9, -1.2, -1.2), (0.3, 2.4, 2.4), 'ring', 0.12), at=(q * 5.2, -4.6, 0.0)))
        # the ears: two outlines of light on dark plates
        ear = [(0.0, 5.0), (0.4, 2.4), (1.4, 0.0), (3.2, 1.4), (4.6, 3.2), (5.0, 5.0)]
        ear = [(x if q > 0 else 5 - x, y) for x, y in ear]
        parts.append(worn(*slab('ear' + k_, 5, 5, 0.9, ear, (-1.0 if q > 0 else -4.0, -4.6, -0.45)), at=(q * 1.3, -8.4, -4.4), rot=[-6, -q * 10, q * 8]))
    parts += shine(parts, 'screen', 'ring', 'ear', 'case')
    return {'slot': 'face', 'name': 'Maska LED', 'nameEn': 'LED mask', 'density': 4, 'frames': 16, 'fps': 4, 'parts': parts}


def paint_ledmask(s, t):
    n = round(t * 16) % 16
    p = s.pic(10, 10, seed=441)
    m = shape_of('case', p)
    p.relief(m, CARBON, 0.50, 0.7, amp=0.5, line=0.6, drop=0)
    # a line of light all round the screen, its colours go round
    hue = (np.arctan2(p.y - 4.6, p.x - 5) / math.tau + t) % 1
    rim = m & (p.inside(m) > 0.24) & (p.inside(m) < 0.52)
    for i, mat in enumerate((CYAN, VIOLET, PINKN, VIOLET)):
        p.light(rim & (np.floor(hue * 4) == i), mat, 0.36 + 0.24 * np.sin((hue * 4 % 1) * math.pi), halo=0.5)
    cutout(s, 'case', p)

    def screen(w, h, f):
        q = K.plate(CARBON, 0.4, 0.34, seed=442, line=0.5)(w, h, f)
        if f == 'front':
            q.fill(q.rect(0.2, 0.2, w - 0.2, h - 0.2), ramp('#020308', '#060912', '#0c1120'), 0.5, 0.8)
            face = PIXELS[SHOW[n]]
            for j, row in enumerate(face):
                for i, ch in enumerate(row):
                    if ch != '.':
                        x, y = 0.25 + i * 0.5, 0.36 + j * 0.5
                        lamp = q.rect(x, y, x + 0.5, y + 0.5)
                        q.light(lamp, {'#': CYAN, 'h': PINKN, 'p': PINKN}[ch], 0.42 if ch == 'p' else 0.52, dither=0, halo=0.5)
                        q.light(q.rect(x, y, x + 0.25, y + 0.25), {'#': CYAN, 'h': PINKN, 'p': PINKN}[ch], 0.52 if ch == 'p' else 0.70, dither=0)
            q._over(q.poly([(5.6, 0.2), (6.6, 0.2), (3.8, h - 0.2), (2.8, h - 0.2)]), np.array([190, 220, 255.]), 0.07)
        return q
    s.box('screen', all=screen)
    s.box('vent', all=K.plate(CARBON, 0.4, 0.52, seed=443, line=0.5, then=lambda q, f: [q.put(q.rect(x, 0.35, x + 0.25, 0.9), '#04060a') for x in np.arange(0.6, q.w - 0.5, 0.5)] and None if f == 'front' else None))
    s.box('pod', all=K.plate(CARBON, 0.5, 0.56, seed=444, line=0.5))

    def ring(w, h, f):
        z = K.plate(CARBON, 0.3, 0.4, seed=445, line=0.4)(w, h, f)
        if f in ('left', 'right'):
            r = np.hypot(z.x - w / 2, z.y - h / 2)
            z.light((r < 1.15) & (r > 0.62), PINKN if f == 'left' else CYAN, 0.66, halo=0.5)
        return z
    s.box('ring', all=ring)
    for k_, mat in (('earL', PINKN), ('earR', CYAN)):
        z = s.pic(5, 5, seed=446)
        m = shape_of(k_, z)
        z.relief(m, CARBON, 0.46, 0.5, line=0.55, drop=0)
        d = z.inside(m)
        z.light(m & (d > 0.24) & (d < 0.53) & (z.y < 4.6), mat, 0.44 + 0.12 * math.sin(math.tau * t * 2), halo=0.7)
        z.light(m & (d > 1.05), mat, 0.26, alpha=0.6)
        cutout(s, k_, z)
    paint_band(s, CARBON, STEEL, high=1.6, seed=447)


# ───────────────────────────── round the neck ─────────────────────────────
def breast(*boxes, at=(0, 0, 0), **more):
    """A piece on the chest: gone under a chestplate."""
    return part('body', at, *boxes, hide='chest', **more)


def at_place(p, c):
    """The same part hung at another point: its boxes move instead."""
    off = turned(*p.get('rot', (0, 0, 0))).T @ (np.array(p['pivot'], float) - np.array(c, float))
    return {**p, 'pivot': list(c), 'boxes': [{**b, 'origin': list(r4(*(np.array(b['origin'], float) + off)))} for b in p['boxes']]}


def necklace(line, step, wide, deep, tex, z=-3.0, tilt=0.0):
    """Links laid along a line on the breast ((x, y) …, its left half from the shoulder to the middle; mirrored for the right)."""
    pts = np.array(spline(line, n=14))
    seg = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))])
    n = max(2, round(seg[-1] / step))
    out = []
    for i in range(n):
        d = (i + 0.5) / n * seg[-1]
        x, y = (np.interp(d, seg, pts[:, c]) for c in (0, 1))
        x2, y2 = (np.interp(min(seg[-1], d + 0.2), seg, pts[:, c]) for c in (0, 1))
        deg = math.degrees(math.atan2(y2 - y, x2 - x))
        for q in (1, -1):
            flat = i % 2 == 0
            w, h = (step * 1.18, wide) if flat else (step * 0.92, wide * 0.62)
            out.append(breast(box(r4(-w / 2, -h / 2, -deep / 2 - (0.0 if flat else 0.18)), r4(w, h, deep if flat else deep * 1.25), tex if flat else tex + '2'), at=r4(x * q, y, z), rot=[0, 0, round((deg + tilt) * q, 2)]))
    return out


def over_shoulders(tex, wide=1.2, deep=0.9, x=3.35):
    """What lies on the shoulders and goes round behind the neck."""
    return [breast(*[box((q * x - wide / 2, -0.55, -3.1), (wide, deep, 6.0), tex) for q in (-1, 1)], box((-x - wide / 2, -0.55, 2.2), (2 * x + wide, 1.3, deep), tex + 'back'))]


DIAMOND = ramp('#6c8cb8', '#9fc0e4', '#cfe6fa', '#eef8ff', '#ffffff')


def goldchain():
    parts = over_shoulders('cable', 1.35, 0.95) + necklace([(-3.5, 0.0), (-3.1, 1.9), (-1.9, 3.5), (-0.5, 4.3)], 1.28, 1.4, 0.7, 'link', -3.0)
    # a golden hammer as big as a fist, set with stones
    c = (0, 4.2, -3.2)
    parts += [breast(box((-0.55, -0.6, -0.35), (1.1, 1.4, 0.7), 'loop'), at=c, anim='dangle', rate=0.16),
              breast(box((-2.7, 0.6, -0.9), (5.4, 2.5, 1.5), 'head'), box((-3.1, 0.4, -1.05), (0.9, 2.9, 1.8), 'cap'), box((2.2, 0.4, -1.05), (0.9, 2.9, 1.8), 'cap'), box((-0.6, 3.0, -0.65), (1.2, 2.8, 1.1), 'haft'), box((-0.85, 5.6, -0.85), (1.7, 0.9, 1.5), 'cap2'), at=c, anim='dangle', rate=0.16),
              breast(box((-0.95, 0.95, -1.35), (1.9, 1.8, 0.7), 'stone'), at=c, anim='dangle', rate=0.16, glow=True),
              glint('body', (-2.0, 5.0, -4.7), 0.4, 1.5, 0.56, hide='chest'), glint('body', (2.4, 1.9, -4.0), 2.7, 2.2, 0.4, hide='chest')]
    return {'slot': 'neck', 'name': 'Złoty łańcuch', 'nameEn': 'Gold chain', 'density': 4, 'parts': parts}


def paint_goldchain(s, t):
    def link(q, f):
        if f == 'front':
            q.put(q.line([(q.w * 0.30, q.h * 0.62), (q.w * 0.68, q.h * 0.40)], 0.3), '#4a2406')
            q.fill(q.line([(q.w * 0.2, q.h * 0.28), (q.w * 0.5, q.h * 0.2)], 0.2), GOLD, 0.98, 0)
    s.box('link', all=K.plate(GOLD, 0.4, 0.60, seed=501, line=0.5, tex=0.04, amp=0.6, then=link))
    s.box('link2', all=K.plate(GOLD, 0.3, 0.46, seed=502, line=0.55, tex=0.04, amp=0.6))

    def cable(q, f):
        long = q.x if q.w > q.h else q.y
        c = (long / 1.28) % 1
        q.fill(c < 0.2, GOLD, 0.16, 0)
        q.fill((c > 0.3) & (c < 0.5), GOLD, 0.86, 0)
    s.box('cable', all=K.plate(GOLD, 0.35, 0.58, seed=503, line=0.45, tex=0.04, then=cable))
    s.box('cableback', all=K.plate(GOLD, 0.35, 0.58, seed=504, line=0.45, tex=0.04, then=cable))
    gold = K.plate(GOLD, 0.45, 0.60, seed=505, line=0.5, tex=0.05, amp=0.55)

    def head(q, f):
        if f == 'front':
            for x in (0.9, 4.5):
                q.fill(q.poly([(x, 0.55), (x + 0.5, 1.25), (x, 1.95), (x - 0.5, 1.25)]), DIAMOND, 0.72, 0)
                q.fill(q.poly([(x, 0.55), (x, 1.25), (x - 0.5, 1.25)]), DIAMOND, 0.97, 0)
    s.box('head', all=K.plate(GOLD, 0.45, 0.60, seed=506, line=0.5, tex=0.05, amp=0.55, then=head))
    for k_ in ('cap', 'cap2', 'loop'):
        s.box(k_, all=gold)

    def haft(q, f):
        c = ((q.y + q.x * 0.7) / 0.9) % 1
        q.fill(c < 0.22, GOLD, 0.2, 0)
    s.box('haft', all=K.plate(GOLD, 0.35, 0.60, seed=507, line=0.45, then=haft))
    s.box('stone', all=gem(RUBY, 0.5, lit_=True))
    star(s, SPARK)


# ───────────────────────────── a champion's medal ─────────────────────────────
RIBBON = ramp('#041448', '#0a2684', '#1440c0', '#2f68ee', '#74a0ff', '#c4d8ff')


def medal():
    parts = over_shoulders('sash', 2.0, 0.5, 2.9)
    for q in (-1, 1):   # the ribbon: two broad bands that meet over the ring
        parts.append(breast(box((-1.15, -0.4, -0.2), (2.3, 5.6, 0.4), 'ribbon' + 'RL'[q > 0]), at=(q * 2.75, -0.1, -2.95 - 0.12 * q), rot=[0, 0, q * 28]))
    c = (0, 4.3, -3.3)
    hang = {'anim': 'dangle', 'rate': 0.2}
    parts += [breast(box((-1.0, -0.5, -0.45), (2.0, 1.3, 0.8), 'ring'), at=c, **hang),
              *[{**breast(**hang), **{k: v for k, v in at_place(part('body', (0, c[1] + 4.7, c[2]), box((-3.1, -3.1, -0.45 - 0.03 * i), (6.2, 6.2, 0.6), 'rays'), rot=[0, 0, 45 * i]), c).items() if k in ('rot', 'boxes')}, 'pivot': list(c)} for i in (0, 1)],
              breast(*slab('disc', 6, 6, 0.6, [(3 + 2.8 * math.cos(i * math.tau / 24), 3 + 2.8 * math.sin(i * math.tau / 24)) for i in range(24)], (-3, 1.7, -0.95)), at=c, **hang),
              breast(box((-0.95, 3.75, -1.35), (1.9, 1.9, 0.7), 'stone'), at=c, rot=[0, 0, 0], glow=True, **hang),
              glint('body', (2.0, 6.6, -4.8), 0.3, 1.6, 0.6, hide='chest')]
    return {'slot': 'neck', 'name': 'Medal', 'nameEn': 'Medal', 'density': 4, 'parts': parts}


def paint_medal(s, t):
    def ribbon(q, f):
        w, h = q.w, q.h
        along = q.x if w > h else q.y
        across, wide = (q.y, h) if w > h else (q.x, w)
        if wide < 1.5:
            return
        q.fill(np.abs(across - wide / 2) < 0.26, IVORY, 0.8, 0)
        q.fill((across < 0.3) | (across > wide - 0.3), GOLD, 0.62, 0)
        q.shade(((along * 0.8 + across) % 2.6) < 0.4, 0.9)
    for k_ in ('ribbonL', 'ribbonR', 'sash', 'sashback'):
        s.box(k_, all=K.plate(RIBBON, 0.35, 0.50, seed=511, line=0.45, tex=0.05, then=ribbon))
    s.box('ring', all=K.plate(GOLD, 0.4, 0.62, seed=512, line=0.5, then=lambda q, f: q.put(q.rect(0.45, 0.45, q.w - 0.45, q.h - 0.35), '#2a1404') if f == 'front' else None))
    def rays(p, f):
        if f == 'front':   # each point of the star with a ridge: one side of it bright, the other dark
            u, v = p.x - p.w / 2, p.y - p.h / 2
            side = np.where(np.abs(u) > np.abs(v), v * np.sign(u), -u * np.sign(v))
            p.fill(p.rect(0.3, 0.3, p.w - 0.3, p.h - 0.3), GOLD, np.where(np.abs(np.abs(u) - np.abs(v)) < 0.2, 0.92, np.where(side > 0, 0.44, 0.66)), 0.25)
    s.box('rays', all=K.plate(GOLD, 0.35, 0.56, seed=513, line=0.5, then=rays))
    q = s.pic(6, 6, seed=514)
    m = shape_of('disc', q)
    r = np.hypot(q.x - 3, q.y - 3)
    q.relief(m, GOLD, 0.42, 0.4, amp=0.5, line=0.55, drop=0)
    q.relief(m & (r > 2.25), GOLD, 0.72, 0.3, amp=0.5, line=0.4, drop=0.4)
    for g in (-1, 1):   # laurel round the stone
        for i in range(5):
            th = math.radians(118 - i * 38)
            x, y = 3 + g * math.cos(th) * 1.72, 3 + math.sin(th) * 1.72
            leaf = q.poly(K.turn([(x - 0.55, y), (x, y - 0.3), (x + 0.55, y), (x, y + 0.3)], math.degrees(math.atan2(math.cos(th), -g * math.sin(th))) + 24 * g, x, y))
            q.fill(leaf, GOLD, 0.90 - 0.05 * i, 0)
    cutout(s, 'disc', q)
    s.box('stone', all=gem(RUBY, 0.5, lit_=True))
    star(s, GILT)


# ───────────────────────────── a scarf somebody knitted ─────────────────────────────
CREAM = ramp('#8e7c68', '#bda98e', '#dfcfb4', '#f4e8d2', '#fffaf0')


def scarf():
    parts = [part('body', (0, 0, 0), box((-4.8, 0.1, -4.0), (9.6, 2.7, 2.2), 'wrap'), box((-4.8, 0.1, 1.8), (9.6, 2.7, 2.2), 'wrap'), box((-5.7, -1.0, -3.5), (1.9, 1.9, 7.0), 'turn'), box((3.8, -1.0, -3.5), (1.9, 1.9, 7.0), 'turn')),
             part('body', (0, 0, 0), box((-5.0, -1.3, -5.25), (10.0, 2.0, 1.75), 'upper'), box((-5.0, -1.5, 3.5), (10.0, 2.25, 1.75), 'upper'), box((-5.6, -1.5, -4.2), (1.3, 2.0, 8.4), 'upside'), box((4.3, -1.5, -4.2), (1.3, 2.0, 8.4), 'upside'), rot=[0, 0, 0]),
             breast(box((-1.5, -1.5, -0.8), (3.0, 3.2, 1.6), 'knot'), at=(2.2, 1.6, -4.3), rot=[0, 0, 14])]
    # one end in front, one behind that blows in the wind, in two lengths
    parts.append(breast(box((-1.8, 0, -0.45), (3.6, 7.6, 0.9), 'end'), box((-1.8, 7.5, -0.35), (3.6, 1.3, 0.7), 'fringe'), at=(1.9, 2.6, -3.9), rot=[3, 0, 5], anim='dangle', rate=0.35))
    me = len(parts)
    a = turned(16, 0, 9)
    parts.append(part('body', (-1.8, 1.8, 3.6), box((-1.8, 0, -0.45), (3.6, 6.2, 0.9), 'tail'), rot=[16, 0, 9], anim='dangle', rate=0.8, phase=1.1))
    parts.append(part('body', r4(*(np.array([-1.8, 1.8, 3.6]) + a @ np.array([0, 6.1, 0]))), box((-1.8, 0, -0.44), (3.6, 5.4, 0.88), 'tail2'), box((-1.8, 5.3, -0.35), (3.6, 1.3, 0.7), 'fringe'), rot=[8, 0, 4], anim='dangle', rate=1.3, phase=1.9, parent=me))
    return {'slot': 'neck', 'name': 'Szalik', 'nameEn': 'Scarf', 'density': 4, 'parts': parts}


def paint_scarf(s, t):
    def knit(way, off=0.0, band=3.0):
        """Knitted stitches, a V each, in broad stripes that run across it."""
        def fn(w, h, f):
            q = s.pic(w, h, seed=521)
            along, across = (q.x, q.y) if (way == 'x' and sides(f)) else (q.y, q.x)
            if f in ('left', 'right') and way == 'x' or f in ('top', 'bottom') and way == 'z':
                along, across = q.y, q.x
            if f in ('top', 'bottom') and way == 'x':
                along, across = q.x, q.y
            if way == 'z' and f in ('left', 'right'):
                along, across = q.x, q.y
            u = (across / 1.0) % 1
            v = ((along + np.abs(u - 0.5) * 0.9) / 0.75) % 1
            cream = (((along + off) / band) % 2) >= 1
            lit_ = 0.56 + K.FACE_LIGHT[f] + 0.24 * np.sin(v * math.pi) - 0.24 * (np.abs(u - 0.5) > 0.38) - 0.10 * (v < 0.2)
            q.fill(q.all, CRIMSON, lit_ - 0.16, 0.15)
            q.fill(cream, CREAM, lit_ + 0.10, 0.15)
            rim_ = q.edge_all()
            if way == 'y' and off:
                rim_ = rim_ & (q.x < 0.25) | rim_ & (q.x > w - 0.25)
            q._over(rim_, CRIMSON[0], 0.35)
            return q
        return fn
    s.box('wrap', all=knit('x'))
    s.box('upper', all=knit('x', 1.6))
    s.box('turn', all=knit('z', 0.8))
    s.box('upside', all=knit('z', 2.0))
    s.box('knot', all=knit('y', 0.5, 9))
    s.box('end', all=knit('y', 0.0, 2.4))
    s.box('tail', all=knit('y', 4.8, 2.4))
    s.box('tail2', all=knit('y', 6.1 + 4.8, 2.4))

    def fringe(w, h, f):
        q = s.pic(w, h, seed=522)
        if not sides(f):
            return q
        n = np.floor(q.x / 0.5).astype(int)
        q.fill((q.x % 0.5 < 0.3) & (q.y < h - 0.3 * (n % 2)), CREAM, 0.62 + K.FACE_LIGHT[f] - 0.2 * q.y / h, 0.2)
        return q
    s.box('fringe', all=fringe)


# ───────────────────────────── a dragon's eye that looks about ─────────────────────────────
IRIS = ramp('#4a0a02', '#a02404', '#f05a08', '#ff9c1c', '#ffd858', '#fff8c8')


def eyeamulet():
    parts = over_shoulders('cable', 1.15, 0.8) + necklace([(-3.4, 0.0), (-3.0, 1.9), (-1.9, 3.3), (-1.4, 3.8)], 1.1, 1.05, 0.6, 'link', -3.0)
    c = (0, 5.6, -3.2)
    oval = [(4 + 3.3 * math.cos(i * math.tau / 24), 3.5 + 2.7 * math.sin(i * math.tau / 24)) for i in range(24)]
    hang = {'anim': 'dangle', 'rate': 0.14}
    parts += [breast(*slab('set', 8, 7, 0.8, oval, (-4, -3.5, -0.6)), at=c, **hang),
              breast(box((-2.6, -1.35, -1.35), (5.2, 2.7, 1.1), 'eye'), box((-1.9, -1.85, -1.38), (3.8, 3.7, 1.1), 'eye'), at=c, **hang)]
    parts += [{**p, 'boxes': [{**b, 'tex': b['tex'] + '_g', 'inflate': 0.04} for b in p['boxes']], 'glow': True} for p in parts[-1:]]
    # five claws that hold it
    for deg, ln in ((0, 2.6), (66, 2.6), (-66, 2.6), (138, 2.6), (-138, 2.6)):
        a = math.radians(deg)
        x, y = math.sin(a) * 3.7, -math.cos(a) * 3.1
        root = np.array([c[0] + x, c[1] + y, c[2] - 0.3])
        inward = np.array([-x, -y, 0]) / math.hypot(x, y)
        knee = root + inward * 0.35 + np.array([0, 0, -1.5])
        # (each hangs where the whole jewel hangs, so all of it swings as one)
        for a_, b_, th, k_ in ((root - inward * 0.5, knee, 1.1, 'claw0'), (knee, knee + inward * ln * 0.24 + np.array([0, 0, -0.30]), 0.8, 'claw1'), (knee + inward * ln * 0.22 + np.array([0, 0, -0.28]), knee + inward * ln * 0.42 + np.array([0, 0, 0.1]), 0.55, 'claw2')):
            parts.append({**breast(**hang), **{k: v for k, v in at_place(rod('body', a_, b_, th, k_, over=0.15), c).items() if k in ('rot', 'boxes')}, 'pivot': list(c)})
    parts += [breast(box((-0.55, 0, -0.35), (1.1, 1.3, 0.7), 'drop0'), box((-0.4, 1.2, -0.25), (0.8, 1.2, 0.5), 'drop1'), at=(0, 8.35, -3.4), anim='dangle', rate=0.5), glint('body', (-1.6, 4.4, -5.0), 0.7, 1.9, 0.42, hide='chest')]
    return {'slot': 'neck', 'name': 'Oko smoka', 'nameEn': 'Eye of the dragon', 'density': 4, 'frames': 16, 'fps': 5, 'parts': parts}


#: where it looks, frame after frame (sideways, up and down, how far it is shut)
LOOK = ((0, 0, 0), (0, 0, 0), (0, 0, 0), (0.9, 0.1, 0), (1.1, 0.1, 0), (1.1, 0.1, 0), (1.1, 0.1, 0), (0, 0, 0.6), (0, 0, 1), (0, 0, 0.5), (-0.9, 0.2, 0), (-1.1, 0.2, 0), (-1.1, 0.2, 0), (-0.4, -0.3, 0), (0, 0, 0), (0, 0, 0))


def paint_eyeamulet(s, t):
    dx, dy, shut = LOOK[round(t * 16) % 16]
    dark = ramp('#0a070e', '#1a121f', '#2f2238', '#4b3857', '#6d567c', '#9a82aa')
    s.box('link', all=K.plate(dark, 0.4, 0.56, seed=531, line=0.5, amp=0.6, then=lambda q, f: q.put(q.rect(q.w * 0.3, q.h * 0.36, q.w * 0.7, q.h * 0.64), '#050307') if f == 'front' else None))
    s.box('link2', all=K.plate(GOLD, 0.3, 0.52, seed=532, line=0.5, amp=0.6))

    def cable(q, f):
        long = q.x if q.w > q.h else q.y
        q.fill((long / 1.1) % 2 < 0.8, GOLD, 0.55 + K.FACE_LIGHT[f], 0.2)
    for k_ in ('cable', 'cableback'):
        s.box(k_, all=K.plate(dark, 0.35, 0.52, seed=533, line=0.45, then=cable))
    p = s.pic(8, 7, seed=534)
    m = shape_of('set', p)
    p.relief(m, GOLD, 0.52, 0.6, amp=0.5, line=0.55, drop=0, tex=(p.noise(0.9, 3, 2) - 0.5) * 0.12)
    cutout(s, 'set', p)
    for i in range(3):
        s.box(f'claw{i}', all=K.plate(IVORY if i == 2 else GOLD, 0.4, 0.58 + 0.04 * i, seed=535, line=0.5))

    def eye(w, h, f):
        q = s.pic(w, h, seed=537)
        if f != 'front':
            q.fill(q.all, SKINR, 0.4 + K.FACE_LIGHT[f], 0.3)
            return q
        x, y = q.x - w / 2, q.y - h / 2
        d = np.hypot((x - dx) / 1.55, (y - dy) / 1.45)
        a = np.arctan2(y - dy, x - dx)
        # the iris: rays of fire round a slit
        v = 0.86 - 0.62 * d + 0.10 * np.sin(a * 13) + 0.06 * np.sin(a * 5 + 1)
        q.light(q.all, IRIS, np.clip(v, 0.04, 0.98), dither=0.4)
        slit = np.abs(x - dx) < 0.42 * np.sqrt(np.clip(1 - ((y - dy) / 1.5) ** 2, 0, 1))
        q.put(slit, '#0c0204')
        q.light(q.ell(w / 2 + dx * 0.7 - 0.75, h / 2 + dy - 0.7, 0.32), IRIS, 0.99, dither=0)
        # the lids: scaly skin, they come from above and below
        wide = 1.62 * np.clip(1 - (np.abs(x + 0.1) / 2.5) ** 2, 0, 1) ** 0.75
        up, low = -wide * (1 - shut), wide * 0.86 * (1 - shut)
        lid = (y < up) | (y > low)
        q.fill(lid, SKINR, np.where(y < up, 0.60, 0.36) + 0.16 * np.sin((x + (np.floor(y / 0.5) % 2) * 0.4) * 7.5), 0.2)
        q.put(((np.abs(y - up) < 0.14) | (np.abs(y - low) < 0.13)), '#1a0410')
        return q
    s.box('eye', all=eye)
    s.box('drop0', all=gem(IRIS, 0.42))
    s.box('drop1', all=gem(IRIS, 0.50))
    star(s, ramp('#ff9c1c', '#ffe49c', '#ffffff'))


SKINR = ramp('#1c0818', '#3a1030', '#621c48', '#8e3060', '#bc5478', '#e89098')


# ───────────────────────────── a snake that lives round one's neck ─────────────────────────────
JADE = ramp('#02180e', '#06341c', '#0c5a2c', '#168a40', '#30b85a', '#74e08a', '#c8f8c4')
BELLY = ramp('#6a5a1c', '#a08c34', '#d2bc58', '#f0e08e', '#fffad0')
COILS = ((-1.0, 9.0, -2.9), (-2.4, 7.4, -3.1), (-2.5, 5.2, -3.3), (-3.4, 2.8, -3.6), (-4.9, 0.0, -3.3), (-5.5, -1.0, -0.8), (-5.3, -1.0, 1.6), (-3.6, 0.2, 3.5), (0.0, 1.2, 4.0), (3.6, 0.2, 3.5), (5.3, -1.0, 1.6), (5.5, -1.0, -0.8), (4.6, 0.2, -3.2), (2.4, 1.6, -4.0), (0.0, 2.1, -4.3),
         (-2.6, 1.4, -4.6), (-5.0, -0.8, -4.2), (-6.2, -2.4, -1.0), (-5.8, -2.7, 2.0), (-3.6, -1.9, 4.6), (0.0, -1.2, 5.3), (3.6, -1.9, 4.8), (5.8, -2.7, 2.2), (6.5, -2.4, -0.6), (6.8, -2.2, -2.6), (6.7, -2.6, -4.2))


def curve3(pts, step):
    """A smooth line through points in space, as points `step` apart."""
    flat = [spline([(p[i], p[j]) for p in pts], n=12) for i, j in ((0, 1), (2, 1))]
    line = np.array([(a[0], a[1], b_[0]) for a, b_ in zip(*flat)])
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    n = round(far[-1] / step)
    return np.stack([np.interp(np.linspace(0, far[-1], n + 1), far, line[:, c]) for c in range(3)], 1)


def snake():
    line = curve3(COILS, 1.75)
    n = len(line) - 1
    parts = []
    for i in range(n):
        f = i / n
        th = round(min(2.0, 0.7 + 1.9 * f ** 0.55) * 5) / 5 if f < 0.9 else 1.8
        a, b = np.array(line[i]), np.array(line[i + 1])
        b = a + (b - a) / np.linalg.norm(b - a) * 1.75
        coil = rod('body', a, b, th, f'coil{i % 4}', over=0.3)
        if a[1] > 0.6 and a[2] < 0 and f < 0.3:
            coil['hide'] = 'chest'   # (its tail lies on the breast: under a chestplate)
        parts.append(coil)
    neck = r4(*line[-1])
    look = turned(8, 8, 0)
    hd = lambda *boxes, **more: {**part('body', neck, *boxes, rot=angles(look), anim='dangle', rate=0.7, phase=0.5), **more}  # noqa: E731
    parts += [hd(box((-1.5, -1.6, -2.6), (3.0, 1.7, 3.4), 'skull'), box((-1.15, -1.4, -4.2), (2.3, 1.3, 1.8), 'snout'), box((-1.2, 0.0, -3.9), (2.4, 0.6, 3.6), 'jaw'), box((-1.8, -1.2, -1.4), (3.6, 1.3, 2.0), 'cheeks')),
              hd(box((-1.62, -1.35, -2.2), (0.5, 0.75, 0.95), 'eye'), box((1.12, -1.35, -2.2), (0.5, 0.75, 0.95), 'eye'), glow=True),
              hd(box((-1.7, -1.85, -2.3), (1.0, 0.5, 1.5), 'ridge'), box((0.7, -1.85, -2.3), (1.0, 0.5, 1.5), 'ridge'))]
    parts.append({**part('body', r4(*(np.array(neck) + look @ np.array([0, -0.15, -4.0]))), box((-0.5, 0, -2.6), (1.0, 0, 2.6), 'tongue'), rot=angles(look @ turned(-12, 0, 0))), 'anim': 'flicker', 'phase': 0.8})
    return {'slot': 'neck', 'name': 'Wąż na szyi', 'nameEn': 'Snake round the neck', 'density': 4, 'parts': parts}


def paint_snake(s, t):
    def coil(j):
        def fn(w, h, f):
            q = s.pic(w, h, seed=571)
            y = q.y + j * 1.75
            c = np.abs(q.x - w / 2) / max(0.5, w / 2)
            # small scales; a chain of golden lozenges with a black rim runs down its back, spots on its flanks
            scale_ = (np.sin(q.x * 9.4 + np.floor(q.y / 0.5) * 1.57) > 0.2) * 0.12
            q.fill(q.all, JADE, 0.56 + K.FACE_LIGHT[f] - 0.24 * c + scale_ - 0.06, 0.2)
            d = np.abs((y % 3.5) - 1.75) / 1.75 + np.abs(q.x - w / 2) / max(0.7, w * 0.62)
            q.fill(d < 0.80, JADE, 0.04, 0)
            q.fill(d < 0.56, BELLY, 0.62 + K.FACE_LIGHT[f] + scale_ * 0.7, 0)
            q.fill(d < 0.20, CRIMSON, 0.52, 0)
            return q
        return fn
    for j in range(4):
        s.box(f'coil{j}', all=coil(j))

    def scaled(v, then=None):
        def fn(w, h, f):
            q = K.plate(JADE, 0.5, v, seed=572, line=0.45, tex=0.06)(w, h, f)
            q.fill((np.sin(q.x * 9.4 + np.floor(q.y / 0.5) * 1.57) > 0.5) & (q.a > 0), JADE, v + 0.16 + K.FACE_LIGHT[f], 0, 0.6)
            then and then(q, f)
            return q
        return fn
    s.box('skull', all=scaled(0.58, lambda q, f: (q.fill(q.poly([(q.w / 2, 0.2), (q.w / 2 + 0.8, 1.6), (q.w / 2, 3.2), (q.w / 2 - 0.8, 1.6)]), JADE, 0.05, 0), q.fill(q.poly([(q.w / 2, 0.6), (q.w / 2 + 0.45, 1.6), (q.w / 2, 2.7), (q.w / 2 - 0.45, 1.6)]), BELLY, 0.7, 0)) if f == 'top' else None))
    s.box('snout', all=scaled(0.62, lambda q, f: [q.put(q.rect(x, 0.35, x + 0.25, 0.6), '#021008') for x in (0.55, 1.5)] and None if f == 'front' else None))
    s.box('cheeks', all=scaled(0.54))
    s.box('jaw', all=K.plate(BELLY, 0.3, 0.60, seed=573, line=0.4))
    s.box('ridge', all=K.plate(JADE, 0.3, 0.72, seed=574, line=0.5))

    def eye(w, h, f):
        q = s.pic(w, h, seed=575)
        q.light(q.all, IRIS, 0.80)
        q.put(np.abs(q.x - w / 2) < 0.14, '#140404')
        return q
    s.box('eye', all=eye)
    z = s.pic(1.0, 2.6, seed=576)
    z.fill(z.line([(0.5, 2.7), (0.5, 1.0)], 0.3) | z.line([(0.5, 1.1), (0.15, 0.1)], 0.25) | z.line([(0.5, 1.1), (0.85, 0.1)], 0.25), SILK, 0.62, 0)
    s.box('tongue', top=z, bottom=z)


# ───────────────────────────── round the whole player ─────────────────────────────
GROUND = 23.7
ARCANE = ramp('#1c0660', '#4512b0', '#7a2cf0', '#ac62ff', '#d8a8ff', '#f4e4ff', '#ffffff')


def ground(at, anim, *boxes, **more):
    """A part of an aura: it stands on the ground and does not turn with the body."""
    return {'bone': 'root', 'pivot': list(r4(*at)), 'anim': anim, 'boxes': list(boxes), **more}


def disc(size, tex, y, fold=2, **more):
    """A picture on the ground out of four quarters, each a standing pane turned over (a lying box would need twice the room on the texture).
    A pattern that comes again `fold` times (2 or 4) needs only its first two quarters – or one – on the texture."""
    half = size / 2
    return [ground((0, y, 0), 'spin', box((0, 0, 0), (half, half, 0), f'{tex}{i % (4 // fold)}'), rot=[90, i * 90, 0], glow=True, **more) for i in range(4)]


def upright(p):
    """A picture seen from above as the pane under it wants it: its far edge below."""
    out = K.Pic(p.w, p.h, p.k)
    for f in ('rgb', 'a', 'g'):
        getattr(out, f)[:] = getattr(p, f)[::-1]
    return out


def lay_disc(s, tex, pic, fold=2):
    """The whole picture, painted from above; its quarters go on the texture."""
    half = pic.w / 2
    for i in range(4 // fold):
        q = K.Pic(pic.w, pic.h, pic.k)
        for f in ('rgb', 'a', 'g'):
            getattr(q, f)[:] = np.rot90(getattr(pic, f), -i)
        s.pane(f'{tex}{i}', upright(bit(q, half, 0, half, half)))


def wall(y, r, n, high, tex, step, rate, phase=0.0, **more):
    """A standing ribbon round the player out of n flat pieces (its picture comes again every `step`), its foot at y; it goes round."""
    wide, r = piece_of(r, n)
    return [ground((0, y, 0), 'spin', box((-wide / 2, -high, r), (wide, high, 0), f'{tex}{i % step}'), rot=[0, i * 360 / n, 0], rate=rate, phase=phase, glow=True, **more) for i in range(n)]


def ribbon(s, tex, r, n, high, step, seed=0):
    """The picture of such a wall: as long as `step` pieces, its ends meet."""
    wide, _ = piece_of(r, n)
    return s.pic(wide * step, high, wrap=True, seed=seed), wide


def hang_ribbon(s, tex, pic, wide, step):
    for i in range(step):
        s.pane(f'{tex}{i}', pic.crop(i * wide, (i + 1) * wide))


def rings(p, c, mat, *lines, alpha=1.0):
    """Circles of light: (radius, half its width, how bright)."""
    for r, w, v in lines:
        p.light(K.ring_band(p, c, r - w, r + w), mat, v, alpha=alpha)


def halo_of(p, c, r0, wide, mat, v=0.4, alpha=0.45):
    d = np.hypot(p.x - c, p.y - c)
    f = np.clip(1 - np.abs(d - r0) / wide, 0, 1)
    p.light((f > 0.03) & (d < c), mat, v, alpha=f ** 1.6 * alpha)
    return d


def runes_round(p, c, r, n, mat, v=0.86, size=0.42, first=0, skip=()):
    for i in range(n):
        if i in skip:
            continue
        th = (i + 0.5) / n * math.tau
        cx, cy = c + r * math.cos(th), c + r * math.sin(th)
        a, b = math.cos(th + math.pi / 2), math.sin(th + math.pi / 2)
        gx, gy = ((p.x - cx) * a + (p.y - cy) * b) / size + 2, (-(p.x - cx) * b + (p.y - cy) * a) / size + 2
        ok = (gx >= 0) & (gx < 4) & (gy >= 0) & (gy < 4)
        tb = np.array([[ch == '#' for ch in row] for row in RUNES[(i * 5 + first) % 6]])
        m = np.zeros_like(ok)
        m[ok] = tb[gy[ok].astype(int), gx[ok].astype(int)]
        p.light(m, mat, v)


def outline(p, pts, w, mat, v, closed=True):
    p.light(p.line(pts + pts[:1] if closed else pts, w), mat, v)


def sparks(spots, tex='star'):
    """Lights that go round: (height, how far, size, pace)."""
    return [ground((0, y, r), 'orbit', box((-3.5, -3.5, 0), (7, 7, 0), tex), box((0, -3.5, -3.5), (0, 7, 7), tex + 'side'), scale=k_, phase=round(i * 2.4, 3), rate=rate, glow=True) for i, (y, r, k_, rate) in enumerate(spots)]


# ───────────────────────────── a magic circle ─────────────────────────────
def magiccircle():
    parts = disc(28, 'circle', GROUND, rate=0.4) + disc(16, 'inner', GROUND - 0.35, 4, rate=-0.9)
    # at the six points of the star: a cut crystal over a beam of light
    for i in range(6):
        a = i * math.tau / 6
        x, z = 11.0 * math.sin(a), 11.0 * math.cos(a)
        parts.append(ground((x, GROUND, z), '', box((-1.1, -11, 0), (2.2, 11, 0), 'beam'), box((0, -11, -1.1), (0, 11, 2.2), 'beamside'), parent=0, rot=[0, math.degrees(a), 0], glow=True))
        y = GROUND - (9.5 if i % 2 else 13.0)
        up, down = spike('root', (0, 0, 0), 3.6, 1.8, 'ca'), spike('root', (0, 0, 0), 2.6, 1.8, 'ca')
        parts.append(ground((x, y, z), 'float', *up['boxes'], *[{**b, 'origin': [b['origin'][0], -b['origin'][1] - b['size'][1], b['origin'][2]]} for b in down['boxes']], parent=0, phase=round(i * 1.3, 2), rate=1.2, rot=[0, 45, 0], glow=True))
    # two belts of runes, one inside the other, that go round against each other
    parts += wall(GROUND - 3.4, 12.6, 12, 2.6, 'belt', 6, -0.75) + wall(GROUND - 20.0, 10.4, 12, 2.0, 'high', 6, 1.0, 0.4)
    parts += sparks(((20, 12, 0.36, 0.9), (13, 9, 0.28, -0.8), (6, 13, 0.4, 0.7), (-2, 10, 0.3, -1.0), (-7, 8, 0.34, 0.8), (16, 14, 0.26, -0.6)))
    return {'slot': 'aura', 'name': 'Magiczny krąg', 'nameEn': 'Magic circle', 'density': 4, 'parts': parts}


def paint_magiccircle(s, t):
    p = s.pic(28, 28, seed=601)
    halo_of(p, 14, 11.0, 3.4, ARCANE, 0.30, 0.5)
    rings(p, 14, ARCANE, (13.65, 0.22, 0.80), (13.1, 0.12, 0.5), (10.2, 0.12, 0.5), (9.75, 0.22, 0.76))
    tri = lambda r, a0: [(14 + r * math.cos(a0 + j * math.tau / 3), 14 + r * math.sin(a0 + j * math.tau / 3)) for j in range(3)]  # noqa: E731
    for a0 in (math.pi / 2, -math.pi / 2):
        outline(p, tri(12.6, a0), 0.42, ARCANE, 0.72)
        outline(p, tri(10.9, a0), 0.22, ARCANE, 0.42)
    # a little circle on every point of the star, a crescent or a sun in it
    for i in range(6):
        a = math.pi / 2 + i * math.tau / 6
        x, y = 14 + 11.0 * math.cos(a), 14 + 11.0 * math.sin(a)
        d = np.hypot(p.x - x, p.y - y)
        p.cut(d < 1.95)
        p.light(d < 1.9, ARCANE, 0.18, alpha=0.6)
        p.light(np.abs(d - 1.75) < 0.2, ARCANE, 0.80)
        if i % 2:
            p.light(p.ell(x, y, 1.0) & ~p.ell(x + 0.55, y - 0.2, 0.85), CYAN, 0.66)
        else:
            p.light(p.poly(K.star_pts(x, y, 1.25, 0.5, 6)), CYAN, 0.66)
    # (two runes between each two of the little circles – where a circle is there is no room)
    near = lambda j: min(((j + 0.5) * 15 - 30) % 60, 60 - ((j + 0.5) * 15 - 30) % 60) < 16  # noqa: E731
    runes_round(p, 14, 11.65, 24, CYAN, 0.62, 0.40, 1, skip={j for j in range(24) if near(j)})
    lay_disc(s, 'circle', p)
    q = s.pic(16, 16, seed=602)
    d = np.hypot(q.x - 8, q.y - 8)
    q.light(d < 7.6, ARCANE, 0.26, alpha=np.clip(1 - d / 7.6, 0, 1) ** 1.5 * 0.45)
    rings(q, 8, ARCANE, (7.6, 0.2, 0.74), (4.9, 0.13, 0.5), (2.1, 0.2, 0.8))
    outline(q, K.star_pts(8, 8, 7.5, 3.4, 4), 0.32, ARCANE, 0.66)
    outline(q, K.star_pts(8, 8, 5.0, 2.6, 4, 0.0), 0.2, CYAN, 0.5)
    runes_round(q, 8, 6.2, 12, CYAN, 0.55, 0.32, 2, skip=(1, 4, 7, 10))
    lay_disc(s, 'inner', q, 4)

    def beam(w, h, f):
        z = s.pic(w, h, seed=603)
        if max(w, h) < 3 or f in ('top', 'bottom'):
            return z
        mid = np.clip(1 - np.abs(z.x - w / 2) / (w / 2), 0, 1)
        far = z.y / h
        z.light(z.all, ARCANE, 0.42 + 0.4 * mid, alpha=mid ** 1.3 * far ** 1.4 * 0.75)
        return z
    s.box('beam', front=beam, back=beam)
    s.box('beamside', left=beam, right=beam)
    for i in range(3):
        s.box(f'ca{i}', all=lambda w, h, f, i=i: (lambda z: z.light(z.all, ARCANE, np.clip(0.34 + 0.12 * i + 0.24 * (z.x < w * 0.45) + K.FACE_LIGHT[f] * 1.2 + 0.3 * (np.abs(z.x - w * 0.45) < 0.14), 0, 0.99), dither=0.2))(s.pic(w, h, seed=604)))
    for tex, r, high, mat, seed in (('belt', 12.6, 2.6, ARCANE, 605), ('high', 10.4, 2.0, CYAN, 606)):
        z, wide = ribbon(s, tex, r, 12, high, 6, seed)
        z.light(z.all, mat, 0.3, alpha=0.10)
        for y in (0.0, high - 0.25):
            z.light(z.rect(-1, y, 99, y + 0.25), mat, 0.58)
        n = 18 if tex == 'belt' else 14
        size = 0.42 if tex == 'belt' else 0.32
        for i in range(n):
            x0 = (i + 0.5) * z.w / n - 2 * size
            for yy, row in enumerate(RUNES[(i * 5 + 2) % 6]):
                for xx, ch in enumerate(row):
                    if ch == '#':
                        z.light(z.rect(x0 + xx * size, high / 2 + (yy - 2) * size, x0 + (xx + 1) * size, high / 2 + (yy - 1) * size), mat, 0.60)
        hang_ribbon(s, tex, z, wide, 6)
    star(s, ramp('#ac62ff', '#e4c8ff', '#ffffff'))


# ───────────────────────────── a ring of fire ─────────────────────────────
MOLTEN = ramp('#140604', '#3a0c06', '#7e1c06', '#cc4408', '#ff8418', '#ffc248', '#fff2b8')


def firering():
    parts = disc(28, 'floor', GROUND, rate=0.22)
    parts += wall(GROUND, 11.4, 12, 8.0, 'fire', 6, 0.55) + wall(GROUND, 13.0, 12, 5.5, 'low', 6, -0.8, 0.26)
    # lumps of lava that broke out of the ground, the fire stands behind them
    for i in range(9):
        a = i * math.tau / 9 + 0.2
        r = 12.6 + 0.7 * (i % 2)
        k_ = (1.0, 0.7, 0.85)[i % 3]
        at = (r * math.sin(a), GROUND, r * math.cos(a))
        rock_ = ground(at, '', box((-1.6, -2.4, -1.3), (3.2, 2.6, 2.6), 'rock'), box((-0.9, -3.5, -0.8), (1.9, 1.3, 1.7), 'rock2'), parent=0, rot=[8, math.degrees(a) + 30 * (i % 3), -7], scale=k_)
        parts.append(rock_)
        parts += lit([rock_], 0.05)
        if i % 3 == 0:
            parts.append(ground((at[0], GROUND - 3.2 * k_, at[2]), 'flicker', box((-2.5, -7, 0), (5, 7, 0), 'flame'), box((0, -7, -2.5), (0, 7, 5), 'flameside'), parent=0, phase=round(i * 1.7, 2), glow=True, scale=0.8, rot=[0, math.degrees(a), 0]))
    parts += sparks(((17, 11, 0.3, 1.2), (11, 13, 0.24, 0.9), (5, 10, 0.3, 1.4), (-1, 12, 0.2, 1.1), (-6, 9, 0.24, 1.3), (14, 14, 0.2, 1.6), (8, 9, 0.2, 1.0)))
    return {'slot': 'aura', 'name': 'Krąg ognia', 'nameEn': 'Ring of fire', 'density': 4, 'frames': 8, 'fps': 11, 'parts': parts}


def paint_firering(s, t):
    p = s.pic(28, 28, seed=621)
    d = np.hypot(p.x - 14, p.y - 14)
    # the ground cracks round the player: plates of black stone, light from below between them
    ids, e, own = p.cells(120, 3)
    here = (d < 13.9 - 0.9 * own) & (d > 7.4 + 1.6 * own)
    p.light(here, CHAR, 0.34 + 0.40 * own + 0.10 * (p.noise(1.0, 2, 2) - 0.5), alpha=np.clip((d - 7.0) / 2.0, 0, 1), dither=0.5)
    pulse = 0.5 + 0.5 * np.sin(math.tau * (t + p.noise(4, 5, 1) * 1.6))
    p.light(here & (e < 0.24), MOLTEN, 0.52 + 0.36 * pulse, halo=0.7)
    p.light((d < 9.6) & ~here, MOLTEN, 0.5, alpha=np.clip(d / 9.6, 0, 1) ** 2.4 * 0.40)
    p.light(here & (np.abs(p.y - 14 - 0.5 * np.sin(p.x * 1.3)) < 0.2), MOLTEN, 0.6, halo=0.6)
    lay_disc(s, 'floor', p)
    for tex, r, high, rows, seed in (('fire', 11.4, 8.0, ((11, 1.0, 4.6), (13, 0.74, 3.6), (17, 0.44, 2.8)), 1), ('low', 13.0, 5.5, ((15, 1.0, 3.4), (19, 0.62, 2.6)), 2)):
        z, wide = ribbon(s, tex, r, 12, high, 6, 622 + seed)
        rnd = np.random.RandomState(seed)
        for n, tall_, w in rows:
            for i in range(n):
                x = (i + rnd.uniform(-0.25, 0.25)) * z.w / n
                h = high * tall_ * rnd.uniform(0.72, 1.0)
                ph = rnd.uniform(0, 1)
                y = high - z.y
                f = np.clip(y / h, 0, 1)
                u = z.x - x
                u = (u + z.w / 2) % z.w - z.w / 2 - (0.22 * np.sin(math.tau * (f * 1.2 - t + ph)) + 0.10 * np.sin(math.tau * (f * 2.3 - 2 * t + ph))) * w * f
                half = w / 2 * np.where(f < 0.25, 0.75 + f, 1.0) * np.clip(1.04 - np.clip(f - 0.12, 0, 1) ** 1.15 * 1.18, 0, 1)
                deep = 1 - np.abs(u) / np.maximum(half, 1e-3) - (1 - z.noise(1.2, i, 2, sy=1.6, dy=t)) * 0.34 * f
                m = (deep > 0) & (y < h)
                v = np.clip(deep * (1.10 - 0.62 * f) + 0.16, 0, 0.98)
                better = m & (v * 1.0 > np.where(z.g[..., 3] > 0, 0.0, -1))
                old = z.g[..., 3] / 255
                al = np.clip(0.30 + deep * 1.9, 0, 0.92) * np.clip(1.15 - f * 0.55, 0, 1)
                keep = better & (al >= old * 0.75)
                z.light(keep, FIRE, v, alpha=al)
        hang_ribbon(s, tex, z, wide, 6)

    def rock_(q, f):
        K.cracks(q, q.all, max(3, int(q.w * q.h / 1.6)), 7, MOLTEN, t, width=0.17, halo=0.6)
    for k_ in ('rock', 'rock2'):
        s.box(k_, all=K.plate(CHAR, 0.5, 0.56, seed=625, line=0.45, tex=0.16, then=rock_))
    s.cross('flame', K.flame_pic(s.pic(5, 7, seed=8), FIRE, 4, t))
    star(s, ramp('#ff9a2c', '#ffdc8c', '#ffffff'))


# ───────────────────────────── three rings of energy ─────────────────────────────
LIME = ramp('#0a4a1a', '#16a040', '#44f07a', '#a6ffb4', '#e8ffec', '#ffffff')
GYRO = (('a', 13.2, 1.1, CYAN, (20, 0, 9), 1.7, 0.0), ('b', 11.4, 1.0, PINKN, (-24, 0, -16), -1.4, 1.0), ('c', 15.0, 0.9, LIME, (7, 0, -27), 1.0, 2.2))


def energyrings():
    parts = disc(24, 'floor', GROUND, rate=-0.5)
    for key, r, th, mat, tilt, rate, ph in GYRO:
        m = turned(*tilt)
        at = (0, 9.5, 0)
        go = {'bone': 'root', 'anim': 'spin', 'rate': rate, 'phase': ph}
        # the tube of light, a mist round it, four clamps of steel that hold it
        wide, out = piece_of(r, 16)
        for i, p in enumerate(hoop('root', at, r, 16, th, th, 'tube' + key, m, step=4, glow=True, anim='spin', rate=rate, phase=ph)):
            p['boxes'].append(box((-wide / 2, -2.25, out), (wide, 4.5, 0), f'mist{key}{i % 4}'))
            parts.append(p)
        for i in range(3):
            q = {**go, 'pivot': list(at), 'rot': angles(m @ turned(0, i * 112.5 + 11.25, 0)), 'boxes': [box((-1.4, -1.0, r - 1.0), (2.8, 2.0, 2.0), 'clamp'), box((-0.7, -1.5, r - 0.7), (1.4, 3.0, 1.4), 'pin')]}
            parts.append(q)
            parts.append({**q, 'glow': True, 'boxes': [box((-0.6, -0.6, r + 0.9), (1.2, 1.2, 0.35), 'lamp' + key)]})
    parts += sparks(((15, 12, 0.3, 1.4), (8, 13, 0.36, -1.2), (2, 11, 0.3, 1.6), (12, 15, 0.26, 1.0)))
    return {'slot': 'aura', 'name': 'Pierścienie energii', 'nameEn': 'Energy rings', 'density': 4, 'frames': 8, 'fps': 12, 'parts': parts}


def paint_energyrings(s, t):
    p = s.pic(24, 24, seed=641)
    d = halo_of(p, 12, 8.4, 3.8, CYAN, 0.30, 0.42)
    a = np.arctan2(p.y - 12, p.x - 12) / math.tau
    for r, w, mat, n in ((11.6, 0.24, CYAN, 4), (9.4, 0.2, PINKN, 4), (7.2, 0.2, LIME, 6)):
        gap = ((a * n) % 1) < 0.72
        p.light((np.abs(d - r) < w) & gap, mat, 0.62)
        p.light((np.abs(d - r) < w * 2.6) & (((a * n) % 1) > 0.10) & (((a * n) % 1) < 0.22), mat, 0.72)
    for i in range(24):
        th = i / 24 * math.tau
        p.light(p.line([(12 + 10.2 * math.cos(th), 12 + 10.2 * math.sin(th)), (12 + 10.8 * math.cos(th), 12 + 10.8 * math.sin(th))], 0.2), CYAN, 0.5)
    lay_disc(s, 'floor', p)
    for key, r, th, mat, tilt, rate, ph in GYRO:
        wide = s.size(f'tube{key}0')[0]
        z = s.pic(wide * 4, th, wrap=True, seed=642)
        u = z.x / z.w
        run = np.clip(np.sin(math.tau * (u * 2 - t)), 0, 1) ** 2
        z.light(z.all, mat, np.clip(0.42 + 0.46 * run + 0.22 * np.sin(math.tau * (u * 7 + t * 2)) * 0.5 + 0.12 * (1 - 2 * np.abs(z.y / th - 0.5)), 0, 0.99), dither=0.3)
        for i in range(4):
            c = z.crop(i * wide, (i + 1) * wide)
            s.box(f'tube{key}{i}', front=c, back=c.flip(), top=lambda w, h, f, i=i: (lambda q: q.light(q.all, mat, 0.72))(s.pic(w, h)), bottom=lambda w, h, f: (lambda q: q.light(q.all, mat, 0.40))(s.pic(w, h)))
        # the mist: soft, with threads of lightning that jump in it
        wide = s.size(f'mist{key}0')[0]
        m = s.pic(wide * 4, 4.5, wrap=True, seed=643)
        u = m.x / m.w
        off = np.abs(m.y - 2.25)
        soft = np.clip(1 - off / 2.1, 0, 1) ** 2
        m.light(m.all, mat, 0.40 + 0.2 * soft, alpha=soft * 0.34)
        for j in range(2):
            y = 2.25 + 1.5 * np.sin(math.tau * (u * (3 + j) + t * (1 - 2 * j))) * np.sin(math.tau * (u * 5 - t)) + 0.35 * np.sign(np.sin(u * 90 + j))
            hit = (np.abs(m.y - y) < 0.17) & (np.sin(math.tau * (u * 2 + t * (1 + j) + 0.3 * j)) > 0.2)
            m.light(hit, mat, 0.86, alpha=0.9)
        for i in range(4):
            s.pane(f'mist{key}{i}', m.crop(i * wide, (i + 1) * wide))
        s.box('lamp' + key, all=K.glowing(mat, v=0.62, t=t))
    s.box('clamp', all=K.plate(CARBON, 0.45, 0.62, seed=644, line=0.5, then=lambda q, f: K.frame(q, STEEL, 0.3, 0.55) if sides(f) else None))
    s.box('pin', all=K.plate(STEEL, 0.35, 0.56, seed=645, line=0.45))
    star(s, ramp('#7aeefc', '#d6fbff', '#ffffff'))


# ───────────────────────────── the planets ─────────────────────────────
STARLIGHT = ramp('#1a2a6a', '#3a5ac0', '#7aa2ff', '#c4d8ff', '#ffffff')
SUN = ramp('#a02c04', '#e8640a', '#ff9c1c', '#ffca4a', '#ffeb9a', '#ffffff')
WORLDS = (  # name, height, how far, how big, pace, phase
    ('earth', 14.5, 12.4, 4.0, 0.95, 0.3), ('jove', 3.0, 14.6, 5.0, -0.55, 2.4), ('ring', 9.0, 13.4, 4.0, 0.7, 4.4), ('mars', 19.4, 10.4, 2.6, -1.3, 1.2), ('ice', -4.0, 11.2, 3.0, 1.1, 5.4))


def globe(at, d, tex):
    """A planet: rounder than `ball` – six blocks, none of whose corners stands out of the sphere by much."""
    out = []
    for f in ((1.0, 0.52, 0.52), (0.52, 1.0, 0.52), (0.52, 0.52, 1.0), (0.84, 0.84, 0.50), (0.84, 0.50, 0.84), (0.50, 0.84, 0.84)):
        w, h, q = (round(v * d * 4) / 4 for v in f)
        out.append(box(r4(at[0] - w / 2, at[1] - h / 2, at[2] - q / 2), (w, h, q), tex))
    return out


def planets():
    parts = disc(26, 'sky', GROUND, 4, rate=0.12)
    # a sun over the head, a crown of light round it
    parts.append(ground((0, -15.5, 0), 'float', *globe((0, 0, 0), 3.8, 'sun'), rate=0.5, glow=True))
    parts += [ground((0, -15.5, 0), 'float', box((-4.5, -4.5, 0), (9, 9, 0), 'corona'), rot=[0, a, 0], rate=0.5, glow=True) for a in (0, 90)]
    for name, y, r, d, rate, ph in WORLDS:
        parts.append(ground((0, y, 0), 'spin', *globe((0, 0, r), d, name), rate=rate, phase=ph))
        # the line it runs on: a thread of light
        for i in range(4):
            parts.append(ground((0, y, 0), 'spin', box((0, 0, 0), (13, 13, 0), 'path'), rot=[90, i * 90, 0], rate=rate, phase=ph, glow=True, scale=round(r / 12.75, 4)))
    # what else goes with them: a moon, a ring of dust, a belt of stones
    y, r = 14.5, 12.4
    parts.append(ground((0, y - 1.6, 0), 'spin', *ball((3.4, 0, r + 1.0), 1.3, 'moon', True), rate=0.95, phase=0.3))
    parts.append(ground((0, 9.0, 0), 'spin', box((-4.0, 13.4 - 4.0, 0), (8.0, 8.0, 0), 'rings'), rot=[90, 0, 0], rate=0.7, phase=4.4, clear=True))
    rnd = np.random.RandomState(5)
    stones = []
    for i in range(12):
        a = i * math.tau / 12 + rnd.uniform(-0.2, 0.2)
        w = round(rnd.uniform(0.5, 1.2) * 4) / 4
        stones.append(box(r4(math.sin(a) * 9.2 - w / 2, rnd.uniform(-0.8, 0.8), math.cos(a) * 9.2 - w / 2), (w, w, w), 'stone'))
    parts.append(ground((0, 6.0, 0), 'spin', *stones, rate=0.45))
    parts += sparks(((20, 13, 0.26, 0.4), (11, 9, 0.2, -0.5), (0, 14, 0.3, 0.35), (-8, 10, 0.24, -0.45), (6, 12, 0.2, 0.55)))
    return {'slot': 'aura', 'name': 'Układ planetarny', 'nameEn': 'Planets', 'density': 4, 'parts': parts}


def paint_planets(s, t):
    p = s.pic(26, 26, seed=661)
    d = np.hypot(p.x - 13, p.y - 13)
    n = p.noise(5.0, 3, 3)
    al = np.clip((13 - d) / 3.0, 0, 1) * np.clip((d - 3.0) / 3.0, 0, 1)
    p.light(d < 12.8, ramp('#0a0a2c', '#181650', '#34247c', '#6a3aac', '#a45cd0'), 0.12 + 0.8 * np.clip(n - 0.3, 0, 1), alpha=al * 0.55, dither=0.8)
    rings(p, 13, STARLIGHT, (12.6, 0.2, 0.62), (12.1, 0.12, 0.42), (8.8, 0.13, 0.42), (5.2, 0.13, 0.42))
    for i in range(48):
        th = i / 48 * math.tau
        r0 = 11.3 if i % 4 == 0 else 11.75
        p.light(p.line([(13 + r0 * math.cos(th), 13 + r0 * math.sin(th)), (13 + 12.1 * math.cos(th), 13 + 12.1 * math.sin(th))], 0.2), STARLIGHT, 0.6)
    # a constellation in every quarter
    st = [(14.8, 6.2), (16.8, 4.2), (18.8, 5.6), (18.0, 8.0), (20.8, 8.6), (22.6, 10.6)]
    p.light(p.line(st, 0.14), STARLIGHT, 0.45, alpha=0.8)
    for i, (x, y) in enumerate(st):
        p.light(p.poly(K.star_pts(x, y, 0.8 if i % 2 else 0.55, 0.22, 4)), STARLIGHT, 0.95)
    rnd = np.random.RandomState(9)
    for i in range(90):
        a, r = rnd.uniform(0, math.tau), rnd.uniform(4, 12)
        q = p.ell(13 + r * math.cos(a), 13 + r * math.sin(a), 0.13)
        p.light(q, STARLIGHT, rnd.uniform(0.5, 1.0))
    lay_disc(s, 'sky', p, 4)

    def round_(mat, v, seed, then=None, lit_=False):
        """A round thing out of flat sides: each is shaded as its place on the ball asks for."""
        def fn(w, h, f):
            q = s.pic(w, h, seed=seed + len(f))
            r = np.hypot(q.x / w - 0.36, q.y / h - 0.32)
            val = v + 0.24 - 0.62 * r ** 1.4 + K.FACE_LIGHT[f] * 0.7
            (q.light if lit_ else q.fill)(q.all, mat, val, dither=0.3)
            then and then(q, val, f)
            return q
        return fn

    def earth(q, val, f):
        n = q.noise(1.7, 3, 3)
        q.fill(n > 0.52, ramp('#0a3a1c', '#1c6a2e', '#3a9a44', '#7ac46a', '#cce8a8'), val + 0.06, 0.2)
        q.fill(n > 0.70, ramp('#5a4420', '#8c6c34', '#bc9a56', '#e4cc90'), val, 0.2)
        q.fill(q.noise(1.4, 8, 2, sx=2.4) > 0.68, IVORY, val + 0.36, 0.2)
        if f in ('top', 'bottom'):
            q.fill(q.ell(q.w / 2, q.h / 2, 0.8), IVORY, 0.9, 0)

    def bands(q, val, f):
        if sides(f):
            for y, h, dv in ((0.6, 0.5, -0.24), (1.6, 0.35, 0.16), (2.4, 0.7, -0.18), (3.7, 0.4, -0.26), (4.6, 0.5, 0.12)):
                w = np.abs(q.y / q.h * 5.6 - y - 0.10 * np.sin(q.x * 3)) < h / 2
                q.fill(w, JOVE, val + dv, 0.2)
            q.fill(q.ell(q.w * 0.62, q.h * 0.62, q.w * 0.16, q.h * 0.10), CRIMSON, 0.60, 0)

    def pits(q, val, f):
        r = np.random.RandomState(4)
        for i in range(3):
            x, y = r.uniform(0, q.w), r.uniform(0, q.h)
            q.shade(q.ell(x, y, 0.36), 0.7)
    s.box('sun', all=round_(SUN, 0.62, 662, lit_=True))
    s.box('earth', all=round_(ramp('#04184a', '#0a3488', '#1658c8', '#3a8af0', '#8ac4ff', '#e0f2ff'), 0.52, 663, earth))
    s.box('jove', all=round_(JOVE, 0.60, 664, bands))
    s.box('ring', all=round_(ramp('#4a3410', '#8a6420', '#c49a3c', '#e8c870', '#fcecb4', '#fffbe8'), 0.58, 665, lambda q, val, f: q.shade((np.abs((q.y / q.h * 4.4) % 1.3) < 0.3) & sides(f), 0.84)))
    s.box('mars', all=round_(ramp('#3a0c08', '#742014', '#b04022', '#e06e3c', '#ffae7a', '#ffe0c0'), 0.54, 666, pits))
    s.box('ice', all=round_(ramp('#0a4a5a', '#14808e', '#36b8c0', '#80e4e0', '#d0fff8', '#ffffff'), 0.56, 667, lambda q, val, f: q.fill(q.noise(1.2, 3, 2, sx=3) > 0.6, IVORY, val + 0.25, 0.2, 0.7)))
    s.box('moon', all=round_(ramp('#3a3c4c', '#5c5f74', '#8a8ea6', '#bcc0d4', '#eceef8'), 0.6, 668))
    s.box('stone', all=K.plate(ramp('#2a2420', '#4a4038', '#746456', '#a08e7a', '#ccbca6'), 0.4, 0.5, seed=669, tex=0.2))
    c = s.pic(9, 9, seed=670)
    x, y = c.x - 4.5, c.y - 4.5
    r, a = np.hypot(x, y), np.arctan2(y, x)
    ray = 0.5 + 0.5 * np.cos(a * 12 + 0.8 * np.sin(a * 5))
    f = np.clip(1 - r / (3.1 + 1.35 * ray), 0, 1)
    c.light((f > 0.02) & (r < 4.45), SUN, 0.30 + 0.62 * f, alpha=f ** 1.2 * 0.95)
    s.pane('corona', c)
    q = s.pic(8, 8, seed=671)
    r = np.hypot(q.x - 4, q.y - 4)
    q.fill((r > 2.4) & (r < 3.95) & ~((r > 3.1) & (r < 3.35)), ramp('#5a4424', '#94743c', '#cca964', '#f0d8a0', '#fff6dc'), 0.45 + 0.4 * np.sin(r * 9) ** 2, 0.3, 0.92)
    s.pane('rings', q)
    z = s.pic(13, 13, seed=672)
    r = np.hypot(z.x, z.y - 13)
    z.light(np.abs(r - 12.75) < 0.18, STARLIGHT, 0.66, alpha=0.62)
    s.pane('path', upright(z))
    star(s, STARLIGHT)


JOVE = ramp('#4a2414', '#844626', '#bc7a48', '#e2ae78', '#f8dcb0', '#fff6e4')


# ───────────────────────────── a storm of one's own ─────────────────────────────
CLOUD = ramp('#12151f', '#1e2331', '#2f3648', '#465066', '#66738c', '#909db4', '#c4cedd', '#f0f4fa')
BOLT = ramp('#3a3aff', '#7a8cff', '#c0d0ff', '#ffffff')
BIG, MID, SMALL, WISP = (8, 6.5, 8), (6, 5.5, 6), (5, 4, 5), (3.5, 3, 3.5)
PUFFS = ((-3.4, -18.0, 0.4, BIG), (3.6, -18.2, -0.4, BIG), (-8.2, -17.2, 0.6, MID), (8.4, -17.4, -0.4, MID), (0.2, -21.4, 0.2, MID), (-5.0, -20.8, -0.6, SMALL), (5.2, -20.6, 0.8, SMALL), (0.4, -24.0, 0.2, WISP), (-11.8, -16.4, 0.2, SMALL), (12.0, -16.6, 0.4, SMALL), (-14.4, -15.8, 0.6, WISP), (14.6, -16.0, 0.2, WISP),
         (-5.6, -16.8, -4.8, SMALL), (0.4, -17.0, -5.0, MID), (6.2, -16.6, -4.6, SMALL), (-6.0, -16.8, 5.0, SMALL), (-0.6, -17.2, 5.2, MID), (6.0, -16.8, 5.0, SMALL), (-9.8, -18.9, -1.8, WISP), (9.6, -19.4, 1.8, WISP), (-2.6, -20.4, -3.4, WISP), (3.0, -20.6, -3.2, WISP), (2.4, -15.2, -3.2, WISP), (-3.2, -15.0, 2.0, WISP))


def stormcloud():
    parts = disc(26, 'pool', GROUND, 4, rate=0.15)
    parts.append(ground((0, -15, 0), 'float', *[box(r4(x - w / 2, y + 15 - h / 2, z - d / 2), (w, h, d), 'puff') for x, y, z, (w, h, d) in PUFFS], rate=0.5))
    parts.append(ground((0, -15, 0), 'float', *[box(r4(x - w / 2, y + 15 - h / 2, z - d / 2), (w, h, d), 'puff_g', 0.05) for x, y, z, (w, h, d) in PUFFS[:2]], rate=0.5, glow=True))
    # lightning: three forks, each strikes in frames of its own
    for i, (x, z, a, h) in enumerate(((-9.4, -2.0, 24, 18), (9.6, 3.0, -40, 18), (1.6, 8.4, 80, 18))):
        parts.append(ground((x, -14.8, z), '', box((-3.0, 0, 0), (6, h, 0), f'bolt{i}'), rot=[0, a, 0], glow=True))
    # rain: a curtain that falls all round the player
    for p in wall(GROUND, 10.6, 10, 19, 'rain', 2, 0.10):
        b = p['boxes'][0]
        parts.append({**p, 'boxes': [b, {**b, 'origin': [b['origin'][0], b['origin'][1] - 19, b['origin'][2]]}]})
    # little clouds that broke away
    for i, (y, r, k_, rate, ph) in enumerate(((-12.0, 14.6, 0.62, 0.5, 0.0), (-13.2, 13.6, 0.5, -0.4, 2.0))):
        parts.append(ground((0, y, 0), 'spin', box((-2.5, -2.0, r - 2.5), (5, 4, 5), 'puff'), box((1.4, -0.6, r - 1.6), (3.5, 3, 3.5), 'puff'), box((-4.2, -0.4, r - 1.8), (3.5, 3, 3.5), 'puff'), rate=rate, phase=ph, scale=k_))
    return {'slot': 'aura', 'name': 'Burzowa chmura', 'nameEn': 'Storm cloud', 'density': 4, 'frames': 8, 'fps': 9, 'parts': parts}


FLASH = (1.0, 0.45, 0.0, 0.8, 0.25, 0.0, 0.95, 0.3)  # how bright the cloud is lit from inside, frame after frame


def paint_stormcloud(s, t):
    n = round(t * 8) % 8
    glow = FLASH[n]

    def puff(w, h, f):
        q = s.pic(w, h, seed=681 + int(w * 7 + h * 3) % 40 + len(f))
        # billows: round heads of vapour, light on their crowns, melting into the shade below; the whole is dark underneath
        r = np.random.RandomState(int(w * 13 + h * 7) + len(f))
        fall = 0.70 - 0.58 * np.clip(q.y / h, 0, 1) ** 0.85 if sides(f) else np.full_like(q.y, 0.80 if f == 'top' else 0.08)
        val = fall.copy()
        for i in range(max(3, int(w * h / 5))):
            x, y, k_ = r.uniform(0, w), r.uniform(h * 0.15, h * 1.1), r.uniform(1.3, 2.6)
            d = np.hypot(q.x - x, (q.y - y) * 1.1) / k_
            up = np.clip(-(q.y - y) / k_ * 0.9 - (q.x - x) / k_ * 0.35, -1, 1)
            val = np.where(d < 1, val * d ** 3 + (1 - d ** 3) * (fall + (0.17 if sides(f) else 0.06) * up), val)
        q.fill(q.all, CLOUD, val, 0.12)
        if glow:   # the light that flickers inside comes through where it is thin
            c = np.hypot((q.x / w - 0.5 + 0.25 * math.sin(n * 2.1)) * 1.5, (q.y / h - 0.85) * 1.1)
            q.light(c < 0.72, BOLT, np.clip(0.80 - c * 0.9, 0, 0.99), alpha=np.clip(0.80 - c * 1.1, 0, 1) * glow * (0.35 + 0.65 * np.clip(val * 1.6, 0, 1)), dither=0.2)
        return q
    s.box('puff', all=puff)
    shows = ((0, 1), (3, 4), (6, 7))
    for i, h in enumerate((18, 18, 18)):
        z = s.pic(6, h, seed=684 + i)
        if n in shows[i]:
            strong = n == shows[i][0]
            r = np.random.RandomState(31 + i)
            line, x, y = [(3.0, 0)], 3.0, 0.0
            while y < h - 1.5:
                y += r.uniform(1.6, 3.0)
                x = min(4.9, max(1.1, x + r.uniform(-1.8, 1.8)))
                line.append((x, min(h, y)))
            fine = [line[2], (line[2][0] + 1.6, line[2][1] + 2.6), (line[2][0] + 1.2, line[2][1] + 4.6)], [line[4], (line[4][0] - 1.5, line[4][1] + 2.2), (line[4][0] - 1.9, line[4][1] + 4.0)]
            for pts, w in ((line, 1.5), *((f_, 0.9) for f_ in fine)):
                z.light(z.line(pts, w, w * 0.5), BOLT, 0.30, alpha=0.45 if strong else 0.18)
            for pts, w in ((line, 0.75), *((f_, 0.42) for f_ in fine)):
                z.light(z.line(pts, w, w * 0.45), BOLT, 0.94, alpha=1.0 if strong else 0.45)
        s.pane(f'bolt{i}', z)
    for i in range(2):
        w = s.size(f'rain{i}')[0]
        z = s.pic(w, 19, seed=687 + i)
        r = np.random.RandomState(71 + i)
        for j in range(9):
            x, y0, ln = r.uniform(0.2, w - 0.2), r.uniform(0, 19), r.uniform(1.4, 3.6)
            y = (y0 + t * 19 * (1 + j % 2)) % 19
            m = (np.abs(z.x - x) < 0.13) & (((y - z.y) % 19) < ln)
            fade = 1 - ((y - z.y) % 19) / ln
            z.light(m, STARLIGHT, 0.55 + 0.35 * fade, alpha=np.clip(fade, 0, 1) * 0.72 + 0.08)
        s.pane(f'rain{i}', z)
    p = s.pic(26, 26, seed=690)
    d = np.hypot(p.x - 13, p.y - 13)
    edge_ = 12.2 + 0.6 * np.sin(np.arctan2(p.y - 13, p.x - 13) * 8)
    p.light(d < edge_, ramp('#0a1430', '#14285a', '#244a8c', '#4a80c4', '#9cc4f0'), 0.30 + 0.24 * (p.noise(3.0, 3, 2) - 0.5) + 0.35 * glow * np.exp(-((d - 8) / 4) ** 2), alpha=np.clip((edge_ - d) / 1.6, 0, 1) * 0.50 * np.clip(d / 5, 0.3, 1))
    r = np.random.RandomState(6)
    for i in range(9):   # drops that fall into it: rings that widen and fade
        a, far = r.uniform(-math.pi / 2, 0), r.uniform(4.5, 10.5)
        x, y = 13 + far * math.cos(a), 13 + far * math.sin(a)
        u = (t + i / 9 * 2.4) % 1
        k_ = 0.3 + 2.0 * u
        ring_ = np.abs(np.hypot(p.x - x, p.y - y) - k_) < 0.17
        p.light(ring_ & (d < edge_), STARLIGHT, 0.75, alpha=(1 - u) * 0.95)
    lay_disc(s, 'pool', p, 4)


# ───────────────────────────── a dragon made of light that winds round one ─────────────────────────────
JADEL = ramp('#023c3a', '#066e62', '#0eaa8c', '#34e0b0', '#94ffd8', '#e6fff6', '#ffffff')
GOLDL = ramp('#7a3a04', '#c87808', '#ffb01c', '#ffd95e', '#fff2b4', '#ffffff')


def spiritdragon():
    parts = disc(22, 'mark', GROUND, 4, rate=-0.3)
    go = {'rate': 0.8, 'glow': True}
    n, r, turns = 40, 12.4, 1.45
    at = lambda f: (r - 2.4 * (1 - f) ** 3, 22.0 - 21.0 * f ** 0.92 + 1.5 * math.sin(f * 15), f * turns * math.tau)  # noqa: E731 – how far out, how high, how far round
    P = lambda f: np.array([math.sin(at(f)[2]) * at(f)[0], at(f)[1], math.cos(at(f)[2]) * at(f)[0]])  # noqa: E731
    line = [P(i / n) for i in range(n + 1)]

    def seat(a, b):
        """A frame that looks along a → b with its back up: x to the side, y down, z back."""
        z = (a - b) / np.linalg.norm(a - b)
        x = np.cross((0, 1.0, 0), z)
        x /= np.linalg.norm(x)
        return np.stack([x, np.cross(z, x), z], 1)
    for i in range(n):
        a, b = line[i], line[i + 1]
        f = (i + 0.5) / n
        th = round((0.9 + 1.9 * min(1, f * 1.7) ** 0.8 - 0.3 * max(0, f - 0.8) * 5) * 4) / 4
        m = seat(a, b)
        mid = (a + b) / 2
        off = m.T @ mid
        bs = [box(r4(off[0] - th / 2, off[1] - th * 0.55, off[2] - 1.6), (th, r4(th * 1.1)[0], 3.2), 'body')]
        if i % 2 == 0:
            bs.append(box(r4(off[0], off[1] - th * 0.55 - 1.5, off[2] - 1.6), (0, 1.5, 3.2), 'fin'))
        parts.append(ground((0, 0, 0), 'spin', *bs, rot=angles(m), **go))
    # the tail's fan, four legs with claws
    m = seat(line[0], line[1])
    off = m.T @ line[0]
    parts.append(ground((0, 0, 0), 'spin', box(r4(off[0], off[1] - 2.5, off[2] - 0.5), (0, 5, 5), 'fan'), rot=angles(m), **go))
    for f, out in ((0.40, 1), (0.42, -1), (0.76, 1), (0.78, -1)):
        i = int(f * n)
        m = seat(line[i], line[i + 1])
        off = m.T @ ((line[i] + line[i + 1]) / 2)
        parts.append(ground((0, 0, 0), 'spin', box(r4(off[0] + out * 1.5 - 0.5, off[1] + 0.6, off[2] - 0.6), (1.0, 2.6, 1.2), 'leg'), box(r4(off[0] + out * 1.5 - 0.8, off[1] + 3.0, off[2] - 1.9), (1.6, 0.6, 2.2), 'claw'), rot=angles(m), **go))
    # the head: it looks ahead, a little down
    a, b = line[-1], line[-1] + (line[-1] - line[-2]) * 0.6 + np.array([0, 0.5, 0])
    m = seat(a, b)
    o = m.T @ b
    hd = lambda *bs, turn_=np.eye(3): parts.append(ground((0, 0, 0), 'spin', *bs, rot=angles(m @ turn_), **go))  # noqa: E731
    hd(box(r4(o[0] - 1.9, o[1] - 2.0, o[2] - 2.0), (3.8, 3.2, 4.0), 'head'), box(r4(o[0] - 1.35, o[1] - 1.0, o[2] - 5.4), (2.7, 1.5, 3.6), 'muzzle'), box(r4(o[0] - 1.2, o[1] + 1.0, o[2] - 4.8), (2.4, 0.7, 4.0), 'jaw'), box(r4(o[0] - 1.5, o[1] - 1.5, o[2] - 5.7), (3.0, 0.8, 1.0), 'nose'),
       box(r4(o[0] - 2.0, o[1] - 1.5, o[2] - 1.9), (0.4, 1.0, 1.3), 'eye'), box(r4(o[0] + 1.6, o[1] - 1.5, o[2] - 1.9), (0.4, 1.0, 1.3), 'eye'))
    for q in (-1, 1):
        # antlers, a mane, long whiskers
        for (x, y, z), (x2, y2, z2), th in (((1.0, -1.9, 0.6), (1.7, -4.2, 2.8), 0.75), ((1.7, -4.2, 2.8), (2.2, -5.2, 5.6), 0.55), ((1.6, -3.8, 2.4), (2.6, -5.6, 2.0), 0.5)):
            p = rod('root', m @ (o + np.array([q * x, y, z])), m @ (o + np.array([q * x2, y2, z2])), th, 'antler', over=0.1)
            off = turned(*p['rot']).T @ np.array(p['pivot'])
            parts.append(ground((0, 0, 0), 'spin', *[{**b_, 'origin': list(r4(*(np.array(b_['origin']) + off)))} for b_ in p['boxes']], rot=p['rot'], **go))
        for tilt, tex, bx in ((turned(0, q * 24, 0), 'mane', (0, -2.6, 1.0, 5, 5.6)), (turned(8, q * 40, 0), 'whisker', (0, -0.6, -5.0, 9, 2.4))):
            h = (m @ tilt).T @ (m @ (o + np.array([q * (1.8 if tex == 'mane' else 1.3), 0, 0])))
            y0, z0, dz, hh = bx[1], bx[2], bx[3], bx[4]
            hd(box(r4(h[0], h[1] + y0, h[2] + z0), (0, hh, dz), tex), turn_=tilt)
    # the pearl it follows
    c = m.T @ (b + (b - a) / np.linalg.norm(b - a) * 10.5)
    parts.append(ground((0, 0, 0), 'spin', *ball(tuple(c), 2.6, 'pearl'), rot=angles(m), **go))
    parts += sparks(((18, 13, 0.34, 0.9), (10, 14, 0.28, 1.1), (4, 11, 0.36, 0.8), (-3, 13, 0.3, 1.0), (14, 10, 0.24, 1.3)))
    return {'slot': 'aura', 'name': 'Duch smoka', 'nameEn': 'Dragon spirit', 'density': 4, 'parts': parts}


def paint_spiritdragon(s, t):
    def body(w, h, f):
        q = s.pic(w, h, seed=701)
        if f in ('left', 'right'):
            u = q.x
            row = np.floor(q.y / 0.75)
            d = np.hypot(((u / 0.8 + 0.5 * (row % 2)) % 1 - 0.5) * 1.1, (q.y / 0.75 - row) * 0.8)
            v = 0.58 - 0.34 * q.y / h - 0.26 * (d > 0.54) + 0.16 * (d < 0.24)
            q.light(q.all, JADEL, v, dither=0.2)
            q.light(q.y > h * 0.74, GOLDL, 0.40 + 0.22 * ((u % 0.8) < 0.5), dither=0.1)
        elif f == 'top':
            q.light(q.all, JADEL, 0.60 - 0.3 * np.abs(q.x / w - 0.5) + 0.14 * ((q.y % 0.8) < 0.4), dither=0.2)
        elif f == 'bottom':
            q.light(q.all, GOLDL, 0.44 + 0.2 * ((q.y % 0.8) < 0.5), dither=0.1)
        else:
            q.light(q.all, JADEL, 0.4)
        return q
    s.box('body', all=body)

    def flame_like(n, mat, v0, v1, lean=0.7, deep=0.75):
        """A fin, a mane: tongues of light that lean back (the picture's front is on its left)."""
        def fn(w, h, f):
            q = s.pic(w, h, seed=702)
            if min(w, h) < 0.1:
                return q
            for i in range(n):
                x = (i + 0.5) * w / n
                m = q.poly([(x - w / n * 0.62, h), (x + w / n * 0.1 + lean * h * 0.35, h * (1 - deep)), (x + lean * h * 0.8, 0.05), (x + w / n * 0.62 + lean * h * 0.2, h * 0.5), (x + w / n * 0.62, h)])
                q.light(m, mat, v0 + (v1 - v0) * (1 - q.y / h), dither=0.3)
            return q
        return fn

    def flank(fn):
        """For a pane that stands along the dragon: its head is at small z – on the right side's picture that is the right end."""
        def right(w, h, f):
            return fn(w, h, f).flip()
        return {'left': fn, 'right': right}
    s.box('fin', **flank(flame_like(3, GOLDL, 0.45, 0.80)))
    z = s.pic(5, 5, seed=703)
    for i, (dy, ln) in enumerate(((-2.2, 4.4), (-1.1, 4.9), (0, 5.0), (1.1, 4.9), (2.2, 4.4))):
        m = z.poly(spline([(0, 2.2), (ln * 0.5, 2.0 + dy * 0.7), (ln, 2.5 + dy * 1.05), (ln * 0.5, 3.0 + dy * 0.7), (0, 2.8)], closed=True))
        z.light(m, GOLDL, 0.42 + 0.42 * z.x / 5, dither=0.3)
    s.box('fan', left=z, right=z.flip())
    s.box('leg', all=lambda w, h, f: (lambda q: q.light(q.all, JADEL, 0.62 - 0.2 * q.y / h + K.FACE_LIGHT[f], dither=0.2))(s.pic(w, h)))
    s.box('claw', all=lambda w, h, f: (lambda q: q.light(q.all, GOLDL, 0.62 + K.FACE_LIGHT[f] + 0.2 * (q.x % 0.6 < 0.3), dither=0.1))(s.pic(w, h)))

    def skin(v, then=None):
        def fn(w, h, f):
            q = s.pic(w, h, seed=704)
            e = np.minimum(np.minimum(q.x, w - q.x), np.minimum(q.y, h - q.y))
            q.light(q.all, JADEL, v + K.FACE_LIGHT[f] * 1.1 + 0.12 * (e < 0.26) + 0.08 * np.sin(q.x * 7) * np.sin(q.y * 7), dither=0.2)
            then and then(q, f)
            return q
        return fn
    s.box('head', all=skin(0.44))
    s.box('muzzle', all=skin(0.50, lambda q, f: [q.light(q.rect(-1, q.h - 0.3, 99, q.h), GOLDL, 0.5), *[q.light(q.rect(x, q.h - 0.5, x + 0.25, q.h), JADEL, 0.98) for x in np.arange(0.3, q.w, 0.75)]] and None if sides(f) else None))
    s.box('jaw', all=lambda w, h, f: (lambda q: q.light(q.all, GOLDL, 0.46 + K.FACE_LIGHT[f], dither=0.2))(s.pic(w, h)))
    s.box('nose', all=skin(0.66))
    s.box('eye', all=lambda w, h, f: (lambda q: (q.light(q.all, GOLDL, 0.95), q.light(np.abs(q.x - w / 2) < 0.14, CRIMSON, 0.2, dither=0) if f in ('left', 'right') else None, q)[2])(s.pic(w, h)))
    s.box('antler', all=lambda w, h, f: (lambda q: q.light(q.all, GOLDL, 0.52 + 0.3 * (1 - q.y / h) + K.FACE_LIGHT[f], dither=0.2))(s.pic(w, h)))

    def mane(w, h, f):
        q = s.pic(w, h, seed=705)
        for i in range(6):
            y0 = 0.6 + i * 0.85
            m = q.poly(spline([(0, y0 - 0.45), (w * 0.5, y0 - 0.9 + i * 0.1), (w - 0.1, y0 - 1.0 + i * 0.30), (w * 0.55, y0 + 0.1), (0, y0 + 0.5)], closed=True))
            q.light(m, GOLDL if i % 2 else JADEL, 0.62 + 0.26 * q.x / w - 0.05 * i, dither=0.3)
        return q
    s.box('mane', **flank(mane))

    def whisker(w, h, f):
        q = s.pic(w, h, seed=706)
        pts = spline([(0.1, 1.2), (w * 0.3, 0.5), (w * 0.65, 1.7), (w - 0.2, 0.9)])
        q.light(q.line(pts, 0.42, 0.22), GOLDL, 0.76 - 0.2 * q.x / w)
        return q
    s.box('whisker', **flank(whisker))

    def pearl(w, h, f):
        q = s.pic(w, h, seed=707)
        q.light(q.all, ramp('#ff7a2c', '#ffb43c', '#ffe08c', '#fff8dc', '#ffffff'), 0.90 - 0.6 * np.hypot(q.x / w - 0.36, q.y / h - 0.32) + K.FACE_LIGHT[f] * 0.5, dither=0.3)
        return q
    s.box('pearl', all=pearl)
    p = s.pic(22, 22, seed=708)
    halo_of(p, 11, 7.6, 3.6, JADEL, 0.34, 0.45)
    rings(p, 11, JADEL, (10.7, 0.2, 0.62), (10.1, 0.12, 0.46), (5.2, 0.16, 0.56))
    for i in range(4):   # clouds and waves between the rings, a scale on each side
        a0 = i * math.pi / 2
        for k_, (rr, da, w) in enumerate(((7.6, 0.45, 1.5), (8.4, 0.95, 1.1), (6.6, 1.2, 0.9))):
            x, y = 11 + rr * math.cos(a0 + da), 11 + rr * math.sin(a0 + da)
            pts = [(x + (w * (1 - j / 26)) * math.cos(a0 + da + j * 0.42), y + (w * (1 - j / 26)) * math.sin(a0 + da + j * 0.42)) for j in range(22)]
            p.light(p.line(pts, 0.24), GOLDL if k_ == 1 else JADEL, 0.62)
    lay_disc(s, 'mark', p, 4)
    star(s, ramp('#34e0b0', '#c4ffe8', '#ffffff'))


# ───────────────────────────── a ring of swords ─────────────────────────────
HOLY = ramp('#0c2a8c', '#1c5ae0', '#4a98ff', '#9accff', '#dcf0ff', '#ffffff')
FLOATING = [(1.6, 0.0), (3.4, 0.0), (3.5, 9.6), (3.1, 11.4), (2.5, 13.0), (1.9, 11.4), (1.5, 9.6)]


def swordstorm():
    parts = disc(26, 'seal', GROUND, 4, rate=0.5)
    blade = slab('blade', 5, 13, 0.7, FLOATING, (-2.5, 0, -0.35))
    hilt = slab('hilt', 6, 3, 1.1, wings_of([(3, 0.6), (4.4, 0.8), (6, 0.0), (5.7, 1.4), (4.6, 2.2), (3.6, 2.2), (3, 3.0)], 6), (-3, -2.2, -0.55)) + [box((-0.5, -5.8, -0.5), (1.0, 3.8, 1.0), 'grip'), box((-0.85, -7.2, -0.85), (1.7, 1.6, 1.7), 'pommel')]
    n = 8
    for i in range(n):
        a = i * math.tau / n
        # points down, every other one higher; each leans outwards a little and bobs by itself
        at = (12.6 * math.sin(a), 6.0 if i % 2 else 9.0, 12.6 * math.cos(a))
        more = {'parent': 0, 'phase': round(i * 1.9, 2), 'rate': 1.0, 'rot': [7, math.degrees(a), 0]}
        parts.append(ground(at, 'float', *hilt, **more))
        parts.append(ground(at, 'float', *blade, glow=True, **more))
        parts.append(ground(at, 'float', box((-2.2, 0.4, -0.05), (4.4, 14.0, 0), 'aurae'), glow=True, **more))
    parts += sparks(((19, 13, 0.36, 0.8), (12, 11, 0.28, -0.7), (4, 14, 0.34, 0.9), (-4, 11, 0.3, -0.8), (16, 9, 0.24, 1.0)))
    return {'slot': 'aura', 'name': 'Krąg mieczy', 'nameEn': 'Circle of swords', 'density': 4, 'parts': parts}


def paint_swordstorm(s, t):
    p = s.pic(5, 13, seed=721)
    m = shape_of('blade', p)
    x = p.x - 2.5
    p.light(m, HOLY, 0.66 - 0.20 * np.sign(x) + 0.10 * np.sin(p.y * 1.4 + np.abs(x) * 3) - 0.012 * p.y, dither=0.3)
    p.light(m & (np.abs(x) < 0.3) & (p.y < 10), HOLY, 0.30, dither=0)
    for i in range(4):
        y0 = 1.0 + i * 2.1
        for yy, row in enumerate(RUNES[(i * 5 + 1) % 6]):
            for xx, ch in enumerate(row):
                if ch == '#':
                    p.light(p.rect(2.0 + xx * 0.25, y0 + yy * 0.3, 2.25 + xx * 0.25, y0 + yy * 0.3 + 0.3), GOLDL, 0.72, dither=0)
    p.light(p.edge(m), HOLY, 0.97, dither=0)
    cutout(s, 'blade', p, deepen=0.95)
    q = s.pic(6, 3, seed=722)
    m = shape_of('hilt', q)
    q.relief(m, GOLD, 0.64, 0.4, amp=0.5, line=0.5, drop=0)
    q.relief(q.poly([(3, 0.55), (3.75, 1.4), (3, 2.25), (2.25, 1.4)]), AZURE, 0.55, 0.45, line=0.5)
    cutout(s, 'hilt', q)
    s.box('grip', all=K.plate(ramp('#0a1440', '#16286c', '#2a46a4', '#4c70d4', '#9cb8f6'), 0.3, 0.5, seed=723, line=0.4, then=lambda z, f: [z.fill(z.rect(-1, y, 9, y + 0.25), GOLD, 0.6, 0) for y in (0.5, 1.5, 2.5)] and None if sides(f) else None))
    s.box('pommel', all=K.plate(GOLD, 0.45, 0.62, seed=724, line=0.5, then=lambda z, f: z.relief(z.ell(z.w / 2, z.h / 2, 0.45), AZURE, 0.52, 0.4, line=0.45)))
    z = s.pic(4.4, 14, seed=725)
    d = np.abs(z.x - 2.2) / 2.2
    f = np.clip(1 - d, 0, 1) ** 1.4 * np.clip((14 - z.y) / 3, 0, 1) * np.clip(z.y / 1.5, 0, 1)
    z.light(f > 0.02, HOLY, 0.40, alpha=f * 0.42)
    s.pane('aurae', z)
    g = s.pic(26, 26, seed=726)
    halo_of(g, 13, 10.2, 3.2, HOLY, 0.34, 0.5)
    rings(g, 13, HOLY, (12.7, 0.22, 0.72), (12.1, 0.12, 0.5), (8.6, 0.2, 0.66), (8.1, 0.12, 0.44))
    for i in range(8):   # a sword lies under every sword
        a = i * math.tau / 8
        c, q_ = math.cos(a), math.sin(a)
        at = lambda r, w, c=c, q_=q_: (13 + r * c - w * q_, 13 + r * q_ + w * c)  # noqa: E731
        g.light(g.poly([at(3.2, 0), at(4.4, 0.55), at(8.8, 0.45), at(8.8, -0.45), at(4.4, -0.55)]), HOLY, 0.62)
        g.light(g.poly([at(8.7, 1.5), at(9.3, 1.5), at(9.3, -1.5), at(8.7, -1.5)]), GOLDL, 0.62)
        g.light(g.line([at(9.3, 0), at(11.2, 0)], 0.5), GOLDL, 0.5)
        g.light(g.ell(*at(11.4, 0), 0.5), GOLDL, 0.76)
        b = a + math.pi / 8
        g.light(g.poly(K.star_pts(13 + 10.4 * math.cos(b), 13 + 10.4 * math.sin(b), 0.95, 0.36, 4, b)), HOLY, 0.92)
    lay_disc(s, 'seal', g, 4)
    star(s, ramp('#9accff', '#dcf0ff', '#ffffff'))


# ───────────────────────────── a lotus that opens round one's feet ─────────────────────────────
PETAL = ramp('#8a0a52', '#c41e78', '#f0489c', '#ff86c0', '#ffbede', '#ffe6f2', '#ffffff')
LEAF = ramp('#04301e', '#0a5432', '#168048', '#36b066', '#84de94')


def lotus():
    parts = disc(28, 'water', GROUND, 4, rate=0.1)
    # petals in three rows: each of a lower and an upper piece, the upper one bends further out
    for row, (n, r, tilt, k_, first) in enumerate(((9, 6.4, 62, 1.0, 0), (8, 5.8, 40, 0.94, 20), (6, 5.0, 20, 0.84, 10))):
        for i in range(n):
            a = i * 360 / n + first
            m = turned(0, a, 0)
            foot = m @ np.array([0, 0, r])
            low, up = m @ turned(-tilt, 0, 0), m @ turned(-tilt - 16 + row * 22, 0, 0)
            knee = foot + low @ np.array([0, -5.0 * k_, 0])
            for name, mm, at in (('base', low, foot), ('tip', up, knee)):
                parts.append(ground((0, GROUND - 0.6, 0), 'spin', rate=0.1, scale=k_, rot=angles(mm)))
                off = mm.T @ np.array(at) / k_
                shape = PETALS[name]
                parts[-1]['boxes'] = [{**b, 'origin': list(r4(*(np.array(b['origin']) + off)))} for b in shape()]
    # leaves on the water, one with a drop on it; fireflies
    for i, (deg, r, k_) in enumerate(((20, 12.6, 1.0), (140, 12.2, 0.8), (255, 13.0, 0.9))):
        a = math.radians(deg)
        parts.append(ground((r * math.sin(a), GROUND - 0.15, r * math.cos(a)), '', box((-2.5, -0.3, -2.5), (5, 0.3, 5), 'pad'), parent=0, rot=[0, deg, 0], scale=k_))
    parts += sparks(((18, 9, 0.36, 0.5), (12, 11, 0.3, -0.45), (6, 9, 0.38, 0.6), (0, 12, 0.3, -0.5), (-6, 9, 0.32, 0.45), (15, 13, 0.26, -0.6), (9, 13, 0.24, 0.7)))
    return {'slot': 'aura', 'name': 'Kwiat lotosu', 'nameEn': 'Lotus', 'density': 4, 'parts': parts}


PETALS = {'base': lambda: slab('base', 7, 6, 0.6, [(1.0, 6), (1.0, 0), (6.0, 0), (6.0, 6)], (-3.5, -5.5, -0.3), step=1),
          'tip': lambda: slab('tip', 7, 7, 0.55, [(1.0, 7), (0.3, 5.8), (0.0, 4.6), (0.6, 3.0), (1.8, 1.4), (3.5, 0.0), (5.2, 1.4), (6.4, 3.0), (7.0, 4.6), (6.7, 5.8), (6.0, 7)], (-3.5, -6.8, -0.28))}


def paint_lotus(s, t):
    for name, h, y0 in (('base', 6, 6.8), ('tip', 7, 0.0)):
        p = s.pic(7, h, seed=741)
        m = shape_of(name, p)
        y = (p.y + y0) / 12.3                 # 0 at the point … 1 at the foot
        x = (p.x - 3.5) / 3.5
        wide = np.clip(np.where(y < 0.4, (y / 0.4) ** 0.7, 1.0 - (y - 0.4) * 0.35), 0.05, 1)
        vein = (np.abs(np.abs(x) - 0.34 * wide) < 0.045) | (np.abs(np.abs(x) - 0.68 * wide) < 0.045)
        v = 0.40 + 0.52 * y ** 0.9 - 0.10 * np.abs(x) - 0.07 * vein + 0.06 * (x < 0)
        p.fill(m, PETAL, v, 0.12)
        p.fill(m & (np.abs(x) < 0.05), PETAL, v + 0.12, 0)
        rim = p.edge(m) & ~((p.y > h - 0.3) if name == 'tip' else (p.y < 0.3))
        p.fill(rim, PETAL, 0.30 + 0.45 * y, 0)
        inner = s.pic(7, h, seed=742)
        inner.fill(m, PETAL, v + 0.10, 0.12)
        inner.fill(m & vein, PETAL, v + 0.02, 0.2)
        inner.fill(rim, PETAL, 0.46 + 0.4 * y, 0)
        gold = np.clip(y * 2.2 - 1.25, 0, 1)
        inner._over(m, GOLDL[3], gold * 0.6)
        cutout(s, name, p, inner)
    p = s.pic(28, 28, seed=743)
    d = np.hypot(p.x - 14, p.y - 14)
    p.light(d < 13.8, ramp('#043a50', '#0a6a86', '#1aa4bc', '#5cdce4', '#c4fbf8', '#ffffff'), 0.30 + 0.3 * (p.noise(3.4, 3, 2) - 0.5), alpha=np.clip((13.8 - d) / 4.0, 0, 1) * 0.50)
    for r, w, v, a in ((13.3, 0.18, 0.62, 0.55), (11.2, 0.2, 0.72, 0.8), (9.0, 0.2, 0.62, 0.8)):
        wob = r + 0.22 * np.sin(np.arctan2(p.y - 14, p.x - 14) * 12 + r)
        p.light(np.abs(d - wob) < w, ramp('#1aa4bc', '#5cdce4', '#c4fbf8', '#ffffff'), v, alpha=a)
    p.light(d < 8.6, PETAL, 0.55, alpha=np.clip(1 - d / 8.6, 0, 1) ** 1.2 * 0.7)
    lay_disc(s, 'water', p, 4)

    def pad(w, h, f):
        q = s.pic(w, h, seed=744)
        if sides(f):
            return q
        x, y = q.x - 2.5, q.y - 2.5
        r, a = np.hypot(x, y), np.arctan2(y, x)
        m = (r < 2.45) & ~((np.abs(a - 0.8) < 0.22) & (r > 0.4))
        q.fill(m, LEAF, 0.62 - 0.10 * r + 0.10 * (np.abs(((a / math.tau * 12) % 1) - 0.5) < 0.12), 0.4)
        q.fill(m & (r > 2.1), LEAF, 0.86, 0)
        q.fill(q.ell(1.7, 3.2, 0.42), SEA, 0.86, 0)
        return q
    s.box('pad', all=pad)
    star(s, ramp('#ffbe48', '#ffeaa8', '#ffffff'))


# ───────────────────────────── all of them ─────────────────────────────
MADE = {
    'katana': (katana, paint_katana), 'battleaxe': (battleaxe, paint_battleaxe), 'twinblades': (twinblades, paint_twinblades), 'soulscythe': (soulscythe, paint_soulscythe),
    'jetpack': (jetpack, paint_jetpack), 'backguitar': (backguitar, paint_backguitar), 'backshield': (backshield, paint_backshield), 'banner': (banner, paint_banner),
    'backpack': (backpack, paint_backpack), 'quiver': (quiver, paint_quiver), 'dragonegg': (dragonegg, paint_dragonegg), 'aquarium': (aquarium, paint_aquarium),
    'onimask': (onimask, paint_onimask), 'ninjamask': (ninjamask, paint_ninjamask), 'respirator': (respirator, paint_respirator), 'cybervisor': (cybervisor, paint_cybervisor),
    'sunglasses': (sunglasses, paint_sunglasses), 'kitsune': (kitsune, paint_kitsune), 'skullmask': (skullmask, paint_skullmask), 'ledmask': (ledmask, paint_ledmask),
    'goldchain': (goldchain, paint_goldchain), 'medal': (medal, paint_medal), 'scarf': (scarf, paint_scarf), 'eyeamulet': (eyeamulet, paint_eyeamulet), 'snake': (snake, paint_snake),
    'magiccircle': (magiccircle, paint_magiccircle), 'firering': (firering, paint_firering), 'energyrings': (energyrings, paint_energyrings), 'planets': (planets, paint_planets),
    'stormcloud': (stormcloud, paint_stormcloud), 'spiritdragon': (spiritdragon, paint_spiritdragon), 'swordstorm': (swordstorm, paint_swordstorm), 'lotus': (lotus, paint_lotus),
}


def snapped(item):
    """Every box as big as whole texture pixels: a side of 0.9 has 3.6 of them, and the game shows what lies beside the picture there – a hair of nothing
    along an edge, right through a thing that is made of several pieces."""
    for p in item['parts']:
        for b in p['boxes']:
            size = [max(0.25, round(float(v) * 4) / 4) if v else 0 for v in b['size']]
            b['origin'] = [round(float(o) + (float(a) - n) / 2, 4) for o, a, n in zip(b['origin'], b['size'], size)]
            b['size'] = size
    return item


def gathered(item):
    """What stands still is drawn in one go: the game joins neighbouring parts that hang at one place, so all of those hang at (0, 0, 0)."""
    used = {p['parent'] for p in item['parts'] if p.get('parent', -1) >= 0}
    for i, p in enumerate(item['parts']):
        if i in used or p.get('anim') or p.get('parent', -1) >= 0 or p.get('scale', 1) != 1 or not any(p['pivot']):
            continue
        off = turned(*p.get('rot', (0, 0, 0))).T @ np.array(p['pivot'], float)
        p['boxes'] = [{**b, 'origin': [round(float(v), 4) for v in np.array(b['origin'], float) + off]} for b in p['boxes']]
        p['pivot'] = [0, 0, 0]
    return item


def _now(iid, fn):
    def go(*a):
        NOW[0] = iid
        return fn(*a)
    return go


PAINT = {iid: _now(iid, fn) for iid, (_, fn) in MADE.items()}


def items(season):
    global box, part, lit, flames, glint, spike
    box, part, lit, flames, glint, spike = season.box, season.part, season.lit, season.flames, season.glint, season.spike
    return {iid: gathered(snapped(_now(iid, make)())) for iid, (make, _) in MADE.items()}
