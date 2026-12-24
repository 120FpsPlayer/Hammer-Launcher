"""TikTok #17 at normal speed: the arcade, the client's real panel (page „Efekty zabójstwa” with three picks) and places for „Klimaty”."""
import os, time
from mc16 import MC, FILM, NICK
mc = MC(slow=1); P = os.path.join(FILM, 'work', 'probe', 's17'); os.makedirs(P, exist_ok=True); os.makedirs(os.path.join(FILM, 'takes', 'panel'), exist_ok=True)
shot = lambda n: mc.shot(f'{P}/{n}.png')
AR = (760, 272, -392)
time.sleep(5)
mc.cmd('gamerule advance_time false', 'gamerule spawn_mobs false', 'gamerule mob_drops false', 'weather clear', f'gamemode creative {NICK}', f'advancement grant {NICK} everything', 'time set 18000', f'clear {NICK}', f'item replace entity {NICK} weapon.mainhand with minecraft:netherite_sword')
mc.cmd(f'tp {NICK} {AR[0] + .5} {AR[1]} {AR[2] + .5} 0 1'); time.sleep(4)
mc.remote('on killfx', 'set killfx kill_amount 1.5', 'on swordtrail')
for n, (k, kind) in enumerate([('bolt', 'zombie'), ('cards', 'skeleton'), ('hearts', 'creeper'), ('party', 'witch'), ('soul', 'drowned'), ('shock', 'husk'), ('pixels', 'zombified_piglin'), ('coins', 'pillager')]):
    mc.cmd('kill @e[type=!player]', f'execute positioned {AR[0]} {AR[1]} {AR[2]} run function film:arena{n}'); mc.remote(f'set killfx kill_style kill_{k}')
    mc.cmd(f'summon {kind} {AR[0] + .5} {AR[1]} {AR[2] + 3.85} {{NoAI:1b,Silent:1b,Health:1f,Rotation:[180f,0f]}}', f'tp @e[type={kind},limit=1] {AR[0] + .5} {AR[1]} {AR[2] + 3.85} 180 0', f'tp {NICK} {AR[0] + .5} {AR[1]} {AR[2] + .5} 0 1'); time.sleep(1.2)
    mc.click(); time.sleep(.12); shot(f'k{n}')
time.sleep(1)
for i, k in enumerate(['cards', 'bolt', 'hearts', 'coins']):
    mc.remote(f'set killfx kill_style kill_{k}'); mc.remote('panel killfx'); time.sleep(1.4); mc.shot(os.path.join(FILM, 'takes', 'panel', f'p{i}.png'))
mc.tap('esc'); time.sleep(.5); mc.tap('esc'); time.sleep(.6); mc.remote('close'); time.sleep(.5)
mc.remote('off killfx', 'off swordtrail'); mc.cmd('time set 5000', f'clear {NICK}', f'attribute {NICK} minecraft:camera_distance base set 5.5')
for n, (x, y, z, yaw) in enumerate([(980.5, 134, -279.5, -120), (980.5, 134, -279.5, 150), (720.5, 175, -259.5, -90), (900.5, 149, -499.5, 90), (607.5, 255, -391.5, 60)]):
    mc.cmd(f'tp {NICK} {x} {y} {z} {yaw} 4'); time.sleep(7); mc.remote(f'cam {yaw} 8', wait=1); shot(f'v{n}-off'); mc.remote('mood 5', wait=2.5); shot(f'v{n}-cyber'); mc.remote('mood -1', wait=1)
print('scout done')
