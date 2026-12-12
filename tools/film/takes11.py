"""The takes of one trail (one game session – the trail is read when the game starts):
  run-<trail>     the switch run: the same meadow at sunset, the same start, the same Freelook camera from the front
                  three-quarter, for every trail – the hook cuts between them on the beat as if the trail changed mid-run
  beauty-<trail>  the trail's own place (sunflowers, badlands, cherry grove, frozen lake, ice spikes), the camera
                  swinging from the side round to the front while the player sprints
  idle-<trail>    standing still on a frozen lake: the soft glow at the feet, the camera circling slowly
  glint-<trail>   the glint colour of this session on an armour stand in netherite (first person, no HUD)
All in slow motion (/tick rate 1, see mc11.py); times are game seconds.
usage: python3 takes11.py <trail> [take kinds: run beauty idle glint]
"""
import os
import sys
import time

from mc11 import MC

TRAIL = sys.argv[1]
KINDS = sys.argv[2:] or ['run', 'beauty', 'idle', 'glint']
mc = MC()
# runways from flat11.py (x, y of the top block, z): 26 blocks flat to the east
RUN = (420, 101, 372)                                   # meadow, sunset in the back (probe: meadowB)
IDLE = (-890, 62, -1634)                               # the frozen lake (probe: lake)
BEAUTY = {'sparkle': ((284, 86, 564), 12300), 'flame': ((-2248, 67, 3662), 12750), 'hearts': ((250, 102, 30), 12300),
          'snow': ((-890, 62, -1634), 12300), 'rainbow': ((-884, 69, -1660), 12300)}


def to(spot, time_of_day=12300, yaw=-90, wait=7):
    x, y, z = spot
    mc.cmd(f'time set {time_of_day}')
    mc.cmd(f'tp @s {x + 0.5} {y + 1} {z + 0.5} {yaw} 0')
    time.sleep(wait)


def freelook(yaw, pitch):
    mc.tap('alt')
    time.sleep(0.4)
    mc.turn(yaw, pitch, 0.5)
    time.sleep(0.8)


def freelook_off():
    mc.tap('alt')
    time.sleep(0.5)


def sprint_take(name, until, yaw_rate=None, pitch_rate=None):
    mc.rate(1)
    mc.record(name)
    mc.play(until, yaw_rate, pitch_rate, events=[(0.05, lambda: mc.down('ctrl')), (0.1, lambda: mc.down('w'))])
    mc.up('w', 'ctrl')
    mc.stop()
    mc.rate(20)
    time.sleep(1)


time.sleep(2)
mc.tap('f1')
mc.cmd('weather clear')
mc.cmd('gamemode creative')

if 'run' in KINDS:
    to(RUN)
    freelook(160, 15)
    sprint_take(f'run-{TRAIL}', 3.2, yaw_rate=lambda t: 3.0)
    freelook_off()

if 'beauty' in KINDS:
    spot, tod = BEAUTY[TRAIL]
    to(spot, tod)
    freelook(100, 12)
    # the camera swings from the side round to the front three-quarter (and a touch lower)
    sprint_take(f'beauty-{TRAIL}', 3.4, yaw_rate=lambda t: 22.0, pitch_rate=lambda t: 2.0)
    freelook_off()

if 'idle' in KINDS:
    to(IDLE)                                            # flat ice, nothing grows there to hide the feet
    # the third-person camera distance (1.21.6+): 2.2 = close; 4 (the default) keeps the feet higher on the screen
    mc.cmd(f"attribute @s minecraft:camera_distance base set {os.environ.get('IDLE_DIST', '2.2')}")
    # looking down steeper brings the feet up on the screen (above the caption of the app): IDLE_PITCH=58
    freelook(150, int(os.environ.get('IDLE_PITCH', '34')))
    mc.rate(1)
    mc.record(f'idle-{TRAIL}')
    mc.play(2.4, yaw_rate=lambda t: 14.0)
    mc.stop()
    mc.rate(20)
    freelook_off()
    mc.cmd('attribute @s minecraft:camera_distance base reset')

if 'glint' in KINDS:
    x, y, z = RUN
    sx = x + 6
    # the stand faces east, toward the player; the sunset is behind it (west)
    # first go there: an entity in a chunk that is not loaded cannot be selected by @e
    mc.cmd('time set 12300')
    mc.cmd(f'tp @s {sx + 2.6} {y + 1} {z + 0.5} 90 11')
    time.sleep(6)
    mc.cmd(f'kill @e[type=armor_stand]')
    mc.cmd(f'summon armor_stand {sx + 0.5} {y + 1} {z + 0.5} {{ShowArms:1b,NoBasePlate:1b,Invulnerable:1b,Rotation:[-90f,0f],'
           f'Pose:{{RightArm:[-70f,-10f,0f],LeftArm:[-10f,0f,-10f],Head:[0f,0f,0f]}}}}')
    for slot, item in (('armor.head', 'netherite_helmet'), ('armor.chest', 'netherite_chestplate'), ('armor.legs', 'netherite_leggings'),
                       ('armor.feet', 'netherite_boots'), ('weapon.mainhand', 'netherite_sword')):
        mc.cmd(f'item replace entity @e[type=armor_stand,limit=1,sort=nearest] {slot} with {item}[enchantment_glint_override=true]')
    time.sleep(2)
    mc.rate(1)
    mc.record(f'glint-{TRAIL}')
    mc.play(2.6, yaw_rate=lambda t: -2.0)
    mc.stop()
    mc.rate(20)
    mc.cmd('kill @e[type=armor_stand]')

print('takes done', flush=True)
