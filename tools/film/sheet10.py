"""A quick contact sheet of rendered stills: python3 sheet10.py out.jpg f1.jpg f2.jpg … (each 360×640, 3 per row)."""
import sys
from PIL import Image, ImageDraw
out, files = sys.argv[1], sys.argv[2:]
cols = min(4, len(files))
rows = (len(files) + cols - 1) // cols
s = Image.new('RGB', (cols * 360, rows * 640), (0, 0, 0))
d = ImageDraw.Draw(s)
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB').resize((360, 640), Image.LANCZOS)
    s.paste(im, ((i % cols) * 360, (i // cols) * 640))
    d.text(((i % cols) * 360 + 6, (i // cols) * 640 + 4), f.split('/')[-1], fill=(255, 0, 255))
s.save(out, quality=88)
