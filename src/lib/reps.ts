import { readJsonWithSha, writeJson, type RepoConfig } from './github'
import { loadSets } from './sessions'
import { categorize, type AppData } from './data'

/** Défi quotidien : X répétitions de mouvements de base, découpées comme on veut dans la journée. */
export interface RepsFile {
  target: number // objectif par défaut d'un mouvement
  targets?: Record<string, number> // objectif propre à un mouvement (pompes 100, squats 40…)
  watchMoves?: string[] // mouvements disponibles sur la montre (un entraînement Garmin chacun)
  log: Record<string, Record<string, number>> // date -> mouvement -> reps
  history?: { from: string; target: number; move?: string }[] // objectifs datés : les jours passés gardent celui de l'époque
  moves?: string[] // mouvements proposés dans l'app
  countSessions?: boolean // compter les reps des séances muscu et WOD (oui par défaut)
  offDays?: number[] // jours de repos (0 = dimanche … 6 = samedi) : rien sur la montre, la série n'est pas cassée
  forms?: { at: string; move: string; key: string; name: string; g: string }[] // variante choisie, à partir d'un moment ; nom et exercice lus par l'envoi vers la montre
  mix?: Record<string, Record<string, Record<string, number>>> // passage -> mouvement -> variante -> reps, noté après coup
  skip?: Record<string, string> // mouvement -> jour où une variante plus dure a été refusée
  weeks?: Record<string, Record<string, number>> // suggestions de fin de semaine déjà tranchées (lundi -> mouvement -> objectif retenu)
}
export const REPS_PATH = 'data/daily/reps.json'
export const EMPTY_REPS: RepsFile = { target: 100, log: {}, history: [], watchMoves: ['pompes', 'squats', 'pont'], offDays: [0] }
export const offDaysOf = (f: RepsFile) => f.offDays ?? EMPTY_REPS.offDays!
export const isOff = (f: RepsFile, d: string) => offDaysOf(f).includes(new Date(d + 'T12:00').getDay())
export const loadReps = (c: RepoConfig) => readJsonWithSha<RepsFile>(c, REPS_PATH, EMPTY_REPS)
export const saveReps = (c: RepoConfig, f: RepsFile, sha: string | null, msg: string) => writeJson(c, REPS_PATH, f, sha, msg)

export const REP_MOVES: { id: string; label: string; note?: string }[] = [
  { id: 'pompes', label: 'Pompes' },
  { id: 'squats', label: 'Squats' },
  { id: 'fentes', label: 'Fentes' },
  { id: 'pont', label: 'Pont fessier' },
  { id: 'situps', label: 'Sit-ups', note: 'flexion du dos répétée : à doser après la sciatique' },
  { id: 'burpees', label: 'Burpees' },
  { id: 'autres', label: 'Autres' },
]

export const MOVES0 = ['pompes', 'squats', 'fentes', 'pont', 'burpees']
export const proposed = (f: RepsFile) => REP_MOVES.filter((m) => (f.moves ?? MOVES0).includes(m.id))

export const dayTotal = (f: RepsFile, d: string) => Object.values(f.log[d] ?? {}).reduce((a, b) => a + b, 0)
export function targetOn(f: RepsFile, d: string, move?: string): number {
  const at = (m?: string) => (f.history ?? []).filter((h) => h.move === m && h.from <= d).sort((a, b) => a.from.localeCompare(b.from)).pop()?.target
  return (move ? at(move) : undefined) ?? at() ?? f.target
}
/** Change l'objectif d'un mouvement à partir d'aujourd'hui. */
export const withTarget = (f: RepsFile, move: string, target: number, today: string): RepsFile => ({ ...f, targets: { ...f.targets, [move]: target }, history: [...(f.history ?? []).filter((h) => !(h.move === move && h.from === today)), { from: today, target, move }] })
/** Depuis quand un mouvement a son objectif. */
const since = (f: RepsFile, k: string) => (f.history ?? []).filter((h) => h.move === k).map((h) => h.from).sort()[0] ?? Object.keys(f.log).filter((d) => (f.log[d]?.[k] ?? 0) > 0).sort()[0]
/** Les mouvements à faire ce jour-là ; avant le suivi par mouvement, le meilleur du jour suffisait. */
export const dueMoves = (f: RepsFile, d: string) => (f.watchMoves ?? EMPTY_REPS.watchMoves ?? []).filter((k) => { const from = since(f, k); return k !== 'autres' && !!from && from <= d })
/** Part de l'objectif du jour (1 = journée réussie : chaque mouvement prévu a atteint le sien). */
export const dayPart = (f: RepsFile, d: string) => {
  const r = (k: string) => (f.log[d]?.[k] ?? 0) / targetOn(f, d, k), L = dueMoves(f, d)
  return L.length ? L.reduce((t, k) => t + Math.min(1, r(k)), 0) / L.length : Math.max(0, ...Object.keys(f.log[d] ?? {}).map(r))
}

/** Meilleur mouvement du jour (reps) : la journée est réussie dès qu'un mouvement atteint le sien. */
export const dayBest = (f: RepsFile, d: string) => Math.max(0, ...Object.values(f.log[d] ?? {}))
export const daySuccess = (f: RepsFile, d: string) => dayPart(f, d) >= 0.9999

/** Série en cours : jours consécutifs à l'objectif (aujourd'hui compte s'il est atteint, sinon on part d'hier). */
export function streak(f: RepsFile, today: Date) {
  let n = 0
  const d = new Date(today)
  const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  if (!daySuccess(f, iso(d))) d.setDate(d.getDate() - 1)
  // un jour off ne casse pas la série (il compte s'il a quand même été fait)
  for (let k = 0; k < 3660; k++) {
    const x = iso(d)
    if (daySuccess(f, x) && dayBest(f, x) > 0) n++
    else if (!isOff(f, x)) break
    d.setDate(d.getDate() - 1)
  }
  return n
}

/** Exercice Garmin -> mouvement du défi. */
export function moveOfGarmin(cat: string | null, ex: string | null): string {
  const k = `${cat}/${ex}`
  if (cat === 'PUSH_UP') return 'pompes'
  if (cat === 'HIP_RAISE' || cat === 'HIP_STABILITY') return 'pont'
  if (cat === 'LUNGE') return 'fentes'
  if (cat === 'SIT_UP' || cat === 'CRUNCH') return 'situps'
  if (/BURPEE/.test(k)) return 'burpees'
  if (cat === 'SQUAT') return 'squats'
  return 'autres'
}
export const isRepsActivity = (name: string) => /^\s*(reps|quickie) ·|reps du jour/i.test(name)

/** Mouvement d'un Quickie d'après son nom : « Reps · Squats, talons surélevés » -> squats. */
export function moveOfName(name: string): string | undefined {
  const l = name.split('·').pop()!.trim().toLowerCase()
  return REP_MOVES.find((m) => m.id !== 'autres' && l.startsWith(m.label.toLowerCase()))?.id
}

type DayMoves = Record<string, Record<string, number>>
/** Un passage : des reps d'un mouvement dans une activité (un Quickie, ou la part d'une séance). */
export interface Passage { id: string; at: string; move: string; n: number; session?: boolean; g?: string } // g : exercice Garmin relevé
const add = (m: DayMoves, d: string, k: string, n: number) => { m[d] = { ...(m[d] ?? {}), [k]: (m[d]?.[k] ?? 0) + n } }

export type WatchReps = DayMoves & { session?: DayMoves; passes?: Passage[] }
/**
 * Reps faites avec la montre, par jour et par mouvement :
 * les Quickies (« Reps · Pompes »…) et, pour les mouvements du défi actifs ce jour-là,
 * les mêmes mouvements faits pendant une séance muscu ou WOD (ex. pompes du plan).
 * `session` donne la part venue des séances.
 */
export async function loadWatchReps(c: RepoConfig, data: AppData, from: string, f?: RepsFile): Promise<WatchReps> {
  const acts = data.activities.filter((a) => a.source === 'garmin' && a.start.slice(0, 10) >= from)
  const quick = acts.filter((a) => isRepsActivity(a.name))
  const sess = f?.countSessions === false ? [] : acts.filter((a) => !isRepsActivity(a.name) && ['strength', 'wod'].includes(categorize(a, data.profile?.activityRules)))
  const load = (list: typeof acts) => Promise.all(list.map((a) => loadSets(c, a.id).then((sets) => ({ a, d: a.start.slice(0, 10), sets })).catch(() => ({ a, d: a.start.slice(0, 10), sets: [] }))))
  const [rq, rs] = await Promise.all([load(quick), load(sess)])
  const m: DayMoves = {}, by = new Map<string, Passage>()
  const note = (a: (typeof acts)[number], k: string, n: number, g: string, session?: boolean) => { const i = `${a.id}:${k}`, p = by.get(i); if (p) p.n += n; else by.set(i, { id: String(a.id), at: a.start.slice(0, 16).replace(' ', 'T'), move: k, n, session, g }) }
  for (const r of rq) for (const x of r.sets) if (x.type === 'ACTIVE' && x.reps) { const k = moveOfName(r.a.name) ?? moveOfGarmin(x.category, x.exercise); add(m, r.d, k, x.reps); note(r.a, k, x.reps, `${x.category}/${x.exercise}`) }
  // mouvements du défi en cours ce jour-là : activés sur la montre, ou déjà commencés (montre ou saisie)
  const active = (d: string) => new Set([...(f?.watchMoves ?? EMPTY_REPS.watchMoves ?? []), ...Object.keys(m[d] ?? {}), ...Object.keys(f?.log[d] ?? {})].filter((k) => k !== 'autres'))
  const session: DayMoves = {}
  for (const r of rs) for (const x of r.sets) {
    if (x.type !== 'ACTIVE' || !x.reps) continue
    const k = moveOfGarmin(x.category, x.exercise)
    if (k !== 'autres' && active(r.d).has(k)) { add(session, r.d, k, x.reps); note(r.a, k, x.reps, `${x.category}/${x.exercise}`, true) }
  }
  for (const [d, mv] of Object.entries(session)) for (const [k, n] of Object.entries(mv)) add(m, d, k, n)
  Object.defineProperty(m, 'session', { value: session, enumerable: false }) // hors des boucles sur les jours
  Object.defineProperty(m, 'passes', { value: [...by.values()].sort((a, b) => a.at.localeCompare(b.at)), enumerable: false })
  return m as WatchReps
}

/** Ajouts manuels + séances montre. */
export function combine(f: RepsFile, watch: Record<string, Record<string, number>>): RepsFile {
  const both: RepsFile = { ...f, log: { ...f.log } }
  for (const [d, mv] of Object.entries(watch)) {
    const day = { ...(both.log[d] ?? {}) }
    for (const [k, v] of Object.entries(mv)) day[k] = (day[k] ?? 0) + v
    both.log[d] = day
  }
  return both
}

// ---------- Semaine : avance, retard et suggestion d'objectif ----------
const isoAdd = (d: string, n: number) => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` }
export const mondayIso = (d: string) => isoAdd(d, -((new Date(d + 'T12:00').getDay() + 6) % 7))
export interface QuickDay { d: string; n: number; t: number; state: 'none' | 'todo' | 'live' | 'done' | 'short' | 'off' }
export interface QuickWeek { k: string; label: string; target: number; days: QuickDay[]; done: number; due: number; short: number; left: number }
/** Une semaine par mouvement suivi. Le surplus d'un jour rattrape le retard d'un autre ; le jour en cours ne compte pas comme un retard. */
export function quickWeek(f: RepsFile, monday: string, today: string): QuickWeek[] {
  return (f.watchMoves ?? EMPTY_REPS.watchMoves ?? []).filter((k) => k !== 'autres').map((k) => {
    const logged = Object.keys(f.log).filter((d) => (f.log[d]?.[k] ?? 0) > 0).sort()[0], dated = (f.history ?? []).filter((h) => h.move === k).map((h) => h.from).sort()[0]
    const first = dated ?? logged ?? today // un mouvement ne compte que depuis qu'il a son objectif
    const days = Array.from({ length: 7 }, (_, i): QuickDay => {
      const d = isoAdd(monday, i), n = f.log[d]?.[k] ?? 0, t = targetOn(f, d, k)
      const state = isOff(f, d) ? 'off' : d > today ? 'todo' : d < first ? 'none' : n >= t ? 'done' : d === today ? 'live' : 'short'
      return { d, n, t, state }
    })
    const due = days.reduce((s, x) => s + (x.state === 'done' || x.state === 'short' ? x.t : x.state === 'live' ? x.n : 0), 0)
    return { k, label: REP_MOVES.find((m) => m.id === k)?.label ?? k, target: targetOn(f, today, k), days, done: days.reduce((s, x) => s + x.n, 0), due, short: days.filter((x) => x.state === 'short').length, left: days.filter((x) => x.state === 'todo' || x.state === 'live').length }
  })
}
/** Plus l'objectif est haut, plus la marche est grande. */
export const repStep = (t: number) => (t < 30 ? 5 : t < 100 ? 10 : t < 200 ? 20 : t < 300 ? 30 : 50)
export interface QuickTip { week: string; k: string; label: string; from: number; to: number; done: number; due: number; short: number; held: boolean }
/** Fin de semaine : monter, baisser ou garder. Proposé dès le dernier jour prévu passé, et la semaine suivante tant que ce n'est pas tranché. */
export function quickTips(f: RepsFile, today: string, pain: Record<string, number>): QuickTip[] {
  const cur = mondayIso(today)
  const over = quickWeek(f, cur, today).every((w) => w.left === 0)
  const week = over ? cur : isoAdd(cur, -7), end = isoAdd(week, 6)
  const sore = Object.entries(pain).some(([d, v]) => d >= week && d <= end && v >= 3)
  return quickWeek(f, week, over ? today : end).flatMap((w) => {
    const days = w.days.filter((x) => x.state === 'done' || x.state === 'short'), from = targetOn(f, end, w.k)
    if (days.length < 3 || !w.due || !w.done || f.weeks?.[week]?.[w.k] || targetOn(f, today, w.k) !== from) return []
    const r = w.done / w.due, up = r >= 1.05 && w.short <= 1
    if (!over && r >= 0.75 && !(up && !sore)) return []
    const to = up && !sore ? from + repStep(from) : r < 0.75 ? Math.max(5, from - repStep(from - 1)) : from
    return [{ week, k: w.k, label: w.label, from, to, done: w.done, due: w.due, short: w.short, held: up && sore }]
  })
}
/** Enregistre la réponse à une suggestion, et le nouvel objectif s'il est accepté. */
export async function answerTip(c: RepoConfig, t: QuickTip, yes: boolean, today: string): Promise<RepsFile> {
  const r = await loadReps(c), base: RepsFile = { ...EMPTY_REPS, ...r.data }
  const next = { ...(yes ? withTarget(base, t.k, t.to, today) : base), weeks: { ...base.weeks, [t.week]: { ...base.weeks?.[t.week], [t.k]: yes ? t.to : t.from } } }
  await saveReps(c, next, r.sha, `quickies : ${t.label.toLowerCase()} ${yes ? `${t.from} -> ${t.to}` : `garder ${t.from}`}`)
  return next
}
