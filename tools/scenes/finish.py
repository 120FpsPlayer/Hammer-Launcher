"""
The last step: haze by distance, sun rays, bloom, embers, colours (grade.py) → the launcher's pictures and scenes.js.
python finish.py [names] [--draft folder]
"""
import json, os, sys
from PIL import Image
from grade import grade
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.environ.get('SCENES_OUT', os.path.join(HERE, 'out'))
TO = os.path.join(HERE, '..', '..', 'hammer-launcher', 'src', 'renderer', 'assets', 'scenes')
args = sys.argv[1:]
if '--draft' in args: i = args.index('--draft'); TO = args[i+1]; del args[i:i+2]
only = set(args)
os.makedirs(os.path.join(TO, 'isles'), exist_ok=True); info = {}
for f in sorted(os.listdir(OUT)):
    if not f.endswith('.json'): continue
    n = f[:-5]; k = json.load(open(os.path.join(OUT, f))); info[n] = {'light': k.pop('light'), 'figures': k.pop('figures')}
    if only and n not in only: continue
    o = dict(far=300., start=30, density=150., bloom=.36, rays=.28, sat=1.05, embers=70); o.update({a: b for a, b in k.items() if b is not None})
    if k.get('sun', 1) is None: o['sun'] = None
    grade(os.path.join(OUT, n), **o).resize((1920, 1080), Image.LANCZOS).save(os.path.join(TO, n+'.webp'), quality=80, method=6)
for f in sorted(os.listdir(os.path.join(OUT, 'isles'))) if os.path.isdir(os.path.join(OUT, 'isles')) else []:
    if not f.endswith('.png') or f.endswith('-dist.png') or (only and f[:-4] not in only): continue
    im = Image.open(os.path.join(OUT, 'isles', f)).convert('RGBA'); im.resize((900, 900), Image.LANCZOS).save(os.path.join(TO, 'isles', f[:-4]+'.webp'), quality=84, method=6)
if info: open(os.path.join(TO, 'scenes.js'), 'w').write("'use strict';\n\n// Made by tools/scenes/finish.py – where the player's figure stands in each picture (feet, height: shares of the picture; yaw: radians).\nwindow.HS_SCENES = "+json.dumps(info, indent=1, sort_keys=True)+';\n')
