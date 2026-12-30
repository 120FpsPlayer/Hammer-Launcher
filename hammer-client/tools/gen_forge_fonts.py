#!/usr/bin/env python3
"""The letters of an engraving („Przekuwanie” → krój pisma): eight fonts beside our plain Montserrat, each with every Polish letter.

    python3 tools/gen_forge_fonts.py [--sheet out.png]     (from hammer-client/)

tools/fonts/forge/<id>.ttf → for the game an atlas like the UI font's (textures/font/forge_<id>.png + glyphs/forge_<id>.json), for the
launcher hammer-launcher/src/renderer/assets/fonts/forge-<id>.woff2 (family „Hammer Forge <id>”). All of them are drawn as tall as Montserrat:
a capital letter has the same height in every one, so a word keeps its place and its size when its letters change. How much bigger that makes
a font is printed – the launcher's table (js/forgecolor.js FONTS) holds those numbers.

The fonts are open ones (SIL Open Font License 1.1, tools/fonts/forge/OFL.txt names them and their authors); only the characters an engraving may have
are in the files here, under names of our own, as the licence asks.
"""
import json
import os
import sys

from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_assets as A  # noqa: E402

CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789ĄĆĘŁŃÓŚŹŻąćęłńóśźż -_!?'
IDS = ['pixel', 'gothic', 'comic', 'script', 'future', 'army', 'rock', 'glitch']
SIZE, ASCENT, DESCENT = 72, 70, 19  # as bold_72
LAUNCHER = os.path.join(os.path.dirname(A.ROOT), 'hammer-launcher/src/renderer/assets/fonts')
SRC = os.path.join(A.ROOT, 'tools/fonts/forge')


def cap(font):
    x0, y0, x1, y1 = font.getbbox('H', anchor='ls')
    return y1 - y0


def scale_of(fid, plain=cap(ImageFont.truetype(os.path.join(A.ROOT, 'tools/fonts/Montserrat_700Bold.ttf'), 1000))):
    return plain / cap(ImageFont.truetype(os.path.join(SRC, fid + '.ttf'), 1000))


def atlas(fid):
    font = ImageFont.truetype(os.path.join(SRC, fid + '.ttf'), SIZE * scale_of(fid))
    cells = {}
    for ch in CHARS:
        if ch == '?' and not A.has_glyph(font, ch):
            continue
        x0, y0, x1, y1 = font.getbbox(ch, anchor='ls')
        if x1 <= x0 or y1 <= y0:
            cells[ch] = (None, 0, 0, font.getlength(ch))
            continue
        im = Image.new('L', (int(x1 - x0) + 4, int(y1 - y0) + 4), 0)
        ImageDraw.Draw(im).text((2 - x0, 2 - y0), ch, font=font, fill=255, anchor='ls')
        cells[ch] = (im, x0 - 2, y0 - 2 + ASCENT, font.getlength(ch))
    order = sorted((c for c in cells if cells[c][0]), key=lambda c: -cells[c][0].height)
    for width, height in ((512, 256), (512, 512), (1024, 512), (1024, 1024)):
        pos, x, y, row = {}, A.PAD, A.PAD, 0
        for ch in order:
            im = cells[ch][0]
            if x + im.width + A.PAD > width:
                x, y, row = A.PAD, y + row + A.PAD, 0
            pos[ch] = (x, y)
            x, row = x + im.width + A.PAD, max(row, im.height)
        if y + row + A.PAD <= height:
            break
    alpha, meta = Image.new('L', (width, height), 0), {}
    for ch, (im, xo, yo, adv) in cells.items():
        if im is None:
            meta[str(ord(ch))] = [0, 0, 0, 0, 0, 0, round(adv, 2)]
            continue
        alpha.paste(im, pos[ch])
        meta[str(ord(ch))] = [*pos[ch], im.width, im.height, round(xo, 2), round(yo, 2), round(adv, 2)]
    out = Image.new('RGBA', (width, height), (255, 255, 255, 0))
    out.putalpha(alpha)
    base = 'forge_' + fid
    png = os.path.join(A.TEX, 'font', base + '.png')
    out.save(png, optimize=True)
    A.write_mcmeta(png)
    with open(os.path.join(A.FONT_DIR, base + '.json'), 'w', encoding='utf-8') as f:
        json.dump({'size': SIZE, 'ascent': ASCENT, 'descent': DESCENT, 'texW': width, 'texH': height, 'glyphs': meta}, f, separators=(',', ':'))
    return width, height, os.path.getsize(png)


def web(fid):
    f = TTFont(os.path.join(SRC, fid + '.ttf'))
    family = 'Hammer Forge ' + fid
    for rec in f['name'].names:
        if rec.nameID in (1, 4):
            rec.string = family
        elif rec.nameID == 6:
            rec.string = family.replace(' ', '')
    f.flavor = 'woff2'
    path = os.path.join(LAUNCHER, f'forge-{fid}.woff2')
    f.save(path)
    return os.path.getsize(path)


def main():
    for fid in IDS:
        print(fid, 'scale', round(scale_of(fid), 3), 'atlas', *atlas(fid), 'woff2', web(fid))
    if '--sheet' in sys.argv:
        im = Image.new('RGB', (1500, 90 * len(IDS)), '#221a16')
        d = ImageDraw.Draw(im)
        for i, fid in enumerate(IDS):
            d.text((20, 90 * i + 66), f'{fid}  Żółwik GG 120 PVP Ąćę-_!', font=ImageFont.truetype(os.path.join(SRC, fid + '.ttf'), 60 * scale_of(fid)), fill='#ffe9c8', anchor='ls')
        im.save(sys.argv[sys.argv.index('--sheet') + 1])


if __name__ == '__main__':
    main()
