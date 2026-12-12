"""The game's settings for the takes of TikTok #11 (Hammer+ trails), written while the game is stopped.

    python3 cfg11.py <instance dir> [glint=RRGGBB|off] [fov=80]

options.txt: no HUD clutter (F1 hides it anyway), every particle on, fancy graphics, the sprint does not widen the
view (fovEffectScale 0: the field of view stays the same in every take), mouse sensitivity 0 % (0.0096° per pixel –
camera turns are exact), auto-jump on (the runs hop up single blocks by themselves), the enchantment glint moves 20×
slower than normal (glintSpeed 0.025): the takes are filmed with the world slowed 20× (/tick rate 1), and the glint
runs on the real clock – in the finished film it moves at its normal speed. Sound off (saves the machine's time).
hammerclient.json: one profile, no HUD module, Freelook on in „toggle” mode (left Alt once = the camera swings round
the player while they keep running; the chat can open without ending it), Kolor połysku (Hammer+) on with the colour
given (or off: the game's own purple), no FPS / RAM / ping module anywhere.
"""
import json
import os
import sys

inst = sys.argv[1]
args = dict(a.split('=', 1) for a in sys.argv[2:])
glint = args.get('glint', '38d8ff')
fov = float(args.get('fov', '80'))

opts = {
    'version': '4440', 'lang': 'pl_pl', 'onboardAccessibility': 'false', 'tutorialStep': 'none', 'skipMultiplayerWarning': 'true',
    'joinedFirstServer': 'true', 'pauseOnLostFocus': 'false', 'narrator': '0', 'guiScale': '2', 'fullscreen': 'false',
    'renderDistance': '8', 'simulationDistance': '5', 'maxFps': '260', 'enableVsync': 'false', 'graphicsMode': '1',
    'renderClouds': '"true"', 'particles': '0', 'entityShadows': 'true', 'ao': 'true', 'biomeBlendRadius': '2',
    'fov': f'{(fov - 70) / 40:.4f}', 'fovEffectScale': '0.0', 'screenEffectScale': '0.0', 'bobView': 'true', 'gamma': '0.6',
    'mouseSensitivity': '0.0', 'invertYMouse': 'false', 'autoJump': 'true', 'toggleSprint': 'false', 'toggleCrouch': 'false',
    'glintSpeed': '0.025', 'glintStrength': '1.0', 'mainHand': '"right"', 'showSubtitles': 'false', 'darkMojangStudiosBackground': 'false',
    'hideLightningFlashes': 'true', 'damageTiltStrength': '0.0', 'chatVisibility': '0', 'soundCategory_master': '0.0', 'mipmapLevels': '4',
    'entityDistanceScaling': '1.5', 'prioritizeChunkUpdates': '0', 'inactivityFpsLimit': '"minimized"', 'hideServerAddress': 'true',
    'reducedDebugInfo': 'true', 'operatorItemsTab': 'false',
}
path = os.path.join(inst, 'options.txt')
with open(path, 'w') as f:
    for k, v in opts.items():
        f.write(f'{k}:{v}\n')

off = {'enabled': False, 'x': -1.0, 'y': -1.0, 'values': {}}
m = {}
for name in ('fps', 'cps', 'ping', 'clock', 'fpsgraph', 'tps', 'memory', 'session', 'stopwatch', 'keystrokes', 'armor', 'potions', 'speed',
             'scoreboard', 'bossbar', 'minimap', 'coords', 'compass', 'direction', 'biome', 'chunkborders', 'autowalk', 'autosprint', 'motionblur',
             'itemphysics', 'streamer', 'crosshair', 'zoom', 'hitboxes', 'worldmap', 'breakreminder', 'mentions', 'sounds', 'oldanimations'):
    m[name] = dict(off)
m['freelook'] = {'enabled': True, 'x': -1.0, 'y': -1.0, 'values': {'key_mode': 'toggle'}}
m['glintcolor'] = {'enabled': glint != 'off', 'x': -1.0, 'y': -1.0, 'values': {'glint_color': (0xFF000000 | int(glint if glint != 'off' else '38d8ff', 16))}}
cfg = {'version': 2, 'customMenu': True, 'pauseButtons': True, 'animations': True, 'hudVisible': False, 'welcomed': True, 'accent': 'orange',
       'hudFont': 'minecraft', 'profile': 'default', 'profiles': {'default': {'name': 'Domyślny', 'modules': m, 'servers': []}},
       'hudScale': 1.0, 'hudStyle': 'classic', 'menuBackground': 'default', 'otherCapes': True, 'otherCosmetics': True, 'tutorialDone': True}
os.makedirs(os.path.join(inst, 'config'), exist_ok=True)
json.dump(cfg, open(os.path.join(inst, 'config', 'hammerclient.json'), 'w'), ensure_ascii=False, indent=1)
print('options + hammerclient.json →', inst, '| glint', glint, '| fov', fov)
