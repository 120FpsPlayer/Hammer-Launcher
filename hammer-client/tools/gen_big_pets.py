"""The pets of the Sklep made anew (30 December): the first ones were plain boxes with a face on them. Here every pet is a little
sculpture of forty to a hundred and forty boxes – a muzzle, cheeks, paws, ears with an inside, a tail of several pieces – and it is painted as
one body, not box by box: a painter gets the place of every texture pixel in the pet's own space, so a white belly, a stripe or a mask
runs on over edges and from box to box. What lies in a crease is darker, what stands out catches the light: that is worked out from
the shape itself (Clay.bake). Eyes are painted twice as fine and shine a little of their own.

A pet that was here before keeps its id, its bones and the way it moves (Cosmetics.animatePet, PetMoves): part 0 is the body, the
head, the legs, the tail and the wings hang on it, legs lead with their upper piece (settle.hips lengthens that one into the body).
gen_season.py takes these in with the seasons' things (BIG: no season, the plain id).
    python3 tools/gen_season.py --sheet out.png fox cat … --solo --yaw 0,180,30     look at them
"""
import math

import numpy as np
from scipy import ndimage as ndi

import season_kit as K
from season_kit import ramp, smooth

PS = 0.5      # a pet's pixel is half a pixel of the player (gen_cosmetics.PS)
CELL = 0.25   # the grain of the clay, in pet pixels
WHITE = ramp('#ffffff', '#ffffff')


# ───────────────────────────── the clay: boxes first, the paint after ─────────────────────────────
class Clay:
    """A pet while it is built. Everything in pet pixels in the pet's frame: the ground is y 0 for a walker (up is negative), the
    middle of the pet for a flyer; it looks towards −z; +x is its own left."""

    def __init__(self, size=1.0):
        self.size, self.parts, self.skins, self.n, self.near = size, [], {}, 0, None

    def part(self, joint, anim='', parent=0, rot=(0, 0, 0), fine=1, own=False, **more):
        """A new part at its joint; returns its number. own: its boxes are given from the joint (as on every part that is turned)."""
        p = {'bone': 'pet', 'pivot': [round(c * PS * self.size, 4) for c in joint], 'scale': round(PS * self.size / fine, 5), 'anim': anim, 'parent': parent if self.parts else -1, 'boxes': [], **more}
        if any(rot):
            p['rot'] = [round(r, 2) for r in rot]
        p['_at'], p['_fine'] = tuple(joint), fine
        if own:
            p['_own'] = True
        self.parts.append(p)
        return len(self.parts) - 1

    def box(self, on, a, b, skin, like=None, bake=True, **more):
        """A box of part `on` between two corners in pet pixels: where they are in the pet, or – on a part that is turned, or one of a
        pair – from its joint. skin: who paints it. like: the picture of another box, mirrored (a right ear like the left one)."""
        p = self.parts[on]
        f = p['_fine']
        if 'rot' not in p and '_own' not in p:
            a, b = [a[i] - p['_at'][i] for i in range(3)], [b[i] - p['_at'][i] for i in range(3)]
        lo = [round(min(a[i], b[i]) * f, 4) for i in range(3)]
        size = [round(abs(a[i] - b[i]) * f * 2) / 2 for i in range(3)]          # (whole texture pixels: half a unit each)
        # (what is cut off or added: on both sides, but the front and the underside stay where they were asked for)
        lo = [round(lo[i] + (abs(a[i] - b[i]) * f - size[i]) * (0.5, 1, 0)[i], 4) for i in range(3)]
        tex = like or f'{skin}.{self.n}'
        self.n += 1
        p['boxes'].append({'origin': lo, 'size': size, 'tex': tex, 'inflate': more.pop('inflate', 0.0), 'mirror': like is not None, '_bake': bake and min(size) > 0 and not p.get('glow') and not p.get('clear')})
        if like is None:
            self.skins[tex] = (skin, on, p['boxes'][-1])
        return tex

    def soft(self, on, a, b, skin, r=0.5, like=None, ways='xyz'):
        """A box with its edges taken off (steps of r): three boxes through one another. ways: 'xy' leaves front and back whole …"""
        lo, hi = [min(a[i], b[i]) for i in range(3)], [max(a[i], b[i]) for i in range(3)]
        out = []
        for n, keep in enumerate((0, 1, 2)):
            if 'xyz'[keep] not in ways:
                continue
            q0 = [lo[i] if i == keep or 'xyz'[i] not in ways else lo[i] + r for i in range(3)]
            q1 = [hi[i] if i == keep or 'xyz'[i] not in ways else hi[i] - r for i in range(3)]
            out.append(self.box(on, q0, q1, skin, like=like[len(out)] if like else None))
        return out

    def both(self, on, a, b, skin, **more):
        """The same box on the left (given) and on the right of a part."""
        first = self.box(on, a, b, skin, **more)
        self.box(on, (-a[0], a[1], a[2]), (-b[0], b[1], b[2]), skin, like=first, **more)
        return first

    def pair(self, joint, anims, parent, shapes, rot=(0, 0, 0), phases=(0, 1), fine=1, **more):
        """Two parts, the left one (given: its boxes from its joint, [(corner, corner, skin), …]) and its mirror. Returns both numbers."""
        got, out = None, []
        for sgn, anim, ph in zip((1, -1), anims if isinstance(anims, (tuple, list)) else (anims, anims), phases):
            me = self.part((sgn * joint[0], *joint[1:]), anim, parent[0 if sgn > 0 else 1] if isinstance(parent, (tuple, list)) else parent, (rot[0], sgn * rot[1], sgn * rot[2]), fine, True, **({'phase': ph} if anim in ('ear', 'wisp', 'float', 'flicker', 'pulse', 'glint') else {}), **more)
            made = [self.box(me, (sgn * a[0], *a[1:]), (sgn * b[0], *b[1:]), skin, like=got[i] if got else None) for i, (a, b, skin) in enumerate(shapes)]
            got = got or made
            out.append(me)
        return out

    def sheet(self, on, a, b, tex, mirror=False, glow=False):
        """A box with a picture painted by hand (`tex`; from the joint of its part): a wing, a flame."""
        p = self.parts[on]
        f = p['_fine']
        boxes = [{'origin': [round(min(a[i], b[i]) * f, 4) for i in range(3)], 'size': [round(abs(a[i] - b[i]) * f * 2) / 2 for i in range(3)], 'tex': tex, 'inflate': 0.0, 'mirror': mirror, '_bake': False}]
        p['boxes'] += boxes
        if glow:
            self.parts.append({**{k: v for k, v in p.items() if k in ('bone', 'pivot', 'scale', 'rot', '_at', '_fine', '_own')}, 'anim': '', 'parent': on, 'glow': True, 'boxes': [{**b_, 'tex': tex + '_g', 'inflate': 0.1, '_of': b_, '_grow': 0.1} for b_ in boxes]})

    def shine(self, on, skins, grow=0.1):
        """The glowing twin of what shines on a part: its boxes painted by one of `skins`, a hair bigger."""
        p = self.parts[on]
        boxes = [{**b, 'tex': b['tex'] + '_g', 'inflate': round(b['inflate'] + grow * p['_fine'], 4), '_bake': False, '_of': b, '_grow': grow * p['_fine']} for b in p['boxes'] if b['tex'].split('.')[0] in skins]
        if boxes:
            self.parts.append({'bone': 'pet', 'pivot': list(p['pivot']), 'scale': p['scale'], 'anim': '', 'parent': on, 'boxes': boxes, 'glow': True, '_at': p['_at'], '_fine': p['_fine'], **({'rot': p['rot']} if 'rot' in p else {}), **({'_own': True} if '_own' in p else {})})

    # ── how the light falls on the shape ──
    def bake(self):
        """The whole pet at rest as a block of little cells, blurred twice: how full it is round a point says how deep in a crease or how
        far out on an edge the point lies, and which way it is emptier is the way the surface looks."""
        solid = []
        for p in self.parts:
            m = _rot(p.get('rot', (0, 0, 0)))
            for b in p['boxes']:
                if b['_bake']:
                    o, s = np.array(b['origin']) / p['_fine'], np.array(b['size']) / p['_fine']
                    solid.append((np.array(p['_at'], float), m, o, o + s))
        pts = np.concatenate([at + (np.array([[x, y, z] for x in (o[0], e[0]) for y in (o[1], e[1]) for z in (o[2], e[2])]) @ m.T) for at, m, o, e in solid])
        self.lo = pts.min(0) - 4
        n = np.ceil((pts.max(0) + 4 - self.lo) / CELL).astype(int)
        g = np.zeros(n, np.float32)
        for at, m, o, e in solid:
            c = at + np.array([[x, y, z] for x in (o[0], e[0]) for y in (o[1], e[1]) for z in (o[2], e[2])]) @ m.T
            a, z = np.maximum(np.floor((c.min(0) - self.lo) / CELL).astype(int) - 1, 0), np.minimum(np.ceil((c.max(0) - self.lo) / CELL).astype(int) + 1, n)
            q = np.stack(np.meshgrid(*[self.lo[i] + (np.arange(a[i], z[i]) + 0.5) * CELL for i in range(3)], indexing='ij'), -1)
            loc = (q - at) @ m
            inside = np.all((loc >= o - 1e-6) & (loc <= e + 1e-6), -1)
            g[a[0]:z[0], a[1]:z[1], a[2]:z[2]] = np.maximum(g[a[0]:z[0], a[1]:z[1], a[2]:z[2]], inside)
        self.near, self.wide = ndi.gaussian_filter(g, 0.65 / CELL), ndi.gaussian_filter(g, 1.7 / CELL)
        self.slope = [ndi.sobel(self.wide, i) for i in range(3)]

    def feel(self, field, pts):
        return ndi.map_coordinates(field, ((pts - self.lo) / CELL - 0.5).reshape(-1, 3).T, order=1, mode='nearest').reshape(pts.shape[:-1])

    def part_ways(self):
        """No two sides in one place: a box whose side lies in the side of an earlier one that looks the same way becomes a hair bigger
        or smaller – as little as it takes (settle.py does the same later, but only ever makes boxes bigger, round after round)."""
        step = 0.066 / self.size
        done = []
        for p in self.parts:
            m = _rot(p.get('rot', (0, 0, 0)))
            f = p['_fine']
            for b in p['boxes']:
                if '_of' in b:
                    b['inflate'] = round(b['_of']['inflate'] + b['_grow'], 4)
                    continue
                if min(b['size']) == 0 or p.get('clear'):
                    continue
                lo = m.T @ np.array(p['_at'], float) + np.array(b['origin']) / f
                hi = lo + np.array(b['size']) / f
                near = []
                for m_, l_, h_, g_ in done:
                    if np.abs(m_ - m).max() < 1e-3:
                        over = np.minimum(h_, hi) - np.maximum(l_, lo) > 0.05      # (do they lie over one another along each axis?)
                        sides = [i for i in range(3) if all(over[j] for j in range(3) if j != i)]
                        near += [(sgn * (e_[i]), g_, sgn * (e[i])) for i in sides for e_, e, sgn in ((l_, lo, -1), (h_, hi, 1)) if abs(e_[i] - e[i]) < 0.6]
                for n in (0, 1, -1, 2, -2, 3, -3, 4, 5, 6):
                    g = n * step
                    if all(abs(e_ + g_ - e - g) >= step * 0.98 for e_, g_, e in near):
                        break
                b['inflate'] = round(g * f, 4)
                done.append((m, lo, hi, g))

    def item(self, name, name_en, **more):
        self.part_ways()
        parts = [{k: v for k, v in p.items() if not k.startswith('_')} for p in self.parts]
        for p in parts:
            p['boxes'] = [{k: v for k, v in b.items() if not k.startswith('_')} for b in p['boxes']]
        return {'slot': 'pet', 'name': name, 'nameEn': name_en, 'density': 2, **more, 'parts': parts}

    def paint(self, s, skins, t=0.0):
        """Every box by its painter: skins = {name: fn(Spot)}."""
        if self.near is None:
            self.bake()
        if '_sheets' in skins:
            skins['_sheets'](s, t)
        for tex, (skin, on, b) in self.skins.items():
            fn = skins[skin]
            s.box(tex, all=lambda w, h, f, fn=fn, on=on, b=b, tex=tex: fn(Spot(self, on, b, f, w, h, s.k, t, sum(map(ord, tex)))).q)


def _rot(r):
    cx, sx, cy, sy, cz, sz = (fn(math.radians(a)) for a in r for fn in (math.cos, math.sin))
    return np.array([[cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx], [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx], [-sy, cy * sx, cy * cx]])


class Spot:
    """One side of one box while it is painted: q – its picture; x, y, z – where each pixel lies in its part (from the joint), X, Y, Z –
    in the whole pet; face, n – where it looks; lit – the light the shape itself gives it (− in a crease, + on an edge)."""

    def __init__(self, clay, on, b, face, w, h, k, t, seed):
        p = clay.parts[on]
        f = p['_fine']
        self.clay, self.face, self.t, self.p, self.w, self.h = clay, face, t, p, w, h
        self.q = q = K.Pic(w, h, k, seed=seed)
        (ox, oy, oz), (bw, bh, bd) = b['origin'], b['size']
        x, y = q.x, q.y
        one = np.ones_like(x)
        self.x, self.y, self.z, n = {
            'top': (ox + x, oy * one, oz + bd - y, (0, -1, 0)), 'bottom': (ox + x, (oy + bh) * one, oz + bd - y, (0, 1, 0)),
            'right': (ox * one, oy + y, oz + bd - x, (-1, 0, 0)), 'front': (ox + x, oy + y, oz * one, (0, 0, -1)),
            'left': ((ox + bw) * one, oy + y, oz + x, (1, 0, 0)), 'back': (ox + bw - x, oy + y, (oz + bd) * one, (0, 0, 1))}[face]
        self.x, self.y, self.z = self.x / f, self.y / f, self.z / f
        p.setdefault('_long', max((b_['origin'][1] + b_['size'][1]) / f for b_ in p['boxes']))   # (how far down the part reaches: a feather's length)
        m = _rot(p.get('rot', (0, 0, 0)))
        pts = np.array(p['_at'], float) + np.stack([self.x, self.y, self.z], -1) @ m.T
        self.n = m @ np.array(n, float)
        self.X, self.Y, self.Z = pts[..., 0], pts[..., 1], pts[..., 2]
        self.pts = pts
        self._lit = None

    @property
    def lit(self):
        if self._lit is None:
            c = self.clay
            at = self.pts + self.n * 0.1
            near, wide = c.feel(c.near, at), c.feel(c.wide, at)
            g = -np.stack([c.feel(f, at) for f in c.slope], -1)
            g = g / np.maximum(np.linalg.norm(g, axis=-1, keepdims=True), 1e-6) * 0.75 + self.n * 0.55
            g /= np.linalg.norm(g, axis=-1, keepdims=True)
            sun = g @ np.array([0, -0.86, -0.51])
            self._lit = 0.17 * sun + 0.62 * np.clip(0.44 - near, -0.3, 0.2) - 0.55 * np.clip(wide - 0.40, 0, 0.4)
        return self._lit

    def strands(self, long=3.4, wide=1.0, way=None, seed=0):
        """Hair: short strokes in rows that lie over one another, −1 (its root, in the shadow of the row over it) … 1 (its tip). They run
        down a side and back over the top; way: (across, along) fields of its own."""
        q = self.q
        if way:
            u, v = way
        elif self.face in ('top', 'bottom'):
            u, v = self.X, self.Z
        elif self.face in ('front', 'back'):
            u, v = self.X, self.Y
        else:
            u, v = self.Z - 0.35 * self.Y, self.Y + 0.35 * self.Z
        i = np.floor(u / wide + 100).astype(int)
        r = np.random.RandomState(7 + seed).uniform(0, 1, 512)
        s = ((v + r[i % 512] * long) / long) % 1
        row = np.floor((v + r[i % 512] * long) / long).astype(int)
        return (s * 1.5 - 0.75) * (0.55 + 0.45 * r[(i * 7 + row * 13) % 512])

    def frill(self, u, amp=0.7, wide=1.0, seed=3):
        """A ragged edge: how far the border of a colour is moved, by the place along it."""
        i = np.floor(u / wide + 100).astype(int)
        r = np.random.RandomState(17 + seed).uniform(-1, 1, 512)
        tooth = 1 - 2 * np.abs((u / wide) % 1 - 0.5) * 2
        return amp * (0.6 * r[i % 512] + 0.4 * tooth)


def coat(pick, v=0.56, amp=0.10, long=3.4, wide=1.0, dither=0.4):
    """Fur: pick(spot) → [(mask or None, material, lighter or darker)], painted one over the other."""
    def fn(c):
        hair = c.strands(long, wide) * amp
        for m, mat, dv in pick(c):
            c.q.fill(c.q.all if m is None else np.broadcast_to(m, c.q.a.shape), mat, v + dv + c.lit + hair, dither)
        return c
    return fn


def tiles(c, stamp, way=None):
    """Scales or little feathers: a stamp (rows of −1 … 1, a texture pixel each) in rows that are shifted by half, like tiles on a roof."""
    if way:
        u, v = way
    elif c.face in ('top', 'bottom'):
        u, v = c.X, c.Z
    elif c.face in ('front', 'back'):
        u, v = c.X, c.Y
    else:
        u, v = c.Z, c.Y
    stamp = np.array(stamp, float)
    h, w = stamp.shape
    iy = np.floor(v * 2 + 400.01).astype(int)
    row = iy // h
    ix = np.floor(u * 2 + 400.01).astype(int) + (row % 2) * (w // 2)
    return stamp[iy % h, ix % w]


SCALES = ((0.5, 0.8, 0.8, 0.5), (0.1, 0.5, 0.5, 0.1), (-1.0, 0.1, 0.1, -1.0))
PLUMES = ((-0.3, 0.2, 0.2, -0.3), (0.0, 0.5, 0.5, 0.0), (0.3, 0.9, 0.9, 0.3), (-1.0, 0.5, 0.5, -1.0))


def plumes(pick, v=0.56, amp=0.12, stamp=PLUMES, dither=0.35):
    """Feathers or scales, painted like fur."""
    def fn(c):
        rows = tiles(c, stamp) * amp
        for m, mat, dv in pick(c):
            c.q.fill(c.q.all if m is None else np.broadcast_to(m, c.q.a.shape), mat, v + dv + c.lit + rows, dither)
        return c
    return fn


def shell(pick, v=0.56, dither=0.3, edge=1.4):
    """Something hard and even – enamel, stone, cloth: only the light on it."""
    def fn(c):
        for m, mat, dv in pick(c):
            c.q.fill(c.q.all if m is None else np.broadcast_to(m, c.q.a.shape), mat, v + dv + c.lit * edge, dither)
        return c
    return fn


def gloss(mat, v=0.45, amp=1.0, spot=0.0):
    """Something smooth and wet or hard: a nose, a claw, a horn."""
    def fn(c):
        c.q.fill(c.q.all, mat, v + c.lit * 1.5 * amp + (0.10 if c.face == 'top' else 0), 0.3)
        if spot and c.face in ('front', 'top'):
            c.q.put(c.q.ell(c.w * 0.34, c.h * (0.35 if c.face == 'front' else 0.7), 0.3), WHITE[0], spot)
        return c
    return fn


# ───────────────────────────── eyes ─────────────────────────────
def eyes(clay, head, x, y, z, w=2.0, h=2.5, skin='eye', yaw=0.0):
    """A pair of eyes on the front of a head: panes painted twice as fine (their middle at ±x, y, on the face at z – from the joint of
    the head), and their light."""
    at = clay.parts[head]['_at']
    for sgn, k in ((1, 'L'), (-1, 'R')):
        me = clay.part((at[0] + sgn * x, at[1] + y, at[2] + z - 0.1), '', head, rot=(0, -yaw * sgn, 0), fine=2, own=True)
        clay.box(me, (-w / 2, -h / 2, 0), (w / 2, h / 2, 0), skin + k, bake=False)
        clay.shine(me, (skin + k,))


def lids(clay, head, x, y, z, w=2.2, h=2.7, skin='lid', yaw=0.0):
    """Eyelids just in front of them, there only for a blink."""
    at = clay.parts[head]['_at']
    me = clay.part(at, 'blink', head, own=True)
    first = None
    for sgn in (1, -1):
        a = clay.box(me, (sgn * x - w / 2, y - h / 2, z - 0.24), (sgn * x + w / 2, y + h / 2, z - 0.24), skin, like=first, bake=False)
        first = first or a


def eye(iris, lash='#1c1014', side=1, pupil='#0b0709', white=None, slit=False, glow=0.75, round_=0.42, brow=0.0, rim=None):
    """An eye that looks at you: a dark lash over it, a thin rim, an iris that is dark above and bright below, a big pupil, a light
    above and a small one below. side: which way is outwards (both eyes have their light on the same side)."""
    lash, pupil = K.hexc(lash), K.hexc(pupil)
    rim = lash * 0.45 + iris[0] * 0.55 if rim is None else K.hexc(rim)

    def fn(c):
        q = c.q
        if c.face not in ('front', 'back'):
            return c
        w, h, one = c.w, c.h, 1 / q.k
        u, v = (q.x - w / 2) / (w / 2), (q.y - h / 2) / (h / 2)
        shape = np.abs(u) ** (2 / round_) + np.abs(v) ** (2 / round_) < 1.02
        if brow:   # the lid cuts the eye at a slant (inwards and down: a bold look)
            shape &= v > -1 + brow * (0.5 - 0.5 * u * side)
        q.put(shape, rim)
        top = shape & ~q.shift(shape, 0, 1)
        q.put(top, lash)
        inner = shape & q.shift(shape, 0, 1) & q.shift(shape, 0, -1) & q.shift(shape, 1, 0) & q.shift(shape, -1, 0)
        ball = inner
        if white is not None:
            q.fill(ball, white, 0.80 - 0.35 * (v < -0.35), 0.2)
            ball = ball & (np.abs(q.x - w / 2 + side * w * 0.08) < w * 0.33)
        q.light(ball, iris, np.clip(0.47 + 0.42 * v, 0.02, 0.86), dither=0.2)
        q.g[ball, 3] = np.where(v[ball] > 0.0, 255 * glow, 0)
        cx = w / 2 - side * w * (0.08 if white is not None else 0.0)
        pu = q.ell(cx, h * 0.45, w * (0.11 if slit else 0.25), h * (0.36 if slit else 0.27)) & ball
        q.put(pu, pupil)
        n = 2 if w * q.k <= 9 else 3
        x0, y0 = math.floor((w * 0.5 - one * n * 0.75) * q.k - 0.5) * one, 2 * one
        q.light(q.rect(x0, y0, x0 + n * one, y0 + n * one) & inner, WHITE, 0.9)
        x1, y1 = x0 + (n + 0.99) * one, h * 0.62
        q.light(q.rect(x1, y1, x1 + one * (n - 1), y1 + one * (n - 1)) & inner, iris, 0.99)
        return c
    return fn


def lid(mat, v=0.42, lash='#1c1014'):
    def fn(c):
        if c.face in ('front', 'back'):
            q = c.q
            q.fill(q.all, mat, v + 0.12 * (1 - q.y / c.h), 0.4)
            q.put(q.rect(-1, c.h - 0.55, 99, 99), lash)
        return c
    return fn



def side(c):
    return c.face in ('left', 'right')


def along(c):
    """The way along the edge of a colour that runs round the body: back to front on a side, across in front and behind."""
    return c.Z if side(c) else c.X


def back(joint, length, tilt):
    """Where the end of a piece is that starts at `joint` and runs `length` backwards, tilted up by `tilt` degrees."""
    a = math.radians(tilt)
    return (joint[0], round(joint[1] - length * math.sin(a), 3), round(joint[2] + length * math.cos(a), 3))


def legs(c, x, front, hind, top, skin='leg', w=2.0, thigh=3.0, paw=(2.5, 1.0, 3.0), drop=2.5, body=0):
    """Four legs with paws, the hind ones with a thigh. x, front, hind: where they stand, top: how high they begin."""
    ln, (pw, ph, pd) = -top, paw
    foot = ((-pw / 2, ln - ph, 0.25 + w / 2 - pd), (pw / 2, ln, 0.25 + w / 2), skin)
    c.pair((x, top, front), ('legFL', 'legFR'), body, [((-w / 2, 0, -w / 2), (w / 2, ln - ph / 2, w / 2), skin), foot])
    c.pair((x, top, hind), ('legBL', 'legBR'), body, [((-w / 2 - 0.25, 0, -thigh / 2), (w / 2 + 0.25, drop, thigh / 2), skin), ((-w / 2 + 0.25, drop - 0.5, -w / 2 + 0.25), (w / 2 - 0.25, ln - ph / 2, w / 2), skin), foot])


def toes(c, mat, v=-0.3, gap=0.5, up=0.75):
    """The lines between the toes, on the front of a paw."""
    return ((c.face == 'front') & (c.Y > -up) & (np.abs(np.abs(c.x) - gap) < 0.25), mat, v)


def angles(m):
    """A turn as the game writes it: about x, then y, then z (degrees)."""
    return tuple(math.degrees(v) for v in (math.atan2(m[2, 1], m[2, 2]), math.asin(max(-1, min(1, -m[2, 0]))), math.atan2(m[1, 0], m[0, 0])))


def quills(c, joint, second, spec, skin='quill', cover='cover', arm=((5.0, 1.75), (3.5, 1.25)), body=0, fold=(0, 0, 0), bend=0.0):
    """A pair of feathered wings in two pieces each, built of solid feathers: spec = [(piece, along it, down it, length, width, turned
    outwards by), …]; second: how far out the second piece begins; arm: how long and how deep the short feathers over each piece are;
    fold: how the whole wing is turned at rest (a walker's: laid back), bend: the second piece against the first."""
    r = [_rot(fold)]
    r.append(r[0] @ _rot((0, 0, bend)))
    at = [np.array(joint, float)]
    at.append(at[0] + r[0] @ np.array([second, 0, 0.0]))
    wings = c.pair(tuple(at[0]), ('beatL', 'beatR'), body, [((-0.75, -0.75, -0.5), (arm[0][0] + 0.25, arm[0][1], 0.5), cover)], rot=angles(r[0]))
    tips = c.pair(tuple(at[1]), ('beatL', 'beatR'), wings, [((-0.25, -0.75, -0.5), (arm[1][0], arm[1][1], 0.5), cover)], rot=angles(r[1]))
    more = []
    for i, (piece, x, y, ln, w, deg) in enumerate(spec):
        z = 0.13 * (i % 3) - 0.13
        more += c.pair(tuple(at[piece] + r[piece] @ np.array([x, y, 0.0])), '', tips if piece else wings,
                       [((-w / 2, 0, z - 0.25), (w / 2, ln - 1.0, z + 0.25), skin), ((-w / 2 + 0.5, ln - 1.0, z - 0.25), (w / 2 - 0.5, ln, z + 0.25), skin)], rot=angles(r[piece] @ _rot((0, 0, -deg))))
    return wings, tips, more


def stones(c, size=2.0, seed=0, stretch=(1, 1, 1)):
    """The whole pet broken into pieces that run on round its corners: (how far from a piece's edge, each piece's own number 0…1)."""
    p = c.pts / (size * np.array(stretch))
    i = np.floor(p).astype(int)
    r = np.random.RandomState(900 + seed).uniform(0.1, 0.9, (4096, 4))
    ds, ids = [], []
    for d in np.ndindex(3, 3, 3):
        n = i + np.array(d) - 1
        h = (n[..., 0] * 73 + n[..., 1] * 179 + n[..., 2] * 283) % 4096
        ds.append(np.linalg.norm(n + r[h, :3] - p, axis=-1))
        ids.append(r[h, 3])
    ds, ids = np.stack(ds, -1), np.stack(ids, -1)
    o = np.argsort(ds, -1)
    a, b = np.take_along_axis(ds, o[..., :1], -1)[..., 0], np.take_along_axis(ds, o[..., 1:2], -1)[..., 0]
    return (b - a) * size, np.take_along_axis(ids, o[..., :1], -1)[..., 0]


# ───────────────────────────── Lisek ─────────────────────────────
FOX = ramp('#5a1a0a', '#8a2c0c', '#b9430f', '#dd5f16', '#f27d24', '#fc9c40', '#ffbd6c')
CREAM = ramp('#8d6a5c', '#b99a88', '#d9c2b0', '#efe0d0', '#faf2e8', '#fffdf8')
SOOT = ramp('#120a0c', '#1f1214', '#30201f', '#46302c', '#614640')
BLUSH = ramp('#7a3438', '#a85452', '#cf7c72', '#e8a496')
AMBER = ramp('#3a1204', '#8a3c08', '#d88414', '#ffc642', '#fff0a0')


def fox():
    c = Clay(1.2)
    body = c.part((0, -5, -3.5), 'body')
    c.soft(body, (-2.5, -9.0, -4.5), (2.5, -4.0, 4.0), 'fur')                       # the trunk
    c.soft(body, (-3.0, -9.0, 0.5), (3.0, -4.0, 5.0), 'fur')                        # haunches
    c.soft(body, (-3.5, -9.5, -6.0), (3.5, -4.0, -2.0), 'fur')                      # the ruff
    c.soft(body, (-2.5, -8.0, -7.0), (2.5, -3.5, -5.0), 'fur')                      # the white breast in tufts
    c.box(body, (-1.5, -4.0, -6.5), (1.5, -3.0, -5.0), 'fur')
    head = c.part((0, -8.6, -4.8), 'head', body)
    c.soft(head, (-4.0, -14.5, -10.0), (4.0, -8.0, -4.0), 'fur')
    c.box(head, (-4.5, -11.0, -9.0), (4.5, -8.5, -6.0), 'fur')                      # cheeks in two tufts
    c.box(head, (-5.5, -10.5, -8.0), (5.5, -9.0, -6.5), 'fur')
    c.box(head, (-1.5, -10.75, -13.0), (1.5, -8.75, -9.5), 'snout')                 # the muzzle
    c.box(head, (-1.0, -11.5, -12.0), (1.0, -10.5, -9.5), 'snout')
    c.box(head, (-1.0, -8.85, -12.25), (1.0, -8.0, -9.5), 'chin')
    c.box(head, (-0.75, -11.25, -13.5), (0.75, -10.25, -12.5), 'nose')
    eyes(c, head, 2.1, -3.0, -5.2, 2.0, 2.5)
    c.pair((2.5, -14.0, -6.9), 'ear', head, [((-1.75, -1.6, -0.6), (1.75, 0.9, 0.9), 'ear'), ((-1.25, -3.1, -0.5), (1.25, -1.6, 0.5), 'ear'), ((-0.75, -4.6, -0.25), (0.75, -3.1, 0.25), 'ear')], rot=(-6, -8, 9))
    t1 = c.part((0, -7.6, 4.2), 'tail', body, rot=(12, 0, 0))
    c.box(t1, (-1.25, -1.25, -0.6), (1.25, 1.25, 2.9), 'brush')
    j = back((0, -7.6, 4.2), 2.6, 12)
    t2 = c.part(j, 'tail', t1, rot=(20, 0, 0))
    c.soft(t2, (-2.0, -2.0, -0.5), (2.0, 2.0, 4.5), 'brush')
    j = back(j, 4.0, 20)
    t3 = c.part(j, 'tail', t2, rot=(34, 0, 0))
    c.soft(t3, (-2.5, -2.5, -1.0), (2.5, 2.5, 3.0), 'brush')
    c.box(t3, (-1.5, -1.5, 3.0), (1.5, 1.5, 4.5), 'brush')
    c.box(t3, (-0.75, -0.75, 4.5), (0.75, 0.75, 5.5), 'brush')
    legs(c, 1.75, -3.6, 2.7, -4.6, 'sock')
    lids(c, head, 2.1, -3.0, -5.2)
    return c


def paint_fox():
    def mask(c):
        # white from the cheeks to under the eyes, up beside the nose
        y = c.y + c.frill(c.X if not side(c) else c.Z, 0.35, 0.8)
        return (y > -1.75 + 0.12 * np.abs(c.x)) & (c.face != 'top') | (c.face == 'top') & (c.y > -0.9)

    def fur(c):
        if c.p['anim'] == 'body':
            low = c.Y + c.frill(along(c), 0.5)
            bib = (c.Z < -4.9) & (np.abs(c.X) + 0.5 * c.frill(c.Y, 0.8) < 2.6 + (low + 9) * 0.1) & (low > -9.2)
            return [(None, FOX, 0.08 * (c.face == 'top')), ((c.face == 'top') & (np.abs(c.X) < 0.8), FOX, -0.06), ((low > -4.9) | bib, CREAM, 0.07)]
        stripe = (c.face == 'top') & (np.abs(c.x) < 1.0) & (c.z > -4.6)
        return [(None, FOX, 0.02), (stripe, FOX, -0.1), (mask(c), CREAM, 0.10)]

    def snout(c):
        low = (c.y > -1.35) if side(c) else (c.y > -1.2) if c.face == 'front' else c.face == 'bottom'
        mouth = (c.face == 'front') & (np.abs(c.x) < 0.27) & (c.y > -1.1) | side(c) & (c.y > -0.62) & (c.z < -5.6)
        return [(None, FOX, 0.08), (low, CREAM, 0.14), (mouth, SOOT, 0.12)]

    def sock(c):
        y = c.Y + c.frill(c.X + c.Z, 0.5)
        return [(None, FOX, 0.0), (y > -3.1, SOOT, 0.14), toes(c, SOOT)]

    def ear(c):
        inner = (c.face == 'front') & (c.y > -3.1) & (np.abs(c.x) < 1.1 + 0.2 * c.y)
        return [(None, FOX, 0.02), ((c.y + c.frill(c.x + c.z, 0.4) < -2.2) | (c.face == 'back') & (c.y < -0.6), SOOT, 0.08), (inner, CREAM, 0.05), (inner & (np.abs(c.x) < 0.55) & (c.y > -2.4), BLUSH, 0.05)]

    def brush(c):
        far = c.Z + c.frill(c.X + c.Y, 0.8) - 0.5 * (c.Y + 9)
        return [(None, FOX, 0.03), (far > 14.4, CREAM, 0.08)]
    return {'fur': coat(fur), 'snout': coat(snout, amp=0.05), 'chin': coat(lambda c: [(None, CREAM, 0.02)], amp=0.05), 'sock': coat(sock, 0.5), 'ear': coat(ear, 0.52, 0.06, 2.4), 'brush': coat(brush, 0.56, 0.13, 2.8),
            'nose': gloss(SOOT, 0.4, spot=0.8), 'eyeL': eye(AMBER, side=1), 'eyeR': eye(AMBER, side=-1), 'lid': lid(FOX, 0.5)}


# ───────────────────────────── Kotek: a grey tabby with a bell ─────────────────────────────
GREY = ramp('#2a2c3a', '#40434f', '#5a5e6c', '#777c8a', '#959aa6', '#b6bac4', '#d6d9e0')
SNOW = ramp('#7c7f96', '#a4a8bc', '#c8ccda', '#e2e5ee', '#f4f6fa', '#ffffff')
ROSE = ramp('#8a3a50', '#bc5a70', '#e2848e', '#f8b0b0', '#ffd6d0')
GOLD = ramp('#4a2606', '#87500e', '#c07c1a', '#eaa92e', '#ffd15c', '#ffeaa0', '#fffbe0')
LEAF = ramp('#06240e', '#125c22', '#2ea03a', '#7ce04a', '#e6ffa0')


def cat():
    c = Clay(1.15)
    body = c.part((0, -4.5, -3), 'body')
    c.soft(body, (-2.5, -8.0, -4.0), (2.5, -4.0, 4.5), 'fur')
    c.soft(body, (-3.0, -7.5, 1.0), (3.0, -3.5, 5.0), 'fur')
    c.soft(body, (-2.5, -7.5, -5.5), (2.5, -3.5, -3.0), 'fur')
    c.box(body, (-1.5, -6.0, -6.0), (1.5, -3.0, -4.5), 'fur')
    c.soft(body, (-3.0, -7.5, -5.75), (3.0, -6.5, -2.75), 'collar')
    bell = c.part((0, -6.6, -6.0), 'tail', body)
    c.soft(bell, (-0.75, -6.75, -7.0), (0.75, -5.25, -5.5), 'bell')
    head = c.part((0, -7.5, -3.5), 'head', body)
    c.soft(head, (-3.5, -13.0, -9.0), (3.5, -7.5, -3.5), 'face')
    c.box(head, (-4.0, -10.0, -8.0), (4.0, -8.0, -5.0), 'face')
    c.soft(head, (-1.5, -9.5, -10.0), (1.5, -7.5, -8.5), 'snout')
    c.box(head, (-0.5, -9.75, -10.25), (0.5, -9.25, -9.75), 'nose')
    eyes(c, head, 1.9, -3.1, -5.5, 2.0, 2.5)
    c.pair((2.2, -12.6, -6.2), 'ear', head, [((-1.5, -1.25, -0.5), (1.5, 0.75, 1.0), 'ear'), ((-1.0, -2.25, -0.5), (1.0, -1.25, 0.5), 'ear'), ((-0.5, -3.25, -0.25), (0.5, -2.25, 0.25), 'ear')], rot=(-4, -10, 8))
    # whiskers: a sheet on each cheek, seen through
    for sgn in (1, -1):
        w = c.part((sgn * 1.3, -8.5, -9.6), '', head, rot=(0, -24 * sgn, 0), fine=2)
        c.sheet(w, (0, -1.25, 0), (sgn * 3.5, 1.25, 0), 'whisker', mirror=sgn < 0)
    t1 = c.part((0, -6.9, 4.4), 'tail', body, rot=(38, 0, 0))
    c.box(t1, (-0.75, -0.75, -0.8), (0.75, 0.75, 3.4), 'tail')
    j = back((0, -6.9, 4.4), 3.2, 38)
    t2 = c.part(j, 'tail', t1, rot=(74, 0, 0))
    c.box(t2, (-0.75, -0.75, -0.4), (0.75, 0.75, 3.1), 'tail')
    j = back(j, 2.9, 74)
    t3 = c.part(j, 'tail', t2, rot=(122, 0, 0))
    c.box(t3, (-0.75, -0.75, -0.4), (0.75, 0.75, 2.6), 'tail')
    legs(c, 1.5, -3.2, 3.0, -4.0, 'leg', paw=(2.5, 1.0, 2.75), drop=2.0)
    lids(c, head, 1.9, -3.1, -5.5)
    return c


def stripes(u, period, share, seed=1):
    """Bands across a coat, each a little crooked."""
    return np.abs(((u / period) % 1) - 0.5) * 2 > 1 - share


def paint_cat():
    def fur(c):
        low = c.Y + c.frill(along(c), 0.5)
        dark = stripes(c.Z + 0.35 * np.abs(c.Y + 8) + c.frill(c.Y, 0.3), 2.0, 0.42) & (c.Z > -3.2) & (low < -5.4)
        ridge = (c.face == 'top') & (np.abs(c.X) < 0.6)
        return [(None, GREY, 0.05), (dark | ridge, GREY, -0.24), ((low > -4.6) | (c.Z < -4.4) & (np.abs(c.X) < 2.1 + 0.3 * c.frill(c.Y, 1)), SNOW, 0.08)]

    def face(c):
        x, y = np.abs(c.x), c.y + c.frill(c.x if not side(c) else c.z, 0.3, 0.8)
        muzzle = (c.face != 'top') & (y > -1.55 + 0.3 * np.maximum(0, x - 1.6)) & (c.z < -3.0) | (c.face == 'front') & (x < 0.8 - 0.1 * (y + 3.5)) & (y > -4.2) & (y < -1.2)
        # the tabby's sign on its forehead, stripes on its cheeks
        sign = (c.face == 'front') & (y < -4.3) & ((np.abs(x - 0.75) < 0.26) | (np.abs(x - 2.2) < 0.26)) | (c.face == 'top') & (np.abs((x + 0.25) % 1.5 - 1.0) < 0.27) & (c.z < -1.2)
        cheek = side(c) & (np.abs((c.y + 0.25 * c.z + 20) % 1.6 - 0.8) < 0.3) & (c.z > -4.4) & (c.y < -1.4)
        return [(None, GREY, 0.07), (sign | cheek | (c.face == 'back') & stripes(c.y, 1.8, 0.35), GREY, -0.24), (muzzle, SNOW, 0.10)]

    def snout(c):
        mouth = (c.face == 'front') & ((np.abs(c.x) < 0.25) & (c.y > -1.6) & (c.y < -0.9) | (np.abs(np.abs(c.x) - 0.6) < 0.27) & (np.abs(c.y + 0.62) < 0.27))
        return [(None, SNOW, 0.12), (mouth, GREY, -0.35)]

    def ear(c):
        return [(None, GREY, -0.06), ((c.face == 'front') & (np.abs(c.x) < 0.95 + 0.25 * c.y) & (c.y > -2.0), ROSE, 0.06)]

    def tail(c):
        run = c.z + (0 if c.p['rot'][0] == 38 else 3.2 if c.p['rot'][0] == 74 else 6.1)
        return [(None, GREY, 0.05), (stripes(run, 1.6, 0.5), GREY, -0.22), (run > 7.6, SNOW, 0.05)]

    def leg(c):
        y = c.Y + c.frill(c.X + c.Z, 0.35)
        return [(None, GREY, 0.05), (stripes(c.Y, 1.5, 0.4) & (c.Y < -1.8), GREY, -0.2), (y > -1.35, SNOW, 0.08), toes(c, GREY, -0.05)]

    def sheets(s, t):
        q = s.pic(*s.size('whisker')[:2], seed=3)
        for y0, y1 in ((2.2, 0.4), (2.6, 2.6), (3.0, 4.7)):
            q.put(q.line([(0.2, y0), (6.8, y1)], 0.3), '#f4f6fa', 0.85)
        s.pane('whisker', q)
    collar = lambda c: [(None, ramp('#0c3a4a', '#12627a', '#1f94a8', '#46c4cc', '#9aeee4'), 0.0), (side(c) & (np.abs((c.Z + 20) % 1.0 - 0.5) < 0.26) & (np.abs(c.Y + 6.9) < 0.27), GOLD, 0.2)]  # noqa: E731
    return {'fur': coat(fur), 'face': coat(face, 0.55, 0.08), 'snout': coat(snout, 0.58, 0.04), 'ear': coat(ear, 0.52, 0.06), 'tail': coat(tail), 'leg': coat(leg, 0.54, 0.08), 'collar': shell(collar, 0.5), 'nose': gloss(ROSE, 0.62), '_sheets': sheets,
            'bell': shell(lambda c: [(None, GOLD, 0.05), ((c.face == 'front') & (c.y > 0.55) & (np.abs(c.x) < 0.3), GOLD, -0.6), (np.abs(c.y - 0.45) < 0.2, GOLD, -0.25)], 0.6), 'eyeL': eye(LEAF, side=1), 'eyeR': eye(LEAF, side=-1), 'lid': lid(GREY, 0.5)}


# ───────────────────────────── Piesek: a golden puppy ─────────────────────────────
HONEY = ramp('#6a3408', '#945010', '#bd7320', '#dc9638', '#efb556', '#fad080', '#ffe6b0')
BARK = ramp('#2e1408', '#4a2310', '#6b381a', '#8f5228', '#b3723e', '#d09a68')
CHERRY = ramp('#5a0a14', '#8f121e', '#c4202a', '#ea4038', '#ff7a62', '#ffb8a0')
COCOA = ramp('#1a0a04', '#3e1c0a', '#74390f', '#b2682a', '#f0b26a')


def dog():
    c = Clay(1.2)
    body = c.part((0, -5, -3.5), 'body')
    c.soft(body, (-3.0, -9.0, -4.5), (3.0, -4.0, 4.5), 'fur')
    c.soft(body, (-3.5, -8.5, 1.0), (3.5, -3.5, 5.5), 'fur')
    c.soft(body, (-2.5, -8.0, -6.5), (2.5, -3.5, -4.0), 'fur')
    c.box(body, (-1.5, -4.0, -6.0), (1.5, -3.0, -4.0), 'fur')
    c.soft(body, (-3.25, -8.5, -6.75), (3.25, -6.75, -3.75), 'collar')
    head = c.part((0, -8.5, -4.5), 'head', body)
    c.soft(head, (-3.5, -14.5, -9.5), (3.5, -8.0, -4.0), 'face')
    c.box(head, (-2.0, -11.0, -12.5), (2.0, -8.75, -9.0), 'snout')
    c.box(head, (-1.25, -11.5, -12.0), (1.25, -10.75, -9.0), 'snout')
    c.both(head, (0.25, -9.5, -12.75), (2.25, -8.0, -9.0), 'snout')                  # lips that hang on both sides
    c.box(head, (-1.0, -12.0, -13.0), (1.0, -10.75, -12.0), 'nose')
    c.box(head, (-0.75, -8.5, -13.0), (0.75, -6.5, -12.5), 'tongue')
    eyes(c, head, 2.0, -3.6, -5.0, 2.0, 2.5)
    c.pair((3.4, -13.9, -6.8), 'ear', head, [((-0.25, -0.75, -1.5), (1.25, 1.0, 1.5), 'ear'), ((0.0, 0.75, -2.0), (1.5, 4.75, 2.0), 'ear'), ((0.25, 4.75, -1.5), (1.25, 5.75, 1.0), 'ear')], rot=(8, 0, -9))
    tag = c.part((0, -7.2, -6.7), 'tail', body)
    c.box(tag, (-1.0, -7.25, -7.25), (1.0, -5.25, -6.75), 'tag')
    t1 = c.part((0, -7.9, 4.6), 'tail', body, rot=(44, 0, 0))
    c.box(t1, (-1.0, -1.0, -0.8), (1.0, 1.0, 2.6), 'tail')
    j = back((0, -7.9, 4.6), 2.2, 44)
    t2 = c.part(j, 'tail', t1, rot=(76, 0, 0))
    c.soft(t2, (-1.5, -1.5, -0.4), (1.5, 1.5, 3.1), 'tail')
    j = back(j, 2.6, 76)
    t3 = c.part(j, 'tail', t2, rot=(118, 0, 0))
    c.box(t3, (-1.0, -1.0, -0.4), (1.0, 1.0, 2.6), 'tail')
    legs(c, 2.0, -3.5, 3.4, -4.4, 'leg', w=2.5, thigh=3.5, paw=(3.0, 1.0, 3.25), drop=2.0)
    lids(c, head, 2.0, -3.6, -5.0)
    return c


def paint_dog():
    def fur(c):
        low = c.Y + c.frill(along(c), 0.6)
        saddle = (low < -6.6 + 0.8 * np.sin(c.Z * 0.9)) & (np.abs(c.Z - 1.5) < 3.2)
        return [(None, HONEY, 0.03), (saddle, HONEY, -0.13), ((low > -4.7) | (c.Z < -5.4) & (np.abs(c.X) < 2.1 + 0.4 * c.frill(c.Y, 1)), CREAM, 0.08)]

    def face(c):
        blaze = np.abs(c.x) < np.where(c.face == 'front', 0.75 + 0.22 * np.maximum(0, c.y + 3.2) * 1.4, 0.75) + 0.25 * c.frill(c.y + c.z, 0.7)
        # a brown patch over one eye
        patch = (np.hypot((c.x - 2.3) / 1.9, (c.y + 3.9) / 2.1) < 1) & (c.face == 'front') | (c.face == 'left') & (c.z < -2.6 + 0.4 * c.frill(c.y, 1)) & (c.y < -1.6) | (c.face == 'top') & (c.x > 0.9) & (c.z < -2.8)
        return [(None, HONEY, 0.05), (patch, BARK, 0.12), (blaze & (c.face in ('front', 'top')) & (c.z < -1.5) | (c.face == 'front') & (c.y > -1.4), CREAM, 0.10)]

    def snout(c):
        dots = (c.face != 'top') & (np.abs(np.abs(c.x) - 1.5) < 0.26 if c.face == 'front' else np.abs(c.z + 7.2) < 0.26) & (np.abs(c.y + 0.55) < 0.26)
        mouth = (c.face == 'front') & (np.abs(c.x) < 0.27) & (c.y > -2.0)
        return [(None, CREAM, 0.10), (dots, BARK, 0.2), (mouth, BARK, -0.1)]

    def leg(c):
        y = c.Y + c.frill(c.X + c.Z, 0.4)
        return [(None, HONEY, 0.03), (y > -1.7, CREAM, 0.08), toes(c, BARK, 0.15, 0.55)]

    def tail(c):
        return [(None, HONEY, 0.05), ((c.face == 'bottom') | (c.p['rot'][0] == 118) & (c.z > 0.9), CREAM, 0.05)]
    red = lambda c: [(None, CHERRY, 0.0), ((np.abs(c.Y + 7.4) < 0.27) & (np.abs((along(c) + 20.25) % 1.5 - 0.75) < 0.27), GOLD, 0.25)]  # noqa: E731
    return {'fur': coat(fur, amp=0.12), 'face': coat(face, 0.56, 0.09), 'snout': coat(snout, 0.58, 0.05), 'leg': coat(leg), 'tail': coat(tail, 0.56, 0.14, 2.6), 'ear': coat(lambda c: [(None, BARK, 0.06 - 0.03 * c.y)], 0.5, 0.14, 2.6), 'collar': shell(red, 0.5),
            'tongue': shell(lambda c: [(None, ROSE, 0.05), ((c.face == 'front') & (np.abs(c.x) < 0.27) & (c.y < 1.6), ROSE, -0.15)], 0.55), 'tag': shell(lambda c: [(None, GOLD, 0.05), ((c.face == 'front') & (np.abs(c.x) + np.abs(c.y - 0.85) < 0.6), GOLD, -0.3)], 0.6),
            'nose': gloss(SOOT, 0.4, spot=0.9), 'eyeL': eye(COCOA, side=1), 'eyeR': eye(COCOA, side=-1), 'lid': lid(HONEY, 0.5)}


# ───────────────────────────── Panda: round, with a stick of bamboo ─────────────────────────────
INK = ramp('#0e0e16', '#1a1a26', '#282836', '#3a3a4a', '#525264', '#6e6e82')
MILK = ramp('#7a7884', '#a5a2a8', '#cac6c4', '#e4e0da', '#f5f2ea', '#fffef8')
BAMBOO = ramp('#1c4a14', '#2f7020', '#4c9a2e', '#7cc244', '#b2e06a', '#e0f7a8')


def panda():
    c = Clay(1.2)
    body = c.part((0, -5, -3.5), 'body')
    c.soft(body, (-4.0, -11.0, -5.0), (4.0, -3.5, 5.5), 'fur', 1.0)
    c.soft(body, (-4.5, -10.0, -1.0), (4.5, -3.5, 5.0), 'fur', 1.0)                 # the belly and behind
    c.soft(body, (-4.5, -9.5, -5.0), (4.5, -4.0, -1.5), 'fur', 0.5)                 # shoulders
    c.box(body, (-2.5, -7.5, -5.5), (2.5, -3.5, -4.0), 'fur')
    head = c.part((0, -9, -5), 'head', body)
    c.soft(head, (-4.5, -16.0, -10.5), (4.5, -8.5, -4.0), 'face', 1.0)
    c.soft(head, (-5.0, -12.5, -9.5), (5.0, -9.0, -5.0), 'face', 0.5)               # cheeks
    c.soft(head, (-2.0, -11.5, -12.0), (2.0, -9.0, -10.0), 'snout', 0.5)
    c.box(head, (-1.0, -12.0, -12.5), (1.0, -11.0, -11.5), 'nose')
    eyes(c, head, 2.3, -3.1, -5.5, 2.0, 2.0)
    c.pair((3.4, -15.3, -7.2), 'ear', head, [((-1.5, -1.5, -0.75), (1.5, 1.0, 0.75), 'ear'), ((-1.0, -2.25, -0.75), (1.0, -1.5, 0.75), 'ear')], rot=(-6, -14, 14))
    stick = c.part((0.6, -9.0, -11.9), '', head, rot=(0, 10, -14))
    c.box(stick, (-3.5, -0.5, -0.5), (4.5, 0.5, 0.5), 'cane')
    leaf = c.part((4.7, -10.6, -12.6), '', head, rot=(0, 20, -52), fine=2)
    c.sheet(leaf, (-0.4, -1.25, 0), (3.6, 1.25, 0), 'leaf')
    leaf = c.part((4.4, -10.3, -12.4), '', head, rot=(30, -10, 24), fine=2)
    c.sheet(leaf, (-0.4, -1.25, 0), (3.6, 1.25, 0), 'leaf')
    tail = c.part((0, -7.6, 5.0), 'tail', body)
    c.soft(tail, (-1.5, -9.0, 4.5), (1.5, -6.0, 6.5), 'tail', 0.5)
    legs(c, 2.6, -3.3, 3.2, -4.5, 'leg', w=3.0, thigh=4.0, paw=(3.5, 1.5, 4.0), drop=2.5)
    lids(c, head, 2.3, -3.1, -5.5, 2.2, 2.2)
    return c


def paint_panda():
    def fur(c):
        z = c.Z + c.frill(c.Y if side(c) else c.X, 0.5)
        band = z < -1.4
        chest = (c.Z < -4.4) & (c.Y > -4.6)
        return [(None, MILK, 0.05), (band, INK, -0.06), (chest, INK, -0.08), ((c.Y > -4.3) & (c.Z > 1.0), MILK, -0.12)]

    def face(c):
        x, y = np.abs(c.x), c.y
        # the patches: drooping outwards, like a sleepy bear's
        u, v = (x - 2.5) * 0.83 + (y + 2.85) * 0.55, -(x - 2.5) * 0.55 + (y + 2.85) * 0.83
        patch = (c.face == 'front') & ((v / 1.75) ** 2 + (u / 2.2) ** 2 + 0.10 * c.frill(y, 1.0) < 1) & (c.z < -4.4)
        rosy = (c.face == 'front') & (np.hypot((x - 3.5) / 0.9, (y + 0.9) / 0.6) < 1)
        return [(None, MILK, 0.10), (patch, INK, 0.0), (rosy, ROSE, 0.28)]

    def snout(c):
        mouth = (c.face == 'front') & (np.abs(c.x) < 0.26) & (c.y > -1.8) & (c.y < -0.9)
        return [(None, MILK, 0.10), (mouth, INK, 0.1)]

    def leg(c):
        pads = (c.face == 'bottom') & (c.y > -c.p['_at'][1] - 0.1) & (np.hypot(c.x, c.z + 0.2) < 0.9)
        return [(None, INK, 0.08), toes(c, INK, -0.28, 0.75, 1.0), (pads, ROSE, 0.0)]

    def sheets(s, t):
        q = s.pic(*s.size('leaf')[:2], seed=4)
        w, h = q.w, q.h
        m = q.poly([(0, h / 2), (w * 0.3, 0.2), (w * 0.65, 0.5), (w, h / 2 + 0.2), (w * 0.6, h - 0.4), (w * 0.28, h - 0.3)])
        q.fill(m, BAMBOO, 0.62 - 0.16 * (q.y / h) + 0.12 * np.sin(q.x * 2.2 + q.y), 0.3)
        q.fill(m & (np.abs(q.y - h / 2) < 0.26), BAMBOO, 0.92, 0)
        q._over(q.edge(m) & (q.y > h / 2), BAMBOO[0], 0.45)
        s.pane('leaf', q)
    cane = lambda c: [(None, BAMBOO, 0.05), (np.abs((c.x + 20.5) % 2.5 - 1.25) < 0.26, BAMBOO, -0.32), (np.abs((c.x + 20) % 2.5 - 1.25) < 0.26, BAMBOO, 0.25), ((c.face in ('left', 'right')) & (np.hypot(c.y, c.z) < 0.3), BAMBOO, -0.4)]  # noqa: E731
    return {'fur': coat(fur, 0.56, 0.08), 'face': coat(face, 0.56, 0.06), 'snout': coat(snout, 0.58, 0.04), 'leg': coat(leg, 0.36, 0.09), 'tail': coat(lambda c: [(None, MILK, 0.04)], amp=0.08), 'cane': shell(cane, 0.5), '_sheets': sheets,
            'ear': coat(lambda c: [(None, INK, 0.0), ((c.face == 'front') & (np.hypot(c.x, c.y + 0.2) < 0.85), INK, 0.26)], 0.36, 0.08), 'nose': gloss(INK, 0.4, spot=0.9), 'eyeL': eye(AMBER, side=1, rim='#14101a'), 'eyeR': eye(AMBER, side=-1, rim='#14101a'), 'lid': lid(INK, 0.4, '#6a6a80')}


# ───────────────────────────── Pingwin: a chick in a knitted scarf ─────────────────────────────
NIGHT = ramp('#080b1a', '#10152c', '#1a2240', '#263258', '#374874', '#546894', '#7e92ba')
BEAK = ramp('#7a2c04', '#b04c08', '#e07812', '#fca024', '#ffc85a', '#ffe8a0')
CORN = ramp('#a86a0c', '#e0a020', '#ffcc44', '#ffe68a', '#fff6c8')


def penguin():
    c = Clay(1.2)
    body = c.part((0, -1, 0), 'body')
    c.soft(body, (-3.5, -10.0, -3.0), (3.5, -0.75, 3.0), 'down', 1.0)
    c.soft(body, (-4.0, -7.5, -3.5), (4.0, -1.5, 3.5), 'down', 1.0)                 # a full belly
    c.box(body, (-2.0, -6.5, -4.0), (2.0, -2.0, -3.0), 'down')
    c.soft(body, (-3.75, -10.25, -3.75), (3.75, -8.75, 3.5), 'scarf', 0.5)
    head = c.part((0, -10, 0), 'head', body)
    c.soft(head, (-3.5, -15.5, -3.5), (3.5, -9.75, 3.0), 'head', 1.0)
    c.soft(head, (-4.0, -13.5, -3.0), (4.0, -10.5, 2.5), 'head', 0.5)
    c.box(head, (-0.75, -16.25, -1.0), (0.75, -15.25, 1.0), 'head')                 # down that stands up
    c.box(head, (-0.25, -16.75, 0.0), (0.25, -16.0, 1.5), 'head')
    c.box(head, (-1.0, -12.5, -5.0), (1.0, -11.5, -3.0), 'beak')
    c.box(head, (-0.5, -12.25, -5.75), (0.5, -11.25, -4.75), 'beak')
    c.box(head, (-0.75, -11.6, -4.5), (0.75, -11.1, -3.0), 'beaklow')
    eyes(c, head, 1.95, -2.9, -3.5, 1.5, 2.0)
    c.pair((3.7, -8.9, 0), ('beatL', 'beatR'), body, [((-0.25, -0.5, -1.5), (0.75, 4.0, 1.5), 'flip'), ((0.0, 3.75, -1.25), (1.0, 6.0, 1.25), 'flip'), ((0.25, 6.0, -0.75), (0.75, 7.0, 0.75), 'flip')], rot=(0, 0, -6))
    foot = [((-1.25, 0.0, -2.5), (1.25, 1.0, 0.0), 'foot')] + [((x - 0.5, 0.0, -3.25), (x + 0.5, 1.0, -2.25), 'foot') for x in (-1.0, 0.0, 1.0)]
    c.pair((1.8, -1.0, -0.5), ('legFL', 'legFR'), body, foot)
    tail = c.part((0, -2.6, 3.0), 'tail', body, rot=(-20, 0, 0))
    c.box(tail, (-1.0, -0.5, 0.0), (1.0, 0.5, 2.0), 'down')
    end = c.part((2.0, -9.2, -3.9), 'wisp', body, own=True, phase=0.4, rate=0.35)
    c.box(end, (-1.0, 0.0, -0.75), (1.0, 4.0, -0.25), 'scarfend')
    c.box(end, (-1.25, -0.75, -0.9), (1.25, 0.5, 0.1), 'scarf')
    lids(c, head, 1.95, -2.9, -3.5, 1.7, 2.2)
    return c


def paint_penguin():
    def body(c):
        x = np.abs(c.X)
        white = (c.Z < -2.4) & (x + 0.2 * c.frill(c.Y, 1) < 2.9) & (c.face != 'top') | (c.face == 'bottom')
        return [(None, NIGHT, 0.0 + 0.03 * (c.Y + 6)), (white, SNOW, 0.02), (white & (c.Y < -7.2), CORN, 0.1)]

    def head(c):
        x, y = np.abs(c.X), c.Y
        # the face: two round fields that meet over the beak – a heart
        heart = (c.face == 'front') & (np.hypot((x - 1.7) / 1.75, (y + 12.7) / 2.0) < 1) | (c.face == 'front') & (x < 2.7) & (y > -12.6)
        gold = side(c) & (np.hypot((c.Z + 1.4) / 1.2, (y + 11.9) / 0.9) < 1)
        return [(None, NIGHT, 0.03), (heart, SNOW, 0.07), (gold, CORN, 0.02)]

    def scarf(c):
        k = along(c) if c.face not in ('top',) else c.X + c.Z
        wool = 0.10 * np.where((np.floor(k * 2) + np.floor(c.Y * 2)) % 2 == 0, 1, -1)
        return [(None, CHERRY, wool), (np.abs((k + 21) % 3.0 - 1.5) < 0.5, SNOW, wool)]

    def fringe(c):
        wool = 0.10 * np.where((np.floor(c.x * 2) + np.floor(c.y * 2)) % 2 == 0, 1, -1)
        cut = (c.y > 3.45) & (np.floor(c.x * 2 + 20) % 2 == 0)
        return [(None, CHERRY, wool), ((np.abs(c.y - 2.0) < 0.5) | (c.y > 3.0), SNOW, wool), (cut, CHERRY, -0.2)]
    flip = lambda c: [(None, NIGHT, 0.02), ((c.face in ('right',)), SNOW, -0.1), ((c.y > 5.6), NIGHT, 0.2)]  # noqa: E731
    return {'down': plumes(body, 0.52, 0.07), 'head': plumes(head, 0.52, 0.05), 'flip': plumes(flip, 0.5, 0.08), 'scarf': shell(scarf, 0.5), 'scarfend': shell(fringe, 0.5), 'beak': gloss(BEAK, 0.62), 'beaklow': gloss(BEAK, 0.45),
            'foot': shell(lambda c: [(None, BEAK, 0.02)], 0.52, edge=1.8), 'eyeL': eye(ramp('#0a1a3a', '#143a78', '#2a78c8', '#74c0f8', '#dcf4ff'), side=1), 'eyeR': eye(ramp('#0a1a3a', '#143a78', '#2a78c8', '#74c0f8', '#dcf4ff'), side=-1), 'lid': lid(SNOW, 0.7)}


# ───────────────────────────── Króliczek: up on its haunches with a carrot ─────────────────────────────
LINEN = ramp('#9a8478', '#c4aea0', '#dfcfc2', '#f0e6dc', '#fbf6f0', '#ffffff')
CARROT = ramp('#8a2a04', '#c04a08', '#ee7414', '#ff9a34', '#ffc474')


def bunny():
    c = Clay(1.0)
    body = c.part((0, -2.5, 0), 'body')
    c.soft(body, (-3.0, -6.5, -3.0), (3.0, -0.5, 4.0), 'fur', 1.0)
    c.soft(body, (-2.5, -7.0, -3.5), (2.5, -1.0, 1.0), 'fur', 0.5)
    c.both(body, (2.0, -4.5, -0.5), (3.75, -0.5, 3.75), 'fur')                       # haunches
    c.both(body, (1.0, -1.25, -4.0), (3.5, 0.0, 1.5), 'paw')                         # the long hind feet
    c.both(body, (0.75, -4.75, -4.75), (2.25, -3.25, -2.5), 'hand')
    head = c.part((0, -5.6, -1.6), 'head', body)
    c.soft(head, (-3.5, -11.5, -5.0), (3.5, -5.75, 0.5), 'face', 1.0)
    c.soft(head, (-4.0, -8.75, -4.25), (4.0, -6.0, -0.75), 'face', 0.5)
    c.soft(head, (-1.5, -8.0, -5.75), (1.5, -6.25, -4.5), 'snout', 0.5)
    c.box(head, (-0.5, -8.5, -6.0), (0.5, -7.75, -5.25), 'nose')
    c.box(head, (-0.5, -6.5, -5.5), (0.5, -5.75, -5.0), 'tooth')
    eyes(c, head, 2.1, -3.25, -3.4, 1.5, 2.5)
    ear = [((-1.0, -2.0, -0.5), (1.0, 0.75, 0.5), 'ear'), ((-1.25, -5.0, -0.5), (1.25, -2.0, 0.5), 'ear')]
    left, right = c.pair((1.7, -11.2, -2.2), 'ear', head, ear, rot=(4, -8, 10))
    c.box(right, (-0.75, -6.5, -0.5), (0.75, -5.0, 0.5), 'ear')
    tip = c.part((2.6, -16.0, -2.5), 'ear', left, rot=(18, -10, 112), own=True, phase=0)        # one ear hangs over
    c.box(tip, (-1.0, -2.75, -0.5), (1.0, 0.25, 0.5), 'ear')
    tail = c.part((0, -3.0, 3.8), 'tail', body)
    c.soft(tail, (-1.5, -4.75, 3.25), (1.5, -1.75, 6.0), 'tail', 0.5)
    veg = c.part((0.2, -4.1, -4.9), '', body, rot=(12, 0, 58))
    c.box(veg, (-1.0, -2.0, -1.0), (1.0, 0.5, 1.0), 'carrot')
    c.box(veg, (-0.75, 0.5, -0.75), (0.75, 2.0, 0.75), 'carrot')
    c.box(veg, (-0.5, 2.0, -0.5), (0.5, 3.5, 0.5), 'carrot')
    for x, z, h in ((-0.5, -0.25, 2.0), (0.25, 0.25, 2.5), (0.5, -0.5, 1.5)):
        c.box(veg, (x - 0.25, -2.0 - h, z - 0.25), (x + 0.25, -2.0, z + 0.25), 'green')
    lids(c, head, 2.1, -3.25, -3.4, 1.7, 2.7)
    return c


def paint_bunny():
    def fur(c):
        belly = (c.Z < -2.4) & (np.abs(c.X) < 2.0 + 0.3 * c.frill(c.Y, 1))
        return [(None, LINEN, -0.10), (c.Y + c.frill(along(c), 0.6) > -2.2, LINEN, 0.0), (belly, LINEN, 0.10)]

    def face(c):
        x, y = np.abs(c.x), c.y
        rosy = (c.face == 'front') & (np.hypot((x - 3.0) / 0.8, (y + 1.5) / 0.55) < 1)
        light = (c.face == 'front') & (x < 1.0 + 0.4 * np.maximum(0, y + 3.0)) & (y > -5.0)
        return [(None, LINEN, -0.06), (light, LINEN, 0.10), (rosy, ROSE, 0.25)]

    def ear(c):
        return [(None, LINEN, -0.08), ((c.face == 'front') & (np.abs(c.x) < 0.76) & (c.y < 0.2) & (c.y > -6.2), ROSE, 0.10 + 0.03 * c.y)]
    carrot = lambda c: [(None, CARROT, 0.04), ((np.abs((c.y + 20.3) % 1.5 - 0.75) < 0.27) & (np.abs(c.x + 0.3) < 0.55), CARROT, -0.25)]  # noqa: E731
    mouth = lambda c: [(None, LINEN, 0.12), ((c.face == 'front') & (np.abs(c.x) < 0.27) & (c.y > -2.0), ROSE, -0.2)]  # noqa: E731
    return {'fur': coat(fur, 0.62, 0.07), 'face': coat(face, 0.62, 0.05), 'snout': coat(mouth, 0.58, 0.03), 'ear': coat(ear, 0.56, 0.05), 'tail': coat(lambda c: [(None, LINEN, 0.12)], 0.6, 0.08, 1.8), 'carrot': shell(carrot, 0.55), 'green': shell(lambda c: [(None, BAMBOO, 0.05)], 0.5),
            'paw': coat(lambda c: [(None, LINEN, 0.02), toes(c, LINEN, -0.35, 0.5, 1.0)], 0.58, 0.05), 'hand': coat(lambda c: [(None, LINEN, 0.04)], 0.58, 0.05), 'tooth': gloss(MILK, 0.8), 'nose': gloss(ROSE, 0.5),
            'eyeL': eye(ramp('#2a0a1c', '#5c1838', '#a83a60', '#ee7a98', '#ffd6e0'), side=1), 'eyeR': eye(ramp('#2a0a1c', '#5c1838', '#a83a60', '#ee7a98', '#ffd6e0'), side=-1), 'lid': lid(LINEN, 0.6)}


# ───────────────────────────── Jednorożec: a foal with a mane like a sunset ─────────────────────────────
PEARL = ramp('#7a74a0', '#a49ec6', '#c8c4e0', '#e4e0f2', '#f6f3fb', '#ffffff')
LOCKS = [ramp('#a01e5a', '#d63a7e', '#ff6aa4', '#ffa2c6', '#ffd6e6'), ramp('#b0481c', '#e87432', '#ffa056', '#ffc890', '#ffe8cc'), ramp('#a8801a', '#e0b42e', '#ffdc5c', '#ffee9c', '#fffbd8'),
         ramp('#1c8a5a', '#34bc80', '#66e4a8', '#a6f6cc', '#dcffee'), ramp('#1a62ae', '#3490e0', '#66bcff', '#a6dcff', '#dcf4ff'), ramp('#5a2ea6', '#8450d8', '#aa80f8', '#ceb2ff', '#ecdfff')]
LILAC = ramp('#1e0a42', '#4a1c8c', '#8a44d8', '#c68cff', '#f2dcff')


def unicorn():
    c = Clay(1.0)
    body = c.part((0, -5, -3), 'body')
    c.soft(body, (-2.5, -9.5, -4.0), (2.5, -4.75, 4.5), 'coat', 0.5)
    c.soft(body, (-3.0, -9.5, 1.0), (3.0, -4.5, 5.5), 'coat', 0.5)
    c.soft(body, (-2.75, -9.5, -5.0), (2.75, -4.5, -1.5), 'coat', 0.5)
    head = c.part((0, -8.5, -3.5), 'head', body)
    c.soft(head, (-1.75, -13.0, -6.0), (1.75, -7.0, -2.0), 'coat', 0.5)              # the neck
    c.soft(head, (-3.0, -16.0, -8.5), (3.0, -10.5, -2.5), 'face', 0.5)
    c.soft(head, (-1.75, -12.75, -10.5), (1.75, -10.25, -8.0), 'muzzle', 0.5)
    eyes(c, head, 1.9, -5.35, -5.0, 1.5, 2.5)
    c.pair((2.1, -15.6, -4.2), 'ear', head, [((-0.75, -1.5, -0.5), (0.75, 0.5, 0.5), 'ear'), ((-0.5, -2.25, -0.25), (0.5, -1.5, 0.25), 'ear')], rot=(-4, -16, 12))
    horn = c.part((0, -15.6, -6.6), '', head, rot=(24, 0, 0))
    for i, (w, y, h) in enumerate(((1.5, 0.5, 2.0), (1.0, -1.5, 1.5), (1.0, -3.0, 1.0), (0.5, -4.0, 1.5))):
        c.box(horn, (-w / 2, y - h, -w / 2), (w / 2, y, w / 2), 'horn')
    c.shine(horn, ('horn',))
    # the mane: locks down the neck, each one lying over the next, a fringe over the brow
    for i, (y, z, w, h, d, x) in enumerate(((-17.0, -5.5, 2.0, 2.0, 3.0, 0.3), (-16.5, -3.5, 2.5, 3.5, 2.0, 0.5), (-14.0, -2.5, 2.5, 3.0, 2.0, 0.8), (-11.75, -2.25, 2.5, 3.0, 2.0, 0.6), (-9.75, -2.0, 2.0, 2.5, 1.5, 1.0))):
        c.box(head, (x - w / 2, y, z), (x + w / 2, y + h, z + d), 'mane')
    c.box(head, (1.5, -14.5, -3.0), (2.75, -9.0, -1.0), 'mane')
    c.box(head, (1.75, -10.0, -3.25), (3.0, -6.5, -1.5), 'mane')
    fringe = c.part((-0.3, -16.3, -8.0), '', head, rot=(0, 0, 16))
    c.box(fringe, (-1.5, -0.5, -0.75), (0.5, 1.5, 1.5), 'mane')
    c.box(fringe, (-2.0, 1.0, -0.5), (-0.75, 3.0, 0.5), 'mane')
    t1 = c.part((0, -8.8, 4.9), 'tail', body, rot=(20, 0, 0))
    c.box(t1, (-1.0, -1.0, -0.5), (1.0, 1.0, 2.4), 'tail')
    j = back((0, -8.8, 4.9), 2.0, 20)
    t2 = c.part(j, 'tail', t1, rot=(-16, 0, 0))
    c.soft(t2, (-1.5, -1.5, -0.5), (1.5, 1.5, 3.5), 'tail', 0.5)
    j = back(j, 3.1, -16)
    t3 = c.part(j, 'tail', t2, rot=(-44, 0, 0))
    c.soft(t3, (-1.5, -1.25, -0.5), (1.5, 1.25, 3.0), 'tail', 0.5)
    c.box(t3, (-0.75, -0.75, 3.0), (0.75, 0.75, 4.0), 'tail')
    for z, names in ((-3.2, ('legFL', 'legFR')), (3.4, ('legBL', 'legBR'))):
        deep = 1.0 if z < 0 else 1.5
        c.pair((1.55, -5.0, z), names, body, [((-1.0, 0, -deep), (1.0, 2.5, 1.0), 'coat'), ((-0.75, 2.0, -0.75), (0.75, 4.25, 0.75), 'coat'), ((-1.0, 2.9, -1.0), (1.0, 4.0, 1.0), 'fetlock'), ((-1.0, 4.0, -1.25), (1.0, 5.0, 1.0), 'hoof')])
    lids(c, head, 1.9, -5.35, -5.0, 1.7, 2.7)
    return c


def paint_unicorn():
    def lock(c, u):
        # which lock of hair, by a place across them; its middle catches the light
        n = np.floor(u).astype(int)
        f = u - np.floor(u)
        hair = c.strands(3.0, 0.5) * 0.07
        for i, mat in enumerate(LOCKS):
            m = n % 6 == i
            c.q.fill(m, mat, 0.58 + c.lit + hair + 0.16 * np.sin(f * math.pi) - 0.10, 0.3)
        return c

    def coat_(c):
        star = side(c) & (c.p['anim'] == 'body') & starry(c.Z - 3.4, c.Y + 7.2, 1.6, 0.75, 5)       # a gold star on its flank
        return [(None, PEARL, 0.02), ((c.Y > -5.2) & (c.p['anim'] == 'body'), PEARL, -0.10), (star, GOLD, 0.05)]

    def face(c):
        rosy = (c.face == 'front') & (np.hypot((np.abs(c.x) - 2.3) / 0.6, (c.y + 3.3) / 0.4) < 1)
        return [(None, PEARL, 0.05), (rosy, ROSE, 0.3)]

    def muzzle(c):
        hole = (c.face == 'front') & (np.abs(np.abs(c.x) - 1.0) < 0.25) & (np.abs(c.y + 3.5) < 0.25)
        return [(None, ramp('#8a5a7a', '#c08aa4', '#e6b8c6', '#f8d8dc', '#fff0ee'), 0.10), (c.z > -5.8, PEARL, 0.05), (hole | (c.face == 'front') & (np.abs(c.y + 2.5) < 0.25) & (np.abs(c.x) < 0.5), ramp('#8a4a6a', '#a86a86'), 0.4)]

    def horn(c):
        turn = c.y * 1.3 + (c.x if c.face == 'front' else -c.x if c.face == 'back' else c.z if c.face == 'left' else -c.z) * 1.0
        c.q.light(c.q.all, GOLD, np.clip(0.60 + c.lit + 0.22 * np.where((turn * 1.0) % 1.0 < 0.5, 1, -1) - 0.02 * c.y, 0, 0.99), dither=0.2)
        c.q.g[..., 3] *= 0.55
        return c
    hoof = lambda c: [(None, GOLD, 0.05)]  # noqa: E731
    return {'coat': coat(coat_, 0.58, 0.05), 'face': coat(face, 0.6, 0.04), 'muzzle': shell(muzzle, 0.56), 'mane': lambda c: lock(c, (c.pts[..., 1] + 0.3 * c.pts[..., 2] + 40) / 1.7 + 0.15 * c.frill(c.Z + c.X, 1)), 'tail': lambda c: lock(c, (c.x + 0.75 * c.y + 30) / 0.8),
            'ear': coat(lambda c: [(None, PEARL, 0.03), ((c.face == 'front') & (np.abs(c.x) < 0.4) & (c.y > -1.4), ROSE, 0.2)], 0.58, 0.03), 'horn': horn, 'fetlock': coat(lambda c: [(None, PEARL, 0.08)], 0.6, 0.08, 1.5), 'hoof': shell(hoof, 0.55, edge=1.8),
            'eyeL': eye(LILAC, side=1), 'eyeR': eye(LILAC, side=-1), 'lid': lid(PEARL, 0.6)}


def starry(x, y, r, r2, n):
    """A star with n points round (0, 0): r – its points, r2 – between them."""
    a = (np.arctan2(x, -y) * n / math.tau) % 1
    f = np.abs(a - 0.5) * 2     # 1 on a point, 0 between two
    return np.hypot(x, y) < r2 + (r - r2) * f ** 1.5


# ───────────────────────────── Sowa: big eyes, a barred breast ─────────────────────────────
OAK = ramp('#2c1a10', '#46291a', '#664028', '#885a38', '#a8784e', '#c69c70', '#e2c49c')
OAT = ramp('#8a6a4a', '#b8966e', '#dcc098', '#f2deba', '#fdf4dc')
SUN = ramp('#5a2004', '#b04c06', '#f08a10', '#ffc02a', '#fff08a')


def owl():
    c = Clay(1.0)
    body = c.part((0, 0, 0), 'body')
    c.soft(body, (-3.5, -3.5, -2.5), (3.5, 4.5, 3.0), 'down', 1.0)
    c.soft(body, (-3.0, -2.5, -3.5), (3.0, 3.5, -1.0), 'down', 0.5)
    head = c.part((0, -3, 0), 'head', body)
    c.soft(head, (-4.0, -10.0, -3.0), (4.0, -2.75, 3.5), 'head', 1.0)
    c.both(head, (0.25, -8.5, -3.75), (3.75, -4.0, -2.75), 'disc')                   # the round fields of its face
    c.box(head, (-0.75, -9.25, -3.75), (0.75, -6.5, -2.75), 'brow')
    c.box(head, (-0.75, -6.25, -5.0), (0.75, -5.0, -3.5), 'beak')
    c.box(head, (-0.5, -5.25, -5.25), (0.5, -4.0, -4.25), 'beak')
    eyes(c, head, 2.0, -3.2, -3.75, 2.5, 2.5)
    c.pair((2.9, -9.2, -2.2), 'ear', head, [((-1.0, -1.25, -0.75), (1.0, 0.75, 0.75), 'tuft'), ((-0.25, -2.5, -0.5), (1.0, -1.25, 0.5), 'tuft'), ((0.5, -3.5, -0.25), (1.0, -2.5, 0.25), 'tuft')], rot=(-8, -10, 22))
    quills(c, (3.3, -2.6, 0.4), 4.25, ((0, 1.0, 0.8, 5.5, 2.0, 3), (0, 2.5, 0.8, 5.5, 2.0, 8), (0, 3.8, 0.7, 5.5, 2.0, 14), (1, 0.8, 0.4, 5.5, 2.0, 24), (1, 1.8, 0.2, 5.0, 2.0, 38), (1, 2.5, 0.0, 4.0, 2.0, 54), (1, 2.6, -0.3, 3.0, 1.5, 72)), arm=((4.25, 1.75), (3.0, 1.25)))
    c.pair((1.6, 4.0, -0.6), ('legFL', 'legFR'), body, [((-1.0, 0.0, -1.0), (1.0, 1.25, 1.0), 'down'), ((-0.75, 1.25, -1.75), (-0.25, 2.0, 0.0), 'claw'), ((0.25, 1.25, -1.75), (0.75, 2.0, 0.0), 'claw'), ((-0.25, 1.25, 0.0), (0.25, 2.0, 1.0), 'claw')])
    tail = c.part((0, 2.8, 2.5), 'tail', body, rot=(-34, 0, 0))
    c.box(tail, (-1.5, 0.0, -0.25), (1.5, 0.5, 4.5), 'fan')
    for sgn in (1, -1):
        f = c.part((sgn * 0.6, 2.8, 2.5), '', tail, rot=(-34, 16 * sgn, 0))
        c.box(f, (-1.0, 0.2, 0.0), (1.0, 0.7, 4.0), 'fan')
    lids(c, head, 2.0, -3.2, -3.75, 2.7, 2.7)
    return c


def paint_owl():
    def down(c):
        breast = (c.face in ('front', 'bottom')) & (c.Z < -2.0) & (np.abs(c.X) < 2.8)
        bars = breast & (np.floor((c.Y + 20) * 2) % 4 == 0) & (np.floor(c.X * 2 + 40 + (np.floor((c.Y + 20) / 2) % 2) * 2) % 4 < 2)
        return [(None, OAK, 0.03), (breast, OAT, 0.03), (bars, OAK, -0.02)]

    def head(c):
        speck = (np.floor(along(c) * 2 + 60) % 5 == 0) & (np.floor((c.Y if c.face != 'top' else c.Z) * 2 + 60) % 4 == 0)
        return [(None, OAK, 0.05), (speck, OAT, -0.05)]

    def disc(c):
        r = np.hypot(np.abs(c.x) - 2.0, (c.y + 3.2) * 0.95)
        rim = r > 2.0
        rays = 0.06 * np.sin(np.arctan2(c.y + 3.2, np.abs(c.x) - 2.0) * 12)
        return [(None, OAT, 0.05 + rays), (rim, OAK, -0.12)] if c.face == 'front' else [(None, OAK, -0.02)]
    fan = lambda c: [(None, OAK, 0.06), (np.abs((c.z + 20.2) % 1.6 - 0.8) < 0.3, OAK, -0.2), (c.z > 3.4, OAT, 0.0)]  # noqa: E731

    def quill(c):
        band = (c.y > 1.6) & (np.abs((c.y + 0.4) % 1.9 - 0.95) < 0.36)
        return [(None, OAK, 0.12), (band, OAK, -0.12), (c.y > c.p['_long'] - 0.6, OAT, -0.05), ((np.abs(c.x) < 0.27) & (c.face in ('front', 'back')) & ~band, OAK, 0.24)]
    return {'down': plumes(down, 0.52, 0.10), 'head': plumes(head, 0.52, 0.08), 'disc': shell(disc, 0.6), 'brow': plumes(lambda c: [(None, OAK, -0.05)], 0.5, 0.08), 'tuft': coat(lambda c: [(None, OAK, 0.0), (c.y < -2.4, OAK, -0.2)], 0.5, 0.08), 'cover': plumes(lambda c: [(None, OAK, 0.05), (c.y > 1.0, OAK, 0.16)], 0.52, 0.12), 'quill': shell(quill, 0.5, edge=1.2),
            'beak': gloss(BEAK, 0.5), 'claw': gloss(BEAK, 0.45), 'fan': shell(fan, 0.5), 'eyeL': eye(SUN, side=1, round_=0.8), 'eyeR': eye(SUN, side=-1, round_=0.8), 'lid': lid(OAT, 0.5)}


# ───────────────────────────── Robocik: white enamel, a face of light, a jet ─────────────────────────────
ENAMEL = ramp('#5a6480', '#8893ac', '#b2bccf', '#d3dae6', '#ebeff5', '#fbfcfe')
STEEL = ramp('#161a26', '#262c3c', '#3a4256', '#545e76', '#76829c', '#a2aec4')
BLUE = ramp('#0a2a6a', '#1248a4', '#1e70dc', '#469cff', '#90ccff')
NEON = ramp('#06405a', '#0a86a8', '#1cd0e8', '#82f6ff', '#f0ffff')
RED = ramp('#6a0a14', '#b8162a', '#ff3a48', '#ff8a86', '#ffe2dc')
JET = ramp('#1a2ac0', '#2a6cff', '#4cc0ff', '#b4f2ff', '#ffffff')


def robot():
    c = Clay(1.0)
    body = c.part((0, 0, 0), 'body')
    c.soft(body, (-3.0, -3.25, -2.5), (3.0, 2.25, 2.5), 'white', 0.5)
    c.soft(body, (-2.0, -2.25, -3.25), (2.0, 1.25, -2.0), 'panel', 0.5, ways='xy')
    c.box(body, (-1.0, -4.5, -1.0), (1.0, -3.0, 1.0), 'steel')                       # the neck
    c.box(body, (-2.5, 2.0, -2.0), (2.5, 3.0, 2.0), 'steel')
    c.box(body, (-2.0, 3.0, -1.5), (2.0, 3.5, 1.5), 'blue')
    c.box(body, (-1.5, 3.5, -1.5), (1.5, 4.5, 1.5), 'nozzle')
    c.soft(body, (-2.0, -2.5, 2.0), (2.0, 1.5, 4.0), 'pack', 0.5)
    c.shine(body, ('panel', 'pack'))
    head = c.part((0, -3.5, 0), 'head', body)
    c.soft(head, (-4.0, -10.0, -3.25), (4.0, -4.0, 3.0), 'shell', 1.0)
    c.box(head, (-3.5, -9.25, -3.75), (3.5, -4.75, -3.0), 'bezel')
    c.both(head, (3.75, -8.5, -1.5), (4.75, -5.5, 1.5), 'blue')                       # ear cups with a ring of light
    c.both(head, (4.75, -8.0, -1.0), (5.25, -6.0, 1.0), 'ring')
    c.box(head, (-1.0, -10.5, -1.0), (1.0, -9.75, 1.0), 'steel')
    c.box(head, (-0.25, -12.0, -0.25), (0.25, -10.25, 0.25), 'steel')
    c.shine(head, ('ring', 'bezel'))
    c.pair((4.2, -9.0, 1.2), '', head, [((-0.25, -2.5, -0.25), (0.25, 0.5, 0.25), 'steel')], rot=(-18, 0, 14))
    face = c.part((0, -3.5, 0), 'pulse', head, glow=True, fine=2, own=True)
    c.box(face, (-3.0, -5.25, -4.0), (3.0, -1.75, -4.0), 'face', bake=False)
    lamp = c.part((0, -12.5, 0), 'pulse', head, glow=True, phase=5)
    c.soft(lamp, (-1.0, -13.5, -1.0), (1.0, -11.5, 1.0), 'lamp', 0.5)
    c.pair((3.1, -2.0, 0), ('legFL', 'legFR'), body, [((0.0, -0.75, -1.0), (1.75, 1.0, 1.0), 'blue'), ((0.5, 0.75, -0.5), (1.5, 2.5, 0.5), 'steel'), ((0.25, 2.25, -1.0), (1.75, 4.25, 1.0), 'cuff'),
                                                     ((0.25, 4.25, -1.0), (0.75, 5.5, -0.5), 'steel'), ((0.25, 4.25, 0.5), (0.75, 5.5, 1.0), 'steel'), ((1.25, 4.25, -0.25), (1.75, 5.5, 0.25), 'steel')])
    for sc, ph in ((1.0, 0.0),):
        f = c.part((0, 4.3, 0), 'flicker', body, glow=True, phase=ph, fine=2)
        for a, b, tex in (((-2.0, 4.3, 0), (2.0, 10.3, 0), 'flame'), ((0, 4.3, -2.0), (0, 10.3, 2.0), 'flameside')):
            c.sheet(f, tuple(v - w for v, w in zip(a, (0, 4.3, 0))), tuple(v - w for v, w in zip(b, (0, 4.3, 0))), tex)
    return c


def paint_robot():
    def white(c):
        seam = side(c) & (np.abs(c.Z - 0.25) < 0.26) & (c.p['anim'] == 'body') | (c.face == 'back') & (np.abs(c.X) < 0.26)
        band = (c.p['anim'] == 'body') & (np.abs(c.Y - 1.35) < 0.5) & (c.face != 'top')
        return [(None, ENAMEL, 0.10), (band, BLUE, 0.05), (seam & ~band, ENAMEL, -0.22)]

    def shell_(c):
        # a stripe over the head, rivets at the back
        stripe = (np.abs(c.X) < 0.8) & (c.face in ('top', 'back')) & (c.Z > -3.0)
        rivet = side(c) & (np.abs(np.abs(c.Z) - 2.2) < 0.26) & (np.abs(np.abs(c.Y + 7) - 2.2) < 0.26)
        return [(None, ENAMEL, 0.12), (stripe, BLUE, 0.08), (rivet, STEEL, 0.15)]

    def panel(c):
        q = c.q
        q.fill(q.all, STEEL, 0.36 + c.lit)
        if c.face == 'front':
            on = np.floor(c.t * 6 + 0.01)
            for i, (x, mat) in enumerate(((-1.0, NEON), (0.0, LEAF), (1.0, SUN))):
                q.light((np.abs(c.x - x) < 0.3) & (np.abs(c.y + 1.4) < 0.3), mat, 0.85 if (on + i * 2) % 6 < 3 else 0.35)
            level = 0.5 + 0.5 * np.sin(math.tau * (c.x / 3.0 + c.t))
            bar = (np.abs(c.x) < 1.3) & (c.y > -0.4) & (c.y < 0.9)
            q.put(bar, STEEL[0])
            q.light(bar & (0.75 - c.y < 1.1 * level), NEON, 0.45 + 0.3 * level)
        return c

    def pack(c):
        q = c.q
        q.fill(q.all, STEEL, 0.5 + c.lit * 1.4, 0.3)
        if c.face == 'back':
            q.light((np.abs(c.X) < 1.3) & (np.floor((c.Y + 20) * 2) % 2 == 0) & (c.Y > -1.8) & (c.Y < 1.0), NEON, 0.42 + 0.25 * np.sin(math.tau * (c.t - c.Y * 0.3)))
        return c

    def bezel(c):
        q = c.q
        q.fill(q.all, STEEL, 0.40 + c.lit)
        if c.face == 'front':
            glass = q.rect(0.5, 0.5, c.w - 0.5, c.h - 0.5)
            q.fill(glass, ramp('#040a18', '#08142a', '#0e2242', '#18345e'), 0.30 + 0.35 * (q.x / c.w - q.y / c.h), 0.4)
            q.put(glass & (np.abs(q.x + q.y - 3.0) < 0.36), '#24486e', 0.8)
        return c

    def face(c):
        q = c.q
        if c.face != 'front':
            return c
        x, y = np.abs(q.x - c.w / 2), q.y
        # happy eyes: an arch each; a smile; the picture has lines that run down it
        arch = (np.hypot((x - 3.3) / 1.45, (y - 2.9) / 2.1) < 1) & ~((np.hypot((x - 3.3) / 0.7, (y - 3.5) / 1.6) < 1) | (y > 3.6))
        smile = (np.hypot(x / 1.5, (y - 4.0) / 1.7) < 1) & (np.hypot(x / 1.4, (y - 3.5) / 1.5) > 1) & (y > 4.2)
        rosy = (np.abs(x - 4.8) < 0.8) & (np.abs(y - 4.6) < 0.3)
        q.light(arch | smile, NEON, 0.70 + 0.10 * np.sin(math.tau * (y / 7.0 - c.t)), dither=0.1)
        q.light(rosy, RED, 0.6)
        return c

    def sheets(s, t):
        p = s.pic(8, 12, seed=9)
        q = K.flame_pic(s.pic(8, 12, seed=9), JET, 5, t, w=0.9)
        p.rgb, p.a, p.g = q.rgb[::-1].copy(), q.a[::-1].copy(), q.g[::-1].copy()
        s.cross('flame', p)
    ring = lambda c: (c.q.light(c.q.all, NEON, np.clip(0.8 - 0.35 * np.hypot(c.y + 3.5, c.z) * (c.face in ('left', 'right')), 0.1, 0.95)), c)[1]  # noqa: E731
    lamp = lambda c: (c.q.light(c.q.all, RED, np.clip(0.42 + c.lit * 1.1, 0, 0.79)), c)[1]  # noqa: E731
    return {'white': shell(white, 0.58), 'shell': shell(shell_, 0.58), 'steel': shell(lambda c: [(None, STEEL, 0.04)], 0.5), 'blue': shell(lambda c: [(None, BLUE, 0.03)], 0.5), 'cuff': shell(lambda c: [(None, ENAMEL, 0.08), (np.abs(c.y - 2.9) < 0.26, BLUE, 0.1)], 0.58),
            'nozzle': shell(lambda c: [(None, STEEL, 0.0), (c.face == 'bottom', JET, 0.3), ((c.Y > 3.95) & (c.face != 'bottom'), STEEL, 0.25)], 0.45), 'panel': panel, 'pack': pack, 'bezel': bezel, 'face': face, 'ring': ring, 'lamp': lamp, '_sheets': sheets}


# ───────────────────────────── Smoczek: scales, horns, wings one sees the bones in ─────────────────────────────
WYRM = ramp('#3a0610', '#600c18', '#8f1620', '#c02828', '#e24a38', '#f97a56', '#ffb088')
BUFF = ramp('#8a4a20', '#bd7830', '#e4a648', '#f8cc74', '#ffe8ae', '#fff8dc')
HORN = ramp('#4a3226', '#75543e', '#a5805e', '#cfac82', '#eed6ac', '#fdf2d4')
TEAL = ramp('#04242a', '#0a5a60', '#14a89a', '#56ecc8', '#d8fff0')
FLAME = ramp('#6a1404', '#c0380a', '#f0701a', '#ffa838', '#ffdc80')


def babydragon():
    c = Clay(1.0)
    body = c.part((0, 0, 0), 'body')
    c.soft(body, (-3.0, -3.25, -3.0), (3.0, 3.0, 4.5), 'scale', 1.0)
    c.soft(body, (-2.5, -2.0, -3.75), (2.5, 3.5, 2.5), 'belly', 0.5)
    for z, h in ((-1.4, 1.0), (0.5, 1.5), (2.4, 1.0)):
        c.box(body, (-0.5, -3.0 - h, z), (0.5, -2.75, z + 1.5), 'spine')
        c.box(body, (-0.25, -3.75 - h, z + 0.75), (0.25, -3.0 - h, z + 1.5), 'spine')
    head = c.part((0, -2, -3), 'head', body)
    c.soft(head, (-3.5, -8.0, -7.5), (3.5, -2.5, -2.0), 'scale', 0.5)
    c.box(head, (-4.0, -4.5, -6.0), (4.0, -2.5, -3.0), 'scale')
    c.soft(head, (-2.5, -4.75, -10.0), (2.5, -2.5, -7.0), 'snout', 0.5)
    c.both(head, (0.5, -5.25, -9.75), (1.5, -4.5, -8.25), 'snout')                    # nostrils
    c.box(head, (-2.0, -3.0, -9.5), (2.0, -2.0, -4.0), 'jaw')
    c.both(head, (1.25, -2.9, -9.9), (1.75, -2.25, -9.4), 'tooth')
    c.box(head, (-0.5, -8.75, -6.0), (0.5, -7.75, -4.0), 'spine')
    eyes(c, head, 2.1, -4.45, -4.5, 2.0, 2.5)
    c.pair((2.3, -7.6, -3.4), '', head, [((-0.75, -1.5, -0.75), (0.75, 0.5, 0.75), 'horn'), ((-0.5, -3.0, -0.5), (0.5, -1.5, 0.5), 'horn'), ((-0.25, -4.25, -0.25), (0.25, -3.0, 0.25), 'horn')], rot=(-34, 0, 16))
    c.pair((3.6, -5.2, -3.0), 'ear', head, [((-0.25, -1.5, 0.0), (0.25, 1.0, 1.5), 'fin'), ((-0.25, -2.0, 1.25), (0.25, 0.5, 3.0), 'fin')], rot=(0, 34, 0))
    # the wings: a skin between fingers, the bones of the arm and the fingers standing out
    joint, w = (2.7, -2.4, 0.6), DRAGON_WING
    wings = c.pair(joint, ('beatL', 'beatR'), body, [], fine=2)
    # (the outer piece turns at the wrist and reaches a little under the inner one: no gap opens between them when it lags behind)
    tips = c.pair((joint[0] + w[1] / 2, joint[1] + (1.8 - DRAGON_TOP) / 2, joint[2] + 0.1), ('beatL', 'beatR'), wings, [], fine=2)
    for i, sgn in ((0, 1), (1, -1)):
        c.sheet(wings[i], (0, -DRAGON_TOP / 2, 0), (sgn * w[1] / 2, (DRAGON_HIGH - DRAGON_TOP) / 2, 0), 'wing0', mirror=i == 1)
        c.sheet(tips[i], (sgn * (DRAGON_UNDER - w[1]) / 2, -0.9, 0), (sgn * (w[2] - w[1]) / 2, DRAGON_HIGH / 2 - 0.9, 0), 'wing1', mirror=i == 1)
    for a, b, th, on in (((0.0, 12.0), (5.0, 5.0), 1.5, wings), ((5.0, 5.0), (11.0, 1.6), 1.0, wings), ((11.0, 1.6), (22.0, 3.6), 0.5, tips), ((11.0, 1.6), (18.6, 12.0), 0.5, tips)):
        ln = math.hypot(b[0] - a[0], b[1] - a[1]) / 2
        c.pair((joint[0] + a[0] / 2, joint[1] + (a[1] - DRAGON_TOP) / 2, joint[2]), '', on, [((-th / 2, -th / 2, -th / 2), (ln, th / 2, th / 2), 'bone')], rot=(0, 0, math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))))
    c.pair((joint[0] + 5.5, joint[1] + (1.6 - DRAGON_TOP) / 2, joint[2]), '', wings, [((-0.5, -1.5, -0.5), (0.5, 0.25, 0.5), 'horn')], rot=(0, 0, -16))
    t1 = c.part((0, 1.2, 3.9), 'tail', body, rot=(14, 0, 0))
    c.soft(t1, (-1.75, -1.75, -0.5), (1.75, 1.75, 3.5), 'tail', 0.5)
    j = back((0, 1.2, 3.9), 3.1, 14)
    t2 = c.part(j, 'tail', t1, rot=(28, 0, 0))
    c.box(t2, (-1.25, -1.25, -0.4), (1.25, 1.25, 3.1), 'tail')
    c.box(t2, (-0.5, -2.0, 1.0), (0.5, -1.0, 2.25), 'spine')
    j = back(j, 2.9, 28)
    t3 = c.part(j, 'tail', t2, rot=(44, 0, 0))
    c.box(t3, (-0.75, -0.75, -0.3), (0.75, 0.75, 2.7), 'tail')
    c.box(t3, (-2.0, -0.5, 2.5), (2.0, 0.5, 4.0), 'spade')
    c.box(t3, (-1.25, -0.5, 4.0), (1.25, 0.5, 5.0), 'spade')
    c.box(t3, (-0.5, -0.5, 5.0), (0.5, 0.5, 6.0), 'spade')
    for z, names in ((-1.9, ('legFL', 'legFR')), (3.0, ('legBL', 'legBR'))):
        claws = [((x - 0.25, 2.25, -2.0), (x + 0.25, 3.0, -1.25), 'horn') for x in (-0.75, 0.0, 0.75)]
        c.pair((2.1, 2.2, z), names, body, [((-1.25, -0.5, -1.25), (1.25, 1.75, 1.25), 'scale'), ((-1.25, 1.5, -1.5), (1.25, 3.0, 1.0), 'scale')] + claws)
    lids(c, head, 2.1, -4.45, -4.5)
    return c


DRAGON_WING, DRAGON_TOP, DRAGON_HIGH, DRAGON_UNDER = (0, 11, 23), 12, 18, 6


def paint_babydragon():
    import gen_wings

    def scale(c):
        spots = (c.p['anim'] == 'body') & (c.Y < -1.0)
        return [(None, WYRM, 0.0), (spots, WYRM, -0.06)]

    def belly(c):
        rib = (np.abs((c.Y + 20.25) % 1.5 - 0.75) < 0.26) if c.face == 'front' else (np.abs((c.Z + 20.25) % 1.5 - 0.75) < 0.26) if c.face == 'bottom' else False
        return [(None, BUFF, 0.05), (rib, BUFF, -0.24)]

    def snout(c):
        hole = (c.face == 'front') & (c.y < -2.5) & (np.abs(np.abs(c.x) - 1.0) < 0.26)
        return [(None, WYRM, 0.08), (hole, WYRM, -0.5)]

    def tail_(c):
        return [(None, WYRM, 0.02), (c.face == 'bottom', BUFF, 0.0)]

    def sheets(s, t):
        p = s.pic(23, 18, seed=77)
        root = (0.2, 12.4)
        f0 = [root, (5.0, 5.4), (11.0, 2.0)]
        wrist = (11.0, 1.8)
        fingers = [[wrist, (16.6, 1.8), (22.6, 4.0)], [wrist, (15.6, 5.8), (19.2, 11.8)], [wrist, (12.4, 8.0), (12.6, 15.6)], [wrist, (7.0, 8.4), (5.6, 16.8)], [root, (0.8, 14.2), (0.4, 16.0)]]
        gen_wings.membrane(p, fingers, 0.16, FLAME, 78, v=0.60, line=0.0, fold=0.10)
        q = p.poly([root, (5.0, 5.2), (11.0, 1.6), (12.0, 7.0), (6.4, 14.6), (0.6, 14.8)])
        p.fill(q & (p.a < 0.5), FLAME, 0.5, 0.4)
        whole = p.a > 0
        # the fingers one sees through the skin, a dark hem, dark towards the bones
        for f in fingers[:4]:
            m = p.line(K.spline(f, n=8), 0.9, 0.3) & whole
            p.fill(m, WYRM, 0.42 - 0.012 * p.x, 0.3)
        r = np.hypot(p.x - 11, p.y - 2)
        p.shade(whole * np.clip(0.55 - r / 16, 0, 1), 0.6)
        p._over(p.edge(whole), WYRM[1], 0.75)
        s.pane('wing0', p.crop(*DRAGON_WING[:2]))
        s.pane('wing1', p.crop(DRAGON_UNDER, DRAGON_WING[2]))
    return {'scale': plumes(scale, 0.49, 0.12, SCALES), 'belly': shell(belly, 0.56), 'snout': plumes(snout, 0.54, 0.07, SCALES), 'jaw': shell(lambda c: [(None, BUFF, 0.0)], 0.52), 'tail': plumes(tail_, 0.50, 0.12, SCALES), 'spine': gloss(FLAME, 0.62), 'spade': gloss(FLAME, 0.58),
            'horn': shell(lambda c: [(None, HORN, 0.06 - 0.05 * c.y)], 0.5), 'tooth': gloss(MILK, 0.8), 'fin': shell(lambda c: [(None, FLAME, 0.02), (np.abs((c.z + 20) % 1.0 - 0.5) < 0.26, WYRM, 0.0)], 0.52), 'bone': shell(lambda c: [(None, WYRM, 0.0)], 0.46), '_sheets': sheets,
            'eyeL': eye(TEAL, side=1), 'eyeR': eye(TEAL, side=-1), 'lid': lid(WYRM, 0.5)}


# ───────────────────────────── Panda ruda: a mask, a ringed tail, a leaf on its head ─────────────────────────────
RUST = ramp('#3e0f08', '#66190c', '#8f2a12', '#b8401a', '#d85c28', '#ee8040', '#ffaa6a')
SAND = ramp('#8a4a24', '#b87038', '#dc9a58', '#f0be80', '#fbdcae')


def redpanda():
    c = Clay(1.2)
    body = c.part((0, -4.6, -3.3), 'body')
    c.soft(body, (-3.0, -9.0, -4.0), (3.0, -3.75, 4.5), 'fur', 0.5)
    c.soft(body, (-3.5, -8.5, 0.0), (3.5, -3.5, 5.0), 'fur', 0.5)
    c.soft(body, (-3.5, -9.0, -5.5), (3.5, -3.75, -2.0), 'fur', 0.5)
    c.box(body, (-2.0, -7.0, -6.0), (2.0, -3.25, -4.5), 'fur')
    head = c.part((0, -8.4, -4.4), 'head', body)
    c.soft(head, (-4.0, -14.0, -9.5), (4.0, -7.75, -3.5), 'face', 0.5)
    c.box(head, (-3.0, -14.5, -8.5), (3.0, -13.75, -4.5), 'face')
    c.soft(head, (-5.0, -11.0, -8.75), (5.0, -8.0, -5.5), 'face', 0.5)               # cheeks
    c.box(head, (-5.5, -10.25, -8.0), (5.5, -9.0, -6.5), 'face')
    c.soft(head, (-1.5, -10.25, -11.25), (1.5, -8.0, -9.0), 'snout', 0.5)
    c.box(head, (-0.75, -10.75, -11.75), (0.75, -9.75, -10.75), 'nose')
    eyes(c, head, 2.1, -2.8, -5.1, 2.0, 2.5)
    c.pair((3.1, -13.3, -6.4), 'ear', head, [((-1.5, -1.75, -0.75), (1.5, 0.75, 0.75), 'ear'), ((-1.0, -2.75, -0.5), (1.0, -1.75, 0.5), 'ear')], rot=(-6, -14, 22))
    leaf = c.part((0.0, -14.3, -6.6), 'ear', head, phase=2, rate=1.3, own=True)
    c.box(leaf, (-0.25, -1.25, -0.25), (0.25, 0.0, 0.25), 'stem')
    for sgn, ln, tilt in ((1, 3.0, -24), (-1, 2.5, -34)):
        half = c.part((0.0, -15.4, -6.6), '', leaf, rot=(0, 24, tilt * sgn))
        c.box(half, (0, -0.25, -0.5), (sgn * ln, 0.25, 0.5), 'leaf')
        c.box(half, (sgn * 0.75, -0.25, -1.0), (sgn * (ln - 0.75), 0.25, 1.0), 'leaf')
    t1 = c.part((0, -7.0, 4.2), 'tail', body, rot=(6, 0, 0))
    c.soft(t1, (-1.5, -1.5, -0.5), (1.5, 1.5, 3.0), 'tail', 0.5, ways='xy')
    j = back((0, -7.0, 4.2), 2.7, 6)
    t2 = c.part(j, 'tail', t1, rot=(22, 0, 0))
    c.soft(t2, (-2.0, -2.0, -0.5), (2.0, 2.0, 4.0), 'tail', 0.5)
    j = back(j, 3.6, 22)
    t3 = c.part(j, 'tail', t2, rot=(46, 0, 0))
    c.soft(t3, (-2.0, -2.0, -0.5), (2.0, 2.0, 4.0), 'tail', 0.5)
    c.box(t3, (-1.25, -1.25, 4.0), (1.25, 1.25, 5.0), 'tail')
    legs(c, 1.9, -3.2, 2.8, -4.2, 'leg', w=2.5, thigh=3.5, paw=(3.0, 1.0, 3.25), drop=2.0)
    lids(c, head, 2.1, -2.8, -5.1)
    return c


def paint_redpanda():
    def fur(c):
        low = c.Y + c.frill(along(c), 0.6)
        return [(None, RUST, 0.06 + 0.05 * (c.face == 'top')), ((low > -5.6) | (c.Z < -4.9) & (low > -7.6), SOOT, 0.10)]

    def face(c):
        x, y = np.abs(c.x), c.y + 0.3 * c.frill(c.x if not side(c) else c.z, 1, 0.8)
        front = c.face == 'front'
        brow = front & (np.hypot((x - 2.2) / 1.1, (c.y + 4.7) / 0.62) < 1)
        cheek = (y > -2.2) & (c.face != 'top')
        tear = front & (np.abs(x - 2.6 - 0.2 * (c.y + 1.6)) < 0.55) & (c.y > -1.9)       # the rusty line from the eye to the mouth
        return [(None, RUST, 0.10), (cheek, MILK, 0.08), (tear, RUST, 0.0), (brow, MILK, 0.10), (c.face == 'bottom', SOOT, 0.1)]

    def snout(c):
        mouth = (c.face == 'front') & (np.abs(c.x) < 0.27) & (c.y > -1.35) & (c.y < -0.4)
        return [(None, MILK, 0.12), (mouth, SOOT, 0.1)]

    def ear(c):
        rim = (np.abs(c.x) > 0.9) | (c.y < -1.9)
        return [(None, MILK, 0.05), ((c.face == 'front') & ~rim, SOOT, 0.15), (c.face == 'back', RUST, 0.0)]

    def tail(c):
        run = c.z + {6: 0.0, 22: 2.7, 46: 6.3}[round(c.p['rot'][0])] + 0.25 * c.frill(c.x + c.y, 1)
        ring = (run / 2.6) % 1 < 0.45
        return [(None, RUST, 0.06), (ring, SAND, 0.06), (run > 9.6, SOOT, 0.12)]
    return {'fur': coat(fur), 'face': coat(face, 0.55, 0.07), 'snout': coat(snout, 0.58, 0.04), 'ear': coat(ear, 0.55, 0.06), 'tail': coat(tail, 0.55, 0.13, 2.6), 'leg': coat(lambda c: [(None, SOOT, 0.10), toes(c, SOOT, -0.3, 0.55)], 0.48, 0.10), 'nose': gloss(SOOT, 0.4, spot=0.9),
            'stem': shell(lambda c: [(None, BAMBOO, -0.1)], 0.5), 'leaf': shell(lambda c: [(None, BAMBOO, 0.10), ((np.abs(c.z) < 0.27) & (c.face in ('top', 'bottom')), BAMBOO, -0.18)], 0.52), 'eyeL': eye(COCOA, side=1), 'eyeR': eye(COCOA, side=-1), 'lid': lid(RUST, 0.55)}


# ───────────────────────────── Mały gryf: an eagle in front, a lion behind ─────────────────────────────
LION = ramp('#5a3008', '#855012', '#b0762a', '#d49c46', '#ecbf6a', '#fbdc98', '#fff0c8')
PLUME = ramp('#3a2416', '#5c3a20', '#83562e', '#ac7a42', '#d0a060', '#eccb90')


def griffin():
    c = Clay(1.15)
    body = c.part((0, -5, -3.2), 'body')
    c.soft(body, (-2.75, -9.0, -3.0), (2.75, -4.25, 5.0), 'fur', 0.5)
    c.soft(body, (-3.25, -9.0, 1.5), (3.25, -4.0, 5.5), 'fur', 0.5)
    c.soft(body, (-3.5, -10.0, -5.5), (3.5, -3.75, -0.5), 'down', 0.5)               # the eagle's breast and shoulders
    c.box(body, (-2.5, -8.5, -6.25), (2.5, -4.0, -4.5), 'down')
    head = c.part((0, -9.2, -4.2), 'head', body)
    c.soft(head, (-2.75, -12.0, -6.5), (2.75, -8.25, -1.75), 'crown', 0.5)           # the neck
    c.soft(head, (-3.5, -16.0, -8.75), (3.5, -10.0, -2.75), 'crown', 0.5)
    c.box(head, (-4.0, -12.5, -7.0), (4.0, -10.5, -4.0), 'crown')
    c.box(head, (-1.0, -13.25, -10.75), (1.0, -11.25, -8.25), 'beak')
    c.box(head, (-0.75, -13.0, -11.75), (0.75, -11.0, -10.5), 'beak')
    c.box(head, (-0.5, -11.5, -12.0), (0.5, -10.25, -11.25), 'beak')
    c.box(head, (-1.0, -11.5, -10.0), (1.0, -10.75, -8.25), 'beaklow')
    c.both(head, (0.75, -14.9, -9.1), (3.5, -14.35, -8.25), 'brow')
    eyes(c, head, 2.25, -3.9, -4.55, 2.0, 2.0)
    c.pair((2.6, -15.4, -4.8), 'ear', head, [((-1.0, -1.5, -0.5), (1.0, 0.75, 0.75), 'crown'), ((-0.5, -3.0, -0.25), (1.0, -1.5, 0.5), 'crown'), ((0.25, -4.0, 0.0), (0.75, -3.0, 0.5), 'crown')], rot=(-32, 0, 20))
    quills(c, (3.0, -8.6, -1.6), 4.5, ((0, 1.0, 0.8, 4.5, 2.0, 3), (0, 2.5, 0.8, 5.5, 2.0, 7), (0, 4.0, 0.7, 6.0, 2.0, 12), (1, 0.8, 0.4, 6.5, 2.0, 20), (1, 1.9, 0.2, 6.5, 2.0, 32), (1, 2.7, 0.0, 5.5, 2.0, 46), (1, 2.9, -0.3, 4.0, 1.5, 64)),
           arm=((4.5, 1.75), (3.25, 1.25)), fold=(10, -52, -34), bend=10)
    t1 = c.part((0, -8.2, 5.0), 'tail', body, rot=(8, 0, 0))
    c.box(t1, (-0.75, -0.75, -0.5), (0.75, 0.75, 3.5), 'fur')
    j = back((0, -8.2, 5.0), 3.2, 8)
    t2 = c.part(j, 'tail', t1, rot=(46, 0, 0))
    c.box(t2, (-0.75, -0.75, -0.4), (0.75, 0.75, 3.1), 'fur')
    j = back(j, 2.9, 46)
    t3 = c.part(j, 'tail', t2, rot=(84, 0, 0))
    c.box(t3, (-0.75, -0.75, -0.4), (0.75, 0.75, 1.6), 'fur')
    c.soft(t3, (-1.5, -1.5, 1.0), (1.5, 1.5, 3.5), 'tuft', 0.5)
    c.box(t3, (-0.75, -0.75, 3.5), (0.75, 0.75, 4.5), 'tuft')
    talon = [((-1.25, 0, -1.25), (1.25, 2.0, 1.25), 'down'), ((-0.75, 1.75, -0.75), (0.75, 4.25, 0.75), 'talon'), ((-1.0, 4.0, -1.0), (1.0, 5.0, 1.0), 'talon')]
    talon += [((x - 0.25, 4.25, -2.25), (x + 0.25, 5.0, -0.75), 'talon') for x in (-0.75, 0.0, 0.75)]
    c.pair((1.8, -5.0, -3.2), ('legFL', 'legFR'), body, talon)
    c.pair((1.8, -5.0, 3.6), ('legBL', 'legBR'), body, [((-1.25, 0, -1.5), (1.25, 2.75, 1.5), 'fur'), ((-0.75, 2.25, -0.75), (0.75, 4.5, 1.0), 'fur'), ((-1.25, 4.0, -1.75), (1.25, 5.0, 1.25), 'paw')])
    lids(c, head, 2.25, -3.9, -4.55, 2.2, 2.2)
    return c


def paint_griffin():
    def down(c):
        v = (c.Y + 10) / 6
        white = (c.Z < -4.6) | (c.Y + 0.6 * c.frill(along(c), 1) < -8.6) & (c.Z < -2.5)
        return [(None, PLUME, 0.16 - 0.06 * v), (white, MILK, 0.04)]
    tuft = lambda c: [(None, PLUME, -0.12)]  # noqa: E731

    def crown(c):
        dark = (c.p['anim'] == 'ear') & (c.y < -1.9) | (c.face == 'top') & (np.abs(c.X) < 0.8) & (c.p['anim'] == 'head')
        return [(None, MILK, 0.06), (dark, PLUME, 0.05), ((c.p['anim'] == 'head') & (c.Y + 0.7 * c.frill(along(c), 1) > -9.4), PLUME, 0.12)]

    def quill(c):
        far = c.y > c.p['_long'] - 1.6
        return [(None, PLUME, -0.02), (far, PLUME, -0.24), ((np.abs(c.x) < 0.27) & (c.face in ('front', 'back')), PLUME, 0.18)]
    return {'fur': coat(lambda c: [(None, LION, 0.03), (c.Y + c.frill(along(c), 0.5) > -4.6 if c.p['anim'] == 'body' else False, LION, 0.18)], 0.52, 0.10), 'paw': coat(lambda c: [(None, LION, 0.12), toes(c, LION, -0.3, 0.5)], 0.55, 0.06), 'tuft': coat(tuft, 0.5, 0.14, 2.2),
            'down': plumes(down, 0.52, 0.12), 'crown': plumes(crown, 0.58, 0.07), 'quill': shell(quill, 0.52, edge=1.2), 'cover': plumes(lambda c: [(None, LION, 0.0), (c.y > 0.9, PLUME, 0.15)], 0.54, 0.13), 'talon': shell(lambda c: [(None, BEAK, 0.06), (np.abs((c.y + 20) % 1.0 - 0.5) < 0.26, BEAK, -0.10)], 0.55),
            'beak': gloss(BEAK, 0.62), 'beaklow': gloss(BEAK, 0.45), 'brow': plumes(lambda c: [(None, PLUME, -0.02)], 0.5, 0.05), 'eyeL': eye(AMBER, side=1), 'eyeR': eye(AMBER, side=-1), 'lid': lid(MILK, 0.6)}


# ───────────────────────────── Kryształowy golem: old stone, broken open by light ─────────────────────────────
STONE = ramp('#1c2030', '#2c3244', '#40485c', '#586276', '#747f92', '#949eae', '#b8c0cc')
MOSS = ramp('#16381c', '#245428', '#3c7a34', '#62a244', '#98cc62')
CRYSTAL = ramp('#3a1a8a', '#5a34c8', '#6a6cf4', '#58b4ff', '#7cecff', '#d4ffff')


def golem():
    c = Clay(1.15)
    body = c.part((0, -3.6, 0), 'body')
    c.soft(body, (-4.0, -11.0, -2.5), (4.0, -6.0, 3.0), 'vein', 0.5)                 # shoulders
    c.soft(body, (-3.0, -7.0, -2.0), (3.0, -3.25, 2.5), 'vein', 0.5)
    c.box(body, (-3.5, -4.5, -2.25), (3.5, -3.5, 2.75), 'rock')
    c.box(body, (-1.75, -9.75, -3.0), (1.75, -6.25, -2.0), 'core')
    c.soft(body, (-2.5, -10.5, 2.5), (2.5, -5.5, 4.0), 'rock', 0.5)
    c.shine(body, ('vein',))
    heart = c.part((0, -8.0, -3.0), 'pulse', body, glow=True, rot=(0, 0, 45))
    c.box(heart, (-1.0, -1.0, -0.75), (1.0, 1.0, 0.5), 'heart')
    head = c.part((0, -10.4, -0.8), 'head', body)
    c.soft(head, (-3.0, -15.0, -4.0), (3.0, -10.25, 1.5), 'rock', 0.5)
    c.box(head, (-3.25, -13.75, -4.5), (3.25, -12.75, -3.0), 'rock')                  # a heavy brow
    c.box(head, (-2.0, -11.0, -4.5), (2.0, -9.75, -2.0), 'rock')                      # the jaw
    c.box(head, (-2.5, -15.5, -3.0), (0.5, -14.5, 0.5), 'moss')
    c.box(head, (-3.5, -14.75, -2.0), (-2.5, -12.75, 0.0), 'moss')
    e = c.part((0, -10.4, -0.8), '', head, glow=True, own=True)
    c.both(e, (0.75, -2.25, -3.3), (2.25, -0.75, -3.3), 'look', bake=False)
    arm = [((-0.5, -1.25, -1.5), (2.5, 2.0, 1.5), 'vein'), ((0.0, 2.0, -1.0), (2.0, 4.0, 1.0), 'rock'), ((-0.5, 3.75, -1.75), (2.75, 7.0, 1.75), 'vein'), ((0.0, 6.75, -1.25), (0.75, 7.75, 1.25), 'rock'), ((1.25, 6.75, -1.25), (2.0, 7.75, 1.25), 'rock')]
    arms = c.pair((4.3, -9.2, 0.2), ('beatL', 'beatR'), body, arm)
    for a in arms:
        c.shine(a, ('vein',))
    # crystals: they grow out of its shoulders, its back, its head and its fists
    def crystal(at, ln, th, rot, on):
        p = c.part(at, '', on, rot=rot)
        c.box(p, (-th / 2, -ln * 0.62, -th / 2), (th / 2, 0.75, th / 2), 'gem')
        c.box(p, (-th / 2 + 0.5, -ln * 0.86, -th / 2 + 0.5), (th / 2 - 0.5, -ln * 0.6, th / 2 - 0.5), 'gem')
        if th > 1.6:
            c.box(p, (-0.25, -ln, -0.25), (0.25, -ln * 0.84, 0.25), 'gem')
        c.shine(p, ('gem',))
    for at, ln, th, rot, on in (((2.6, -10.6, 1.2), 5.0, 2.0, (-16, 0, 20), body), ((3.7, -10.2, 0.2), 3.0, 1.5, (4, 0, 46), body), ((-2.6, -10.6, 1.4), 4.0, 2.0, (-20, 0, -18), body), ((-3.7, -10.0, 0.0), 2.5, 1.5, (10, 0, -50), body),
                                 ((0.8, -9.6, 3.6), 5.0, 2.0, (-44, 0, 12), body), ((-1.2, -8.2, 3.6), 3.5, 1.5, (-62, 0, -16), body), ((1.6, -14.6, -0.6), 3.5, 1.5, (-14, 0, 14), head), ((0.4, -14.8, 0.4), 2.5, 1.5, (-26, 0, -14), head)):
        crystal(at, ln, th, rot, on)
    c.pair((1.9, -3.6, 0), ('legFL', 'legFR'), body, [((-1.5, 0, -1.5), (1.5, 2.25, 1.75), 'rock'), ((-1.75, 1.75, -2.25), (1.75, 3.6, 1.75), 'rock')])
    lids(c, head, 1.5, -2.0, -3.25, 1.7, 1.7)
    return c


def paint_golem():
    def rock(c, lit=False):
        q = c.q
        e, own = stones(c, 3.6, 3)
        q.fill(q.all, STONE, 0.47 + 0.13 * own + c.lit * 1.25 + 0.04 * c.strands(2.0, 0.5, seed=4), 0.4)
        crack = e < 0.24
        q.fill(crack, STONE, 0.24 + c.lit * 0.6, 0.2)
        q.fill((c.face == 'top') & (own > 0.6) & ~crack & (c.Y < -5), MOSS, 0.48 + c.lit + 0.10 * c.strands(1.6, 0.5), 0.4)
        # light in some of the cracks, running through them
        if lit:
            vein = crack & (np.sin(c.X * 0.8 + 1.9) + np.sin(c.Y * 0.7 + 0.4) + np.sin(c.Z * 0.9) > 0.30)
            if c.face == 'front' and c.p['anim'] == 'body':     # the cracks the heart has made round itself
                for pts in (((1.6, -9.4), (2.4, -9.9), (3.0, -9.3), (3.9, -9.7)), ((1.6, -6.8), (2.3, -6.4), (2.2, -5.4), (2.8, -4.8)), ((-1.6, -9.2), (-2.5, -9.4), (-3.0, -10.2), (-3.9, -10.0)), ((-1.6, -6.9), (-2.2, -5.9), (-1.7, -5.0), (-2.4, -4.0)), ((1.7, -8.1), (2.7, -7.7), (3.9, -8.2)), ((-1.7, -7.9), (-2.8, -7.6), (-3.9, -7.9))):
                    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
                        f = np.clip(((c.X - x0) * (x1 - x0) + (c.Y - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2), 0, 1)
                        vein = vein | (np.hypot(c.X - x0 - f * (x1 - x0), c.Y - y0 - f * (y1 - y0)) < 0.27)
            q.light(vein, CRYSTAL, 0.42 + 0.44 * (0.5 + 0.5 * np.sin(math.tau * (c.t - c.Y * 0.10))), dither=0.2)
        return c

    def core(c):
        q = c.q
        q.fill(q.all, STONE, 0.22 + c.lit)
        if c.face == 'front':
            d = np.abs(q.x - c.w / 2) + np.abs(q.y - c.h / 2)
            q.fill(d < 1.9, CRYSTAL, 0.16, 0.3)
            K.frame(q, STONE, 0.5, 0.62)
        return c

    def gem(c):
        # a cut stone: a bright edge, one side light and one dark, clear towards its tip
        v = 0.50 - 0.055 * c.y + c.lit * 1.3 + {'front': 0.10, 'left': -0.08, 'right': 0.04, 'back': -0.05, 'top': 0.25}.get(c.face, 0) + 0.10 * np.sin(math.tau * (c.t + c.y * 0.12))
        c.q.light(c.q.all, CRYSTAL, np.clip(v - 0.06, 0.02, 0.99), dither=0.25)
        c.q.g[..., 3] = 150
        return c

    def look(c):
        q = c.q
        r = np.maximum(np.abs(q.x - c.w / 2) / (c.w / 2), np.abs(q.y - c.h / 2) / (c.h / 2))
        q.light(q.all, CRYSTAL, np.where(r < 0.5, 0.99, 0.72), dither=0)
        return c
    heart = lambda c: (c.q.light(c.q.all, CRYSTAL, np.clip(1.05 - 0.42 * np.maximum(np.abs(c.q.x - c.w / 2), np.abs(c.q.y - c.h / 2)), 0.3, 0.99)), c)[1]  # noqa: E731
    return {'rock': rock, 'vein': lambda c: rock(c, True), 'core': core, 'gem': gem, 'look': look, 'heart': heart, 'moss': coat(lambda c: [(None, MOSS, 0.05)], 0.55, 0.14, 1.6), 'lid': lid(STONE, 0.4)}


# ───────────────────────────── Ośmiorniczka: it brought its own water along ─────────────────────────────
CORALS = ramp('#5a1238', '#8e1f50', '#c8386a', '#f05c84', '#ff8ea0', '#ffc0bc', '#ffe6da')
GLASS = ramp('#2a7ac0', '#4aa6e6', '#7cd0fa', '#b8eeff', '#f2feff')


def octopus():
    c = Clay(0.92)
    body = c.part((0, 0, 0), 'body')
    c.soft(body, (-4.0, -5.5, -3.5), (4.0, 0.5, 4.0), 'skin', 1.0)
    c.soft(body, (-3.5, -6.5, -2.5), (3.5, -4.5, 4.0), 'skin', 0.5)                  # the head leans back
    c.box(body, (-3.0, 0.0, -2.75), (3.0, 1.5, 2.75), 'skin')
    c.both(body, (3.5, -2.0, -2.0), (4.5, -0.5, 0.0), 'skin')
    eyes(c, body, 2.0, -2.3, -3.5, 2.5, 2.5)
    bow = c.part((1.9, -6.6, -1.6), '', body, rot=(-14, -10, 18))
    c.box(bow, (-0.5, -0.75, -0.75), (0.5, 0.5, 0.25), 'knot')
    for sgn in (1, -1):
        c.box(bow, (sgn * 0.25, -0.75, -0.5), (sgn * 1.25, 0.25, 0.0), 'ribbon')
        c.box(bow, (sgn * 1.25, -1.25, -0.5), (sgn * 2.25, 0.75, 0.0), 'ribbon')
    # eight arms, each in three pieces that swing after one another and curl up at the end
    for i in range(8):
        a = math.radians(22.5 + i * 45)
        x, z = 2.9 * math.sin(a), 2.7 * math.cos(a)
        turn = math.degrees(a)
        arm = c.part((x, 0.9, z), 'wisp', body, rot=_out(turn, 34), phase=round(i * 0.8, 2), rate=0.7)
        c.box(arm, (-1.0, 0, -1.0), (1.0, 2.5, 1.0), 'arm')
        d = _rot(_out(turn, 34)) @ np.array([0, 2.2, 0.0])
        at = (x + d[0], 0.9 + d[1], z + d[2])
        arm2 = c.part(tuple(np.round(at, 3)), 'wisp', arm, rot=_out(turn, 62), phase=round(i * 0.8 + 0.7, 2), rate=0.7)
        c.box(arm2, (-0.75, 0, -0.75), (0.75, 2.0, 0.75), 'arm')
        d = _rot(_out(turn, 62)) @ np.array([0, 1.8, 0.0])
        at = (at[0] + d[0], at[1] + d[1], at[2] + d[2])
        arm3 = c.part(tuple(np.round(at, 3)), 'wisp', arm2, rot=_out(turn, 128), phase=round(i * 0.8 + 1.3, 2), rate=0.9)
        c.box(arm3, (-0.5, 0, -0.5), (0.5, 1.5, 0.5), 'arm')
    # the bubble round it: a ball of steps, seen through; bubbles of air in it
    shell_ = c.part((0, -0.8, 0), '', body, clear=True, fine=0.5, own=True)
    for a_, b_, d_ in ((8, 5, 5), (5, 8, 5), (5, 5, 8), (7, 7, 4), (7, 4, 7), (4, 7, 7), (6, 6, 6)):
        c.box(shell_, (-a_, -b_, -d_), (a_, b_, d_), 'glass', bake=False)
    for i, (x, y, z, sc) in enumerate(((-5.2, 1.6, -2.6, 0.5), (5.0, -3.2, -3.0, 0.42), (-4.6, -4.6, 2.4, 0.36), (4.4, 2.8, 2.6, 0.45))):
        b = c.part((x, y, z), 'float', body, glow=True, phase=round(i * 1.7, 2), rate=0.9, own=True, fine=2)
        c.sheet(b, (-1.75 * sc * 2, -1.75 * sc * 2, 0), (1.75 * sc * 2, 1.75 * sc * 2, 0), 'air')
    lids(c, body, 2.0, -2.3, -3.5, 2.7, 2.7)
    return c


def _out(turn, lift):
    """An arm that leaves the middle towards `turn` (0 = behind, 90 = its left) and is lifted from hanging by `lift` degrees."""
    # hanging down (+y), tipped outwards about an axis across its way
    a = math.radians(turn)
    axis = np.array([math.cos(a), 0, -math.sin(a)])
    t = math.radians(lift)
    k = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return angles((np.eye(3) + math.sin(t) * k + (1 - math.cos(t)) * k @ k) @ _rot((0, turn, 0)))


def paint_octopus():
    def skin(c):
        e, own = stones(c, 1.9, 8)
        spot = (own > 0.66) & (e > 0.75) & (c.Y < -3.4)
        front = c.face == 'front'
        x = np.abs(c.X)
        rosy = front & (np.hypot((x - 3.0) / 0.8, (c.Y + 0.45) / 0.45) < 1) & (c.Y < 0.4)
        smile = front & ((np.abs(c.Y - 0.05) < 0.27) & (np.abs(x - 0.6) < 0.27) | (np.abs(c.Y - 0.52) < 0.27) & (x < 0.5)) & (c.Z < -2.4)
        return [(None, CORALS, -0.10 - 0.012 * c.Y), (spot, CORALS, 0.14), (rosy, RED, 0.12), (smile, CORALS, -0.42)]

    def arm(c):
        # suckers along the inner side
        inner = c.face == 'front'
        cup = inner & (np.abs((c.y + 20) % 1.0 - 0.5) < 0.27) & (np.abs(c.x) < 0.55)
        return [(None, CORALS, -0.10), (inner, CORALS, 0.10), (cup, CORALS, 0.30)]

    def glass(c):
        q = c.q
        # only the outside of the ball: what lies in another of its boxes is cut away
        p = np.stack([c.x, c.y, c.z], -1) + np.array(c.n) * 0.05
        hid = np.zeros_like(q.a, bool)
        for a_, b_, d_ in ((8, 5, 5), (5, 8, 5), (5, 5, 8), (7, 7, 4), (7, 4, 7), (4, 7, 7), (6, 6, 6)):
            hid |= (np.abs(p[..., 0]) < a_) & (np.abs(p[..., 1]) < b_) & (np.abs(p[..., 2]) < d_)
        up = -c.y / 8
        u = p / np.linalg.norm(p, axis=-1, keepdims=True)
        sun = np.clip(u @ np.array([-0.52, -0.66, -0.54]), 0, 1)
        rim = 1 - np.clip(np.abs(u @ np.array(c.n)), 0, 1)
        q.fill(~hid, GLASS, np.clip(0.42 + 0.25 * up + 0.5 * sun ** 6, 0, 0.99), 0.3, np.clip(0.13 + 0.42 * rim + 0.12 * (c.y > 5) + 0.6 * smooth((sun - 0.970) / 0.02), 0, 0.92))
        return c

    def sheets(s, t):
        for k_ in [k_ for k_ in s.areas if k_ == 'air' or k_.startswith('air~')]:
            w, h, _ = s.areas[k_]['size']
            p = s.pic(w, h)
            r = np.hypot(p.x - w / 2, p.y - h / 2) / (w / 2)
            p.light((r < 1) & (r > 0.62), GLASS, 0.75, alpha=0.8)
            p.light(np.hypot(p.x - w * 0.36, p.y - h * 0.36) < max(0.4, w * 0.14), WHITE, 0.9)
            K.paste(s.px, s.areas[k_], s.k, {'front': p, 'back': p.flip()})
    violet = ramp('#2a0e4a', '#5a24a4', '#9a50e8', '#d29cff', '#f6e6ff')
    return {'skin': shell(skin, 0.52, edge=1.3), 'arm': shell(arm, 0.50, edge=1.3), 'glass': glass, 'knot': shell(lambda c: [(None, GOLD, 0.05)], 0.55), 'ribbon': shell(lambda c: [(None, SUN, 0.05), ((c.face == 'front') & (np.abs(c.y + 0.25) < 0.27), SUN, -0.2)], 0.55), '_sheets': sheets,
            'eyeL': eye(violet, side=1), 'eyeR': eye(violet, side=-1), 'lid': lid(CORALS, 0.55)}


# ───────────────────────────── Mroczek: a shaggy little thing of the dark that carries its own lantern ─────────────────────────────
GLOOM = ramp('#0c0818', '#17102c', '#241a44', '#352862', '#4a3c84', '#6656a8', '#8a7cd0')
WISP = ramp('#5a0e6a', '#a01ea0', '#e83cc0', '#ff80d8', '#ffd0f0')
LANTERN = ramp('#7a3a04', '#d0780c', '#ffb428', '#ffe07a', '#fffbe0')


def gloomling():
    c = Clay(1.15)
    body = c.part((0, -2.6, 0), 'body')
    c.soft(body, (-3.5, -7.0, -2.5), (3.5, -1.5, 3.0), 'shag', 0.5)
    c.box(body, (-2.5, -6.0, -3.0), (2.5, -2.0, -2.0), 'belly')
    c.shine(body, ('belly',))
    for x, z in ((-3.0, -2.75), (-1.0, -3.0), (1.0, -2.75), (2.0, -2.5), (-3.5, 0.0), (2.5, 0.5), (-1.5, 2.25), (0.75, 2.5)):   # its coat ends in points
        c.box(body, (x, -2.0, z), (x + 1.0, -1.0, z + 1.0), 'shag')
    head = c.part((0, -6.4, 0), 'head', body)
    c.soft(head, (-4.5, -13.5, -4.0), (4.5, -6.0, 3.5), 'mop', 1.0)
    c.soft(head, (-5.0, -11.0, -3.0), (5.0, -6.5, 2.5), 'mop', 0.5)
    for x, y in ((-5.0, -6.5), (-3.5, -6.0), (2.5, -6.0), (4.0, -6.5)):
        c.box(head, (x, y - 0.5, -3.5), (x + 1.0, y + 1.0, -2.0), 'mop')
    c.box(head, (-3.5, -14.0, -2.0), (-1.5, -13.0, 0.5), 'mop')
    c.box(head, (1.0, -14.0, -1.0), (3.0, -13.0, 1.5), 'mop')
    eyes(c, head, 2.1, -3.4, -4.0, 2.5, 3.0)
    mouth = c.part((0, -6.4, 0), '', head, own=True, fine=2)
    c.box(mouth, (-1.5, -1.75, -4.1), (1.5, -0.5, -4.1), 'grin', bake=False)
    # horns like the new moon, their ends alight
    horns = c.pair((3.3, -12.6, 0.2), 'ear', head, [((-1.0, -1.5, -1.0), (1.0, 0.75, 1.0), 'horn'), ((0.0, -3.0, -0.75), (1.75, -1.25, 0.75), 'horn'), ((0.75, -4.5, -0.5), (2.0, -2.75, 0.5), 'horn'), ((0.75, -5.75, -0.5), (1.5, -4.25, 0.25), 'hornlit'), ((0.25, -6.75, -0.25), (1.0, -5.5, 0.25), 'hornlit')], rot=(0, 0, 14))
    for h in horns:
        c.shine(h, ('hornlit',))
    # the lantern on a stalk that nods in front of its face
    stalk = c.part((0, -13.2, -2.2), 'wisp', head, rot=(28, 0, 0), phase=0.6, rate=0.45)
    c.box(stalk, (-0.25, -3.0, -0.25), (0.25, 0.25, 0.25), 'stalk')
    bend = c.part((0, -15.9, -3.6), 'wisp', stalk, rot=(98, 0, 0), phase=1.2, rate=0.5)
    c.box(bend, (-0.25, -2.75, -0.25), (0.25, 0.25, 0.25), 'stalk')
    cage = c.part((0, -15.6, -6.1), 'wisp', bend, own=True, phase=1.9, rate=0.6)
    c.box(cage, (-0.25, -0.25, -0.25), (0.25, 0.75, 0.25), 'stalk')
    c.box(cage, (-1.0, 0.5, -1.0), (1.0, 1.0, 1.0), 'iron')
    c.box(cage, (-1.0, 3.0, -1.0), (1.0, 3.5, 1.0), 'iron')
    for x, z in ((-1.0, -1.0), (0.5, -1.0), (-1.0, 0.5), (0.5, 0.5)):
        c.box(cage, (x, 1.0, z), (x + 0.5, 3.0, z + 0.5), 'iron')
    fire = c.part((0, -13.6, -6.1), 'pulse', cage, glow=True, own=True)
    c.box(fire, (-0.5, -0.75, -0.5), (0.5, 0.75, 0.5), 'fire')
    c.pair((3.4, -6.0, -0.4), ('beatL', 'beatR'), body, [((-0.25, -0.5, -1.0), (1.5, 2.25, 1.0), 'shag'), ((0.0, 2.0, -1.25), (1.75, 3.5, 0.75), 'shag'), ((0.0, 3.25, -1.25), (0.5, 4.0, -0.75), 'claw'), ((0.75, 3.25, -1.5), (1.25, 4.0, -1.0), 'claw'), ((1.25, 3.25, -0.5), (1.75, 4.0, 0.0), 'claw')], rot=(-10, 0, -16))
    c.pair((1.9, -2.4, -0.2), ('legFL', 'legFR'), body, [((-1.25, 0.0, -1.25), (1.25, 1.75, 1.25), 'shag'), ((-1.5, 1.4, -2.25), (1.5, 2.4, 1.25), 'shag')] + [((x - 0.25, 1.65, -2.75), (x + 0.25, 2.4, -2.0), 'claw') for x in (-1.0, 0.0, 1.0)])
    tail = c.part((0, -3.4, 2.8), 'tail', body, rot=(24, 0, 0))
    c.box(tail, (-1.0, -1.0, -0.5), (1.0, 1.0, 2.0), 'shag')
    j = back((0, -3.4, 2.8), 1.8, 24)
    t2 = c.part(j, 'tail', tail, rot=(64, 0, 0))
    c.box(t2, (-0.75, -0.75, -0.3), (0.75, 0.75, 1.7), 'shag')
    c.box(t2, (-1.0, -1.0, 1.7), (1.0, 1.0, 3.2), 'taillit')
    c.shine(t2, ('taillit',))
    lids(c, head, 2.1, -3.4, -4.0, 2.7, 3.2)
    return c


def paint_gloomling():
    def shag(c):
        return [(None, GLOOM, 0.02), (c.Y + c.frill(along(c), 0.5) > -2.0, GLOOM, -0.10)]

    def mop(c):
        # drops of light in its hair, and a paler face
        e, own = stones(c, 2.2, 12)
        dot = (own > 0.80) & (e > 1.05) & (c.face != 'front')
        face_ = (c.face == 'front') & (np.hypot(c.x / 3.7, (c.y + 2.9) / 2.6) + 0.10 * c.frill(np.arctan2(c.y + 2.9, c.x) * 3, 1, 0.7) < 1)
        return [(None, GLOOM, 0.06), (dot, WISP, 0.10), (face_, GLOOM, 0.24)]

    def belly(c):
        q = c.q
        hair = c.strands() * 0.08
        q.fill(q.all, GLOOM, 0.34 + c.lit + hair, 0.4)
        if c.face == 'front':
            # a new moon and three stars on its belly
            x, y = c.X, c.Y + 4.0
            moon = (np.hypot(x + 0.2, y) < 1.5) & (np.hypot(x - 0.6, y + 0.35) > 1.25)
            stars = (np.abs(x - 1.2) + np.abs(y + 0.9) < 0.45) | (np.abs(x - 1.9) + np.abs(y - 0.4) < 0.45) | (np.abs(x - 0.7) + np.abs(y - 0.3) < 0.45)
            q.light(moon | stars, WISP, 0.52 + 0.34 * np.sin(math.tau * c.t) * 0.6 + 0.1 * (y < 0), halo=0.35)
        return c

    def alight(c):
        c.q.light(c.q.all, WISP, np.clip(0.58 + c.lit * 0.8 + 0.18 * np.sin(math.tau * (c.t - c.y * 0.12)), 0.05, 0.99), dither=0.25)
        return c

    def grin(c):
        q = c.q
        if c.face == 'front':
            x = np.abs(q.x - c.w / 2)
            y0 = 0.7 - 0.10 * x ** 2 * 0.5
            m = (np.abs(q.y - y0 - 0.3) < 0.32) & (x < 2.6)
            q.put(m, GLOOM[0])
            q.put((np.abs(x - 1.5) < 0.3) & (q.y > y0 + 0.25) & (q.y < y0 + 1.2), '#f6f0ff')
        return c
    horn = lambda c: [(None, GLOOM, -0.05 - 0.05 * c.y), (np.abs((c.y + 20) % 1.2 - 0.6) < 0.2, GLOOM, -0.2)]  # noqa: E731
    look = ramp('#0a2a5a', '#0e7aa8', '#2ad8d0', '#a0fff0', '#ffffff')
    return {'shag': coat(shag, 0.52, 0.15, 2.8), 'mop': coat(mop, 0.52, 0.15, 3.0), 'belly': belly, 'grin': grin, 'horn': shell(horn, 0.6), 'hornlit': alight, 'taillit': alight, 'stalk': shell(lambda c: [(None, GLOOM, 0.05)], 0.5), 'iron': shell(lambda c: [(None, STEEL, 0.0)], 0.5),
            'fire': lambda c: (c.q.light(c.q.all, LANTERN, np.clip(0.86 - 0.2 * np.abs(c.y) + 0.1 * np.sin(math.tau * c.t), 0, 0.99)), c)[1], 'claw': gloss(HORN, 0.75), 'eyeL': eye(look, side=1, glow=1.0, round_=0.6), 'eyeR': eye(look, side=-1, glow=1.0, round_=0.6), 'lid': lid(GLOOM, 0.62)}


# ───────────────────────────── Błękitny feniks: a chick of blue fire ─────────────────────────────
AZURE = ramp('#0e1452', '#182a8a', '#2450c8', '#3a80f0', '#66b4ff', '#a4deff', '#e4faff')
COLD = ramp('#2a3ae0', '#2e7cff', '#4cc4ff', '#a8f4ff', '#ffffff')
DAWNS = ramp('#4a1a9a', '#7a3ae0', '#b070ff', '#dcb4ff', '#fbecff')


def bluephoenix():
    c = Clay(1.0)
    body = c.part((0, 0, 0), 'body')
    c.soft(body, (-3.5, -3.5, -3.0), (3.5, 3.5, 4.0), 'down', 1.0)
    c.soft(body, (-3.0, -2.0, -4.0), (3.0, 3.0, 0.0), 'breast', 0.5)
    c.box(body, (-2.0, -4.0, 0.0), (2.0, -3.0, 4.5), 'down')
    head = c.part((0, -2.6, -1.8), 'head', body)
    c.soft(head, (-3.5, -9.0, -5.5), (3.5, -2.5, 1.0), 'crown', 1.0)
    c.soft(head, (-4.0, -6.0, -4.5), (4.0, -3.0, 0.0), 'crown', 0.5)
    c.box(head, (-0.75, -5.0, -7.5), (0.75, -4.0, -5.0), 'beak')
    c.box(head, (-0.5, -4.5, -8.0), (0.5, -3.5, -7.0), 'beak')
    c.box(head, (-0.5, -4.0, -6.75), (0.5, -3.5, -5.0), 'beaklow')
    eyes(c, head, 2.05, -3.0, -3.7, 2.0, 2.5)
    for i, (x, z, rx, rz, ln) in enumerate(((0.0, -3.4, -20, 0, 5.0), (1.2, -2.9, -26, 24, 4.0), (-1.2, -2.9, -26, -24, 4.0), (0.0, -1.0, -52, 0, 4.0))):      # a crest of flames
        p = c.part((x, -8.7, z), 'ear', head, rot=(rx, 0, rz), phase=i % 2)
        c.box(p, (-1.0, -ln * 0.5, -0.5), (1.0, 0.5, 0.5), 'flare')
        c.box(p, (-0.75, -ln * 0.8, -0.25), (0.75, -ln * 0.5, 0.25), 'flare')
        c.box(p, (-0.25, -ln, -0.25), (0.25, -ln * 0.8, 0.25), 'flare')
        c.shine(p, ('flare',))
    wings, tips, more = quills(c, (3.4, -2.6, 0.6), 4.0, ((0, 1.0, 0.8, 5.0, 2.0, 3), (0, 2.5, 0.8, 5.5, 2.0, 8), (0, 3.8, 0.7, 6.0, 2.0, 14), (1, 0.8, 0.4, 5.5, 2.0, 24), (1, 1.6, 0.2, 5.0, 2.0, 38), (1, 2.2, 0.0, 4.0, 2.0, 54), (1, 2.2, -0.3, 3.0, 1.5, 72)), arm=((4.0, 1.75), (2.75, 1.25)))
    for m in more:
        c.shine(m, ('quill',))
    # the tail: three long plumes in two lengths, an eye of light on every one
    for x, yaw in ((0, 0), (1.3, 24), (-1.3, -24)):
        tilt = -14 - (5 if yaw else 0)
        me = c.part((x, 1.0, 3.4), 'tail', body, rot=(tilt, yaw, 0))
        c.box(me, (-1.0, -0.25, -0.5), (1.0, 0.25, 5.0), 'plume')
        d = _rot((tilt, yaw, 0)) @ np.array([0, 0, 4.7])
        end = c.part(tuple(np.round(np.array([x, 1.0, 3.4]) + d, 3)), 'tail', me, rot=(tilt - 14, yaw, 0))
        c.box(end, (-1.0, -0.25, -0.3), (1.0, 0.25, 2.7), 'plume')
        c.box(end, (-1.5, -0.3, 2.5), (1.5, 0.2, 5.5), 'eyelet')
        c.box(end, (-0.5, -0.25, 5.5), (0.5, 0.25, 6.5), 'plume')
        c.shine(end, ('eyelet', 'plume'))
        if not x:
            last = end, tuple(np.round(np.array([x, 1.0, 3.4]) + d + _rot((tilt - 14, 0, 0)) @ np.array([0, 0, 6.0]), 3))
    c.pair((1.5, 3.2, -0.6), ('legFL', 'legFR'), body, [((-1.0, -0.25, -1.0), (1.0, 1.0, 1.0), 'down'), ((-0.5, 0.75, -0.5), (0.5, 2.25, 0.5), 'foot')] + [((x - 0.25, 1.75, -1.75), (x + 0.25, 2.25, 0.0), 'foot') for x in (-0.75, 0.0, 0.75)])
    lids(c, head, 2.05, -3.0, -3.7)
    for at, sc, ph, on in (((0, -9.4, -2.4), 1.0, 0.4, head), (last[1], 0.8, 2.2, last[0])):
        f = c.part(at, 'flicker', on, glow=True, phase=ph, fine=2, own=True)
        c.sheet(f, (-1.5 * sc, -5.0 * sc, 0), (1.5 * sc, 0, 0), f'flame{ph:g}')
        c.sheet(f, (0, -5.0 * sc, -1.5 * sc), (0, 0, 1.5 * sc), f'flame{ph:g}side')
    return c


def paint_bluephoenix():
    def down(c):
        return [(None, AZURE, 0.02 - 0.02 * c.Y)]
    breast = lambda c: [(None, AZURE, 0.14 + 0.02 * c.Y), ((c.face == 'front') & (np.hypot(c.X / 1.6, (c.Y - 0.6) / 1.9) < 1), AZURE, 0.42)]  # noqa: E731

    def crown(c):
        mask = (c.face == 'front') & ((np.abs(c.x) < 1.2 + 0.5 * np.maximum(0, c.y + 2.6)) & (c.y > -3.6))
        streak = side(c) & (np.abs(c.y + 3.0 + 0.35 * c.z) < 0.7) & (c.z < 1.2)
        return [(None, AZURE, 0.10), (mask, AZURE, 0.42), (streak, DAWNS, 0.10)]

    def quill(c):
        ln = c.p['_long']
        q = c.q
        q.fill(q.all, AZURE, 0.62 - 0.05 * c.y + c.lit * 1.2, 0.3)
        q.fill((np.abs(c.x) < 0.27) & (c.face in ('front', 'back')), AZURE, 0.85, 0)
        tip = c.y > ln - 1.6 + 0.4 * np.abs(c.x)
        q.light(tip, COLD, np.clip(0.55 + 0.3 * (c.y - ln + 1) + 0.22 * np.sin(math.tau * (c.t - c.y * 0.1 + ln * 0.2)), 0.1, 0.99), dither=0.3)
        return c

    def flare(c):
        up = -c.y
        c.q.light(c.q.all, COLD, np.clip(0.22 + 0.13 * up + c.lit * 0.6 + 0.16 * np.sin(math.tau * (c.t - up * 0.16)), 0.05, 0.99), dither=0.35)
        return c

    def plume(c):
        q = c.q
        z = c.z + (4.7 if c.p['anim'] == 'tail' and c.p['parent'] else 0)
        q.fill(q.all, AZURE, 0.66 - 0.035 * z + c.lit, 0.35)
        q.light((np.abs(c.x) < 0.27) & (c.face in ('top', 'bottom', 'back')), COLD, np.clip(0.5 + 0.35 * np.sin(math.tau * (c.t - z * 0.1)), 0.1, 0.95))
        return c

    def eyelet(c):
        q = c.q
        r = np.hypot(c.x / 1.5, (c.z - 4.0) / 1.5)
        q.fill(q.all, DAWNS, 0.42 + c.lit, 0.3)
        q.light(r < 0.62, COLD, np.clip(1.0 - r * 0.9 + 0.1 * np.sin(math.tau * c.t), 0.2, 0.99))
        return c

    def sheets(s, t):
        for ph in ('0.4', '2.2'):
            w, h, _ = s.size('flame' + ph)
            s.cross('flame' + ph, K.flame_pic(s.pic(w, h, seed=12), COLD, 9 + int(float(ph)), t))
    return {'down': plumes(down, 0.50, 0.12), 'breast': plumes(breast, 0.5, 0.10), 'crown': plumes(crown, 0.5, 0.08), 'cover': plumes(lambda c: [(None, AZURE, 0.06), (c.y > 0.9, DAWNS, 0.06)], 0.5, 0.13), 'quill': quill, 'flare': flare, 'plume': plume, 'eyelet': eyelet, '_sheets': sheets,
            'beak': gloss(GOLD, 0.6), 'beaklow': gloss(GOLD, 0.45), 'foot': shell(lambda c: [(None, GOLD, 0.0)], 0.5), 'eyeL': eye(AMBER, side=1), 'eyeR': eye(AMBER, side=-1), 'lid': lid(AZURE, 0.6)}


# ───────────────────────────── all of them ─────────────────────────────
MADE = {
    'fox': (fox, paint_fox, dict(name='Lisek', name_en='Fox', move='walk')),
    'cat': (cat, paint_cat, dict(name='Kotek', name_en='Kitten', move='walk')),
    'panda': (panda, paint_panda, dict(name='Panda', name_en='Panda', move='walk')),
    'penguin': (penguin, paint_penguin, dict(name='Pingwin', name_en='Penguin', move='walk', gait='waddle')),
    'bunny': (bunny, paint_bunny, dict(name='Króliczek', name_en='Bunny', move='walk', gait='hop')),
    'unicorn': (unicorn, paint_unicorn, dict(name='Jednorożec', name_en='Unicorn', move='walk')),
    'owl': (owl, paint_owl, dict(name='Sowa', name_en='Owl', move='fly', hover=1.5)),
    'robot': (robot, paint_robot, dict(name='Robocik', name_en='Little robot', move='fly', gait='hover', hover=1.4, frames=6, fps=7)),
    'babydragon': (babydragon, paint_babydragon, dict(name='Smoczek', name_en='Baby dragon', move='fly', hover=1.5)),
    'redpanda': (redpanda, paint_redpanda, dict(name='Panda ruda', name_en='Red panda', move='walk')),
    'griffin': (griffin, paint_griffin, dict(name='Mały gryf', name_en='Little griffin', move='walk')),
    'golem': (golem, paint_golem, dict(name='Kryształowy golem', name_en='Crystal golem', move='walk', gait='waddle', frames=6, fps=6)),
    'octopus': (octopus, paint_octopus, dict(name='Ośmiorniczka', name_en='Little octopus', move='fly', gait='hover', hover=1.5)),
    'gloomling': (gloomling, paint_gloomling, dict(name='Mroczek', name_en='Gloomling', move='walk', gait='waddle', frames=6, fps=6)),
    'bluephoenix': (bluephoenix, paint_bluephoenix, dict(name='Błękitny feniks', name_en='Blue phoenix', move='fly', hover=1.5, frames=6, fps=7)),
    'dog': (dog, paint_dog, dict(name='Piesek', name_en='Puppy', move='walk')),
}
_clay = {}


def _paint(iid):
    def fn(s, t):
        _clay[iid].paint(s, MADE[iid][1](), t)
    return fn


PAINT = {iid: _paint(iid) for iid in MADE}


def items(season):
    out = {}
    for iid, (make, _, about) in MADE.items():
        _clay[iid] = make()
        out[iid] = _clay[iid].item(**about)
    return out
