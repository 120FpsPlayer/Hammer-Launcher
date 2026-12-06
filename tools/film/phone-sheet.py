"""The phone check: frames of the film as a tall phone shows them in TikTok – 100 px cut off each side, and the
app's interface drawn on top (search bar, the column of buttons on the right, the caption block, the tab bar).

    python3 phone-sheet.py out.jpg frame.jpg [frame.jpg …]      (frames 1080×1920; the sheet has one row)
The drawn interface is a neutral stand-in (shapes only) with the measures of the brief:
top 210 px, the right column below y ≈ 780, everything below y ≈ 1250.
"""
import re
import sys

from PIL import Image, ImageDraw, ImageFont

CUT = 100


def font(size, bold=True):
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',):
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            pass
    return ImageFont.load_default()


def phone(path):
    im = Image.open(path).convert('RGB').crop((CUT, 0, 1080 - CUT, 1920))
    ui = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ui)
    w = im.size[0]
    white = (255, 255, 255, 235)
    # top: status bar, the two tabs, search
    d.rectangle([0, 0, w, 210], fill=(0, 0, 0, 38))
    d.text((36, 26), '9:41', font=font(34), fill=white)
    d.text((w / 2 - 250, 112), 'Obserwowani', font=font(36, False), fill=(255, 255, 255, 170))
    d.text((w / 2 + 40, 112), 'Dla Ciebie', font=font(38), fill=white)
    d.rectangle([w / 2 + 80, 166, w / 2 + 200, 172], fill=white)
    d.ellipse([w - 110, 108, w - 66, 152], outline=white, width=6)
    d.line([w - 72, 148, w - 52, 168], fill=white, width=7)
    d.rectangle([0, 1250, w, 1760], fill=(0, 0, 0, 30))  # (drawn first: a later shape replaces what is under it)
    # right: avatar, like, comment, save, share, the sound disc
    x = w - 78
    d.ellipse([x - 52, 800, x + 52, 904], fill=(60, 60, 60, 235), outline=white, width=5)
    d.ellipse([x - 22, 884, x + 22, 928], fill=(254, 44, 85, 255))
    for i, label in enumerate(('24,1 tys.', '312', '1 902', '540')):
        cy = 1010 + i * 150
        d.ellipse([x - 44, cy - 44, x + 44, cy + 44], fill=(255, 255, 255, 228))
        d.text((x, cy + 62), label, font=font(26), fill=white, anchor='mm')
    d.ellipse([x - 48, 1600, x + 48, 1696], fill=(30, 30, 30, 240), outline=(120, 120, 120, 255), width=10)
    # bottom: name, caption, sound, the tab bar
    d.text((34, 1500), '@hammerlauncher', font=font(40), fill=white)
    d.text((34, 1560), 'Start 6 grudnia. Dołącz do naszego Discorda –', font=font(32, False), fill=white)
    d.text((34, 1604), 'link na stronie w bio  #minecraft #launcher … więcej', font=font(32, False), fill=white)
    d.text((34, 1664), '♫  oryginalny dźwięk – hammerlauncher', font=font(30, False), fill=white)
    d.rectangle([0, 1760, w, 1920], fill=(0, 0, 0, 255))
    for i, label in enumerate(('Główna', 'Znajomi', '+', 'Skrzynka', 'Profil')):
        cx = w * (i + 0.5) / 5
        if label == '+':
            d.rounded_rectangle([cx - 62, 1790, cx + 62, 1862], radius=20, fill=white)
        else:
            d.ellipse([cx - 22, 1790, cx + 22, 1834], outline=white, width=5)
            d.text((cx, 1866), label, font=font(24, False), fill=white, anchor='mm')
    # the limits of the safe area, thin lines: nothing that matters may cross them
    d.line([0, 230, w, 230], fill=(0, 255, 160, 120), width=2)
    d.line([0, 1230, w, 1230], fill=(0, 255, 160, 120), width=2)
    d.line([950 - CUT, 780, 950 - CUT, 1230], fill=(0, 255, 160, 120), width=2)
    d.line([130 - CUT, 230, 130 - CUT, 1230], fill=(0, 255, 160, 120), width=2)
    out = Image.alpha_composite(im.convert('RGBA'), ui).convert('RGB')
    m = re.search(r'(\d+)\.(jpg|png)$', path)
    if m:
        n = int(m.group(1))
        dd = ImageDraw.Draw(out)
        dd.rectangle([0, 1920 - 44, 250, 1920], fill=(0, 0, 0))
        dd.text((10, 1920 - 40), f'{n / 60:.2f} s', font=font(32), fill=(255, 255, 0))
    return out


if __name__ == '__main__':
    out, files = sys.argv[1], sys.argv[2:]
    tiles = [phone(f) for f in files]
    tw, th = 440, 960
    sheet = Image.new('RGB', (len(tiles) * (tw + 12) + 12, th + 24), (24, 24, 24))
    for i, t in enumerate(tiles):
        sheet.paste(t.resize((tw, th), Image.LANCZOS), (12 + i * (tw + 12), 12))
    sheet.save(out, quality=90)
    print(out, sheet.size)
