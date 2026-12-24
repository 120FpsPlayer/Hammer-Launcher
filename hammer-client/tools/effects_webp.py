"""The launcher's „Efekty”: the strips of ./gradlew :common:effectPictures (common/build/effects/*.png) → WebP in
hammer-launcher/src/renderer/assets/effects, with pictures.json (frames, how long each is shown, the best one).
„Losowy” gets a strip of its own: three frames of every kill effect.   python3 tools/effects_webp.py"""
import json, os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'common', 'build', 'effects')
OUT = os.path.join(HERE, '..', '..', 'hammer-launcher', 'src', 'renderer', 'assets', 'effects')
KILLS = ['bolt', 'cards', 'hearts', 'party', 'soul', 'shock', 'pixels', 'coins']

pictures = json.load(open(os.path.join(SRC, 'pictures.json')))
strips = {k: Image.open(os.path.join(SRC, k + '.png')).convert('RGBA') for k in pictures}
size = next(iter(strips.values())).height
mix = Image.new('RGBA', (size * 24, size))
for i, k in enumerate(KILLS):
    best = pictures['kill_' + k]['best']
    for j in range(3):
        f = best - 2 + j * 2
        mix.paste(strips['kill_' + k].crop((f * size, 0, f * size + size, size)), ((i * 3 + j) * size, 0))
strips['kill_random'] = mix
pictures['kill_random'] = {'frames': 24, 'ms': 110, 'best': 4}
os.makedirs(OUT, exist_ok=True)
total = 0
for k, im in strips.items():
    f = os.path.join(OUT, k + '.webp')
    im.save(f, 'WEBP', quality=78, alpha_quality=80, method=6)
    total += os.path.getsize(f)
with open(os.path.join(OUT, 'pictures.json'), 'w') as o:
    o.write('{\n' + ',\n'.join('  %s: %s' % (json.dumps(k), json.dumps(pictures[k])) for k in sorted(pictures)) + '\n}\n')
print(len(strips), 'strips,', total // 1024, 'KB →', os.path.normpath(OUT))
