"""Live test only: writes a look into the running game's hammerclient-launcher.json (read again within two seconds);
everything counts as bought.   python3 look.py <version> sword=sword_fire title=title_og pet=cat …"""
import json, sys
V = sys.argv[1]; R = '/home/user/ironfront/hammer-client/common/src/main/resources/assets/hammerclient/'
F = '%s/live/mc-%s/instances/film/config/hammerclient-launcher.json' % (sys.path[0], V)
o = json.load(open(F)); look = dict(a.split('=', 1) for a in sys.argv[2:])
c = {'wings': '', 'halo': False, 'hat': '', 'pet': ''}
if look.get('halo'): c['halo'] = True; c['haloStyle'] = look.pop('halo')
c.update(look); o['cosmetics'] = c
u = o.setdefault('unlocked', {})
cos = json.load(open(R + 'cosmetics.json')); st = json.load(open(R + 'styles.json'))
for i in cos['items']: u.setdefault(i['slot'], []).append(i['id'])
u['trail'] = [t['id'] for t in cos.get('trails', [])]
for s, ids in json.load(open(R + 'itemskins.json')).items(): u[s] = ids
u['title'] = st['title']['sold'] + st['title']['earned'] + st['title'].get('owner', []); u['entrance'] = st['entrance']; u['spray'] = st['spray']['free'] + st['spray']['sold']
u['emotes'] = ['s1forging', 's2skate', 's3swim']                 # (the seasons' emotes are never lent by Hammer+)
for k in u: u[k] = sorted(set(u[k])) if isinstance(u[k], list) else u[k]
o['plus'] = {'active': True, 'until': 0}
if o.get('graphics'): o['graphics'] = ''
json.dump(o, open(F, 'w'))
