import { readJsonWithSha, writeJson, type RepoConfig } from './github'
import { loadSets } from './sessions'
import { categorize, type AppData } from './data'

/** Défi quotidien : X répétitions de mouvements de base, découpées comme on veut dans la journée. */
export interface RepsFile {
  target: number // objectif par mouvement choisi dans la journée
  watchMoves?: string[] // mouvements disponibles sur la montre (un entraînement Garmin chacun)
  log: Record<string, Record<string, number>> // date -> mouvement -> reps
  history?: { from: string; target: number }[]
}
export const REPS_PATH = 'data/daily/reps.json'
export const EMPTY_REPS: RepsFile = { target: 100, log: {}, history: [], watchMoves: ['pompes', 'squats', 'pont'] }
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

export const dayTotal = (f: RepsFile, d: string) => Object.values(f.log[d] ?? {}).reduce((a, b) => a + b, 0)
export const targetOn = (f: RepsFile, d: string) => [...(f.history ?? [])].sort((a, b) => a.from.localeCompare(b.from)).filter((h) => h.from <= d).pop()?.target ?? f.target

/** Meilleur mouvement du jour (reps) : la journée est réussie dès qu'un mouvement atteint l'objectif. */
export const dayBest = (f: RepsFile, d: string) => Math.max(0, ...Object.values(f.log[d] ?? {}))
export const daySuccess = (f: RepsFile, d: string) => dayBest(f, d) >= targetOn(f, d)

/** Série en cours : jours consécutifs à l'objectif (aujourd'hui compte s'il est atteint, sinon on part d'hier). */
export function streak(f: RepsFile, today: Date) {
  let n = 0
  const d = new Date(today)
  const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  if (!daySuccess(f, iso(d))) d.setDate(d.getDate() - 1)
  while (daySuccess(f, iso(d)) && dayBest(f, iso(d)) > 0) { n++; d.setDate(d.getDate() - 1) }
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

type DayMoves = Record<string, Record<string, number>>
const add = (m: DayMoves, d: string, k: string, n: number) => { m[d] = { ...(m[d] ?? {}), [k]: (m[d]?.[k] ?? 0) + n } }

/**
 * Reps faites avec la montre, par jour et par mouvement :
 * les Quickies (« Reps · Pompes »…) et, pour les mouvements du défi actifs ce jour-là,
 * les mêmes mouvements faits pendant une séance muscu ou WOD (ex. pompes du plan).
 * `session` donne la part venue des séances.
 */
export async function loadWatchReps(c: RepoConfig, data: AppData, from: string, f?: RepsFile): Promise<DayMoves & { session?: DayMoves }> {
  const acts = data.activities.filter((a) => a.source === 'garmin' && a.start.slice(0, 10) >= from)
  const quick = acts.filter((a) => isRepsActivity(a.name))
  const sess = acts.filter((a) => !isRepsActivity(a.name) && ['strength', 'wod'].includes(categorize(a, data.profile?.activityRules)))
  const load = (list: typeof acts) => Promise.all(list.map((a) => loadSets(c, a.id).then((sets) => ({ d: a.start.slice(0, 10), sets })).catch(() => ({ d: a.start.slice(0, 10), sets: [] }))))
  const [rq, rs] = await Promise.all([load(quick), load(sess)])
  const m: DayMoves = {}
  for (const r of rq) for (const x of r.sets) if (x.type === 'ACTIVE' && x.reps) add(m, r.d, moveOfGarmin(x.category, x.exercise), x.reps)
  // mouvements du défi en cours ce jour-là : activés sur la montre, ou déjà commencés (montre ou saisie)
  const active = (d: string) => new Set([...(f?.watchMoves ?? EMPTY_REPS.watchMoves ?? []), ...Object.keys(m[d] ?? {}), ...Object.keys(f?.log[d] ?? {})].filter((k) => k !== 'autres'))
  const session: DayMoves = {}
  for (const r of rs) for (const x of r.sets) {
    if (x.type !== 'ACTIVE' || !x.reps) continue
    const k = moveOfGarmin(x.category, x.exercise)
    if (k !== 'autres' && active(r.d).has(k)) add(session, r.d, k, x.reps)
  }
  for (const [d, mv] of Object.entries(session)) for (const [k, n] of Object.entries(mv)) add(m, d, k, n)
  Object.defineProperty(m, 'session', { value: session, enumerable: false }) // hors des boucles sur les jours
  return m as DayMoves & { session?: DayMoves }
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
