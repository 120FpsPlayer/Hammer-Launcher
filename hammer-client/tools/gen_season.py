#!/usr/bin/env python3
"""The things of the seasons („Sezon”, 26 a month, never sold): what gen_season1.py … gen_season3.py draw, put where the game and
the launcher look for it. Every one carries "season": <n> in the lists.

    python3 tools/gen_cosmetics.py      all cosmetics, these too (clothes, wings, halos, hats, pets, trails, auras, capes)
    python3 tools/gen_season.py --sheet out.png [ids…] [--yaw 0,180] [--slim] [--armour] [--flight 1] [--y -10 --tall 30: the head, near]     only look at some of them
    python3 tools/gen_season.py --pictures      the big pictures of the season page (../hammer-launcher/…/assets/season)

A season's file gives items() → { id: item } in the shape of gen_cosmetics.ITEMS and PAINT { id: fn(sheet, t) }; `sheet` (Sheet)
places pictures (season_kit.Pic) on the faces of the boxes. An item with "frames" is painted once per frame (t 0…1, a loop): the
mod gets <id>.png and <id>_f1.png … – who does not know "frames" shows the first one.
"""
import os
import sys

import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import season_kit as kit  # noqa: E402
import season_look as look  # noqa: E402

ITEMS, PROPS, TRAILS, PAINT = {}, {}, {}, {}
BIG = {}  # things of the Sklep made the same way, of no season – new ones, and old ones made anew under their old ids (they take the old ones' place)
BIG_FILES = ('gen_wings', 'gen_big_hats', 'gen_big_clothes', 'gen_big_extras', 'gen_big_pets', 'gen_big_boats', 'gen_big_horses', 'gen_sets', 'gen_sets_pets', 'gen_sets_rides')
# what a season has beside these: titles (tools/titleicons.py, titles.json), entrances and emotes (the client's own code moves them)
TITLES = {'title_s1phoenix': 1, 'title_s1smith': 1, 'title_s2winter': 2, 'title_s2heart': 2, 'title_s3abyss': 3, 'title_s3diver': 3}
ENTRANCES = {'entrance_s1rebirth': ('Odrodzenie', 'Rebirth', 1), 'entrance_s2blizzard': ('Zamieć', 'Blizzard', 2), 'entrance_s3wave': ('Wielka fala', 'Big wave', 3)}
EMOTES = {'s1forging': ('Kucie', 'Forging', 1), 's2skate': ('Jazda na lodzie', 'Ice skating', 2), 's3swim': ('Pływanie', 'Swimming', 3)}
SPRAY_NAMES = {'spray_s1phoenix': ('Feniks w ogniu', 'Phoenix on fire'), 'spray_s1forge': ('Herb kuźni', 'Crest of the forge'), 'spray_s2heart': ('Serce w lodzie', 'Heart in ice'), 'spray_s2wolf': ('Biały wilk', 'White wolf'),
               'spray_s3kraken': ('Kraken', 'Kraken'), 'spray_s3shell': ('Perła w muszli', 'Pearl in a shell')}
SHADOWS = {1: (1.0, 1.35, 1.7), 2: (1.5, 1.15, 0.9), 3: (1.2, 1.08, 1.0)}
WORN = ('shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back')
_G = None
FAST = '--sheet' in sys.argv  # looking only: the first frame of what moves


def box(origin, size, tex=None, inflate=0.0, mirror=False):
    return {'origin': list(origin), 'size': list(size), 'tex': tex, 'inflate': inflate, 'mirror': mirror}


def part(bone, pivot, *boxes, **more):
    return {'bone': bone, 'pivot': list(pivot), 'boxes': list(boxes), **more}


def lit(parts, grow=0.035):
    """The glowing twins of some parts: the same boxes a hair bigger, painted only where the picture shines (<tex>_g)."""
    out = []
    for p in parts:
        q = {k: v for k, v in p.items() if k not in ('boxes', 'clear')}
        q['boxes'] = [{**b, 'tex': b['tex'] + '_g', 'inflate': round(b['inflate'] + grow, 4)} for b in p['boxes']]
        q['glow'] = True
        out.append(q)
    return out


def flames(bone, at, scale=0.4, phase=0.0, tex='flame', size=(5, 7), **more):
    """A little fire of two crossed panes that jumps by itself, its foot at `at`."""
    w, h = size
    return {'bone': bone, 'pivot': list(at), 'scale': scale, 'anim': 'flicker', 'glow': True, 'phase': phase, **more,
            'boxes': [box((-w / 2, -h, 0), (w, h, 0), tex), box((0, -h, -w / 2), (0, h, w), tex + 'side')]}


def glint(bone, at, phase=0.0, rate=1.0, scale=0.5, tex='star', **more):
    return {'bone': bone, 'pivot': list(at), 'scale': scale, 'anim': 'glint', 'glow': True, 'phase': phase, 'rate': rate, **more,
            'boxes': [box((-3.5, -3.5, 0), (7, 7, 0), tex), box((0, -3.5, -3.5), (0, 7, 7), tex + 'side')]}


def spike(bone, at, ln, thick, tex, rot=(0, 0, 0), steps=3, **more):
    """A thorn, a horn, a crystal: `ln` long from its foot at `at` (upwards, then turned), thinner in steps (tex0, tex1 …)."""
    boxes, y = [], 0.0
    for i in range(steps):
        h = round(ln * (0.46, 0.32, 0.22)[i] / sum((0.46, 0.32, 0.22)[:steps]), 3)
        w = round(thick * (1.0, 0.68, 0.38)[i], 3)
        boxes.append(box((-w / 2, -y - h, -w / 2), (w, h, w), f'{tex}{i}'))
        y += h
    return {'bone': bone, 'pivot': list(at), 'rot': list(rot), 'boxes': boxes, **more}


class Wing:
    """A pair of wings built from pieces that hang on one another. Everything is given for the left wing (x outwards from the
    root, y down from the wing's pivot); the right one is its mirror."""

    SEAM = 0.5

    def __init__(self, width, height, top, cuts, root=(1.0, 2.5, 3.2)):
        self.w, self.h, self.top, self.edges, self.root = width, height, top, [0, *cuts, width], root
        self.n = len(self.edges) - 1
        self.more = []
        self.layers = []

    def layer(self, tex, z=0.0, depth=0.0, inflate=0.0, glow=False, top=None, height=None, frm=0, to=None, **more):
        """A picture as big as the wing, cut into its pieces (tex0, tex1 …): z – how far behind; depth – front and back faces apart."""
        self.layers.append((tex, z, depth, inflate, glow, self.top if top is None else top, self.h if height is None else height, frm, self.n if to is None else to, more))
        return self

    def on(self, x, y, z, *boxes, rot=(0, 0, 0), piece=None, **more):
        """Something that hangs on the piece it lies on: its pivot at (x, y) of the wing, `z` behind it (`piece`: a bone that begins just before its own piece)."""
        self.more.append((x, y, z, boxes, rot, piece, more))
        return self

    def parts(self):
        out = []
        for side, flap, fold in ((1, 'flapL', 'foldL'), (-1, 'flapR', 'foldR')):
            first = len(out)
            for i in range(self.n):
                a, b = self.edges[i], self.edges[i + 1]
                p = {'bone': 'body', 'pivot': [round(side * (self.root[0] + a), 4), self.root[1], self.root[2]], 'anim': fold if i else flap, 'boxes': []}
                if i:
                    p.update(parent=first + i - 1, phase=i)
                out.append(p)
            for tex, z, depth, inflate, glow, top, height, frm, to, more in self.layers:
                for i in range(frm, to):
                    a, b = self.edges[i], self.edges[i + 1]
                    piece = box((0 if side > 0 else -(b - a), top, z - depth / 2), (b - a, height, depth), f'{tex}{i}', inflate, side < 0)
                    # a thick layer stands off the hinge: where the wing bends its plates part, and what is light behind them shone through as a thin
                    # line – a strip of the same picture lies just under both of them
                    if depth > 0.8 and not glow and i < to - 1:
                        o = b - a - self.SEAM
                        out[first + i]['boxes'].append(box((o if side > 0 else -o - 2 * self.SEAM, top, z - depth / 2 + 0.14), (2 * self.SEAM, height, depth - 0.28), f'{tex}{i}in', 0, side < 0))
                    if not glow and not more:
                        out[first + i]['boxes'].append(piece)
                    else:
                        out.append({'bone': 'body', 'pivot': list(out[first + i]['pivot']), 'parent': first + i, 'boxes': [piece], **({'glow': True} if glow else {}), **more})
            for x, y, z, boxes, rot, piece, more in self.more:
                i = piece if piece is not None else max(j for j in range(self.n) if self.edges[j] <= x + 1e-6)
                bs = [b if side > 0 else {**b, 'origin': [-(b['origin'][0] + b['size'][0]), *b['origin'][1:]], 'mirror': not b['mirror']} for b in boxes]
                p = {'bone': 'body', 'pivot': [round(side * (self.root[0] + x), 4), round(self.root[1] + y, 4), round(self.root[2] + z, 4)], 'parent': first + i, 'boxes': bs, **more}
                if more.get('anim') == 'turn' and side < 0:
                    p['rate'] = -more.get('rate', 1)  # (the other wing's works run the other way: its mirror)
                if 'phase' in more and side < 0:
                    p['phase'] = round(more['phase'] + 1.3, 3)
                if any(rot):
                    p['rot'] = [rot[0], rot[1] * side, rot[2] * side]
                out.append(p)
        return out


class Sheet:
    """An item's texture while it is painted."""

    def __init__(self, areas, w, h, k):
        self.areas, self.k, self.w, self.h = areas, k, w, h
        self.px = np.zeros((h, w, 4), np.uint8)

    def pic(self, w, h, **kw):
        return kit.Pic(w, h, self.k, **kw)

    def box(self, tex, **faces):
        """faces: top, bottom, front …, ring, all – a Pic, or a function (w, h, face) → Pic. Its glowing twin <tex>_g too."""
        same = lambda t: [k for k in self.areas if k == t or k.startswith(t + '~')]  # noqa: E731 – (one picture, boxes of several sizes)
        plain, shining = same(tex), same(tex + '_g')
        assert plain or shining, f'no box {tex}'
        made = {}

        def once(name, fn):
            def f(w, h, face):
                key = (name, face, w, h)
                if key not in made:
                    made[key] = fn(w, h, face)
                return made[key]
            return f
        faces = {n: once(n, p) if callable(p) else p for n, p in faces.items() if p is not None}
        for key in plain:
            kit.paste(self.px, self.areas[key], self.k, faces)
        for key in shining:
            kit.paste(self.px, self.areas[key], self.k, faces, glow=True)
        return self

    def size(self, tex):
        return (self.areas.get(tex) or self.areas[tex + '_g'])['size']

    def pane(self, tex, pic):
        """A flat box: the picture on its front, mirrored on its back (seen through, as it were)."""
        if tex in self.areas or tex + '_g' in self.areas:
            w, h, d = self.size(tex)
            if d and not w:
                self.box(tex, right=pic.flip(), left=pic)
            elif not h:
                self.box(tex, top=pic, bottom=pic)
            else:
                self.box(tex, front=pic, back=pic.flip())
        return self

    def cross(self, tex, pic):
        self.pane(tex, pic)
        self.pane(tex + 'side', pic)
        return self

    def limbs(self, tex, ring, tops=None, bottoms=None):
        """Sleeves or legs: a ring (right, front, left, back) for the right one – and what is made of it for the others."""
        w = ring.w / 2 - 4
        left = kit.limb_left(ring, w, 4)
        for key, r, thin in ((tex + 'R', ring, 0), (tex + 'L', left, 0), (tex + 'Rs', ring, 1), (tex + 'Ls', left, 1)):
            if key not in self.areas and key + '_g' not in self.areas:
                continue
            mir = 'L' in key[len(tex):]

            def fit(p):
                if p is None or callable(p):
                    return p
                p = p.flip() if mir else p
                return _narrow(p) if thin else p
            self.box(key, ring=kit.slim(r, w, 4) if thin else r, top=fit(tops), bottom=fit(bottoms))
        return self

    def wing(self, tex, pic, edges):
        """A wing's picture (root on the left) cut into its pieces tex0, tex1 …"""
        for i in range(len(edges) - 1):
            if f'{tex}{i}' in self.areas or f'{tex}{i}_g' in self.areas:
                self.pane(f'{tex}{i}', pic.crop(edges[i], edges[i + 1]))
            if f'{tex}{i}in' in self.areas:
                self.pane(f'{tex}{i}in', pic.crop(edges[i + 1] - Wing.SEAM, edges[i + 1] + Wing.SEAM))
        return self


def _narrow(p):
    """A 4 wide top or bottom cut down to 3."""
    a, b = p.crop(0, 1.5), p.crop(2.5, 4)
    out = kit.Pic(3, p.h, p.k, False, p.seed)
    for f in ('rgb', 'a', 'g'):
        setattr(out, f, np.concatenate([getattr(a, f), getattr(b, f)], 1))
    return out


def by_size(item):
    """Boxes of different sizes that ask for the same picture get a place of their own each: tex~WxHxD."""
    sizes = {}
    boxes = [b for p in item['parts'] for b in p['boxes']]
    for b in boxes:
        sizes.setdefault(b['tex'], set()).add(tuple(b['size']))
    for b in boxes:
        if len(sizes[b['tex']]) > 1:
            b['tex'] += '~' + 'x'.join(f'{v:g}' for v in b['size'])


def load(g=None):
    """All seasons' things (once)."""
    global _G
    if ITEMS:
        return ITEMS
    if g is None:
        import gen_cosmetics as g
        return g.SEASON.ITEMS  # (that import has loaded this very module)
    _G = g
    import gen_season1, gen_season2, gen_season3  # noqa: E401
    for n, mod in enumerate((gen_season1, gen_season2, gen_season3), 1):
        for key, item in mod.items().items():
            # an id belongs to its slot („s1phoenix” are wings, a cape and a pet): here everything goes by <slot>_<id>, the name of its files too
            iid = key.split('_', 1)[1]
            assert key == f"{item['slot']}_{iid}" and key not in ITEMS and iid not in g.ITEMS and iid not in g.PROPS, key
            item.update(season=n, id=iid)
            by_size(item)
            (PROPS if item['slot'] == 'prop' else ITEMS)[key] = item
        for tid, trail in mod.TRAILS.items():
            TRAILS[tid] = {**trail, 'season': n}
        PAINT.update(mod.PAINT)
    import importlib
    for name in BIG_FILES:
        if not os.path.exists(os.path.join(HERE, name + '.py')):
            continue
        mod = importlib.import_module(name)
        for iid, item in mod.items(sys.modules[__name__]).items():
            assert iid not in BIG and iid not in ITEMS, iid
            item.update(season=0, id=iid)
            by_size(item)
            BIG[iid] = item
        PAINT.update(mod.PAINT)
    return ITEMS


def pack(item):
    """Places the boxes' pictures on a texture as small as it gets (like gen_cosmetics.pack, but in the best of several widths)."""
    k, sizes = item['density'], {}
    for p in item['parts']:
        for b in p['boxes']:
            sizes.setdefault(b['tex'], b['size'])
    cells = sorted(((*_G.unfold(size, k), key) for key, size in sizes.items()), key=lambda c: (-c[1], -c[0]))
    best = None
    for width in (64, 96, 128, 160, 192, 256, 320, 384, 512):
        if width < max(c[0] for c in cells):
            continue
        # shelves: every picture into the first row that has room for it
        rows, bottom, where = [], 0, {}
        for w, h, key in cells:
            row = next((r for r in rows if r[0] + w <= width and h <= r[2]), None)
            if row is None:
                row = [0, bottom, h]
                rows.append(row)
                bottom += h + 1
            where[key] = {'uv': (row[0], row[1]), 'size': sizes[key]}
            row[0] += w + 1
        height = -(-bottom // 16) * 16
        score = width * height * (1 + 0.12 * max(width, height) / min(width, height))
        if best is None or score < best[0]:
            best = (score, where, width, height)
    return best[1:]


def paint_item(iid, item):
    """→ (its texture – or one per frame –, areas, width, height)."""
    areas, tw, th = pack(item)
    kit.Pic.tint = SHADOWS.get(item['season'], (1.1, 1.1, 1.0))
    out = []
    n = item.get('frames', 1)
    for f in range(1 if FAST else n):
        sheet = Sheet(areas, tw, th, item['density'])
        PAINT[iid](sheet, f / n)
        out.append(Image.fromarray(sheet.px, 'RGBA'))
    return out, areas, tw, th


def entry_of(key, item, areas, tw, th):
    """An item as it stands in the mod's cosmetics.json."""
    parts = []
    for p in item['parts']:
        boxes = []
        for b in p['boxes']:
            u, v = (c / item['density'] for c in areas[b['tex']]['uv'])
            u, v = (int(c) if float(c).is_integer() else c for c in (u, v))
            boxes.append({'origin': [round(c, 4) for c in b['origin']], 'size': b['size'], 'uv': [u, v], 'inflate': b['inflate'], 'mirror': b['mirror']})
        q = {'bone': p['bone'], 'pivot': [round(c, 4) for c in p['pivot']], 'rot': list(p.get('rot', [0, 0, 0])), 'scale': p.get('scale', 1), 'anim': p.get('anim', ''), 'boxes': boxes}
        if p.get('parent', -1) >= 0:
            assert p['parent'] < len(parts), f'{key}: a part hangs on an earlier part'
            q['parent'] = p['parent']
        for more in ('phase', 'rate', 'glow', 'clear', 'arms', 'hide'):
            if more in p:
                q[more] = p[more]
        parts.append(q)
    e = {'id': item['id'], 'slot': item['slot'], **({'file': key, 'season': item['season']} if item['season'] else {}), 'texture': [tw, th], 'density': item['density'], 'glow': item.get('glow', False), 'parts': parts}
    for more in ('frames', 'fps', 'wing', 'gait', 'low'):
        if more in item:
            e[more] = item[more]
    if item['slot'] == 'pet':
        e['move'] = item['move']
        if item['move'] == 'fly':
            e['hover'] = item['hover']
    return e


_done = {}


def made(iid):
    """(entry, [texture arrays]) of a season's thing, painted once."""
    if iid not in _done:
        load()
        item = ITEMS.get(iid) or BIG.get(iid) or PROPS[iid]
        texs, areas, tw, th = paint_item(iid, item)
        _done[iid] = (entry_of(iid, item, areas, tw, th), [np.asarray(t) for t in texs])
    return _done[iid]


PICTURE_AT = {'walk': (-12, 24, 2), 'fly': (-13, -6, 1)}


def scene(ids, slim=False, t=6.0, flight=0.0, figure=True, armour=False, frame=0, pose=None, skip=(), pet_at=None):
    """All faces of a figure wearing these things."""
    quads = look.figure_quads(look.mannequin(slim), slim, pose) if figure else []
    covered = ()
    if armour:
        quads += look.armour_quads()
        covered = ('chest', 'legs', 'feet', 'head')
    hat = next((made(i)[0] for i in ids if made(i)[0]['slot'] == 'hat'), None)
    for iid in ids:
        e, tex = made(iid)
        if armour and e['slot'] in ('hat', 'face'):
            continue
        at, lift = (0, 0, 0), 0
        if e['slot'] == 'pet':
            at = pet_at or PICTURE_AT[e['move']]
        if e['slot'] == 'halo' and hat and figure:
            lift = min(0, extent(hat)[0] - 1.5 - extent(e)[1]) if extent(e)[1] <= -4 else 0  # (one behind the head stays there)
        quads += look.quads_of(e, tex[frame % len(tex)], slim, t, flight, covered, lift, pose, at, skip)
    return quads


def extent(e):
    """The highest and the lowest point of what always shows (Cosmetics.Item.top / bottom)."""
    ys = []
    for q in look.quads_of({**e, 'parts': [p for p in e['parts']]}, np.zeros((1, 1, 4)), skip=('orbit', 'glint', 'glow', 'flicker', 'blink', 'shimmer')):
        ys += [q['p'][1], (q['p'] + q['e1'])[1], (q['p'] + q['e2'])[1], (q['p'] + q['e1'] + q['e2'])[1]]
    return (min(ys), max(ys)) if ys else (0, 0)


def main():
    args = sys.argv[1:]
    import gen_cosmetics as g
    g.SEASON.load(g)
    me = g.SEASON
    opt = lambda k, d: args[args.index(k) + 1] if k in args else d  # noqa: E731
    if '--pictures' in args:
        import season_pictures
        season_pictures.main()
        return
    if '--sheet' in args:
        out = opt('--sheet', None)
        used = {args.index(k) + 1 for k in ('--sheet', '--yaw', '--flight', '--size', '--pitch', '--t', '--y', '--tall') if k in args}
        ids = [a for i, a in enumerate(args) if not a.startswith('--') and i not in used]
        yaws = [float(v) for v in opt('--yaw', '20,200').split(',')]
        w, h = (int(v) for v in opt('--size', '560x640').split('x'))
        solo = '--solo' in args
        groups = [[i] for i in ids] if solo else [ids]
        sheet = Image.new('RGB', (w * len(yaws), h * len(groups)), (58, 62, 74))
        for j, group in enumerate(groups):
            q = me.scene(group, '--slim' in args, float(opt('--t', 6)), float(opt('--flight', 0)), figure='--bare' not in args, armour='--armour' in args, pet_at=(0, 0, 0) if '--bare' in args else None)
            for i, yaw in enumerate(yaws):
                im = look.render(q, (w, h), yaw, float(opt('--pitch', 8)), centre=(0, float(opt('--y', 7)), 0), scale=h / float(opt('--tall', 46)))
                sheet.paste(im, (i * w, j * h), im)
        sheet.save(out)


if __name__ == '__main__':
    main()
