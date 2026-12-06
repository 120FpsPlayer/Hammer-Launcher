"""The cover and its check sheet.
    python3 cover-check.py [name] [cover.png]
                                      defaults: hammer-launcher-tiktok-4 and work/cover.png (TikTok #4);
                                      TikTok #5: python3 cover-check.py hammer-launcher-tiktok-5 work/cover5.png
                                      work/cover.png → hammer-launcher-tiktok-4-okladka.jpg (quality 92, no metadata)
                                      and hammer-launcher-tiktok-4-okladka-kontrola.jpg:
    left: the profile grid – TikTok shows about the middle 3:4 of the cover (y 240–1680), here 360 px wide between
    two dummy tiles; right: the whole cover as a phone shows it, with the app's interface drawn on top."""
import importlib.util
import os
import sys

from PIL import Image, ImageDraw, ImageFont

F = os.path.dirname(os.path.abspath(__file__))
NAME = sys.argv[1] if len(sys.argv) > 1 else 'hammer-launcher-tiktok-4'
COVER = os.path.join(F, sys.argv[2]) if len(sys.argv) > 2 else os.path.join(F, 'work', 'cover.png')
spec = importlib.util.spec_from_file_location('phone_sheet', os.path.join(F, 'phone-sheet.py'))
ps = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ps)

cover = Image.open(COVER).convert('RGB')
assert cover.size == (1080, 1920)
out = os.path.join(F, f'{NAME}-okladka.jpg')
cover.save(out, quality=92, subsampling=0, optimize=True)

tile = cover.crop((0, 240, 1080, 1680)).resize((360, 480), Image.LANCZOS)


def dummy(shade):
    im = Image.new('RGB', (360, 480), shade)
    d = ImageDraw.Draw(im)
    for i in range(0, 480, 4):
        d.line([0, i, 360, i], fill=tuple(max(0, c - i // 16) for c in shade))
    d.text((180, 240), 'inne wideo', font=ps.font(26, False), fill=(150, 150, 150), anchor='mm')
    d.text((14, 446), '▷ 12,4 tys.', font=ps.font(22), fill=(230, 230, 230))
    return im


grid = Image.new('RGB', (360 * 3 + 8, 480 + 120), (18, 18, 18))
d = ImageDraw.Draw(grid)
d.text((12, 20), 'Siatka profilu – środek 3:4 okładki, 360 px', font=ps.font(26), fill=(255, 255, 255))
d.text((12, 58), 'ważne rzeczy: y 240–1680, x 90–990', font=ps.font(22, False), fill=(180, 180, 180))
grid.paste(dummy((52, 58, 70)), (0, 120))
grid.paste(tile, (364, 120))
ImageDraw.Draw(grid).text((364 + 14, 120 + 446), '▷ 0', font=ps.font(22), fill=(255, 255, 255))
grid.paste(dummy((70, 56, 52)), (728, 120))

# the cover with the borders of the grid crop and of the important area
marked = cover.copy()
md = ImageDraw.Draw(marked)
md.rectangle([0, 240, 1079, 1680], outline=(0, 255, 160), width=4)
md.rectangle([90, 240, 990, 1680], outline=(255, 220, 0), width=3)
phone = ps.phone(COVER)

h = 960
a = marked.resize((round(1080 * h / 1920), h), Image.LANCZOS)
b = phone.resize((round(phone.size[0] * h / 1920), h), Image.LANCZOS)
sheet = Image.new('RGB', (grid.size[0] + a.size[0] + b.size[0] + 48, h + 24), (18, 18, 18))
sheet.paste(grid, (12, 12 + (h - grid.size[1]) // 2))
sheet.paste(a, (grid.size[0] + 24, 12))
sheet.paste(b, (grid.size[0] + a.size[0] + 36, 12))
sheet.save(os.path.join(F, f'{NAME}-okladka-kontrola.jpg'), quality=90)
print(out, os.path.getsize(out) // 1024, 'KB')
