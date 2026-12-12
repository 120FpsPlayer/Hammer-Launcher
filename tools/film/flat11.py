"""Finds flat, open runways in the generated world (for the trail runs): reads the region files directly.

For every column: surface height, whether leaves or water are on top, the top block and the biome there. A runway is
a strip LEN blocks long to the east (+x) and WIDE blocks across where the surface varies by at most 1 block, with no
leaves, water or plants taller than a block. Prints the best ones per biome.
usage: python3 flat11.py [dimension folder, default work/server11/world]
"""
import collections
import glob
import io
import math
import os
import struct
import sys
import zlib

import nbtlib

WORLD = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work', 'server11', 'world')
LEN, WIDE = 26, 7
MINY = -64


def unpack(longs, bits, count):
    per = 64 // bits
    mask = (1 << bits) - 1
    out = []
    for v in longs:
        v = int(v) & 0xFFFFFFFFFFFFFFFF
        for i in range(per):
            out.append((v >> (i * bits)) & mask)
            if len(out) == count:
                return out
    return out


def chunks(path):
    data = open(path, 'rb').read()
    for i in range(1024):
        off = struct.unpack('>I', b'\0' + data[i * 4:i * 4 + 3])[0]
        if not off:
            continue
        p = off * 4096
        ln, comp = struct.unpack('>IB', data[p:p + 5])
        raw = data[p + 5:p + 4 + ln]
        if comp != 2:
            continue
        yield nbtlib.File.parse(io.BytesIO(zlib.decompress(raw)))


cols = {}
for path in glob.glob(os.path.join(WORLD, 'region', '*.mca')):
    for c in chunks(path):
        if str(c.get('Status', '')) not in ('minecraft:full', 'full'):
            continue
        cx, cz = int(c['xPos']), int(c['zPos'])
        hm = c['Heightmaps']
        h = {k: unpack(hm[k], 9, 256) for k in ('MOTION_BLOCKING', 'MOTION_BLOCKING_NO_LEAVES', 'OCEAN_FLOOR', 'WORLD_SURFACE') if k in hm}
        secs = {int(s['Y']): s for s in c['sections']}
        for z in range(16):
            for x in range(16):
                i = z * 16 + x
                top = h['OCEAN_FLOOR'][i] + MINY - 1          # y of the top solid block
                leaves = h['MOTION_BLOCKING'][i] != h['MOTION_BLOCKING_NO_LEAVES'][i]
                wet = h['MOTION_BLOCKING_NO_LEAVES'][i] != h['OCEAN_FLOOR'][i]          # a fluid on top
                plant = h['WORLD_SURFACE'][i] - h['OCEAN_FLOOR'][i]                      # grass / flowers on top
                s = secs.get(top >> 4)
                block = biome = '?'
                if s is not None and 'block_states' in s:
                    pal = s['block_states']['palette']
                    if len(pal) == 1:
                        block = str(pal[0]['Name'])
                    else:
                        bits = max(4, math.ceil(math.log2(len(pal))))
                        idx = unpack(s['block_states']['data'], bits, 4096)[(top & 15) * 256 + z * 16 + x]
                        block = str(pal[idx]['Name'])
                if s is not None and 'biomes' in s:
                    pal = s['biomes']['palette']
                    if len(pal) == 1:
                        biome = str(pal[0])
                    else:
                        bits = math.ceil(math.log2(len(pal)))
                        idx = unpack(s['biomes']['data'], bits, 64)[((top & 15) >> 2) * 16 + (z >> 2) * 4 + (x >> 2)]
                        biome = str(pal[idx])
                cols[(cx * 16 + x, cz * 16 + z)] = (top, leaves, wet, block.replace('minecraft:', ''), biome.replace('minecraft:', ''), plant)

print(len(cols), 'columns', file=sys.stderr)
OK = {'grass_block', 'snow_block', 'snow', 'podzol', 'dirt', 'coarse_dirt', 'sand', 'red_sand', 'terracotta', 'orange_terracotta',
      'stone', 'gravel', 'moss_block', 'mud', 'packed_ice', 'powder_snow', 'red_terracotta', 'white_terracotta', 'yellow_terracotta',
      'brown_terracotta', 'light_gray_terracotta'}
best = collections.defaultdict(list)
for (x, z), (top, *_r) in cols.items():
    if x % 2 or z % 2:
        continue
    hs, ok, bio, pl = [], True, collections.Counter(), 0
    for dx in range(LEN):
        for dz in range(-(WIDE // 2), WIDE // 2 + 1):
            c = cols.get((x + dx, z + dz))
            if not c or c[1] or c[2]:
                ok = False
                break
            if c[5] > 1:
                ok = False
                break
            hs.append(c[0])
            bio[c[4]] += 1
            pl += c[5]
        if not ok:
            break
    if not ok or max(hs) - min(hs) > 1:
        continue
    b = bio.most_common(1)[0][0]
    # how open is it around (the camera's side): the flat part beyond the strip
    best[b].append((x, z, min(hs), max(hs), cols[(x, z)][3], round(pl / len(hs), 2)))

for b, lst in sorted(best.items()):
    lst.sort(key=lambda r: (r[0], r[1]))
    print(f'{b}: {len(lst)} starts')
    seen = []
    for r in lst:
        if all(abs(r[0] - s[0]) > 20 or abs(r[1] - s[1]) > 20 for s in seen):
            seen.append(r)
    for r in seen[:8]:
        print('   x', r[0], 'z', r[1], 'y', r[2], '-', r[3], r[4], 'plants', r[5])
