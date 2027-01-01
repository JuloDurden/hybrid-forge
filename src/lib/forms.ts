import { isoDay } from './data'
import type { RepoConfig } from './github'
import { EMPTY_REPS, loadReps, saveReps, targetOn, withTarget, type Passage, type RepsFile } from './reps'

/** Variantes d'un Quickie, de la plus simple à la plus dure. `f` : part de l'objectif de base qu'on garde avec elle. */
export interface Form { key: string; name: string; text: string; f: number; g: string }
const v = (key: string, name: string, f: number, g: string, text: string): Form => ({ key, name, f, g, text })
export const FORMS: Record<string, Form[]> = {
  pompes: [
    v('incline-push-up', 'Mains sur le banc', 1, 'PUSH_UP/INCLINE_PUSH_UP', 'Plus légère : une partie du poids passe dans les jambes.'),
    v('knee-push-up', 'Sur les genoux', 1, 'PUSH_UP/KNEELING_PUSH_UP', 'Corps droit de la tête aux genoux, poitrine près du sol.'),
    v('push-up', 'Pompe', 0.5, 'PUSH_UP/PUSH_UP', 'La version complète. Arrête la série dès que le bassin descend.'),
    v('decline-push-up', 'Pieds surélevés', 0.4, 'PUSH_UP/DECLINE_PUSH_UP', 'Plus de poids sur les épaules et le haut des pectoraux.'),
    v('diamond-push-up', 'Serrée', 0.33, 'PUSH_UP/DIAMOND_PUSH_UP', 'Les triceps prennent le relais, coudes le long du corps.'),
  ],
  squats: [
    v('box-squat', 'Sur la box', 1, 'SQUAT/AIR_SQUAT', 'La box fixe la profondeur, idéal quand les jambes sont lourdes.'),
    v('air-squat', 'Squat', 1, 'SQUAT/AIR_SQUAT', 'La version de base, pour les cuisses et les fessiers.'),
    v('sumo-squat', 'Sumo', 1, 'SQUAT/SUMO_SQUAT', 'Pieds écartés : plus d’adducteurs et de fessiers.'),
    v('heel-squat', 'Talons surélevés', 1, 'SQUAT/AIR_SQUAT', 'Plus de quadriceps, et tes chevilles forcent moins. À vide.'),
    v('pause-squat', 'Pause en bas', 0.6, 'SQUAT/AIR_SQUAT', 'Deux secondes en bas : moins de reps, plus de travail.'),
    v('jump-squat', 'Sauté', 0.5, 'SQUAT/AIR_SQUAT', 'Explosif. À éviter les jours de jambes lourdes.'),
  ],
  situps: [
    v('dead-bug', 'Dead bug', 0.67, 'HIP_STABILITY/DEAD_BUG', 'Le plus doux pour le dos, qui reste collé au sol.'),
    v('crunch', 'Crunch', 1.33, 'CRUNCH/CRUNCH', 'Petite amplitude, le bas du dos ne décolle pas.'),
    v('reverse-crunch', 'Crunch inversé', 0.83, 'CRUNCH/REVERSE_CRUNCH', 'Le bassin s’enroule, la nuque reste au repos.'),
    v('sit-up', 'Sit-up', 1, 'SIT_UP/SIT_UP', 'Amplitude complète. À doser après ta sciatique.'),
    v('bicycle-crunch', 'Bicyclette', 1, 'CRUNCH/BICYCLE_CRUNCH', 'Ajoute la rotation : obliques et gainage.'),
  ],
  fentes: [
    v('static-lunge', 'Sur place', 1, 'LUNGE/LUNGE', 'Les pieds ne bougent pas : l’équilibre est plus facile.'),
    v('bw-reverse-lunge', 'Arrière', 1, 'LUNGE/LUNGE', 'Un pas en arrière, plus doux pour le genou de devant.'),
    v('lateral-lunge', 'Latérale', 0.8, 'LUNGE/SIDE_LUNGE', 'Sur le côté : adducteurs et hanches.'),
    v('walking-lunge', 'Marchée', 1, 'LUNGE/WALKING_LUNGE', 'Tu avances à chaque rep, avec l’équilibre en plus.'),
  ],
  pont: [
    v('glute-bridge', 'Deux jambes', 1, 'HIP_RAISE/HIP_RAISE', 'Serre les fessiers en haut, côtes basses.'),
    v('sl-glute-bridge', 'Une jambe', 0.5, 'HIP_RAISE/SINGLE_LEG_HIP_RAISE', 'Tout le travail sur un fessier. Compte les deux côtés.'),
  ],
  burpees: [
    v('sprawl', 'Sans pompe', 1.2, 'TOTAL_BODY/SQUAT_THRUSTS', 'Planche puis retour debout, sans poser la poitrine.'),
    v('burpee', 'Burpee', 1, 'TOTAL_BODY/BURPEE', 'Poitrine au sol, puis petit saut bras levés.'),
  ],
}
/** Variante d'un mouvement tant que rien n'a été choisi. */
const DEF: Record<string, string> = { pompes: 'knee-push-up', squats: 'air-squat', situps: 'sit-up', fentes: 'walking-lunge', pont: 'glute-bridge', burpees: 'burpee' }
export const formsOf = (m: string) => FORMS[m] ?? []
const of = (m: string, key?: string) => formsOf(m).find((x) => x.key === key)
const last = (f: RepsFile, m: string, at: string) => (f.forms ?? []).filter((x) => x.move === m && x.at <= at).sort((a, b) => a.at.localeCompare(b.at)).pop()
/** Variante en vigueur à un moment donné (« 2027-01-01T18:30 »). */
export const formAt = (f: RepsFile, m: string, at: string): Form | undefined => of(m, last(f, m, at)?.key) ?? of(m, DEF[m])
export const formNow = (f: RepsFile, m: string) => formAt(f, m, '9')
/** Objectif conseillé en passant d'une variante à l'autre. */
export function goalFor(target: number, from: Form | undefined, to: Form): number {
  const r = (target * to.f) / (from?.f ?? 1)
  return Math.abs(r - target) < target * 0.08 ? target : Math.max(5, r < 30 ? Math.round(r / 5) * 5 : Math.round(r / 10) * 10)
}
/** Reps d'un passage, variante par variante. Une répartition notée après coup l'emporte. « seance » : faites dans une séance. */
export function split(f: RepsFile, p: Passage): [string, number][] {
  const mix = f.mix?.[p.id]?.[p.move]
  if (mix) { const l = Object.entries(mix).filter(([, n]) => n > 0), rest = p.n - l.reduce((s, [, n]) => s + n, 0); return rest > 0 ? [...l, [formAt(f, p.move, p.at)?.key ?? '', rest]] : l }
  return [[p.session ? 'seance' : formAt(f, p.move, p.at)?.key ?? '', p.n]]
}
/** Reps d'un mouvement par variante, pour chacun des jours demandés (montre, séances et saisies). */
export function byForm(f: RepsFile, pass: Passage[], m: string, days: string[]): { d: string; l: [string, number][] }[] {
  return days.map((d) => {
    const t = new Map<string, number>(), add = (k: string, n: number) => t.set(k, (t.get(k) ?? 0) + n)
    for (const p of pass) if (p.move === m && p.at.startsWith(d)) for (const [k, n] of split(f, p)) add(k, n)
    const hand = f.log[d]?.[m] ?? 0
    if (hand) add(formAt(f, m, `${d}T23:59`)?.key ?? '', hand)
    const o = ['seance', ...formsOf(m).map((x) => x.key)]
    return { d, l: [...t.entries()].sort((a, b) => o.indexOf(a[0]) - o.indexOf(b[0])) }
  })
}
/** Enregistre la variante (à partir de maintenant) et, si demandé, le nouvel objectif. */
export async function setForm(c: RepoConfig, m: string, x: Form, target: number | null, now = new Date()): Promise<RepsFile> {
  const r = await loadReps(c), base: RepsFile = { ...EMPTY_REPS, ...r.data }, today = isoDay(now), at = `${today}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const withForm: RepsFile = { ...base, forms: [...(base.forms ?? []).filter((y) => !(y.move === m && y.at === at)), { at, move: m, key: x.key, name: x.key === DEF[m] && m !== 'pompes' ? '' : x.name, g: x.g }] }
  const next = target && target !== targetOn(base, today, m) ? withTarget(withForm, m, target, today) : withForm
  await saveReps(c, next, r.sha, `quickies : ${m}, ${x.name.toLowerCase()}`)
  return next
}
