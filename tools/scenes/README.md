# The launcher's backgrounds

`hammer-launcher/src/renderer/assets/scenes/` – one picture per page, twelve floating islands for instances and `scenes.js` (where the player's figure
stands) – is made here. Nothing is drawn by hand and nothing of Minecraft's is used: block textures are our own 16×16 pictures (`vox.py`), worlds are
built from numbers (`scenes.py`, `isles.py`), Blender's Cycles renders them.

```
python3 -m venv /opt/bl/v && /opt/bl/v/bin/pip install bpy pillow numpy      # ~1 GB, Python 3.11 – 3.13 as bpy asks
python isles.py hammer,survival 1        # first: Światy and Galeria hang pictures of the islands on the wall
python scenes.py graj,sklep 1            # size 0.4 = a draft in seconds, 1 = 1600×900 in 2 – 4 minutes a picture on four cores
python finish.py                         # haze, sun rays, bloom, embers, colours → .webp + scenes.js  (--draft folder: elsewhere)
```

`SCENES_OUT` = where the raw renders go (default `out/`, ignored by git). A new page: a function in `scenes.py` that ends with `go(light, figures)`,
its name in `SCENES`; `anchor(place, scale, yaw)` gives the place of a figure. Pictures never contain the player: the launcher draws their own skin.
