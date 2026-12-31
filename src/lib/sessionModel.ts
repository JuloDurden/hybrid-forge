import { fitToDuration, MOVES, PROTOCOLS, type MobMove } from './mobility'
import { loadedOf, mountOf } from './prefs'
import type { Loaded } from './loads'
import type { SessionT } from './plans'
import type { SetRow } from './sessions'
import CUES from '../data/cues.json'
import { coolExclude, estimate, fmtKg, formatLine, mainMoves, restFr, roundMoves, UNIT_FR, WMOVES, type Wod } from './wod'

export interface SItem {
  id: string; part: string; name: string; dose: string; extra?: string
  key?: string; sets?: number; amount?: string; load?: string | null; mount?: string | null; take?: Loaded | null; role?: string; rest?: number; band?: number
  libId?: string | null; garmin?: string | null; how?: string[]; mob?: MobMove; mobId?: string; sides?: boolean; yt?: string | null
}
export interface SPart { key: 'mob' | 'warm' | 'main' | 'cool' | 'run'; title: string; color: string; icon: 'yoga' | 'dumb' | 'moon' | 'bolt'; sub: string; items: SItem[] }

const mmss = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}'${s % 60 ? String(s % 60).padStart(2, '0') : ''}` : `${s} s`)

function mobItems(part: string, protocol: string, minutes: number, exclude?: Set<string>): SItem[] {
  const p = PROTOCOLS.find((x) => x.id === protocol)
  if (!p) return []
  const rows: SItem[] = []
  for (const s of fitToDuration(p.steps, minutes, exclude)) {
    const last = rows[rows.length - 1]
    if (last && last.mobId === s.move.id && s.side === 'D') { last.sides = true; last.dose = `${s.seconds} s par côté`; continue }
    const m = MOVES[s.move.id]
    if (!m) continue
    rows.push({ id: `${part}-${rows.length}`, part, name: m.name, dose: `${s.seconds} s`, mob: m, mobId: m.id, how: m.how, yt: m.yt ?? null, garmin: m.garmin })
  }
  return rows
}

/** Pourquoi un mouvement a plus ou moins de séries que les autres. Rien à dire quand elles sont toutes égales. */
function roleOf(w: Wod, i: number): string | undefined {
  if (w.format !== 'sets') return
  const n = w.moves.map((m) => m.sets ?? 3), hi = Math.max(...n), lo = Math.min(...n), k = w.moves[i].key
  if (hi === lo) return
  if (n[i] >= 4 && n[i] === hi) return 'Priorité du jour'
  if (n[i] === 2 && hi > 2) return k === 'scap-pull' ? 'Activation' : k === 'negative-pull-up' ? 'Court et intense' : 'En complément'
}

/** Une séance du plan découpée en parties et mouvements, pour la séance du jour et le détail du plan. */
export function sessionParts(t: SessionT, mobilityOverride?: boolean): SPart[] {
  const out: SPart[] = []
  const w = t.wod ? ({ id: 'x', name: t.title, format: 'fortime', moves: [], ...t.wod } as Wod) : null
  const mob = mobilityOverride ? { protocol: 'cl-sciatique', minutes: 15 } : t.mob
  if (mob) out.push({ key: 'mob', title: 'Mobilité', color: '#A78BFA', icon: 'yoga', sub: `${mob.minutes}'`, items: mobItems('mob', mob.protocol, mob.minutes) })
  if (mobilityOverride) return out
  if (w?.warmup) out.push({ key: 'warm', title: 'Échauffement', color: '#A78BFA', icon: 'yoga', sub: `${w.warmup.minutes}'`, items: mobItems('warm', w.warmup.protocol, w.warmup.minutes, mainMoves(w)) })
  if (w) {
    const est = estimate(w, 'rx')
    const items = roundMoves(w, 'rx').map((r, i): SItem => {
      const m = w.moves[i]
      const amount = r.amount == null ? (w.scheme ? w.scheme.join('-') : 'max') : r.def.unit === 'reps' ? String(r.amount) : `${r.amount} ${UNIT_FR[r.def.unit]}`
      const dose = w.format === 'sets' ? `${m.sets ?? 3} × ${amount}` : amount
      const load = r.load ? fmtKg(r.load) : null
      return {
        id: `main-${i}`, part: 'main', name: r.def.fr, dose, key: r.def.key, sets: w.format === 'sets' ? m.sets ?? 3 : undefined, amount, load,
        band: m.band, mount: mountOf(r.def.key, r.def.load, r.load), take: loadedOf(r.def.key, r.def.load, r.load), role: [roleOf(w, i), m.rest && w.format === 'sets' ? `repos ${restFr(m.rest)}` : null].filter(Boolean).join(', ') || undefined, rest: w.format === 'sets' ? m.rest ?? w.rest ?? 90 : undefined, extra: m.note, libId: r.def.lib, garmin: r.def.garmin,
        how: (CUES as Record<string, string[]>)[r.def.key] ?? r.def.how ?? MOVES[r.def.mob ?? m.key]?.how, mobId: r.def.mob, yt: r.def.yt,
      }
    })
    out.push({ key: 'main', title: 'Partie principale', color: '#ED4F01', icon: 'dumb', sub: `${formatLine(w).replace(/ · \d+ mouvements?/, '')}${est ? ` · ≈ ${Math.round(est.wodS / 60)}'` : ''}`, items })
  }
  if (t.run) {
    const r = t.run
    out.push({ key: 'run', title: `Course · FC ${r.hr[0]}-${r.hr[1]}`, color: '#60A5FA', icon: 'bolt', sub: `${t.min}'`, items: [
      { id: 'run-0', part: 'run', name: 'Échauffement', dose: mmss(r.warm), how: ['Marche puis trot léger.'] },
      r.off ? { id: 'run-1', part: 'run', name: `${r.reps} × course / marche`, dose: `${mmss(r.on)} / ${mmss(r.off)}`, how: ['Course en endurance, FC dans la cible.', 'Marche active entre les blocs.'] }
        : { id: 'run-1', part: 'run', name: 'Course continue', dose: mmss(r.on), how: ['En endurance, FC dans la cible.'] },
      { id: 'run-2', part: 'run', name: 'Retour au calme', dose: mmss(r.cool), how: ['Marche.'] },
    ] })
  }
  if (w?.cooldown) out.push({ key: 'cool', title: 'Retour au calme', color: '#60A5FA', icon: 'moon', sub: `${w.cooldown.minutes}'`, items: mobItems('cool', w.cooldown.protocol, w.cooldown.minutes, coolExclude(w)) })
  return out
}

/** Séries réellement faites pour un mouvement du plan, retrouvées dans les séries Garmin d'une séance.
 *  reps : séries en répétitions ; sec : séries en temps (portés, gainage…), que la montre relève sans reps ni charge. */
export function doneFor(key: string, sets: SetRow[]): { reps: number[]; kg: number[]; sec: number[]; m: number[] } | null {
  const g = (WMOVES[key]?.garmin ?? '').split('/').pop()
  if (!g) return null
  const reps: number[] = [], kg: number[] = [], sec: number[] = [], m: number[] = []
  for (const s of sets) {
    if (s.type !== 'ACTIVE' || s.category === 'WARM_UP' || (s.exercise ?? s.category) !== g) continue
    if (s.reps) { reps.push(s.reps); kg.push(s.weightKg ?? 0) }
    else if ((s.durationS ?? 0) >= 5 || s.distanceM) { sec.push(Math.round(s.durationS ?? 0)); if (s.distanceM) m.push(s.distanceM); if (s.weightKg) kg.push(s.weightKg) }
  }
  // pompes sur les genoux relevées par la montre comme des pompes, avant que le plan ne se cale sur le palier
  if (!reps.length && !sec.length && key === 'knee-push-up') return doneFor('push-up', sets)
  return reps.length || sec.length ? { reps, kg, sec, m } : null
}
/** Nombre de séries faites (en reps ou en temps). */
export const doneCount = (d: { reps: number[]; sec: number[] }) => d.reps.length || d.sec.length
const fmtS = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}′${String(s % 60).padStart(2, '0')}` : `${s} s`)
/** planLoad : charge prévue (« 22,5 »), affichée quand la montre n'a pas relevé de charge. */
export function fmtDone(key: string, d: { reps: number[]; kg: number[]; sec: number[]; m?: number[] } | null, format?: string, planLoad?: string | null) {
  if (!d) return null
  const kg = d.kg.filter((x) => x > 0)
  const f = (v: number) => String(v).replace('.', ',')
  const load = kg.length ? (Math.min(...kg) === Math.max(...kg) ? ` @ ${f(kg[0])} kg` : ` @ ${f(Math.min(...kg))}-${f(Math.max(...kg))} kg`) : planLoad ? ` @ ${planLoad.replace(/ ?kg$/, '')} kg prévus` : ''
  if (!d.reps.length) return (d.m?.length === d.sec.length ? d.m.join(' · ') + ' m' : d.sec.map(fmtS).join(' · ')) + load
  if (format && format !== 'sets') return `${d.reps.reduce((a, b) => a + b, 0)} au total`
  const reps = key === 'reverse-lunge' || key === 'lunge' ? d.reps.map((r) => Math.round(r / 2)).join(' · ') + ' / côté' : d.reps.join(' · ')
  return reps + load
}

const FEDB = 'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises'
const PULL_IMG = `${FEDB}/Pullups/1.jpg`
const fedbImg = (lib?: string | null) => (lib && !lib.includes(':') ? `${FEDB}/${lib}/1.jpg` : null)

/** Image mise en avant d'une séance (accueil, carte détail du plan) : première photo de la partie principale. */
export function sessionImage(t: { kind: string }, parts: { key: string; items: { libId?: string | null }[] }[]): string {
  if (t.kind === 'pull') return PULL_IMG
  const main = parts.find((p) => p.key === 'main') ?? parts.find((p) => p.key !== 'warm' && p.key !== 'cool')
  return fedbImg(main?.items.map((i) => i.libId).find((l) => fedbImg(l))) ?? PULL_IMG
}
