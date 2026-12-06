"""Plans de rééducation (2 à 4 semaines) : programmes de reprise après un bobo sans complication.

Ils tournent en parallèle du plan principal : 3 séances courtes par semaine (jours 0, 2, 4 à partir du démarrage),
un protocole « bobo » de la page Mobilité en échauffement et en retour au calme, du renfo en partie principale.
On ne progresse que si la douleur reste ≤ 3/10 pendant l'effort et revient à la normale le lendemain.
`subs` : mouvements du plan principal remplacés tant que la rééducation est en cours (premier candidat libre dans la séance).
"""


def S(key, sets, reps, load=None):
    return {k: v for k, v in dict(key=key, sets=sets, reps=reps, load=load).items() if v is not None}


def rs(d, title, warm, moves, minutes, rest=45, warm_min=8, cool=None, cool_min=3, key=True):
    return dict(d=d, kind="rehab", title=title, min=minutes, key=key, detail=None,
                wod=dict(format="sets", rest=rest, moves=moves, warmup=dict(protocol=warm, minutes=warm_min),
                         cooldown=dict(protocol=cool or warm, minutes=cool_min)),
                _s=[(m["key"], m["sets"], m["reps"], m.get("load")) for m in moves])


def week(n, sess, crit=2, pain=3):
    return dict(n=n, criteria=dict(sessions=crit, pain=pain, runHr=0), sessions=sess)


def three(n, title, warm, moves, minutes, **kw):
    """Même séance 3 fois dans la semaine (jours 0, 2, 4) : c'est la répétition qui fait progresser."""
    return week(n, [rs(d, f"{title} {k + 1}/3", warm, moves, minutes, **kw) for k, d in enumerate((0, 2, 4))])


COMMON = [
    "Douleur ≤ 3/10 pendant l'effort et revenue à ton niveau habituel le lendemain matin : tu avances. Sinon, refais la semaine.",
    "En parallèle du plan principal : les mouvements qui chargent la zone y sont remplacés tant que la rééducation est en cours.",
    "Une séance manquée se décale, elle ne se double pas.",
]
NO_JUMP = {"burpee": ["push-up", "dead-bug"], "box-jump": ["step-up", "glute-bridge"], "double-under": ["sl-balance"], "jump-rope": ["sl-balance"],
           "single-under": ["sl-balance"], "lateral-hop": ["sl-balance"], "pogo": ["calf-raise"]}

REHAB = [
    dict(id="rehab-cheville", name="Entorse de cheville", zone="cheville", weeks_label="4 semaines", per_week="3 séances de 25'", color="orange",
         tags=["Rééducation", "Cheville"], category="rehab", protocol="bobo-cheville",
         desc="Entorse légère à modérée, à partir de 48 à 72 h : amplitude, mollets, équilibre, puis retour progressif aux appuis et aux sauts.",
         gates=["Impossible de faire 4 pas juste après l'entorse, ou encore aujourd'hui", "Douleur à la pression sur l'os (malléole, bord du pied)",
                "Gros gonflement ou hématome qui s'étend", "Sensation que la cheville se dérobe à la marche"],
         rules=["Les jours sans séance : protocole Bobo « Cheville » en 3' ou 8'.", *COMMON, "Semaine 4 : les sauts seulement si l'équilibre sur une jambe tient 45 s sans souci."],
         subs={**NO_JUMP, "kb-swing": ["glute-bridge", "dead-bug"]},
         phases=[dict(name="Amplitude", weeks=[1], color="lime"), dict(name="Renfo", weeks=[2], color="blue"),
                 dict(name="Équilibre", weeks=[3], color="pink"), dict(name="Appuis", weeks=[4], color="orange")],
         weeks=[
             three(1, "Cheville · amplitude", "bobo-cheville", [S("ankle-band", 2, 10), S("calf-raise", 3, 12), S("tibialis-raise", 2, 15), S("sl-balance", 3, 30), S("glute-bridge", 2, 12)], 25),
             three(2, "Cheville · renfo", "bobo-cheville", [S("ankle-band", 3, 12), S("sl-calf-raise", 3, 10), S("tibialis-raise", 3, 15), S("sl-balance", 3, 40), S("split-squat", 3, 8, 8), S("side-leg-raise", 2, 12)], 28),
             three(3, "Cheville · équilibre", "bobo-cheville", [S("sl-calf-raise", 3, 12), S("step-down", 3, 8), S("sl-rdl", 3, 8, 8), S("sl-balance", 3, 45), S("tibialis-raise", 3, 15)], 28),
             three(4, "Cheville · appuis", "bobo-cheville", [S("pogo", 3, 20), S("lateral-hop", 3, 8), S("sl-calf-raise", 3, 15), S("sl-rdl", 3, 10, 10), S("step-up", 3, 10)], 30),
         ]),
    dict(id="rehab-lumbago", name="Après un lumbago", zone="bas du dos", weeks_label="3 semaines", per_week="3 séances de 25'", color="orange",
         tags=["Rééducation", "Dos"], category="rehab", protocol="bobo-dos",
         desc="Quand la phase aiguë est passée : gainage McGill, charnière de hanche, puis retour aux charges légères. Marche quotidienne conseillée.",
         gates=["Perte de force ou de sensibilité dans une jambe", "Fourmillements entre les jambes, troubles urinaires ou intestinaux",
                "Douleur qui réveille la nuit ou qui s'aggrave de jour en jour", "Fièvre, ou après une chute ou un choc"],
         rules=["Marche tous les jours (Willow compte) : c'est le meilleur traitement du dos.", "Les jours sans séance : protocole Bobo « Bas du dos raide » en 8'.", *COMMON,
                "Pas de flexion du dos chargée (sit-ups, soulevé de terre dos rond) pendant 3 semaines."],
         subs={"back-squat": ["goblet-squat"], "front-squat": ["goblet-squat"], "rdl": ["db-rdl", "glute-bridge"], "barbell-row": ["db-row", "ring-row"],
               "kb-swing": ["glute-bridge", "dead-bug"], "rollout": ["dead-bug"], "sit-up": ["dead-bug"], "power-clean": ["goblet-squat", "glute-bridge"],
               "db-snatch": ["glute-bridge", "dead-bug"], "kb-windmill": ["side-plank"], "burpee": ["push-up", "dead-bug"]},
         phases=[dict(name="Gainage", weeks=[1], color="lime"), dict(name="Charnière", weeks=[2], color="blue"), dict(name="Charges légères", weeks=[3], color="orange")],
         weeks=[
             three(1, "Dos · gainage", "bobo-dos", [S("mcgill-curl-up", 3, 6), S("side-plank", 3, 15), S("bird-dog", 3, 8), S("glute-bridge", 3, 12)], 25),
             three(2, "Dos · charnière", "bobo-dos", [S("mcgill-curl-up", 3, 8), S("side-plank", 3, 25), S("dead-bug", 3, 8), S("db-rdl", 3, 10, 8), S("goblet-squat", 3, 10, 12)], 28),
             three(3, "Dos · charges légères", "bobo-dos", [S("goblet-squat", 3, 10, 16), S("db-rdl", 3, 10, 12.5), S("sl-glute-bridge", 3, 10), S("farmer-carry", 3, 30, 16), S("side-plank", 3, 30), S("bird-dog", 2, 10)], 30),
         ]),
    dict(id="rehab-sciatique", name="Après une sciatique", zone="sciatique", weeks_label="4 semaines", per_week="3 séances de 25'", color="orange",
         tags=["Rééducation", "Dos", "Sciatique"], category="rehab", protocol="cl-sciatique",
         desc="Ton protocole sciatique, puis gainage, puis retour progressif aux charges. Utile si ça revient.",
         gates=["Perte de force dans une jambe (pied qui tombe, genou qui lâche)", "Perte de sensibilité entre les jambes, troubles urinaires ou intestinaux",
                "Douleur dans la jambe qui s'aggrave de jour en jour", "Douleur la nuit qui ne se calme pas en changeant de position"],
         rules=["Si la douleur descend plus bas dans la jambe pendant un mouvement : passe au suivant.", "Les jours sans séance : protocole « Sciatique, en douceur » en 8'.", *COMMON],
         subs={"back-squat": ["goblet-squat"], "front-squat": ["goblet-squat"], "rdl": ["db-rdl", "glute-bridge"], "barbell-row": ["db-row", "ring-row"],
               "kb-swing": ["glute-bridge", "dead-bug"], "rollout": ["dead-bug"], "sit-up": ["dead-bug"], "power-clean": ["goblet-squat", "glute-bridge"],
               "db-snatch": ["glute-bridge", "dead-bug"], "burpee": ["push-up", "dead-bug"]},
         phases=[dict(name="Apaiser", weeks=[1], color="lime"), dict(name="Gainage", weeks=[2], color="blue"), dict(name="Charnière", weeks=[3], color="pink"), dict(name="Charges", weeks=[4], color="orange")],
         weeks=[
             three(1, "Sciatique · apaiser", "cl-sciatique", [S("glute-bridge", 3, 10), S("bird-dog", 3, 6), S("mcgill-curl-up", 2, 6), S("side-plank", 2, 15)], 25, warm_min=15),
             three(2, "Sciatique · gainage", "cl-sciatique", [S("glute-bridge", 3, 12), S("bird-dog", 3, 8), S("mcgill-curl-up", 3, 8), S("side-plank", 3, 20), S("dead-bug", 3, 8)], 25),
             three(3, "Sciatique · charnière", "cl-sciatique", [S("db-rdl", 3, 10, 8), S("goblet-squat", 3, 10, 12), S("side-plank", 3, 25), S("dead-bug", 3, 10), S("farmer-carry", 3, 30, 12.5)], 28),
             three(4, "Sciatique · charges", "cl-sciatique", [S("goblet-squat", 3, 10, 16), S("db-rdl", 3, 10, 15), S("split-squat", 3, 8, 8), S("db-row", 3, 10, 15), S("side-plank", 3, 30)], 30),
         ]),
    dict(id="rehab-cou", name="Cou et torticolis à répétition", zone="cou", weeks_label="2 semaines", per_week="3 séances de 20'", color="orange",
         tags=["Rééducation", "Cou"], category="rehab", protocol="bobo-torticolis",
         desc="Mobilité du cou, renfo des muscles profonds, haut du dos : pour ne plus se réveiller bloqué.",
         gates=["Fièvre, mal de tête violent ou inhabituel, nausées", "Fourmillements, perte de force ou de sensibilité dans un bras",
                "Vertiges, troubles de la vue ou de la parole", "Après un choc ou une chute"],
         rules=["Les jours sans séance : protocole Bobo « Nuque et épaules tendues » en 3' (pause bureau).", *COMMON],
         subs={"strict-press": ["db-bench", "push-up"], "push-press": ["db-bench", "push-up"], "farmer-carry": ["side-plank"]},
         phases=[dict(name="Mobilité et renfo profond", weeks=[1], color="lime"), dict(name="Haut du dos", weeks=[2], color="blue")],
         weeks=[
             three(1, "Cou · renfo profond", "bobo-torticolis", [S("chin-tuck", 3, 10), S("neck-iso", 3, 20), S("band-pull-apart", 3, 15), S("floor-y", 2, 8)], 20),
             three(2, "Cou · haut du dos", "bobo-nuque", [S("chin-tuck", 3, 12), S("neck-iso", 3, 30), S("band-pull-apart", 3, 15), S("floor-t", 3, 10), S("db-row", 3, 10, 15)], 22),
         ]),
    dict(id="rehab-achille", name="Tendon d'Achille", zone="tendon d'Achille", weeks_label="4 semaines", per_week="3 séances de 20'", color="orange",
         tags=["Rééducation", "Tendon"], category="rehab", protocol="bobo-achille",
         desc="Tendon douloureux à l'effort : isométriques qui calment, puis montées sur pointes lentes et lourdes, puis petits sauts.",
         gates=["Claquement entendu ou senti, comme un coup de pied derrière le talon", "Impossible de monter sur la pointe du pied",
                "Bosse ou creux sur le tendon", "Tendon rouge, chaud, très gonflé"],
         rules=["Un tendon aime la charge lente : 3 s pour monter, 3 s pour descendre.", "Le matin, une raideur de quelques minutes est normale ; une raideur plus longue que d'habitude = refaire la semaine.", *COMMON],
         subs={**NO_JUMP},
         phases=[dict(name="Isométriques", weeks=[1], color="lime"), dict(name="Lent et lourd", weeks=[2, 3], color="blue"), dict(name="Ressort", weeks=[4], color="orange")],
         weeks=[
             three(1, "Achille · isométriques", "bobo-achille", [S("calf-iso", 5, 45), S("tibialis-raise", 2, 15), S("sl-balance", 2, 30), S("glute-bridge", 2, 12)], 20),
             three(2, "Achille · lent et lourd", "bobo-achille", [S("calf-raise", 3, 15), S("bent-knee-calf-raise", 3, 12), S("tibialis-raise", 3, 15), S("sl-balance", 3, 30)], 22),
             three(3, "Achille · une jambe", "bobo-achille", [S("ecc-calf", 3, 12), S("bent-knee-calf-raise", 3, 15), S("sl-rdl", 3, 8, 8), S("tibialis-raise", 3, 15)], 22),
             three(4, "Achille · ressort", "bobo-achille", [S("sl-calf-raise", 4, 10, 10), S("bent-knee-calf-raise", 3, 15), S("pogo", 3, 20), S("sl-balance", 2, 45)], 25),
         ]),
    dict(id="rehab-coude", name="Coude (tennis ou golfeur)", zone="coude", weeks_label="4 semaines", per_week="3 séances de 20'", color="orange",
         tags=["Rééducation", "Coude", "Tractions"], category="rehab", protocol="bobo-poignets",
         desc="Tendons du coude irrités (souvent par les tractions ou le TRX) : isométriques, excentriques, puis retour progressif à la suspension.",
         gates=["Coude gonflé, chaud ou rouge", "Après une chute ou un choc", "Fourmillements dans les doigts", "Impossible de tendre ou de plier complètement le coude"],
         rules=["Charge légère : on cherche à faire travailler le tendon, pas à le soulever lourd.", *COMMON],
         subs={"negative-pull-up": ["scap-pull", "ring-row"], "dead-hang": ["band-pull-apart", "scap-pull"], "farmer-carry": ["side-plank"],
               "kb-windmill": ["side-plank"], "toes-to-bar": ["dead-bug"], "knee-raise": ["dead-bug"]},
         phases=[dict(name="Isométriques", weeks=[1], color="lime"), dict(name="Excentriques", weeks=[2, 3], color="blue"), dict(name="Suspension", weeks=[4], color="orange")],
         weeks=[
             three(1, "Coude · isométriques", "bobo-poignets", [S("wrist-iso-ext", 5, 45), S("wrist-curl", 3, 15, 2), S("band-er", 3, 12), S("band-pull-apart", 3, 15)], 20),
             three(2, "Coude · excentriques", "bobo-poignets", [S("reverse-wrist-curl", 3, 15, 2), S("wrist-curl", 3, 15, 3), S("band-er", 3, 15), S("band-pull-apart", 3, 15)], 20),
             three(3, "Coude · tirage", "bobo-poignets", [S("reverse-wrist-curl", 3, 15, 4), S("ring-row", 3, 10), S("scap-pull", 3, 8), S("band-er", 3, 15)], 22),
             three(4, "Coude · suspension", "bobo-poignets", [S("reverse-wrist-curl", 3, 15, 5), S("ring-row", 3, 12), S("banded-pull-up", 3, 5), S("dead-hang", 3, 20)], 25),
         ]),
    dict(id="rehab-genou", name="Genou (devant du genou)", zone="genou", weeks_label="4 semaines", per_week="3 séances de 25'", color="orange",
         tags=["Rééducation", "Genou"], category="rehab", protocol="bobo-genou",
         desc="Douleur autour de la rotule (escaliers, squat, course) : isométriques, fessiers, puis squat et fentes progressifs.",
         gates=["Genou qui gonfle après l'effort", "Genou qui se bloque ou qui se dérobe", "Après une torsion avec craquement", "Douleur au repos ou la nuit"],
         rules=["Squat et fentes dans l'amplitude confortable : plus profond seulement quand ça ne tire plus.", *COMMON],
         subs={"back-squat": ["goblet-squat", "glute-bridge"], "front-squat": ["goblet-squat", "glute-bridge"], "reverse-lunge": ["sl-glute-bridge", "glute-bridge"],
               "lunge": ["sl-glute-bridge"], "pistol": ["step-up"], **NO_JUMP, "db-thruster": ["db-press", "push-up"]},
         phases=[dict(name="Isométriques", weeks=[1], color="lime"), dict(name="Contrôle", weeks=[2], color="blue"), dict(name="Squat", weeks=[3], color="pink"), dict(name="Fentes", weeks=[4], color="orange")],
         weeks=[
             three(1, "Genou · isométriques", "bobo-genou", [S("wall-sit", 5, 45), S("clamshell", 3, 15), S("side-leg-raise", 3, 12), S("glute-bridge", 3, 15), S("calf-raise", 2, 15)], 25),
             three(2, "Genou · contrôle", "bobo-genou", [S("wall-sit", 4, 45), S("step-down", 3, 8), S("sl-glute-bridge", 3, 10), S("clamshell", 3, 15)], 25),
             three(3, "Genou · squat", "bobo-genou", [S("goblet-squat", 3, 10, 12), S("step-down", 3, 10), S("split-squat", 3, 8, 8), S("side-leg-raise", 3, 15)], 28),
             three(4, "Genou · fentes", "bobo-genou", [S("goblet-squat", 3, 12, 16), S("split-squat", 3, 10, 10), S("step-up", 3, 10), S("sl-rdl", 3, 8, 10)], 30),
         ]),
    dict(id="rehab-epaule", name="Épaule (coiffe des rotateurs)", zone="épaule", weeks_label="4 semaines", per_week="3 séances de 22'", color="orange",
         tags=["Rééducation", "Épaule"], category="rehab", protocol="cl-epaules",
         desc="Épaule douloureuse en levant le bras : rotations à l'élastique, stabilité de l'omoplate, puis retour à la poussée au-dessus de la tête.",
         gates=["Impossible de lever le bras, même aidé", "Après une chute sur l'épaule", "Douleur la nuit qui empêche de dormir sur ce côté depuis plus de 2 semaines",
                "Fourmillements ou perte de force dans le bras"],
         rules=["Au-dessus de la tête seulement à partir de la semaine 3, et sans douleur.", *COMMON],
         subs={"strict-press": ["band-pull-apart", "side-lying-er"], "push-press": ["band-pull-apart", "side-lying-er"], "db-press": ["side-lying-er", "band-pull-apart"],
               "db-thruster": ["goblet-squat", "glute-bridge"], "kb-windmill": ["side-plank"], "db-snatch": ["kb-swing", "glute-bridge"],
               "power-clean": ["kb-swing", "goblet-squat"], "db-pullover": ["band-pull-apart"], "banded-pull-up": ["ring-row", "scap-pull"]},
         phases=[dict(name="Rotations", weeks=[1], color="lime"), dict(name="Omoplate", weeks=[2], color="blue"), dict(name="Poussée", weeks=[3, 4], color="orange")],
         weeks=[
             three(1, "Épaule · rotations", "cl-epaules", [S("band-er", 3, 15), S("side-lying-er", 3, 12, 2), S("band-pull-apart", 3, 15), S("floor-y", 2, 8)], 22),
             three(2, "Épaule · omoplate", "cl-epaules", [S("side-lying-er", 3, 12, 3), S("floor-y", 3, 10), S("floor-t", 3, 10), S("ring-row", 3, 10), S("push-up", 3, 8)], 25),
             three(3, "Épaule · poussée", "cl-epaules", [S("band-er", 3, 15), S("ring-row", 3, 12), S("push-up", 3, 10), S("db-press", 3, 10, 8)], 25),
             three(4, "Épaule · au-dessus de la tête", "cl-epaules", [S("db-press", 3, 10, 12.5), S("push-up", 3, 12), S("ring-row", 3, 12), S("band-pull-apart", 3, 15), S("banded-pull-up", 3, 5)], 28),
         ]),
    dict(id="rehab-voute", name="Voûte plantaire", zone="voûte plantaire", weeks_label="4 semaines", per_week="3 séances de 20'", color="orange",
         tags=["Rééducation", "Pied"], category="rehab", protocol="bobo-voute",
         desc="Talon ou voûte douloureux au lever : pied, mollets, puis montées sur pointes orteils relevés (la méthode la plus efficace).",
         gates=["Douleur depuis plus de 6 semaines malgré le repos", "Talon gonflé, ou douleur la nuit", "Fourmillements ou brûlures sous le pied", "Après une chute ou un choc"],
         rules=["Le matin, avant de poser le pied : protocole Bobo « Voûte plantaire » en 3'.", *COMMON],
         subs={**NO_JUMP},
         phases=[dict(name="Pied", weeks=[1], color="lime"), dict(name="Charge lente", weeks=[2, 3], color="blue"), dict(name="Ressort", weeks=[4], color="orange")],
         weeks=[
             three(1, "Voûte · pied", "bobo-voute", [S("short-foot", 3, 10), S("calf-raise", 3, 15), S("tibialis-raise", 2, 15), S("sl-balance", 3, 30)], 20),
             three(2, "Voûte · charge lente", "bobo-voute", [S("plantar-raise", 3, 12), S("short-foot", 3, 12), S("bent-knee-calf-raise", 3, 12), S("sl-balance", 3, 45)], 22),
             three(3, "Voûte · plus lourd", "bobo-voute", [S("plantar-raise", 4, 10), S("short-foot", 3, 15), S("sl-rdl", 3, 8, 8), S("bent-knee-calf-raise", 3, 15)], 22),
             three(4, "Voûte · ressort", "bobo-voute", [S("plantar-raise", 4, 8), S("pogo", 3, 20), S("bent-knee-calf-raise", 3, 15), S("sl-balance", 2, 45)], 25),
         ]),
]
