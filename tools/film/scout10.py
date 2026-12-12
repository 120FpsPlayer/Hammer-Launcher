"""Scouting only: a map-coloured picture of a generated world, read straight from the region files (top block of
every column, coloured roughly like Minecraft's map colours, shaded by the height of the block north of it) – to pick
a seed and an area whose real Hammer Client world map will look good. Nothing of this goes into the film.

    python3 scout10.py <world folder> <x0> <z0> <x1> <z1> out.png
"""
import io
import struct
import sys
import zlib

import nbtlib
import numpy as np
from PIL import Image

C = {
    'grass': 0x7FB238, 'water': 0x4040FF, 'sand': 0xF7E9A3, 'stone': 0x707070, 'dirt': 0x976D4D, 'podzol': 0x815631,
    'plant': 0x007C00, 'snow': 0xFFFFFF, 'ice': 0xA0A0FF, 'wood': 0x8F7748, 'pink': 0xF27FA5, 'orange': 0xD87F33,
    'clay': 0xA4A8B8, 'terracotta': 0x985E43, 'tc_orange': 0xA05325, 'tc_red': 0x8E3C2E, 'tc_yellow': 0xBA8524,
    'tc_white': 0xD1B1A1, 'tc_brown': 0x4C3223, 'tc_lgray': 0x876B62, 'green': 0x667F33, 'purple': 0x7F3FB2,
    'cyan_tc': 0x575C5C, 'lava': 0xFF0000, 'quartz': 0xFFFCF5,
}


def color_of(name):
    n = name.split(':')[-1]
    if n in ('water', 'bubble_column', 'seagrass', 'tall_seagrass', 'kelp', 'kelp_plant'):
        return C['water']
    if n == 'cherry_leaves':
        return C['pink']
    if n.endswith('leaves'):
        return C['plant']
    if n in ('grass_block',):
        return C['grass']
    if n in ('sand', 'sandstone', 'smooth_sandstone', 'cut_sandstone'):
        return C['sand']
    if n in ('red_sand',):
        return C['orange']
    if n in ('snow', 'snow_block', 'powder_snow'):
        return C['snow']
    if n in ('ice', 'packed_ice', 'blue_ice'):
        return C['ice']
    if n in ('dirt', 'coarse_dirt', 'rooted_dirt', 'dirt_path', 'farmland'):
        return C['dirt']
    if n in ('podzol',) or n.startswith('spruce_'):
        return C['podzol']
    if n.endswith('_log') or n.endswith('_wood') or n.endswith('planks'):
        return C['wood']
    if n == 'clay':
        return C['clay']
    if n == 'terracotta':
        return C['terracotta']
    if n.endswith('terracotta'):
        for k in ('orange', 'red', 'yellow', 'white', 'brown'):
            if n.startswith(k):
                return C['tc_' + k]
        return C['tc_lgray']
    if n in ('moss_block', 'moss_carpet'):
        return C['green']
    if n == 'mycelium':
        return C['purple']
    if n in ('mud', 'mangrove_roots', 'muddy_mangrove_roots'):
        return C['cyan_tc']
    if n == 'calcite':
        return C['tc_white']
    if n == 'lava':
        return C['lava']
    if n in ('lily_pad', 'vine', 'cactus', 'melon', 'pumpkin', 'bamboo', 'sugar_cane', 'sweet_berry_bush', 'big_dripleaf'):
        return C['plant']
    return C['stone']


def chunk_nbt(f, cx, cz):
    f.seek(4 * ((cx & 31) + (cz & 31) * 32))
    off = struct.unpack('>I', f.read(4))[0]
    if off == 0:
        return None
    f.seek((off >> 8) * 4096)
    length, comp = struct.unpack('>IB', f.read(5))
    data = f.read(length - 1)
    raw = zlib.decompress(data) if comp == 2 else data
    return nbtlib.File.parse(io.BytesIO(raw))


def unpack(longs, bits, count):
    vpl = 64 // bits
    mask = (1 << bits) - 1
    a = np.array([int(v) & 0xFFFFFFFFFFFFFFFF for v in longs], dtype=np.uint64)
    out = np.zeros(len(a) * vpl, dtype=np.int64)
    for i in range(vpl):
        out[i::vpl] = ((a >> np.uint64(i * bits)) & np.uint64(mask)).astype(np.int64)
    return out[:count]


def area(world, x0, z0, x1, z1):
    W, H = x1 - x0, z1 - z0
    rgb = np.zeros((H, W), np.int64)
    hgt = np.zeros((H, W), np.int32)
    known = np.zeros((H, W), bool)
    files = {}
    for cz in range(z0 >> 4, ((z1 - 1) >> 4) + 1):
        for cx in range(x0 >> 4, ((x1 - 1) >> 4) + 1):
            rp = f'{world}/region/r.{cx >> 5}.{cz >> 5}.mca'
            if rp not in files:
                try:
                    files[rp] = open(rp, 'rb')
                except FileNotFoundError:
                    files[rp] = None
            if files[rp] is None:
                continue
            n = chunk_nbt(files[rp], cx, cz)
            if n is None or 'Heightmaps' not in n or 'MOTION_BLOCKING' not in n['Heightmaps'] or str(n.get('Status', '')) not in ('minecraft:full', 'full'):
                continue
            hm = unpack(n['Heightmaps']['MOTION_BLOCKING'], 9, 256) - 64 - 1  # y of the top block
            secs = {}
            for s in n['sections']:
                if 'block_states' in s:
                    secs[int(s['Y'])] = s['block_states']
            cols = np.zeros(256, np.int64)
            cache = {}
            for i in range(256):
                y = int(hm[i])
                bs = secs.get(y >> 4)
                if bs is None:
                    continue
                pal = bs['palette']
                if len(pal) == 1:
                    name = str(pal[0]['Name'])
                else:
                    if (y >> 4) not in cache:
                        cache[y >> 4] = unpack(bs['data'], max(4, (len(pal) - 1).bit_length()), 4096)
                    name = str(pal[int(cache[y >> 4][(y & 15) * 256 + i])]['Name'])
                cols[i] = color_of(name)
            for dz in range(16):
                z = cz * 16 + dz
                if not (z0 <= z < z1):
                    continue
                for dx in range(16):
                    x = cx * 16 + dx
                    if x0 <= x < x1:
                        rgb[z - z0, x - x0] = cols[dz * 16 + dx]
                        hgt[z - z0, x - x0] = hm[dz * 16 + dx]
                        known[z - z0, x - x0] = True
    return rgb, hgt, known


def picture(rgb, hgt, known):
    north = np.roll(hgt, 1, 0)
    north[0] = hgt[0]
    odd = (np.add.outer(np.arange(hgt.shape[0]), np.arange(hgt.shape[1])) & 1).astype(np.float32)
    d = (hgt - north) * 0.8 + (odd - 0.5) * 0.4
    shade = np.where(d > 0.6, 255, np.where(d < -0.6, 180, 220))
    water = rgb == C['water']
    shade = np.where(water, 220, shade)
    r = ((rgb >> 16) & 255) * shade // 255
    g = ((rgb >> 8) & 255) * shade // 255
    b = (rgb & 255) * shade // 255
    img = np.stack([r, g, b], -1).astype(np.uint8)
    img[~known] = (11, 9, 7)
    return Image.fromarray(img)


if __name__ == '__main__':
    world, x0, z0, x1, z1, out = sys.argv[1], *map(int, sys.argv[2:6]), sys.argv[6]
    rgb, hgt, known = area(world, x0, z0, x1, z1)
    picture(rgb, hgt, known).save(out)
    print('known', known.mean())
