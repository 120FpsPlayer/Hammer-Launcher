#!/usr/bin/env python3
"""Looks through every cosmetic as it is written in cosmetics.json and says what a player would call a bug:

  * pieces that hang in the air – a dog's tag beside its collar, a tail behind the body (the owner, 29 December),
  * sides that lie in one another and flicker (settle.py takes them apart when the things are generated),
  * hats and helmets that hang over the eyes.

    python3 tools/check_cosmetics.py [slot or id ...]        (from hammer-client/, after gen_cosmetics.py)

What floats on purpose (a halo, an aura, a spark, bubbles) is left out. Ends with 1 when it found something."""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import settle  # noqa: E402

ROOT = Path(__file__).resolve().parents[1] / 'common/src/main/resources/assets/hammerclient'
FLOATS = {'orbit', 'float', 'glint', 'glow', 'flicker', 'rotor', 'blink'}  # (moves about or is only light)
NEAR = 0.5  # pixels of the skin: nearer than this reads as touching (the skin's second layer stands off that far)
WINGS = 1.6  # (wings stand a little behind the back, so that a cape has room)
EYES = -4.0  # the upper edge of a skin's eyes; a hat with an open front ends over it
OPEN = {'beanie', 'kabuto', 'froghat', 'hardhat', 'ushanka', 'cap', 'propeller', 'beret', 'viking', 'santa', 'crown', 'flowercrown'}


def pictures(it):
    for name in (f"{it['slot']}_{it['id']}", it['id']):
        path = ROOT / 'textures/cosmetics' / f'{name}.png'
        if path.exists():
            return np.asarray(Image.open(path).convert('RGBA'))
    return None


def dots(side):
    """Every drawn pixel of a side, as points in space (its middle and its corners)."""
    px, at, right, down = side[4], side[5], side[6], side[7]
    h, w = px.shape
    ys, xs = np.nonzero(px > 24)
    return np.concatenate([at + np.outer((xs + a) / w, right) + np.outer((ys + b) / h, down) for a, b in ((.5, .5), (.02, .02), (.98, .98), (.02, .98), (.98, .02))])


def loose(it, pic):
    """[(which boxes, how far from everything else)]"""
    boxes = {}
    for s in settle.placed(it, pic):
        if it['parts'][s[0]].get('anim') in FLOATS:
            continue
        boxes.setdefault(s[:2], (s[2], []))[1].append(dots(s))
    keys = list(boxes)
    pts = {k: np.concatenate(boxes[k][1]) for k in keys}
    span = {k: (pts[k].min(0), pts[k].max(0)) for k in keys}
    solid = {k: inside(it, k) for k in keys}
    group = {k: k for k in keys}

    def root(k):
        while group[k] != k:
            k = group[k]
        return k

    def gap(a, b):
        if boxes[a][0] != boxes[b][0]:
            return 9.0
        lo = np.maximum(span[a][0] - span[b][1], span[b][0] - span[a][1]).max()
        if lo > 2:
            return float(lo)
        return float(min(solid[b](pts[a]).min(), solid[a](pts[b]).min()))
    gaps = {}
    for i, a in enumerate(keys):
        for b in keys[:i]:
            gaps[a, b] = gaps[b, a] = gap(a, b)
            if gaps[a, b] <= NEAR:
                group[root(a)] = root(b)
    pieces = {}
    for k in keys:
        pieces.setdefault(root(k), []).append(k)
    if it['slot'] in ('pet', 'halo', 'aura', 'prop') and pieces:
        pieces.pop(max(pieces, key=lambda r: sum(len(pts[k]) for k in pieces[r])))  # (the body itself; the rest hangs on it)
    out = []
    for ks in pieces.values():
        far = min([gaps[a, b] for a in ks for b in keys if b not in ks] or [9.0])
        bone = settle.SKIN.get(boxes[ks[0]][0])
        if bone and it['slot'] not in ('pet', 'halo', 'aura', 'prop'):
            corner, size = np.array(bone[0], float), np.array(bone[1], float)
            q = np.concatenate([pts[k] for k in ks])
            far = min(far, float(np.sqrt((np.maximum(np.maximum(corner - q, q - corner - size), 0) ** 2).sum(1)).min()) - 0.5)
        for corner, size, _ in settle.RIDES.get(it['slot'], ()):       # (a boat's hull, a horse's body)
            q = np.concatenate([pts[k] for k in ks])
            far = min(far, float(np.sqrt((np.maximum(np.maximum(np.array(corner) - q, q - np.array(corner) - np.array(size)), 0) ** 2).sum(1)).min()) - 0.5)
        if far > (WINGS if it['slot'] == 'wings' else NEAR):
            out.append((ks, round(far, 2)))
    return out


def inside(it, key):
    """How far points are from a box of the thing (0 inside it)."""
    p, b = it['parts'][key[0]], it['parts'][key[0]]['boxes'][key[1]]
    scale = p.get('scale', 1)
    back = np.linalg.inv(settle.turned(p.get('rot', [0, 0, 0])) * scale)
    lo = np.array(b['origin'], float) - b.get('inflate', 0)
    hi = lo + np.array(b['size'], float) + 2 * b.get('inflate', 0)

    def far(q):
        local = (q - np.array(p['pivot'], float)) @ back.T
        return np.sqrt((np.maximum(np.maximum(lo - local, local - hi), 0) ** 2).sum(1)) * scale
    return far


def main(only):
    items = [i for i in json.loads((ROOT / 'cosmetics.json').read_text(encoding='utf-8'))['items'] if not only or i['id'] in only or i['slot'] in only]
    found = 0
    for it in items:
        pic = pictures(it)
        if pic is None:
            print('no picture:', it['slot'], it['id'])
            found += 1
            continue
        for ks, far in loose(it, pic) if it['slot'] not in ('halo', 'aura', 'prop') else ():
            print(f"{it['slot']} {it['id']}: hangs in the air, {far} px from the rest:", ', '.join(f"part {p} box {it['parts'][p]['boxes'][b]['origin']}" for p, b in ks[:3]))
            found += 1
        for a, b, n in settle.fights(it, pic):
            print(f"{it['slot']} {it['id']}: part {a[0]} box {a[1]} lies in {'the skin' if b[0] < 0 else f'part {b[0]} box {b[1]}'} ({n} px) – it will flicker")
            found += 1
        if it['id'] in OPEN and it['slot'] == 'hat':
            low = max((b['origin'][1] + b['size'][1] + b.get('inflate', 0) for p in it['parts'] if not any(p.get('rot', [0])) and not p.get('anim')
                      for b in p['boxes'] if b['origin'][2] - b.get('inflate', 0) < -4 and b['origin'][0] < 0 < b['origin'][0] + b['size'][0]), default=-99)
            if low > EYES:
                print(f"hat {it['id']}: hangs over the eyes (to {low:.2f}, the eyes start at {EYES})")
                found += 1
    print(len(items), 'things,', found, 'to look at')
    return 1 if found else 0


if __name__ == '__main__':
    sys.exit(main(set(sys.argv[1:])))
