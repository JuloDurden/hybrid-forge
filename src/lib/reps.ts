import { readJsonWithSha, writeJson, type RepoConfig } from './github'

/** Défi quotidien : X répétitions de mouvements de base, découpées comme on veut dans la journée. */
export interface RepsFile {
  target: number
  log: Record<string, Record<string, number>> // date -> mouvement -> reps
  history?: { from: string; target: number }[]
}
export const REPS_PATH = 'data/daily/reps.json'
export const EMPTY_REPS: RepsFile = { target: 100, log: {}, history: [] }
export const loadReps = (c: RepoConfig) => readJsonWithSha<RepsFile>(c, REPS_PATH, EMPTY_REPS)
export const saveReps = (c: RepoConfig, f: RepsFile, sha: string | null, msg: string) => writeJson(c, REPS_PATH, f, sha, msg)

export const REP_MOVES: { id: string; label: string; note?: string }[] = [
  { id: 'pompes', label: 'Pompes' },
  { id: 'squats', label: 'Squats' },
  { id: 'fentes', label: 'Fentes' },
  { id: 'pont', label: 'Pont fessier' },
  { id: 'situps', label: 'Sit-ups', note: 'flexion du dos répétée : à doser après la sciatique' },
  { id: 'burpees', label: 'Burpees' },
]

export const dayTotal = (f: RepsFile, d: string) => Object.values(f.log[d] ?? {}).reduce((a, b) => a + b, 0)
export const targetOn = (f: RepsFile, d: string) => [...(f.history ?? [])].sort((a, b) => a.from.localeCompare(b.from)).filter((h) => h.from <= d).pop()?.target ?? f.target

/** Série en cours : jours consécutifs à l'objectif (aujourd'hui compte s'il est atteint, sinon on part d'hier). */
export function streak(f: RepsFile, today: Date) {
  let n = 0
  const d = new Date(today)
  const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  if (dayTotal(f, iso(d)) < targetOn(f, iso(d))) d.setDate(d.getDate() - 1)
  while (dayTotal(f, iso(d)) >= targetOn(f, iso(d)) && dayTotal(f, iso(d)) > 0) { n++; d.setDate(d.getDate() - 1) }
  return n
}
