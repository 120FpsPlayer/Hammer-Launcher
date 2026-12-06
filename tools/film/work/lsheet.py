"""Contact sheet of landscape launcher frames: python3 work/lsheet.py out.jpg cols tilew frame…"""
import sys, re
from PIL import Image, ImageDraw, ImageFont
out, cols, tw = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
files = sys.argv[4:]
first = Image.open(files[0])
th = round(tw * first.height / first.width)
rows = (len(files) + cols - 1) // cols
sheet = Image.new('RGB', (cols * tw, rows * th), (20, 20, 20))
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 18)
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB').resize((tw, th), Image.LANCZOS)
    d = ImageDraw.Draw(im)
    m = re.search(r'(\d+)\.(jpg|png)$', f)
    d.rectangle([0, 0, 70, 24], fill=(0, 0, 0)); d.text((4, 2), m.group(1) if m else '', fill=(255, 255, 0), font=font)
    sheet.paste(im, ((i % cols) * tw, (i // cols) * th))
sheet.save(out, quality=85)
