"""The two places of TikToks #16 / #17, built in the game with commands (a data pack for the film's own world):
film:hub – a spawn above the clouds: a round floor with gold rings, pillars with fire, a gate the sunset stands in;
film:arena0 … arena8 – a dark arcade floor and a pixel wall with the picture of each kill effect.
    python3 gen_pack16.py            → datapack16/"""
import json, math, os
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'datapack16')
os.makedirs(R + '/data/film/function', exist_ok=True)
json.dump({'pack': {'pack_format': 94, 'min_format': [94, 0], 'max_format': [94, 99], 'description': 'film'}}, open(R + '/pack.mcmeta', 'w'))


def write(name, blocks, before=(), after=()):
    """blocks {(x, y, z): id} relative to where the function runs → as few fill commands as rows along x allow."""
    out = list(before)
    done = set()
    for (x, y, z) in sorted(blocks, key=lambda p: (p[1], p[2], p[0])):
        if (x, y, z) in done:
            continue
        b = blocks[(x, y, z)]
        e = x
        while blocks.get((e + 1, y, z)) == b and (e + 1, y, z) not in done:
            e += 1
        for i in range(x, e + 1):
            done.add((i, y, z))
        out.append(f'setblock ~{x} ~{y} ~{z} {b}' if e == x else f'fill ~{x} ~{y} ~{z} ~{e} ~{y} ~{z} {b}')
    out += after
    open(f'{R}/data/film/function/{name}.mcfunction', 'w').write('\n'.join(out) + '\n')
    print(name, len(blocks), 'blocks', len(out), 'commands')


# ───────────── the hub: the player stands on (0, 0, 0), y = −1 is the floor ─────────────
hub = {}
for x in range(-18, 19):
    for z in range(-18, 19):
        r = math.hypot(x, z)
        a = math.degrees(math.atan2(z, x)) % 45
        if r > 17.4:
            continue
        if r < 1.5: b = 'polished_deepslate'
        elif r < 2.5: b = 'gold_block'
        elif r < 5.6: b = 'deepslate_tiles' if (x + z) % 2 else 'polished_deepslate'
        elif r < 6.6: b = 'gilded_blackstone'
        elif r < 11.6: b = 'deepslate_tiles'
        elif r < 12.6: b = 'gold_block'
        elif r < 16.4: b = 'polished_blackstone_bricks'
        else: b = 'chiseled_polished_blackstone'
        off = min(a, 45 - a)
        if 7.4 < r < 11 and off * math.pi / 180 * r < 0.55: b = 'shroomlight'
        hub[(x, -1, z)] = b
        depth = int((17.4 - r) * 0.55 + (math.sin(x * 1.7) + math.cos(z * 2.1)) * 0.8)
        for d in range(2, 2 + max(0, depth)):
            hub[(x, -d, z)] = 'deepslate' if d > 3 else 'polished_blackstone_bricks'
# eight pillars with fire, not where the gate stands (west) nor before the camera (east)
for k in range(8):
    t = math.radians(22.5 + 45 * k)
    cx, cz = round(14.2 * math.cos(t)), round(14.2 * math.sin(t))
    for dx in (0, 1):
        for dz in (0, 1):
            for y in range(0, 6):
                hub[(cx + dx, y, cz + dz)] = 'gold_block' if y == 4 else 'polished_blackstone_bricks'
            hub[(cx + dx, 6, cz + dz)] = 'netherrack'
            hub[(cx + dx, 7, cz + dz)] = 'fire'
# the gate to the west: two pylons and a lintel with a gold line, the way through is 7 wide and 12 high
for z in range(-7, 8):
    for x in (-15, -14):
        for y in range(0, 17):
            side = abs(z)
            if side >= 5 and side <= 6 and y < 14: b = 'gold_block' if y in (3, 9) else 'polished_blackstone_bricks'
            elif side == 7 and y < 2: b = 'polished_blackstone'
            elif 12 <= y <= 13 and side < 5 and side >= 3 - (13 - y): b = 'polished_blackstone_bricks'
            elif y == 14: b = 'gold_block'
            elif y == 15 and side <= 6: b = 'polished_blackstone_bricks'
            elif y == 16 and side <= 3: b = 'chiseled_polished_blackstone'
            else: continue
            hub[(x, y, z)] = b
for z in (-3, 3):
    hub[(-14, 12, z)] = 'iron_chain[axis=y]'
    hub[(-14, 11, z)] = 'lantern[hanging=true]'
write('hub', hub, before=['fill ~-19 ~-14 ~-19 ~19 ~-2 ~19 air', 'fill ~-19 ~-1 ~-19 ~19 ~20 ~-1 air', 'fill ~-19 ~-1 ~0 ~19 ~20 ~19 air'],
      after=['fill ~-1 ~0 ~-1 ~1 ~2 ~1 light[level=15]', 'fill ~3 ~2 ~-3 ~5 ~3 ~3 light[level=15]', 'setblock ~7 ~4 ~3 light[level=14]', 'setblock ~7 ~4 ~-3 light[level=14]'])

# ───────────── the arcade: the player at (0, 0, 0) looks south (+z), the mob stands at z = 3, the wall at z = 23 ─────────────
ICONS = {
    'bolt': ('light_blue', """
.......###.
......###..
.....###...
....###....
...#######.
..#######..
.....###...
....###....
...###.....
..##.......
.#........."""),
    'cards': ('red', """
.#########.
.#ooooooo#.
.#o##o##o#.
.#o#####o#.
.#o#####o#.
.#oo###oo#.
.#ooo#ooo#.
.#ooooooo#.
.#o#ooo#o#.
.#ooooooo#.
.#########."""),
    'hearts': ('pink', """
..##...##..
.####.####.
###########
#oo########
#oo########
###########
.#########.
..#######..
...#####...
....###....
.....#....."""),
    'party': ('yellow', """
#..o...#..o
...#.o....#
o....#..o..
..##....#..
..###.o....
.##o##...#.
.##oo##....
##o###...o.
#####......
###....#...
#.....o...#"""),
    'soul': ('cyan', """
......#....
.....##....
....###..#.
...####.##.
..########.
.#########.
.##oo#oo##.
###oo#oo###
.#########.
..###o###..
....###...."""),
    'shock': ('orange', """
....###....
..##...##..
.#..###..#.
.#.#...#.#.
#.#..#..#.#
#.#.###.#.#
#.#..#..#.#
.#.#...#.#.
.#..###..#.
..##...##..
....###...."""),
    'pixels': ('lime', """
.########..
.########oo
.########oo
.########oo
.########..
...##......
...##......
...##......
...##......
...##......
...##......"""),
    'coins': ('yellow', """
...#####...
..#######..
.###ooo###.
###o###o###
###o#######
###o#######
###o#######
###o###o###
.###ooo###.
..#######..
...#####..."""),
    'none': ('magenta', """
...........
...........
...........
...........
...........
...........
...........
...........
...........
...........
..........."""),
}
GLASS = {'light_blue': 'white', 'red': 'white', 'pink': 'white', 'yellow': 'orange', 'cyan': 'black', 'orange': 'yellow', 'lime': 'white', 'magenta': 'white'}
for n, (name, (col, art)) in enumerate(ICONS.items()):
    a = {}
    for x in range(-11, 12):
        for z in range(-9, 24):
            line = x % 4 == 2 or z % 4 == 3
            a[(x, -1, z)] = f'{col}_concrete' if line else 'black_concrete'
            a[(x, -2, z)] = 'black_concrete'
    rows = art.strip('\n').split('\n')
    for y in range(0, 21):
        for x in range(-11, 12):
            b = 'black_concrete'
            i, j = 5 - x, 14 - y            # the picture is read from the north: its left is +x
            if 0 <= j < 11 and 0 <= i < 11:
                ch = rows[j][i]
                b = f'{col}_concrete' if ch == '#' else f'{GLASS[col]}_concrete' if ch == 'o' else 'black_concrete'
                if name == 'party' and ch in '#o':
                    b = ('yellow', 'magenta', 'cyan', 'lime', 'orange')[(i * 3 + j) % 5] + '_concrete'
            if abs(x) in (8, 11) or y in (0, 17, 20):
                b = f'{col}_concrete'
            a[(x, y, 23)] = b
            if b != 'black_concrete':
                a[(x, y, 22)] = 'light[level=15]'
    for x in range(-10, 11, 4):
        for z in range(-7, 22, 4):
            if (x, 1, z) not in ((0, 1, 0),):
                a[(x, 0, z)] = 'light[level=11]'
    for x in (-2, 0, 2):
        for z in (1, 3, 5):
            a[(x, 3, z)] = 'light[level=15]'
    write(f'arena{n}', a, before=['fill ~-11 ~-2 ~-9 ~11 ~20 ~23 air'])
