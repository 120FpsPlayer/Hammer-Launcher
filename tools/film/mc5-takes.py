"""The game takes of TikTok #5 (Hammer Client's modules), one function per take. Needs the game started with the
slowed clock in the 1080×1920 window:  ./mc-start.sh Film 1080 1920 0.04   (config from mc-hud-config5.py and
mc-waypoints5.py). Times are game seconds; a shot of 2 s takes about a minute to record.

    python3 mc5-takes.py cave zoom hook …        →  takes/raw/<take>.mkv (+ <take>-mouse.json)
    then ./mc-convert5.sh <take> …               →  takes/clips/<take>/%04d.jpg at 60 fps
"""
import os
import sys
import time

from mc5 import FILM, MC, smooth

mc = MC()
P = {'default': 0, 'clean': 1, 'mini': 2, 'dark': 3, 'bright': 4, 'noon': 5, 'sunset': 6, 'night': 7, 'sunrise': 8}


def hud_visible():
    """Looks at the screen: is Hammer Client's HUD drawn (the coordinates plate of the „Domyślny” profile)?"""
    from PIL import Image, ImageStat
    path = os.path.join(FILM, 'work', 'hud-check.png')
    mc.shot(path)
    return max(ImageStat.Stat(Image.open(path).convert('L').crop((140, 400, 480, 490))).stddev) > 25


def set_hud(visible):
    """The HUD key (H here) toggles the whole Hammer HUD; press it only if the state is not the wanted one."""
    if hud_visible() != visible:
        mc.tap('h', 0.06)
        time.sleep(2)


def effects():
    mc.cmd('effect give @s speed 480 1 true')
    mc.cmd('effect give @s strength 480 0 true')


def static(name, seconds=1.6):
    mc.record(name)
    mc.play(seconds)
    mc.stop()


def cave():
    """FULLBRIGHT: the same spot in the cave with the module off and on (two profiles), mobs standing in the dark."""
    mc.cmd('time set 18000')
    mc.cmd('tp @s 1068.5 62 598.5 100 12')
    time.sleep(6)
    for prof in ('bright', 'dark'):
        mc.profile(P[prof])
        mc.clear_chat()
        time.sleep(3)
        static(f'cave-{prof}')


def zoom():
    """ZOOM: C eases in to 4×, ten wheel notches take it to 24×; a charged creeper stands 112 blocks away."""
    mc.profile(P['clean'])
    mc.cmd('time set 1000')
    mc.cmd('tp @s 1197.5 111 560.5 -90 1.4')
    mc.clear_chat()
    time.sleep(12)
    mc.record('zoom')
    s = 0.5
    mc.play(s + 2.4, events=[(s + 0.233, lambda: mc.down('c')), (s + 0.467, lambda: mc.wheel(3)), (s + 0.583, lambda: mc.wheel(3)), (s + 0.70, lambda: mc.wheel(2)),
                             (s + 0.817, lambda: mc.wheel(2)), (s + 1.80, lambda: mc.up('c'))])
    mc.stop()


def hook():
    """Hook: vanilla view (Hammer HUD hidden with its own key) → H shows the HUD → jump off the cherry tree, elytra, rocket."""
    mc.profile(P['default'])
    mc.cmd('gamemode survival')
    mc.cmd('time set 1000')
    heal()
    effects()
    mc.cmd('tp @s 1100.5 123.1 625.5 -100 4')
    mc.clear_chat()
    time.sleep(8)
    set_hud(False)
    time.sleep(2)
    mc.record('hook')
    t = 3.0
    mc.play(t + 3.3, events=[(1.2, lambda: mc.tap('h', 0.06)), (t, lambda: mc.down('w', 'ctrl')), (t + 0.133, lambda: mc.down('space')), (t + 0.233, lambda: mc.up('space')),
                             (t + 0.333, lambda: mc.down('space')), (t + 0.433, lambda: mc.up('space')), (t + 0.467, lambda: mc.click(3))])
    mc.up('w', 'ctrl')
    mc.stop()


def fov(wide):
    """Field of view in the game's own options (Esc → Ustawienia → slider): wide = Quake Pro (110°), else Normalne (70°)."""
    mc.tap('esc')
    time.sleep(3)
    for x, y in ((354, 747), (524 if wide else 303, 116), (540, 1870)):
        mc.move_to(x, y)
        time.sleep(0.5)
        mc.click()
        time.sleep(2.5)
    mc.tap('esc')
    time.sleep(3)


def heal():
    mc.cmd('effect give @s instant_health 1 10 true')
    mc.cmd('effect give @s saturation 1 10 true')


def freelook():
    """SWOBODNA KAMERA: the same elytra launch as in the hook; in the air hold left Alt and swing the camera around the
    player, who keeps flying straight. Field of view 70° here so the player is not tiny in third person. Profile
    „Czysty” (no HUD modules): the player fills the middle of the frame, the headline needs the top."""
    mc.profile(P['default'])
    set_hud(True)
    mc.profile(P['clean'])
    fov(False)
    mc.cmd('gamemode survival')
    mc.cmd('time set 1000')
    heal()
    effects()
    mc.cmd('tp @s 1100.5 123.1 625.5 -100 4')
    mc.clear_chat()
    time.sleep(10)
    mc.record('freelook')
    t = 0.5
    a = t + 1.25          # Alt goes down here
    mc.play(a + 2.5, yaw_rate=lambda u: 165 * smooth(u, a + 0.05, a + 0.35) * (1 - 0.3 * smooth(u, a + 1.3, a + 1.9)),
            pitch_rate=lambda u: 16 * smooth(u, a + 0.05, a + 0.3) * (1 - smooth(u, a + 0.9, a + 1.2)),
            events=[(t, lambda: mc.down('w', 'ctrl')), (t + 0.133, lambda: mc.down('space')), (t + 0.233, lambda: mc.up('space')), (t + 0.333, lambda: mc.down('space')),
                    (t + 0.433, lambda: mc.up('space')), (t + 0.467, lambda: mc.click(3)), (a, lambda: mc.down('alt')), (a + 0.75, lambda: mc.click(3)), (a + 2.3, lambda: mc.up('alt'))])
    mc.up('w', 'ctrl')
    mc.stop()
    mc.cmd('gamemode creative')
    fov(True)


def waypoints():
    """WAYPOINTY: creative flight towards the village, four saved places with their distances on the HUD."""
    mc.profile(P['mini'])
    fov(False)                 # sprint-flying widens the view a lot; from 70° it ends up near 90°
    mc.cmd('gamemode creative')
    mc.cmd('time set 1000')
    mc.cmd('tp @s -372.5 71 -262.5 90 22')
    time.sleep(10)
    mc.cmd('tp @s -372.5 90 -262.5 90 22')
    mc.tap('space', 0.1)
    mc.wait(0.1)
    mc.tap('space', 0.1)
    mc.cmd('tp @s -372.5 90 -262.5 90 22')
    mc.clear_chat()
    time.sleep(10)
    mc.record('waypoints')
    s = 0.6
    mc.play(s + 2.4, events=[(0.1, lambda: mc.down('w', 'ctrl'))])
    mc.up('w', 'ctrl')
    mc.stop()
    fov(True)


def daytime():
    """PORA DNIA: the same view with the time changer set to noon, sunset, night and sunrise (four profiles)."""
    mc.cmd('gamemode survival')
    mc.cmd('time set 1000')
    mc.cmd('tp @s 1100.5 123.1 625.5 -90 -6')
    time.sleep(6)
    for prof in ('noon', 'sunset', 'night', 'sunrise'):
        mc.profile(P[prof])
        mc.clear_chat()
        time.sleep(3)
        static(f'time-{prof}', 1.0)


def editor():
    """WŁASNY HUD: the mod's HUD editor in the world – three modules dragged to new places (the film draws the pointer
    from the mouse log). Do this take last: the new places are saved into the profile."""
    mc.profile(P['default'])
    set_hud(True)
    mc.cmd('gamemode survival')
    mc.cmd('time set 1000')
    mc.cmd('tp @s 1100.5 123.1 625.5 -90 -2')
    mc.clear_chat()
    time.sleep(6)
    mc.tap('rshift')
    time.sleep(12)
    mc.move_to(230, 1160)
    time.sleep(0.6)
    mc.click()
    time.sleep(12)
    mc.move_to(430, 800)
    time.sleep(1)
    mc.record('editor')
    s = 0.5
    f = 1 / 60
    drags = [((226, 662), (700, 772)), ((884, 528), (226, 674)), ((415, 578), (512, 772))]   # keystrokes, armour, CPS
    for i, (a, b) in enumerate(drags):
        t = s + i * 28 * f
        mc.until(t)
        mc.glide(a[0], a[1], 9 * f)
        mc.until(t + 10 * f)
        mc.press()
        mc.log.append({'t': mc.now(), 'x': mc.pos[0], 'y': mc.pos[1], 'click': 1})
        mc.until(t + 11 * f)
        mc.glide(b[0], b[1], 15 * f)
        mc.until(t + 28 * f)
        mc.release()
        mc.log.append({'t': mc.now(), 'x': mc.pos[0], 'y': mc.pos[1], 'release': 1})
    mc.glide(600, 1000, 0.2)
    mc.play(s + 84 * f + 0.8)
    mc.stop()
    for _ in range(2):          # editor → panel → game
        mc.tap('esc')
        time.sleep(10)


TAKES = {'cave': cave, 'zoom': zoom, 'hook': hook, 'freelook': freelook, 'waypoints': waypoints, 'daytime': daytime, 'editor': editor}
if __name__ == '__main__':
    for name in sys.argv[1:]:
        TAKES[name]()
