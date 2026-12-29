"""The launcher's „Efekty” and „Wejście”: what the game's own code drew → WebP in hammer-launcher/src/renderer/assets.

  ./gradlew :common:effectPictures    common/build/effects/*.png   → assets/effects, with pictures.json (frames, how long each is
                                      shown, the best one, where the feet are). „Losowy” gets a strip of its own: three frames of every kill effect.
  ./gradlew :common:entrancePictures  common/build/entrances/*.png → assets/entrances, with figures.js

What is round the player („Energia”, the jump ring, every entrance) comes without a figure, as two layers – <id>-back and
<id>-front – and with where the feet are: the launcher puts the player's own skin between them (js/figurefx.js). The entrances
also in big, <id>-…-stage, for the live figure. The pictures with our robot (assets/entrances/<id>.png) are the website's
(hammershop-bot/tools/render-things.js); they are not in the installer (package.json).

  python3 tools/effects_webp.py [effects] [entrances]"""
import json, os, sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.join(HERE, '..', 'common', 'build')
ASSETS = os.path.join(HERE, '..', '..', 'hammer-launcher', 'src', 'renderer', 'assets')
KILLS = ['bolt', 'cards', 'hearts', 'party', 'soul', 'shock', 'pixels', 'coins']


def save(im, f, quality):
    im.save(f, 'WEBP', quality=quality, alpha_quality=80, method=6)
    return os.path.getsize(f)


def tidy(out, keep, ending='.webp'):
    """What an older run left behind goes."""
    for f in os.listdir(out):
        if f.endswith(ending) and f not in keep:
            os.remove(os.path.join(out, f))


def effects():
    src, out = os.path.join(BUILD, 'effects'), os.path.join(ASSETS, 'effects')
    pictures = json.load(open(os.path.join(src, 'pictures.json')))
    names = [n for k, p in pictures.items() for n in ([k + '-back', k + '-front'] if 'figure' in p else [k])]
    strips = {n: Image.open(os.path.join(src, n + '.png')).convert('RGBA') for n in names}
    size = next(iter(strips.values())).height
    mix = Image.new('RGBA', (size * 24, size))
    for i, k in enumerate(KILLS):
        best = pictures['kill_' + k]['best']
        for j in range(3):
            f = best - 2 + j * 2
            mix.paste(strips['kill_' + k].crop((f * size, 0, f * size + size, size)), ((i * 3 + j) * size, 0))
    strips['kill_random'] = mix
    pictures['kill_random'] = {'frames': 24, 'ms': 110, 'best': 4, 'feet': pictures['kill_cards']['feet']}
    os.makedirs(out, exist_ok=True)
    total = sum(save(im, os.path.join(out, n + '.webp'), 78) for n, im in strips.items())
    tidy(out, {n + '.webp' for n in strips})
    with open(os.path.join(out, 'pictures.json'), 'w') as o:
        o.write('{\n' + ',\n'.join('  %s: %s' % (json.dumps(k), json.dumps(pictures[k])) for k in sorted(pictures)) + '\n}\n')
    print(len(strips), 'strips,', total // 1024, 'KB →', os.path.normpath(out))


def entrances():
    src, out = os.path.join(BUILD, 'entrances'), os.path.join(ASSETS, 'entrances')
    figures = json.load(open(os.path.join(src, 'figures.json')))
    stage = figures.pop('stage')
    names = [k + side + big for k in figures for side in ('-back', '-front') for big in ('', '-stage')]
    total = 0
    for n in names:
        im = Image.open(os.path.join(src, n + '.png')).convert('RGBA')
        total += save(im, os.path.join(out, n + '.webp'), 72 if n.endswith('-stage') else 80)
    tidy(out, {n + '.webp' for n in names})
    with open(os.path.join(out, 'figures.js'), 'w', encoding='utf-8') as o:
        o.write("'use strict';\n\n// Made by hammer-client/tools/effects_webp.py – where the player's figure stands in the picture of each entrance (feet, height of the\n"
                '// body, a block: shares of the picture; pitch and yaw: radians) and in the big one round the live figure (blocks).\n')
        o.write('window.HS_ENTRANCES = {\n "stage": %s,\n "figures": {\n' % json.dumps(stage))
        o.write(',\n'.join('  %s: %s' % (json.dumps(k), json.dumps(figures[k])) for k in sorted(figures)) + '\n }\n};\n')
    print(len(names), 'layers,', total // 1024, 'KB →', os.path.normpath(out))


what = sys.argv[1:] or ['effects', 'entrances']
if 'effects' in what:
    effects()
if 'entrances' in what:
    entrances()
