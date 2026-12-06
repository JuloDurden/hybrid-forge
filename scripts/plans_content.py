"""Modèles de plans Hybrid Forge -> src/data/plans.json.

Séance : d (0 = lundi … 4 = vendredi), kind (run | long | strength | pull | mobility | wod), title, detail, min, key (séance clé)
  run  : {"warm": s, "reps": n, "on": s, "off": s, "cool": s, "hr": [min, max]}   (course-marche ou continue si off = 0)
  wod  : séance au format WOD (format, rounds, rest, moves[{key, reps, load}]) pour muscu / tractions
  mob  : {"protocol": id, "minutes": 3 | 8 | 15 | 22}
Critères de passage : sessions (min faites), pain (douleur max), runHr (courses sous la FC cible, part mini 0..1).
Les courses se raisonnent en minutes et en FC, jamais en km.
"""
import json
from pathlib import Path

HR = [105, 140]


def run(d, title, warm, reps, on, off, cool, key=False, hr=HR, kind="run"):
    total = round((warm + reps * (on + off) + cool) / 60)
    if off:
        detail = f"{reps} × ({on // 60}' course / {off // 60 if off >= 60 else off}{chr(39) if off >= 60 else ' s'} marche) · FC < {hr[1]}"
    else:
        detail = f"{on // 60}' continu en endurance · FC < {hr[1]}"
    import re
    title = re.sub(r" \d+'$", "", title) + f" {total}'"
    return dict(d=d, kind=kind, title=title, detail=detail, min=total, key=key,
                run=dict(warm=warm, reps=reps, on=on, off=off, cool=cool, hr=hr))


def mv(key, reps=None, load=None):
    return {k: v for k, v in dict(key=key, reps=reps, load=load).items() if v is not None}


def strength(d, title, rounds, rest, moves, minutes, kind="strength", key=False, warm="act-bas", cool="rec-muscu"):
    detail = ", ".join(m["key"] for m in moves)
    return dict(d=d, kind=kind, title=title, min=minutes, key=key, detail=None,
                wod=dict(format="fortime", rounds=rounds, rest=rest, moves=moves,
                         warmup=dict(protocol=warm, minutes=8), cooldown=dict(protocol=cool, minutes=3)), _d=detail)


def mob(d, title, protocol, minutes, extra=""):
    return dict(d=d, kind="mobility", title=title, detail=extra or None, min=minutes, key=False, mob=dict(protocol=protocol, minutes=minutes))


# ---------- Reprise en douceur (6 semaines) ----------
MUSCU_1 = [mv("goblet-squat", 10, 16), mv("glute-bridge", 12), mv("ring-row", 10), mv("push-up", 8), mv("bird-dog", 8)]
MUSCU_2 = [mv("goblet-squat", 10, 20), mv("db-rdl", 10, 12.5), mv("db-row", 10, 17.5), mv("db-bench", 10, 15), mv("bird-dog", 10)]
MUSCU_3 = [mv("goblet-squat", 8, 22.5), mv("db-rdl", 8, 17.5), mv("reverse-lunge", 8, 10), mv("db-row", 10, 22.5), mv("db-press", 8, 15), mv("glute-bridge", 15)]
PULL_1 = [mv("dead-hang", 20), mv("scap-pull", 8), mv("ring-row", 10), mv("knee-raise", 8), mv("bird-dog", 8)]
PULL_2 = [mv("dead-hang", 25), mv("scap-pull", 8), mv("negative-pull-up", 3), mv("ring-row", 10), mv("knee-raise", 8)]
PULL_3 = [mv("scap-pull", 8), mv("banded-pull-up", 5), mv("negative-pull-up", 3), mv("ring-row", 12), mv("knee-raise", 10)]

REPRISE = dict(
    id="reprise", name="Reprise course en douceur", weeks_label="6 semaines", per_week="3 à 5 séances", color="lime",
    desc="Après une blessure ou une coupure. Mobilité quotidienne, course-marche, muscu sans charge sur le dos, puis retour progressif au rythme normal.",
    tags=["Mobilité", "Course", "Muscu"],
    gates=["Mobilité sciatique faite au moins 4 fois cette semaine", "Douleur ≤ 2/10 au quotidien depuis 7 jours",
           "Plus de douleur qui descend dans la jambe", "Feu vert du médecin ou du kiné"],
    rules=["Douleur > 3/10 pendant une séance ou le lendemain : la séance suivante devient une mobilité sciatique.",
           "Douleur qui descend dans la jambe : arrêt de la course et de la muscu, mobilité seulement, et avis médical.",
           "Une séance manquée n'est jamais rattrapée en doublant une journée."],
    phases=[dict(name="Réactivation", weeks=[1, 2], color="lime"), dict(name="Reconstruction", weeks=[3, 4], color="blue"),
            dict(name="Retour au rythme", weeks=[5, 6], color="orange")],
    weeks=[
        dict(n=1, criteria=dict(sessions=3, pain=2, runHr=0.5), sessions=[
            run(0, "Course-marche 20'", 180, 6, 60, 120, 120, key=True),
            strength(1, "Muscu sans charge axiale", 2, 60, MUSCU_1, 35, key=True),
            mob(2, "Mobilité sciatique", "cl-sciatique", 15, "+ marche 30' si tout va bien"),
            run(3, "Course-marche 20'", 180, 6, 60, 120, 120),
            strength(4, "Tractions et gainage", 2, 60, PULL_1, 30, kind="pull", key=True, warm="act-haut", cool="cl-sciatique"),
        ]),
        dict(n=2, criteria=dict(sessions=4, pain=2, runHr=0.5), sessions=[
            run(0, "Course-marche 24'", 180, 8, 120, 60, 120, key=True),
            strength(1, "Muscu sans charge axiale", 3, 60, MUSCU_1, 40, key=True),
            mob(2, "Mobilité sciatique", "cl-sciatique", 15, "+ marche 30'"),
            run(3, "Course-marche 24'", 180, 8, 120, 60, 120),
            strength(4, "Tractions et gainage", 3, 60, PULL_1, 30, kind="pull", key=True, warm="act-haut", cool="cl-sciatique"),
        ]),
        dict(n=3, criteria=dict(sessions=4, pain=2, runHr=0.5), sessions=[
            run(0, "Course-marche 30'", 180, 6, 240, 60, 120, key=True),
            strength(1, "Muscu haltères", 3, 75, MUSCU_2, 40, key=True),
            strength(2, "Tractions et gainage", 3, 60, PULL_2, 30, kind="pull", key=True, warm="act-haut", cool="cl-sciatique"),
            run(3, "Course-marche 30'", 180, 6, 240, 60, 120),
            mob(4, "Mobilité sciatique", "cl-sciatique", 15, "+ marche 30'"),
        ]),
        dict(n=4, criteria=dict(sessions=4, pain=2, runHr=0.5), sessions=[
            run(0, "Course continue 25'", 300, 1, 1200, 0, 120, key=True),
            strength(1, "Muscu haltères", 3, 75, MUSCU_2, 40, key=True),
            strength(2, "Tractions et gainage", 3, 60, PULL_2, 30, kind="pull", key=True, warm="act-haut", cool="cl-sciatique"),
            run(3, "Course continue 30'", 300, 1, 1500, 0, 120),
            dict(d=4, kind="wod", title="WOD léger 20'", detail="EMOM sans charge lourde", min=35, key=False,
                 wod=dict(format="emom", minutes=16, every=60, emom="alternate", moves=[mv("kb-swing", 10, 16), mv("push-up", 8), mv("air-squat", 12), mv("ring-row", 8)],
                          warmup=dict(protocol="act-wod", minutes=8), cooldown=dict(protocol="cl-sciatique", minutes=8))),
        ]),
        dict(n=5, criteria=dict(sessions=4, pain=2, runHr=0.5), sessions=[
            run(0, "Course 30'", 300, 1, 1500, 0, 180, key=True),
            strength(1, "Muscu complète", 3, 90, MUSCU_3, 45, key=True),
            strength(2, "Tractions", 4, 75, PULL_3, 30, kind="pull", key=True, warm="act-haut", cool="rec-muscu"),
            run(3, "Course 30'", 300, 1, 1500, 0, 180),
            run(4, "Sortie longue 40'", 300, 1, 2100, 0, 300, key=True, kind="long"),
        ]),
        dict(n=6, criteria=dict(sessions=4, pain=2, runHr=0.5), sessions=[
            run(0, "Course 35'", 300, 1, 1800, 0, 180, key=True),
            strength(1, "Muscu complète", 4, 90, MUSCU_3, 50, key=True),
            dict(d=2, kind="wod", title="WOD 20'", detail="AMRAP modéré", min=40, key=False,
                 wod=dict(format="amrap", minutes=15, moves=[mv("banded-pull-up", 5), mv("push-up", 10), mv("goblet-squat", 12, 16), mv("kb-swing", 12, 16)],
                          warmup=dict(protocol="act-wod", minutes=8), cooldown=dict(protocol="rec-wod", minutes=8))),
            run(3, "Course 30'", 300, 1, 1500, 0, 180),
            run(4, "Sortie longue 50'", 300, 1, 2700, 0, 300, key=True, kind="long"),
        ]),
    ],
)

# ---------- Reprise : tout refortifier (8 semaines, sans course) ----------
def S(key, sets, reps, load=None):
    return {k: v for k, v in dict(key=key, sets=sets, reps=reps, load=load).items() if v is not None}


def series(d, title, moves, minutes, kind="strength", key=False, rest=75, warm="act-bas", cool="cl-sciatique"):
    return dict(d=d, kind=kind, title=title, min=minutes, key=key, detail=None,
                wod=dict(format="sets", rest=rest, moves=moves, warmup=dict(protocol=warm, minutes=8), cooldown=dict(protocol=cool, minutes=8)),
                _s=[(m["key"], m["sets"], m["reps"], m.get("load")) for m in moves])


def metcon(d, title, wod, minutes, detail, key=False, warm="act-wod", cool="cl-sciatique"):
    return dict(d=d, kind="wod", title=title, detail=detail, min=minutes, key=key,
                wod=dict(wod, warmup=dict(protocol=warm, minutes=8), cooldown=dict(protocol=cool, minutes=8)))


def week_force(n, sess, crit):
    return dict(n=n, criteria=dict(sessions=crit, pain=2, runHr=0), sessions=sess)


# charges : reprise après 5 semaines d'arrêt, ~60-70 % des charges de travail d'août, +2,5 kg max par séance sur les tirages et charnières (dos)
FORCE = dict(
    id="reprise-force", name="Reprise : tout refortifier", weeks_label="8 semaines", per_week="3 à 5 séances", color="lime",
    desc="Après la sciatique, sans course : muscu haltères puis barre, tractions élastiques, metcons à faible impact. Les marches avec Willow assurent le foncier.",
    tags=["Muscu", "Tractions", "WOD", "Mobilité"],
    gates=["Plus de douleur sciatique au quotidien", "Plus de douleur qui descend dans la jambe", "Feu vert du médecin ou du kiné"],
    rules=["Échauffement libre en plus : 10 à 15' de tapis (marche rapide ou course très facile, FC < 130).",
           "À partir de la semaine 6, si tout va bien : une séance Apple Fitness+ tapis possible à la place du metcon.",
           "Douleur > 2/10 pendant une séance ou le lendemain : la séance suivante devient une mobilité sciatique.",
           "Charnière de hanche et rowing (RDL, rowing barre, swing) : +2,5 kg maximum d'une séance à l'autre.",
           "Tractions : on avance d'un palier d'élastique seulement après 2 séances de 3 × 6 propres.",
           "Une séance manquée n'est jamais rattrapée en doublant une journée."],
    phases=[dict(name="Réactivation", weeks=[1, 2], color="lime"), dict(name="Reconstruction", weeks=[3, 4], color="blue"),
            dict(name="Semaine allégée", weeks=[5], color="pink"), dict(name="Retour à la barre", weeks=[6, 7, 8], color="orange")],
    weeks=[
        week_force(1, [
            series(1, "Full body haltères", [S("goblet-squat", 3, 10, 16), S("db-rdl", 3, 10, 12.5), S("db-bench", 3, 10, 15), S("db-row", 3, 10, 17.5), S("glute-bridge", 3, 12), S("bird-dog", 2, 8)], 45, key=True),
            series(3, "Tractions et gainage", [S("scap-pull", 3, 8), S("banded-pull-up", 3, 5), S("ring-row", 3, 10), S("dead-hang", 3, 20), S("knee-raise", 3, 8), S("bird-dog", 2, 8)], 40, kind="pull", key=True, warm="act-haut"),
            metcon(4, "EMOM doux 12'", dict(format="emom", minutes=12, every=60, emom="alternate", moves=[mv("step-up", 10), mv("push-up", 8), mv("ring-row", 10), mv("air-squat", 12)]), 35, "Step-up, pompes, rowing TRX, squats · rythme confortable"),
        ], 2),
        week_force(2, [
            series(0, "Full body haltères", [S("goblet-squat", 3, 12, 16), S("db-rdl", 3, 10, 15), S("db-bench", 3, 10, 17.5), S("db-row", 3, 10, 20), S("glute-bridge", 3, 15), S("bird-dog", 3, 8)], 45, key=True),
            series(2, "Tractions et gainage", [S("scap-pull", 3, 8), S("banded-pull-up", 3, 6), S("negative-pull-up", 2, 3), S("ring-row", 3, 12), S("dead-hang", 3, 25), S("knee-raise", 3, 10)], 40, kind="pull", key=True, warm="act-haut"),
            metcon(4, "EMOM 16'", dict(format="emom", minutes=16, every=60, emom="alternate", moves=[mv("kb-swing", 10, 16), mv("push-up", 10), mv("ring-row", 10), mv("goblet-squat", 10, 16)]), 40, "Swing, pompes, rowing TRX, goblet squat"),
        ], 3),
        week_force(3, [
            series(0, "Bas du corps haltères", [S("goblet-squat", 4, 10, 20), S("db-rdl", 3, 10, 17.5), S("reverse-lunge", 3, 8, 12.5), S("glute-bridge", 3, 15), S("knee-raise", 3, 10)], 45, key=True),
            series(1, "Tractions et haut du corps", [S("scap-pull", 2, 8), S("banded-pull-up", 4, 5), S("db-press", 3, 10, 17.5), S("db-row", 3, 10, 22.5), S("push-up", 3, 12), S("dead-hang", 3, 30)], 45, kind="pull", key=True, warm="act-haut"),
            metcon(3, "AMRAP 12'", dict(format="amrap", minutes=12, moves=[mv("kb-swing", 12, 16), mv("ring-row", 10), mv("goblet-squat", 10, 16), mv("push-up", 8)]), 35, "Swing, rowing TRX, goblet squat, pompes"),
            series(4, "Full body et core", [S("db-bench", 3, 10, 20), S("db-thruster", 3, 10, 12.5), S("farmer-carry", 3, 40, 22.5), S("rollout", 3, 6), S("kb-windmill", 2, 6, 6)], 40, warm="act-wod"),
        ], 3),
        week_force(4, [
            series(0, "Bas du corps haltères", [S("goblet-squat", 4, 10, 22.5), S("db-rdl", 3, 10, 20), S("reverse-lunge", 3, 10, 12.5), S("glute-bridge", 3, 15), S("knee-raise", 3, 12)], 45, key=True),
            series(1, "Tractions et haut du corps", [S("scap-pull", 2, 8), S("banded-pull-up", 4, 6), S("negative-pull-up", 2, 3), S("db-press", 3, 10, 20), S("db-row", 3, 12, 22.5), S("push-up", 3, 15)], 45, kind="pull", key=True, warm="act-haut"),
            metcon(3, "AMRAP 15'", dict(format="amrap", minutes=15, moves=[mv("kb-swing", 15, 16), mv("banded-pull-up", 5), mv("goblet-squat", 12, 16), mv("burpee", 6)]), 40, "Swing, tractions élastique, goblet squat, burpees"),
            series(4, "Full body et core", [S("db-bench", 3, 10, 22.5), S("db-thruster", 3, 10, 15), S("farmer-carry", 3, 40, 22.5), S("rollout", 3, 8), S("kb-windmill", 3, 6, 6)], 40, warm="act-wod"),
        ], 3),
        week_force(5, [
            series(0, "Full body allégé", [S("goblet-squat", 2, 10, 20), S("db-rdl", 2, 10, 17.5), S("db-bench", 2, 10, 20), S("db-row", 2, 10, 22.5), S("glute-bridge", 2, 15)], 35, key=True),
            series(2, "Tractions et gainage", [S("scap-pull", 2, 8), S("banded-pull-up", 3, 6), S("ring-row", 2, 12), S("knee-raise", 2, 12)], 30, kind="pull", key=True, warm="act-haut"),
            dict(d=4, kind="mobility", title="Mobilité sciatique", detail="+ marche avec Willow", min=15, key=False, mob=dict(protocol="cl-sciatique", minutes=15)),
        ], 2),
        week_force(6, [
            series(0, "Force bas du corps (barre)", [S("back-squat", 4, 8, 60), S("rdl", 3, 10, 45), S("reverse-lunge", 3, 10, 12.5), S("glute-bridge", 3, 15)], 50, key=True, rest=120),
            series(1, "Tractions et haut (barre)", [S("scap-pull", 2, 8), S("banded-pull-up", 4, 6), S("strict-press", 4, 8, 42.5), S("barbell-row", 3, 10, 40), S("db-bench", 3, 10, 22.5)], 50, kind="pull", key=True, warm="act-haut", rest=90),
            metcon(3, "EMOM olympique 16'", dict(format="emom", minutes=16, every=60, emom="alternate", moves=[mv("power-clean", 4, 35), mv("front-squat", 5, 35), mv("push-press", 5, 35), mv("burpee", 8)]), 40, "Power clean, front squat, push press @ 35 kg, burpees · ou Apple Fitness+ tapis"),
            series(4, "Full body et core", [S("db-thruster", 3, 10, 15), S("farmer-carry", 3, 40, 22.5), S("rollout", 3, 8), S("kb-windmill", 3, 6, 6), S("db-pullover", 3, 10, 10)], 40, warm="act-wod"),
        ], 3),
        week_force(7, [
            series(0, "Force bas du corps (barre)", [S("back-squat", 4, 8, 65), S("rdl", 3, 10, 47.5), S("reverse-lunge", 3, 10, 15), S("glute-bridge", 3, 15)], 50, key=True, rest=120),
            series(1, "Tractions et haut (barre)", [S("scap-pull", 2, 8), S("banded-pull-up", 4, 6), S("strict-press", 4, 8, 45), S("barbell-row", 3, 10, 42.5), S("db-bench", 3, 10, 22.5)], 50, kind="pull", key=True, warm="act-haut", rest=90),
            metcon(2, "AMRAP 15'", dict(format="amrap", minutes=15, moves=[mv("db-snatch", 10, 17.5), mv("banded-pull-up", 6), mv("goblet-squat", 12, 16), mv("burpee", 8)]), 40, "Arraché haltère, tractions élastique, goblet squat, burpees"),
            series(3, "Full body et core", [S("db-thruster", 3, 10, 17.5), S("farmer-carry", 3, 40, 22.5), S("rollout", 3, 10), S("kb-windmill", 3, 6, 16), S("db-pullover", 3, 10, 12.5)], 40, warm="act-wod"),
            metcon(4, "EMOM 12' léger", dict(format="emom", minutes=12, every=60, emom="alternate", moves=[mv("kb-swing", 15, 16), mv("push-up", 12), mv("ring-row", 12)]), 30, "Swing, pompes, rowing TRX · ou Apple Fitness+ tapis"),
        ], 4),
        week_force(8, [
            series(0, "Force bas du corps (barre)", [S("back-squat", 4, 8, 70), S("rdl", 3, 10, 50), S("reverse-lunge", 3, 10, 15), S("glute-bridge", 3, 15)], 50, key=True, rest=120),
            series(1, "Tractions et haut (barre)", [S("scap-pull", 2, 8), S("banded-pull-up", 4, 7), S("strict-press", 4, 8, 47.5), S("barbell-row", 3, 10, 45), S("db-bench", 3, 12, 22.5)], 50, kind="pull", key=True, warm="act-haut", rest=90),
            metcon(2, "Test : Cindy adaptée", dict(format="amrap", minutes=20, moves=[mv("banded-pull-up", 5), mv("push-up", 10), mv("air-squat", 15)]), 40, "AMRAP 20' : 5 tractions élastique, 10 pompes, 15 squats · note ton nombre de tours", key=True),
            series(3, "Full body et core", [S("db-thruster", 3, 10, 17.5), S("farmer-carry", 3, 40, 22.5), S("rollout", 3, 10), S("kb-windmill", 3, 6, 16), S("db-pullover", 3, 10, 12.5)], 40, warm="act-wod"),
            metcon(4, "EMOM olympique 20'", dict(format="emom", minutes=20, every=60, emom="alternate", moves=[mv("power-clean", 4, 40), mv("front-squat", 5, 40), mv("push-press", 5, 40), mv("burpee", 8)]), 45, "Power clean, front squat, push press @ 40 kg, burpees · ou Apple Fitness+ tapis"),
        ], 4),
    ],
)

# Plans dont le contenu détaillé reste à rédiger (affichés dans la bibliothèque)
OTHERS = [
    dict(id="semi", name="Prépa semi", weeks_label="16 semaines", per_week="5 séances", color="blue", tags=["Course", "Muscu"], draft=True,
         desc="Base aérobie, seuil, sortie longue jusqu'à 1 h 50. Muscu d'entretien. Date de course à fixer."),
    dict(id="tractions", name="Tractions 0 → 5", weeks_label="8 semaines", per_week="2 séances dédiées", color="pink", tags=["Tractions"], draft=True, combinable=True,
         desc="Négatives, élastiques dégressifs, suspension et scapulas. À combiner avec n'importe quel autre plan."),
    dict(id="densification", name="Densification muscu", weeks_label="8 semaines", per_week="3 muscu + 2 course", color="orange", tags=["Muscu", "Course"], draft=True,
         desc="Semaines A/B, upper/lower/core, charges en progression double. Course en entretien."),
    dict(id="base", name="Base aérobie", weeks_label="8 semaines", per_week="3 à 4 courses", color="blue", tags=["Course"], draft=True,
         desc="Uniquement de l'endurance fondamentale, +10 % de minutes par semaine, une semaine allégée sur quatre."),
    dict(id="hybride", name="Hybride CrossFit", weeks_label="6 semaines", per_week="5 séances", color="pink", tags=["WOD", "Force", "Course"], draft=True,
         desc="WOD courts, force, gymnastique adaptée à ton niveau, une sortie longue par semaine."),
]

if __name__ == "__main__":
    R = Path(__file__).resolve().parent.parent
    wm = json.loads((R / "src/data/wods.json").read_text())["moves"]
    names = {k: v["fr"] for k, v in wm.items()}
    from rehab_content import REHAB
    U = {"s": " s", "m": " m"}
    for plan in REHAB:
        for w in plan["weeks"]:
            for x in w["sessions"]:
                sets = x.pop("_s")
                x["detail"] = ", ".join(f"{names[k]} {n}×{r}{U.get(wm[k]['unit'], '')}" + (f" @ {str(l).replace('.', ',')} kg" if l else "") for k, n, r, l in sets)
                # durée réelle : échauffement + séries (≈ 4 s par rep, repos compris) + retour au calme, arrondie à 5'
                main = sum(n * ((r if wm[k]["unit"] == "s" else r * 4) + x["wod"]["rest"]) for k, n, r, l in sets) / 60
                x["min"] = int(5 * round((x["wod"]["warmup"]["minutes"] + main + x["wod"]["cooldown"]["minutes"]) / 5))
            ms = [x["min"] for x in w["sessions"]]
        allm = [x["min"] for w in plan["weeks"] for x in w["sessions"]]
        plan["per_week"] = f"3 séances de {min(allm)} à {max(allm)}'" if min(allm) != max(allm) else f"3 séances de {allm[0]}'"
        for k, cands in plan["subs"].items():
            for c in cands: assert c in names, (plan["id"], c)
    for w in FORCE["weeks"]:
        for s in w["sessions"]:
            if "_s" in s:
                s["detail"] = ", ".join(f"{names[k]} {n}×{r}" + (f" @ {str(l).replace('.', ',')} kg" for l in [l] if l).__next__() if l else f"{names[k]} {n}×{r}" for k, n, r, l in s.pop("_s"))
            for m in s.get("wod", {}).get("moves", []):
                assert m["key"] in names, m
    for w in REPRISE["weeks"]:
        for s in w["sessions"]:
            if "_d" in s:
                s["detail"] = ", ".join(names[k] for k in s.pop("_d").split(", "))
                for m in s["wod"]["moves"]:
                    assert m["key"] in names, m
    # contrôle : pas deux fois le même geste dans une séance
    from wod_content import FAMILY_OF
    clash = []
    for plan in [FORCE, REPRISE, *OTHERS, *REHAB]:
        for w in plan.get("weeks", []):
            for x in w["sessions"]:
                seen = {}
                for m in (x.get("wod") or {}).get("moves", []):
                    f = FAMILY_OF.get(m["key"], m["key"])
                    if f in seen: clash.append((plan["id"], w["n"], x["title"], seen[f], m["key"]))
                    seen[f] = m["key"]
    for c in clash: print("! même geste :", c)
    (R / "src/data/plans.json").write_text(json.dumps([FORCE, REPRISE, *OTHERS, *REHAB], ensure_ascii=False, separators=(",", ":")))
    print("plans.json :", 2 + len(OTHERS), "plans,", len(REHAB), "rééducations,", sum(len(w["sessions"]) for w in REPRISE["weeks"]), "séances dans Reprise")
