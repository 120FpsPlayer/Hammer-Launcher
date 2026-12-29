#!/usr/bin/env python3
"""The website's pictures of Hammer Client in the game (hammerclient.com → Funkcje, the start page).

Real captures of a running game (Minecraft + Hammer Client started through the launcher's own services, 1366×768)
are cut and scaled into small WebP files: the ten world moods („Klimaty”), effects on a kill / a hit, the wardrobe
on a player, the glass panel, the HUD editor, „Kuźnia stylów”, the song on the screen and Hammer's own screens. Nothing is drawn
in: a picture is a crop of a capture. The one thing taken out are the version labels in the module panel's head and on
the menu (they would be stale with the next version).

    python3 site-pictures.py --shots <folder with the captures> [--only screens|style|potato] [--out ../../hammershop-bot/web/public/assets/launcher/gra]

The captures folder holds five sets (see SOURCES): effects and moods, the wardrobe, everything made of glass (the menu, the
screens, the panel, the HUD editor, „Kuźnia stylów”, the song), „Styl”, one place with and without Potato graphics; `--only
<set>` makes just one of the last three. No FPS number of these captures may land in a picture – the machine that made them
has no graphics card (software rendering); the crops below keep them out.

Needs Pillow (pip install Pillow).
"""
import argparse
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'hammershop-bot', 'web', 'public', 'assets', 'launcher', 'gra')

# name of the set → folder under --shots
SOURCES = {'fx': 'A1/shots', 'wardrobe': 'B/live/raw', 'screens': 'S/shots', 'style': 'styl', 'potato': 'potato'}

# Klimaty: (file on the site, capture) – every mood from the same spot, the hotbar cut off (the top 691 rows, 16:9)
MOODS = [
    ('off', '26.4.1-klimat-wylaczony'), ('noir', '26.4.1-klimat-noir'), ('violet', '26.4.1-klimat-fioletowa-noc'),
    ('inferno', '26.4.1-klimat-plonacy-swiat'), ('sakura', '26.4.1-klimat-sakura'), ('winter', '26.4.1-klimat-zimowa-cisza'),
    ('cyber', '26.4.1-klimat-cyber'), ('dream', '26.4.1-klimat-sen'), ('ocean', '26.4.1-klimat-glebia-oceanu'),
    ('golden', '26.4.1-klimat-zlota-godzina'), ('cosmos', '1.21.1-klimat-kosmos'),
]
MOOD_BOX = (69, 0, 1297, 691)

# Effects: (file, capture, box) → 640×400. The capture named „dusza” is the one that shows the deck of cards.
FX = [
    ('efekt-karty', '26.4.1-efekty-zabojstwa-dusza', (140, 20, 1164, 660)),
    ('efekt-monety', '26.4.1-efekty-zabojstwa-fontanna-monet', (250, 20, 1274, 660)),
    ('efekt-konfetti', '26.4.1-efekty-zabojstwa-konfetti', (171, 20, 1195, 660)),
    ('efekt-piorun', '26.4.1-efekty-zabojstwa-piorun', (171, 20, 1195, 660)),
    ('efekt-slad', '26.4.1-efekty-trafienia-krytyk', (171, 30, 1195, 670)),
    ('efekt-krag', '1.21.1-krag-skoku-magiczny-krag-aura', (363, 228, 1003, 628)),
    ('efekt-siatka', '26.4.1-klimat-cyber-siatka', (171, 20, 1195, 660)),
]

# The wardrobe on a player: (file, capture, box) → 340×360
LOOKS = [
    ('szafa-bluza', '26.4.1-wide-02-hoodie-front', None), ('szafa-garnitur', '26.4.1-wide-11-suit-front', None),
    ('szafa-kimono', '26.4.1-wide-15-kimono-front', None), ('szafa-skafander', '26.4.1-wide-16-space-front', None),
    ('szafa-puchowka', '26.4.1-wide-17-puffer-front', None), ('szafa-sweter', '26.4.1-wide-18-xmas-front', None),
    ('szafa-galaktyczne', '26.4.1-wide-33-galaxy-back', None), ('szafa-mechaniczne', '26.4.1-wide-32-mech-back', None),
]
LOOK_BOX = (483, 196, 883, 620)

# „Styl”: (file, capture, box, size). Entrances at dusk, shields held up, a pet dancing along.
STYLE = [
    *((f'wejscie-{n}', f'wejscie-{n}', (183, 8, 1183, 758), (640, 480)) for n in ('piorun', 'portal', 'ogien', 'lod', 'promien', 'cyfrowe')),
    *((f'tarcza-{s}', f'26.4.1-items-{s}-3-block-front', (563, 326, 803, 626), (288, 360))
      for s in ('hammer', 'fire', 'ice', 'neon', 'emerald', 'cosmic')),
    ('zwierzak-taniec', '26.4.1-p-09-along-4', (392, 250, 892, 625), (800, 600)),
]


# The glass client: (file, capture, box, size). The song's three looks are twice their usual size in the game.
GLASS = [
    ('ekran-swiaty', 'final-worlds', None, (1100, 618)), ('ekran-serwery', 'final-servers', None, (1100, 618)),
    ('ekran-ustawienia', 'final-options', None, (1100, 618)), ('ekran-ladowanie', 'final-loading', None, (1100, 618)),
    ('kuznia', 'forge', None, (1100, 618)), ('kuznia-swiat', 'forge-world', (0, 40, 1366, 686), (1100, 520)),
    ('slowa', 'song-words', None, (1100, 618)),
    ('muzyka-karta', 'song-card', (640, 4, 1366, 265), (540, 194)), ('muzyka-plyta', 'song-vinyl', (606, 4, 1366, 283), (540, 198)),
    ('muzyka-pasek', 'song-bar', (626, 2, 1366, 112), (540, 80)),
]
PANEL_VERSION = (164, 94, 234, 108)  # under „Hammer Mody” in the panel's head: painted over with the plain glass beside it


def webp(image, path, quality=80):
    image.save(path, 'WEBP', quality=quality, method=6)
    return f'{os.path.basename(path)} {os.path.getsize(path) // 1024 or 1} KB'


def cut(path, box, size):
    image = Image.open(path).convert('RGB')
    return (image.crop(box) if box else image).resize(size, Image.LANCZOS)


def cover(image, box, dx):
    """Paints a small label over with the same rows of the picture dx pixels further – plain background there."""
    x1, y1, x2, y2 = box
    image.paste(image.crop((x1 + dx, y1, x2 + dx, y2)), (x1, y1))


def screens(src, out):
    """The menu (also klient.webp / .jpg one folder up), Hammer's screens, the panel, the HUD editor, „Kuźnia stylów”, the song."""
    done = []
    menu = Image.open(os.path.join(src, 'final-menu.png')).convert('RGB')
    cover(menu, (1222, 217, 1280, 246), -70)  # the „v…” pill of „Co nowego”
    cover(menu, (0, 742, 260, 766), 300)  # „Hammer Client … · Minecraft …” in the corner
    menu = menu.resize((1100, 619), Image.LANCZOS)
    up = os.path.join(os.path.dirname(out('x')), '..')
    done.append(webp(menu, os.path.join(up, 'klient.webp'), 82))
    menu.save(os.path.join(up, 'klient.jpg'), 'JPEG', quality=84, optimize=True, progressive=True)
    for name, capture, box, size in GLASS:
        done.append(webp(cut(os.path.join(src, f'{capture}.png'), box, size), out(name), 82))
    for name, capture, box, size in [('szklo', 'glass-panel', None, (1100, 618)), ('wydajnosc', 'performance', (60, 28, 1290, 746), (1100, 642))]:
        panel = Image.open(os.path.join(src, f'{capture}.png')).convert('RGB')
        cover(panel, PANEL_VERSION, 76)
        done.append(webp((panel.crop(box) if box else panel).resize(size, Image.LANCZOS), out(name), 82))
    editor = Image.open(os.path.join(src, 'hud-editor.png')).convert('RGB')
    done.append(webp(editor.crop((0, 0, 1366, 582)).resize((1100, 469), Image.LANCZOS), out('hud-edytor'), 82))
    code = Image.open(os.path.join(src, 'hud-code.png')).convert('RGB')  # „Układ HUD na kod”: the editor's bar with the window under it
    done.append(webp(code.crop((322, 222, 1046, 531)).resize((900, 384), Image.LANCZOS), out('hud-kod'), 84))
    pause = Image.open(os.path.join(src, 'final-pause.png')).convert('RGB')
    cover(pause, (0, 742, 150, 766), 160)  # „Hammer Client …” in the corner
    done.append(webp(pause.resize((1100, 618), Image.LANCZOS), out('ekran-menu'), 82))
    return done


def style(src, out):
    """Entrances, shields, the dancing pet (Funkcje → „Styl”)."""
    return [webp(cut(os.path.join(src, f'{capture}.png'), box, size), out(name), 80) for name, capture, box, size in STYLE]


def potato(src, out):
    """One place, the left half with the usual textures and the right half with Potato graphics – the HUD (with its FPS) cut off."""
    box = (262, 150, 1257, 710)
    usual, flat = (Image.open(os.path.join(src, f'{n}.png')).convert('RGB').crop(box) for n in ('zwykla', 'potato'))
    middle = usual.width // 2
    usual.paste(flat.crop((middle, 0, flat.width, flat.height)), (middle, 0))
    usual.paste((255, 178, 84), (middle - 1, 0, middle + 2, usual.height))
    return [webp(usual.resize((1100, 619), Image.LANCZOS), out('potato-porownanie'), 80)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shots', required=True, help='the folder with the capture sets (A1/, B/, S/, styl/, potato/)')
    ap.add_argument('--only', choices=['screens', 'style', 'potato'], help='make only this set')
    ap.add_argument('--out', default=OUT)
    args = ap.parse_args()
    src = {k: os.path.join(args.shots, v) for k, v in SOURCES.items()}
    os.makedirs(args.out, exist_ok=True)
    out = lambda name: os.path.join(args.out, f'{name}.webp')
    done = []
    for name, make in (('screens', screens), ('style', style), ('potato', potato)):
        if args.only in (None, name):
            done += make(src[name], out)
    if args.only:
        print('\n'.join(done))
        return 0

    for mood, capture in MOODS:
        path = os.path.join(src['fx'], f'{capture}.png')
        done.append(webp(cut(path, MOOD_BOX, (960, 540)), out(f'klimat-{mood}'), 78))
        done.append(webp(cut(path, MOOD_BOX, (192, 108)), out(f'klimat-{mood}-s'), 72))
    for name, capture, box in FX:
        done.append(webp(cut(os.path.join(src['fx'], f'{capture}.png'), box, (640, 400)), out(name), 78))
    for name, capture, box in LOOKS:
        done.append(webp(cut(os.path.join(src['wardrobe'], f'{capture}.png'), box or LOOK_BOX, (340, 360)), out(name), 82))

    print('\n'.join(done))
    return 0


if __name__ == '__main__':
    sys.exit(main())
