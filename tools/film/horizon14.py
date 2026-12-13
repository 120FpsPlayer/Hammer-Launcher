"""Scouting: the skyline seen from a camera place – for every yaw the highest elevation angle of the terrain (degrees)
and how far that point is, read from the height map of scout14.py.   python3 horizon14.py x z [eye height above ground | y=<abs>]"""
import sys, math, numpy as np
H = np.load(sys.argv[1]); X0, Z0 = 0, -900
def ground(x, z):
    xi, zi = int(round(x)) - X0, int(round(z)) - Z0
    if 0 <= zi < H.shape[0] and 0 <= xi < H.shape[1]: return H[zi, xi]
    return None
def skyline(x, z, ey, yaws, maxd=420):
    out = []
    for yaw in yaws:
        a = math.radians(yaw); dx, dz = -math.sin(a), math.cos(a)
        best, bd = -90, 0
        d = 6
        while d < maxd:
            g = ground(x + dx * d, z + dz * d)
            if g is None: break
            el = math.degrees(math.atan2(g + 1 - ey, d))
            if el > best: best, bd = el, d
            d += 2
        out.append((yaw, best, bd))
    return out
if __name__ == '__main__':
    x, z = float(sys.argv[2]), float(sys.argv[3])
    g = ground(x, z)
    arg = sys.argv[4] if len(sys.argv) > 4 else '2'
    ey = float(arg[2:]) if arg.startswith('y=') else g + float(arg)
    print(f'ground {g}, eye {ey}')
    for yaw, el, d in skyline(x, z, ey, range(-180, 180, 10)):
        print(f'yaw {yaw:5d}  el {el:6.1f}  at {d:4d}  ' + '#' * max(0, int(el * 2)))
