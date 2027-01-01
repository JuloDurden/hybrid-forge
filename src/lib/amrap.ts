import { twoHanded } from './loads'
import type { Instance } from './plans'
import type { SetRow } from './sessions'
import { roundMoves, type Wod } from './wod'

/** Résultat d'un AMRAP : tours, reps du dernier tour, tonnage et temps de chaque tour, d'après les appuis sur Lap. */
export interface Score { r: number; x: number[] }
export interface AMove { name: string; n: number; unit: string; kg: number | null; two: boolean }
export interface Round { s: number; start: number; end: number; dur: number[]; n: number[] }
export interface Amrap {
  moves: AMove[]; minutes: number | null; rounds: Round[]
  watch: Score | null // ce que la montre a compté
  score: Score; edited: boolean
  cap: Score | null // où tu en étais au bout du temps, si le dernier tour a débordé
  counts: number[]; reps: number; tons: number; rpm: number | null; avg: number | null; t0: number // début de l'AMRAP, en secondes depuis la première série
}
/** En dessous, un passage est un appui sur Lap trop rapproché, pas une mesure. */
export const SHORT = 12

export const specOf = (x?: Instance | null): { moves: AMove[]; minutes: number } | null => {
  const w = x?.ov?.mobility ? undefined : x?.t.wod
  if (w?.format !== 'amrap' || !w.moves?.length) return null
  return { minutes: w.minutes ?? 12, moves: roundMoves({ id: 'p', name: '', ...w } as Wod, 'rx').map((r) => ({ name: r.def.fr, n: r.amount ?? 0, unit: r.def.unit, kg: r.load, two: twoHanded(r.key, r.def.load ?? null) })) }
}
export const isAmrap = (x?: Instance | null, title = '') => !!specOf(x) || /amrap/i.test(title)

const at = (x: SetRow) => Date.parse(x.start + 'Z') / 1000
type Stepped = SetRow & { step?: number | null }

/** Les séries répétées en boucle : la montre renvoie les mêmes étapes, dans le même ordre, à chaque tour. */
function loop(rows: SetRow[]): Stepped[][] {
  const A = (rows as Stepped[]).filter((r) => r.type === 'ACTIVE' && r.step != null && r.start), seen = new Map<number, number>()
  A.forEach((r) => seen.set(r.step!, (seen.get(r.step!) ?? 0) + 1))
  const L = A.filter((r) => seen.get(r.step!)! > 1), out: Stepped[][] = []
  for (const r of L) { const g = out[out.length - 1]; if (!g || r.step! <= g[g.length - 1].step!) out.push([r]); else g.push(r) }
  return out
}

export function amrapOf(rows: SetRow[], x?: Instance | null, saved?: Score | null, nameOf: (r: SetRow) => string = (r) => r.exercise ?? r.category ?? 'Mouvement'): Amrap | null {
  const spec = specOf(x), G = loop(rows), ref = G[0] ?? []
  if (!spec && G.length < 2) return null
  const fits = spec && (!ref.length || ref.length === spec.moves.length)
  const moves: AMove[] = fits ? spec.moves : ref.map((r) => ({ name: nameOf(r), n: r.reps ?? 0, unit: 'reps', kg: r.weightKg, two: false }))
  const k = moves.length, t00 = rows.find((r) => r.type === 'ACTIVE' && r.start), first = ref[0] ? at(ref[0]) : 0
  const done = (r?: Stepped) => !!r && ((r.reps ?? 0) > 0 || (r.distanceM ?? 0) > 0)
  const all = G.map((g): Round & { ok: boolean } => {
    const s0 = at(g[0]), l = g[g.length - 1], e = at(l) + (l.durationS ?? 0)
    return { s: e - s0, start: s0 - first, end: e - first, dur: moves.map((_, j) => g[j]?.durationS ?? 0), n: moves.map((_, j) => (done(g[j]) ? g[j].reps || moves[j].n : 0)), ok: g.length === k && done(l) }
  })
  let full = all.length
  while (full && !all[full - 1].ok) full--
  const rounds = all.slice(0, full), rest = all[full], watch: Score | null = G.length ? { r: full, x: rest ? rest.n : moves.map(() => 0) } : null
  const score = saved ? { r: saved.r, x: moves.map((_, j) => saved.x[j] ?? 0) } : watch ?? { r: 0, x: moves.map(() => 0) }
  const edited = !!saved && JSON.stringify(score) !== JSON.stringify(watch)
  const counts = moves.map((m, j) => rounds.slice(0, score.r).reduce((t, r) => t + r.n[j], 0) + Math.max(0, score.r - full) * m.n + score.x[j])
  const reps = counts.reduce((t, n, j) => t + (moves[j].unit === 'reps' ? n : 0), 0)
  const tons = counts.reduce((t, n, j) => t + (moves[j].unit === 'reps' ? n * (moves[j].kg ?? 0) * (moves[j].two ? 2 : 1) : 0), 0)
  const minutes = spec?.minutes ?? null, last = rounds[full - 1]?.end ?? 0
  let cap: Score | null = null
  if (!edited && minutes && last > minutes * 60 + 20) {
    const r = rounds.filter((q) => q.end <= minutes * 60).length, q = rounds[r]; let t = q.start
    cap = { r, x: q.dur.map((d, j) => ((t += d) <= minutes * 60 ? q.n[j] : 0)) }
    for (let j = 1; j < k; j++) if (!cap.x[j - 1]) cap.x[j] = 0
  }
  const span = edited || !last ? (minutes ?? 0) * 60 : Math.max(last, watch!.x.some(Boolean) ? (minutes ?? 0) * 60 : 0)
  return { moves, minutes, rounds, watch, score, edited, cap, counts, reps, tons, rpm: span ? (reps * 60) / span : null, avg: full ? rounds.reduce((t, r) => t + r.s, 0) / full : null, t0: t00 && ref[0] ? first - at(t00) : 0 }
}

const s = (n: number) => (n > 1 ? 's' : '')
export const extra = (c: Score) => c.x.reduce((a, b) => a + b, 0)
export const scoreText = (c: Score) => `${c.r} tour${s(c.r)} + ${extra(c)} rep${s(extra(c))}`
export const tonText = (kg: number) => (kg >= 1000 ? `${(kg / 1000).toFixed(2).replace('.', ',')} t` : `${Math.round(kg)} kg`)
export const median = (v: number[]) => { const a = [...v].sort((p, q) => p - q), m = a.length >> 1; return !a.length ? null : a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2 }
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length

/** Première moitié contre seconde moitié, et ce que l'allure du début aurait donné. */
export function paceOf(a: Amrap) {
  const R = a.rounds, h = Math.floor(R.length / 2)
  if (h < 1 || R.length < 3) return null
  const A = mean(R.slice(0, h).map((r) => r.s)), B = mean(R.slice(-h).map((r) => r.s))
  const slow = R.reduce((b, r, i) => (i && r.s > R[b].s ? i : b), 0), lost = slow ? R[slow].s - R[slow - 1].s : 0
  const by = slow ? a.moves.map((_, j) => R[slow].dur[j] - R[slow - 1].dur[j]) : [], j = by.indexOf(Math.max(...by))
  const n = a.minutes ? (a.minutes * 60) / A : 0, per = a.moves.reduce((t, m) => t + (m.unit === 'reps' ? m.n : 0), 0)
  return { h, A, B, pct: Math.round((B / A - 1) * 100), slow, lost, move: j >= 0 ? a.moves[j] : null, by: by[j] ?? 0, proj: n ? { r: Math.floor(n), x: Math.floor((n % 1) * per) } : null }
}
