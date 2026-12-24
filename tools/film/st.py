"""Live test only: what the stand-in website says about the other players.
   python3 st.py Kowal_77 title=title_legend pet=fox trick=flip emote=dance  (several players separated by --; `keep` first = add to the rest)"""
import json, sys, time, os
F = sys.path[0] + '/mock16/state.json'; a = sys.argv[1:]; o = {}
if a and a[0] == 'keep': a = a[1:]; o = json.load(open(F)) if os.path.exists(F) else {}
now = int(time.time() * 1000); groups = [[]]
for x in a: groups.append([]) if x == '--' else groups[-1].append(x)
for g in groups:
    if not g: continue
    p = o.setdefault(g[0], {'look': {}})
    for kv in g[1:]:
        k, v = kv.split('=', 1)
        if k in ('trick', 'emote', 'reaction'):
            if v: p[k] = {k: v, 'at': now}
            else: p.pop(k, None)
        elif v: p['look'][k] = v
        else: p['look'].pop(k, None)
json.dump(o, open(F + '.new', 'w')); os.replace(F + '.new', F)
