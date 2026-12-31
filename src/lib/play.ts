import { demoFor } from './ladder'
import { mountFor } from './loads'
import { currentGear } from './prefs'
import { gearOf, MOVES, thumbOf, bigOf } from './mobility'
import { ZM } from '../components/stage'
import type { Instance } from './plans'
import { sessionParts, type SItem, type SPart } from './sessionModel'
import { restFr, WMOVES, type Wod } from './wod'

/** La séance du plan, prête à être déroulée à l'écran : visuels, zones, matériel et étapes. */

// ---------- Visuels ----------

const MK = 'https://previews.movekit.com/exercises/'
/** Démo 3D MoveKit de chaque mouvement, vérifiée à l'œil : une démo voisine mais fausse vaut moins que pas de démo. */
const DEMO: Record<string, string> = {
  'air-squat': 'bodyweight-squat', 'heel-squat': 'heel-elevated-dumbbell-front-squat', 'back-extension': 'machine-45-degree-back-extension', 'back-squat': 'barbell-squat', 'band-er': 'band-external-rotation', 'banded-pull-up': 'band-assisted-pull-up',
  'barbell-lunge': 'barbell-walking-lunge', 'barbell-row': 'barbell-bent-over-row-overhand', 'bench-dip': 'bench-dips', 'bench-press': 'barbell-bench-press',
  'bent-knee-calf-raise': 'bent-knee-soleus-raise', 'bird-dog': 'bird-dog', 'box-jump': 'box-jump', burpee: 'burpee', 'calf-iso': 'kettlebell-calf-raise', 'calf-raise': 'kettlebell-calf-raise',
  'chin-tuck': 'seated-chin-tuck-neck-retraction', clamshell: 'banded-clamshell', 'clean-and-jerk': 'barbell-clean-and-jerk', 'db-bench': 'dumbbell-bench-press',
  'db-box-step-up': 'dumbbell-step-up-high', 'db-lunge': 'dumbbell-walking-lunges', 'db-press': 'standing-dumbbell-overhead-press', 'db-pullover': 'dumbbell-pullover',
  'db-rdl': 'dumbbell-stiff-leg-deadlift', 'db-row': 'dumbbell-single-arm-row', 'db-snatch': 'single-arm-dumbbell-snatch', 'db-thruster': 'dumbbell-thruster', 'dead-bug': 'dead-bug',
  'dead-hang': 'dead-hang', deadlift: 'barbell-deadlift', dip: 'parralel-bar-dips', 'ecc-calf': 'eccentric-calf-lowers', 'face-pull': 'suspension-face-pull', 'farmer-carry': 'dumbbell-farmer-carry',
  'floor-t': 'prone-y-t-raises', 'floor-y': 'prone-y-t-raises', 'front-squat': 'front-squat', 'glute-bridge': 'glute-bridge', 'goblet-squat': 'kettlebell-goblet-squat',
  'hang-power-clean': 'hang-power-clean', 'kb-swing': 'kettlebell-swing', 'kb-windmill': 'kettlebell-windmill', 'knee-push-up': 'bodyweight-knee-push-ups', 'knee-raise': 'hanging-knee-raises',
  lunge: 'lunge-walking', 'mountain-climber': 'mountain-climber', 'muscle-up': 'muscle-up', 'negative-pull-up': 'pull-ups', 'pike-push-up': 'pike-push-up', pogo: 'pogo-hops',
  'power-clean': 'power-clean', 'power-snatch': 'barbell-power-snatch', 'pull-up': 'pull-ups', 'push-up': 'push-up', rdl: 'barbell-romanian-deadlift', 'reverse-lunge': 'dumbbell-reverse-lunge',
  'reverse-wrist-curl': 'dumbbell-wrist-extension', 'ring-row': 'suspension-row', row: 'rowing-machine-steady-state', 'row-cal': 'rowing-machine-steady-state', run: 'trail-run',
  'scap-pull': 'scapular-pull-up', 'side-plank': 'elbow-side-plank', 'single-under': 'jump-rope', 'sit-up': 'sit-up', 'sl-calf-raise': 'single-leg-standing-calf-raise',
  'sl-glute-bridge': 'single-leg-glute-bridge', 'sl-rdl': 'single-leg-dumbbell-romanian-deadlift', snatch: 'barbell-snatch', 'split-squat': 'dumbbell-goblet-split-squat',
  'step-down': 'single-leg-step-down', 'step-up': 'bodyweight-step-up', 'strict-press': 'barbell-overhead-press', thruster: 'barbell-thruster', 'tibialis-raise': 'tibialis-raise',
  'toes-to-bar': 'toes-to-bar', 'wall-ball': 'wall-ball', 'wall-sit': 'wall-sit', 'wrist-curl': 'dumbbell-wrist-curl',
}
const RUN = ['running-cooldown', 'trail-run', 'running-cooldown']
// photos de fiche qui montrent un autre mouvement : pictogramme à la place
const BAD = new Set(['side-leg-raise', 'plantar-raise'])
const PHOTO: Record<string, string> = { rollout: 'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Barbell_Ab_Rollout_-_On_Knees/1.jpg' }

export interface Vis { id: string; img: string; big?: string; loop?: string; yt?: string; vid?: string }
/** Démo 3D d'un mouvement par sa clé (page Statistiques). */
export const demoOf = (k: string) => (DEMO[k] ? { img: `${MK}${DEMO[k]}/poster.webp`, loop: `${MK}${DEMO[k]}/video.mp4` } : null)
export function visualOf(it: SItem): Vis | null {
  const mk = (s: string): Vis => ({ id: 'mk-' + s, img: `${MK}${s}/poster.webp`, loop: `${MK}${s}/video.mp4` })
  if (it.part === 'run') return mk(RUN[Number(it.id.split('-')[1])] ?? RUN[1])
  const mob = it.mob ?? (it.mobId ? MOVES[it.mobId] : undefined)
  const ofMob = (): Vis | null => { const t = thumbOf(mob); if (mob?.vid?.includes('movekit') && !mob.yt) return mk(mob.vid.split('/').at(-2)!); return mob && t ? { id: 'mob-' + mob.id, img: t, big: bigOf(mob) ?? undefined, yt: mob.yt ?? undefined, vid: mob.vid ?? undefined } : null }
  if (it.mob) return ofMob()
  const k = it.key ?? ''
  const dm = DEMO[k] ?? demoFor(k)?.s
  if (dm) return mk(dm)
  const img = PHOTO[k] ?? (BAD.has(k) ? null : WMOVES[k]?.img)
  return ofMob() ?? (img ? { id: 'ph-' + k, img, yt: it.yt ?? undefined } : null)
}

// ---------- Zones et matériel ----------

function zonesOf(it: SItem): Record<string, number> {
  if (it.part === 'run') return { Mollets: 1, Quadriceps: 0.7, Ischios: 0.7, Fessiers: 0.5 }
  const own = it.key ? WMOVES[it.key]?.mus : null
  if (own && Object.keys(own).length) return own
  const out: Record<string, number> = {}
  ;(it.mob ?? MOVES[it.mobId ?? ''])?.zones.forEach((z) => Object.entries(ZM[z] ?? { [z]: 1 }).forEach(([k, v]) => { out[k] = Math.max(out[k] ?? 0, v) }))
  return out
}

const PULL = /pull-up|dead-hang|knee-raise|toes-to-bar|chest-to-bar|knees-to-elbows|muscle-up|scap-pull/
function materials(parts: SPart[]): string[] {
  const out = new Set<string>(), loads: Record<string, Set<string>> = {}
  let mat = false
  const add = (n: string, l?: string | null) => { (loads[n] ??= new Set()); if (l) loads[n].add(l) }
  for (const p of parts) for (const it of p.items) {
    const k = it.key ?? '', d = WMOVES[k]
    if (it.mob) { mat = true; gearOf(it.mob).forEach((g) => out.add(g === 'élastique' ? 'Élastique' : g[0].toUpperCase() + g.slice(1))); continue }
    if (p.key === 'run') { out.add('Chaussures de course'); continue }
    if (k === 'goblet-squat') add(mountFor(currentGear().inv, k, d.load, parseFloat((it.load ?? '0').replace(',', '.')))?.kind === 'kb' ? 'Kettlebell' : 'Haltère', it.load)
    else if (d?.load === 'kb') add('Kettlebell', it.load)
    else if (d?.load === 'db' && it.load) add('Haltères', it.load)
    else if (d?.load === 'bar' || k === 'rollout') add('Barre', it.load)
    if (PULL.test(k)) out.add('Barre de traction')
    if (/^band|-band$|clamshell/.test(k)) out.add('Élastique')
    if (/ring-row|face-pull/.test(k)) out.add('Sangles TRX')
    if (/^db-(bench|pullover|row)$|wrist-curl|wrist-iso/.test(k)) out.add('Banc')
    if (/step-up|step-down|ecc-calf|box-jump/.test(k)) out.add('Marche ou caisse')
    if (/single-under|double-under/.test(k)) out.add('Corde à sauter')
  }
  const num = (x: string) => Number(x.replace(',', '.').split(' ')[0])
  const w = Object.entries(loads).map(([n, s]) => { const l = [...s].sort((a, b) => num(a) - num(b)), a = l[0], b = l[l.length - 1]; return !a ? n : a === b ? `${n} ${a}` : `${n} ${a.replace(' kg', '')} à ${b}` })
  return [...w, ...out, ...(mat ? ['Tapis'] : [])]
}

// ---------- Étapes ----------

export interface PItem { it: SItem; v: Vis | null; z: Record<string, number>; sec: number; n: number; num: string; unit: string; sides: boolean; w: number; dose: string }
export interface Loop { fmt: 'amrap' | 'emom' | 'rounds'; minutes: number; taps: number | null; all: boolean }
export interface PPart { key: SPart['key']; title: string; min: number; color: string; items: PItem[]; loop?: Loop }
export type Step = { t: 'time' | 'set' | 'break' | 'loop'; p: number; i: number; n?: number; side?: string }
export interface Model { title: string; sub: string; parts: PPart[]; steps: Step[]; mat: string[]; moves: number; sets: number; scheme?: number[] }

const COLOR: Record<SPart['key'], string> = { mob: 'var(--k-warm)', warm: 'var(--k-warm)', main: 'var(--k-main)', cool: 'var(--k-cool)', run: 'var(--k-main)' }
const UNIT: Record<string, string> = { s: 'secondes', m: 'mètres', cal: 'calories', '': 'reps' }
const mins = (t: string) => t.replace(/(\d+)'/g, '$1 min')

function loopOf(w: Partial<Wod>): Loop | undefined {
  const n = Math.max(1, w.moves?.length ?? 1)
  if (!w.format || w.format === 'sets') return undefined
  if (w.format === 'amrap') return { fmt: 'amrap', minutes: w.minutes ?? 12, taps: null, all: false }
  if (w.format === 'emom') { const m = Math.round(((w.minutes ?? 12) * 60) / (w.every ?? 60)), all = w.emom === 'all'; return { fmt: 'emom', minutes: w.minutes ?? 12, taps: all ? m * n : m, all } }
  const r = w.rounds ?? w.scheme?.length ?? (w.format === 'tabata' ? 8 : w.format === 'chipper' ? 1 : 3)
  return { fmt: 'rounds', minutes: 0, taps: r * n, all: false }
}

export function modelOf(x: Instance): Model {
  const sp = sessionParts(x.t, x.ov?.mobility), w = x.ov?.mobility ? undefined : x.t.wod, r = x.t.run, loop = w && loopOf(w)
  const parts = sp.map((p): PPart => {
    const lp = p.key === 'main' ? loop : undefined
    const items = p.items.map((it, i): PItem => {
      const s = it.mob ? it.dose.match(/^(\d+) s/) : it.amount?.match(/^(\d+) s$/), a = (it.amount ?? '').match(/^(\d+)(?: (s|m|cal))?$/)
      const sec = p.key === 'run' && r ? [r.warm, r.off ? r.reps * (r.on + r.off) : r.on, r.cool][i] ?? 0 : s ? Number(s[1]) : 0
      const n = lp ? 0 : it.sets ?? 0, sides = !!it.sides, reps = Number(a?.[1] ?? 10)
      return {
        it, v: visualOf(it), z: zonesOf(it), sec, n, num: it.mob ? String(sec) : a?.[1] ?? it.amount ?? '', unit: it.mob ? 'secondes' : a ? UNIT[a[2] ?? ''] : '', sides,
        w: lp ? Math.max(18, reps * 2.6 + 6) : n ? n * (30 + (it.rest ?? 60)) : (sides ? 2 : 1) * (sec + 10),
        dose: it.mob ? `${sides ? '2 × ' : ''}${sec} s` : p.key === 'run' ? mins(it.dose) : `${it.dose}${lp && a && !a[2] ? ' reps' : ''}${it.load ? `, ${it.load}` : ''}`,
      }
    })
    const est = p.sub.match(/≈ (\d+)'/) ?? p.sub.match(/^(\d+)'/)
    const title = p.key !== 'main' ? (p.key === 'run' ? 'Course' : p.title) : !lp ? 'Séries' : lp.fmt === 'amrap' ? `AMRAP ${lp.minutes} min` : lp.fmt === 'emom' ? `EMOM ${lp.minutes} min` : `${lp.taps! / p.items.length} tours`
    return { key: p.key, title, min: Number(est?.[1] ?? 0), color: COLOR[p.key], items, loop: lp }
  }).filter((p) => p.items.length)
  const steps: Step[] = []
  parts.forEach((p, pi) => {
    if (pi) steps.push({ t: 'break', p: pi, i: 0 })
    if (p.loop) { steps.push({ t: 'loop', p: pi, i: 0 }); return }
    p.items.forEach((y, i) => {
      if (y.n) for (let n = 1; n <= y.n; n++) steps.push({ t: 'set', p: pi, i, n })
      else (y.sides ? ['Côté gauche', 'Côté droit'] : ['']).forEach((side) => steps.push({ t: 'time', p: pi, i, side }))
    })
  })
  const main = parts.find((p) => p.key === 'main')
  const long = w?.moves?.find((m) => m.rest && m.rest !== w.rest)
  const sub = r ? `${r.off ? 'Course et marche alternées' : 'Course en continu'}, FC entre ${r.hr[0]} et ${r.hr[1]}.`
    : !main ? 'En douceur, toujours sans douleur.'
    : loop?.fmt === 'amrap' ? 'Le plus de tours possible, à une allure que tu peux tenir.'
    : loop?.fmt === 'emom' ? (loop.all ? 'Toute la boucle à chaque minute, puis tu souffles.' : 'Un mouvement par minute. Le temps qui reste, tu souffles.')
    : loop ? 'Des tours réguliers, sans sacrifier la technique.'
    : `Des séries propres, ${restFr(w?.rest ?? 90)} de repos entre chaque${long ? `, ${restFr(long.rest!)} pour ${WMOVES[long.key]?.fr.toLowerCase() ?? long.key}` : ''}.`
  return { title: x.ov?.mobility ? 'Mobilité sciatique' : mins(x.t.title), sub, parts, steps, mat: materials(sp), moves: parts.reduce((t, p) => t + p.items.length, 0), sets: parts.reduce((t, p) => t + p.items.reduce((u, y) => u + y.n, 0), 0), scheme: w?.scheme }
}

export const topZones = (p: PPart) => { const z: Record<string, number> = {}; p.items.forEach((y) => Object.entries(y.z).forEach(([k, v]) => { z[k] = (z[k] ?? 0) + v * (y.n || 1) })); return z }
