import { readJson, type RepoConfig } from './github'
import type { MobLog } from './mobility'
import { setGear, type Gear } from './prefs'

// ---------- Types des fichiers du repo de données ----------

export interface Activity {
  id: number | string
  start: string // "YYYY-MM-DD HH:MM:SS" heure locale
  type: string
  name: string
  durationS: number | null
  movingS: number | null
  distanceM: number | null
  avgHR: number | null
  maxHR: number | null
  load: number | null
  aerobicTE: number | null
  anaerobicTE: number | null
  teLabel: string | null
  calories: number | null
  hrZonesS: (number | null)[]
  vo2max?: number | null
  source: 'garmin' | 'healthfit' | 'app'
  // résumé enrichi (synchro du 19/12) : absent = non enregistré par la montre
  bbChange?: number; waterMl?: number; respAvg?: number; respMax?: number; modMin?: number; vigMin?: number
  avgSpeed?: number; maxSpeed?: number; elevationGainM?: number | null; elevLossM?: number; minElevM?: number; maxElevM?: number
  avgCadence?: number | null; maxCadence?: number; strideCm?: number; vertOscCm?: number; gctMs?: number; vertRatio?: number
  avgPower?: number; maxPower?: number; normPower?: number; staminaStart?: number; staminaEnd?: number; staminaMin?: number
  tempMin?: number; tempMax?: number; steps?: number; sets?: number; reps?: number; teMsg?: string; anTeMsg?: string
  location?: string; lat?: number; lon?: number
}

export interface HealthDay {
  hrv?: number | null
  hrvWeekly?: number | null
  hrvStatus?: string | null
  hrvBaseLow?: number | null
  hrvBaseHigh?: number | null
  sleepS?: number | null
  sleepScore?: number | null
  rhr?: number | null
  readiness?: number | null
  readinessLevel?: string | null
  readinessFeedback?: string | null
  acuteLoad?: number | null
  /** minutes de récupération restantes ; recoveryH : ancien nom du même champ (Garmin compte en minutes) */
  recoveryMin?: number | null
  recoveryH?: number | null
  bedAt?: string | null
  upAt?: string | null
  awakeS?: number | null
  resp?: number | null
  spo2?: number | null
  deepS?: number | null
  remS?: number | null
  bbChange?: number | null
  // journée (synchro de la journée)
  steps?: number | null
  stepsGoal?: number | null
  distanceM?: number | null
  floors?: number | null
  activeKcal?: number | null
  totalKcal?: number | null
  stressAvg?: number | null
  stressMax?: number | null
  stressRestS?: number | null
  stressLowS?: number | null
  stressMedS?: number | null
  stressHighS?: number | null
  intensityMin?: number | null
  intensityGoal?: number | null
  bbNow?: number | null
  bbHigh?: number | null
  bbLow?: number | null
  sedentaryS?: number | null
}

/** Courbes de la journée (data/health/intraday.json) */
export interface Intraday {
  date?: string
  stress?: { t: string; v: number }[]
  bb?: { t: string; v: number }[]
  steps?: { h: number; n: number }[]
  prev?: { date: string; stress: { t: string; v: number }[]; bb: { t: string; v: number }[] }
  sleep?: { start: string | null; end: string | null; awakeS?: number | null; lightS?: number | null; levels: { s: string; e: string; l: 'deep' | 'light' | 'rem' | 'awake'; m: number }[] }
}

export interface LoadBalance {
  monthlyLoadAerobicLow: number; monthlyLoadAerobicLowTargetMin: number; monthlyLoadAerobicLowTargetMax: number
  monthlyLoadAerobicHigh: number; monthlyLoadAerobicHighTargetMin: number; monthlyLoadAerobicHighTargetMax: number
  monthlyLoadAnaerobic: number; monthlyLoadAnaerobicTargetMin: number; monthlyLoadAnaerobicTargetMax: number
}

export interface Status {
  loadBalance?: LoadBalance
  vo2max?: number | null
  vo2maxDate?: string | null
  loadBalancePhrase?: string | null
  syncedAt?: string
}

export interface CalendarItem {
  date: string
  workoutId: number | null
  name: string | null
  sport: string | null
  durationS: number | null
}

export interface Goal {
  id: string
  label: string
  target?: string
  metric: string
  startValue?: number
  targetValue: number
  currentValue?: number
  postponed?: string
  milestone?: { label: string; date: string }
}

export interface Macrocycle {
  id: string
  name: string
  start: string
  weeks: number
  priorities: string[]
}

export interface Profile {
  athlete: { firstName: string; hrMax: number; birthYear?: number; heightCm?: number; weightKg?: number; photo?: string; stepsGoal?: number | null; stepsFrom?: string }
  constraints?: { sessionsPerWeekMax: number; sessionMinutesMax: number; trainingDays: string[]; weeklyVolumeIncreaseMaxPct?: number; noHeavyLegsHoursBeforeLongRun?: number }
  gear?: Partial<Gear>
  goals: Goal[]
  macrocycles: Macrocycle[]
  activityRules: {
    ignoredTypes: string[]
    wodNamePatterns: string[]
    mobilityNamePatterns: string[]
    warmupNamePatterns: string[]
  }
}

export interface AppData {
  activities: Activity[]
  health: Record<string, HealthDay>
  status: Status
  calendar: CalendarItem[]
  profile: Profile | null
  intraday: Intraday
}

/** Séance de mobilité faite dans l'app, vue comme une activité du Journal. */
export const logActivity = (x: MobLog): Activity => ({
  id: x.id, start: x.start, type: 'mobility', name: `Mobilité · ${x.title}`, durationS: x.seconds, movingS: x.seconds, distanceM: null, avgHR: null, maxHR: null,
  load: null, aerobicTE: null, anaerobicTE: null, teLabel: null, calories: null, hrZonesS: [], source: 'app',
})
const at = (s: string) => new Date(s.replace(' ', 'T')).getTime()
/** Ajoute les séances de l'app, sauf celles que la montre a enregistrées au même moment. */
export function withLog(acts: Activity[], log: MobLog[]): Activity[] {
  const watch = acts.filter((a) => a.source !== 'app')
  const extra = log.filter((x) => !watch.some((a) => a.start.slice(0, 10) === x.start.slice(0, 10) && categorize(a) === 'mobility' && Math.abs(at(a.start) - at(x.start)) < Math.max(x.seconds, a.durationS ?? 0) * 1000 + 600000)).map(logActivity)
  return [...watch, ...extra]
}

export async function loadAll(c: RepoConfig): Promise<AppData> {
  const [acts, health, status, calendar, profile, intraday, log] = await Promise.all([
    readJson<Activity[]>(c, 'data/activities/index.json', []),
    readJson<Record<string, HealthDay>>(c, 'data/health/daily.json', {}),
    readJson<Status>(c, 'data/status.json', {}),
    readJson<CalendarItem[]>(c, 'data/calendar.json', []),
    readJson<Profile | null>(c, 'data/profile.json', null),
    readJson<Intraday>(c, 'data/health/intraday.json', {}),
    readJson<{ sessions: MobLog[] }>(c, 'data/mobility/log.json', { sessions: [] }).catch(() => ({ sessions: [] as MobLog[] })),
  ])
  const activities = withLog(acts, log.sessions)
  setGear(profile?.gear)
  // objectif de pas choisi dans les réglages : remplace celui de Garmin depuis cette date
  const own = profile?.athlete.stepsGoal
  if (own) for (const [d, x] of Object.entries(health)) if (d >= (profile!.athlete.stepsFrom ?? '')) x.stepsGoal = own
  // les entraînements « Reps · … » (défi quotidien) sont suivis dans leur carte, pas comme séances planifiées
  return { activities, health, status, calendar: calendar.filter((x) => !/^\s*reps ·|reps du jour/i.test(x.name ?? '')), profile, intraday }
}

/** « 52 h », « 3 h 49 », « 12 min » ou « aucune » : récupération restante. */
export function recoveryLabel(h: HealthDay): string {
  const m = h.recoveryMin ?? h.recoveryH
  if (m == null) return '–'
  if (m <= 1) return 'aucune'
  if (m < 60) return `${Math.round(m)} min`
  return m >= 600 ? `${Math.round(m / 60)} h` : `${Math.floor(m / 60)} h ${String(Math.round(m) % 60).padStart(2, '0')}`
}

// ---------- Catégories ----------

export type Category = 'run' | 'strength' | 'wod' | 'mobility' | 'warmup' | 'walk' | 'quick' | 'other'

export const CATEGORY_META: Record<Category, { label: string; color: string }> = {
  run: { label: 'Course', color: 'var(--run)' },
  strength: { label: 'Muscu', color: 'var(--lift)' },
  wod: { label: 'WOD', color: 'var(--wod)' },
  mobility: { label: 'Mobilité', color: 'var(--mobility)' },
  warmup: { label: 'Échauffement', color: 'var(--muted)' },
  walk: { label: 'Marche', color: 'var(--walk)' },
  quick: { label: 'Quickies', color: 'var(--quick)' },
  other: { label: 'Autre', color: 'var(--muted)' },
}

const RUN_TYPES = new Set(['running', 'treadmill_running', 'trail_running', 'track_running', 'virtual_run', 'indoor_running'])
const MOBILITY_TYPES = new Set(['yoga', 'pilates', 'breathwork', 'mobility', 'flexibility'])
const WALK_TYPES = new Set(['walking', 'casual_walking', 'speed_walking', 'hiking'])
const STRENGTH_TYPES = new Set(['strength_training', 'indoor_cardio', 'fitness_equipment'])

const DEFAULT_RULES: Profile['activityRules'] = {
  ignoredTypes: ['walking'],
  wodNamePatterns: ['wod', 'emom', 'amrap', 'for time', 'metcon'],
  mobilityNamePatterns: ['mobilité', 'mobility', 'étirement', 'stretch', 'cooldown', 'yoga'],
  warmupNamePatterns: ['échauffement', 'warm-up', 'warmup', 'scap activation'],
}

export function categorize(a: Activity, rules: Profile['activityRules'] = DEFAULT_RULES): Category {
  const name = ` ${(a.name || '').toLowerCase()} `
  const has = (ps: string[]) => ps.some((p) => name.includes(p))
  if (WALK_TYPES.has(a.type)) return 'walk'
  if (name.includes('reps du jour') || /^\s*(reps|quickie) ·/.test(name)) return 'quick' // Quickies : comptent partout (journal, activités, charge, stats), sauf comme séance du plan
  if (RUN_TYPES.has(a.type)) return has(rules.wodNamePatterns) ? 'wod' : 'run'
  if (MOBILITY_TYPES.has(a.type)) return 'mobility'
  if (a.type === 'hiit') return 'wod'
  if (STRENGTH_TYPES.has(a.type)) {
    if (has(rules.warmupNamePatterns)) return 'warmup'
    if (has(rules.mobilityNamePatterns)) return 'mobility'
    if (has(rules.wodNamePatterns)) return 'wod'
    return 'strength'
  }
  return 'other'
}

// ---------- Dates ----------

export const pad = (n: number) => String(n).padStart(2, '0')
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parseDay = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}
export function mondayOf(d: Date): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  r.setDate(r.getDate() - ((r.getDay() + 6) % 7))
  return r
}
export const addDays = (d: Date, n: number) => {
  const r = new Date(d)
  r.setDate(r.getDate() + n)
  return r
}

export const DAY_SHORT = ['LUN', 'MAR', 'MER', 'JEU', 'VEN', 'SAM', 'DIM']

export function formatDuration(s: number | null | undefined): string {
  if (!s) return '0 min'
  const m = Math.round(s / 60)
  return m >= 60 ? `${Math.floor(m / 60)}h${pad(m % 60)}` : `${m} min`
}

export function relativeTime(iso?: string): string {
  if (!iso) return 'jamais'
  const diff = (Date.now() - new Date(iso).getTime()) / 60000
  if (diff < 1) return "à l'instant"
  if (diff < 60) return `il y a ${Math.round(diff)} min`
  if (diff < 60 * 24) return `il y a ${Math.round(diff / 60)} h`
  return `il y a ${Math.round(diff / 1440)} j`
}

// ---------- Macrocycle ----------

export function currentMacro(profile: Profile | null, today: Date) {
  if (!profile) return null
  for (const m of profile.macrocycles) {
    const start = mondayOf(parseDay(m.start))
    const week = Math.floor((today.getTime() - start.getTime()) / (7 * 86400000)) + 1
    if (week >= 1 && week <= m.weeks) return { macro: m, week }
  }
  return null
}

// ---------- Semaine ----------

export interface Session {
  category: Category
  activities: Activity[]
  start: string
  durationS: number
  load: number
}

/** Regroupe les blocs Garmin enchaînés (échauffement + corps + cooldown) en séances. */
export function sessionsOf(acts: Activity[], rules?: Profile['activityRules']): Session[] {
  const sorted = [...acts].sort((a, b) => a.start.localeCompare(b.start))
  const sessions: Session[] = []
  let cur: Session | null = null
  let lastEnd = 0
  for (const a of sorted) {
    const cat = categorize(a, rules)
    if (cat === 'other') continue
    const t = new Date(a.start.replace(' ', 'T')).getTime()
    const sameDay = cur && cur.start.slice(0, 10) === a.start.slice(0, 10)
    if (cur && sameDay && t - lastEnd < 20 * 60000 && cat !== 'walk' && cur.category !== 'walk' && cat !== 'quick' && cur.category !== 'quick') {
      cur.activities.push(a)
      cur.durationS += a.durationS || 0
      cur.load += a.load || 0
      if (cur.category === 'warmup' || (cur.category === 'mobility' && cat !== 'warmup')) cur.category = cat
    } else {
      cur = { category: cat, activities: [a], start: a.start, durationS: a.durationS || 0, load: a.load || 0 }
      sessions.push(cur)
    }
    lastEnd = t + (a.durationS || 0) * 1000
  }
  return sessions
}

/** Les quickies durent une minute : une seule ligne par jour, avec tous ses passages. */
export function quickByDay(list: Session[]): Session[] {
  const out: Session[] = [], day = new Map<string, Session>()
  for (const s of [...list].sort((a, b) => a.start.localeCompare(b.start))) {
    const d = s.start.slice(0, 10), g = s.category === 'quick' ? day.get(d) : undefined
    if (g) { g.activities.push(...s.activities); g.durationS += s.durationS; g.load += s.load; continue }
    const n = s.category === 'quick' ? { ...s, activities: [...s.activities] } : s
    if (s.category === 'quick') day.set(d, n)
    out.push(n)
  }
  return out
}
/** « Pompes 60, Squats 20 » d'après le nom et les reps des passages (sans reps relevées : juste le mouvement). */
export function quickText(acts: Activity[]): string {
  const m = new Map<string, number>()
  for (const a of acts) { const k = /·\s*(.+)$/.exec(a.name ?? '')?.[1].trim() ?? 'Divers'; m.set(k, (m.get(k) ?? 0) + (a.reps ?? 0)) }
  return [...m].map(([k, n]) => (n ? `${k} ${n}` : k)).join(', ')
}

export const RING_TARGETS: Record<'run' | 'strength' | 'wod' | 'mobility', number> = {
  run: 3,
  strength: 2,
  wod: 1,
  mobility: 2,
}
