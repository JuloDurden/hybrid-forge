import { addDays, isoDay, parseDay } from './data'
import { rated, sores } from './bobos'
import { planFeelKey, type Feel, type SetRow } from './sessions'
import { doneFor } from './sessionModel'
import { WMOVES, type WodMove } from './wod'
import type { Adjust, Instance, PlanState } from './plans'
import { FAMILIES, famOf, levelOf, bandOf, nextBand, prevBand, BAND_STEPS, type Family } from './ladder'

/** Monter, rester ou descendre d'un palier, d'après les séances du plan et les Quickies. Rien ne change sans accord. */

export interface Try { d: string; reps: number[]; held: boolean; low: boolean }
/** Passages récents sur le palier actuel, du plus ancien au plus récent. */
export function tries(f: Family, st: PlanState, all: Instance[], feel: Record<string, Feel>, setsOf: Record<string, SetRow[]>, quick: { d: string; sets: SetRow[] }[] = []): Try[] {
  const i = levelOf(st, f), L = f.levels[i]
  if (!L) return []
  const [S, R] = L.goal, from = f.id === 'traction' && L.key === 'banded-pull-up' ? st.bandFrom ?? '2026-12-31' : st.levelFrom?.[f.id], out: Try[] = []
  for (const r of rated(all, feel)) {
    const m = r.x.t.wod?.moves?.find((y) => y.key === L.key || (f.auto && famOf(y.key) === f && f.levels.findIndex((l) => l.key === y.key) > i && r.x.date < (st.levelSet ?? '9')))
    if (!m || r.x.t.wod?.format !== 'sets' || !r.x.activity || (from && r.x.date < from) || r.x.ov?.light) continue
    const d = doneFor(m.key, setsOf[String(r.x.activity.id)] ?? []), v = d ? (L.unit === 's' ? d.sec : d.reps) : []
    if (!v.length) continue
    const want = (m.sets ?? 3) * (m.reps ?? R), n = Math.min(S, m.sets ?? S)
    out.push({ d: r.x.date, reps: v, held: r.rpe <= 7 && v.filter((x) => x >= R).length >= n, low: v.reduce((a, b) => a + b, 0) < 0.7 * want })
  }
  if (f.quick) for (const q of quick) {
    if (from && q.d < from) continue
    const v = q.sets.filter((s) => s.type === 'ACTIVE' && s.category === f.quick && s.reps).map((s) => s.reps!)
    if (v.length) out.push({ d: q.d, reps: v, held: v.filter((x) => x >= R).length >= S, low: false })
  }
  return out.sort((a, b) => a.d.localeCompare(b.d))
}

const low = (t: string) => t[0].toLowerCase() + t.slice(1)
const day = (d: string) => parseDay(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })
export function progressAdjust(st: PlanState, all: Instance[], feel: Record<string, Feel>, setsOf: Record<string, SetRow[]>, quick: { d: string; sets: SetRow[] }[], today: string): Adjust | null {
  const hurt = sores(all, feel, today), since = isoDay(addDays(parseDay(today), -28))
  for (const f of FAMILIES) {
    if (!f.auto) continue
    const i = levelOf(st, f), L = f.levels[i]
    if (!L || st.trial?.[f.id]) continue
    const T = tries(f, st, all, feel, setsOf, quick).filter((t) => t.d >= since), a = T.at(-1), b = T.at(-2)
    if (!a || !b) continue
    const up = a.held && b.held, down = a.low && b.low
    if (!up && !down) continue
    const banded = L.key === 'banded-pull-up', kg = bandOf(st), k = `${f.id}-${L.key}${banded ? kg : ''}-${a.d}`
    if (st.decisions[`prog-${k}`]) continue
    const zones = Object.keys(WMOVES[L.key]?.mus ?? {})
    if (up && hurt.some((h) => zones.includes(h.z.split(':')[1]) || /épaule|coude|poignet/.test(h.z) && f.id !== 'burpee')) continue
    if (banded && (up ? nextBand(kg) : prevBand(kg)) != null) {
      const to = (up ? nextBand(kg) : prevBand(kg))!, txt = (n: number) => BAND_STEPS.find((s) => s.kg === n)!.set.join(' + ')
      return { id: `prog-${k}`, kind: 'level', title: up ? `Tractions : ${kg} kg d’aide, c’est acquis` : `Tractions : ${kg} kg d’aide, c’est encore dur`, why: up ? 'Objectif tenu deux séances de suite.' : 'Moins de 70 % des reps deux séances de suite.',
        change: `On passe à ${to} kg d’aide (${txt(to)}).`, diff: [{ n: 'Élastiques', a: txt(kg), b: txt(to) }], apply: (s) => ({ ...s, band: to, bandFrom: today }) }
    }
    const N = f.levels[i + (up ? 1 : -1)]
    if (!N) continue
    if (down) return { id: `prog-${k}`, kind: 'level', title: `${L.name} : on redescend d’un palier ?`, why: 'Moins de 70 % des reps deux séances de suite.', change: `On repasse à « ${N.name} » pour consolider.`, diff: [{ n: f.name, a: L.name, b: N.name }], apply: (s) => ({ ...s, levels: { ...s.levels, [f.id]: i - 1 }, levelFrom: { ...s.levelFrom, [f.id]: today } }) }
    // le palier suivant entre par une série, dans la prochaine séance en séries ; sinon dans les Quickies
    const x = all.find((y) => !y.activity && y.date >= today && !feel[planFeelKey(y)] && y.t.wod?.format === 'sets' && y.t.wod.moves?.some((m) => m.key === L.key && (m.sets ?? 3) > 1)), m = x?.t.wod?.moves?.find((y) => y.key === L.key)
    const r1 = Math.max(1, Math.round(N.goal[1] / 2)), n = (m?.sets ?? 3) - 1
    const apply = (s: PlanState): PlanState => ({ ...s, trial: { ...s.trial, [f.id]: today }, overrides: x && m ? { ...s.overrides, [x.id]: { ...s.overrides[x.id], swap: { ...s.overrides[x.id]?.swap, [L.key]: [{ key: N.key, sets: 1, reps: r1 }, { ...m, sets: n }] } } } : s.overrides })
    return { id: `prog-${k}`, kind: 'level', title: `${f.name} : on essaie « ${N.name} » ?`, why: 'Objectif tenu deux séances de suite.', change: x ? `« ${x.t.title} » (${day(x.date)}) : une série de ${r1}, puis tu finis comme avant.` : `Commence tes séries par ${r1} reps, puis finis ${low(L.name)}.`,
      diff: x && m ? [{ n: 'Série 1', a: '', b: `${r1} × ${low(N.name)}` }, { n: n > 1 ? `Séries 2 à ${n + 1}` : 'Série 2', a: '', b: `${m.reps} × ${low(L.name)}` }] : [{ n: 'Début de série', a: '', b: `${r1} × ${low(N.name)}` }, { n: 'Fin de série', a: '', b: low(L.name) }], apply }
  }
  return null
}

/** Reps du même mouvement à un autre palier : moins si c'est plus dur, un peu plus si c'est plus simple. */
export function varied(m: WodMove, f: Family, from: number, to: number): WodMove {
  const a = f.levels[from], b = f.levels[to]
  if (from === to) return m
  const r = m.reps ?? a.goal[1], k = to > from ? 0.6 ** (to - from) : Math.min(1.5, 1.2 ** (from - to)), d = WMOVES[b.key]
  const reps = a.unit === b.unit ? Math.max(1, Math.round(r * k)) : Math.min(b.goal[1], b.unit === 's' ? 30 : 10)
  return { key: b.key, ...(m.sets ? { sets: m.sets } : {}), ...(m.rest ? { rest: m.rest } : {}), reps, ...(d?.load ? { load: d.my ?? d.sc } : {}) }
}
