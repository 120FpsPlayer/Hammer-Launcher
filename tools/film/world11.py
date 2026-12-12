"""Copies the generated world (work/server11/world) into the game instance as the singleplayer world „Film11”:
commands allowed, creative, no daylight / weather cycle, no mobs spawning, no command feedback in the chat.
    python3 world11.py <instance dir>"""
import os
import shutil
import sys

import nbtlib

F = os.path.dirname(os.path.abspath(__file__))
dst = os.path.join(sys.argv[1], 'saves', 'Film11')
if os.path.exists(dst):
    shutil.rmtree(dst)
shutil.copytree(os.path.join(F, 'work', 'server11', 'world'), dst, ignore=shutil.ignore_patterns('session.lock'))
f = nbtlib.load(os.path.join(dst, 'level.dat'))
d = f['Data']
d['allowCommands'] = nbtlib.Byte(1)
d['GameType'] = nbtlib.Int(1)
d['LevelName'] = nbtlib.String('Film11')
d['Difficulty'] = nbtlib.Byte(0)
rules = d['GameRules']
for k, v in {'doDaylightCycle': 'false', 'doWeatherCycle': 'false', 'doMobSpawning': 'false', 'sendCommandFeedback': 'false', 'doFireTick': 'false',
             'commandBlockOutput': 'false', 'doInsomnia': 'false', 'doPatrolSpawning': 'false', 'doTraderSpawning': 'false', 'logAdminCommands': 'false',
             'spectatorsGenerateChunks': 'false', 'announceAdvancements': 'false', 'showDeathMessages': 'false'}.items():
    rules[k] = nbtlib.String(v)
d['DayTime'] = nbtlib.Long(12000)
d['raining'] = nbtlib.Byte(0)
d['thundering'] = nbtlib.Byte(0)
d['clearWeatherTime'] = nbtlib.Int(999999)
f.save()
print('world →', dst)
