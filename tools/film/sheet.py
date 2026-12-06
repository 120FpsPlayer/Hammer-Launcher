"""Contact sheets of rendered frames.   python3 sheet.py out.jpg <cols> <tile width> frame.jpg [frame.jpg …]
Every tile gets its frame number and time in the corner."""
import os
import re
import sys

from PIL import Image, ImageDraw, ImageFont

out, cols, tw = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
files = sys.argv[4:]
th = round(tw * 1920 / 1080)
rows = (len(files) + cols - 1) // cols
sheet = Image.new('RGB', (cols * tw, rows * th), (20, 20, 20))
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', max(12, tw // 14))
except OSError:
    font = ImageFont.load_default()
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB').resize((tw, th), Image.LANCZOS)
    d = ImageDraw.Draw(im)
    m = re.search(r'(\d+)\.(jpg|png)$', f)
    if m:
        n = int(m.group(1))
        label = f'{n}  {n / 60:.2f}s'
        d.rectangle([0, 0, d.textlength(label, font=font) + 8, font.size + 6], fill=(0, 0, 0))
        d.text((4, 2), label, fill=(255, 255, 0), font=font)
    sheet.paste(im, ((i % cols) * tw, (i // cols) * th))
sheet.save(out, quality=88)
print(out, sheet.size)
