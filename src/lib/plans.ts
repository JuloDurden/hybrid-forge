import raw from '../data/plans.json'
import { addDays, categorize, isoDay, parseDay, type Activity, type AppData } from './data'
import { readJsonWithSha, writeJson, type RepoConfig } from './github'
import { estimate, garminWorkouts, mobilitySteps, resolveMove, WMOVES, type GStep, type Wod, type WodMove } from './wod'
import { atLevel } from './ladder'

// ---------- Modèles ----------

export type Kind = 'run' | 'long' | 'strength' | 'pull' | 'mobility' | 'wod' | 'rehab'
export interface RunSpec { warm: number; reps: number; on: number; off: number; cool: number; hr: [number, number] }
export interface SessionT {
  d: number; kind: Kind; title: string; detail: string | null; min: number; key: boolean
  run?: RunSpec; wod?: Partial<Wod>; mob?: { protocol: string; minutes: number }
}
export interface WeekT { n: number; criteria: { sessions: number; pain: number; runHr: number }; sessions: SessionT[] }
export interface PlanT {
  id: string; name: string; weeks_label: string; per_week: string; color: string; desc: string; tags: string[]
  draft?: boolean; combinable?: boolean; gates?: string[]; rules?: string[]
  phases?: { name: string; weeks: number[]; color: string }[]; weeks?: WeekT[]
  // plans de rééducation : en parallèle du plan principal
  category?: 'rehab'; zone?: string; protocol?: string; subs?: Record<string, string[]>
}
export const PLANS = raw as unknown as PlanT[]
export const MAIN_PLANS = PLANS.filter((p) => p.category !== 'rehab')
export const REHAB_PLANS = PLANS.filter((p) => p.category === 'rehab')
export const COLOR: Record<string, string> = { lime: 'var(--mobility)', blue: 'var(--lift)', pink: 'var(--wod)', orange: 'var(--run)' }
export const KIND_COLOR: Record<Kind, string> = { run: 'var(--run)', long: 'var(--run)', strength: 'var(--lift)', pull: 'var(--wod)', mobility: 'var(--mobility)', wod: 'var(--wod)', rehab: 'var(--warn)' }

// ---------- État (repo privé) ----------

export type SendMode = 'day' | 'week' | 'off'
export const SEND_MODES: { id: SendMode; label: string; hint: string }[] = [
  { id: 'day', label: 'Chaque jour', hint: 'la veille au soir, la séance du lendemain' },
  { id: 'week', label: 'Chaque semaine', hint: 'le dimanche, toute la semaine suivante' },
  { id: 'off', label: 'Jamais', hint: 'rien ne part tout seul' },
]

export interface Override {
  date?: string; min?: number; note?: string; mobility?: boolean; light?: boolean
  moves?: Record<string, { sets?: number; reps?: number; load?: number }> // séries, reps ou charge ajustées
  swap?: Record<string, WodMove | WodMove[] | null> // mouvement remplacé, coupé en deux, ou retiré (null), pour ménager une zone
  bobo?: number // palier d'adaptation déjà appliqué
  wod?: { minutes?: number; rounds?: number } // partie principale allégée (durée d'AMRAP/EMOM, nombre de tours)
}

/** Durée réelle d'une séance : échauffement + partie principale + retour au calme + pauses entre les parties (≈ 3 min). */
export function sessionMinutes(t: SessionT): number {
  const w = t.wod
  if (!w) return t.min
  const est = estimate({ id: 'x', name: t.title, format: 'fortime', ...w } as Wod, 'rx')
  const parts = [w.warmup?.minutes, est ? est.wodS / 60 : null, w.cooldown?.minutes].filter((x): x is number => !!x)
  return Math.round(parts.reduce((a, b) => a + b, 0) + 3 * Math.max(0, parts.length - 1))
}
export interface ActivePlan { planId: string; start: string; paused?: boolean; repeats: number[]; swaps?: number[] } // swaps : i échange la semaine i et i+1
export interface PlanState {
  active: ActivePlan | null
  // rééducation en parallèle : son propre calendrier, sa douleur, ses déplacements
  rehab?: ActivePlan | null
  rehabPain?: Record<string, number>
  rehabOverrides?: Record<string, Override>
  sendMode?: SendMode
  // progressions : palier par famille, étape d'élastique, essai du palier suivant en cours
  levels?: Record<string, number>
  levelFrom?: Record<string, string>
  levelSet?: string // à partir de quand le plan se cale sur les paliers
  band?: number
  bandFrom?: string
  trial?: Record<string, string>
  pain: Record<string, number>
  gates: Record<string, boolean>
  decisions: Record<string, 'accepted' | 'refused'>
  overrides: Record<string, Override>
  history: { planId: string; start: string; end: string; status: string }[]
}
/** Vue « plan principal » de la rééducation en cours, pour réutiliser calendrier et critères. */
export const rehabView = (st: PlanState): PlanState => ({ ...st, active: st.rehab ?? null, pain: st.rehabPain ?? {}, overrides: st.rehabOverrides ?? {}, decisions: {} })
/** Douleur jour par jour : ce qui est noté (à la journée ou sur une séance), et 0 par défaut du début du plan à aujourd'hui. */
export function withPain(st: PlanState, data: AppData, feel: Record<string, { pain?: number }>): PlanState {
  const pain = { ...st.pain }
  // séance notée avant l'arrivée de l'activité Garmin
  for (const [k, f] of Object.entries(feel)) { const m = /^plan:([^:]+):(.+)$/.exec(k); if (m && f.pain != null) { const d = st.overrides[m[2]]?.date ?? m[1]; pain[d] = Math.max(pain[d] ?? 0, f.pain) } }
  for (const a of data.activities) { const f = feel[String(a.id)]; const d = a.start.slice(0, 10); if (f?.pain != null) pain[d] = Math.max(pain[d] ?? 0, f.pain) }
  if (st.active) for (let d = parseDay(st.active.start), end = isoDay(new Date()); isoDay(d) <= end; d = addDays(d, 1)) pain[isoDay(d)] ??= 0
  return { ...st, pain }
}
/** Premier jour où le plan se cale sur les paliers. */
export const LEVEL_DAY = '2026-12-31'
export const EMPTY: PlanState = { active: null, pain: {}, gates: {}, decisions: {}, overrides: {}, history: [] }
export const STATE_PATH = 'data/plans/state.json'
export const loadState = (c: RepoConfig) => readJsonWithSha<PlanState>(c, STATE_PATH, EMPTY)
export const saveState = (c: RepoConfig, s: PlanState, sha: string | null, msg: string) => writeJson(c, STATE_PATH, s, sha, msg)

// ---------- Calendrier du plan ----------

export const mondayOf = (d: Date) => addDays(d, -((d.getDay() + 6) % 7))
export function nextMonday(d = new Date()) { const m = mondayOf(d); return isoDay(d.getDay() === 1 ? m : addDays(m, 7)) }

/** Suite des semaines du modèle, avec les semaines refaites insérées. */
export function weekSequence(p: PlanT, repeats: number[], swaps: number[] = []) {
  const seq = (p.weeks ?? []).map((w) => w.n)
  for (const idx of [...repeats].sort((a, b) => a - b)) if (idx < seq.length) seq.splice(idx + 1, 0, seq[idx])
  // semaines échangées (ex. semaine allégée avancée pour les fêtes)
  for (const i of swaps) if (i + 1 < seq.length) [seq[i], seq[i + 1]] = [seq[i + 1], seq[i]]
  return seq
}

export type Status = 'ok' | 'warn' | 'missed' | 'today' | 'planned' | 'moved'
export interface Instance {
  id: string; seq: number; week: WeekT; t: SessionT; date: string; baseDate: string
  status: Status; activity?: Activity; ov?: Override; min: number; note?: string
  adapted?: string[] // mouvements remplacés pendant une rééducation (« A → B »)
  rehab?: boolean
}

const CAT: Record<Kind, string[]> = { run: ['run'], long: ['run'], strength: ['strength', 'wod'], pull: ['strength', 'wod'], wod: ['wod', 'strength'], mobility: ['mobility', 'warmup'], rehab: ['strength', 'wod', 'mobility', 'warmup'] }

/** Remplace les mouvements qui chargent la zone en rééducation (premier candidat absent de la séance). */
export function adaptSession(t: SessionT, subs?: Record<string, string[]>): { t: SessionT; adapted: string[] } {
  if (!subs || !t.wod?.moves?.length) return { t, adapted: [] }
  const keys = new Set(t.wod.moves.map((m) => m.key))
  const adapted: string[] = []
  const moves = t.wod.moves.map((m) => {
    const c = subs[m.key]?.find((k) => !keys.has(k))
    if (!c) return m
    keys.add(c)
    adapted.push(`${m.key}>${c}`)
    return { ...m, key: c, load: undefined }
  })
  return adapted.length ? { t: { ...t, wod: { ...t.wod, moves } }, adapted } : { t, adapted }
}

const fold = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

/**
 * Calendrier d'un plan. Une activité est d'abord rattachée à la séance qui porte son nom (entraînement envoyé sur la montre),
 * sinon à une séance de la même catégorie ce jour-là. `others` : titres des séances d'un autre plan en cours (pas à prendre).
 */
export function buildCalendar(p: PlanT, st: PlanState, data: AppData, opt?: { subs?: Record<string, string[]>; others?: Set<string>; rehab?: boolean }) {
  const a = st.active!
  const seq = weekSequence(p, a.repeats, a.swaps)
  const start = parseDay(a.start)
  const today = isoDay(new Date())
  const used = new Set<string>()
  const byDay = new Map<string, Activity[]>()
  for (const act of data.activities) {
    const d = act.start.slice(0, 10)
    byDay.set(d, [...(byDay.get(d) ?? []), act])
  }
  const weeks = seq.map((n, i) => {
    const week = p.weeks!.find((w) => w.n === n)!
    const monday = addDays(start, 7 * i)
    const inst: Instance[] = week.sessions.map((t0, k) => {
      const id = `${i}-${n}-${k}`
      const ov = st.overrides[id]
      const { t: ta, adapted } = adaptSession(t0, opt?.subs)
      const lvl = !opt?.rehab && (ov?.date ?? isoDay(addDays(monday, t0.d))) >= (st.levelSet ?? LEVEL_DAY)
      const t1 = lvl && ta.wod?.moves ? { ...ta, wod: { ...ta.wod, moves: atLevel(ta.wod.moves, st) } } : ta
      const ts = ov?.swap && t1.wod ? { ...t1, wod: { ...t1.wod, moves: (t1.wod.moves ?? []).flatMap((m) => (m.key in ov.swap! ? [ov.swap![m.key] ?? []].flat() : [m])) } } : t1
      const t2 = ov?.moves && ts.wod ? { ...ts, wod: { ...ts.wod, moves: (ts.wod.moves ?? []).map((m) => (ov.moves![m.key] ? { ...m, ...ov.moves![m.key] } : m)) } } : ts
      const t = ov?.wod && t2.wod ? { ...t2, wod: { ...t2.wod, ...ov.wod } } : t2
      const baseDate = isoDay(addDays(monday, t.d))
      const date = ov?.date ?? baseDate
      const cats = ov?.mobility ? CAT.mobility : CAT[t.kind]
      const day = (byDay.get(date) ?? []).filter((x) => !used.has(String(x.id)))
      const act = day.find((x) => fold(x.name ?? '') === fold(t.title))
        ?? day.find((x) => !opt?.others?.has(fold(x.name ?? '')) && cats.includes(categorize(x, data.profile?.activityRules)))
      let status: Status = date < today ? 'missed' : date === today ? 'today' : 'planned'
      if (act) {
        used.add(String(act.id))
        status = 'ok'
        if (t.run && !ov?.mobility && act.avgHR && act.avgHR > t.run.hr[1] + 3) status = 'warn'
      }
      return { id, seq: i, week, t, date, baseDate, status, activity: act, ov, min: ov?.min ?? t.min, note: ov?.note, adapted, rehab: opt?.rehab }
    })
    inst.sort((x, y) => x.date.localeCompare(y.date))
    const end = isoDay(addDays(monday, 6))
    const walkMin = Math.round(data.activities.filter((x) => x.start.slice(0, 10) >= isoDay(monday) && x.start.slice(0, 10) <= end && categorize(x, data.profile?.activityRules) === 'walk')
      .reduce((t, x) => t + (x.durationS ?? 0), 0) / 60)
    return { i, n, week, monday: isoDay(monday), end, inst, walkMin }
  })
  const cur = Math.max(0, weeks.findIndex((w) => today <= w.end))
  const finished = weeks.length > 0 && today > weeks[weeks.length - 1].end
  return { weeks, cur: finished ? weeks.length - 1 : cur, finished, today }
}
export type Calendar = ReturnType<typeof buildCalendar>

/** Séance manquée de la semaine en cours : encore rattrapable d'ici dimanche. */
export const canCatchUp = (x: Instance, today: string) => x.status === 'missed' && isoDay(mondayOf(parseDay(x.date))) === isoDay(mondayOf(parseDay(today)))

// ---------- Critères de passage ----------

export function painMax(st: PlanState, from: string, to: string) {
  let m: number | null = null
  for (const [d, v] of Object.entries(st.pain)) if (d >= from && d <= to) m = Math.max(m ?? 0, v)
  return m
}

export function criteria(w: Calendar['weeks'][number], st: PlanState) {
  const done = w.inst.filter((x) => x.status === 'ok' || x.status === 'warn').length
  const runs = w.inst.filter((x) => x.t.run && !x.ov?.mobility && (x.status === 'ok' || x.status === 'warn'))
  const runsOk = runs.filter((x) => x.status === 'ok').length
  const plannedRuns = w.inst.filter((x) => x.t.run && !x.ov?.mobility).length
  const pain = painMax(st, w.monday, isoDay(addDays(parseDay(w.end), 1)))
  const c = w.week.criteria
  const items = [
    { label: 'Séances faites', value: `${done} / ${w.inst.length}`, ok: done >= c.sessions, need: `${c.sessions} mini` },
    { label: 'Douleur max (semaine et lendemain)', value: pain == null ? 'non notée' : `${pain} / 10`, ok: pain == null ? null : pain <= c.pain, need: `≤ ${c.pain}` },
    { label: 'Marche avec Willow (pour info)', value: `${Math.floor(w.walkMin / 60)} h ${String(w.walkMin % 60).padStart(2, '0')}`, ok: null, need: 'compte dans ta charge' },
    { label: `Courses sous la FC cible`, value: `${runsOk} / ${plannedRuns}`, ok: plannedRuns === 0 ? true : runsOk / plannedRuns >= c.runHr, need: `${Math.ceil(plannedRuns * c.runHr)} mini` },
  ]
  const shown = plannedRuns === 0 ? items.filter((x) => !x.label.startsWith('Courses')) : items
  return { items: shown, pass: shown.every((x) => x.ok !== false) }
}

// ---------- Alléger une séance ----------

/** Partie principale allégée ; échauffement, retour au calme et pauses ne bougent pas. null = rien à alléger (ou déjà fait). */
export function lighten(x: Instance): { ov: Override; what: string; min: number } | null {
  const w = x.t.wod
  if (!w || x.t.kind === 'mobility' || x.ov?.mobility || isLight(x)) return null
  const ov: Override = { light: true }
  let what = ''
  if ((w.format === 'amrap' || w.format === 'emom') && w.minutes && w.minutes > 6) {
    const m = Math.max(6, Math.round(w.minutes * 0.8)); ov.wod = { minutes: m }; what = `${w.format === 'amrap' ? 'AMRAP' : 'EMOM'} de ${m}' au lieu de ${w.minutes}'`
  } else if (w.rounds && w.rounds > 2) {
    ov.wod = { rounds: w.rounds - 1 }; what = `${w.rounds - 1} tours au lieu de ${w.rounds}`
  } else if (w.format === 'sets') {
    ov.moves = Object.fromEntries((w.moves ?? []).filter((m) => (m.sets ?? 3) > 2).map((m) => [m.key, { sets: (m.sets ?? 3) - 1, ...(m.reps ? { reps: m.reps } : {}) }]))
    const ks = Object.keys(ov.moves)
    if (ks.length) what = ks.length === (w.moves ?? []).length || ks.length > 2 ? 'une série de moins par mouvement' : `une série de moins sur ${ks.map((k) => (WMOVES[k]?.fr ?? k).toLowerCase()).join(' et ')}`
  }
  if (!what) return null
  const light = { ...x.t, wod: { ...w, ...ov.wod, moves: (w.moves ?? []).map((m) => (ov.moves?.[m.key] ? { ...m, ...ov.moves[m.key] } : m)) } }
  return { ov, what, min: sessionMinutes(light) }
}
/** Semaine allégée prévue par le plan lui-même (phase « Semaine allégée »). */
export const deloadWeek = (p: PlanT | null | undefined, n: number) => !!p?.phases?.some((x) => /allég/i.test(x.name) && x.weeks.includes(n))
export const isLight = (x: Instance) => !!(x.ov?.light || x.ov?.wod)
/** Applique l'allègement à une ou plusieurs séances, et note la décision pour ne pas le proposer deux fois. */
export function applyLight(s: PlanState, list: Instance[]): PlanState {
  const overrides = { ...s.overrides }, decisions = { ...s.decisions }
  for (const x of list) {
    const l = lighten(x)
    if (!l) continue
    overrides[x.id] = { ...overrides[x.id], ...l.ov, moves: l.ov.moves ? { ...(overrides[x.id]?.moves ?? {}), ...l.ov.moves } : overrides[x.id]?.moves, min: l.min }
    decisions[`hrv-${isoDay(new Date())}`] = 'accepted'
  }
  return { ...s, overrides, decisions }
}

// ---------- Ajustements proposés ----------

export interface Adjust {
  id: string; kind: 'missed' | 'target' | 'form' | 'pain' | 'week' | 'level'
  title: string; why: string; change: string
  diff?: { n: string; a: string; b: string }[] // avant et après, mouvement par mouvement
  apply: (s: PlanState) => PlanState
}

const fmtDay = (d: string) => parseDay(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })

type SetLite = { type?: string; category?: string | null; exercise?: string | null; reps?: number | null }

export function proposals(p: PlanT, st: PlanState, cal: Calendar, data: AppData, setsOf: Record<string, SetLite[]> = {}): Adjust[] {
  const out: Adjust[] = []
  const w = cal.weeks[cal.cur]
  if (!w || cal.finished) return out
  const today = cal.today
  const freeDays = (wk: typeof w) => {
    const res: string[] = []
    for (let d = 0; d < 5; d++) {
      const day = isoDay(addDays(parseDay(wk.monday), d))
      if (day < today) continue
      const there = wk.inst.filter((x) => x.date === day)
      if (there.every((x) => x.t.kind === 'mobility')) res.push(day)
    }
    return res
  }
  // 1. séance clé manquée -> déplacer sur un jour léger
  for (const x of w.inst.filter((i) => i.status === 'missed' && i.t.key && !i.ov?.date)) {
    const free = freeDays(w)[0]
    const id = `move-${x.id}`
    if (st.decisions[id]) continue
    if (free) out.push({ id, kind: 'missed', title: `${x.t.title} de ${fmtDay(x.date)}`, why: 'Séance clé du plan. Il reste un jour léger dans la semaine.',
      change: `La déplacer au ${fmtDay(free)}. Rien d'autre ne bouge.`, apply: (s) => ({ ...s, overrides: { ...s.overrides, [x.id]: { ...s.overrides[x.id], date: free } } }) })
    else out.push({ id, kind: 'missed', title: `${x.t.title} de ${fmtDay(x.date)}`, why: 'Séance clé, mais plus de jour léger cette semaine.',
      change: 'La laisser tomber, sans la rattraper en doublant une journée.', apply: (s) => s })
  }
  // 2. course au-dessus de la FC cible -> la suivante plus lente
  for (const x of w.inst.filter((i) => i.status === 'warn')) {
    const id = `slow-${x.id}`
    if (st.decisions[id]) continue
    const next = w.inst.find((i) => i.t.run && i.date > x.date && (i.status === 'planned' || i.status === 'today'))
    out.push({ id, kind: 'target', title: `${x.t.title} de ${fmtDay(x.date)}`, why: `FC moyenne ${x.activity?.avgHR} pour une cible < ${x.t.run!.hr[1]}.`,
      change: next ? `Faire « ${next.t.title} » à allure plus lente, quitte à marcher plus : la FC passe avant l'allure.` : 'Rester sur cette durée la semaine prochaine, allure plus lente.',
      apply: (s) => next ? ({ ...s, overrides: { ...s.overrides, [next.id]: { ...s.overrides[next.id], note: 'Allure plus lente : FC < ' + next.t.run!.hr[1] + ' avant tout' } } }) : s })
  }
  // 3. douleur >= 4 -> prochaine séance remplacée par la mobilité sciatique
  const recent = [today, isoDay(addDays(new Date(), -1))].map((d) => st.pain[d]).filter((v) => v != null)
  if (recent.some((v) => v >= 4)) {
    const next = w.inst.find((i) => (i.status === 'today' || i.status === 'planned') && i.t.kind !== 'mobility' && !i.ov?.mobility)
    const id = `pain-${today}`
    if (next && !st.decisions[id]) out.push({ id, kind: 'pain', title: `Douleur notée ${Math.max(...recent)}/10`, why: 'Au-dessus de 3/10, on ne charge pas : on calme d\'abord.',
      change: `Remplacer « ${next.t.title} » (${fmtDay(next.date)}) par la mobilité sciatique 15'.`,
      apply: (s) => ({ ...s, overrides: { ...s.overrides, [next.id]: { ...s.overrides[next.id], mobility: true, min: 15 } } }) })
  }
  // 4. HRV sous la normale 3 jours -> séance du jour raccourcie
  const days = [0, 1, 2].map((k) => data.health[isoDay(addDays(new Date(), -k))])
  if (days.every((h) => h?.hrv && h.hrvBaseLow && h.hrv < h.hrvBaseLow)) {
    const next = w.inst.find((i) => (i.status === 'today' || i.status === 'planned') && i.t.kind !== 'mobility')
    const id = `hrv-${today}`
    const l = next && !st.decisions[id] && !deloadWeek(p, w.week.n) ? lighten(next) : null
    if (next && l) {
      out.push({ id, kind: 'form', title: 'HRV sous ta normale depuis 3 jours', why: `Variabilité cardiaque ${days[0]!.hrv} ms pour une normale de ${days[0]!.hrvBaseLow} à ${days[0]!.hrvBaseHigh} ms.`,
        change: `« ${next.t.title} » allégée : ${l.what}. Échauffement et retour au calme inchangés, ≈ ${l.min}' au total au lieu de ≈ ${sessionMinutes(next.t)}'.`,
        apply: (s) => applyLight(s, [next]) })
    }
  }
  // 5. séries non bouclées deux séances de suite -> on tient la charge au lieu de progresser
  const all = cal.weeks.flatMap((x) => x.inst)
  const done = all.filter((x) => (x.status === 'ok' || x.status === 'warn') && x.activity && setsOf[String(x.activity.id)] && x.t.wod?.format === 'sets')
  const mv = (x: Instance) => x.t.wod?.moves ?? []
  const keys = new Set(done.flatMap((x) => mv(x).map((m) => m.key)))
  for (const key of keys) {
    const def = WMOVES[key]
    if (!def?.garmin || def.unit !== 'reps') continue
    const [c, e] = def.garmin.split('/')
    const res = done.filter((x) => mv(x).some((m) => m.key === key)).map((x) => {
      const m = mv(x).find((y) => y.key === key)!
      const got = setsOf[String(x.activity!.id)].filter((r) => r.type === 'ACTIVE' && r.category === c && r.exercise === e).map((r) => r.reps ?? 0)
      return { x, sets: m.sets ?? 3, reps: m.reps ?? 0, got, miss: got.length > 0 && (got.length < (m.sets ?? 3) || got.some((r) => r < (m.reps ?? 0))) }
    }).filter((r) => r.got.length)
    const [a, b] = res.slice(-2)
    if (!a || !b || !a.miss || !b.miss) continue
    const next = all.find((x) => x.date >= today && (x.status === 'planned' || x.status === 'today') && mv(x).some((m) => m.key === key))
    if (!next) continue
    const id = `hold-${key}-${next.id}`
    if (st.decisions[id]) continue
    const nm = mv(next).find((m) => m.key === key)!
    const hold = { sets: b.sets, reps: b.reps }
    const same = (nm.sets ?? 3) === hold.sets && nm.reps === hold.reps
    out.push({ id, kind: 'target', title: `${def.fr} : dernière série pas bouclée`, why: `${fmtDay(a.x.date)} : ${a.got.join('-')} pour ${a.sets}×${a.reps}. ${fmtDay(b.x.date)} : ${b.got.join('-')} pour ${b.sets}×${b.reps}. Tu progresses, mais la fin coince.`,
      change: `« ${next.t.title} » (${fmtDay(next.date)}) : ${same ? 'garder' : `${hold.sets}×${hold.reps} au lieu de ${nm.sets ?? 3}×${nm.reps}`}${same ? ` ${hold.sets}×${hold.reps}` : ''}. Si la dernière série coince : 15 s de pause, puis finis les reps (ou passe à l'élastique plus fort). On avance quand les ${hold.sets} séries sont complètes.`,
      apply: (s) => ({ ...s, overrides: { ...s.overrides, [next.id]: { ...s.overrides[next.id], moves: { ...(s.overrides[next.id]?.moves ?? {}), [key]: hold }, note: `${def.fr} : progression tenue, pause de 15 s si la dernière série coince` } } }) })
  }

  // 6. semaine précédente ratée -> la refaire plutôt qu'avancer
  const prev = cal.weeks[cal.cur - 1]
  if (prev) {
    const c = criteria(prev, st)
    const id = `repeat-${prev.i}`
    const started = w.inst.some((x) => x.status === 'ok' || x.status === 'warn')
    if (!c.pass && !st.decisions[id] && !started) out.push({ id, kind: 'week', title: `Semaine ${prev.n} non validée`, why: c.items.filter((x) => x.ok === false).map((x) => `${x.label} : ${x.value}`).join(' · '),
      change: `Refaire la semaine ${prev.n} cette semaine au lieu de passer à la semaine ${w.n}. La suite du plan est décalée d'une semaine.`,
      apply: (s) => ({ ...s, active: s.active && { ...s.active, repeats: [...s.active.repeats, prev.i] } }) })
  }
  return out
}

// ---------- Feux de reprise ----------

export function gates(st: PlanState, _data: AppData, p: PlanT) {
  return (p.gates ?? []).map((label, k) => ({ label, ok: !!st.gates[String(k)], key: String(k), auto: false as const, info: '' }))
}

// ---------- Envoi Garmin ----------

export type RunStep = { t: 'warm' | 'run' | 'walk' | 'cool'; sec: number; hr?: [number, number] } | { t: 'rep'; n: number; steps: RunStep[] }

export function instanceJob(x: Instance) {
  const name = x.t.title
  // séries modifiées par un ajustement : le résumé est recalculé pour ne pas afficher l'ancienne prescription
  const detail = x.ov?.moves && x.t.wod?.moves
    ? x.t.wod.moves.map((m) => {
      const old = (x.t.detail ?? '').split(', ').find((d) => d.startsWith(WMOVES[m.key]?.fr ?? m.key))
      const kg = old?.match(/ @ .*$/)?.[0] ?? ''
      return `${WMOVES[m.key]?.fr ?? m.key} ${m.sets ?? 3}×${m.reps ?? ''}${kg}`
    }).join(', ')
    : x.t.detail ?? ''
  // charges écrites : celles que le matériel permet, comme dans les étapes envoyées
  const real = (x.t.wod?.moves ?? []).reduce((t, m) => { const n = WMOVES[m.key]?.fr, kg = m.load ? resolveMove(m, 'rx', null).load : null; return n && kg ? t.split(', ').map((q) => (q.startsWith(n) ? q.replace(/@ [\d,.]+ kg/, `@ ${String(kg).replace('.', ',')} kg`) : q)).join(', ') : t }, detail)
  const description = `Hybrid Forge · ${real}${x.note ? ' · ' + x.note : ''}`.slice(0, 200)
  if (x.ov?.mobility || x.t.kind === 'mobility') {
    const p = x.ov?.mobility ? 'cl-sciatique' : x.t.mob!.protocol
    const minutes = x.ov?.mobility ? 15 : x.t.mob!.minutes
    const steps: GStep[] = mobilitySteps(p, minutes)
    return { name: x.ov?.mobility ? 'Mobilité sciatique' : name, date: x.date, description, workouts: [{ name: x.ov?.mobility ? 'Mobilité sciatique' : name, steps }] }
  }
  if (x.t.run) {
    const r = x.t.run
    const k = x.min / x.t.min
    const on = Math.round((r.on * k) / 30) * 30 || 30
    const body: RunStep[] = r.off ? [{ t: 'rep', n: r.reps, steps: [{ t: 'run', sec: on, hr: r.hr }, { t: 'walk', sec: r.off }] }] : [{ t: 'run', sec: on, hr: r.hr }]
    return { name, date: x.date, description, workouts: [{ name, sport: 'running', steps: [{ t: 'warm', sec: r.warm }, ...body, { t: 'cool', sec: r.cool }] }] }
  }
  const w = { format: 'fortime', moves: [], ...(x.t.wod as Partial<Wod>), id: x.id, name } as Wod
  // charges du plan prescrites telles quelles (niveau RX = charges écrites dans le plan)
  return { name, date: x.date, description, workouts: garminWorkouts(w, 'rx') }
}

export async function sendJobs(c: RepoConfig, jobs: ReturnType<typeof instanceJob>[]) {
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
  await writeJson(c, `outbox/workouts/${stamp}-plan.json`, { jobs }, null, `plan: envoi de ${jobs.length} séance(s)`)
}

export function walkMinutes(data: AppData, day: string) {
  return Math.round(data.activities.filter((a) => a.start.startsWith(day) && categorize(a, data.profile?.activityRules) === 'walk').reduce((t, a) => t + (a.durationS ?? 0), 0) / 60)
}

// ---------- Calendrier publié pour l'envoi automatique ----------

const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) }
export const SCHEDULE_PATH = 'data/plans/schedule.json'

export function scheduleOf(st: PlanState, cal: Calendar | null, rcal?: Calendar | null) {
  const mode: SendMode = st.sendMode ?? 'day'
  const of = (a: ActivePlan | null | undefined, c: Calendar | null | undefined) => (!c || !a || a.paused ? [] : c.weeks.flatMap((w) => w.inst)
    .filter((x) => x.date >= c.today && (x.status === 'planned' || x.status === 'today'))
    .map((x) => { const job = instanceJob(x); return { key: `${a.planId}:${a.start}:${x.id}`, hash: hash(JSON.stringify([x.date, job])), date: x.date, job } }))
  return { mode, jobs: [...of(st.active, cal), ...of(st.rehab, rcal)] }
}

/** Les deux calendriers (plan principal adapté + rééducation), sans qu'une activité compte deux fois. */
export function calendars(st: PlanState, data: AppData) {
  const plan = st.active ? PLANS.find((p) => p.id === st.active!.planId) ?? null : null
  const rplan = st.rehab ? PLANS.find((p) => p.id === st.rehab!.planId) ?? null : null
  const titles = (p: PlanT | null) => new Set((p?.weeks ?? []).flatMap((w) => w.sessions.map((x) => fold(x.title))))
  const subs = rplan && !st.rehab?.paused ? rplan.subs : undefined
  const cal = plan ? buildCalendar(plan, st, data, { subs, others: titles(rplan) }) : null
  const rcal = rplan ? buildCalendar(rplan, rehabView(st), data, { others: titles(plan), rehab: true }) : null
  return { plan, rplan, cal, rcal }
}

/** Publie le calendrier si différent de celui du repo (lu juste avant pour avoir le sha à jour). */
export async function publishSchedule(c: RepoConfig, sched: ReturnType<typeof scheduleOf>, tries = 4): Promise<boolean> {
  // réessaie : l'écriture de state.json juste avant peut faire échouer celle-ci (conflit de commit sur la branche)
  for (let k = 0; ; k++) {
    try {
      const cur = await readJsonWithSha<ReturnType<typeof scheduleOf> | null>(c, SCHEDULE_PATH, null)
      const sig = (x: ReturnType<typeof scheduleOf> | null) => (x ? x.mode + x.jobs.map((j) => j.key + j.hash).join() : '')
      if (sig(cur.data) === sig(sched)) return false
      await writeJson(c, SCHEDULE_PATH, sched, cur.sha, `plan: calendrier (${sched.jobs.length} séances, envoi ${sched.mode})`)
      return true
    } catch (e) {
      if (k >= tries - 1) throw e
      await new Promise((r) => setTimeout(r, 1500 * (k + 1)))
    }
  }
}
