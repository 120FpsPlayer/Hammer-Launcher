#!/usr/bin/env python3
"""The names and lists of the seasons' things where they are kept by hand: the mod's styles.json and languages, the launcher's
styles.json and dictionary. Adds what is missing beside its kind, one line each, and leaves every other line alone.
    python3 tools/gen_season_names.py      (after a new thing in gen_season*.py)"""
import json
import os
import re
import sys

sys.argv = [sys.argv[0], '--sheet']
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_cosmetics as g  # noqa: E402

g.SEASON.load(g)
S = g.SEASON
import gen_season_capes  # noqa: E402
import gen_season_items  # noqa: E402
import gen_titles  # noqa: E402
from gen_season_sprays import SEASON as SPRAYS  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
MOD = os.path.join(HERE, '..', 'common/src/main/resources/assets/hammerclient')
UI = os.path.join(HERE, '..', '..', 'hammer-launcher', 'src', 'renderer')
q = lambda v: json.dumps(v, ensure_ascii=False)  # noqa: E731


def after(text, last, lines):
    """Puts lines after the last line that matches `last`."""
    all_ = text.split('\n')
    at = max(i for i, l in enumerate(all_) if re.search(last, l))
    if not all_[at].rstrip().endswith(','):   # (the last one of its list)
        all_[at] += ','
        lines = [l.rstrip(',') if i == len(lines) - 1 else l for i, l in enumerate(lines)]
    return '\n'.join(all_[:at + 1] + lines + all_[at + 1:])


def main():
    titles = {i: s for i, s in gen_titles.read()['styles'].items() if s.get('season')}
    slots = json.load(open(os.path.join(HERE, 'itemskins.json'), encoding='utf-8'))['slots']
    import gen_itemskins

    # ── the mod's lists: known, but in none of the lists that are offered ──
    path = os.path.join(MOD, 'styles.json')
    text = open(path, encoding='utf-8').read()
    if '"season"' not in text:
        part = {'title': {i: s['season'] for i, s in titles.items()}, 'entrance': {i: v[2] for i, v in S.ENTRANCES.items()}, 'spray': dict(SPRAYS), 'emote': {i: v[2] for i, v in S.EMOTES.items()}}
        body = json.dumps(part, indent=2).replace('\n', '\n  ')
        text = text.rstrip().rstrip('}').rstrip() + ',\n  "season": ' + body + '\n}\n'
        open(path, 'w', encoding='utf-8').write(text)

    # ── the mod's two languages ──
    for lang, n in (('pl_pl', 0), ('en_us', 1)):
        path = os.path.join(MOD, 'lang', lang + '.json')
        text = open(path, encoding='utf-8').read()
        have = json.loads(text)
        sets = [
            (r'"hammerclient\.cape\.(?!custom|design|item)', {f'hammerclient.cape.{c}': v[n] for c, v in gen_season_capes.CAPES.items()}),
            (r'"hammerclient\.cosmetic\.', {f'hammerclient.cosmetic.{k}': (v['name'], v['nameEn'])[n] for k, v in S.ITEMS.items()} | {f'hammerclient.cosmetic.trail_{k}': (v['name'], v['nameEn'])[n] for k, v in S.TRAILS.items()}),
            (r'"hammerclient\.emote\.', {f'hammerclient.emote.{k}': v[n] for k, v in S.EMOTES.items()}),
            (r'"hammerclient\.spray\.spray_', {f'hammerclient.spray.{k}': v[n] for k, v in S.SPRAY_NAMES.items()}),
            (r'"hammerclient\.entrance\.entrance_', {f'hammerclient.entrance.{k}': v[n] for k, v in S.ENTRANCES.items()}),
        ]
        for last, new in sets:
            lines = [f'  {q(k)}: {q(v)},' for k, v in new.items() if k not in have]
            if lines:
                text = after(text, last, lines)
        json.loads(text)
        open(path, 'w', encoding='utf-8').write(text)

    # ── the launcher's list of titles, entrances and graffiti ──
    path = os.path.join(UI, 'assets', 'styles', 'styles.json')
    text = open(path, encoding='utf-8').read()
    lines = [f'    {{"id":{q(i)},"slot":"title","name":{q(s["pl"])},"season":{s["season"]}}},' for i, s in titles.items()] + [f'    {{"id":{q(i)},"slot":"entrance","name":{q(v[0])},"season":{v[2]}}},' for i, v in S.ENTRANCES.items()]
    text = after(text, r'"slot":"entrance"', [l for l in lines if l.split(',')[0] not in text]) if any(l.split(',')[0] not in text for l in lines) else text
    lines = [f'    {{"id":{q(i)},"name":{q(v[0])},"season":{SPRAYS[i]}}},' for i, v in S.SPRAY_NAMES.items()]
    if any(l.split(',')[0] not in text for l in lines):
        text = after(text, r'"id":"spray_', [l for l in lines if l.split(',')[0] not in text])
    json.loads(text)
    open(path, 'w', encoding='utf-8').write(text)

    # ── its dictionary ──
    path = os.path.join(UI, 'i18n', 'en.json')
    text = open(path, encoding='utf-8').read()
    d = json.loads(text)
    names = [(v['name'], v['nameEn']) for v in S.ITEMS.values()] + [(v['name'], v['nameEn']) for v in S.TRAILS.values()] + [c[:2] for c in gen_season_capes.CAPES.values()] + [(s['pl'], s['en']) for s in titles.values()]
    names += [v[:2] for v in S.ENTRANCES.values()] + [v[:2] for v in S.EMOTES.values()] + list(S.SPRAY_NAMES.values())
    for th in gen_season_items.THEMES.values():
        names.append((th['name'], th['nameEn']))
        names += [(gen_itemskins.full_name(th['full'], s['name']), gen_itemskins.full_name(th['fullEn'], s['nameEn'])) for s in slots]
    strings, same, seen = [], [], set(d['strings']) | set(d['same'])
    for pl, en in names:
        if pl in d['strings'] and d['strings'][pl] != en:
            raise SystemExit(f'„{pl}” is already „{d["strings"][pl]}”, not „{en}”')
        if pl in seen:
            continue
        seen.add(pl)
        (same if pl == en else strings).append((pl, en))
    if strings:
        text = after(text, r'^    "Meduza": "Jellyfish"', [f'    {q(a)}: {q(b)},' for a, b in strings])
    if same:
        text = after(text, r'^    "Graffiti",', [f'    {q(a)},' for a, _ in same])
    json.loads(text)
    open(path, 'w', encoding='utf-8').write(text)
    print(f'{len(strings) + len(same)} new names')


if __name__ == '__main__':
    main()
