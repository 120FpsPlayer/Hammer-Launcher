"""From the raw renders (out/) to what the app carries (src/renderer/assets): a soft glow round what shines, the colours, WebP. And core.js:
where each of the 60 lamps stands in the picture, so the app can light as many of them as it wants.

    python finish.py
"""
import glob, json, math, os
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'out'); TO = os.path.join(HERE, '..', '..', 'src', 'renderer', 'assets')


def bloom(rgb, amount=.5, size=1.0, floor=.62):
    a = np.asarray(rgb, np.float32) / 255; h = a.shape[0]
    bright = np.clip((a.max(2, keepdims=True) - floor) / (1 - floor), 0, 1) * a
    im = Image.fromarray((np.clip(bright, 0, 1) * 255).astype(np.uint8)); add = 0
    for r, k in ((.006, .5), (.02, .35), (.06, .3)): add = add + np.asarray(im.filter(ImageFilter.GaussianBlur(h * r * size)), np.float32) / 255 * k
    return 1 - (1 - a) * (1 - np.clip(add * amount * 2, 0, 1) * np.array([1, .8, .6]))


def backgrounds():
    rng = np.random.default_rng(3)
    for f in sorted(glob.glob(os.path.join(OUT, 'bg-*.png'))):
        n = os.path.basename(f)[3:-4]
        if n.endswith('-depth') or (Image.open(f).size[0] < 1600 and '--draft' not in os.sys.argv): continue
        im = Image.open(f).convert('RGB'); a = bloom(im); h, w, _ = a.shape
        a = a + rng.normal(0, .006, (h, w, 1))  # a little grain: no stripes in the dark
        Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(os.path.join(TO, 'bg', n + '.webp'), quality=84, method=6)
        d = Image.open(os.path.join(OUT, f'bg-{n}-depth.png')).convert('L').resize((480, 270), Image.LANCZOS).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(3))
        d.save(os.path.join(TO, 'bg', n + '-depth.webp'), quality=90, method=6); print('bg', n)


def alpha(im, q, to, size=None):
    if size: im = im.resize(size, Image.LANCZOS)
    im.save(to, quality=q, alpha_quality=95, method=6)


def core():
    for s in ('hot', 'cold'):
        f = os.path.join(OUT, f'core-housing-{s}.png')
        if os.path.exists(f): alpha(Image.open(f), 90, os.path.join(TO, 'core', f'housing-{s}.webp')); print('housing', s)
    fr = sorted(glob.glob(os.path.join(OUT, 'rotor-hot-*.png')))
    if fr:
        x0, y0, x1, y1 = 999, 999, 0, 0
        for f in fr: b = Image.open(f).getbbox(); x0, y0, x1, y1 = min(x0, b[0]), min(y0, b[1]), max(x1, b[2]), max(y1, b[3])
        for i, f in enumerate(fr): alpha(Image.open(f).crop((x0, y0, x1, y1)), 86, os.path.join(TO, 'core', f'rotor-{i:02d}.webp'))
        print('rotor', len(fr), (x0, y0, x1, y1))
    # the lamps' places: the camera of core.py, by hand
    cam = np.array([-3.6, -12.6, 2.1]); look = np.array([0, .1, 0]); f = look - cam; f /= np.linalg.norm(f)
    r = np.cross(f, [0, 0, 1]); r /= np.linalg.norm(r); u = np.cross(r, f)
    def px(p): v = np.array(p) - cam; z = v @ f; k = 58 / 36; return [round(float(500 + 1000 * k * (v @ r) / z), 1), round(float(500 - 1000 * k * (v @ u) / z), 1)]
    def at(rad, k): a = 2 * math.pi * k / 60; return px((rad * math.sin(a), -.06, rad * math.cos(a)))
    data = {'size': 1000, 'rotor': [x0, y0, x1, y1] if fr else None, 'frames': len(fr), 'blades': 24, 'inner': [at(2.72, k) for k in range(61)], 'outer': [at(3.75, k) for k in range(61)], 'center': px((0, 0, 0)), 'hub': [px((.95 * math.sin(k * math.pi / 12), -.3, .95 * math.cos(k * math.pi / 12))) for k in range(24)]}
    open(os.path.join(TO, 'core', 'core.js'), 'w').write("'use strict';\n\n// Made by tools/art/finish.py.\nwindow.HB_CORE = " + json.dumps(data) + ';\n')


def icons():
    n = 0
    for f in glob.glob(os.path.join(OUT, 'icon-*.png')): alpha(Image.open(f), 90, os.path.join(TO, 'icons', os.path.basename(f)[5:-4] + '.webp')); n += 1
    sw = sorted(glob.glob(os.path.join(OUT, 'switch-?.png')))
    if sw:
        w, h = Image.open(sw[0]).size; o = Image.new('RGBA', (w, h * len(sw)))
        for i, f in enumerate(sw): o.paste(Image.open(f), (0, i * h))
        alpha(o, 92, os.path.join(TO, 'switch', 'switch.webp'))
    print('icons', n, 'switch', len(sw))


if __name__ == '__main__':
    core(); icons(); backgrounds()
