"""Construit src/data/mobility.json : fiches + protocoles + vidéos GOWOD + mouvements mobilité de la bibliothèque."""
import json, re, sys, unicodedata
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from mobility_content import FICHES, PROTOCOLS
from mobility_gowod import GOWOD_FICHES, enrich
from mobility_review import REVIEW, SWAP
PROTOCOLS = enrich(PROTOCOLS)
FICHES = {**FICHES, **{k: v for k, v in GOWOD_FICHES.items() if k not in FICHES}}

R = Path(__file__).resolve().parent.parent
site = json.loads((R / 'scripts/vendor/gowod-movements.json').read_text())
yt = json.loads((R / 'scripts/vendor/gowod-youtube.json').read_text())
garmin = {f"{g['category']}/{g['exercise']}": g['name'] for g in json.loads((R / 'src/data/garmin-exercises.json').read_text())}

def slug(t):
    t = unicodedata.normalize('NFKD', t).encode('ascii', 'ignore').decode().lower()
    t = re.sub(r'\b(mobility|exercise|stretch)\b$', '', t.strip())
    t = re.sub(r'\s+(mobility exercise|mobility stretch|mobility)$', '', t)
    return re.sub(r'[^a-z0-9]+', '-', t).strip('-')

yt_by = {}
for v in yt:
    if (v.get('duration') or 999) <= 60:
        yt_by.setdefault(slug(v['title']), v['id'])
site_by = {m['slug']: m for m in site}

def video_for(i):
    if i in site_by and site_by[i].get('youtube'):
        return site_by[i]['youtube']
    for k in (i, i + '-stretch', re.sub(r'-stretch$', '', i)):
        if k in yt_by: return yt_by[k]
    for k, v in yt_by.items():
        if k.startswith(i): return v
    return None

LIBRARY = {m['id']: m for m in json.loads((R / 'src/data/library.json').read_text())}
YT_TITLE = {v['id']: v['title'] for v in yt}

# Visuels vérifiés à la main (21/12/2026) : images ou vidéos qui ne montraient pas le bon mouvement.
#   lib=None    : pas d'image plutôt qu'une image trompeuse
#   mk=<id>     : image et vidéo 3D MoveKit de la bibliothèque
#   novideo     : la vidéo GOWOD associée montre un autre mouvement
#   how=[...]   : consignes réécrites pour coller au visuel
MEDIA_FIX = {
    'tibialis-raise': dict(lib=None, mk='movekit:tibialis-raise'),           # était un massage du tibia au rouleau
    'peroneal-stretch': dict(how=["Assis, jambe tendue, une sangle, une ceinture ou un élastique autour de l'avant du pied.",
                                  "Tire doucement pour tourner la plante du pied vers l'intérieur.",
                                  "Tension douce sur l'extérieur de la cheville et du mollet, respire."]),
    'levator-stretch': dict(lib=None),        # l'image montrait un étirement menton-poitrine
    'calf-raise': dict(lib=None),             # machine à mollets
    'single-leg-calf-raise': dict(lib=None),  # debout sur une haltère
    'side-lying-leg-raise': dict(lib=None),   # montrait une abduction debout
    'pelvic-tilt': dict(lib=None),            # montrait un pont
    'supine-figure-4': dict(lib=None),        # étirement avec un partenaire
    'forearms-active-stretch': dict(novideo=True, lib='Kneeling_Forearm_Stretch'),  # la vidéo GOWOD est celle des cercles
    'good-morning': dict(novideo=True, mk='movekit:good-mornings'),                  # la vidéo GOWOD est celle à l'élastique
    # fiches sans visuel, complétées avec une 3D MoveKit vérifiée
    'chin-tuck': dict(mk='movekit:seated-chin-tuck-neck-retraction'),
    'wall-sit': dict(mk='movekit:wall-sit'),
    'bird-dog': dict(mk='movekit:bird-dog'),
    'press-up': dict(mk='movekit:prone-press-up-spinal-extension'),
    'floor-y-raise': dict(mk='movekit:prone-y-t-raises'),
    'clamshell': dict(mk='movekit:banded-clamshell'),
    'perinee-chaise': dict(mk='movekit:bodyweight-box-squat'),
    'perinee-pont': dict(mk='movekit:glute-bridge'),
}

def words(t):
    t = unicodedata.normalize('NFKD', t or '').encode('ascii', 'ignore').decode().lower()
    return set(re.findall(r'[a-z0-9]+', t)) - {'mobility', 'exercise', 'stretch', 'the', 'with', 'on', 'in', 'to', 'alternating', 'a'}

moves, missing = {}, []
for i, f in FICHES.items():
    fx = MEDIA_FIX.get(i, {})
    f = {**f, **{k: v for k, v in fx.items() if k == 'how'}}
    if 'lib' in fx: f = {**f, 'lib': fx['lib']}
    g = f['garmin'] if f['garmin'] in garmin else 'WARM_UP/WARM_UP'
    if g != f['garmin']: missing.append(('garmin', i, f['garmin']))
    vid = None if fx.get('novideo') else video_for(f.get('video_of', i))
    # contrôle : le titre de la vidéo doit parler du même mouvement
    if vid and vid in YT_TITLE and not (words(YT_TITLE[vid]) & (words(i.replace('-', ' ')) | words(f.get('en')))):
        missing.append(('vidéo douteuse', i, YT_TITLE[vid]))
    mk = LIBRARY.get(fx.get('mk')) or {}
    img = [mk['mkImg']] if mk.get('mkImg') else (LIBRARY.get(f.get('lib')) or {}).get('img') or []
    if f.get('lib') and not img: missing.append(('lib', i, f['lib']))
    if not vid and not img: missing.append(('visuel', i))
    if vid and vid in YT_TITLE and i not in ('good-morning-with-band',) and words(YT_TITLE[vid]) != words(f.get('en') or i.replace('-', ' ')) and set(words(YT_TITLE[vid])) - words(f.get('en') or i.replace('-', ' ')):
        missing.append(('titre différent', i, YT_TITLE[vid]))
    s = site_by.get(f.get('video_of', i))
    moves[i] = dict(id=i, name=f['fr'], en=(s['name'] if s else f.get('en')), kind=f['kind'], sides=f['sides'], zones=f['zones'],
                    garmin=g, garminName=garmin.get(g), yt=vid, vid=mk.get('mkVid'), url=(s['url'] if s else None),
                    eq=(s['equipment'] if s else None), img=img[:2], why=f['why'], how=f['how'], avoid=f['avoid'])

# relecture contre les images et les vidéos
for i, r in REVIEW.items():
    if 'garmin' in r: assert r['garmin'] in garmin, (i, r['garmin']); r = {**r, 'garminName': garmin[r['garmin']]}
    moves[i].update(r)
for p in PROTOCOLS:
    sw = SWAP.get(p['id'], {}); have = {s for s, _ in p['steps']}
    assert not (have & set(sw.values())), (p['id'], 'remplaçant déjà présent')
    p['steps'] = [(sw.get(s, s), k) for s, k in p['steps'] if sw.get(s, s)]

for p in PROTOCOLS:
    for sid, _ in p['steps']:
        assert sid in moves, (p['id'], sid)

# Mouvements GOWOD du site sans fiche : affichés en bibliothèque (lien + vidéo)
extra = [dict(id=m['slug'], name=m['name'], zones=m['zones'], eq=m['equipment'], yt=m.get('youtube'), url=m['url'])
         for m in site if m['slug'] not in moves]
# Vidéos d'exercices de la chaîne (≤ 60 s) sans fiche
known = {v['yt'] for v in moves.values()} | {e['yt'] for e in extra}
clips = [dict(id=v['id'], title=re.sub(r'\s+Mobility (Exercise|Stretch|exercise)$', '', v['title'])) for v in yt
         if (v.get('duration') or 999) <= 60 and v['id'] not in known and 'GOWOD' not in v['title'] and 'CrossFit' not in v['title']
         and not re.search(r'Fraser|Hesketh|Davidsdottir|Georges|Community', v['title'])]

LIB_ZONE = {'Épaules': 'Épaules', 'Fessiers': 'Fessiers', 'Ischios': 'Ischios', 'Quadriceps': 'Quadriceps', 'Mollets': 'Mollets', 'Lombaires': 'Bas du dos',
    'Adducteurs': 'Adducteurs', 'Abducteurs': 'Hanches', 'Grand dorsal': 'Thoracique', 'Milieu du dos': 'Thoracique', 'Pectoraux': 'Pectoraux',
    'Cou': 'Cou', 'Avant-bras': 'Poignets', 'Triceps': 'Épaules', 'Biceps': 'Épaules', 'Abdominaux': 'Bas du dos'}
lib = [dict(id=m['id'], name=m['name'], en=m['en'], img=m['img'], yt=m.get('yt'), how=m['how'],
            zones=list(dict.fromkeys(LIB_ZONE[p] for p in m['pm'] if p in LIB_ZONE)))
       for m in json.loads((R / 'src/data/library.json').read_text()) if m['cat'] == 'mobilite']
lib.sort(key=lambda m: (not m['img'], m['name']))
out = dict(lib=lib, moves=moves, protocols=[dict(p, steps=[dict(id=s, prio=pr) for s, pr in p['steps']]) for p in PROTOCOLS],
           gowod=extra, clips=clips)
(R / 'src/data/mobility.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
print(len(moves), 'fiches,', len(PROTOCOLS), 'protocoles,', len(extra), 'GOWOD sans fiche,', len(clips), 'clips')
for m in missing: print('!', m)
