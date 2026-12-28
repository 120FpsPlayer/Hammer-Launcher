#!/usr/bin/env python3
"""The capes' pictures for the website and the panel: web/public/assets/launcher/cape-<id>.png – the outer face of every
cape in the launcher (hammer-launcher/src/renderer/assets/capes), so what the site shows is what the game draws.

A still cape: 80×128. A moving one: its frames one under another, 60×96 each. The nine drawn earlier (40×64) stay as they
are unless --all. Run it after gen_capes.py / gen_capes2.py:  python3 tools/render-capes.py [--all]   (needs Pillow)
"""
import json
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', '..', 'hammer-launcher', 'src', 'renderer', 'assets', 'capes')
OUT = os.path.join(HERE, '..', 'web', 'public', 'assets', 'launcher')


def face(texture, size):
    """The outer face (10×16 texels from 1,1) of one 64×32 cape texture of any scale."""
    s = texture.width / 64
    return texture.crop((round(s), round(s), round(11 * s), round(17 * s))).resize(size, Image.LANCZOS)


def main():
    total = 0
    for cape in json.load(open(os.path.join(SRC, 'capes.json'), encoding='utf-8')):
        if cape.get('season'):
            continue  # a season's cape stands with the season's other things (tools/render-things.js)
        out = os.path.join(OUT, f"cape-{cape['id']}.png")
        if os.path.exists(out) and '--all' not in sys.argv:
            continue
        sheet = Image.open(os.path.join(SRC, f"{cape['id']}.png")).convert('RGB')
        n = cape.get('frames', 1)
        size = (60, 96) if n > 1 else (80, 128)
        height = sheet.height // n
        strip = Image.new('RGB', (size[0], size[1] * n))
        for i in range(n):
            strip.paste(face(sheet.crop((0, i * height, sheet.width, (i + 1) * height)), size), (0, i * size[1]))
        strip.quantize(96 if n > 1 else 192, method=Image.MEDIANCUT, dither=Image.NONE).save(out, optimize=True)
        total += os.path.getsize(out)
        print(f"{cape['id']}: {strip.size} {os.path.getsize(out) // 1024} KB")
    print(f'{total // 1024} KB')


main()
