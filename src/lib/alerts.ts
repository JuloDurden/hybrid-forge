import { addDays, categorize, isoDay, parseDay, relativeTime, type Activity, type AppData } from './data'
import { METS, fmtMet } from './health'
import { loadWeights } from './weights'
import { readJson, readJsonWithSha, writeJson, type RepoConfig } from './github'
import type { ExerciseHistory } from './library'
import { calendars, EMPTY, type PlanState } from './plans'
import { maxLoads } from './prefs'

/**
 * Ce qui sort du lot, relu à chaque chargement des données (donc après chaque synchro).
 * Chaque règle renvoie zéro, un ou plusieurs points. L'identifiant contient la valeur : un point écarté
 * ne revient pas, mais une nouvelle valeur bizarre en crée un autre.
 */
export type Rule = 'sync' | 'watch' | 'fcmax' | 'loads' | 'gear' | 'acts' | 'health' | 'weight' | 'week' | 'healthfit' | 'token'
export const RULES: Record<Rule, string> = { sync: 'Synchro', watch: 'Envoi à la montre', fcmax: 'FC max', loads: 'Charges et reps', gear: 'Matériel', acts: 'Activités', health: 'Santé', weight: 'Poids', week: 'Semaine d’entraînement', healthfit: 'HealthFit', token: 'Jeton' }
export interface Suspect { activityId: number; key: string; date: string; from: number; to: number; what: 'kg' | 'reps' }
export interface Alert { id: string; rule: Rule; t: string; x: string; href: string; fix?: Suspect; sec?: string } // sec : rubrique des réglages concernée
type Hist = Record<string, ExerciseHistory>
type Job = { key: string; hash: string; date: string; job?: { name?: string } }
export interface AlertInput { data: AppData; hist: Hist; weights: { d: string; kg: number }[]; plan: PlanState; schedule: { mode?: string; jobs?: Job[] }; sent: Record<string, { hash: string; date: string }>; runFailed: boolean; names?: Record<string, string>; tokenExp?: string; now?: Date }

const f1 = (x: number) => String(Math.round(x * 10) / 10).replace('.', ',')
const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) / 2)]
const day = (d: string, y = false) => parseDay(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', ...(y || d.slice(0, 4) !== String(new Date().getFullYear()) ? { year: 'numeric' } : {}) })
const pl = (n: number, s: string) => `${n} ${s}${n > 1 ? 's' : ''}`
export const lift = (key: string) => { const [c, e] = key.split('/'); const s = (e || c).replaceAll('_', ' ').toLowerCase(); return s[0].toUpperCase() + s.slice(1) }

/** Fréquence maximale crédible d'une activité : un pic isolé, loin de la moyenne, est une erreur du capteur au poignet. */
export function credible(a: Activity): boolean {
  if (!a.maxHR || !a.avgHR || a.maxHR > 210) return false
  const z5 = a.hrZonesS?.[4]
  return a.maxHR - a.avgHR <= 65 && (z5 == null || z5 >= 20)
}
export function hrPeaks(data: AppData, now = new Date()) {
  const from = isoDay(addDays(now, -730)), hi = data.activities.filter((a) => a.maxHR && a.start.slice(0, 10) >= from).sort((a, b) => b.maxHR! - a.maxHR!)
  const best = hi.find(credible) ?? null
  return { best, odd: hi.filter((a) => !credible(a) && a.maxHR! > (best?.maxHR ?? 0)).slice(0, 3) }
}

export function suspects(hist: Hist, now = new Date()): Suspect[] {
  const out: Suspect[] = [], recent = isoDay(addDays(now, -60))
  for (const [key, h] of Object.entries(hist)) {
    const best = [...h.sessions].sort((a, b) => a.date.localeCompare(b.date))
    let top = 0, seen = 0
    for (const s of best) {
      const w = s.sets.map((x) => x[1] ?? 0).filter((x) => x > 0), r = s.sets.map((x) => x[0] ?? 0).filter((x) => x > 0), seenOdd = new Set<number>()
      if (w.length > 2) { const m = med(w); for (const x of w) if (x > m * 3 && x > 20 && !seenOdd.has(x)) { seenOdd.add(x); out.push({ activityId: s.activityId, key, date: s.date, from: x, to: m, what: 'kg' }) } }
      const mx = Math.max(0, ...w)
      // bond soudain : 60 % de plus que tout ce qui a été fait avant sur ce mouvement
      if (s.date >= recent && seen >= 4 && top >= 10 && mx > top * 1.6 && !seenOdd.has(mx)) out.push({ activityId: s.activityId, key, date: s.date, from: mx, to: top, what: 'kg' })
      if (s.date >= recent && r.length > 2) { const m = med(r), x = Math.max(...r); if (x > 40 && x > m * 4) out.push({ activityId: s.activityId, key, date: s.date, from: x, to: m, what: 'reps' }) }
      if (w.length && !seenOdd.has(mx)) { top = Math.max(top, mx); seen++ }
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date))
}

export function buildAlerts(x: AlertInput): Alert[] {
  const now = x.now ?? new Date(), today = isoDay(now), h = now.getHours(), { data } = x, out: Alert[] = [], add = (rule: Rule, id: string, t: string, txt: string, href: string, fix?: Suspect, sec?: string) => out.push({ rule, id: `${rule}:${id}`, t, x: txt, href, fix, sec })
  const at_ = (id: number, key: string) => `#seances/${id}~${key}` // ouvre la séance, sur la série concernée
  const acts = data.activities.filter((a) => a.source !== 'app'), since = (n: number) => isoDay(addDays(now, -n)), ath = data.profile?.athlete, cons = data.profile?.constraints

  // ---- synchro
  const at = data.status.syncedAt ? Date.parse(data.status.syncedAt) : 0, late = (now.getTime() - at) / 36e5
  if (x.runFailed) add('sync', `echec-${today}`, 'La dernière synchro a échoué', 'Relance-la. Si elle échoue encore, la connexion à Garmin est peut-être à refaire.', '#reglages/syn')
  else if (at && late > (h >= 11 && h < 23 ? 4 : 13)) add('sync', `retard-${today}`, 'Synchro en retard', `Dernières données reçues ${relativeTime(data.status.syncedAt)}.`, '#reglages/syn')
  if (h >= 10 && late < 6) {
    const no = (d: string) => data.health[d]?.sleepS == null
    if (no(today) && no(since(1)) && !no(since(3))) add('sync', `sommeil-${today}`, 'Pas de sommeil depuis deux nuits', 'La montre n’était pas portée, ou elle n’a pas encore transmis ses données au téléphone.', '#sante/sommeil')
  }

  // ---- montre
  if ((x.schedule.mode ?? 'day') !== 'off' && at && late < 6) {
    const j = (x.schedule.jobs ?? []).find((y) => y.date === today && x.sent[y.key]?.hash !== y.hash)
    if (j) add('watch', `${j.key}-${j.hash}`, 'Séance du jour absente de la montre', `« ${j.job?.name ?? 'La séance'} » n’est pas encore partie. Lance une synchro.`, '#reglages/syn')
  }

  // ---- FC max
  const pk = hrPeaks(data, now).best
  if (pk && ath?.hrMax && pk.maxHR! > ath.hrMax) add('fcmax', String(pk.maxHR), `FC max : ${Math.round(pk.maxHR!)} relevée, ${ath.hrMax} réglée`, `« ${pk.name} », le ${day(pk.start.slice(0, 10))}. Tes zones partent de cette valeur.`, '#reglages/prof')

  // ---- charges et reps
  for (const s of suspects(x.hist, now).slice(0, 8)) add('loads', `${s.activityId}-${s.key}-${s.from}`, s.what === 'kg' ? `Charge douteuse : ${f1(s.from)} kg` : `Reps douteuses : ${s.from}`, `${x.names?.[s.key] ?? lift(s.key)}, le ${day(s.date)}. ${s.what === 'kg' ? `D’habitude autour de ${f1(s.to)} kg.` : `Les autres séries tournent autour de ${s.to}.`}`, at_(s.activityId, s.key), s, 'don')

  // ---- charges au-delà de ce que le matériel permet
  const g = maxLoads(), over = (rx: RegExp, max: number, id: string, t: string) => {
    const b = { kg: 0, d: '', a: 0, k: '' }
    if (max) for (const [k, e] of Object.entries(x.hist)) if (rx.test(k)) for (const s of e.sessions) if (s.date >= since(365)) for (const y of s.sets) if (y[1] && y[1] <= max * 1.35 && y[1] > b.kg) { b.kg = y[1]; b.d = s.date; b.a = s.activityId; b.k = k }
    if (b.kg > max) add('gear', `${id}-${b.kg}`, `${t} : ${f1(b.kg)} kg notés, ${f1(max)} possibles`, `${x.names?.[b.k] ?? lift(b.k)}, le ${day(b.d)}. Corrige la série, ou ajoute le poids manquant dans Réglages, Matériel.`, at_(b.a, b.k), undefined, 'mat')
  }
  over(/DUMBB?ELL/, g.db, 'db', 'Haltères')
  over(/BARBELL|DEADLIFT$|BACK_SQUAT|MILITARY_PRESS/, g.bar, 'bar', 'Barre')

  // ---- activités
  const near = acts.filter((a) => a.start.slice(0, 10) >= since(45)).sort((a, b) => a.start.localeCompare(b.start)), t0 = (a: Activity) => Date.parse(a.start.replace(' ', 'T'))
  near.forEach((a, i) => {
    const b = near[i + 1], d = a.start.slice(0, 10), min = (a.durationS ?? 0) / 60, km = (a.distanceM ?? 0) / 1000, cat = categorize(a, data.profile?.activityRules)
    if (b && a.durationS && b.durationS && t0(b) < t0(a) + Math.min(a.durationS, b.durationS) * 700) add('acts', `double-${a.id}-${b.id}`, 'Deux activités en même temps', `« ${a.name} » et « ${b.name} », le ${day(d)}. L’une compte peut-être en double.`, `#seances/${a.id}`)
    if (cat === 'run' && min >= 10 && km > 0 && min / km < 4) add('acts', `allure-${a.id}`, 'Allure impossible', `${Math.floor(min / km)}:${String(Math.round((min / km % 1) * 60)).padStart(2, '0')} au km sur « ${a.name} », le ${day(d)}. La distance est sans doute fausse.`, `#seances/${a.id}`)
    if (min > 240) add('acts', `longue-${a.id}`, `Activité de ${Math.floor(min / 60)} h`, `« ${a.name} », le ${day(d)}. Chrono oublié ?`, `#seances/${a.id}`)
  })

  // ---- santé : la dernière valeur connue, comparée à tes 60 jours d'avant
  for (const m of METS) {
    if (m.k === 'rdy' || m.k === 'bb') continue
    const d = m.k === 'str' ? since(1) : data.health[today]?.[m.f] != null ? today : null, v = d ? (data.health[d]?.[m.f] as number | null | undefined) : null
    if (d == null || v == null) continue
    const past = Array.from({ length: 60 }, (_, i) => data.health[isoDay(addDays(parseDay(d), -i - 1))]?.[m.f] as number | null | undefined).filter((y): y is number => y != null)
    if (past.length < 25) continue
    const avg = past.reduce((p, q) => p + q, 0) / past.length, sd = Math.sqrt(past.reduce((p, q) => p + (q - avg) ** 2, 0) / past.length)
    if (sd && ((v - avg) / sd) * -m.good > 2.4) add('health', `${m.k}-${d}`, `${m.n} : ${fmtMet(m.k, v * m.m)}${m.u && m.k !== 'slp' ? ` ${m.u}` : ''} ${m.k === 'str' ? 'hier' : 'cette nuit'}`, `Loin de ton habitude, autour de ${fmtMet(m.k, avg * m.m)}. Une valeur isolée arrive ; écoute surtout tes sensations.`, '#sante')
  }

  // ---- poids
  const w = x.weights[x.weights.length - 1], age = w ? Math.round((now.getTime() - parseDay(w.d).getTime()) / 864e5) : null, goalKg = data.profile?.goals.some((y) => y.metric === 'weightKg')
  if (goalKg && (age == null || age > 30)) add('weight', `vieux-${today.slice(0, 7)}`, 'Pesée à refaire', w ? `La dernière date du ${day(w.d)} : ${f1(w.kg)} kg. Ton objectif de poids ne bouge plus.` : 'Aucune pesée enregistrée, alors que tu as un objectif de poids.', '#reglages/prof')
  const w0 = x.weights[x.weights.length - 2]
  if (w && w0 && age! <= 30 && Math.abs(w.kg - w0.kg) > 4 && parseDay(w.d).getTime() - parseDay(w0.d).getTime() < 15 * 864e5) add('weight', `saut-${w.d}`, `${f1(Math.abs(w.kg - w0.kg))} kg d’écart entre deux pesées`, `${f1(w0.kg)} puis ${f1(w.kg)} kg, le ${day(w.d)}. Erreur de saisie ?`, '#reglages/prof')

  // ---- semaine prévue face au rythme choisi
  try {
    const { cal } = calendars({ ...EMPTY, ...x.plan }, data)
    if (cal && !x.plan.active?.paused && cons) {
      const mon = isoDay(addDays(now, -((now.getDay() + 6) % 7))), sun = isoDay(addDays(parseDay(mon), 6)), up = cal.weeks.flatMap((q) => q.inst).filter((q) => q.date >= mon && q.date <= sun && q.t.kind !== 'mobility')
      if (up.length > cons.sessionsPerWeekMax) add('week', `n-${mon}-${up.length}`, `${pl(up.length, 'séance')} prévues cette semaine`, `Tu t’es fixé ${cons.sessionsPerWeekMax} au plus. Déplace ou allège-en une.`, '#plan')
      const long = up.find((q) => q.date >= today && q.min > cons.sessionMinutesMax * 1.1)
      if (long) add('week', `d-${long.id}-${long.date}`, `Séance de ${Math.round(long.min)} min prévue`, `« ${long.t.title} », le ${day(long.date)}. Ta limite est à ${cons.sessionMinutesMax} min.`, '#plan')
      const J = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'], N = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
      const fut = cal.weeks.flatMap((q) => q.inst).filter((q) => q.date >= today && !q.activity && q.t.kind !== 'mobility'), off = new Set(fut.map((q) => parseDay(q.date).getDay()).filter((k) => cons.trainingDays.length && !cons.trainingDays.includes(J[k])))
      for (const k of off) add('week', `jour-${x.plan.active?.planId}-${k}`, `Séances prévues le ${N[k]}`, 'Ce n’est pas un de tes jours d’entraînement. Déplace-les, ou ajoute ce jour à ton rythme.', '#reglages/obj')
      const hrs = cons.noHeavyLegsHoursBeforeLongRun ?? 36
      for (const l of fut.filter((q) => q.t.kind === 'long')) { const q = fut.find((y) => y.date < l.date && (parseDay(l.date).getTime() - parseDay(y.date).getTime()) / 36e5 < hrs && y.t.wod?.moves?.some((m) => /squat|deadlift|rdl|lunge/.test(m.key))); if (q) add('week', `jambes-${q.id}-${l.id}`, 'Jambes trop près de la sortie longue', `« ${q.t.title} » le ${day(q.date)}, sortie longue le ${day(l.date)}. Tu veux au moins ${hrs} h entre les deux.`, '#plan') }
    }
    if (cons) {
      const mon = addDays(now, -((now.getDay() + 6) % 7)), run = (k: number) => { const a = isoDay(addDays(mon, -7 * k)), b = isoDay(addDays(mon, -7 * k + 6)); return acts.filter((y) => { const d = y.start.slice(0, 10); return d >= a && d <= b && categorize(y, data.profile?.activityRules) === 'run' }).reduce((t, y) => t + (y.durationS ?? 0) / 60, 0) }
      const old = [1, 2, 3].map(run).filter((m) => m > 0), ref = old.length ? old.reduce((p, q) => p + q, 0) / old.length : 0, cur = run(0), pct = cons.weeklyVolumeIncreaseMaxPct ?? 10
      if (ref && cur > ref * (1 + pct / 100) + 15) add('week', `volume-${isoDay(mon)}`, 'Volume de course en forte hausse', `${Math.round(cur)} min cette semaine, contre ${Math.round(ref)} en moyenne avant. Tu t’es fixé ${pct} % au plus.`, '#seances')
    }
  } catch { /* plan illisible : pas de point */ }

  // ---- HealthFit
  const hf = acts.filter((a) => a.source === 'healthfit').map((a) => a.start.slice(0, 10)).sort().pop()
  if (hf && hf < since(60)) add('healthfit', hf, 'HealthFit silencieux', `Rien d’importé depuis le ${day(hf)}. Normal si tu n’enregistres plus de séance avec l’Apple Watch.`, '#reglages/syn')

  // ---- jeton
  if (x.tokenExp) { const n = Math.ceil((parseDay(x.tokenExp).getTime() - now.getTime()) / 864e5); if (n <= 14) add('token', `${x.tokenExp}-${n <= 3 ? 'fin' : 'bientot'}`, n > 0 ? `Le jeton expire dans ${pl(n, 'jour')}` : 'Le jeton a expiré', 'Crée-en un nouveau sur GitHub et colle-le ici, puis rescanne le QR code sur tes autres appareils.', '#reglages/app') }
  return out
}

// ---------- Lecture et points écartés ----------

export interface AlertsFile { dismissed: Record<string, string> }
const PATH = 'data/alerts.json'
export async function loadAlertInput(c: RepoConfig, data: AppData): Promise<AlertInput & { dismissed: Record<string, string>; sha: string | null }> {
  const [hist, weights, plan, schedule, sent, dis, runFailed, names] = await Promise.all([
    readJson<Hist>(c, 'data/exercises.json', {}), loadWeights(c).then((r) => r.all), readJson<PlanState>(c, 'data/plans/state.json', EMPTY),
    readJson<AlertInput['schedule']>(c, 'data/plans/schedule.json', {}), readJson<AlertInput['sent']>(c, 'data/plans/sent.json', {}),
    readJsonWithSha<AlertsFile>(c, PATH, { dismissed: {} }), syncRuns(c, 5).then((r) => r.find((y) => y.done)?.ok === false).catch(() => false), import('../data/garmin-fr.json').then((m) => m.default as Record<string, string>),
  ])
  return { data, hist, weights, plan, schedule, sent, runFailed, names, tokenExp: c.exp, dismissed: dis.data.dismissed ?? {}, sha: dis.sha }
}
export const saveDismissed = (c: RepoConfig, dismissed: Record<string, string>, sha: string | null) => writeJson(c, PATH, { dismissed }, sha, 'état: points écartés')

export interface SyncRun { at: string; ok: boolean; done: boolean }
export async function syncRuns(c: RepoConfig, n = 40): Promise<SyncRun[]> {
  const r = await fetch(`https://api.github.com/repos/${c.owner}/${c.repo}/actions/workflows/sync.yml/runs?per_page=${n}`, { headers: { Authorization: `Bearer ${c.token}`, Accept: 'application/vnd.github+json' }, cache: 'no-store' })
  if (!r.ok) throw new Error(`Synchros illisibles (${r.status})`)
  return ((await r.json()).workflow_runs as { created_at: string; status: string; conclusion: string | null }[]).map((y) => ({ at: y.created_at, done: y.status === 'completed' && y.conclusion !== 'cancelled', ok: y.conclusion === 'success' }))
}
