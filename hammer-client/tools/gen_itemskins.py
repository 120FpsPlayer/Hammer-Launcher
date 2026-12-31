#!/usr/bin/env python3
"""Draws the item skins of Hammer Client: a sword, a pickaxe, a bow, a shield, an axe, a trident and a fishing rod with a look of their own.

    python3 tools/gen_itemskins.py [--mod-only] [--sheet <file.png>]

The slots (sword, pickaxe, bow …) and how each is held are in tools/itemskins.json; the pictures and boxes come from
tools/gen_itemskins2.py (the looks of the Sklep) and gen_season_items.py (the seasons'). A skin with more than one frame moves:
the game shows them one after another (a .png.mcmeta beside the texture). The outline never changes between frames, so the item
keeps one shape in the hand.

The mod gets, for every skin <id> = <slot>_<theme>:
    common/src/main/resources/assets/hammerclient/textures/item/<id>.png (+ .png.mcmeta when it moves)
    common/src/main/resources/assets/hammerclient/models/item/<id>.json     (the game's own handheld / bow model with our texture)
    common/src/main/resources/assets/hammerclient/items/<id>.json           (the item model Minecraft 1.21.4+ asks for)
    common/src/main/resources/assets/hammerclient/itemskins.json            (the ids per slot – core/ItemSkins.java)
and for a bow also <id>_pulling_0 … _2 (texture + model). The bow's model carries the "overrides" Minecraft up to 1.21.3
reads; newer versions take the pulling steps from items/<id>.json and ignore them. A rod has <id>_cast the same way: the picture
without its line, while the line is out (gen_itemskins_rods.py; the seasons have no rod).

A slot with a "model" (the shield, the trident) is no flat picture but boxes with a texture, built and painted by
tools/gen_itemskins3d.py: <id>.png (64×64), <id>_glow.png (what shines in the dark, when there is any), the model <id>
and the one of its pose in use (<id>_blocking, <id>_throwing); the launcher's picture is that very model drawn.

The launcher gets the same pictures enlarged, for its tiles:
    ../hammer-launcher/src/renderer/assets/itemskins/<id>.png   (a moving skin: its frames side by side)
    ../hammer-launcher/src/renderer/assets/itemskins/itemskins.json
--mod-only leaves the launcher's files alone. --sheet writes a contact sheet of every skin (large and at the game's
size, on a dark and a light background) for looking at them critically.

The 16×16 letter pictures ("themes" in itemskins.json, build()) are the first look of the six old skins, kept to look back at.
"""
import contextlib
import json
import os
import sys

from PIL import Image

import gen_itemskins3d as solid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'tools', 'itemskins.json')
MOD = os.path.join(ROOT, 'common/src/main/resources/assets/hammerclient')
LAUNCHER = os.path.join(ROOT, '..', 'hammer-launcher', 'src', 'renderer', 'assets', 'itemskins')
MOD_ONLY = '--mod-only' in sys.argv
SIZE = 16
TILE = 8  # launcher: picture pixels per texture pixel
PULLING = ('pulling_0', 'pulling_1', 'pulling_2')
# the same steps as the game's own bow: from when on a pulled bow shows which picture
PULL_AT = (0.65, 0.9)
CAST = 'cast'  # a fishing rod whose line is out


def rgba(text):
    """'#rrggbb' or '#rrggbbaa' → (r, g, b, a)."""
    t = text.lstrip('#')
    if len(t) not in (6, 8):
        raise ValueError(f'bad colour {text!r}')
    return tuple(int(t[i:i + 2], 16) for i in range(0, len(t), 2)) + ((255,) if len(t) == 6 else ())


def check_rows(rows, where):
    if len(rows) != SIZE or any(len(r) != SIZE for r in rows):
        raise ValueError(f'{where}: a picture is {SIZE} rows of {SIZE} letters, got {[len(r) for r in rows]}')


def paint(rows, legend, where):
    """Sixteen rows of letters → a 16×16 picture."""
    check_rows(rows, where)
    img = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch == '.':
                continue
            if ch not in legend:
                raise ValueError(f'{where}: letter {ch!r} at {x},{y} is not in the legend')
            img.putpixel((x, y), rgba(legend[ch]))
    return img


def frames_of(theme, rows, where):
    """The pictures of one texture: one, or one per frame of a moving theme."""
    legends = [dict(theme['legend'], **f) for f in theme.get('frames', [])] or [theme['legend']]
    out = [paint(rows, legend, where) for legend in legends]
    solid = [f.getchannel('A').point(lambda a: 255 if a else 0).tobytes() for f in out]
    if any(s != solid[0] for s in solid):
        raise ValueError(f'{where}: the outline changes between frames')
    return out


def strip(frames, horizontal=False):
    """Frames one under the other (the game's animated texture) or side by side (the launcher's)."""
    w, h = frames[0].size
    out = Image.new('RGBA', (w * len(frames), h) if horizontal else (w, h * len(frames)), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        out.paste(f, (i * w, 0) if horizontal else (0, i * h))
    return out


def write_json(path, value):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(value, f, ensure_ascii=False, indent=2)
        f.write('\n')


def model(parent, texture, overrides=None):
    out = {'parent': parent, 'textures': {'layer0': f'hammerclient:item/{texture}'}}
    if overrides:
        out['overrides'] = overrides
    return out


def plain(name):
    return {'type': 'minecraft:model', 'model': f'hammerclient:item/{name}'}


def item_definition(skin, bow):
    """items/<id>.json – what Minecraft 1.21.4+ draws for an item whose model is hammerclient:<id>. bow: the bow, or the pose of a 3D one."""
    if bow == CAST:
        return {'model': {'type': 'minecraft:condition', 'property': 'minecraft:fishing_rod/cast', 'on_false': plain(skin), 'on_true': plain(f'{skin}_{bow}')}}
    if isinstance(bow, str):
        return {'model': {'type': 'minecraft:condition', 'property': 'minecraft:using_item', 'on_false': plain(skin), 'on_true': plain(f'{skin}_{bow}')}}
    if not bow:
        return {'model': plain(skin)}
    return {'model': {
        'type': 'minecraft:condition', 'property': 'minecraft:using_item',
        'on_false': plain(skin),
        'on_true': {
            'type': 'minecraft:range_dispatch', 'property': 'minecraft:use_duration', 'scale': 0.05,
            'entries': [{'threshold': at, 'model': plain(f'{skin}_{PULLING[i + 1]}')} for i, at in enumerate(PULL_AT)],
            'fallback': plain(f'{skin}_{PULLING[0]}'),
        },
    }}


def bow_overrides(skin):
    """The same steps for Minecraft up to 1.21.3 (the bow's "pulling" and "pull" properties)."""
    out = [{'predicate': {'pulling': 1}, 'model': f'hammerclient:item/{skin}_{PULLING[0]}'}]
    out += [{'predicate': {'pulling': 1, 'pull': at}, 'model': f'hammerclient:item/{skin}_{PULLING[i + 1]}'} for i, at in enumerate(PULL_AT)]
    return out


def cast_overrides(skin):
    """A rod whose line is out, for Minecraft up to 1.21.3 (the property "cast")."""
    return [{'predicate': {CAST: 1}, 'model': f'hammerclient:item/{skin}_{CAST}'}]


def full_name(pattern, noun):
    return pattern.replace('{Slot}', noun[:1].upper() + noun[1:]).replace('{slot}', noun[:1].lower() + noun[1:])


def build(data):
    """Every skin: { id, slot, theme, name, nameEn, full, fullEn, frametime, textures { name: [frames] } }."""
    skins = []
    for slot in data['slots']:
        bow = slot['id'] == 'bow'
        for theme in data['themes']:
            sid = f"{slot['id']}_{theme['id']}"
            made = solid.build(slot['model'], theme) if slot.get('model') else None
            if made:
                textures = {sid: [Image.fromarray(a.a) for a in made.sheets['main']]}
                if made.glows():
                    textures[sid + '_glow'] = [Image.fromarray(a.a) for a in made.sheets['glow']]
            elif bow:
                shapes = theme.get('bow', data['bow'])
                textures = {sid: frames_of(theme, shapes['idle'], sid)}
                for step in PULLING:
                    textures[f'{sid}_{step}'] = frames_of(theme, shapes[step], f'{sid}_{step}')
            else:
                textures = {sid: frames_of(theme, theme[slot['id']], sid)}
            skins.append({
                'id': sid, 'slot': slot['id'], 'theme': theme['id'], 'parent': slot.get('parent'), 'kind': slot.get('model'), 'made': made,
                'name': theme['name'], 'nameEn': theme['nameEn'],
                'full': full_name(theme.get('fullFeminine', theme['full']) if slot.get('feminine') else theme['full'], slot['name']), 'fullEn': full_name(theme['fullEn'], slot['nameEn']),
                'frametime': theme.get('frametime', 4), 'textures': textures,
            })
    return skins


def clean(folder, keep, suffixes):
    """Files of skins that are gone are removed, so the mod never ships a model without its texture."""
    if not os.path.isdir(folder):
        return
    for name in os.listdir(folder):
        if name.endswith(suffixes) and name not in keep:
            os.remove(os.path.join(folder, name))


def at_its_own(s):
    """The seasons' shield and trident and those of gen_itemskins2.py have twice the texels: what reads their boxes has to know."""
    if not (s.get('season') or s.get('fine')):
        return contextlib.nullcontext()
    import gen_season_items
    return gen_season_items.fine()


def write_mod(data, skins):
    tex_dir = os.path.join(MOD, 'textures', 'item')
    model_dir = os.path.join(MOD, 'models', 'item')
    item_dir = os.path.join(MOD, 'items')
    for d in (tex_dir, model_dir, item_dir):
        os.makedirs(d, exist_ok=True)
    kept_tex, kept_models, kept_items = set(), set(), set()
    for s in skins:
        bow, rod = s['slot'] == 'bow', s['slot'] == 'rod'
        for name, frames in s['textures'].items():
            strip(frames).save(os.path.join(tex_dir, name + '.png'), optimize=True)
            kept_tex.add(name + '.png')
            if len(frames) > 1:
                write_json(os.path.join(tex_dir, name + '.png.mcmeta'), {'animation': {'frametime': s['frametime'], 'interpolate': True}})
                kept_tex.add(name + '.png.mcmeta')
            if s['made']:
                continue
            # a pulling step hangs on the skin's own idle model, as the game's bow_pulling_0 hangs on item/bow
            write_json(os.path.join(model_dir, name + '.json'), model(s['parent'], name, bow_overrides(s['id']) if bow and name == s['id'] else cast_overrides(s['id']) if rod and name == s['id'] else None))
            kept_models.add(name + '.json')
        if s['made']:
            with at_its_own(s):
                models = solid.model(s['id'], s['kind'], s['made'])
            for name, value in models.items():
                solid.write_model(os.path.join(model_dir, name + '.json'), value)
                kept_models.add(name + '.json')
        write_json(os.path.join(item_dir, s['id'] + '.json'), item_definition(s['id'], solid.USED[s['kind']][0] if s['made'] else CAST if rod else bow))
        kept_items.add(s['id'] + '.json')
    clean(tex_dir, kept_tex, ('.png', '.png.mcmeta'))
    clean(model_dir, kept_models, ('.json',))
    clean(item_dir, kept_items, ('.json',))
    # (the seasons' own stand in the lists too – „season” says which they are: never offered, only shown to who has them)
    write_json(os.path.join(MOD, 'itemskins.json'), {**{slot['id']: [s['id'] for s in skins if s['slot'] == slot['id']] for slot in data['slots']}, 'season': {s['id']: s['season'] for s in skins if s.get('season')}})


def write_launcher(data, skins):
    os.makedirs(LAUNCHER, exist_ok=True)
    kept = {'itemskins.json'}
    out = []
    for s in skins:
        with at_its_own(s):
            drawn = solid.pictures(s['kind'], s['made'], SIZE * TILE) if s['made'] else None
        frames = drawn if s['made'] else [f.resize((SIZE * TILE, SIZE * TILE), Image.NEAREST) for f in s['textures'][s['id']]]
        strip(frames, horizontal=True).save(os.path.join(LAUNCHER, s['id'] + '.png'), optimize=True)
        kept.add(s['id'] + '.png')
        entry = {'id': s['id'], 'slot': s['slot'], 'name': s['name'], 'nameEn': s['nameEn'], 'full': s['full'], 'fullEn': s['fullEn']}
        if s.get('season'):
            entry['season'] = s['season']
        if len(frames) > 1:
            entry['frames'] = len(frames)
            entry['frameMs'] = s['frametime'] * 50
        out.append(entry)
    clean(LAUNCHER, kept, ('.png', '.json'))
    write_json(os.path.join(LAUNCHER, 'itemskins.json'), {
        'slots': [{'id': slot['id'], 'name': slot['name'], 'nameEn': slot['nameEn']} for slot in data['slots']],
        'items': out,
    })


def sheet(skins, path):
    """Every texture large (frame 0) and at the game's size, on a dark and a light background."""
    big, pad, label = 12, 10, 0
    cols = []
    for s in skins:
        for name, frames in s['textures'].items():
            if not s['made']:
                cols.append((s, name, frames))
    per_row = 12
    cell_w = SIZE * big + pad
    cell_h = SIZE * big + pad + SIZE * 2 + pad + label
    rows = (len(cols) + per_row - 1) // per_row
    out = Image.new('RGBA', (per_row * cell_w + pad, rows * 2 * cell_h + pad), (0, 0, 0, 255))
    for half, bg in enumerate(((34, 36, 44, 255), (198, 204, 214, 255))):
        for i, (s, name, frames) in enumerate(cols):
            cx = pad + (i % per_row) * cell_w
            cy = pad + (half * rows + i // per_row) * cell_h
            tile = Image.new('RGBA', (SIZE * big, cell_h - pad), bg)
            tile.alpha_composite(frames[0].resize((SIZE * big, SIZE * big), Image.NEAREST), (0, 0))
            # real size (1× and 2×) and, for a moving skin, the other frames at 2×
            tile.alpha_composite(frames[0], (4, SIZE * big + pad + 8))
            x = 4 + SIZE + 8
            for f in frames[:6]:
                tile.alpha_composite(f.resize((SIZE * 2, SIZE * 2), Image.NEAREST), (x, SIZE * big + pad))
                x += SIZE * 2 + 4
            out.alpha_composite(tile, (cx, cy))
    out.convert('RGB').save(path)


def main():
    with open(DATA, encoding='utf-8') as f:
        data = json.load(f)
    import gen_itemskins2  # the looks of the Sklep, drawn anew on 30 December (the letter pictures of itemskins.json are no longer used)
    skins = gen_itemskins2.skins(data['slots'])
    import gen_season_items  # the same six kinds in the look of every season
    skins += gen_season_items.skins([slot for slot in data['slots'] if slot['id'] != 'rod'])
    ids = [s['id'] for s in skins]
    if len(set(ids)) != len(ids) or max(map(len, ids)) > 32:
        raise ValueError('a bad or repeated id')
    write_mod(data, skins)
    if not MOD_ONLY:
        write_launcher(data, skins)
    if '--sheet' in sys.argv:
        sheet(skins, sys.argv[sys.argv.index('--sheet') + 1])
    moving = sum(1 for s in skins if len(s['textures'][s['id']]) > 1)
    print(f"{len(skins)} item skins ({len(data['slots'])} slots, {moving} moving) → mod" + ('' if MOD_ONLY else ' and launcher'))


if __name__ == '__main__':
    main()
