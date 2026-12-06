"""Contact strip of a converted take:  python3 strip.py <take> <first> <step> <count> [scale]  → work/probe/strip-<take>.jpg"""
import sys
from PIL import Image, ImageDraw
take, first, step, count = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
w = int(sys.argv[5]) if len(sys.argv) > 5 else 200
h = w * 16 // 9
cols = min(count, 10)
rows = (count + cols - 1) // cols
s = Image.new('RGB', (cols * w, rows * h))
for i in range(count):
    n = first + i * step
    try:
        im = Image.open(f'takes/clips/{take}/{n:04d}.jpg').resize((w, h), Image.LANCZOS)
    except FileNotFoundError:
        break
    ImageDraw.Draw(im).text((4, 4), str(n), fill=(255, 255, 0))
    s.paste(im, ((i % cols) * w, (i // cols) * h))
s.save(f'work/probe/strip-{take}.jpg', quality=85)
