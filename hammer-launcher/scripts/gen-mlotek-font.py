#!/usr/bin/env python3
"""Builds the młotek colour font: one glyph, our coin with the launcher's hammer, on the hammer emoji (U+1F528).

    python3 scripts/gen-mlotek-font.py [--check]

With this font first in a page's font list (and `unicode-range: U+1F528` on its @font-face) every hammer emoji in a
text is drawn as our coin instead of the system's emoji – also where no picture fits: a select's option, a title, a
toast. A browser without colour fonts simply shows its own emoji.

The drawing comes from scripts/gen-mlotek.js (`--layers`: flat polygons, bottom layer first); here they become the
layers of a COLR v0 glyph with a CPAL palette. Writes the font twice – the launcher's copy and the website's – and
scripts/mlotek-font.lock: the hash of the drawing the font was built from and the hash of the font, which
test/mlotek.test.js checks (so a changed drawing without a rebuilt font is caught). Needs fontTools and brotli.
"""
import hashlib
import json
import os
import subprocess
import sys
from io import BytesIO

os.environ.setdefault('SOURCE_DATE_EPOCH', '1765756800')  # a fixed date in the font: the same drawing → the same bytes

from fontTools.fontBuilder import FontBuilder  # noqa: E402
from fontTools.pens.ttGlyphPen import TTGlyphPen  # noqa: E402
from fontTools.ttLib import TTFont  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = [
    os.path.join(ROOT, 'src', 'renderer', 'assets', 'fonts', 'mlotek.woff2'),
    os.path.join(ROOT, '..', 'hammershop-bot', 'web', 'public', 'assets', 'fonts', 'mlotek.woff2'),
]
LOCK = os.path.join(HERE, 'mlotek-font.lock')

EM = 1000
# The coin beside text: a little taller than a capital letter, centred on the middle of the capitals (≈ 0.35 em above
# the baseline in the fonts our pages use), with a breath of room on both sides.
SIZE = 1120
ADVANCE = 1200
MIDDLE = 350


def area(points):
    return sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(points, points[1:] + points[:1])) / 2


def glyph(contours, box):
    """Polygons (the coin's box, y down) as a TrueType glyph – every contour clockwise, so overlaps simply add up."""
    pen = TTGlyphPen(None)
    k = SIZE / box
    for points in contours:
        pts = [(round((ADVANCE - SIZE) / 2 + x * k), round(MIDDLE + SIZE / 2 - y * k)) for x, y in points]
        pts = [p for i, p in enumerate(pts) if p != pts[i - 1]]
        if len(pts) < 3 or area(pts) == 0:
            continue
        if area(pts) > 0:
            pts.reverse()
        pen.moveTo(pts[0])
        for p in pts[1:]:
            pen.lineTo(p)
        pen.closePath()
    return pen.glyph()


def build(drawing):
    layers = drawing['layers']
    palette, colours = [], {}
    for layer in layers:
        c = layer['color'].lstrip('#')
        rgba = (int(c[0:2], 16) / 255, int(c[2:4], 16) / 255, int(c[4:6], 16) / 255, float(layer['alpha']))
        if rgba not in colours:
            colours[rgba] = len(palette)
            palette.append(rgba)
        layer['palette'] = colours[rgba]

    names = ['.notdef', 'mlotek'] + ['mlotek.%d' % i for i in range(len(layers))]
    glyphs = {'.notdef': TTGlyphPen(None).glyph(), 'mlotek': glyph(layers[0]['contours'], drawing['box'])}
    for i, layer in enumerate(layers):
        glyphs['mlotek.%d' % i] = glyph(layer['contours'], drawing['box'])

    fb = FontBuilder(EM, isTTF=True)
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap({drawing['codepoint']: 'mlotek'})
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics({name: (ADVANCE if name != '.notdef' else 500, 0) for name in names})
    fb.setupHorizontalHeader(ascent=950, descent=-250)
    fb.setupNameTable({'familyName': 'Hammer Mlotek', 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=950, sTypoDescender=-250, sTypoLineGap=0, usWinAscent=950, usWinDescent=250)
    fb.setupPost()
    fb.setupCOLR({'mlotek': [('mlotek.%d' % i, layer['palette']) for i, layer in enumerate(layers)]})
    fb.setupCPAL([palette])
    for name in names:  # left side bearings from the outlines
        g = fb.font['glyf'][name]
        g.recalcBounds(fb.font['glyf'])
        fb.font['hmtx'][name] = (fb.font['hmtx'][name][0], getattr(g, 'xMin', 0) or 0)
    fb.font.flavor = 'woff2'
    data = BytesIO()
    fb.font.save(data)
    return data.getvalue()


def main():
    text = subprocess.run(['node', os.path.join(HERE, 'gen-mlotek.js'), '--layers'], check=True, capture_output=True).stdout
    font = build(json.loads(text))
    TTFont(BytesIO(font))  # reads back
    lock = json.dumps({'drawing': hashlib.sha256(text).hexdigest(), 'font': hashlib.sha256(font).hexdigest()}, indent=2) + '\n'
    if '--check' in sys.argv:
        ok = os.path.exists(LOCK) and open(LOCK, encoding='utf-8').read() == lock and all(os.path.exists(p) and open(p, 'rb').read() == font for p in OUT)
        print('młotek: czcionka zgodna z rysunkiem' if ok else '✗ czcionka młotka jest inna niż rysunek – uruchom python3 scripts/gen-mlotek-font.py')
        sys.exit(0 if ok else 1)
    for p in OUT:
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, 'wb') as f:
            f.write(font)
        print('%s (%.1f KB)' % (os.path.relpath(p), len(font) / 1024))
    with open(LOCK, 'w', encoding='utf-8') as f:
        f.write(lock)


if __name__ == '__main__':
    main()
