"""The game's settings for the takes of TikToks #16 (Wejście z efektem) and #17 (Efekty i klimaty), written while the game is stopped.

    python3 cfg16.py <instance dir> [fov=70] [rd=10] [gui=2]

options.txt: mouse sensitivity 0 % (0.0096° per pixel – camera turns are exact), no view bobbing, no chat, no sound.
hammerclient.json: one profile, no HUD module, Freelook as a toggle (left Alt), Wejście z efektem and Tytuły on, every
effect module off – the takes switch them on (FilmRemote).
"""
import json
import os
import sys

inst = sys.argv[1]
args = dict(a.split('=', 1) for a in sys.argv[2:])
fov = float(args.get('fov', '70'))
rd = args.get('rd', '10')

opts = {
    'version': '4671', 'lang': 'pl_pl', 'onboardAccessibility': 'false', 'tutorialStep': 'none', 'skipMultiplayerWarning': 'true',
    'joinedFirstServer': 'true', 'pauseOnLostFocus': 'false', 'narrator': '0', 'guiScale': args.get('gui', '2'), 'fullscreen': 'false',
    'renderDistance': rd, 'simulationDistance': '5', 'maxFps': '260', 'enableVsync': 'false', 'graphicsPreset': '"custom"',
    'renderClouds': f'"{args.get("clouds", "true")}"', 'cloudRange': '128', 'particles': '0', 'entityShadows': 'true', 'ao': 'true', 'biomeBlendRadius': '2',
    'fov': f'{(fov - 70) / 40:.4f}', 'fovEffectScale': '0.0', 'screenEffectScale': '0.0', 'bobView': 'false', 'gamma': '0.5',
    'mouseSensitivity': '0.0', 'invertYMouse': 'false', 'autoJump': 'false', 'toggleSprint': 'false', 'toggleCrouch': 'false',
    'mainHand': '"right"', 'showSubtitles': 'false', 'hideLightningFlashes': 'true', 'damageTiltStrength': '0.0', 'chatVisibility': '2',
    'soundCategory_master': '0.0', 'mipmapLevels': '4', 'entityDistanceScaling': '1.0', 'prioritizeChunkUpdates': '0',
    'inactivityFpsLimit': '"minimized"', 'hideServerAddress': 'true', 'reducedDebugInfo': 'true', 'operatorItemsTab': 'false',
    'chunkSectionFadeInTime': '0.0', 'vignette': 'true', 'weatherRadius': '10', 'cutoutLeaves': 'true', 'improvedTransparency': 'false',
    'realmsNotifications': 'false', 'autoSuggestions': 'false',
}
with open(os.path.join(inst, 'options.txt'), 'w') as f:
    for k, v in opts.items():
        f.write(f'{k}:{v}\n')

off = {'enabled': False, 'x': -1.0, 'y': -1.0, 'values': {}}
m = {}
for name in ('lowhealth', 'fpsgraph', 'keystrokes', 'minimap', 'xp', 'air', 'worldtime', 'weatherhud', 'players', 'helditem', 'rotation', 'portal', 'chunk',
             'attack', 'items', 'inventory', 'scoreboard', 'bossbar', 'title', 'actionbar', 'armor', 'compass', 'durability', 'target', 'fps', 'cps', 'ping',
             'coords', 'clock', 'server', 'memory', 'day', 'speed', 'combo', 'reach', 'saturation', 'stopwatch', 'tps', 'session', 'light', 'health', 'kills',
             'blockinfo', 'watermark', 'potions', 'breakreminder', 'overlays', 'crosshair', 'streamer', 'clouds', 'fog', 'raindrops', 'breath', 'footprints',
             'togglesprint', 'autosprint', 'autowalk', 'togglesneak', 'fullbright', 'nohurtcam', 'staticfov', 'timechanger', 'weather', 'landingwave',
             'ambience', 'blockanims', 'sounds', 'outline', 'hitcolor', 'hitboxes', 'chunkborders', 'oldanimations', 'glintcolor', 'motionblur',
             'itemphysics', 'hands', 'particles', 'backgroundfps', 'freelook', 'chat', 'waypoints', 'worldmap', 'tabping', 'tabbadge', 'itempreview'):
    m[name] = dict(off)
for name in ('killfx', 'hitfx', 'swordtrail', 'jumpring', 'dissolve', 'aura', 'neongrid', 'colorfilter', 'moods', 'skyfx', 'wetworld', 'reactions', 'nowplaying', 'lyrics', 'photo', 'graffiti'):
    m[name] = dict(off)
# (every module there is starts switched off, so nothing of the HUD gets into a picture while names and titles are shown)
for name in '''actionbar afk air ambience armor attack aura autosprint autowalk backgroundfps blockanims blockinfo blocklimit bossbar breakreminder breath calculator chat chunk chunkborders clock clouds colorfilter combo compass coords cps crosshair day deathpoint dissolve durability elytra emotes entitylimit entrance fog footprints fps fpsgraph freelook fullbright glintcolor graffiti hands health helditem hitboxes hitcolor hitfx inventory invfull itemphysics itempreview items jumpring keystrokes killfx kills lag landingwave light lowfood lowhealth lyrics memory menufps minimap moods motionblur namelimit neongrid noanimations nohurtcam nowplaying oldanimations outline overlays ownname packs particles pausemenu perfstats photo pickups ping pinggraph players portal potions raindrops reach reactions rotation saturation scoreboard server session sky skyfx sounds speed staticfov stopwatch streamer summary swordtrail tabbadge tabping target timechanger timer title titles todo togglesneak togglesprint tps turbo watermark waypoints weather weatherhud wetworld worldmap worldtime xp zoom'''.split():
    m[name] = dict(off)
m['freelook'] = {'enabled': True, 'x': -1.0, 'y': -1.0, 'values': {'key_mode': 'toggle'}}
m['entrance'] = {'enabled': True, 'x': -1.0, 'y': -1.0, 'values': {}}
m['titles'] = {'enabled': True, 'x': -1.0, 'y': -1.0, 'values': {}}
m['crosshair'] = dict(off)
cfg = {'version': 2, 'customMenu': True, 'pauseButtons': True, 'animations': args.get('anim', '1') == '1', 'hudVisible': True, 'welcomed': True, 'accent': 'orange',
       'hudFont': 'minecraft', 'profile': 'default', 'profiles': {'default': {'name': 'Domyślny', 'modules': m, 'servers': []}},
       'hudScale': 1.0, 'hudStyle': 'classic', 'menuBackground': 'default', 'otherCapes': True, 'otherCosmetics': True, 'tutorialDone': True, 'sprayKeyMoved': True}
os.makedirs(os.path.join(inst, 'config'), exist_ok=True)
json.dump(cfg, open(os.path.join(inst, 'config', 'hammerclient.json'), 'w'), ensure_ascii=False, indent=1)
print('options + hammerclient.json →', inst, '| fov', fov, '| rd', rd)
