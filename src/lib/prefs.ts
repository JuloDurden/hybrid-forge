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

export interface Gear { own: string[]; dbMax: number; barMax: number }
/** Équipement : identifiant, nom, type de la bibliothèque qu'il ouvre (aucun = simple support). */
export const GEAR: { id: string; n: string; eq?: string }[] = [
  { id: 'bar', n: 'Barre et disques', eq: 'barbell' }, { id: 'db', n: 'Haltères', eq: 'dumbbell' }, { id: 'kb', n: 'Kettlebells', eq: 'kettlebell' }, { id: 'ez', n: 'Barre EZ', eq: 'ezbar' },
  { id: 'med', n: 'Medicine ball', eq: 'medball' }, { id: 'cable', n: 'Poulie haute et basse', eq: 'cable' }, { id: 'band', n: 'Élastiques', eq: 'band' }, { id: 'trx', n: 'TRX', eq: 'suspension' },
  { id: 'box', n: 'Box', eq: 'box' }, { id: 'rack', n: 'Rack à squat' }, { id: 'banc', n: 'Banc inclinable' }, { id: 'trac', n: 'Barre de traction' }, { id: 'dips', n: 'Barres à dips' }, { id: 'tapis', n: 'Tapis de course' }, { id: 'corde', n: 'Corde à sauter' }, { id: 'ceinture', n: 'Ceinture' },
  { id: 'swiss', n: 'Swiss ball', eq: 'swissball' }, { id: 'rouleau', n: 'Rouleau de massage', eq: 'foamroll' }, { id: 'anneaux', n: 'Anneaux', eq: 'ring' }, { id: 'sac', n: 'Sandbag', eq: 'sandbag' }, { id: 'machine', n: 'Machines guidées', eq: 'machine' }, { id: 'grimpe', n: 'Corde à grimper', eq: 'rope' }, { id: 'sled', n: 'Traîneau', eq: 'sled' }, { id: 'rameur', n: 'Rameur' },
]
export const GEAR0: Gear = { own: ['bar', 'db', 'kb', 'ez', 'med', 'cable', 'band', 'trx', 'box', 'rack', 'banc', 'trac', 'dips', 'tapis', 'corde', 'ceinture'], dbMax: 22.5, barMax: 120 }
let gear: Gear = GEAR0
export const setGear = (g?: Gear | null) => { gear = g ? { ...GEAR0, ...g } : GEAR0 }
export const currentGear = () => gear
/** Mouvement faisable avec ce matériel. Poulie et poids du corps gardent le tri fin de la bibliothèque. */
export function doable(m: { eq: string; mine: boolean }, g: Gear = gear): boolean {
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
  return true
}
