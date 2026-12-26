"""Writes the clocks of the talking films #19 and #20 (render/timeline19.json, timeline20.json) from their scripts: a line starts
where the one before it ends (audiotalk.word_len), so a changed word moves everything after it.   python3 gen_timelines.py"""
import json
import os

from audiotalk import word_len

F = os.path.dirname(os.path.abspath(__file__))


def build(script, start=8):
    f, at, lines = start, {'cover': start}, []
    for item in script:
        if item[0] == 'at':
            at[item[1]] = f
        elif item[0] == 'wait':
            f += item[1]
        else:
            _, text, *rest = item
            o = dict(rest[0]) if rest else {}
            gap = o.pop('gap', 8)
            n = sum(word_len(w.replace('*', '')) for w in text.split(' '))
            if 'key' in o:
                at[o.pop('key')] = f
            lines.append({'f': f, 't': text, **o, 'until': f + n + gap - 1})
            f += n + gap
    return {'total': f, 'at': at, 'lines': lines}


S19 = [
    ('wait', 4), ('say', '*KIEDY* *NON* *PREMIUM?!*', {'fill': 'red', 'who': 'crowd', 'gap': 4}), ('say', '*BEZ* *PREMKI* *NIE* *GRAM!*', {'fill': 'red', 'who': 'crowd', 'gap': 4, 'key': 'bez'}), ('say', '*PLIS!*', {'fill': 'red', 'who': 'crowd', 'gap': 8, 'key': 'plis'}),
    ('at', 'ok'), ('wait', 8), ('say', 'OK.', {'gap': 6}), ('say', 'SŁUCHAJCIE.', {'gap': 10}),
    ('at', 'nie'), ('wait', 8), ('say', 'NON PREMIUM', {'gap': 2}), ('say', '*NIE* *BĘDZIE.*', {'fill': 'red', 'gap': 26, 'key': 'bum'}),
    ('at', 'why'), ('wait', 8), ('say', 'ZA MINECRAFTA TRZEBA *ZAPŁACIĆ.*', {'gap': 6}), ('say', 'TAKIE SĄ ZASADY *MOJANGU.*', {'gap': 12, 'key': 'rules'}),
    ('at', 'gone'), ('wait', 8), ('say', 'ZŁAMIEMY JE?', {'gap': 4}), ('say', 'LAUNCHER *MOŻE* *ZNIKNĄĆ.*', {'fill': 'red', 'gap': 24, 'key': 'dust'}),
    ('at', 'ale'), ('wait', 8), ('say', 'ALE MASZ MINECRAFTA?', {'gap': 4}), ('say', 'TO RESZTA *ZA* *DARMO:*', {'fill': 'green', 'gap': 6, 'key': 'free'}),
    ('at', 'l1'), ('say', '*MODY* *NA* *FPS*', {'gap': 4}), ('at', 'l2'), ('say', '*100+* *MODUŁÓW*', {'gap': 8}), ('at', 'l3'), ('say', '*OD* *1.8.9*', {'gap': 16}), ('at', 'l4'), ('say', '*ZERO* *REKLAM*', {'gap': 14}),
    ('at', 'fake'), ('wait', 10), ('say', 'PODRÓBKI?', {'gap': 4}), ('say', '*NIE* *KLIKAJ.*', {'fill': 'red', 'gap': 8, 'key': 'dont'}), ('say', 'PRAWDZIWY JEST *TYLKO* *JEDEN.*', {'gap': 30, 'key': 'real'}),
    ('at', 'end'), ('wait', 8), ('say', 'NA CZYM GRASZ?', {'gap': 6}), ('say', '*1.8* CZY *26?*', {'gap': 6, 'key': 'vs'}), ('say', 'PISZ W *KOMENTARZU.*', {'gap': 10}),
    ('at', 'card'), ('wait', 116), ('at', 'loop'), ('wait', 32),
]
S20 = [
    ('wait', 6), ('say', 'ZAGRAMY RAZEM?', {'who': 'friend', 'gap': 6}), ('say', 'JASNE!', {'gap': 6, 'key': 'jasne'}), ('say', 'TYLKO SERWER *KOSZTUJE…*', {'fill': 'red', 'gap': 12, 'key': 'cost'}),
    ('at', 'no'), ('wait', 6), ('say', '*JUŻ* *NIE.*', {'gap': 22}),
    ('at', 'ui'), ('wait', 8), ('say', 'WCHODZISZ W *MÓJ* *SERWER.*', {'gap': 6}), ('say', 'KLIKASZ *STWÓRZ.*', {'gap': 10, 'key': 'make'}),
    ('at', 'pick'), ('say', 'PLUGINY, MODY ALBO CZYSTY MINECRAFT.', {'gap': 12}),
    ('at', 'run'), ('say', 'I SERWER *DZIAŁA.*', {'fill': 'green', 'gap': 20}),
    ('at', 'addr'), ('wait', 8), ('say', 'DOSTAJESZ *WŁASNY* *ADRES.*', {'gap': 22}),
    ('at', 'join'), ('wait', 8), ('say', 'WYSYŁASZ LINK', {'gap': 4}), ('say', 'I KUMPLE *SĄ* *W* *ŚRODKU.*', {'fill': 'green', 'gap': 20, 'key': 'inside'}),
    ('at', 'true'), ('wait', 8), ('say', 'STOI NA *TWOIM* *KOMPIE,*', {'gap': 4}), ('say', 'WIĘC *NIE* *PŁACISZ* *NIC.*', {'fill': 'green', 'gap': 16, 'key': 'zero'}),
    ('at', 'end'), ('wait', 8), ('say', 'HOSTUJ SWÓJ SERWER.', {'gap': 6}), ('say', '*JUŻ* *DZIŚ.*', {'gap': 14, 'key': 'dzis'}),
    ('at', 'card'), ('wait', 116), ('at', 'loop'), ('wait', 32),
]

if __name__ == '__main__':
    for n, s in ((19, S19), (20, S20)):
        t = build(s)
        json.dump(t, open(os.path.join(F, 'render', f'timeline{n}.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
        print(n, t['total'], f"{t['total'] / 60:.1f} s", t['at'])
