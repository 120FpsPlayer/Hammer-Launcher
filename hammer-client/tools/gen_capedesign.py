#!/usr/bin/env python3
"""The cape designer's building blocks (Kreator peleryny, Hammer+): patterns, emblems, trims and the colour swatches.

    python3 tools/gen_capedesign.py

A designed cape is not a picture: it is a short code – pattern, two colours, an emblem, its colour and a trim, e.g.
"stripes-1b2a4a-ffbd78-hammer-ffd166-gold" – and every Hammer Client draws the same pixels from it (the launcher's
js/capedesign.js and the mod's core/CapeDesign.java follow the same integer steps; a fixture of pixel hashes keeps them
equal). So other players see your design without any picture being uploaded. This writes the shared data:
    common/src/main/resources/assets/hammerclient/capedesign.json
    ../hammer-launcher/src/renderer/js/capedesign-data.js   (the same, for the launcher's renderer and main process)
The shop's server keeps its own lists of the ids (hammershop-bot/src/web/launcher.js – a test compares them).
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MOD = os.path.join(ROOT, 'common/src/main/resources/assets/hammerclient/capedesign.json')
LAUNCHER = os.path.join(ROOT, '..', 'hammer-launcher', 'src', 'renderer', 'js', 'capedesign-data.js')

# id: (Polish name, English name) – how each pattern is drawn is code (CapeDesign.java / capedesign.js), the order is the
# order of the designer's tiles.
PATTERNS = {
    'solid': ('Gładka', 'Plain'),
    'gradient': ('Przejście', 'Gradient'),
    'stripes': ('Paski', 'Stripes'),
    'vstripes': ('Pionowe paski', 'Vertical stripes'),
    'split': ('Pół na pół', 'Split'),
    'diagonal': ('Skosy', 'Diagonal'),
    'checker': ('Szachownica', 'Checker'),
    'chevron': ('Jodełka', 'Chevron'),
    'dots': ('Kropki', 'Dots'),
    'stars': ('Gwiazdy', 'Stars'),
}

# The emblems: masks 11 wide and 12 tall ('#' = filled). The shading (light top-left edges, dark bottom-right ones),
# the dark outline and the glow around it are drawn by the code, so a mask is all an emblem needs.
EMBLEMS = {
    'none': ('Bez znaku', 'No emblem', None),
    'hammer': ('Młotek', 'Hammer', [
        '.....#.....',
        '....###....',
        '...#####...',
        '....#####..',
        '.....#####.',
        '....#.###..',
        '...###.#...',
        '..###......',
        '.###.......',
        '###........',
        '.#.........',
        '...........',
    ]),
    'star': ('Gwiazda', 'Star', [
        '.....#.....',
        '....###....',
        '....###....',
        '...#####...',
        '###########',
        '.#########.',
        '..#######..',
        '...#####...',
        '..#######..',
        '..###.###..',
        '.###...###.',
        '.##.....##.',
    ]),
    'heart': ('Serce', 'Heart', [
        '...........',
        '.###...###.',
        '#####.#####',
        '###########',
        '###########',
        '###########',
        '.#########.',
        '..#######..',
        '...#####...',
        '....###....',
        '.....#.....',
        '...........',
    ]),
    'sword': ('Miecz', 'Sword', [
        '.........##',
        '........###',
        '.......###.',
        '......###..',
        '.....###...',
        '.#..###....',
        '..####.....',
        '..###......',
        '.#.##......',
        '##...#.....',
        '##.........',
        '...........',
    ]),
    'crown': ('Korona', 'Crown', [
        '...........',
        '...........',
        '#....#....#',
        '##..###..##',
        '###.###.###',
        '###########',
        '###########',
        '###########',
        '###########',
        '###########',
        '...........',
        '...........',
    ]),
    'diamond': ('Diament', 'Diamond', [
        '...........',
        '..#######..',
        '.#########.',
        '###########',
        '###########',
        '.#########.',
        '..#######..',
        '...#####...',
        '....###....',
        '.....#.....',
        '...........',
        '...........',
    ]),
    'bolt': ('Piorun', 'Bolt', [
        '......####.',
        '.....####..',
        '....####...',
        '...####....',
        '..########.',
        '.########..',
        '......###..',
        '.....###...',
        '....###....',
        '....##.....',
        '...##......',
        '...#.......',
    ]),
    'skull': ('Czaszka', 'Skull', [
        '...........',
        '..#######..',
        '.#########.',
        '###########',
        '###..#..###',
        '###..#..###',
        '###########',
        '.####.####.',
        '..#######..',
        '..#.#.#.#..',
        '..#######..',
        '...........',
    ]),
    'flame': ('Płomień', 'Flame', [
        '.....#.....',
        '....##.....',
        '....###....',
        '...####.#..',
        '..#######..',
        '..########.',
        '.#########.',
        '.####.####.',
        '.###...###.',
        '.###...###.',
        '..###.###..',
        '...#####...',
    ]),
    'moon': ('Księżyc', 'Moon', [
        '....#####..',
        '..#####....',
        '.####......',
        '.###.......',
        '####.......',
        '###........',
        '###........',
        '####.......',
        '.###.......',
        '.####......',
        '..#####....',
        '....#####..',
    ]),
}

# id: (Polish name, English name, colour or None = the design's second colour; 'none' draws no trim)
TRIMS = {
    'none': ('Bez obszycia', 'No trim', None),
    'gold': ('Złote', 'Gold', [255, 196, 0]),
    'silver': ('Srebrne', 'Silver', [214, 224, 236]),
    'accent': ('W drugim kolorze', 'Second colour', None),
    'dark': ('Ciemne', 'Dark', [22, 16, 12]),
}

# The designer's colour swatches (any colour can be typed in too).
SWATCHES = [
    '16110c', '2a2a33', 'f2ece4', 'ff9f43', 'ffd166', 'f5c542',
    'e0402f', '9b1d2a', 'ff6fae', '8e44ff', '3b1f7a', '1b2a4a',
    '2f7de0', '5ad1ff', '23a85e', '9be564',
]

# The design a new player starts from.
DEFAULT = 'gradient-1b2a4a-ff9f43-hammer-ffd166-gold'


def check():
    for eid, (_, _, mask) in EMBLEMS.items():
        if mask is None:
            continue
        assert len(mask) == 12 and all(len(row) == 11 and set(row) <= {'.', '#'} for row in mask), eid
    assert all(len(s) == 6 and int(s, 16) >= 0 for s in SWATCHES)


def data():
    return {
        'width': 128, 'height': 64,
        'patterns': [{'id': pid, 'name': pl, 'nameEn': en} for pid, (pl, en) in PATTERNS.items()],
        'emblems': [{'id': eid, 'name': pl, 'nameEn': en, **({'mask': mask} if mask else {})} for eid, (pl, en, mask) in EMBLEMS.items()],
        'trims': [{'id': tid, 'name': pl, 'nameEn': en, **({'color': rgb} if rgb else {})} for tid, (pl, en, rgb) in TRIMS.items()],
        'swatches': SWATCHES,
        'default': DEFAULT,
    }


def main():
    check()
    d = data()
    with open(MOD, 'w', encoding='utf-8') as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
        f.write('\n')
    with open(LAUNCHER, 'w', encoding='utf-8') as f:
        f.write("'use strict';\n/* Generated by hammer-client/tools/gen_capedesign.py – the cape designer's patterns, emblems, trims and swatches. Do not edit by hand. */\n")
        f.write('(function (data) {\n')
        f.write("  if (typeof module === 'object' && module.exports) module.exports = data;\n")
        f.write("  if (typeof window === 'object') window.HS_CAPE_DESIGN_DATA = data;\n")
        f.write('})(' + json.dumps(d, ensure_ascii=False, separators=(',', ':')) + ');\n')
    print(f'{len(PATTERNS)} patterns, {len(EMBLEMS) - 1} emblems, {len(TRIMS)} trims → mod and launcher')


if __name__ == '__main__':
    main()
