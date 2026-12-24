"""contact sheet: python3 sheet16.py out.jpg cols width file…"""
import sys
from PIL import Image
o, c, w, fs = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4:]
ims = [Image.open(f).convert('RGB') for f in fs]; h = max(round(i.height * w / i.width) for i in ims); r = -(-len(ims) // c)
s = Image.new('RGB', (c * w, r * h))
for k, i in enumerate(ims): s.paste(i.resize((w, round(i.height * w / i.width))), (k % c * w, k // c * h))
s.save(o, quality=88)
