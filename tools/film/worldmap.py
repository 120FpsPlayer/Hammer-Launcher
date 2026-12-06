"""Height map of the generated film world, read straight from the region files (for planning flight paths).

    python3 worldmap.py <world folder> <x0> <z0> <x1> <z1> out.npy [out.png]
Writes the MOTION_BLOCKING heights (numpy int16, [z, x]) and a shaded picture (1 px = 1 block, north up).
"""
import io
import struct
import sys
import zlib

import nbtlib
import numpy as np
from PIL import Image


def chunk_nbt(region_path, cx, cz):
    with open(region_path, 'rb') as f:
        f.seek(4 * ((cx & 31) + (cz & 31) * 32))
        off = struct.unpack('>I', f.read(4))[0]
        if off == 0:
            return None
        f.seek((off >> 8) * 4096)
        length, comp = struct.unpack('>IB', f.read(5))
        data = f.read(length - 1)
    raw = zlib.decompress(data) if comp == 2 else data
    return nbtlib.File.parse(io.BytesIO(raw))


def heights(world, x0, z0, x1, z1):
    out = np.zeros((z1 - z0, x1 - x0), np.int16)
    for cz in range(z0 >> 4, ((z1 - 1) >> 4) + 1):
        for cx in range(x0 >> 4, ((x1 - 1) >> 4) + 1):
            try:
                n = chunk_nbt(f'{world}/region/r.{cx >> 5}.{cz >> 5}.mca', cx, cz)
            except FileNotFoundError:
                n = None
            if n is None or 'Heightmaps' not in n or 'MOTION_BLOCKING' not in n['Heightmaps']:
                continue
            longs = np.array(n['Heightmaps']['MOTION_BLOCKING'], dtype=np.int64).astype(np.uint64)
            vals = []
            for v in longs:  # 9 bits per value, 7 values per long (no spanning)
                for i in range(7):
                    vals.append(int((int(v) >> (9 * i)) & 511))
            h = np.array(vals[:256], np.int16).reshape(16, 16) - 64 - 1  # y of the top block
            for dz in range(16):
                z = cz * 16 + dz
                if not (z0 <= z < z1):
                    continue
                xs = cx * 16
                a, b = max(xs, x0), min(xs + 16, x1)
                if a < b:
                    out[z - z0, a - x0:b - x0] = h[dz, a - xs:b - xs]
    return out


if __name__ == '__main__':
    world, x0, z0, x1, z1, npy = sys.argv[1], *map(int, sys.argv[2:6]), sys.argv[6]
    h = heights(world, x0, z0, x1, z1)
    np.save(npy, h)
    print('min', h.min(), 'max', h.max())
    if len(sys.argv) > 7:
        f = h.astype(np.float32)
        shade = np.clip(128 + (np.roll(f, 1, 1) - np.roll(f, -1, 1)) * 14 + (np.roll(f, 1, 0) - f) * 8, 0, 255)
        base = np.clip((f - 55) * 2.6, 0, 255)
        img = np.stack([base * 0.6 + shade * 0.4] * 3, -1)
        img[h <= 62] = (40, 80, 200)
        Image.fromarray(img.astype(np.uint8)).resize(((x1 - x0) * 2, (z1 - z0) * 2), Image.NEAREST).save(sys.argv[7])
