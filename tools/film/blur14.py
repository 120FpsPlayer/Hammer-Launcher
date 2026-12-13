"""TikTok #14: the panel take names a shader mod in its note line („Shadery … mają własne niebo”) – no other names in
the film, so that sentence is blurred in every frame of the take (the first sentence stays).
    python3 blur14.py [take=panel3]"""
import glob
import os
import sys

from PIL import Image, ImageFilter

F = os.path.dirname(os.path.abspath(__file__))
take = sys.argv[1] if len(sys.argv) > 1 else 'panel3'
BOX = (514, 789, 654, 813)
n = 0
for f in sorted(glob.glob(os.path.join(F, 'takes', 'clips', take, '*.jpg'))):
    im = Image.open(f).convert('RGB')
    part = im.crop(BOX).filter(ImageFilter.GaussianBlur(7))
    im.paste(part, BOX[:2])
    im.save(f, quality=95, subsampling=0)
    n += 1
print(take, n, 'frames blurred at', BOX)
