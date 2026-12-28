#!/usr/bin/env python3
"""Titles and graffiti for the website (Funkcje → Styl): web/public/assets/launcher/styl/ – the launcher's own pictures
(hammer-launcher/src/renderer/assets/titles, assets/sprays), made small, so what the site shows is what the game draws.

    python3 tools/render-styles.py      (needs Pillow; run it after gen_titles.py / gen_sprays.py)
"""
import glob
import os
import re

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', '..', 'hammer-launcher', 'src', 'renderer', 'assets')
OUT = os.path.join(HERE, '..', 'web', 'public', 'assets', 'launcher', 'styl')


def main():
    os.makedirs(OUT, exist_ok=True)
    total = 0
    of_a_season = lambda path: re.search(r'_s\d+[a-z]', os.path.basename(path))  # noqa: E731 – (they stand with the season's other things: render-things.js)
    for path in sorted(glob.glob(os.path.join(SRC, 'sprays', 'spray_*.png'))):
        if of_a_season(path):
            continue
        out = os.path.join(OUT, os.path.basename(path)[:-4] + '.webp')
        Image.open(path).convert('RGBA').resize((244, 244), Image.LANCZOS).save(out, quality=84, method=6)
        total += os.path.getsize(out)
    for path in sorted(glob.glob(os.path.join(SRC, 'titles', 'title_*.png'))):
        if path.endswith('-en.png'):
            continue  # the site is in Polish
        if os.path.basename(path) == 'title_ceo.png':
            continue  # one account's own title: the site shows what a player can have
        if of_a_season(path):
            continue
        out = os.path.join(OUT, os.path.basename(path)[:-4] + '.webp')
        Image.open(path).convert('RGBA').save(out, lossless=True, method=6)
        total += os.path.getsize(out)
    print(f'{len(os.listdir(OUT))} pictures, {total // 1024} KB')


if __name__ == '__main__':
    main()
