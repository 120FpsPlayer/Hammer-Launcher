"""TikTok #14: the 24 skies of „Niebo” (Skies.IDS order = the order of the tiles in the panel) and how to pick one in
a running game: Right Shift → tab „Świat” (the panel opens on its module list) → the gear of „Niebo” → the tile.
All positions are for a 1080×1920 window (the panel is 790 px wide there)."""
import os
import subprocess
import time

from PIL import Image

IDS = ['sky_blue', 'sky_sunset', 'sky_starry', 'sky_galaxy', 'sky_aurora', 'sky_hellfire',
       'sky_space', 'sky_blackhole', 'sky_eclipse', 'sky_retro', 'sky_nebula', 'sky_bloodmoon',
       'sky_golden', 'sky_dawn', 'sky_pastel', 'sky_icy', 'sky_storm', 'sky_toxic',
       'sky_ocean', 'sky_alien', 'sky_rainbow', 'sky_cherry', 'sky_amethyst', 'sky_neon']
COLS = [402, 551, 699, 848]
TAB = (197, 917)   # „Świat” in the panel's sidebar
GEAR = (502, 848)  # the gear on the „Niebo” card


def pick(mc, sky, pause=1.0):
    """Picks a sky (id or index) through the real panel. `pause` scales the waits (real seconds)."""
    i = IDS.index(sky) if isinstance(sky, str) else sky
    row, col = divmod(i, 4)
    close(mc, pause)
    mc.tap('rshift', hold=0.01)
    for _ in range(12):
        time.sleep(0.6 * pause)
        if panel_open(mc):
            break
    else:
        raise RuntimeError('the panel does not open')
    time.sleep(0.5 * pause)
    mc.move_to(*TAB); time.sleep(0.25 * pause); mc.click(); time.sleep(0.7 * pause)
    mc.move_to(*GEAR); time.sleep(0.25 * pause); mc.click(); time.sleep(0.9 * pause)
    mc.move_to(699, 965); time.sleep(0.2 * pause)
    if row <= 2:
        y = [863, 965, 1067][row]
    elif row == 3:
        mc.wheel(-3); time.sleep(0.6 * pause); y = 1076
    else:
        mc.wheel(-20); time.sleep(0.6 * pause); y = [876, 976][row - 4]
    mc.move_to(COLS[col], y); time.sleep(0.25 * pause); mc.click(); time.sleep(0.6 * pause)
    close(mc, pause)


def _shot(mc):
    path = os.path.join(os.environ.get('XDG_RUNTIME_DIR', '/tmp'), 'panel-check.png')
    mc.shot(path)
    return Image.open(path).convert('RGB')


def _is_panel(im):
    """Hammer Client's panel: its orange „Edytuj HUD” button AND the dark panel right of it and above it (an orange
    evening sky alone looks like the button – that once sent an Esc too many and opened the pause menu)."""
    n = 0
    for x, y in ((170, 1160), (180, 1150), (290, 1160), (285, 1170)):
        r, g, b = im.getpixel((x, y))
        n += r > 200 and 90 < g < 200 and b < 110
    dark = all(max(im.getpixel(q)) < 75 for q in ((330, 1160), (230, 1120)))
    return n >= 3 and dark


def _is_pause(im):
    """The game's own pause menu: the grey faces and black edges of „Powrót do gry” and „Rozłącz”."""
    grey = all(abs(c[0] - c[1]) < 14 and abs(c[1] - c[2]) < 14 and 80 < c[0] < 150 for c in (im.getpixel(q) for q in ((350, 508), (730, 508), (350, 700), (730, 700))))
    edge = all(max(im.getpixel(q)) < 40 for q in ((337, 497), (337, 689)))
    return grey and edge


def panel_open(mc):
    """True while Hammer Client's panel is on the screen."""
    return _is_panel(_shot(mc))


def pause_open(mc):
    return _is_pause(_shot(mc))


def close(mc, pause=1.0):
    """Esc until the panel is gone (the first Esc on a module's page only goes back to the list); the game's pause
    menu, should it ever be there, is closed too."""
    for _ in range(6):
        im = _shot(mc)
        if not _is_panel(im) and not _is_pause(im):
            time.sleep(0.4 * pause)   # a page of the panel may be fading over: look twice
            im = _shot(mc)
            if not _is_panel(im) and not _is_pause(im):
                return
        mc.tap('esc', hold=0.01)
        time.sleep(0.9 * pause)
    raise RuntimeError('the panel does not close')


def sheet(path, files, w=324, h=576):
    ins = []
    for f in files:
        ins += ['-i', f]
    n = len(files)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ''.join(f'[{i}]scale={w}:{h}[a{i}];' for i in range(n)) + ''.join(f'[a{i}]' for i in range(n)) + f'hstack={n}', '-q:v', '3', path])
