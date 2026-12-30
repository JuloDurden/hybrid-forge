import { INV0, loadedFor, loadsFor, mountFor, mountText, type Inv } from './loads'

/** Réglages propres à l'appareil (ce navigateur), et matériel partagé par la Bibliothèque, le créateur de WOD et les statistiques. */

const get = (k: string) => { try { return localStorage.getItem(`hf.${k}`) } catch { return null } }
const EVT = 'hf-prefs'
export type Pref = 'calm' | 'nobeep' | 'nowake'
export const pref = (k: Pref) => get(k) === '1'
export function setPref(k: Pref, on: boolean) {
  try { if (on) localStorage.setItem(`hf.${k}`, '1'); else localStorage.removeItem(`hf.${k}`) } catch { /* stockage indisponible */ }
  applyPrefs(); window.dispatchEvent(new Event(EVT))
}
export const applyPrefs = () => document.documentElement.classList.toggle('hf-calm', pref('calm'))
/** Animations coupées, dans l'app ou sur l'appareil. */
export const calm = () => pref('calm') || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export type StartPage = 'resume' | 'jour' | 'plan'
export const startPage = (): StartPage => { const s = get('start'); return s === 'jour' || s === 'plan' ? s : 'resume' }
export const setStartPage = (s: StartPage) => { try { localStorage.setItem('hf.start', s) } catch { /* stockage indisponible */ } }

// ---------- Matériel ----------

/** `v` : version de l'inventaire. Un réglage enregistré avant la salle 3D n'en a pas : on lui ajoute le matériel donné depuis. */
export interface Gear { own: string[]; inv: Inv; v?: number; dbMax?: number; barMax?: number }
/** Équipement : identifiant, nom, type de la bibliothèque qu'il ouvre (aucun = simple support). */
export const GEAR: { id: string; n: string; eq?: string }[] = [
  { id: 'bar', n: 'Barre et disques', eq: 'barbell' }, { id: 'db', n: 'Haltères', eq: 'dumbbell' }, { id: 'kb', n: 'Kettlebells', eq: 'kettlebell' }, { id: 'ez', n: 'Barre EZ', eq: 'ezbar' },
  { id: 'med', n: 'Medicine ball', eq: 'medball' }, { id: 'cable', n: 'Poulie haute et basse', eq: 'cable' }, { id: 'band', n: 'Élastiques', eq: 'band' }, { id: 'trx', n: 'TRX', eq: 'suspension' },
  { id: 'box', n: 'Box', eq: 'box' }, { id: 'rack', n: 'Rack à squat' }, { id: 'banc', n: 'Banc inclinable' }, { id: 'trac', n: 'Barre de traction' }, { id: 'dips', n: 'Barres à dips' }, { id: 'tapis', n: 'Tapis de course' }, { id: 'corde', n: 'Corde à sauter' }, { id: 'ceinture', n: 'Ceinture' },
  { id: 'abwheel', n: 'AB wheel' }, { id: 'abmat', n: 'AB mat' }, { id: 'balle', n: 'Balle de massage' },
  { id: 'swiss', n: 'Ballon de gym (swiss ball)', eq: 'swissball' }, { id: 'glisse', n: 'Disques de glisse' }, { id: 'lest', n: 'Bracelets lestés' }, { id: 'gants', n: 'Gants de musculation' }, { id: 'maniques', n: 'Maniques de traction' }, { id: 'rouleau', n: 'Rouleau de massage', eq: 'foamroll' }, { id: 'anneaux', n: 'Anneaux', eq: 'ring' }, { id: 'sac', n: 'Sandbag', eq: 'sandbag' }, { id: 'machine', n: 'Machines guidées', eq: 'machine' }, { id: 'grimpe', n: 'Corde à grimper', eq: 'rope' }, { id: 'sled', n: 'Traîneau', eq: 'sled' }, { id: 'rameur', n: 'Rameur' },
]
export const GEAR0: Gear = { own: ['bar', 'db', 'kb', 'ez', 'med', 'cable', 'band', 'trx', 'box', 'rack', 'banc', 'trac', 'dips', 'tapis', 'corde', 'ceinture', 'rouleau', 'abwheel', 'abmat', 'balle', 'swiss', 'glisse', 'lest', 'gants', 'maniques'], inv: INV0, v: 4 }
let gear: Gear = GEAR0
const full = (g?: Partial<Gear> | null): Gear => !g ? GEAR0 : { ...GEAR0, ...g, own: [...new Set([...(g.own ?? GEAR0.own), ...(g.v ? [] : ['rouleau', 'abwheel', 'abmat', 'balle']), ...((g.v ?? 0) < 3 ? ['swiss', 'glisse'] : []), ...((g.v ?? 0) < 4 ? ['lest', 'gants', 'maniques'] : [])])], inv: { ...INV0, ...g.inv }, v: 4 }
/** Les bracelets ne comptent dans les charges que s'ils sont cochés. */
export const fullGear = (g?: Partial<Gear> | null): Gear => { const x = full(g); return { ...x, inv: { ...x.inv, cuff: x.own.includes('lest') ? x.inv.cuff || INV0.cuff : 0 } } }
export const setGear = (g?: Partial<Gear> | null) => { gear = fullGear(g) }
export const currentGear = () => gear
const last = (L: { kg: number }[]) => L[L.length - 1]?.kg ?? 0
/** Plus lourde charge possible : haltère à une main avec les petits disques, barre pleine. */
export const maxLoads = (g: Gear = gear) => ({ db: last(loadsFor(g.inv, 'db')), pair: last(loadsFor(g.inv, 'db', true)), bar: last(loadsFor(g.inv, 'bar')) })
/** Ramène une charge prévue à ce que l'inventaire permet de monter. */
export function snapLoad(key: string, load: string | null, kg: number | null): number | null {
  if (kg == null || !load) return kg
  if (load === 'wb') return gear.own.includes('med') && gear.inv.med ? gear.inv.med : kg
  return mountFor(gear.inv, key, load, kg)?.kg ?? kg
}
/** Comment la monter : « 20 + 2,5 de chaque côté ». */
export const loadedOf = (key: string, load: string | null, kg: number | null) => loadedFor(gear.inv, key, load, kg)
export const mountOf = (key: string, load: string | null, kg: number | null) => (kg == null || !load ? null : mountText(mountFor(gear.inv, key, load, kg)))
/** Mouvement faisable avec ce matériel. Poulie et poids du corps gardent le tri fin de la bibliothèque. */
export function doable(m: { id?: string; eq: string; mine: boolean }, g: Gear = gear): boolean {
  if (m.id && /slider-|SLIDING|SLIDE_IN|PLIE_SLIDES/.test(m.id) && !g.own.includes('glisse')) return false
  const x = GEAR.find((y) => y.eq === m.eq)
  if (!x) return m.mine
  return g.own.includes(x.id) && (m.eq !== 'cable' || m.mine)
}
/** Même question pour un mouvement du créateur de WOD. */
export function wodDoable(m: { key: string; load: string | null }, g: Gear = gear): boolean {
  const has = (id: string) => g.own.includes(id), k = m.key
  if (m.load === 'bar') return has('bar')
  if (m.load === 'db') return has('db')
  if (m.load === 'kb') return has('kb') || (k === 'goblet-squat' && has('db'))
  if (m.load === 'wb') return has('med')
  if (/^(pull-up|chest-to-bar|banded-pull-up|toes-to-bar|knees-to-elbows|knee-raise|scap-pull|dead-hang|negative-pull-up|jumping-pull-up)$/.test(k)) return has('trac')
  if (/^(muscle-up|ring-row)$/.test(k)) return has('anneaux') || (k === 'ring-row' && has('trx')) || (k === 'muscle-up' && has('trac'))
  if (k === 'rope-climb') return has('grimpe')
  if (/^box-jump|burpee-box/.test(k)) return has('box')
  if (/^(double|single)-under$/.test(k)) return has('corde')
  if (/^row(-cal)?$/.test(k)) return has('rameur')
  if (k === 'rollout') return has('abwheel') || has('bar')
  return true
}
