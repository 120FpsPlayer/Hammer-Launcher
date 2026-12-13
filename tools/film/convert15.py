"""TikTok #15: turns a slow-clock take (takes/raw/<take>.mkv: 12 grabs per real second with the game clock ×0.04 =
300 grabs per game second) into 60 fps frames → takes/clips/<name>/0001.jpg …

Every film frame is the average of N grabs (natural motion blur). N = 5 plays the take at its real speed; N may be
a fraction – the windows then overlap the grabs with weights – so a take can be played a little slower or faster and
an emote's own rhythm lands on the beat of the music (N = 300 / (frames per game second)):
    python3 convert15.py <take> [n=5] [name=<take>] [crop=x,y,w,h] [skip=<grabs>] [frames=<count>] [size=1080x1920]
`skip`: grabs left out at the start; `crop`: a part of the grab (then scaled to `size`).
"""
import os
import subprocess
import sys

import numpy as np
from PIL import Image

F = os.path.dirname(os.path.abspath(__file__))
take = sys.argv[1]
args = dict(a.split('=', 1) for a in sys.argv[2:])
n = float(args.get('n', 5))
name = args.get('name', take)
skip = float(args.get('skip', 0))
limit = int(args.get('frames', 0))
size = tuple(int(v) for v in args.get('size', '1080x1920').split('x'))   # 1080x2400: the whole window of a take
raw = os.path.join(F, 'takes', 'raw', f'{take}.mkv')
info = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', raw], capture_output=True, text=True).stdout.strip().split(',')
w, h = int(info[0]), int(info[1])
crop = [int(v) for v in args['crop'].split(',')] if 'crop' in args else [0, 0, w, h]
out = os.path.join(F, 'takes', 'clips', name)
os.makedirs(out, exist_ok=True)
for f in os.listdir(out):
    if f.endswith('.jpg'):
        os.remove(os.path.join(out, f))
vf = f'crop={crop[2]}:{crop[3]}:{crop[0]}:{crop[1]}'
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', raw, '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE, bufsize=1 << 24)
size_b = crop[2] * crop[3] * 3
acc = np.zeros((crop[3], crop[2], 3), np.float32)
weight = 0.0
k = 0          # the film frame being gathered: grabs [skip + k·n, skip + (k + 1)·n)
g = 0
written = 0
while True:
    buf = p.stdout.read(size_b)
    if len(buf) < size_b:
        break
    img = np.frombuffer(buf, np.uint8).reshape(crop[3], crop[2], 3)
    a, b = float(g), float(g + 1)          # this grab covers [g, g + 1) on the grab axis
    g += 1
    while True:
        lo, hi = skip + k * n, skip + (k + 1) * n
        ov = min(b, hi) - max(a, lo)
        if ov > 0:
            acc += img * np.float32(ov)
            weight += ov
        if b >= hi:                          # the frame is complete
            if weight > 0:
                im = Image.fromarray(np.clip(acc / weight + 0.5, 0, 255).astype(np.uint8))
                if im.size != size:
                    im = im.resize(size, Image.LANCZOS)
                written += 1
                im.save(os.path.join(out, f'{written:04d}.jpg'), quality=93, subsampling=0)
            acc[:] = 0
            weight = 0.0
            k += 1
            if limit and written >= limit:
                break
            continue
        break
    if limit and written >= limit:
        break
p.stdout.close()
p.kill()
print(f'{name}: {written} frames from {g} grabs (n = {n})')
os.makedirs(os.path.join(F, 'work', 'probe'), exist_ok=True)
files = sorted(f for f in os.listdir(out) if f.endswith('.jpg'))[::12][:48]
if files:
    th = round(216 * size[1] / size[0])
    sheet = Image.new('RGB', (12 * 216, 4 * th))
    for i, f in enumerate(files):
        sheet.paste(Image.open(os.path.join(out, f)).resize((216, th)), ((i % 12) * 216, (i // 12) * th))
    sheet.save(os.path.join(F, 'work', 'probe', f'sheet-{name}.jpg'), quality=85)
