"""The „55 MODUŁÓW” take of TikTok #5: Hammer Client's module panel, recorded in a 1920×1080 window (the panel's
interface scale is 2 there, so it stays sharp when the film enlarges it). Slow clock as for the other takes:

    pkill -f "Xvfb :77"; ./mc-start.sh Film 1920 1080 0.04
    python3 mc5-panel-take.py            →  takes/raw/panel5.mkv + panel5-mouse.json ;  ./mc-convert5.sh panel5

Four free modules are switched on (clock, combo, inventory preview, reach – never FPS / ping / RAM / TPS), then the
list is scrolled. The panel must be closed when the script starts.
"""
import time

from mc5 import MC

mc = MC(size='1920x1080')
F = 1 / 60
TOGGLES = [(1668, 590), (1668, 766), (870, 766), (870, 942)]     # Zegar, Combo, Podgląd ekwipunku, Zasięg ciosu

mc.cmd('time set 1000')
mc.clear_chat()
time.sleep(4)
mc.tap('rshift')
time.sleep(14)
mc.move_to(1500, 500)
time.sleep(1)
mc.record('panel5')
s = 0.5
for i, (x, y) in enumerate(TOGGLES):
    t = s + i * 14 * F
    mc.until(t + 2 * F)
    mc.glide(x, y, 10 * F)
    mc.until(t + 14 * F)
    mc.click(1, hold=0.03)
mc.until(s + 60 * F)
mc.glide(1130, 620, 6 * F)
for i in range(10):
    mc.until(s + (66 + i * 4) * F)
    mc.wheel(-1)
    mc.log.append({'t': mc.now(), 'x': mc.pos[0], 'y': mc.pos[1], 'wheel': -1})
mc.play(s + 112 * F + 0.5)
mc.stop()
mc.cmd  # (the panel stays open; close it with Esc)
mc.tap('esc')
time.sleep(8)
