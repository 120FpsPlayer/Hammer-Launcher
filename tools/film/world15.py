"""The world of TikTok #15: a copy of film #11's generated world (seed 11122026, made by Mojang's server – gen11.sh)
as the singleplayer world „Film15”, plus a small data pack with the stage (work/datapack15 → saves/Film15/datapacks):
    /execute positioned <x> <y> <z> run function film15:stage      builds the wooden stage (floor level = y)
    python3 world15.py <instance dir> [pack]        pack = only write the data pack again (the world stays)
"""
import json
import os
import shutil
import sys

import nbtlib

F = os.path.dirname(os.path.abspath(__file__))
inst = sys.argv[1]
src = os.path.join(inst, 'saves', 'Film11')
dst = os.path.join(inst, 'saves', 'Film15')
if 'pack' not in sys.argv[2:]:
    if os.path.exists(dst):
        shutil.rmtree(dst)
    shutil.copytree(src, dst, ignore=shutil.ignore_patterns('session.lock', 'level.dat_old', 'icon.png'))
    f = nbtlib.load(os.path.join(dst, 'level.dat'))
    d = f['Data']
    d['LevelName'] = nbtlib.String('Film15')
    d['allowCommands'] = nbtlib.Byte(1)
    d['GameType'] = nbtlib.Int(1)
    rules = d['GameRules']
    for k, v in {'doDaylightCycle': 'false', 'doWeatherCycle': 'false', 'doMobSpawning': 'false', 'sendCommandFeedback': 'false',
                 'commandBlockOutput': 'false', 'logAdminCommands': 'false', 'announceAdvancements': 'false', 'showDeathMessages': 'false',
                 'doFireTick': 'false', 'doInsomnia': 'false', 'doPatrolSpawning': 'false', 'doTraderSpawning': 'false'}.items():
        rules[k] = nbtlib.String(v)
    d['raining'] = nbtlib.Byte(0)
    d['thundering'] = nbtlib.Byte(0)
    d['clearWeatherTime'] = nbtlib.Int(999999)
    f.save()

pack = os.path.join(dst, 'datapacks', 'film15')
fn = os.path.join(pack, 'data', 'film15', 'function')
if os.path.exists(pack):
    shutil.rmtree(pack)
os.makedirs(fn)
json.dump({'pack': {'pack_format': 81, 'supported_formats': {'min_inclusive': 48, 'max_inclusive': 120}, 'description': 'film15'}},
          open(os.path.join(pack, 'pack.mcmeta'), 'w'))
for name in os.listdir(os.path.join(F, 'datapack15')):
    shutil.copy(os.path.join(F, 'datapack15', name), os.path.join(fn, name))
print('world + data pack →', dst, sorted(os.listdir(fn)))
