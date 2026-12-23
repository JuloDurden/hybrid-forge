import { categorize, isoDay, type AppData } from './data'
import { currentGear } from './prefs'
import { readJson, type RepoConfig } from './github'
import type { ExerciseHistory } from './library'
import { calendars, EMPTY, instanceJob, loadState, type Instance, type PlanState } from './plans'
import { EMPTY_REPS, loadReps, moveOfGarmin, offDaysOf, proposed, REP_MOVES, type RepsFile } from './reps'
import type { Lift, Move, Pass, Run, StatsDB } from './stats'

/** Prépare les données de la page Statistiques : un index par jour depuis la première activité. */

type Hist = Record<string, ExerciseHistory>
export interface StatsExtra { hist: Hist; reps: RepsFile; plan: PlanState }
export async function loadStatsExtra(c: RepoConfig): Promise<StatsExtra> {
  const [hist, reps, plan] = await Promise.all([
    readJson<Hist>(c, 'data/exercises.json', {}),
    loadReps(c).then((r) => r.data).catch(() => EMPTY_REPS),
    loadState(c).then((r) => r.data).catch(() => EMPTY),
  ])
  return { hist, reps, plan }
}

// haltères de 25 kg au plus : au-dessus, la montre a noté « haltères » ou « barre » à tort
const DB_MAX = 25
const light = (w: number[]) => Math.max(...w) <= DB_MAX, heavy = (w: number[]) => !light(w), any = () => true
const BENCH = ['BENCH_PRESS/DUMBBELL_BENCH_PRESS'], PRESS = ['SHOULDER_PRESS/OVERHEAD_BARBELL_PRESS'], DPRESS = ['SHOULDER_PRESS/SEATED_DUMBBELL_SHOULDER_PRESS', 'SHOULDER_PRESS/DUMBBELL_SHOULDER_PRESS']
const LIFTS: { id: string; n: string; vis: string; keys: string[]; ok?: (w: number[]) => boolean; also?: string[]; db?: boolean; one?: boolean; pull?: boolean }[] = [
  { id: 'bench', n: 'Développé couché haltères', vis: 'db-bench', keys: BENCH, ok: light, db: true },
  { id: 'squat', n: 'Squat arrière', vis: 'back-squat', keys: ['SQUAT/BACK_SQUATS', 'SQUAT/BARBELL_BACK_SQUAT'] },
  { id: 'rdl', n: 'Soulevé de terre roumain', vis: 'rdl', keys: ['DEADLIFT/ROMANIAN_DEADLIFT'] },
  { id: 'press', n: 'Développé militaire', vis: 'strict-press', keys: PRESS, ok: heavy },
  { id: 'dpress', n: 'Développé épaules haltères', vis: 'db-press', keys: DPRESS, also: PRESS, ok: light, db: true },
  { id: 'row', n: 'Rowing barre', vis: 'barbell-row', keys: ['ROW/BENT_OVER_ROW_WITH_BARBELL'] },
  { id: 'goblet', n: 'Goblet squat', vis: 'goblet-squat', keys: ['SQUAT/GOBLET_SQUAT'], db: true, one: true },
  { id: 'drow', n: 'Rowing haltère', vis: 'db-row', keys: ['ROW/DUMBBELL_ROW'], db: true },
  { id: 'pull', n: 'Tractions à l’élastique', vis: 'banded-pull-up', keys: ['PULL_UP/BANDED_PULL_UPS', 'PULL_UP/BAND_ASSISTED_CHIN_UP'], pull: true },
]

/** Écarte une charge impossible à côté des autres séries (« 117,5 » saisi pour « 17,5 »). */
const sane = (l: [number, number][]) => { const w = l.map((y) => y[1]).sort((a, b) => a - b), m = w[Math.floor((w.length - 1) / 2)]; return m ? l.filter((y) => y[1] <= m * 3) : l }

type GS = { g?: string; kg?: number; steps?: GS[] }
export function buildStatsDB(data: AppData, x: StatsExtra, now = new Date()): StatsDB | null {
  const today = isoDay(now), acts = data.activities.filter((a) => a.start.slice(0, 10) <= today).sort((a, b) => a.start.localeCompare(b.start))
  if (!acts.length) return null
  const d0 = acts[0].start.slice(0, 10), t0 = Date.parse(d0 + 'T12:00:00Z'), ix = (d: string) => Math.round((Date.parse(d.slice(0, 10) + 'T12:00:00Z') - t0) / 864e5), n = ix(today) + 1
  const cat: Record<string, number>[] = Array.from({ length: n }, () => ({})), wkm: number[] = new Array(n).fill(0), q: Pass[] = [], runs: Run[] = [], kind = new Map<string, string>()
  const quickMove = (name: string) => { const l = name.split('·').pop()!.trim().toLowerCase(); return REP_MOVES.find((m) => m.label.toLowerCase() === l)?.id ?? 'autres' }
  for (const a of acts) {
    const i = ix(a.start), c0 = categorize(a, data.profile?.activityRules), min = (a.durationS ?? 0) / 60
    // les « Pompes » de l'hiver 2024-25 étaient déjà des quickies ; l'échauffement compte comme de la mobilité
    const c = a.name === 'Pompes' ? 'quick' : c0 === 'warmup' ? 'mobility' : c0
    kind.set(String(a.id), c)
    cat[i][c] = (cat[i][c] ?? 0) + min
    if (c === 'walk') wkm[i] += (a.distanceM ?? 0) / 1000
    if (c === 'quick' && a.reps) q.push([i, Number(a.start.slice(11, 13)) + Number(a.start.slice(14, 16)) / 60, a.reps, quickMove(a.name)])
    if (c === 'run' && (a.durationS ?? 0) >= 1200 && a.distanceM && a.avgHR && (a.avgCadence || 150) > 120) runs.push([i, min, a.distanceM / 1000, a.avgHR, a.type === 'treadmill_running' || a.type === 'indoor_running' ? 0 : 1])
  }

  // ---- quickies : vague en cours, saisies à la main, reps faites en séance
  const man = Object.entries(x.reps.log).flatMap(([d, mv]) => Object.entries(mv).filter(([, r]) => r > 0).map(([k, r]): [number, number, string] => [ix(d), r, k])).filter(([i]) => i >= 0 && i < n)
  const days = [...new Set([...q, ...man].map((p) => p[0]))].sort((a, b) => a - b)
  let qs = days[0] ?? n - 1
  days.forEach((d, k) => { if (k && d - days[k - 1] > 45) qs = d })
  const first: Record<string, number> = {}
  for (const [i, k] of [...q.map((p): [number, string] => [p[0], p[3]]), ...man.map((p): [number, string] => [p[0], p[2]])]) if (i >= qs) first[k] = Math.min(first[k] ?? n, i)
  const sq: StatsDB['sq'] = []
  for (const [key, h] of Object.entries(x.hist)) {
    const [c, e] = key.split('/'), k = moveOfGarmin(c, e)
    if (x.reps.countSessions === false || k === 'autres' || first[k] == null) continue
    for (const s of h.sessions) {
      const i = ix(s.date), r = s.sets.reduce((t, y) => t + (y[0] ?? 0), 0)
      if (r && i >= first[k] && i < n && ['strength', 'wod'].includes(kind.get(String(s.activityId)) ?? '')) sq.push([i, r, k])
    }
  }
  const used = new Set([...q.map((p) => p[3]), ...man.map((p) => p[2])])
  const moves = ['pompes', 'squats', 'pont', 'fentes', 'burpees', 'situps', 'autres'].filter((k) => used.has(k) || proposed(x.reps).some((m) => m.id === k)).map((k): [string, string] => [k, REP_MOVES.find((m) => m.id === k)!.label])
  // objectifs datés : le général, puis ceux propres à un mouvement
  const dated = (m?: string) => (x.reps.history ?? []).filter((h) => h.move === m).sort((a, b) => a.from.localeCompare(b.from)).map((h): [number, number] => [ix(h.from), h.target])
  const goals: StatsDB['goals'] = { '': [[-1e6, x.reps.target], ...dated()] }
  for (const m of REP_MOVES) { const g = dated(m.id); if (g.length) goals[m.id] = g }

  // ---- plan : prochaine fois de chaque mouvement, fin du plan, retour de la course
  let inst: Instance[] = [], planEnd: number | null = null
  try {
    const { cal, rcal } = calendars(x.plan, data)
    if (cal && !x.plan.active?.paused) {
      inst = [...cal.weeks, ...(rcal && !x.plan.rehab?.paused ? rcal.weeks : [])].flatMap((w) => w.inst).filter((y) => y.date > today && !y.activity).sort((a, b) => a.date.localeCompare(b.date))
      const last = cal.weeks.flatMap((w) => w.inst).map((y) => y.date).sort().pop()
      if (last && last > today) planEnd = ix(last)
    }
  } catch { /* plan illisible : la page vit sans */ }
  const coming: [string, number | null, number][] = []
  for (const y of inst) for (const w of instanceJob(y).workouts as { steps: GS[] }[]) { const walk = (l: GS[]) => l.forEach((s) => { if (s.g) coming.push([s.g, s.kg ?? null, ix(y.date)]); if (s.steps) walk(s.steps) }); walk(w.steps) }
  const run = inst.find((y) => y.t.run && !y.ov?.mobility)

  // ---- force
  const mv: Record<string, Move> = {}
  for (const l of LIFTS) {
    const by = new Map<number, Lift>()
    for (const k of [...l.keys, ...(l.also ?? [])]) for (const s of x.hist[k]?.sessions ?? []) {
      const st = sane(s.sets.filter((y) => y[0] && (l.pull || y[1])).map((y): [number, number] => [y[0]!, Math.round((y[1] ?? 0) * 10) / 10])), i = ix(s.date)
      if (!st.length || i < 0 || i >= n || !(l.ok ?? any)(st.map((y) => y[1]))) continue
      const cur = by.get(i); if (cur) cur[1].push(...st); else by.set(i, [i, st])
    }
    const nx = coming.find((y) => l.keys.includes(y[0]))
    mv[l.id] = { n: l.n, vis: l.vis, db: l.db, one: l.one, pull: l.pull, s: [...by.values()].sort((a, b) => a[0] - b[0]), next: nx ? [nx[2], nx[1]] : null }
  }
  return { d0, n, cat, wkm, q, man, sq, qs, moves, goals, off: offDaysOf(x.reps).map((d) => (d + 6) % 7), runs, mv, dbMax: currentGear().dbMax, planEnd, nextRun: run ? ix(run.date) : null }
}
