import { readJson, readJsonWithSha, writeJson, type RepoConfig } from './github'
import type { Activity } from './data'
import type { ExerciseHistory } from './library'
import type { GStep } from './wod'

export interface SetRow {
  category: string | null; exercise: string | null; reps: number | null; weightKg: number | null; durationS: number | null; type: 'ACTIVE' | 'REST' | string; start: string
  distanceM?: number | null; fixed?: boolean // corrections saisies dans l'app
}
export interface ExerciseBlock { key: string; sets: SetRow[] }

// ---------- Corrections de séries (charge, reps, distance que la montre n'a pas relevées) ----------

export interface SetFix { reps?: number | null; kg?: number | null; m?: number | null }
export type Corrections = Record<string, Record<string, SetFix>> // id d'activité -> début de série -> correction
export const CORR_PATH = 'data/sessions/corrections.json'
let corr: Promise<{ data: Corrections; sha: string | null }> | null = null
export const loadCorrections = (c: RepoConfig) => (corr ??= readJsonWithSha<Corrections>(c, CORR_PATH, {}).catch(() => ({ data: {} as Corrections, sha: null as string | null })))
export function applyFixes(rows: SetRow[], fx?: Record<string, SetFix>): SetRow[] {
  if (!fx) return rows
  return rows.map((r) => {
    const f = fx[r.start]
    if (!f) return r
    return { ...r, fixed: true, ...(f.reps !== undefined ? { reps: f.reps } : {}), ...(f.kg !== undefined ? { weightKg: f.kg } : {}), ...(f.m !== undefined ? { distanceM: f.m } : {}) }
  })
}
/** Enregistre les corrections d'une activité (remplace celles d'avant pour cette activité). */
export async function saveFixes(c: RepoConfig, id: Activity['id'], fx: Record<string, SetFix>) {
  const cur = await loadCorrections(c)
  const data = { ...cur.data, [String(id)]: fx }
  if (!Object.keys(fx).length) delete data[String(id)]
  const sha = await writeJson(c, CORR_PATH, data, cur.sha, `séries corrigées ${id}`)
  corr = Promise.resolve({ data, sha })
}

export const loadSets = async (c: RepoConfig, id: Activity['id']) => {
  const [rows, cx] = await Promise.all([readJson<SetRow[]>(c, `data/activities/sets/${id}.json`, []), loadCorrections(c)])
  return applyFixes(rows, cx.data[String(id)])
}

/** Regroupe les séries actives par exercice, dans l'ordre de la séance. */
export function blocks(sets: SetRow[]): ExerciseBlock[] {
  const out: ExerciseBlock[] = []
  for (const s of sets) {
    if (s.type !== 'ACTIVE') continue
    const key = s.category && s.exercise ? `${s.category}/${s.exercise}` : s.category ? `${s.category}/${s.category}` : 'INCONNU'
    const last = out[out.length - 1]
    if (last && last.key === key) last.sets.push(s)
    else {
      const prev = out.find((b) => b.key === key)
      if (prev) prev.sets.push(s)
      else out.push({ key, sets: [s] })
    }
  }
  return out
}

export const topSet = (sets: { reps: number | null; weightKg: number | null }[]) =>
  sets.reduce<{ w: number; r: number }>((best, s) => {
    const w = s.weightKg ?? 0, r = s.reps ?? 0
    return w > best.w || (w === best.w && r > best.r) ? { w, r } : best
  }, { w: 0, r: 0 })

export function volume(sets: SetRow[]) { return sets.reduce((t, s) => t + (s.weightKg ?? 0) * (s.reps ?? 0), 0) }

export type Trend = { kind: 'record' | 'first' | 'up' | 'same' | 'down'; label: string; detail: string }

/** Comparaison avec l'historique (séances antérieures à la date). */
export function trend(key: string, sets: SetRow[], date: string, hist: Record<string, ExerciseHistory>): Trend {
  const h = hist[key]
  const prev = (h?.sessions ?? []).filter((s) => s.date < date).sort((a, b) => b.date.localeCompare(a.date))
  const cur = topSet(sets)
  const curReps = sets.reduce((t, s) => t + (s.reps ?? 0), 0)
  if (!prev.length) return { kind: 'first', label: 'Nouveau', detail: 'Première fois enregistrée' }
  const all = prev.flatMap((s) => s.sets.map(([r, w]) => ({ reps: r, weightKg: w })))
  const best = topSet(all)
  const last = prev[0]
  const lastTop = topSet(last.sets.map(([r, w]) => ({ reps: r, weightKg: w })))
  const lastReps = last.sets.reduce((t, [r]) => t + (r ?? 0), 0)
  const d = `${last.date.slice(8)}/${last.date.slice(5, 7)} : ${last.sets.map(([r, w]) => (w ? `${fmtKg(w)} × ${r}` : `${r}`)).join(', ')}`
  if (cur.w > 0 && (cur.w > best.w || (cur.w === best.w && cur.r > best.r))) return { kind: 'record', label: 'Record', detail: d }
  if (cur.w > lastTop.w) return { kind: 'up', label: `+${fmtKg(cur.w - lastTop.w)} kg`, detail: d }
  if (cur.w < lastTop.w) return { kind: 'down', label: `−${fmtKg(lastTop.w - cur.w)} kg`, detail: d }
  if (curReps > lastReps) return { kind: 'up', label: `+${curReps - lastReps} reps`, detail: d }
  if (curReps < lastReps) return { kind: 'down', label: `−${lastReps - curReps} reps`, detail: d }
  return { kind: 'same', label: 'Stable', detail: d }
}

export const fmtKg = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',')

// ---------- Ressenti ----------

export interface Feel { rpe?: number; pain?: number; note?: string; bobos?: Record<string, number>; score?: { r: number; x: number[] } | null } // bobos : zone -> intensité, voir bobos.ts ; score : AMRAP corrigé à la main
export const FEEL_PATH = 'data/sessions/feel.json'
export const loadFeel = (c: RepoConfig) => readJsonWithSha<Record<string, Feel>>(c, FEEL_PATH, {})
export const saveFeel = (c: RepoConfig, f: Record<string, Feel>, sha: string | null, msg: string) => writeJson(c, FEEL_PATH, f, sha, msg)
/** Ressenti noté à l'écran avant l'arrivée de la séance Garmin : gardé sous la séance du plan, puis rattaché à l'activité. */
export const planFeelKey = (x: { baseDate: string; id: string }) => `plan:${x.baseDate}:${x.id}`
/** Ajoute un ressenti sans toucher aux autres champs déjà notés. */
export async function addFeel(c: RepoConfig, key: string, f: Feel) {
  const r = await loadFeel(c), next = { ...r.data, [key]: { ...r.data[key], ...f } }
  await saveFeel(c, next, r.sha, `ressenti ${key}`)
  return next
}

// ---------- Refaire la séance ----------

export function redoSteps(bl: ExerciseBlock[]): GStep[] {
  const out: GStep[] = []
  for (const b of bl) {
    if (b.key === 'INCONNU') continue
    b.sets.forEach((s, i) => {
      out.push(s.reps ? { t: 'ex', g: b.key, reps: s.reps, kg: s.weightKg || undefined, note: `${s.weightKg ? fmtKg(s.weightKg) + ' kg × ' : ''}${s.reps}` }
        : { t: 'ex', g: b.key, sec: Math.round(s.durationS ?? 30), note: 'temps' })
      if (i < b.sets.length - 1) out.push({ t: 'rest', sec: 90 })
    })
    out.push({ t: 'rest', sec: 120 })
  }
  if (out.length && out[out.length - 1].t === 'rest') out.pop()
  return out
}

// ---------- Tours de course ----------

export interface Lap { durationS: number; movingS: number; distanceM: number; avgHR: number | null; maxHR: number | null; paceS: number | null; cadence: number | null; elevGainM: number | null; intensity: string | null }
export const loadLaps = (c: RepoConfig, id: Activity['id']) => readJson<Lap[]>(c, `data/activities/laps/${id}.json`, [])
export const fmtPace = (s: number | null | undefined) => (s ? `${Math.floor(s / 60)}'${String(Math.round(s % 60)).padStart(2, '0')}"` : '–')
export const fmtMinSec = (s: number) => `${Math.floor(s / 60)}'${String(Math.round(s % 60)).padStart(2, '0')}`

/** Dérive cardiaque (découplage) : efficacité vitesse/FC de la 1re moitié contre la 2de,
 *  hors 10 premières minutes et hors échauffement/retour au calme. Seulement si l'allure est régulière. */
export function hrDrift(laps: Lap[]): { value: number } | { reason: string } | null {
  let t = 0
  const ok: Lap[] = []
  for (const l of laps) {
    const start = t
    t += l.durationS
    if (start < 600 || /WARMUP|COOLDOWN|REST|RECOVERY/.test(l.intensity ?? '')) continue
    if (l.avgHR && l.distanceM > 50 && l.movingS > 30) ok.push(l)
  }
  const total = ok.reduce((x, l) => x + l.movingS, 0)
  if (ok.length < 2 || total < 20 * 60) return null
  const paces = ok.map((l) => l.movingS / l.distanceM)
  const mean = paces.reduce((a, b) => a + b, 0) / paces.length
  const cv = Math.sqrt(paces.reduce((a, b) => a + (b - mean) ** 2, 0) / paces.length) / mean
  if (cv > 0.06) return { reason: 'Allure variable (fractionné, côtes ou course-marche) : la dérive cardiaque n\'a de sens que sur une allure régulière.' }
  let acc = 0
  const half = [{ d: 0, t: 0, hb: 0 }, { d: 0, t: 0, hb: 0 }]
  for (const l of ok) {
    const h = acc + l.movingS / 2 < total / 2 ? 0 : 1
    half[h].d += l.distanceM; half[h].t += l.movingS; half[h].hb += (l.avgHR ?? 0) * l.movingS
    acc += l.movingS
  }
  if (!half[0].t || !half[1].t) return null
  const ef = half.map((x) => (x.d / x.t) / (x.hb / x.t))
  return { value: Math.round(((ef[0] - ef[1]) / ef[0]) * 1000) / 10 }
}

/** Séries temporelles (~400 points) et tracé GPS d'une séance (data/activities/details/<id>.json). */
export interface Details {
  series: Partial<Record<'t' | 'hr' | 'spd' | 'cad' | 'ele' | 'resp' | 'pow' | 'sta' | 'staA' | 'bb' | 'dist' | 'gct' | 'vo', (number | null)[]>>
  track: [number, number][]
}
const detailsCache = new Map<string, Promise<Details | null>>()
export function loadDetails(c: RepoConfig, id: Activity['id']): Promise<Details | null> {
  const k = String(id)
  if (!detailsCache.has(k)) detailsCache.set(k, readJson<Details | null>(c, `data/activities/details/${k}.json`, null).catch(() => null))
  return detailsCache.get(k)!
}
