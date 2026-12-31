import { addDays, isoDay, parseDay } from './data'
import { famOf } from './ladder'
import { wodDoable } from './prefs'
import { planFeelKey, type Feel } from './sessions'
import { WMOVES, type WodMove } from './wod'
import { isLight, sessionMinutes, type Adjust, type Instance, type Override, type PlanState } from './plans'

/** Bilan de séance : zones touchées (muscle, articulation, nerf), ce qu'elles changent dans la séance suivante, et leur suivi. */

export type BKind = 'm' | 'j' | 'n'
export const KIND_FR: Record<BKind, string> = { m: 'Muscle', j: 'Articulation', n: 'Nerf' }
/** Séance non notée : elle s'est passée normalement, sans bobo. */
export const RPE0 = 5
export const rpeWord = (n: number) => (n <= 3 ? 'Facile' : n <= 6 ? 'Modéré' : n <= 8 ? 'Difficile' : 'Maximal')
/** Niveau 0 : une simple courbature (muscle). Elle se suit, mais n'est pas un bobo et n'adapte rien. */
export const boColor = (v: number) => (v === 0 ? '#8FB8E8' : v < 3 ? '#C8F26A' : v < 5 ? '#FDBA74' : '#F87171')

// nom au masculin, féminin (f) ou pluriel (p) ; « = » : zone centrale, sans côté
const NAMES: Record<string, [string, '' | 'f' | 'p' | 'fp' | '=']> = {
  Pectoraux: ['Pectoral', ''], Épaules: ['Deltoïde', ''], Trapèzes: ['Trapèze', ''], Dos: ['Grand dorsal', ''], Lombaires: ['Bas du dos', '='], Biceps: ['Biceps', ''], Triceps: ['Triceps', ''], 'Avant-bras': ['Avant-bras', ''], Abdos: ['Abdos', '='],
  Fessiers: ['Fessier', ''], Quadriceps: ['Quadriceps', ''], Ischios: ['Ischios', 'p'], Adducteurs: ['Adducteurs', 'p'], Abducteurs: ['Abducteurs', 'p'], Mollets: ['Mollet', ''], Cou: ['Cou', '='],
  épaule: ['Épaule', 'f'], coude: ['Coude', ''], poignet: ['Poignet', ''], hanche: ['Hanche', 'f'], genou: ['Genou', ''], cheville: ['Cheville', 'f'], pied: ['Pied', ''], nuque: ['Nuque', '='],
  sciatique: ['Jambe|, sciatique', 'f'], crural: ['Cuisse|, nerf crural', 'f'], bras: ['Bras|, nerf', ''],
}
export const zoneId = (k: BKind, n: string, right: boolean) => `${k}:${n}${NAMES[n]?.[1] === '=' ? '' : right ? ':d' : ':g'}`
export const kindOf = (z: string) => z[0] as BKind
export function zoneName(z: string): string {
  const [, n, s] = z.split(':'), [t, g] = NAMES[n] ?? [n, '='], [a, b = ''] = t.split('|')
  return a + (s ? ` ${s === 'd' ? 'droit' : 'gauche'}${s === 'd' && g.startsWith('f') ? 'e' : ''}${g.endsWith('p') ? 's' : ''}` : '') + b
}

// ---------- Ce que charge un mouvement ----------

const RX: Record<string, RegExp> = {
  genou: /squat|lunge|thruster|step|box-jump|pistol|wall-|clean|snatch|jump|burpee|^run|^row|bike|pogo|hop|under|jerk|push-press|shoulder-to|sumo|turkish/,
  hanche: /squat|lunge|deadlift|rdl|swing|thruster|step|box-jump|clean|snatch|jerk|knee-raise|knees-to|toes-to|leg-raise|clamshell|windmill|pistol|^run|^row|burpee|mountain|turkish|l-sit/,
  cheville: /^run|jump|pogo|hop|under|calf|squat|lunge|step|burpee|ankle|balance|plantar|tibialis|wall-ball|thruster|pistol|sl-rdl|short-foot/,
  pied: /^run|jump|pogo|hop|under|calf|short-foot|plantar|burpee|balance|lunge|step|ankle/,
  épaule: /press|push-up|dip|jerk|snatch|overhead|pull|hang|muscle|hspu|thruster|burpee|er$|floor-[yt]|bear|handstand|turkish|windmill|wall-ball|slam|toes-to|knees-to|knee-raise|rollout|side-plank|ring-row|bench|chest-to|rope|ski/,
  coude: /press|push-up|dip|jerk|pull-up|chest-to|muscle|hspu|curl$|wrist|row|rope|bench|thruster|bear|handstand|pulldown|burpee|clean|snatch|farmer/,
  poignet: /push-up|clean|snatch|front-squat|press|burpee|wrist|bear|handstand|swing|farmer|bench|hang|pull-up|chest-to|rdl|deadlift|row|jerk|thruster|turkish|windmill|dip|bird-dog/,
  nuque: /neck|chin|overhead|press|handstand|hspu|sit-up|jerk|back-squat|farmer|snatch/,
  sciatique: /deadlift|rdl|swing|clean|snatch|back-squat|barbell-(row|lunge)|back-extension|toes-to|sit-up|windmill|^row|jump|^run|slam|sumo|thruster|jerk/,
  crural: /lunge|split-squat|rollout|back-extension|knee-raise|knees-to|toes-to|^run|squat|step|l-sit/,
  bras: /press|overhead|pull-up|hang|jerk|snatch|handstand|farmer|curl$|chest-to|muscle|dip|thruster/,
}
/** 1 : le mouvement travaille surtout là ; 0,5 : en soutien ; 0 : il épargne la zone. */
export function loadOn(key: string, z: string): number {
  const n = z.split(':')[1]
  if (kindOf(z) !== 'm') return RX[n]?.test(key) && key !== 'mcgill-curl-up' && !(n === 'épaule' && /^calf|^chin/.test(key)) ? 1 : 0
  return WMOVES[key]?.mus?.[n] ?? 0
}

// ---------- Paliers ----------

/** 0 : rien ; 1 : une série en moins, charge bloquée ; 2 : remplacé ; 3 : retiré, et conseil de consulter. Un nerf compte un point de plus. */
export function tier(z: string, v: number): 0 | 1 | 2 | 3 {
  const e = v + (kindOf(z) === 'n' ? 1 : 0)
  return e >= 7 ? 3 : e >= 5 ? 2 : e >= 3 ? 1 : 0
}
export const feelOf = (x: Instance, f: Record<string, Feel>): Feel | undefined => (x.activity && f[String(x.activity.id)]) || f[planFeelKey(x)]
/** Séances du plan déjà faites, de la plus ancienne à la plus récente, avec leur bilan (par défaut : normale, sans bobo). */
export const rated = (all: Instance[], f: Record<string, Feel>) => all.filter((x) => x.activity || f[planFeelKey(x)]).sort((a, b) => a.date.localeCompare(b.date)).map((x) => { const y = feelOf(x, f); return { x, noted: !!y && (y.rpe != null || !!y.bobos || !!y.note), rpe: y?.rpe ?? RPE0, bobos: y?.bobos ?? {}, note: y?.note } })
export interface Sore { z: string; v: number; t: 1 | 2 | 3; from: Instance }
/** Zones encore à ménager. Une séance à 2 ou moins fait redescendre au premier palier, deux de suite effacent la zone. */
export function sores(all: Instance[], f: Record<string, Feel>, today: string): Sore[] {
  const m = new Map<string, Sore & { calm: number }>(), since = isoDay(addDays(parseDay(today), -14))
  for (const r of rated(all, f)) {
    for (const [z, v] of Object.entries(r.bobos)) { const t = tier(z, v); if (t) m.set(z, { z, v, t, from: r.x, calm: 0 }) }
    for (const s of [...m.values()]) if (s.from !== r.x) { s.calm++; s.t = 1; if (s.calm >= 2) m.delete(s.z) }
  }
  return [...m.values()].filter((s) => s.from.date >= since).sort((a, b) => b.t - a.t || b.v - a.v)
}

// ---------- Séance adaptée ----------

const GROUPS: Record<string, string[]> = {
  pull: ['ring-row', 'db-row', 'band-pull-apart', 'floor-t', 'floor-y'], push: ['db-bench', 'push-up', 'knee-push-up', 'band-er', 'band-pull-apart'],
  legs: ['goblet-squat', 'split-squat', 'air-squat', 'step-up', 'wall-sit', 'glute-bridge', 'clamshell'], hinge: ['glute-bridge', 'sl-glute-bridge', 'clamshell', 'side-leg-raise'],
  core: ['dead-bug', 'mcgill-curl-up', 'bird-dog', 'side-plank'], calf: ['calf-raise', 'tibialis-raise', 'glute-bridge'],
}
const groupOf = (key: string) => {
  const m = WMOVES[key]?.mus ?? {}, g = [['pull', ['Dos', 'Biceps', 'Avant-bras']], ['push', ['Pectoraux', 'Épaules', 'Triceps']], ['legs', ['Quadriceps']], ['hinge', ['Ischios', 'Fessiers', 'Lombaires']], ['calf', ['Mollets']], ['core', ['Abdos']]] as [string, string[]][]
  return g.map(([k, l]) => [k, l.reduce((t, z) => t + (m[z] === 1 ? 1 : 0), 0) / l.length] as const).sort((a, b) => b[1] - a[1])[0][0]
}
const dose = (m: WodMove, sets: boolean) => { const u = WMOVES[m.key]?.unit; return `${sets ? `${m.sets ?? 3} × ` : ''}${m.reps ?? '?'}${u === 's' ? ' s' : u === 'm' ? ' m' : sets ? '' : ' reps'}` }
const low = (t: string) => t[0].toLowerCase() + t.slice(1)
export interface Diff { n: string; a: string; b: string }

/** Ce qui change dans une séance pour ménager ces zones. null : la séance ne les charge pas. */
export function ease(x: Instance, list: Sore[], lastKg: Record<string, number>): { ov: Override; diff: Diff[]; min: number } | null {
  const w = x.t.wod, ms = w?.moves
  if (!ms?.length || x.ov?.mobility) return null
  const sets = w!.format === 'sets', keys = new Set(ms.map((m) => m.key)), diff: Diff[] = [], swap: NonNullable<Override['swap']> = {}, moves: NonNullable<Override['moves']> = {}, out: WodMove[] = []
  for (const m of ms) {
    const t = Math.max(0, ...list.map((s) => { const l = loadOn(m.key, s.z); return l >= (s.t === 1 ? 1 : 0.5) ? s.t : 0 })), n = WMOVES[m.key]?.fr ?? m.label ?? m.key
    if (t >= 2) {
      const c = t === 2 ? [...GROUPS[groupOf(m.key)], ...GROUPS.core].find((k) => !keys.has(k) && WMOVES[k] && wodDoable(WMOVES[k]) && list.every((s) => loadOn(k, s.z) < 0.5)) : undefined
      if (c) {
        keys.add(c)
        const d = WMOVES[c], y: WodMove = { key: c, ...(sets ? { sets: m.sets ?? 3 } : {}), reps: d.unit === 's' ? 30 : d.load ? 10 : 12, ...(d.load ? { load: d.my ?? d.sc } : {}) }
        swap[m.key] = y; out.push(y); diff.push({ n, a: dose(m, sets), b: `${d.fr} ${dose(y, sets)}` })
      } else { swap[m.key] = null; diff.push({ n, a: dose(m, sets), b: 'retiré' }) }
      continue
    }
    if (!t) { out.push(m); continue }
    // palier plus simple de la même famille, quand il existe
    const fam = famOf(m.key), li = fam?.auto ? fam.levels.findIndex((l) => l.key === m.key) : -1, down = li > 0 ? fam!.levels[li - 1] : null
    if (down && !keys.has(down.key) && !down.unit === !fam!.levels[li].unit) {
      keys.add(down.key)
      const z: WodMove = { key: down.key, ...(m.sets ? { sets: m.sets } : {}), ...(m.rest ? { rest: m.rest } : {}), reps: m.reps }
      swap[m.key] = z; out.push(z); diff.push({ n, a: dose(m, sets), b: `${WMOVES[down.key].fr} ${dose(z, sets)}` })
      continue
    }
    const s0 = m.sets ?? 3, y: { sets?: number; reps?: number; load?: number } = {}
    if (sets && s0 > 2) y.sets = s0 - 1
    else if (m.reps) y.reps = Math.max(1, Math.round(m.reps * 0.75))
    // pas plus lourd que la dernière fois
    const hold = lastKg[m.key], kg = m.load ?? null
    if (hold && kg && kg > hold) y.load = hold
    moves[m.key] = y
    const z = { ...m, ...y }
    out.push(z); diff.push({ n, a: dose(m, sets) + (y.load ? ` à ${String(kg).replace('.', ',')} kg` : ''), b: dose(z, sets) + (y.load ? ` à ${String(y.load).replace('.', ',')} kg` : '') })
  }
  if (!diff.length) return null
  if (out.length < 2 && Object.keys(swap).length) return { ov: { mobility: true, min: 15 }, diff: [{ n: x.t.title, a: '', b: 'mobilité, 15 min' }], min: 15 }
  return { ov: { swap, moves }, diff, min: sessionMinutes({ ...x.t, wod: { ...w, moves: out } }) }
}

const fmtDay = (d: string) => parseDay(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })
type SetLite = { type?: string; category?: string | null; exercise?: string | null; weightKg?: number | null }
/** Adaptation proposée pour la prochaine séance qui charge une zone notée. Rien ne change sans accord. */
export function boboAdjust(st: PlanState, all: Instance[], f: Record<string, Feel>, today: string, setsOf: Record<string, SetLite[]> = {}): Adjust | null {
  const L = sores(all, f, today)
  if (!L.length) return null
  const lastKg: Record<string, number> = {}
  for (const x of all) if (x.activity) for (const m of x.t.wod?.moves ?? []) { const g = WMOVES[m.key]?.garmin?.split('/'), k = Math.max(0, ...(setsOf[String(x.activity.id)] ?? []).filter((r) => r.type === 'ACTIVE' && g && r.category === g[0] && r.exercise === g[1]).map((r) => r.weightKg ?? 0)); if (k) lastKg[m.key] = k }
  const lim = isoDay(addDays(parseDay(today), 10))
  for (const x of all) {
    if (x.activity || x.date < today || x.date > lim || (x.status !== 'today' && x.status !== 'planned') || f[planFeelKey(x)]) continue
    const top = Math.max(...L.map((s) => s.t)), id = `bobo-${x.id}-${L.map((s) => `${s.z}${s.t}`).sort().join('+')}`
    if (st.decisions[id] || (x.ov?.bobo ?? 0) >= top) return null
    const e = ease(x, L, lastKg)
    if (!e) continue
    const hit = L.filter((s) => (x.t.wod?.moves ?? []).some((m) => loadOn(m.key, s.z) >= (s.t === 1 ? 1 : 0.5))), a = hit[0], names = hit.map((s) => low(zoneName(s.z))).join(' et ')
    const see = hit.some((s) => s.t === 3)
    return {
      id, kind: 'pain', title: `${zoneName(a.z)} : ${a.v}/10 ${fmtDay(a.from.date)}`,
      why: `« ${x.t.title} » (${fmtDay(x.date)}) charge ${hit.length > 1 ? 'ces zones' : 'cette zone'} : ${names}.${see ? ' À ce niveau, prends l’avis d’un médecin ou d’un kiné avant de recharger la zone.' : ''}`,
      change: `« ${x.t.title} » (${fmtDay(x.date)}) : ${e.diff.map((d) => `${low(d.n)} ${d.a ? `${d.a} → ` : ''}${d.b}`).join(', ')}.${see ? ' Et consulte avant de recharger la zone.' : ''}`,
      diff: e.diff,
      apply: (s) => ({ ...s, overrides: { ...s.overrides, [x.id]: { ...s.overrides[x.id], ...e.ov, swap: { ...s.overrides[x.id]?.swap, ...e.ov.swap }, moves: { ...s.overrides[x.id]?.moves, ...e.ov.moves }, min: e.min, bobo: top, ...(isLight(x) ? { light: true } : {}), note: `Adaptée pour ${names} : ${e.diff.map((d) => `${low(d.n)} ${d.b}`).join(', ')}.` } } }),
    }
  }
  return null
}

// ---------- Suivi ----------

export interface Track { z: string; vals: (number | null)[]; trend: 'courbature' | 'monte' | 'baisse' | 'stable' | 'finie' | 'nouvelle'; move: string | null }
/** Zones notées sur ces séances, avec la tendance et le mouvement qui revient le plus ces jours-là. */
export function tracks(rows: ReturnType<typeof rated>): Track[] {
  const zs = [...new Set(rows.flatMap((r) => Object.keys(r.bobos)))]
  return zs.map((z): Track => {
    const vals = rows.map((r) => r.bobos[z] ?? null), on = rows.filter((r) => z in r.bobos), l = vals.at(-1) ?? 0, p = vals.at(-2) ?? 0, sore = !vals.some((v) => v), n: Record<string, number> = {}
    for (const r of on) for (const m of r.x.t.wod?.moves ?? []) if (loadOn(m.key, z) >= 0.5) n[m.key] = (n[m.key] ?? 0) + 1
    const best = Object.entries(n).sort((a, b) => b[1] - a[1])[0]
    return { z, vals, trend: sore ? 'courbature' : !l && !p ? 'finie' : on.length === 1 && l ? 'nouvelle' : l > p ? 'monte' : l < p ? 'baisse' : 'stable', move: best ? `${WMOVES[best[0]]?.fr ?? best[0]}, ${best[1]} fois sur ${on.length}` : null }
  }).sort((a, b) => (b.vals.at(-1) ?? -1) - (a.vals.at(-1) ?? -1) || Math.max(...b.vals.map((v) => v ?? -1)) - Math.max(...a.vals.map((v) => v ?? -1)))
}
/** Douleur suivie par le plan (dos et jambes) : déduite des zones notées. */
export const backPain = (b: Record<string, number>) => Math.max(0, ...Object.entries(b).filter(([z]) => /Lombaires|sciatique|crural/.test(z)).map(([, v]) => v))
