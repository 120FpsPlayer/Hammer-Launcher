"""The app's icon: a smooth hammer on a tile of Hammer's orange.   python appicon.py → out/app.png (512) and out/mark.png, the hammer alone for the title bar"""
import world
from world import *


def squircle(r, n=160, p=4.6):
    return [(r * abs(math.cos(a)) ** (2 / p) * (1 if math.cos(a) >= 0 else -1), r * abs(math.sin(a)) ** (2 / p) * (1 if math.sin(a) >= 0 else -1)) for a in (2 * math.pi * k / n for k in range(n))]


reset(120, True)
tile = outline([squircle(2.0)], .5, soft('tile', (.88, .185, .018), .62, .12), 'tile', .16, 8); tile.location = (0, .5, 0)
head = [box((1.9, .95, .92), (0, 0, .78), cream(), 'head', .24, 8), box((.34, 1.08, 1.06), (-.98, 0, .78), brass(), 'face', .15, 7), box((.34, 1.08, 1.06), (.98, 0, .78), brass(), 'face', .15, 7), box((.44, 1.05, 1.02), (0, 0, .78), brass(), 'collar', .1, 6)]
grip = [cyl(.19, 2.0, (0, 0, -.62), plum(), 'grip', 'Z', 64, .06), cyl(.27, .26, (0, 0, -1.62), brass(), 'pommel', 'Z', 64, .1)]
g = group(head + grip, 'mark'); g.location = (-.16, -.35, -.14); g.rotation_euler = (math.radians(4), math.radians(40), math.radians(-14)); g.scale = (.98, .98, .98)
area((-4, -6, 7), (0, 0, 0), 5, 430, (1, .93, .84)); area((5, -3, -1), (0, 0, 0), 3, 170, (1, .6, .35)); area((3, -9, -3), (0, 0, 0), 5, 70, (1, .9, .8))
bpy.context.scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.30, .16, .10, 1)
camera((0, -14, 0), (0, 0, 0), 122)
render('app', 512, 512)
tile.hide_render = True; g.scale = (1.25, 1.25, 1.25); g.location = (-.2, -.35, -.2)
render('mark', 256, 256)
