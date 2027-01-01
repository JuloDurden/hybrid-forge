import { isoDay } from './data'
import type { RepoConfig } from './github'
import { EMPTY_REPS, loadReps, moveOfGarmin, saveReps, targetOn, withTarget, type Passage, type RepsFile } from './reps'
import type { SetRow } from './sessions'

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

/** Variante de départ d'un passage : celle du moment pour un Quickie, celle de l'exercice relevé pour une séance (rien si c'est un autre exercice, comme un goblet squat). */
export function baseOf(f: RepsFile, p: Passage): Form | undefined {
  if (!p.session) return formAt(f, p.move, p.at)
  const d = of(p.move, DEF[p.move])
  return d?.g === p.g ? d : formsOf(p.move).find((x) => x.g === p.g)
}
/** Répartition d'un passage : n reps de la première variante, le reste de la seconde. */
export interface Cut { a: string; b: string; n: number }
export function cutOf(f: RepsFile, p: Passage): Cut | null {
  const L = formsOf(p.move), base = baseOf(f, p)
  if (!base || L.length < 2) return null
  const i = L.indexOf(base), other = (L[i + 1] ?? L[i - 1]).key, mix = f.mix?.[p.id]?.[p.move]
  if (!mix) return { a: other, b: base.key, n: 0 }
  const ks = L.map((x) => x.key).filter((k) => mix[k]), b = mix[base.key] || ks.length < 2 ? base.key : ks[0], a = ks.find((k) => k !== b) ?? other
  return { a, b, n: Math.min(p.n, mix[a] ?? 0) }
}
/** Enregistre la répartition de plusieurs passages. Tout dans la variante de départ : rien à garder. */
export async function saveCuts(c: RepoConfig, list: { p: Passage; cut: Cut }[]): Promise<RepsFile> {
  const r = await loadReps(c), base: RepsFile = { ...EMPTY_REPS, ...r.data }, mix = { ...base.mix }
  for (const { p, cut } of list) {
    const day = { ...mix[p.id] }
    if (!cut.n && cut.b === baseOf(base, p)?.key) delete day[p.move]
    else day[p.move] = Object.fromEntries([[cut.a, cut.n], [cut.b, p.n - cut.n]].filter(([, n]) => n))
    if (Object.keys(day).length) mix[p.id] = day; else delete mix[p.id]
  }
  const next = { ...base, mix }
  await saveReps(c, next, r.sha, `quickies : répartition de ${list.length} passage${list.length > 1 ? 's' : ''}`)
  return next
}
/** Passages d'une séance qu'on peut répartir entre variantes, d'après ses séries. */
export function sessionPasses(id: string, at: string, sets: SetRow[]): Passage[] {
  const m = new Map<string, Passage>()
  for (const s of sets) {
    if (s.type !== 'ACTIVE' || !s.reps) continue
    const g = `${s.category}/${s.exercise}`, k = moveOfGarmin(s.category, s.exercise), p = m.get(k + g)
    if (p) p.n += s.reps; else m.set(k + g, { id, at, move: k, n: s.reps, session: true, g })
  }
  // un seul exercice par mouvement : le plus fait
  const best = new Map<string, Passage>()
  for (const p of m.values()) if (baseOf(EMPTY_REPS, p) && p.n > (best.get(p.move)?.n ?? 0)) best.set(p.move, p)
  return [...best.values()]
}
export interface FormTip { move: string; from: Form; to: Form; pct: number; was: number }
/** La variante plus dure prend de la place sans que l'effort monte : on propose d'y passer. */
export function formTip(f: RepsFile, pass: Passage[], moves: string[], today: string, harder: boolean): FormTip | null {
  if (harder) return null
  const ago = (n: number) => { const d = new Date(today + 'T12:00'); d.setDate(d.getDate() - n); return isoDay(d) }
  for (const m of moves) {
    const L = formsOf(m), now = formNow(f, m), i = L.findIndex((x) => x.key === now?.key), to = L[i + 1]
    if (!now || !to || (f.skip?.[m] ?? '') > ago(14)) continue
    const part = (lo: string, hi: string) => {
      let all = 0, up = 0; const days = new Set<string>()
      for (const p of pass) { const d = p.at.slice(0, 10); if (p.move !== m || p.session || d <= lo || d > hi) continue; for (const [k, n] of split(f, p)) { all += n; if (L.findIndex((x) => x.key === k) > i) { up += n; days.add(d) } } }
      return { all, pct: all ? up / all : 0, days: days.size }
    }
    const a = part(ago(7), today), b = part(ago(14), ago(7))
    if (a.days >= 3 && a.pct >= 0.4 && a.pct > b.pct + 0.05) return { move: m, from: now, to, pct: Math.round(a.pct * 100), was: Math.round(b.pct * 100) }
  }
  return null
}
export async function skipForm(c: RepoConfig, m: string, today: string): Promise<RepsFile> {
  const r = await loadReps(c), next: RepsFile = { ...EMPTY_REPS, ...r.data, skip: { ...r.data.skip, [m]: today } }
  await saveReps(c, next, r.sha, `quickies : ${m}, garder la variante`)
  return next
}
