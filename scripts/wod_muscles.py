"""Muscles travaillés par chaque mouvement de WOD, relus à la main (zones de la silhouette).
Format : « principaux | secondaires ». Sert à la silhouette du créateur."""
A = dict(q='Quadriceps', g='Fessiers', i='Ischios', e='Épaules', p='Pectoraux', d='Dos', t='Trapèzes', l='Lombaires', b='Biceps', r='Triceps', v='Avant-bras', a='Abdos', m='Mollets', c='Cou', x='Adducteurs', y='Abducteurs')
MUS = {
    'thruster': 'qge|ra', 'clean': 'qgi|tlve', 'power-clean': 'igt|qlve', 'hang-power-clean': 'igt|qlve', 'clean-and-jerk': 'qge|itlr',
    'snatch': 'qge|itlr', 'power-snatch': 'ige|qtlr', 'deadlift': 'igl|qtdv', 'back-squat': 'qg|ilx', 'front-squat': 'qg|adx', 'overhead-squat': 'qge|alt',
    'push-press': 'er|qg', 'push-jerk': 'er|qg', 'split-jerk': 'er|qg', 'shoulder-to-overhead': 'er|qg', 'strict-press': 'er|a',
    'sumo-deadlift-high-pull': 'gte|iqlb', 'bench-press': 'pr|e', 'barbell-lunge': 'qg|ix', 'kb-swing': 'gi|lev', 'kb-snatch': 'gie|tlv', 'db-snatch': 'gie|qtl',
    'db-thruster': 'qge|ra', 'db-clean': 'igt|qlve', 'db-lunge': 'qg|ixv', 'db-box-step-up': 'qg|ivm', 'goblet-squat': 'qg|xab', 'wall-ball': 'qg|era',
    'med-ball-clean': 'qg|ita', 'ball-slam': 'ad|erg', 'farmer-carry': 'vt|agm', 'turkish-get-up': 'ea|grq',
    'pull-up': 'db|va', 'chest-to-bar': 'db|vat', 'banded-pull-up': 'db|va', 'jumping-pull-up': 'd|bqv', 'ring-row': 'd|btv', 'muscle-up': 'dr|bpa',
    'push-up': 'pr|ea', 'knee-push-up': 'pr|ea', 'hspu': 'er|ta', 'pike-push-up': 'er|p', 'db-press': 'er|a', 'dip': 'rp|e', 'bench-dip': 'r|ep',
    'toes-to-bar': 'a|dvq', 'knees-to-elbows': 'a|dv', 'knee-raise': 'a|v', 'rope-climb': 'dbv|a', 'pistol': 'qg|ima', 'handstand-walk': 'e|rat', 'bear-crawl': 'ea|qr', 'l-sit': 'a|qr',
    'air-squat': 'qg|x', 'heel-squat': 'q|gx', 'burpee': 'pq|rega', 'burpee-box-jump-over': 'pq|grema', 'bar-facing-burpee': 'pq|rgema', 'sit-up': 'a|', 'box-jump': 'qg|mi', 'step-up': 'qg|im',
    'lunge': 'qg|ix', 'back-extension': 'l|gi', 'ghd-sit-up': 'a|q', 'double-under': 'm|evq', 'single-under': 'm|ev', 'mountain-climber': 'a|eq',
    'run': 'qm|gi', 'row': 'dq|gibl', 'row-cal': 'dq|gibl', 'bike-cal': 'q|gme', 'ski-cal': 'da|rg', 'rest': '|',
    'glute-bridge': 'g|i', 'bird-dog': 'al|ge', 'scap-pull': 'td|v', 'negative-pull-up': 'db|va', 'dead-hang': 'v|de', 'db-rdl': 'ig|lv', 'db-row': 'd|bvt', 'db-bench': 'pr|e',
    'reverse-lunge': 'qg|ixv', 'face-pull': 'et|db', 'rdl': 'ig|lv', 'barbell-row': 'd|btlv', 'lat-pulldown': 'd|bv', 'rollout': 'a|der', 'kb-windmill': 'a|egi', 'db-pullover': 'dp|ra',
    'calf-raise': 'm|', 'sl-calf-raise': 'm|', 'bent-knee-calf-raise': 'm|', 'calf-iso': 'm|', 'ecc-calf': 'm|', 'plantar-raise': 'm|', 'tibialis-raise': 'm|', 'sl-balance': 'm|g',
    'ankle-band': 'm|', 'pogo': 'm|q', 'lateral-hop': 'm|qgy', 'sl-rdl': 'ig|l', 'split-squat': 'qg|ix', 'wall-sit': 'q|g', 'step-down': 'q|g', 'clamshell': 'yg|', 'side-leg-raise': 'yg|',
    'sl-glute-bridge': 'g|ia', 'side-plank': 'a|ey', 'mcgill-curl-up': 'a|', 'dead-bug': 'a|', 'band-er': 'e|', 'side-lying-er': 'e|', 'band-pull-apart': 'et|d', 'floor-y': 't|e', 'floor-t': 'te|d',
    'wrist-curl': 'v|', 'reverse-wrist-curl': 'v|', 'wrist-iso-ext': 'v|', 'chin-tuck': 'c|', 'neck-iso': 'c|', 'short-foot': 'm|',
    'incline-push-up': 'pr|ea', 'decline-push-up': 'pre|a', 'diamond-push-up': 'rp|ea', 'trx-feet-push-up': 'pra|e', 'archer-push-up': 'pr|ea', 'chin-up': 'db|va', 'wide-pull-up': 'd|bva', 'l-sit-pull-up': 'dba|v', 'inverted-row': 'd|btv', 'trx-one-arm-row': 'd|btva', 'negative-dip': 'rp|e', 'weighted-dip': 'rp|e', 'pike-elevated-push-up': 'er|pa', 'wall-handstand': 'e|rat', 'box-squat': 'qg|x', 'bulgarian-split-squat': 'qg|ix', 'cossack-squat': 'qgx|i', 'assisted-pistol': 'qg|im', 'hanging-leg-raise': 'a|vq', 'plank': 'a|e', 'hollow-hold': 'a|q', 'trx-rollout': 'a|der', 'sprawl': 'qa|eg', 'trx-burpee': 'pqa|rge',
}


def muscles(k):
    p, s = MUS[k].split('|')
    return {**{A[x]: .5 for x in s}, **{A[x]: 1 for x in p}}
