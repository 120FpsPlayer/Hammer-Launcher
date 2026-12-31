"""From the raw renders (out/) to what the app carries (src/renderer/assets/bg): a soft glow round what shines, a little haze in the distance, WebP.

    python finish.py            (--draft: takes small renders too)
"""
import glob, os, sys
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
        if n.endswith('-depth') or (Image.open(f).size[0] < 1600 and '--draft' not in sys.argv): continue
        im = Image.open(f).convert('RGB'); a = bloom(im, .34, 1, .78); h, w, _ = a.shape
        far = 1 - np.asarray(Image.open(f[:-4] + '-depth.png').convert('L').resize((w, h), Image.BILINEAR), np.float32)[..., None] / 255
        a = a + (np.array([.86, .40, .20]) - a) * np.clip((far - .35) / .6, 0, 1) * (far < .97) * .30  # the air between us and the far hills
        a = a + rng.normal(0, .006, (h, w, 1))  # a little grain: no stripes in the dark
        Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(os.path.join(TO, 'bg', n + '.webp'), quality=92, method=6)
        d = Image.open(os.path.join(OUT, f'bg-{n}-depth.png')).convert('L').resize((480, 270), Image.LANCZOS).filter(ImageFilter.MaxFilter(11)).filter(ImageFilter.GaussianBlur(11))  # soft: a thin mast must not bend
        d.save(os.path.join(TO, 'bg', n + '-depth.webp'), lossless=True, method=6); print('bg', n)


if __name__ == '__main__':
    backgrounds()
