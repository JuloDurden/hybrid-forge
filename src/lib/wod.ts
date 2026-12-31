import raw from '../data/wods.json'
import { readJsonWithSha, writeJson, type RepoConfig } from './github'
import { snapLoad } from './prefs'
import { fitToDuration, PROTOCOLS, TRANSITION_S } from './mobility'

// ---------- Types ----------

export type Unit = 'reps' | 'cal' | 'm' | 's'
export type Level = 'rx' | 'my' | 'sc'
export type Format = 'fortime' | 'amrap' | 'emom' | 'tabata' | 'chipper' | 'intervals' | 'strength' | 'sets'

export interface WodMoveDef {
  key: string; fr: string; en: string; alias: string[]; garmin: string; unit: Unit
  load: 'bar' | 'db' | 'kb' | 'wb' | null; rx: number | null; my: number | null; sc: number | null
  sub: Partial<Record<Level, [string, number]>>; lib: string | null; yt: string | null; img: string | null
  fam?: string | null // même geste qu'un autre mouvement (autre matériel)
  mob?: string // fiche mobilité équivalente (vidéo, consignes)
  mus?: Record<string, number> // zones de la silhouette : 1 = principal, 0,5 = secondaire
  how?: string[] // consignes quand il n'y a pas de fiche
}
export interface WodMove {
  key: string; reps?: number | null; load?: number | null; note?: string
  sets?: number // format « Séries » : nombre de séries de ce mouvement
  band?: number // traction élastique : kg d'aide, voir ladder.ts
  rest?: number // repos propre à ce mouvement, en secondes (sinon celui de la séance)
  g?: string; label?: string; en?: string // mouvement hors dictionnaire (repris d'une séance Garmin)
}
export interface Wod {
  id: string
  name: string
  family?: string
  format: Format
  minutes?: number // amrap / emom
  every?: number // emom : secondes (60 par défaut)
  emom?: 'alternate' | 'all'
  rounds?: number
  scheme?: number[]
  cap?: number
  rest?: number // repos entre les tours (s)
  work?: number // intervals : travail (s)
  intervals?: 'stations' | 'amrap'
  moves: WodMove[]
  note?: string
  warmup?: { protocol: string; minutes: number } | null
  skill?: { key: string; sets: number; reps: number; load?: number | null } | null
  cooldown?: { protocol: string; minutes: number } | null
  source?: string
  level?: Level
}

const data = raw as unknown as { moves: Record<string, WodMoveDef>; bench: Wod[] }
export const WMOVES = data.moves
export const BENCH = data.bench

/** Mouvements perso de la bibliothèque (data/library/custom.json) : utilisables dans le créateur de WOD. */
export function registerCustomMoves(list: { id: string; name: string; en: string; eq: string; g: { c: string; e: string }[]; img: string[]; video?: string; pm?: string[]; sm?: string[] }[]) {
  for (const m of list) {
    const g = m.g?.[0]
    if (!g || WMOVES[m.id]) continue
    const load: WodMoveDef['load'] = m.eq === 'dumbbell' ? 'db' : m.eq === 'kettlebell' ? 'kb' : m.eq === 'barbell' ? 'bar' : null
    WMOVES[m.id] = {
      key: m.id, fr: m.name, en: m.en, alias: [], garmin: `${g.c}/${g.e}`, unit: 'reps', load, rx: null, my: null, sc: null,
      sub: {}, lib: m.id, yt: null, img: m.img?.[0] ?? null, fam: null,
      mus: { ...zonesOf(m.sm, 0.5), ...zonesOf(m.pm, 1) },
    }
  }
}

const ZONE_ALIAS: Record<string, string> = { 'Grand dorsal': 'Dos', 'Milieu du dos': 'Dos', Abdominaux: 'Abdos', Obliques: 'Abdos', 'Deltoïdes avant': 'Épaules', 'Deltoïdes arrière': 'Épaules', Tibias: 'Mollets' }
const zonesOf = (l: string[] | undefined, v: number) => Object.fromEntries((l ?? []).map((x) => [ZONE_ALIAS[x] ?? x, v]))

export const FORMATS: { id: Format; label: string }[] = [
  { id: 'sets', label: 'Séries' },
  { id: 'emom', label: 'EMOM' }, { id: 'amrap', label: 'AMRAP' }, { id: 'fortime', label: 'For Time' },
  { id: 'chipper', label: 'Chipper' }, { id: 'tabata', label: 'Tabata' }, { id: 'intervals', label: 'Intervalles' }, { id: 'strength', label: 'Force' },
]
export const LEVELS: { id: Level; label: string }[] = [{ id: 'rx', label: 'RX' }, { id: 'my', label: 'Mon niveau' }, { id: 'sc', label: 'Scaled' }]
export const UNIT_FR: Record<Unit, string> = { reps: '', cal: 'cal', m: 'm', s: 's' }

// ---------- Niveau : remplacements et charges ----------

/** Définition d'un mouvement : dictionnaire WOD, ou mouvement repris tel quel d'une séance Garmin. */
export function moveDef(m: WodMove): WodMoveDef {
  return WMOVES[m.key] ?? {
    key: m.key, fr: m.label ?? m.key, en: m.en ?? m.label ?? m.key, alias: [], garmin: m.g ?? 'CARDIO/CARDIO', unit: 'reps',
    load: m.load ? 'db' : null, rx: null, my: null, sc: null, sub: {}, lib: null, yt: null, img: null,
  }
}

export interface ResolvedMove { key: string; def: WodMoveDef; amount: number | null; load: number | null; swapped?: string; note?: string; band?: number }

const round = (n: number, step: number) => Math.max(step, Math.round(n / step) * step)

export const restFr = (s: number) => (s >= 120 && s % 60 === 0 ? `${s / 60} min` : `${s} s`)
export function resolveMove(m: WodMove, level: Level, schemeReps: number | null): ResolvedMove {
  let def = moveDef(m)
  let amount = m.reps ?? schemeReps
  let swapped: string | undefined
  if (level !== 'rx' && def.sub[level]) {
    const [k, f] = def.sub[level]!
    swapped = def.fr
    const to = WMOVES[k]
    if (amount != null) amount = to.unit === 'm' ? round(amount * f, def.unit === 'm' ? 10 : 50) : Math.round(amount * f)
    def = to
  }
  let load: number | null = null
  if (def.load) {
    const rx = m.load ?? def.rx
    if (level === 'rx') load = rx ?? def.my
    else {
      const mine = level === 'my' ? def.my : def.sc
      load = rx != null && mine != null ? Math.min(rx, mine) : (mine ?? rx)
    }
  }
  return { ...(m.band && def.key === 'banded-pull-up' ? { band: m.band } : {}), key: def.key, def, amount, load: snapLoad(def.key, def.load, load), swapped, note: m.note }
}

/** Tous les mouvements concrets d'un tour (ou du tour i pour un schéma 21-15-9). */
export function roundMoves(w: Wod, level: Level, i = 0) {
  return w.moves.map((m) => resolveMove(m, level, w.scheme ? w.scheme[i] ?? null : null))
}

export function fmtAmount(r: ResolvedMove) {
  if (r.amount == null) return ''
  return r.def.unit === 'reps' ? String(r.amount) : `${r.amount} ${UNIT_FR[r.def.unit]}`
}
export const fmtKg = (n: number | null) => (n == null ? '' : `${String(n).replace('.', ',')} kg`)

// ---------- Estimations ----------

const SEC_PER: Record<string, number> = {
  burpee: 4.5, 'burpee-box-jump-over': 6, 'bar-facing-burpee': 5, 'pull-up': 3, 'banded-pull-up': 3.5, 'ring-row': 2.5, 'push-up': 2,
  'air-squat': 2, 'sit-up': 2.5, 'double-under': 0.6, 'single-under': 0.5, 'wall-ball': 3.5, 'box-jump': 3, 'kb-swing': 2.5,
  'step-up': 2.5, lunge: 2.5, 'knee-raise': 2.5, 'toes-to-bar': 3, 'mountain-climber': 1,
}
function secondsFor(r: ResolvedMove) {
  const a = r.amount ?? 10
  switch (r.def.unit) {
    case 'm': return r.def.key === 'run' ? a * 0.36 : a * 0.6
    case 'cal': return a * 4
    case 's': return a
    default: return a * (SEC_PER[r.key] ?? (r.def.load === 'bar' ? 4.5 : 3))
  }
}

export function estimate(w: Wod, level: Level) {
  let wodS = 0
  let rounds = 0
  const rm = roundMoves(w, level)
  const tour = rm.reduce((s, r) => s + secondsFor(r), 0)
  switch (w.format) {
    case 'amrap': wodS = (w.minutes ?? 12) * 60; rounds = Math.max(1, Math.floor(wodS / Math.max(20, tour))); break
    case 'emom': wodS = (w.minutes ?? 12) * 60; rounds = w.emom === 'all' ? (w.minutes ?? 12) : Math.floor((w.minutes ?? 12) / Math.max(1, w.moves.length)); break
    case 'tabata': wodS = w.moves.length * 240 + (w.moves.length - 1) * 60; rounds = 8; break
    case 'intervals': {
      const n = w.rounds ?? 3
      const per = w.intervals === 'stations' ? w.moves.length * (w.work ?? 60) : (w.work ?? 180)
      wodS = n * per + (n - 1) * (w.rest ?? 60); rounds = n; break
    }
    case 'sets': rounds = 1; wodS = rm.reduce((t, r, i) => t + (w.moves[i].sets ?? 3) * (secondsFor(r) + (w.moves[i].rest ?? w.rest ?? 90)), 0); break
    case 'strength': rounds = w.scheme?.length ?? w.rounds ?? 5; wodS = rounds * (tour + (w.rest ?? 150)); break
    default: {
      if (w.scheme) { wodS = w.scheme.reduce((s, _, i) => s + roundMoves(w, level, i).reduce((a, r) => a + secondsFor(r), 0), 0); rounds = w.scheme.length }
      else { rounds = w.format === 'chipper' ? 1 : (w.rounds ?? 1); wodS = rounds * tour + (rounds - 1) * (w.rest ?? 0) }
      if (w.cap) wodS = Math.min(wodS, w.cap * 60)
    }
  }
  // volume soulevé (charge par haltère, comme sur la montre)
  let volume = 0
  const nRounds = w.scheme ? w.scheme.length : rounds
  for (let i = 0; i < nRounds; i++) {
    (w.scheme ? roundMoves(w, level, i) : rm).forEach((r, k) => { if (r.load && r.amount && r.def.unit === 'reps') volume += r.load * r.amount * (w.format === 'sets' ? w.moves[k].sets ?? 3 : 1) })
  }
  const warm = w.warmup ? w.warmup.minutes * 60 : 0
  const skill = w.skill ? w.skill.sets * (w.skill.reps * 5 + 90) : 0
  const cool = w.cooldown ? w.cooldown.minutes * 60 : 0
  return { wodS: Math.round(wodS), totalS: Math.round(wodS + warm + skill + cool), rounds, volumeKg: Math.round(volume) }
}

/** Part de travail de chaque zone du corps sur le WOD entier (temps d'effort estimé, muscle secondaire compté à moitié). 1 = zone la plus sollicitée. */
export function muscleLoad(w: Wod, level: Level): Record<string, number> {
  const out: Record<string, number> = {}
  const tours = w.scheme ? w.scheme.length : 1
  for (let i = 0; i < tours; i++) {
    roundMoves(w, level, i).forEach((r, k) => {
      const t = (r.amount == null ? 30 : secondsFor(r)) * (w.format === 'sets' ? w.moves[k].sets ?? 3 : 1)
      for (const [z, v] of Object.entries(r.def.mus ?? {})) out[z] = (out[z] ?? 0) + v * t
    })
  }
  const max = Math.max(...Object.values(out), 0)
  return max ? Object.fromEntries(Object.entries(out).map(([z, v]) => [z, v / max])) : {}
}

/** Stimulus dominant, d'après le format, la durée et la charge. */
export function stimulus(w: Wod, level: Level) {
  const e = estimate(w, level)
  const heavy = roundMoves(w, level).some((r) => r.def.load === 'bar' && (r.load ?? 0) >= 50)
  if (w.format === 'strength') return 'Force'
  if (e.wodS <= 8 * 60) return heavy ? 'Puissance' : 'Sprint'
  if (e.wodS <= 15 * 60) return heavy ? 'Force-endurance' : 'Métabolique'
  return 'Endurance'
}

// ---------- Étapes Garmin ----------

export type ExStep = { t: 'ex'; g: string; reps?: number; sec?: number; kg?: number; note: string }
export type GStep =
  | ExStep
  | { t: 'rest'; sec?: number; note?: string }
  | { t: 'rep'; n: number; steps: GStep[] }

function exStep(r: ResolvedMove, timedSec?: number, extra = ''): ExStep {
  const note = [r.band ? `aide ${r.band} kg` : '', fmtAmount(r) && r.def.unit !== 'reps' ? fmtAmount(r) : '', r.def.unit === 'reps' && r.amount && timedSec ? `${r.amount} reps` : '', r.load ? fmtKg(r.load) : '', extra]
    .filter(Boolean).join(' · ')
  const base = { t: 'ex' as const, g: r.def.garmin || 'CARDIO/CARDIO', kg: r.load ?? undefined, note: `${r.def.fr}${note ? ' · ' + note : ''}` }
  if (timedSec) return { ...base, sec: timedSec }
  if (r.def.unit === 'reps' && r.amount) return { ...base, reps: r.amount }
  if (r.def.unit === 's' && r.amount) return { ...base, sec: r.amount }
  return base // fin au bouton Lap (distance, calories)
}

export function wodSteps(w: Wod, level: Level): GStep[] {
  const rm = roundMoves(w, level)
  switch (w.format) {
    case 'amrap': {
      const e = estimate(w, level)
      return [{ t: 'rep', n: e.rounds + 3, steps: rm.map((r) => exStep(r)) }]
    }
    case 'emom': {
      const every = w.every ?? 60
      const mins = w.minutes ?? 12
      if (w.emom === 'all') {
        const label = rm.map((r) => `${fmtAmount(r)} ${r.def.fr}${r.load ? ' ' + fmtKg(r.load) : ''}`).join(' + ')
        return [{ t: 'rep', n: mins, steps: [{ ...exStep(rm[0], every), note: label }] }]
      }
      const k = Math.max(1, rm.length)
      const full = Math.floor(mins / k)
      const out: GStep[] = [{ t: 'rep', n: full, steps: rm.map((r) => exStep(r, every)) }]
      for (let i = 0; i < mins - full * k; i++) out.push(exStep(rm[i], every))
      return out
    }
    case 'tabata': {
      const out: GStep[] = []
      rm.forEach((r, i) => {
        out.push({ t: 'rep', n: 8, steps: [exStep(r, 20, 'max'), { t: 'rest', sec: 10 }] })
        if (i < rm.length - 1) out.push({ t: 'rest', sec: 60 })
      })
      return out
    }
    case 'intervals': {
      const work = w.work ?? 60
      const inner: GStep[] = w.intervals === 'amrap'
        ? [{ ...exStep(rm[0], work), note: 'AMRAP : ' + rm.map((r) => `${fmtAmount(r)} ${r.def.fr}${r.load ? ' ' + fmtKg(r.load) : ''}`).join(' + ') }]
        : rm.map((r) => exStep(r, work, 'max'))
      return [{ t: 'rep', n: w.rounds ?? 3, steps: [...inner, { t: 'rest', sec: w.rest ?? 60 }] }]
    }
    case 'sets':
      return rm.flatMap((r, i) => {
        // un seul repos entre deux mouvements : la dernière série enchaîne sur le repos de changement
        const n = w.moves[i].sets ?? 3, rest = w.moves[i].rest ?? w.rest ?? 90
        const g: GStep[] = [...(n > 1 ? [{ t: 'rep' as const, n: n - 1, steps: [exStep(r), { t: 'rest' as const, sec: rest }] }] : []), exStep(r)]
        return i < rm.length - 1 ? [...g, { t: 'rest' as const, sec: Math.max(w.rest ?? 90, 90), note: 'Changement de mouvement' }] : g
      })
    case 'strength':
      if (w.scheme) return w.scheme.flatMap((_, i) => [...roundMoves(w, level, i).map((r) => exStep(r)), { t: 'rest' as const, sec: w.rest ?? 150 }])
      return [{ t: 'rep', n: w.rounds ?? 5, steps: [...rm.map((r) => exStep(r)), { t: 'rest', sec: w.rest ?? 150 }] }]
    default: {
      if (w.scheme) return w.scheme.flatMap((_, i) => roundMoves(w, level, i).map((r) => exStep(r)))
      const n = w.format === 'chipper' ? 1 : (w.rounds ?? 1)
      const steps = rm.map((r) => exStep(r))
      if (n === 1) return steps
      return [{ t: 'rep', n, steps: w.rest ? [...steps, { t: 'rest', sec: w.rest }] : steps }]
    }
  }
}

/** Paires de mouvements qui refont le même geste dans une séance : [index gardé, index en double, nom du geste]. */
export function sameGesture(w: Wod): [number, number, string][] {
  const out: [number, number, string][] = []
  const seen = new Map<string, number>()
  w.moves.forEach((m, i) => {
    const f = WMOVES[m.key]?.fam ?? m.key
    if (m.key === 'rest') return
    if (seen.has(f)) out.push([seen.get(f)!, i, WMOVES[m.key]?.fam ?? WMOVES[m.key]?.fr ?? m.key])
    else seen.set(f, i)
  })
  return out
}

/** Fusionne le double dans le premier : on additionne les séries (format séries) ou les répétitions. */
export function mergeMoves(w: Wod, keep: number, drop: number): Wod {
  const a = w.moves[keep], b = w.moves[drop]
  const merged = w.format === 'sets'
    ? { ...a, sets: (a.sets ?? 3) + (b.sets ?? 3), reps: a.reps ?? b.reps }
    : { ...a, reps: a.reps != null || b.reps != null ? (a.reps ?? 0) + (b.reps ?? 0) : null }
  return { ...w, moves: w.moves.map((m, i) => (i === keep ? merged : m)).filter((_, i) => i !== drop) }
}

/** Mouvements déjà travaillés dans la partie principale : on ne les répète pas à l'échauffement ni au retour au calme. */
export function mainMoves(w: Wod) {
  const out = new Set<string>()
  for (const m of w.moves) { out.add(m.key); const g = moveDef(m).garmin; if (g) out.add(g) }
  if (w.skill) { out.add(w.skill.key); const g = WMOVES[w.skill.key]?.garmin; if (g) out.add(g) }
  return out
}

/** À exclure du retour au calme : la partie principale et les mouvements déjà faits à l'échauffement. */
export function coolExclude(w: Wod) {
  const out = mainMoves(w)
  const p = w.warmup && PROTOCOLS.find((x) => x.id === w.warmup!.protocol)
  if (p) for (const s of fitToDuration(p.steps, w.warmup!.minutes, mainMoves(w))) out.add(s.move.id)
  return out
}

/** Mobilité pour la montre : 10 s pour se placer avant chaque mouvement (pas après le dernier). */
export function mobilitySteps(protocol: string, minutes: number, exclude?: Set<string>): GStep[] {
  const p = PROTOCOLS.find((x) => x.id === protocol)
  if (!p) return []
  return fitToDuration(p.steps, minutes, exclude).flatMap((s, i): GStep[] => {
    const ex: GStep = { t: 'ex', g: s.move.garmin, sec: s.seconds, note: s.move.name + (s.side ? ` (${s.side === 'G' ? 'gauche' : 'droite'})` : '') }
    return i === 0 ? [ex] : [{ t: 'rest', sec: TRANSITION_S, note: 'Mise en place' }, ex]
  })
}

/** Pas de repos en fin de partie : la pause entre deux parties le remplace. */
export function trimTrailingRest(steps: GStep[]): GStep[] {
  const last = steps[steps.length - 1]
  if (!last) return steps
  if (last.t === 'rest') return trimTrailingRest(steps.slice(0, -1))
  if (last.t === 'rep' && last.steps[last.steps.length - 1]?.t === 'rest') {
    const inner = trimTrailingRest(last.steps)
    return [...steps.slice(0, -1), ...(last.n > 1 ? [{ ...last, n: last.n - 1 }] : []), ...inner]
  }
  return steps
}

/** Pause entre deux parties (matériel à installer) : se termine au bouton Lap. */
export const PART_BREAK: GStep = { t: 'rest', note: 'Pause : installe le matériel (2 à 5 min), Lap pour repartir' }
const joinParts = (parts: GStep[][]) => parts.filter((x) => x.length).map(trimTrailingRest).flatMap((x, i) => (i ? [PART_BREAK, ...x] : x))

export function skillSteps(w: Wod): GStep[] {
  if (!w.skill) return []
  const d = WMOVES[w.skill.key]
  if (!d) return []
  const r: ResolvedMove = { key: d.key, def: d, amount: w.skill.reps, load: snapLoad(d.key, d.load, w.skill.load ?? null) }
  return [{ t: 'rep', n: w.skill.sets, steps: [{ ...exStep(r), note: `Skill · ${exStep(r).note}` }, { t: 'rest', sec: 90 }] }]
}

export const countSteps = (s: GStep[]): number => s.reduce((n, x) => n + (x.t === 'rep' ? 1 + countSteps(x.steps) : 1), 0)
export const GARMIN_MAX = 100

/** Un ou deux entraînements Garmin (découpe au-delà de 100 étapes). */
export function garminWorkouts(w: Wod, level: Level) {
  const ex = mainMoves(w)
  const warm = w.warmup ? mobilitySteps(w.warmup.protocol, w.warmup.minutes, ex) : []
  const skill = skillSteps(w)
  const wod = wodSteps(w, level)
  const cool = w.cooldown ? mobilitySteps(w.cooldown.protocol, w.cooldown.minutes, coolExclude(w)) : []
  const all = joinParts([warm, skill, wod, cool])
  if (countSteps(all) <= GARMIN_MAX) return [{ name: w.name, steps: all }]
  return [{ name: `${w.name} (1/2)`, steps: joinParts([warm, skill]) }, { name: `${w.name} (2/2)`, steps: joinParts([wod, cool]) }]
}

// ---------- Description lisible ----------

export function formatLine(w: Wod) {
  switch (w.format) {
    case 'amrap': return `AMRAP ${w.minutes ?? 12}'`
    case 'emom': return `EMOM ${w.minutes ?? 12}'${w.every && w.every !== 60 ? ` · toutes les ${w.every} s` : ''}`
    case 'tabata': return `Tabata · ${w.moves.length} × 4'`
    case 'intervals': return `${w.rounds ?? 3} tours · ${w.intervals === 'amrap' ? `AMRAP ${Math.round((w.work ?? 180) / 60)}'` : `${w.work ?? 60} s par atelier`} · repos ${w.rest ?? 60} s`
    case 'sets': return `Séries · ${w.moves.length} mouvements · repos ${w.rest ?? 90} s`
    case 'strength': return `Force · ${w.scheme ? w.scheme.join('-') : `${w.rounds ?? 5} × ${w.moves[0]?.reps ?? ''}`}`
    case 'chipper': return `Chipper${w.cap ? ` · cap ${w.cap}'` : ''}`
    default: return `For Time${w.scheme ? ' ' + w.scheme.join('-') : w.rounds && w.rounds > 1 ? ` · ${w.rounds} tours` : ''}${w.cap ? ` · cap ${w.cap}'` : ''}`
  }
}

// ---------- Lecture d'un WOD texte (CrossFit.com ou collé) ----------

const ALIASES = Object.values(WMOVES)
  .filter((d) => d.key !== 'rest')
  .flatMap((d) => d.alias.map((a) => ({ key: d.key, re: new RegExp(`\\b${a}\\b`, 'i'), len: a.length })))
  .sort((a, b) => b.len - a.len)

const lbToKg = (lb: number) => round(lb * 0.4536, 2.5)

export function parseWod(text: string, name = 'WOD importé'): { wod: Wod; unknown: string[] } {
  const t = text.replace(/\r/g, '').replace(/(\d),(\d{3})/g, '$1$2')
  const lines = t.split('\n').map((l) => l.trim()).filter(Boolean)
  const low = t.toLowerCase()
  const wod: Wod = { id: 'w-' + Date.now(), name, format: 'fortime', moves: [], source: text }
  let m: RegExpMatchArray | null
  if ((m = low.match(/as many rounds(?: and reps)? as possible in (\d+) min/)) || (m = low.match(/amrap\s*(?:in\s*)?(\d+)/))) { wod.format = 'amrap'; wod.minutes = +m[1] }
  else if ((m = low.match(/every minute on the minute for (\d+) min/)) || (m = low.match(/emom\s*(?:for\s*)?(\d+)/))) { wod.format = 'emom'; wod.minutes = +m[1]; wod.emom = 'alternate' }
  else if (/tabata/.test(low)) wod.format = 'tabata'
  else if ((m = low.match(/(\d+) rounds? for time/)) || (m = low.match(/(\d+) rounds? of/))) { wod.format = 'fortime'; wod.rounds = +m[1] }
  else if (/for time/.test(low)) wod.format = 'chipper'
  if ((m = low.match(/(\d+(?:-\d+)+)\s*reps? (?:for time|of)/)) || (m = low.match(/^(\d+(?:-\d+){2,})\s*$/m))) {
    wod.scheme = m[1].split('-').map(Number); wod.format = 'fortime'; wod.rounds = undefined
  }
  if ((m = low.match(/time cap[:\s]*(\d+)/))) wod.cap = +m[1]
  // ateliers chronométrés : « 1 minute of wall-ball shots »
  const stations = lines.filter((l) => /^\d+ minutes? of /i.test(l))
  if (stations.length >= 2) {
    wod.format = 'intervals'; wod.intervals = 'stations'; wod.work = parseInt(stations[0]) * 60
    wod.rounds = (m = low.match(/(\d+) rounds?/)) ? +m[1] : 1
    const r = low.match(/rest (\d+) minutes?/); wod.rest = r ? +r[1] * 60 : 60
  }
  // force : « Front squat 3-3-3-3-3 reps » ou « Deadlift 5-3-1-5-3-1 reps »
  const strength = low.match(/^([a-z][a-z \-]+?)\s+(\d+(?:-\d+){2,})\s*reps?\s*$/m)
  if (strength) {
    const sets = strength[2].split('-').map(Number)
    wod.format = 'strength'; wod.rounds = sets.length; wod.rest = 180
    wod.scheme = new Set(sets).size > 1 ? sets : undefined
    const hit = ALIASES.find((a) => a.re.test(strength[1]))
    if (hit) wod.moves.push({ key: hit.key, reps: wod.scheme ? null : sets[0] })
  }
  const loads: number[] = []
  for (const l of lines) {
    const male = l.match(/♂\s*(?:\*\*)?\s*([\d/.,\s]+)\s*(lb|kg)/i) || l.match(/men:?\s*([\d/]+)\s*(lb|kg)/i)
    if (male) male[1].split('/').map((x) => parseFloat(x)).filter((x) => !isNaN(x)).forEach((x) => loads.push(male[2].toLowerCase() === 'lb' ? lbToKg(x) : x))
  }
  const unknown: string[] = []
  if (!strength) {
    for (const l of lines) {
      if (/rounds? (for|of)|for time|for max|as many|every minute|^post |^use |♀|♂|rest day|compare|time cap|^\d+(-\d+)+\s*(reps)?|tabata|^rest /i.test(l)) continue
      const n = l.replace(/^(\d+)\/(\d+)/, '$2').match(/^(\d+)(?:[- ]?(calorie|cal|meter|metre|m|minutes? of)s?\b)?[- ]?(.*)$/i)
      if (!n && !/^[a-z]/i.test(l)) continue
      const body = n ? n[3] : l
      const hit = ALIASES.find((a) => a.re.test(`${n?.[2] ?? ''} ${body}`))
      if (!hit) { if (n || (wod.scheme && l.length < 40)) unknown.push(l); continue }
      let key = hit.key
      const unitWord = n?.[2]?.toLowerCase()
      if (unitWord?.startsWith('cal')) key = key === 'row' ? 'row-cal' : /bike/i.test(body) ? 'bike-cal' : /ski/i.test(body) ? 'ski-cal' : key
      const kgM = body.match(/\(?(\d+(?:\.\d+)?)\s*(lb|kg)/i)
      const isStation = /minute/i.test(n?.[2] ?? '')
      wod.moves.push({ key, reps: n && !isStation ? +n[1] : null, load: kgM ? (kgM[2].toLowerCase() === 'lb' ? lbToKg(+kgM[1]) : +kgM[1]) : undefined })
    }
  }
  // charges RX homme : on les distribue aux mouvements chargés sans charge
  if (loads.length) {
    let i = 0
    wod.moves.forEach((mv) => { const d = moveDef(mv); if (d.load && mv.load == null) { mv.load = loads[Math.min(i, loads.length - 1)]; if (loads.length > 1) i++ } })
  }
  // un même mouvement avec poids 1/2/3 sur un schéma : on garde la première ligne
  if (wod.scheme) {
    const seen = new Set<string>()
    wod.moves = wod.moves.filter((mv) => { if (seen.has(mv.key)) return false; seen.add(mv.key); mv.reps = null; return true })
  }
  if (wod.format === 'emom' && wod.moves.length === 0) wod.emom = 'all'
  return { wod, unknown }
}

// ---------- Mes WOD (repo privé) ----------

export const MINE_PATH = 'data/wod/mine.json'
export interface MineFile { wods: Wod[] }
export const loadMine = (c: RepoConfig) => readJsonWithSha<MineFile>(c, MINE_PATH, { wods: [] })
export const saveMine = (c: RepoConfig, f: MineFile, sha: string | null, msg: string) => writeJson(c, MINE_PATH, f, sha, msg)

export interface CfWod { id: string; date: string; title: string; url: string; rest: boolean; workout: string; stimulus: string | null; intermediate: string | null; beginner: string | null; resources: { url: string; name: string }[] }

export async function sendWod(c: RepoConfig, w: Wod, level: Level, date: string | null) {
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
  const payload = { name: w.name, date, description: `Hybrid Forge · ${formatLine(w)} · ${LEVELS.find((l) => l.id === level)!.label}`, workouts: garminWorkouts(w, level) }
  await writeJson(c, `outbox/workouts/${stamp}.json`, payload, null, `wod: envoi ${w.name}`)
}
