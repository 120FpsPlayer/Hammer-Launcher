"""What the monitor in the 3D room shows (1600×900, 30 a second): boot – the start of the computer; feed – the boring clips; site – the website;
game – the game.   python3 screens.py   (launcher: node ../rec-launcher22.js --wide) → work/story/screens/<name>/0001.jpg …"""
import os, glob, json
from PIL import Image, ImageDraw, ImageFont, ImageFilter
F = os.path.dirname(os.path.abspath(__file__)); W = os.path.join(F, '..', 'work', 'story'); UI = os.path.join(W, 'ui'); S = (1600, 900); LOGO = Image.open(f'{UI}/logo.png').convert('RGBA')
FONT = lambda n, w=800: ImageFont.truetype(next(p for p in (f'/tmp/claude-0/t2/Montserrat-{w}.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf') if os.path.exists(p)), n)
def out(name): d = os.path.join(W, 'screens', name); os.makedirs(d, exist_ok=True); [os.remove(p) for p in glob.glob(f'{d}/*.jpg')]; return lambda im, n: im.convert('RGB').save(f'{d}/{n:04d}.jpg', quality=93)
def rounded(im, r): m = Image.new('L', im.size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, im.width - 1, im.height - 1), r, 255); im.putalpha(m); return im
def boot():
    save = out('boot'); wall = Image.open(sorted(glob.glob(os.path.join(W, 'screens', 'launcher', '*.jpg')))[0]).resize(S).filter(ImageFilter.GaussianBlur(14)); wall = Image.eval(wall, lambda v: int(v * .72)); d = ImageDraw.Draw(wall); d.rectangle((0, 846, 1600, 900), fill=(20, 14, 12)); d.text((800, 330), '19:42', font=FONT(150), fill='white', anchor='mm')
    for i in range(5): d.rounded_rectangle((650 + i * 62, 854, 690 + i * 62, 892), 9, fill=[(255, 138, 42), (90, 160, 255), (120, 220, 140), (240, 90, 120), (200, 200, 210)][i])
    for n in range(1, 61):
        if n < 52: im = Image.new('RGB', S, (5, 4, 6)); k = min(1, max(0, (n - 38) / 6)); z = int(230 * (.8 + .2 * k)); im.paste(LOGO.resize((z, z)), (800 - z // 2, 400 - z // 2), LOGO.resize((z, z))); ImageDraw.Draw(im).arc((770, 600, 830, 660), n * 26, n * 26 + 250, fill=(255, 170, 80), width=7)
        else: im = wall
        save(im, n)
def feed():
    save = out('feed'); h = 846; w = int(h * 9 / 16); x = 800 - w // 2; c = {k: Image.open(f'{UI}/{k}.jpg').resize((w, h), 1) for k in 'abc'}; L = ['c', 'b', 'a']
    for n in range(1, 61):
        im = Image.new('RGB', S, (17, 17, 19)); d = ImageDraw.Draw(im); [d.rounded_rectangle((60, 90 + i * 74, 60 + (250, 200, 230, 180, 210)[i], 126 + i * 74), 12, fill=(44, 44, 50) if i else (255, 138, 42)) for i in range(5)]
        e = lambda s: 1 - (1 - min(1, max(0, (n - s) / 7))) ** 3; pos = e(11) + e(25)
        for i, k in enumerate(L): y = int(27 + (i - pos) * (h + 30)); (y < 900 and y > -h) and im.paste(rounded(c[k].convert('RGBA'), 22), (x, y), rounded(c[k].convert('RGBA'), 22))
        for i in range(5): d.ellipse((x + w + 34, 330 + i * 92, x + w + 102, 398 + i * 92), fill=(60, 60, 66) if i else (150, 150, 156))
        save(im, n)
def site():
    save = out('site'); im = Image.open(f'{UI}/site-wide.jpg').resize(S, 1); [save(im, n) for n in range(1, 61)]
def game():
    save = out('game'); fs = sorted(glob.glob(os.path.join(F, '..', 'takes', 'clips', 'sky_retro', '*.jpg')))
    for n in range(1, 101): im = Image.open(fs[min(len(fs) - 1, n % (2 * len(fs) - 2) if n % (2 * len(fs) - 2) < len(fs) else 2 * len(fs) - 2 - n % (2 * len(fs) - 2))]); save(im.crop((0, 860, 1080, 860 + 608)).resize(S, 1), n)
import sys
for k in sys.argv[1:] or ('boot', 'feed', 'site', 'game'): globals()[k](); print(k)
