import DEMOS from '../data/demos.json'
import type { WodMove } from './wod'

/** Familles de mouvements, du palier le plus simple au plus dur. */
export interface Level { key: string; name: string; goal: [number, number]; unit?: 's'; side?: boolean }
export interface Family { id: string; name: string; color: string; start: number; auto?: boolean; quick?: string; levels: Level[] }
const l = (key: string, name: string, s: number, r: number, o?: Partial<Level>): Level => ({ key, name, goal: [s, r], ...o })
// start : palier de départ (Julien, 31/12/2026), -1 = à essayer ; auto : le plan se cale sur le palier
export const FAMILIES: Family[] = [
  { id: 'traction', name: 'Traction', color: '#FF8B2B', start: 2, auto: true, levels: [l('dead-hang', 'Suspension', 3, 30, { unit: 's' }), l('scap-pull', 'Tirage scapulaire', 3, 8), l('banded-pull-up', 'Élastique', 4, 6), l('chin-up', 'Supination', 3, 5), l('pull-up', 'Stricte', 3, 5), l('wide-pull-up', 'Prise large', 3, 5), l('l-sit-pull-up', 'L-sit', 3, 4), l('muscle-up', 'Muscle-up', 3, 1)] },
  { id: 'pompe', name: 'Pompe', color: '#FFFFFF', start: 1, auto: true, quick: 'PUSH_UP', levels: [l('incline-push-up', 'Mains sur le banc', 3, 20), l('knee-push-up', 'Sur les genoux', 3, 20), l('push-up', 'Pompe', 3, 15), l('decline-push-up', 'Pieds surélevés', 3, 12), l('diamond-push-up', 'Serrée', 3, 12), l('trx-feet-push-up', 'Pieds dans le TRX', 3, 10), l('archer-push-up', 'Archer', 3, 6, { side: true })] },
  { id: 'dips', name: 'Dips', color: '#5EEAD4', start: 0, auto: true, levels: [l('bench-dip', 'Sur banc', 3, 15), l('negative-dip', 'Négatif, 5 s', 3, 5), l('dip', 'Dips', 3, 8), l('weighted-dip', 'Dips lestés', 3, 6)] },
  { id: 'verticale', name: 'Pompe verticale', color: '#C8F26A', start: -1, auto: true, levels: [l('pike-push-up', 'Pompe piquée', 3, 10), l('pike-elevated-push-up', 'Pieds sur la box', 3, 8), l('wall-handstand', 'Équilibre au mur', 3, 30, { unit: 's' }), l('hspu', 'Pompe en équilibre', 3, 3)] },
  { id: 'squat', name: 'Squat', color: '#FBBF24', start: 4, levels: [l('box-squat', 'Sur la box', 3, 15), l('air-squat', 'Squat', 3, 20), l('heel-squat', 'Talons surélevés', 3, 20), l('goblet-squat', 'Goblet squat', 3, 12), l('back-squat', 'Squat arrière', 4, 8), l('front-squat', 'Squat avant', 4, 6), l('overhead-squat', 'Bras tendus', 3, 6)] },
  { id: 'jambe', name: 'Une jambe', color: '#60A5FA', start: 2, levels: [l('step-up', 'Montée sur box', 3, 12, { side: true }), l('reverse-lunge', 'Fente arrière', 3, 10, { side: true }), l('split-squat', 'Fente statique', 3, 10, { side: true }), l('bulgarian-split-squat', 'Fente bulgare', 3, 8, { side: true }), l('cossack-squat', 'Cosaque', 3, 8, { side: true }), l('assisted-pistol', 'Pistol tenu', 3, 6, { side: true }), l('pistol', 'Pistol', 3, 3, { side: true })] },
  { id: 'tirage', name: 'Tirage horizontal', color: '#A78BFA', start: 2, levels: [l('ring-row', 'TRX incliné', 3, 12), l('inverted-row', 'Sous la barre', 3, 10), l('db-row', 'Rowing haltère', 3, 12, { side: true }), l('barbell-row', 'Rowing barre', 3, 10), l('trx-one-arm-row', 'TRX à une main', 3, 6, { side: true })] },
  { id: 'charniere', name: 'Charnière de hanche', color: '#F472B6', start: 3, levels: [l('glute-bridge', 'Pont fessier', 3, 15), l('sl-glute-bridge', 'Pont, une jambe', 3, 10, { side: true }), l('db-rdl', 'Jambes tendues haltères', 3, 12), l('rdl', 'Roumain barre', 3, 10), l('deadlift', 'Soulevé de terre', 4, 5), l('sl-rdl', 'Roumain, une jambe', 3, 8, { side: true })] },
  { id: 'gainage', name: 'Gainage', color: '#8FB8E8', start: 3, levels: [l('plank', 'Planche', 3, 45, { unit: 's' }), l('side-plank', 'Planche latérale', 3, 30, { unit: 's', side: true }), l('hollow-hold', 'Creux au sol', 3, 30, { unit: 's' }), l('trx-rollout', 'Déroulé à genoux', 3, 10), l('l-sit', 'L-sit', 3, 15, { unit: 's' })] },
  { id: 'abdos', name: 'Abdos suspendus', color: '#FB7185', start: 1, auto: true, levels: [l('dead-bug', 'Dead bug', 3, 10, { side: true }), l('knee-raise', 'Genoux suspendus', 3, 12), l('hanging-leg-raise', 'Jambes tendues', 3, 8), l('toes-to-bar', 'Pieds à la barre', 3, 6)] },
  { id: 'corde', name: 'Corde à sauter', color: '#FF8B2B', start: 0, levels: [l('single-under', 'Simple', 3, 100), l('double-under', 'Doubles', 3, 30)] },
  { id: 'burpee', name: 'Burpee', color: '#34D399', start: 1, auto: true, levels: [l('sprawl', 'Sans pompe', 3, 10), l('burpee', 'Burpee', 3, 10), l('trx-burpee', 'Pied dans le TRX', 3, 5, { side: true })] },
]
const FAM = new Map(FAMILIES.flatMap((f) => f.levels.map((x) => [x.key, f] as const)))
export const famOf = (key?: string) => (key ? FAM.get(key) : undefined)
export const goalTxt = (x: Level) => `${x.goal[0]} × ${x.goal[1]}${x.unit ? ' s' : ''}${x.side ? ' par côté' : ''}`

// ---------- Élastiques : lot Decathlon de 5, couleurs du lot ----------
export const BANDS: Record<number, { n: string; c: string }> = { 40: { n: 'prune', c: '#8A4A66' }, 30: { n: 'orange', c: '#FB9A5C' }, 20: { n: 'jaune', c: '#FBDD78' }, 15: { n: 'lavande', c: '#B4BCDB' }, 10: { n: 'vert', c: '#B5E3C6' } }
export const BAND_STEPS: { kg: number; set: number[] }[] = [[40, 30, 20], [40, 30, 10], [40, 30], [40, 20], [30, 20], [40], [20, 15], [30], [15, 10], [20], [15], [10]].map((set) => ({ kg: set.reduce((a, b) => a + b, 0), set }))
interface Lv { levels?: Record<string, number>; band?: number }
export const bandOf = (st: Lv) => st.band ?? 80
export const nextBand = (kg: number) => BAND_STEPS[BAND_STEPS.findIndex((s) => s.kg === kg) + 1]?.kg ?? null
export const prevBand = (kg: number) => BAND_STEPS[BAND_STEPS.findIndex((s) => s.kg === kg) - 1]?.kg ?? null
export const bandSet = (kg?: number | null) => BAND_STEPS.find((s) => s.kg === kg)?.set ?? []
export const bandTxt = (kg: number) => bandSet(kg).map((k) => BANDS[k].n).join(' + ')
export const levelOf = (st: Lv, f: Family) => st.levels?.[f.id] ?? f.start

/** Le plan se cale sur ton palier : un mouvement encore trop dur devient celui que tu maîtrises. */
export function atLevel(moves: WodMove[], st: Lv): WodMove[] {
  const keys = new Set(moves.map((m) => m.key))
  return moves.map((m) => {
    const f = famOf(m.key), i = f?.auto ? levelOf(st, f) : -1
    let y = m
    if (f && i >= 0 && f.levels.findIndex((x) => x.key === m.key) > i && f.levels[i].unit === f.levels.find((x) => x.key === m.key)?.unit && !keys.has(f.levels[i].key)) { y = { ...m, key: f.levels[i].key, load: undefined }; keys.add(y.key) }
    return y.key === 'banded-pull-up' ? { ...y, band: bandOf(st) } : y
  })
}

export interface Demo { s: string; t: number; b: [number, number, number, number]; r: number }
export const demoFor = (key: string) => (DEMOS as unknown as Record<string, Demo>)[key] as Demo | undefined
