#!/usr/bin/env python3
"""
Which faces of the cosmetics' boxes are worth drawing. Every box has six; of a closed one a camera never sees more than three, a
face pressed against another box is never seen at all, and some are not painted. The game drew them all – up to thirty thousand corners
for a player in a whole season set, with every frame.

For every box that has something to say a part gets "faces": one number a box –
  bits 0–5  the face is painted (the order of Cosmetics.box: down, up, x−, z−, x+, z+),
  bit 6     a closed box: all six are painted whole, in every picture of a moving one – the sides that look away from the camera
            can be left out while drawing, nobody can look into it;
  bit 7     every pixel is either there or not (no soft ones): a glowing part of such boxes needs no sorting;
  bits 8–13 the face is pressed against a closed box of the same part: only drawn when that one is too far away to be.
A part without the key is drawn as ever. The look does not change: what is left out could not be seen from anywhere
(FacesTest draws things from many sides with and without it and compares).

  python3 tools/faces.py            over cosmetics.json as it is; gen_cosmetics.dump_models does it with every writing
  python3 tools/faces.py --count    only says what it would do
"""
import json
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '..', 'common', 'src', 'main', 'resources', 'assets', 'hammerclient')
CLOSED = 64
FIRM = 128
ALL = 63
PRESSED = 8  # (so many bits to the left)
# a pixel the game's cut-out drawing keeps, and one that is there without a doubt
EMPTY, WHOLE = 1, 250
# a point this far off a face (the model's pixels) has to lie in another box: then the face is pressed against it
NEAR = 0.01


def frames_of(item):
    name = item.get('file') or item['id']
    out = []
    for i in range(max(1, int(item.get('frames', 1)))):
        path = os.path.join(ASSETS, 'textures', 'cosmetics', f'{name}{f"_f{i}" if i else ""}.png')
        out.append(np.asarray(Image.open(path).convert('RGBA'))[:, :, 3])
    return out


def rectangles(b):
    """The six faces' places in the picture, in model pixels – None for one without an area. The order of Cosmetics.box."""
    (w, h, d), (u, v) = b['size'], b['uv']
    k, l, m, n, o = u + d, u + d + w, u + d + 2 * w, u + 2 * d + w, u + 2 * d + 2 * w
    q, r = v + d, v + d + h
    flat, side, face = w * d > 0, d * h > 0, w * h > 0
    return [(k, v, l, q) if flat else None, (l, v, m, q) if flat else None, (u, q, k, r) if side else None,
            (k, q, l, r) if face else None, (l, q, n, r) if side else None, (n, q, o, r) if face else None]


def alpha(frames, rect, density):
    """(the faintest, the strongest pixel of this face over all frames, is there one in between)."""
    x0, y0, x1, y1 = [c * density for c in rect]
    # (a face may begin inside a pixel: whatever it touches counts)
    a, b, c, e = int(np.floor(x0 + 1e-4)), int(np.floor(y0 + 1e-4)), int(np.ceil(x1 - 1e-4)), int(np.ceil(y1 - 1e-4))
    low, high, soft = 255, 0, False
    for f in frames:
        part = f[max(0, b):max(b + 1, e), max(0, a):max(a + 1, c)]
        if part.size == 0 or a < 0 or b < 0 or c > f.shape[1] or e > f.shape[0]:
            return 0, 255, True  # (outside the picture: who knows)
        low, high = min(low, int(part.min())), max(high, int(part.max()))
        soft = soft or bool(((part >= EMPTY) & (part < WHOLE)).any())
    return low, high, soft


def bounds(b):
    g = b.get('inflate', 0)
    o, s = b['origin'], b['size']
    return np.array([o[i] - g for i in range(3)]), np.array([o[i] + s[i] + g for i in range(3)])


# axis, which end – the order of Cosmetics.box
SIDES = [(1, 0), (1, 1), (0, 0), (2, 0), (0, 1), (2, 1)]


def pressed(lo, hi, side, others):
    """Does every point of this face have a closed box right in front of it?"""
    axis, end = SIDES[side]
    at = hi[axis] + NEAR if end else lo[axis] - NEAR
    s, t = [i for i in range(3) if i != axis]
    near = [(a, b) for a, b in others if a[axis] < at < b[axis] and a[s] < hi[s] and b[s] > lo[s] and a[t] < hi[t] and b[t] > lo[t]]
    if not near:
        return False
    # the face cut along every edge of the boxes in front of it: each piece lies wholly in one of them, or in none
    cuts = []
    for i in (s, t):
        c = sorted({lo[i], hi[i], *[x for a, b in near for x in (a[i], b[i]) if lo[i] < x < hi[i]]})
        cuts.append([(p + q) / 2 for p, q in zip(c, c[1:]) if q - p > 1e-6])
    for x in cuts[0]:
        for y in cuts[1]:
            if not any(a[s] - 1e-6 <= x <= b[s] + 1e-6 and a[t] - 1e-6 <= y <= b[t] + 1e-6 for a, b in near):
                return False
    return True


def faces(part, frames, density, itemglow):
    boxes = part['boxes']
    see_through = part.get('glow', itemglow) or part.get('clear', False)
    masks, closed, firm = [], [], []
    for b in boxes:
        mask, whole, hard = 0, min(b['size']) > 0, True
        for i, rect in enumerate(rectangles(b)):
            if rect is None:
                continue
            low, high, soft = alpha(frames, rect, density)
            if high >= EMPTY:
                mask |= 1 << i
            whole &= low >= WHOLE
            hard &= not soft
        masks.append(mask)
        closed.append(whole)
        firm.append(hard)
    solid = [(i, *bounds(b)) for i, b in enumerate(boxes) if closed[i]]
    for n, b in enumerate(boxes):
        if see_through:
            break
        lo, hi = bounds(b)
        others = [(a, c) for i, a, c in solid if i != n]
        for i in range(6):
            # (a mirrored box has its left and right changed round: Cosmetics.box)
            side = {2: 4, 4: 2}.get(i, i) if b.get('mirror') else i
            if masks[n] >> i & 1 and pressed(lo, hi, side, others):
                masks[n] |= 1 << i + PRESSED
    return [m | (CLOSED if c else 0) | (FIRM if f else 0) for m, c, f in zip(masks, closed, firm)]


def plain(box):
    """What a box without the key means: every face that has an area, nothing known about it."""
    return sum(1 << i for i, r in enumerate(rectangles(box)) if r is not None)


def mark(items, say=None):
    """Writes the key into every part that gains something; → (faces there were, drawn at most, seen from one side at most)."""
    was = now = seen = 0
    for item in items:
        frames = frames_of(item)
        a = b = c = 0
        for part in item['parts']:
            part.pop('faces', None)
            if not part['boxes']:
                continue
            f = faces(part, frames, item['density'], item.get('glow', False))
            glows = part.get('glow', item.get('glow', False))
            if any(x & ~FIRM != plain(box) for x, box in zip(f, part['boxes'])) or glows and all(x & FIRM for x in f):
                part['faces'] = f
            for x, box in zip(f, part['boxes']):
                n = bin(x & ALL & ~(x >> PRESSED)).count('1')
                a += bin(plain(box)).count('1')
                b += n
                c += min(3, n) if x & CLOSED else n
        was, now, seen = was + a, now + b, seen + c
        if say:
            say(f"{item['slot']}/{item['id']}: {a} → {b}, naraz najwyżej {c}")
    return was, now, seen


if __name__ == '__main__':
    path = os.path.join(ASSETS, 'cosmetics.json')
    root = json.load(open(path, encoding='utf8'))
    total = mark(root['items'], print if '-v' in sys.argv else None)
    print('ścianki: %d, rysowane %d, z jednej strony najwyżej %d' % total)
    glowing = [p for i in root['items'] for p in i['parts'] if p.get('glow', i.get('glow', False))]
    print('świecące części: %d, w tym bez miękkich pikseli %d' % (len(glowing), sum(1 for p in glowing if 'faces' in p and all(x & FIRM for x in p['faces']))))
    if '--count' not in sys.argv:
        import gen_cosmetics
        with open(path, 'w', encoding='utf8') as f:
            gen_cosmetics.dump_models(root, f, marked=True)
